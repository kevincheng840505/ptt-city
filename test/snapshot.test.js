// 快照爬蟲：node test/snapshot.test.js
const assert = require('assert');
process.env.REQUEST_GAP_MS = '1';
const T = 1764493200000; // 2025-11-30 17:00 台灣時間
const art = `/bbs/Gossiping/M.${T / 1000 - 600}.A.1B2.html`;
const pages = {
  '/bbs/hotboards.html': `<div class="b-ent"><a class="board" href="/bbs/Gossiping/index.html"><div class="board-name">Gossiping</div><div class="board-nuser"><span>13429</span></div><div class="board-class">綜合</div><div class="board-title">◎[八卦]</div></a></div>`,
  '/bbs/Gossiping/index.html': `<div class="r-ent"><div class="nrec"><span>3</span></div><div class="title"><a href="${art}">[問卦] 測試</a></div><div class="meta"><div class="author">alice</div><div class="mark"></div></div></div>
<div class="r-ent"><div class="nrec"></div><div class="title"><a href="/bbs/Gossiping/M.1600000000.A.000.html">[舊文]</a></div><div class="meta"><div class="author">old</div><div class="mark"></div></div></div>`,
  [art]: ['11/30 16:20', '1.2.3.4 11/30 16:55', '11/30 16:55'].map((w, i) => `<div class="push"><span class="push-tag">推 </span><span class="push-userid">u${i}</span><span class="push-content">: 推${i}</span><span class="push-ipdatetime"> ${w}\n</span></div>`).join(''),
  '/bbs/Gossiping/M.1600000000.A.000.html': '',
};
global.fetch = async (url) => {
  const p = url.replace('https://www.ptt.cc', '');
  return { ok: p in pages, status: p in pages ? 200 : 404, text: async () => pages[p] };
};
const { snapshot, pushTime } = require('../server/snapshot');

(async () => {
  assert.strictEqual(pushTime(' 11/30 17:00', T - 3600e3), T);
  assert.strictEqual(pushTime('1.2.3.4 01/01 00:10', Date.UTC(2025, 11, 31, 10)), Date.UTC(2026, 0, 1, 0, 10) - 8 * 3600e3, '跨年');
  const s = await snapshot({ now: T, windowMin: 30, log: () => {} });
  assert.deepStrictEqual(s.boards.map((b) => b.name), ['Gossiping']);
  assert.strictEqual(s.posts.length, 2);
  assert.strictEqual(s.posts[0].pushes, 3);
  // 16:20 的推文超出 30 分鐘視窗；文章本身 16:50 發的算新文章
  assert.deepStrictEqual(s.events.map((e) => [e.type, e.user]), [['post', 'alice'], ['push', 'u1'], ['push', 'u2']]);
  assert.deepStrictEqual(s.events.map((e) => e.pushes), [0, 2, 3]);
  // 同一分鐘的兩則推文被攤開，時間遞增
  assert.ok(s.events[1].time < s.events[2].time && s.events[2].time < T);
  for (const e of s.events) for (const k of ['type', 'board', 'user', 'text', 'title', 'post', 'pushes', 'time', 'id']) assert.ok(k in e, k);

  // 並行：第一板卡住時其他板照抓；最熱的先抓；輸出順序仍照看板名單；一板壞掉只重試一次、不影響其他板
  const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G'];
  const calls = [];
  let cur = 0, max = 0, open;
  const blocked = new Promise((r) => (open = r));
  const client = {
    fetchHotBoards: async () => names.map((name, i) => ({ name, nuser: i, cls: '', title: '' })),
    fetchIndex: async (b) => {
      calls.push(b);
      max = Math.max(max, ++cur);
      if (b === 'G') await blocked;
      if (calls.length === 8) open(); // 其他 6 板（含 C 的重試）都開抓了才放行 G；循序執行的話會卡死
      await new Promise((r) => setTimeout(r, 5));
      cur--;
      if (b === 'C') throw new Error('壞板');
      return [{ url: '/' + b, title: b, author: 'a', nrec: '', time: T }];
    },
    fetchPushes: async () => [{ user: 'u', tag: '推', content: 'x', when: '11/30 17:00' }],
  };
  const logs = [];
  const giveUp = new Promise((_, rej) => setTimeout(() => rej(new Error('卡死：沒有並行')), 5000).unref());
  const run = (c) => snapshot({ now: T, windowMin: 30, boards: [], log: (m) => logs.push(m), client: c, retryDelayMs: 0 });
  const s2 = await Promise.race([run(client), giveUp]);
  assert.deepStrictEqual(calls.slice(0, 5), ['G', 'F', 'E', 'D', 'C']);
  assert.strictEqual(max, 5);
  assert.strictEqual(calls.filter((b) => b === 'C').length, 2);
  assert.strictEqual(logs.length, 1);
  assert.deepStrictEqual(s2.boards.map((b) => b.name), names);
  assert.deepStrictEqual(s2.posts.map((p) => p.board), ['A', 'B', 'D', 'E', 'F', 'G']);
  assert.deepStrictEqual(s2.events.map((e) => e.board + e.type), ['A', 'B', 'D', 'E', 'F', 'G'].flatMap((b) => [b + 'post', b + 'push']));
  assert.deepStrictEqual(Object.keys(s2), ['mode', 'generatedAt', 'windowMin', 'boards', 'posts', 'events']);

  // 抓推文失敗後重試：同一板的文章不會重複；重試也失敗時保留已抓到的文章（跟以前一樣）
  let n = 0;
  const one = { ...client, fetchHotBoards: async () => [{ name: 'A', nuser: 1 }, { name: 'B', nuser: 1 }], fetchIndex: async (b) => [{ url: '/' + b, title: b, author: 'a', nrec: '', time: T }] };
  const s3 = await run({ ...one, fetchPushes: async (u) => { if (u === '/A') { n++; throw new Error('x'); } return []; } });
  assert.strictEqual(n, 2);
  assert.deepStrictEqual(s3.posts.map((p) => p.post), ['/A', '/B']);
  await assert.rejects(run({ ...one, fetchIndex: async () => { throw new Error('x'); } }), /所有看板都抓不到/);
  console.log('全部通過 ✓');
})().catch((e) => { console.error(e); process.exit(1); });
