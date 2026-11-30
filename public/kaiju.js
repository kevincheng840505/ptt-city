// 爆文巨獸引擎：把 PTT 的發文、推文、噓文變成城裡的怪獸。純邏輯，不碰畫面，回傳「動作」給畫面去演。
//
// 規則
//   熱門文章（幾分鐘內被推好幾次）會在自己看板的街區裂出一顆「蛋」
//   推文讓牠長大：蛋 → 幼獸（30 推）→ 巨獸（100 推，爆文）
//   最近噓文多 → 黑化暴走：打人更痛，被打也更痛
//   兩隻怪獸的文章在講同一件事（標題關鍵字重疊），或兩隻都是巨獸，就會正面對決
//   對決中每一個推 = 出一拳（打對方）＋補一點血；HP 歸零就倒下退場
//   5 分鐘沒人推就睡著退場，留下最後一句推文當「名言」
//
// 動作種類（ingest / tick 回傳）：
//   { type: 'spawn', m }                 蛋出現
//   { type: 'stage', m, from }           長大（young / giant）
//   { type: 'dark', m, on }              黑化 / 恢復
//   { type: 'cheer', m, user, tag, text } 有人推 / 噓這隻怪獸
//   { type: 'fight', a, b, why }         開打
//   { type: 'hit', from, to, dmg, crit } 出拳
//   { type: 'ko', winner, loser }        分出勝負（loser 退場）
//   { type: 'draw', a, b }               打太久雙方撤退
//   { type: 'leave', m, quote }          睡著退場
//   { type: 'news', text, m? }           給字幕列

export const DEFAULTS = {
  heatWindow: 3 * 60e3,  // 算熱度的時間窗
  spawnHeat: 4,          // 時間窗內被推這麼多次就生蛋
  maxMonsters: 4,        // 城裡同時最多幾隻（含蛋）
  youngAt: 30,           // 文章總推數
  giantAt: 100,
  sleepAfter: 5 * 60e3,  // 這麼久沒人推就睡著
  minLife: 60e3,         // 出生後至少待這麼久才會睡
  darkBoos: 4,           // 時間窗內噓文 ≥ 這麼多且比例夠高 → 黑化
  darkRatio: 0.3,
  fightCheck: 3000,
  fightMax: 4 * 60e3,
  fightCooldown: 90e3,   // 打完的怪獸要休息這麼久
  hp: 100,
  punch: 7, giantBonus: 1.5, darkMul: 1.6, heal: 1.5,
  idleHit: 4000,         // 對決中就算沒人推，每隔這麼久也會互毆一下（小傷）
};

const STRIP = /^(Re:|Fw:)?\s*(\[[^\]]*\]|【[^】]*】)?\s*/i;
export const postUrl = (p) => (typeof p !== 'string' ? null : p.startsWith('http') ? p : p.startsWith('/bbs/') ? 'https://www.ptt.cc' + p : null);
export const cleanTitle = (t = '') => t.replace(/^(Re:|Fw:)\s*/i, '').trim();

export function topicKeys(title = '') {
  const t = title.replace(STRIP, '').toLowerCase();
  const keys = new Set();
  for (const w of t.match(/[a-z0-9]{2,}/g) || []) keys.add(w);
  const han = t.replace(/[^一-鿿]+/g, ' ').split(' ');
  for (const seg of han) for (let i = 0; i + 1 < seg.length; i++) keys.add(seg.slice(i, i + 2));
  return [...keys];
}

