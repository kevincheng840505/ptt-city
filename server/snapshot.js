// 爬一次 www.ptt.cc，把熱門看板、文章、近期推文存成一個 JSON 快照。
// 給 GitHub Pages 用：GitHub Actions 每 10 分鐘跑一次，靜態網頁讀 live.json 依真實時間重播。
// 用法：node server/snapshot.js [輸出檔，預設 public/live.json]
// 環境變數：BOARD_COUNT（預設 36）、BOARDS（指定看板）、WINDOW_MIN（推文保留幾分鐘，預設 30）

const fs = require('fs');
const path = require('path');
const ptt = require('./ptt');
const { nrecCount } = require('./poller');
const { sleep, runPool, withRetry, hotFirst } = require('./pool');

const GAP = +process.env.REQUEST_GAP_MS || 500; // 同一板前後兩個請求的間隔，對 PTT 客氣一點
const TZ = 8 * 3600e3; // PTT 推文時間是台灣時間

// 推文時間 "11/30 17:01" 或 "1.2.3.4 11/30 17:01" → 毫秒。年份用文章發文時間推回去（跨年時往前/往後修正）
function pushTime(when, postTime) {
  const m = String(when).match(/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const base = new Date(postTime + TZ);
  let y = base.getUTCFullYear();
  let t = Date.UTC(y, +m[1] - 1, +m[2], +m[3], +m[4]) - TZ;
  if (t < postTime - 2 * 86400e3) t = Date.UTC(y + 1, +m[1] - 1, +m[2], +m[3], +m[4]) - TZ;
  return t;
}

// 每板要抓推文的文章：最新 2 篇 + 推文數最多的 2 篇（爆文是城市的主角）
function pickArticles(posts, n = 4) {
  const latest = posts.slice(-2);
  const hot = [...posts].sort((a, b) => nrecCount(b.nrec) - nrecCount(a.nrec)).filter((p) => !latest.includes(p) && nrecCount(p.nrec) > 0);
  return [...latest, ...hot.slice(0, n - latest.length)];
}

async function snapshot({ boardCount = +process.env.BOARD_COUNT || 36, boards: fixed = (process.env.BOARDS || '').split(',').map((s) => s.trim()).filter(Boolean), windowMin = +process.env.WINDOW_MIN || 30, now = Date.now(), log = console.log, concurrency = 5, retryDelayMs = 1000, client = ptt } = {}) {
  const hot = await client.fetchHotBoards();
  await sleep(GAP);
  const byName = new Map(hot.map((b) => [b.name, b]));
  const names = fixed.length ? fixed : hot.slice(0, boardCount).map((b) => b.name);
  if (!names.length) throw new Error('熱門看板是空的，可能被擋或版面改了');
  const boards = names.map((n) => byName.get(n) || { name: n, nuser: 0, cls: '', title: '' });

  const since = now - windowMin * 60e3;
  // 每板各自收集，最後照看板名單順序合併，輸出才不會受抓完的先後影響
  const results = new Map();
  let ok = 0;
  async function crawlBoard(name) {
    const list = await client.fetchIndex(name);
    const r = { posts: [], events: [] };
    results.set(name, r); // 先放進去：後面抓推文失敗時，文章列表還是留著；重試會整份換掉，不會重複
    await sleep(GAP);
    for (const p of list) {
      r.posts.push({ post: p.url, board: name, title: p.title, author: p.author, pushes: nrecCount(p.nrec), time: p.time });
      if (p.time >= since) r.events.push({ type: 'post', board: name, user: p.author, author: p.author, text: p.title, title: p.title, post: p.url, pushes: 0, time: p.time });
    }
    for (const p of pickArticles(list)) {
      const pushes = await client.fetchPushes(p.url);
      await sleep(GAP);
      const rec = r.posts.find((x) => x.post === p.url);
      if (rec) rec.pushes = Math.max(rec.pushes, pushes.length);
      pushes.forEach((x, k) => {
        const t = pushTime(x.when, p.time);
        if (t == null || t < since || t > now + 120e3) return;
        r.events.push({ type: 'push', board: name, user: x.user, tag: x.tag, text: x.content, title: p.title, author: p.author, post: p.url, pushes: k + 1, time: t });
      });
    }
  }
  await runPool(hotFirst(boards), concurrency, async ({ name }) => {
    try {
      await withRetry(() => crawlBoard(name), { delayMs: retryDelayMs });
      ok++;
    } catch (e) {
      log(`[snapshot] ${name} 失敗：${e.message}`);
    }
  });
  if (!ok) throw new Error('所有看板都抓不到');
  const collected = [...new Set(names)].map((n) => results.get(n)).filter(Boolean);
  const posts = collected.flatMap((r) => r.posts);
  const events = collected.flatMap((r) => r.events);
  events.sort((a, b) => a.time - b.time);
  // 同一分鐘內的推文時間只到分鐘，平均攤開，重播時才不會一次擠在一起
  for (let i = 0; i < events.length; ) {
    let j = i;
    while (j < events.length && events[j].time === events[i].time) j++;
    for (let k = i; k < j; k++) events[k].time += Math.floor(((k - i) / (j - i)) * 60e3);
    i = j;
  }
  events.forEach((e, i) => (e.id = i + 1));
  return { mode: 'live', generatedAt: now, windowMin, boards, posts, events: events.slice(-4000) };
}

if (require.main === module) {
  const out = process.argv[2] || path.join(__dirname, '..', 'public', 'live.json');
  snapshot()
    .then((s) => {
      fs.writeFileSync(out, JSON.stringify(s));
      console.log(`[snapshot] ${s.boards.length} 板、${s.posts.length} 篇文章、近 ${s.windowMin} 分鐘 ${s.events.length} 則動態 → ${out}`);
    })
    .catch((e) => {
      console.error('[snapshot] 失敗：', e.message);
      process.exit(1);
    });
}

module.exports = { snapshot, pushTime, pickArticles };
