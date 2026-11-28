// 板戰引擎：把 PTT 的發文、推文、噓文變成戰爭。純邏輯，不碰畫面，回傳「動作」給畫面去演。
//
// 動作種類：
//   { type: 'war', a, b, title }            兩板開戰
//   { type: 'peace', a, b, gain }           停戰（gain = a 這場淨賺幾格）
//   { type: 'shell', board, from, to }      噓文砲擊
//   { type: 'supply', board, from, to }     推文補給
//   { type: 'clash', board, from, to }      → 回文的前線推擠
//   { type: 'flip', cell, from, to }        一格換旗
//   { type: 'tower', board, cell, title }   新文章蓋塔樓
//   { type: 'hero', board, cell, title, pushes }  爆文英雄登場
//   { type: 'reset' }                       每日重置
// 也有 { type: 'news', text, board?, url? } 給戰報跑馬燈。

export const DEFAULTS = {
  checkEvery: 4000,       // 多久重新判斷一次開戰/停戰（毫秒）
  topicHalfLife: 8 * 60e3,
  warOn: 0.16,            // 話題重疊度超過就開戰
  warOff: 0.07,           // 低於這個值持續 peaceAfter 就停戰
  peaceAfter: 3 * 60e3,
  minWar: 90e3,           // 一場戰爭至少打這麼久
  maxWar: 7 * 60e3,       // 最久打這麼久就雙方休兵
  cooldown: 4 * 60e3,     // 停戰後這麼久內不會再打同一對
  maxFronts: 5,
  cellHp: 100,
  shell: 16, clash: 5, heal: 5,
  heroPushes: 100, heroFor: 90e3, heroHit: 16,
  towerFor: 8 * 60e3, maxTowers: 2,
  userTtl: 5 * 60e3,
  resetHour: 6,
};

const STRIP = /^(Re:|Fw:)?\s*(\[[^\]]*\]|【[^】]*】)?\s*/i;
// 文章網址：即時模式是 /bbs/... 相對路徑，示範資料沒有網址
export const postUrl = (p) => (typeof p !== 'string' ? null : p.startsWith('http') ? p : p.startsWith('/bbs/') ? 'https://www.ptt.cc' + p : null);

export function topicKeys(title = '') {
  const t = title.replace(STRIP, '').toLowerCase();
  const keys = new Set();
  for (const w of t.match(/[a-z0-9]{2,}/g) || []) keys.add(w);
  const han = t.replace(/[^一-鿿]+/g, ' ').split(' ');
  for (const seg of han) for (let i = 0; i + 1 < seg.length; i++) keys.add(seg.slice(i, i + 2));
  return [...keys];
}