export function createKaiju({ boards, opts = {} }) {
  const o = { ...DEFAULTS, ...opts };
  const index = new Map(boards.map((b, i) => [b.name, i]));
  const label = new Map(boards.map((b) => [b.name, b.short || b.name]));
  const L = (m) => label.get(m.board) || m.board;
  const posts = new Map();   // post → { post, board, title, author, pushes, pushT[], booT[], lastText }
  const monsters = new Map(); // id → monster
  const rested = new Map();  // post → 不再生蛋直到這個時間（剛退場的）
  let fight = null, nextId = 1, lastCheck = 0;
  const log = [];            // 精彩時刻（給整點漫畫）

  const stageOf = (pushes) => (pushes >= o.giantAt ? 'giant' : pushes >= o.youngAt ? 'young' : 'egg');
  const moment = (kind, m, text, now, extra = {}) => { log.push({ kind, id: m?.id, board: m?.board, title: m?.title, text, time: now, ...extra }); if (log.length > 300) log.shift(); };
  const byPost = (post) => { for (const m of monsters.values()) if (m.post === post) return m; return null; };
  const trim = (arr, now) => { while (arr.length && now - arr[0] > o.heatWindow) arr.shift(); };
  const heat = (p, now) => { trim(p.pushT, now); trim(p.booT, now); return p.pushT.length + p.booT.length; };

  function track(ev) {
    if (!ev.post) return null;
    let p = posts.get(ev.post);
    if (!p) {
      p = { post: ev.post, board: ev.board, title: ev.title || ev.text || '', author: ev.author || ev.user, pushes: 0, pushT: [], booT: [], lastText: '', keys: null };
      posts.set(ev.post, p);
      if (posts.size > 3000) posts.delete(posts.keys().next().value);
    }
    if (ev.title) p.title = ev.title;
    if (typeof ev.pushes === 'number') p.pushes = Math.max(p.pushes, ev.pushes);
    return p;
  }

  function spawn(p, now, out) {
    if (monsters.size >= o.maxMonsters) {
      // 城裡滿了：比最冷的那顆蛋熱才擠掉牠
      const eggs = [...monsters.values()].filter((m) => m.stage === 'egg' && !m.fighting);
      const coldest = eggs.sort((a, b) => heat(posts.get(a.post), now) - heat(posts.get(b.post), now))[0];
      if (!coldest || heat(posts.get(coldest.post), now) >= heat(p, now)) return null;
      remove(coldest, now, out, '被更熱的文章擠走了');
    }
    const m = {
      id: nextId++, post: p.post, board: p.board, bi: index.get(p.board), title: p.title, author: p.author,
      stage: stageOf(p.pushes), pushes: p.pushes, dark: false, hp: o.hp, born: now, last: now,
      fighting: null, restUntil: 0, darkUntil: 0, wins: 0, quote: '', fans: new Map(),
    };
    m.keys = topicKeys(m.title);
    monsters.set(m.id, m);
    out.push({ type: 'spawn', m });
    const what = m.stage === 'giant' ? '巨獸直接破土而出' : m.stage === 'young' ? '幼獸爬出來了' : '地面裂開了';
    out.push({ type: 'news', m, text: `${what}：「${cleanTitle(m.title)}」` });
    moment('spawn', m, `${L(m)} 區，地面裂開了……`, now);
    return m;
  }

  function remove(m, now, out, why) {
    monsters.delete(m.id);
    rested.set(m.post, now + 10 * 60e3);
    if (fight && (fight.a === m || fight.b === m)) fight = null;
    out.push({ type: 'leave', m, quote: m.quote, why });
  }

  function hit(from, to, dmg, now, out, crit = false) {
    let d = dmg * (from.stage === 'giant' ? o.giantBonus : 1);
    if (from.dark) d *= o.darkMul;
    if (to.dark) d *= o.darkMul;
    to.hp = Math.max(0, to.hp - d);
    out.push({ type: 'hit', from, to, dmg: d, crit });
    if (to.hp <= 0) {
      from.wins++;
      from.hp = Math.min(o.hp, from.hp + 25);
      from.fighting = to.fighting = null;
      from.restUntil = now + o.fightCooldown;
      fight = null;
      out.push({ type: 'ko', winner: from, loser: to });
      out.push({ type: 'news', m: from, text: `💥 ${L(from)} 巨獸擊倒了 ${L(to)} 的怪獸！` });
      moment('ko', from, `${L(from)} 勝！${L(to)} 倒下了`, now, { other: to.board });
      remove(to, now, out, '被打倒了');
    }
  }

  function ingest(ev, now = Date.now()) {
    const out = [];
    if (!index.has(ev.board)) return out;
    const p = track(ev);
    if (!p) return out;
    let m = byPost(p.post);
    if (ev.type === 'push') {
      const tag = ev.tag || '推';
      if (tag === '噓') p.booT.push(now); else if (tag === '推') p.pushT.push(now);
      if (tag === '推' && ev.text) p.lastText = ev.text;
      if (!m && heat(p, now) >= o.spawnHeat && now >= (rested.get(p.post) || 0) && !ev.seed) m = spawn(p, now, out);
      if (!m) return out;
      m.last = now;
      m.pushes = p.pushes;
      if (tag === '推' && ev.text) m.quote = ev.text;
      if (ev.user) { m.fans.set(ev.user, now); if (m.fans.size > 60) m.fans.delete(m.fans.keys().next().value); }
      out.push({ type: 'cheer', m, user: ev.user, tag, text: ev.text });
      const st = stageOf(p.pushes);
      if (st !== m.stage && (st === 'giant' || m.stage === 'egg')) {
        const from = m.stage;
        m.stage = st;
        out.push({ type: 'stage', m, from });
        if (st === 'giant') {
          out.push({ type: 'news', m, text: `🔥 破百推！${L(m)} 巨獸誕生：「${cleanTitle(m.title)}」` });
          moment('giant', m, `破百推！${L(m)} 巨獸誕生`, now, { quote: m.quote });
        } else out.push({ type: 'news', m, text: `${L(m)} 的蛋孵化了：「${cleanTitle(m.title)}」` });
      }
      heat(p, now); // 先丟掉時間窗外的推噓，黑化只看最近的反應
      const dark = p.booT.length >= o.darkBoos && p.booT.length >= (p.pushT.length + p.booT.length) * o.darkRatio;
      if (dark !== m.dark && (dark || now > m.darkUntil)) {
        m.dark = dark;
        if (dark) m.darkUntil = now + 60e3;
        out.push({ type: 'dark', m, on: dark });
        if (dark) { out.push({ type: 'news', m, text: `😈 噓聲四起！${L(m)} 怪獸黑化暴走` }); moment('dark', m, `噓聲四起，${L(m)} 怪獸黑化了`, now); }
      }
      // 對決中：推 = 出拳，噓 = 自己暴怒（下一拳更重）
      if (m.fighting && fight) {
        const foe = fight.a === m ? fight.b : fight.a;
        if (tag === '推') { m.hp = Math.min(o.hp, m.hp + o.heal); hit(m, foe, o.punch, now, out); }
        else if (tag === '噓') hit(m, foe, o.punch * 0.6, now, out, true);
      }
    } else if (ev.type === 'post') {
      // 新文章本身不生蛋，要有人推才會熱
    }
    return out;
  }

  function overlap(a, b) {
    const s = new Set(a.keys);
    return b.keys.filter((k) => s.has(k));
  }

  function tick(now = Date.now()) {
    const out = [];
    // 睡著退場
    for (const m of [...monsters.values()]) {
      if (m.fighting) continue;
      if (now - m.last > o.sleepAfter && now - m.born > o.minLife) {
        out.push({ type: 'news', m, text: `💤 ${L(m)} 的怪獸睡著了，留下一句：「${m.quote || '……'}」` });
        moment('leave', m, `${L(m)} 的怪獸睡著了`, now, { quote: m.quote });
        remove(m, now, out, '睡著了');
      }
    }
    // 對決：時間到就撤退；沒人推也會小打一下
    if (fight) {
      const { a, b } = fight;
      if (now - fight.start > o.fightMax) {
        a.fighting = b.fighting = null;
        a.restUntil = b.restUntil = now + o.fightCooldown;
        const w = a.hp >= b.hp ? a : b;
        out.push({ type: 'draw', a, b, winner: w });
        out.push({ type: 'news', m: w, text: `⏱ 打太久了，雙方各自撤退（${L(w)} 小勝）` });
        fight = null;
      } else if (now - fight.lastIdle > o.idleHit) {
        fight.lastIdle = now;
        const [x, y] = Math.random() < (a.pushes + 1) / (a.pushes + b.pushes + 2) ? [a, b] : [b, a];
        hit(x, y, o.punch * 0.35, now, out);
      }
    }
    // 找新的對決
    if (!fight && now - lastCheck > o.fightCheck) {
      lastCheck = now;
      const ready = [...monsters.values()].filter((m) => m.stage !== 'egg' && now >= m.restUntil);
      let best = null;
      for (let i = 0; i < ready.length; i++) for (let j = i + 1; j < ready.length; j++) {
        const a = ready[i], b = ready[j];
        if (a.board === b.board) continue;
        const shared = overlap(a, b);
        const score = shared.length * 2 + (a.stage === 'giant' && b.stage === 'giant' ? 1.5 : 0) + (a.dark || b.dark ? 0.5 : 0);
        if (score >= 1.5 && (!best || score > best.score)) best = { a, b, score, shared };
      }
      if (best) {
        const { a, b, shared } = best;
        a.hp = b.hp = o.hp;
        fight = { a, b, start: now, lastIdle: now };
        a.fighting = b; b.fighting = a;
        const why = shared.length ? `都在吵「${shared.slice(0, 2).join('、')}」` : '兩隻巨獸搶地盤';
        out.push({ type: 'fight', a, b, why });
        out.push({ type: 'news', m: a, text: `⚔ ${L(a)} 和 ${L(b)} 的怪獸${why}，開打了！` });
        moment('fight', a, `${L(a)} 對上 ${L(b)}！${why}`, now, { other: b.board });
      }
    }
    return out;
  }

  // 整點漫畫：挑最近一段時間最精彩的三格（依劇情順序）
  function highlights(since, now = Date.now()) {
    const rank = { ko: 5, giant: 4, fight: 3, dark: 2, spawn: 1, leave: 1 };
    const seen = new Set();
    const list = log.filter((x) => x.time >= since && x.time <= now).reverse().filter((x) => { const k = x.kind + ':' + x.id; if (seen.has(k)) return false; seen.add(k); return true; }).reverse();
    // 優先：同一隻怪獸從出生到勝利的故事
    const best = [...list].sort((a, b) => rank[b.kind] - rank[a.kind] || b.time - a.time)[0];
    if (!best) return [];
    const story = list.filter((x) => x.id === best.id || (x.kind === 'fight' && x.board === best.board) || x.other === best.board);
    const picked = [...story].sort((a, b) => rank[b.kind] - rank[a.kind] || b.time - a.time).slice(0, 3);
    if (picked.length < 3) for (const x of [...list].sort((a, b) => rank[b.kind] - rank[a.kind] || b.time - a.time)) { if (picked.length >= 3) break; if (!picked.includes(x)) picked.push(x); }
    return picked.sort((a, b) => a.time - b.time);
  }

  return {
    ingest, tick, highlights, log,
    get monsters() { return [...monsters.values()]; },
    get fight() { return fight; },
    boardIndex: (name) => index.get(name),
    boards, opts: o,
  };
}