export function createWar({ map, boards, owner, capitals, opts = {} }) {
  const o = { ...DEFAULTS, ...opts };
  const { cells } = map;
  const N = boards.length;
  const index = new Map(boards.map((b, i) => [b.name, i]));
  const start = Int16Array.from(owner);
  const own = Int16Array.from(owner);
  const hp = new Float32Array(cells.length).fill(o.cellHp);
  const isCapital = new Uint8Array(cells.length);
  for (const c of capitals) isCapital[c] = 1;
  const startCount = new Array(N).fill(0);
  for (const b of start) if (b >= 0) startCount[b]++;
  const count = [...startCount];

  const topics = boards.map(() => new Map()); // bigram → weight
  const titles = boards.map(() => new Map()); // title → { w, url, pushes }
  const users = new Map(); // id → { boards: Map(board → time) }
  const fronts = new Map(); // 'a|b'（a<b）→ front
  const towers = new Map(); // cell → { board, until, title }
  const heroes = []; // { board, cell, until, title }
  const heroDone = new Set();
  const rested = new Map(); // 'a|b' → 可以再開戰的時間
  const stats = boards.map(() => ({ push: 0, boo: 0, arrow: 0, post: 0 }));
  let lastCheck = 0, lastDecay = 0, lastTick = 0, lastReset = null;
  let out = [];

  const pick = (a) => a[Math.floor(Math.random() * a.length)];
  const key = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
  const name = (i) => boards[i]?.short || boards[i]?.name || '?';

  function defense(c) {
    const b = own[c];
    let m = 1 + cells[c].elev * 0.9;
    const t = towers.get(c);
    if (t && t.board === b) m *= 1.6;
    else if (cells[c].nb.some((n) => towers.get(n)?.board === b)) m *= 1.2;
    if (count[b] < startCount[b] / 2) m *= 1.5;
    return m;
  }

  // a 的格子和 b 的格子相鄰的所有配對 [aCell, bCell]
  function borderPairs(a, b) {
    const pairs = [];
    for (const c of cells) if (own[c.id] === a) for (const n of c.nb) if (own[n] === b) pairs.push([c.id, n]);
    return pairs;
  }

  function neighbors() {
    const set = new Set();
    for (const c of cells) for (const n of c.nb) if (own[n] !== own[c.id]) set.add(key(own[c.id], own[n]));
    return set;
  }

  function hit(attacker, target, dmg, now) {
    if (isCapital[target] || own[target] === attacker) return;
    hp[target] -= dmg / defense(target);
    if (hp[target] > 0) return;
    const from = own[target];
    own[target] = attacker;
    hp[target] = o.cellHp * 0.6;
    count[from]--; count[attacker]++;
    if (towers.get(target)?.board === from) towers.delete(target);
    const f = fronts.get(key(attacker, from));
    if (f) { f.taken[attacker === f.a ? 0 : 1]++; f.lastFlip = now; }
    out.push({ type: 'flip', cell: target, from, to: attacker });
    if (Math.random() < 0.5 || !f) out.push({ type: 'news', board: attacker, text: `${name(attacker)}軍攻下${name(from)}的「${cells[target].place}」` });
  }

  function frontsOf(b) {
    return [...fronts.values()].filter((f) => f.a === b || f.b === b);
  }

  function addTopic(b, title, w, url, pushes) {
    if (!title) return;
    const m = topics[b];
    for (const k of topicKeys(title)) m.set(k, (m.get(k) || 0) + w);
    const t = titles[b].get(title) || { w: 0, url, pushes: 0 };
    t.w += w; t.url = url || t.url; t.pushes = Math.max(t.pushes, pushes || 0);
    titles[b].set(title, t);
  }

  function overlap(a, b) {
    const A = topics[a], B = topics[b];
    let shared = 0, ta = 0, tb = 0;
    for (const v of A.values()) ta += v;
    for (const v of B.values()) tb += v;
    if (!ta || !tb) return { score: 0, keys: [] };
    const keys = [];
    const [small, big] = A.size < B.size ? [A, B] : [B, A];
    for (const [k, v] of small) { const w = big.get(k); if (w) { shared += Math.min(v, w); keys.push([k, Math.min(v, w)]); } }
    let both = 0;
    for (const u of users.values()) if (u.boards.has(a) && u.boards.has(b)) both++;
    return { score: shared / Math.sqrt(ta * tb) + both * 0.02, keys };
  }

  function hottestTitle(a, b, keys) {
    const ks = new Map(keys);
    let best = null, bw = -1;
    for (const side of [a, b]) for (const [t, info] of titles[side]) {
      let w = 0;
      for (const k of topicKeys(t)) w += ks.get(k) || 0;
      w *= Math.log(2 + info.w);
      if (w > bw) { bw = w; best = { title: t, url: info.url }; }
    }
    return best || { title: '口水戰', url: null };
  }

  function declare(a, b, title, url, now, why = '') {
    const f = { a: Math.min(a, b), b: Math.max(a, b), title, url, start: now, quietSince: null, taken: [0, 0], lastFlip: now, heat: 0, maxFor: o.maxWar * (0.7 + Math.random() * 0.6) };
    fronts.set(key(a, b), f);
    out.push({ type: 'war', a: f.a, b: f.b, title, url });
    out.push({ type: 'news', board: a, url, text: `⚔ ${name(f.a)} 對 ${name(f.b)} 開戰！${why}戰役：「${title}」` });
    return f;
  }

  function checkFronts(now) {
    const adj = neighbors();
    // 停戰
    for (const [k, f] of fronts) {
      const { score } = overlap(f.a, f.b);
      const heroOn = heroes.some((h) => h.board === f.a || h.board === f.b);
      if (!adj.has(k)) { end(k, f, now); continue; }
      if (score < o.warOff && !heroOn) f.quietSince ??= now; else f.quietSince = null;
      if (f.quietSince && now - f.quietSince > o.peaceAfter && now - f.start > o.minWar) end(k, f, now);
      else if (now - f.start > f.maxFor && !heroOn) end(k, f, now, true);
    }
    // 開戰：挑重疊度最高的相鄰配對
    if (fronts.size >= o.maxFronts) return;
    const cands = [];
    for (const k of adj) {
      if (fronts.has(k) || (rested.get(k) || 0) > now) continue;
      const [a, b] = k.split('|').map(Number);
      const ov = overlap(a, b);
      if (ov.score > o.warOn) cands.push({ a, b, ...ov });
    }
    cands.sort((x, y) => y.score - x.score);
    for (const c of cands.slice(0, 1)) { // 一次只開一場，戰事一場一場冒出來
      const t = hottestTitle(c.a, c.b, c.keys);
      declare(c.a, c.b, t.title, t.url, now);
    }
  }

  function end(k, f, now, tired = false) {
    fronts.delete(k);
    rested.set(k, now + o.cooldown);
    const gain = f.taken[0] - f.taken[1];
    out.push({ type: 'peace', a: f.a, b: f.b, gain });
    const winner = gain >= 0 ? f.a : f.b;
    const why = tired ? '雙方打累了，' : '話題退燒，';
    const text = why + (gain === 0 ? `${name(f.a)}與${name(f.b)}停戰，打成平手` : `${name(f.a)}與${name(f.b)}停戰，${name(winner)}多佔 ${Math.abs(gain)} 格`);
    out.push({ type: 'news', board: winner, text });
  }

  function decay(now) {
    const dt = now - lastDecay;
    lastDecay = now;
    const k = Math.pow(0.5, dt / o.topicHalfLife);
    for (const m of topics) for (const [w, v] of m) { const nv = v * k; if (nv < 0.05) m.delete(w); else m.set(w, nv); }
    for (const m of titles) for (const [t, info] of m) { info.w *= k; if (info.w < 0.05) m.delete(t); }
    for (const [id, u] of users) {
      for (const [b, t] of u.boards) if (now - t > o.userTtl) u.boards.delete(b);
      if (!u.boards.size) users.delete(id);
    }
    for (const [c, t] of towers) if (now > t.until) towers.delete(c);
    for (let i = heroes.length - 1; i >= 0; i--) if (now > heroes[i].until) heroes.splice(i, 1);
    for (const s of stats) for (const f in s) s[f] *= Math.pow(0.5, dt / 30e3);
  }

  function placeTower(b, title, now) {
    const fs = frontsOf(b);
    let cand = [];
    if (fs.length) {
      const f = pick(fs);
      cand = borderPairs(b, f.a === b ? f.b : f.a).map((p) => p[0]);
    }
    if (!cand.length) cand = cells.filter((c) => own[c.id] === b && !isCapital[c.id]).map((c) => c.id);
    cand = cand.filter((c) => !towers.has(c));
    if (!cand.length) return;
    const mine = [...towers.entries()].filter(([, t]) => t.board === b).sort((x, y) => x[1].until - y[1].until);
    while (mine.length >= o.maxTowers) towers.delete(mine.shift()[0]);
    const cell = pick(cand);
    towers.set(cell, { board: b, until: now + o.towerFor, title });
    out.push({ type: 'tower', board: b, cell, title });
  }

  function spawnHero(b, ev, now) {
    let fs = frontsOf(b);
    if (!fs.length) {
      // 沒在打仗：爆文出征，打話題最接近的鄰居
      const adj = [...neighbors()].map((k) => k.split('|').map(Number)).filter(([x, y]) => x === b || y === b).map(([x, y]) => (x === b ? y : x));
      if (!adj.length) return;
      const target = adj.map((t) => [t, overlap(b, t).score]).sort((x, y) => y[1] - x[1])[0][0];
      if (fronts.size >= o.maxFronts + 1) return;
      fs = [declare(b, target, ev.title, postUrl(ev.post), now, '爆文出征！')];
    }
    const f = fs[0];
    const pairs = borderPairs(b, f.a === b ? f.b : f.a);
    if (!pairs.length) return;
    const cell = pick(pairs)[0];
    heroes.push({ board: b, cell, until: now + o.heroFor, title: ev.title, enemy: f.a === b ? f.b : f.a });
    out.push({ type: 'hero', board: b, cell, title: ev.title, pushes: ev.pushes });
    out.push({ type: 'news', board: b, url: postUrl(ev.post), text: `💥 爆文！「${ev.title}」${ev.pushes} 推，${name(b)}英雄登場` });
  }

  function attackFront(b, kind, now) {
    const fs = frontsOf(b);
    if (!fs.length) return false;
    const f = pick(fs);
    const enemy = f.a === b ? f.b : f.a;
    const pairs = borderPairs(b, enemy).filter(([, t]) => !isCapital[t]);
    if (!pairs.length) return false;
    f.heat++;
    if (kind === 'boo') {
      const [from, to] = pick(pairs);
      out.push({ type: 'shell', board: b, from, to });
      hit(b, to, o.shell, now);
    } else if (kind === 'arrow') {
      const [from, to] = pick(pairs);
      out.push({ type: 'clash', board: b, from, to });
      hit(b, to, o.clash, now);
    } else {
      // 補給：修補自己前線血最少的格子
      const mine = [...new Set(borderPairs(b, enemy).map((p) => p[0]))];
      const to = mine.reduce((x, y) => (hp[y] < hp[x] ? y : x), mine[0]);
      hp[to] = Math.min(o.cellHp, hp[to] + o.heal);
      out.push({ type: 'supply', board: b, from: capitals[b], to });
    }
    return true;
  }

  function ingest(ev, now = Date.now()) {
    const b = index.get(ev.board);
    if (b === undefined) return [];
    out = [];
    if (ev.user) {
      const u = users.get(ev.user) || { boards: new Map() };
      u.boards.set(b, now);
      users.set(ev.user, u);
    }
    const s = stats[b];
    if (ev.type === 'post') {
      s.post++;
      addTopic(b, ev.title || ev.text, 2, postUrl(ev.post), 0);
      placeTower(b, ev.title || ev.text, now);
    } else {
      addTopic(b, ev.title, 0.35, postUrl(ev.post), ev.pushes);
      const kind = ev.tag === '噓' ? 'boo' : ev.tag === '→' ? 'arrow' : 'push';
      s[kind === 'boo' ? 'boo' : kind === 'arrow' ? 'arrow' : 'push']++;
      attackFront(b, kind, now);
      if (ev.pushes >= o.heroPushes && ev.post && !heroDone.has(ev.post)) {
        heroDone.add(ev.post);
        spawnHero(b, ev, now);
      }
    }
    return out;
  }

  function tick(now = Date.now()) {
    out = [];
    if (!lastDecay) lastDecay = now;
    if (!lastTick) lastTick = now;
    const dt = Math.min(5, (now - lastTick) / 1000);
    lastTick = now;
    // 每日重置
    // 早上 6 點前還算前一天：直接往回推 6 小時再取日期，跨月跨年也正確
    const d = new Date(now - o.resetHour * 3600e3);
    const stamp = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (lastReset && stamp !== lastReset) resetMap();
    lastReset = stamp;

    if (now - lastCheck > o.checkEvery) { lastCheck = now; decay(now); checkFronts(now); }
    // 英雄每秒打一下
    for (const h of heroes) {
      if (own[h.cell] !== h.board) { h.until = 0; continue; }
      if (Math.random() < dt) {
        const targets = cells[h.cell].nb.filter((n) => own[n] === h.enemy && !isCapital[n]);
        const far = borderPairs(h.board, h.enemy).filter(([, t]) => !isCapital[t]);
        const to = targets.length ? pick(targets) : far.length ? pick(far)[1] : -1;
        if (to >= 0) {
          out.push({ type: 'shell', board: h.board, from: h.cell, to, big: true });
          hit(h.board, to, o.heroHit, now);
          if (own[to] === h.board) h.cell = to; // 英雄往前推進
        }
      }
    }
    // 人多的一方在前線慢慢擠壓
    for (const f of fronts.values()) {
      const ua = soldiers(f.a).length, ub = soldiers(f.b).length;
      if (ua === ub) continue;
      const [win, lose] = ua > ub ? [f.a, f.b] : [f.b, f.a];
      const push = (Math.abs(ua - ub) / (ua + ub)) * 2 * dt;
      const pairs = borderPairs(win, lose).filter(([, t]) => !isCapital[t]);
      if (pairs.length) hit(win, pick(pairs)[1], push, now);
    }
    // 後方慢慢回血
    const front = new Set();
    for (const f of fronts.values()) for (const [x, y] of borderPairs(f.a, f.b)) { front.add(x); front.add(y); }
    for (let c = 0; c < hp.length; c++) if (!front.has(c) && hp[c] < o.cellHp) hp[c] = Math.min(o.cellHp, hp[c] + 3 * dt);
    return out;
  }

  function resetMap() {
    own.set(start);
    hp.fill(o.cellHp);
    count.splice(0, N, ...startCount);
    fronts.clear(); towers.clear(); heroes.length = 0;
    out.push({ type: 'reset' });
    out.push({ type: 'news', text: '🌅 新的一天，版圖重置，各板回到開局位置' });
  }

  function soldiers(b) {
    const list = [];
    for (const [id, u] of users) {
      if (!u.boards.has(b)) continue;
      // 跨板傭兵：算在最近活躍的那一板
      let last = -1, t = 0;
      for (const [bb, tt] of u.boards) if (tt > t) { t = tt; last = bb; }
      if (last === b) list.push(id);
    }
    return list;
  }

  return {
    ingest, tick, soldiers,
    owner: own, hp, towers, heroes, fronts, count, startCount, capitals, stats,
    isCapital: (c) => !!isCapital[c],
    borderPairs, frontsOf, overlap,
    reset: () => { out = []; resetMap(); return out; },
    boardIndex: (n) => index.get(n),
    userBoards: (id) => users.get(id)?.boards,
    frontCells() {
      const s = new Set();
      for (const f of fronts.values()) for (const [x, y] of borderPairs(f.a, f.b)) { s.add(x); s.add(y); }
      return s;
    },
  };
}
