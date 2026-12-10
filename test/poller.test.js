// 輪詢的並行與失敗隔離：node test/poller.test.js
// 用注入的假 ptt client，不碰網路；「誰擋住誰」用手動開關的 promise 控制，不靠計時。
const assert = require('assert');
const { Poller } = require('../server/poller');

const warn = console.warn;
console.warn = () => {}; // 故意製造的失敗不要洗版

const tick = () => new Promise((r) => setTimeout(r, 5));
async function until(cond, msg) {
  for (let i = 0; i < 400; i++) {
    if (cond()) return;
    await tick();
  }
  assert.fail('等不到：' + msg);
}
function gate() {
  let open;
  const wait = new Promise((r) => (open = r));
  return { wait, open };
}
const post = (b) => ({ url: `/bbs/${b}/M.1.A.1.html`, title: `t-${b}`, author: 'a', nrec: '1', time: 1 });
// fetchIndex 由測試決定；看板名單預設每板人氣 0
function make(names, { fetchIndex, hot = [], fetchPushes = async () => [], ...opts }) {
  const p = new Poller({ boards: names, requestGapMs: 0, retryDelayMs: 0, failedRoundDelayMs: 0, client: { fetchHotBoards: async () => hot, fetchIndex, fetchPushes }, ...opts });
  p.running = true;
  return p;
}
const letters = (n) => Array.from({ length: n }, (_, i) => 'B' + i);

const tests = {
  async '慢的看板不會擋住其他看板'() {
    const g = gate();
    const done = [];
    const p = make(letters(8), { fetchIndex: async (b) => { if (b === 'B0') await g.wait; done.push(b); return []; } });
    await p.refreshBoards();
    const round = p.pollRound();
    await until(() => done.length === 7, 'B0 卡住時其他 7 板都抓完');
    assert.ok(!done.includes('B0'));
    g.open();
    await round;
    assert.strictEqual(done.length, 8);
  },

  async '同時抓的看板數剛好是上限（預設 5）'() {
    for (const [opts, want] of [[{}, 5], [{ concurrency: 2 }, 2]]) {
      const g = gate();
      let cur = 0, max = 0;
      const p = make(letters(12), { ...opts, fetchIndex: async () => { max = Math.max(max, ++cur); await g.wait; cur--; return []; } });
      await p.refreshBoards();
      const round = p.pollRound();
      await until(() => cur === want, `同時 ${want} 板`);
      await tick();
      g.open();
      await round;
      assert.strictEqual(max, want);
    }
  },

  async '同一板的請求一次一個，中間留間隔'() {
    const at = [];
    const p = make(['A'], { requestGapMs: 30, fetchIndex: async (b) => { at.push(Date.now()); return [post(b)]; }, fetchPushes: async () => { at.push(Date.now()); return []; } });
    await p.refreshBoards();
    await p.pollRound();
    assert.strictEqual(at.length, 2);
    assert.ok(at[1] - at[0] >= 28, `間隔 ${at[1] - at[0]}ms`); // 計時器誤差留 2ms
  },

  async '人多的看板先抓，boards 事件順序不變'() {
    const order = [];
    let emitted;
    const hot = [{ name: 'A', nuser: 1 }, { name: 'B', nuser: 99 }, { name: 'C', nuser: 50 }];
    const p = make([], { concurrency: 1, hot, fetchIndex: async (b) => { order.push(b); return []; } });
    p.on('boards', (bs) => (emitted = bs.map((b) => b.name)));
    await p.refreshBoards();
    await p.pollRound();
    assert.deepStrictEqual(order, ['B', 'C', 'A']);
    assert.deepStrictEqual(emitted, ['A', 'B', 'C']);
  },

  async '失敗只重試一次，重試成功就不算失敗，也不重複發事件'() {
    let pushCalls = 0;
    const events = [];
    const p = make(['A'], { fetchIndex: async (b) => [post(b)], fetchPushes: async () => { if (++pushCalls === 1) throw new Error('壞一次'); return [{ user: 'u', tag: '推', content: 'x' }]; } });
    p.on('event', (e) => events.push(e.type));
    await p.refreshBoards();
    await p.pollRound();
    assert.strictEqual(pushCalls, 2);
    assert.deepStrictEqual(events, ['post', 'push']);
    assert.strictEqual(p.boardFailures.size, 0);

    let n = 0;
    const q = make(['A'], { fetchIndex: async () => { n++; throw new Error('x'); } });
    await q.refreshBoards();
    await q.pollRound();
    assert.strictEqual(n, 2);
  },

  async '一板一直壞：其他板照抓、不觸發 fatal，壞板降頻'() {
    const calls = {};
    let fatal = 0;
    const p = make(letters(6), { fetchIndex: async (b) => { calls[b] = (calls[b] || 0) + 1; if (b === 'B2') throw new Error('壞板'); return []; } });
    p.on('fatal', () => fatal++);
    await p.refreshBoards();
    for (let i = 0; i < 12; i++) await p.pollRound();
    assert.strictEqual(fatal, 0);
    for (const b of letters(6)) if (b !== 'B2') assert.strictEqual(calls[b], 12);
    // 抓第 1、2、4、7、10 輪（之後每 3 輪一次），每次 1 + 1 重試
    assert.strictEqual(calls.B2, 10);
  },

  async '壞板恢復後回到每輪都抓'() {
    let bad = true, n = 0;
    const p = make(['A', 'B'], { fetchIndex: async (b) => { if (b === 'A') { n++; if (bad) throw new Error('x'); } return []; } });
    await p.refreshBoards();
    for (let i = 0; i < 3; i++) await p.pollRound(); // 第 1、2 輪失敗，第 3 輪跳過
    bad = false;
    n = 0;
    for (let i = 0; i < 4; i++) await p.pollRound();
    assert.strictEqual(n, 4);
    assert.strictEqual(p.boardFailures.size, 0);
  },

  async '整輪全壞：start() 觸發一次 fatal，stop() 後結束'() {
    let fatal = 0, calls = 0;
    const p = make(letters(6), { fetchIndex: async () => { calls++; throw new Error('PTT 掛了'); } });
    p.on('fatal', (e) => { fatal++; assert.strictEqual(e.message, 'PTT 掛了'); p.stop(); });
    await p.start();
    assert.strictEqual(fatal, 1);
    assert.strictEqual(calls, 12); // 6 板 × (1 + 1 重試)，一輪就判定
  },

  async '看板很少時，要累積 5 次失敗才 fatal；中間成功一次就重算'() {
    let bad = true, fatal = 0;
    const p = make(['A'], { fetchIndex: async () => { if (bad) throw new Error('x'); return []; } });
    p.on('fatal', () => fatal++);
    await p.refreshBoards();
    for (let i = 0; i < 4; i++) await p.pollRound();
    bad = false;
    await p.pollRound();
    bad = true;
    for (let i = 0; i < 4; i++) await p.pollRound();
    assert.strictEqual(fatal, 0);
    await p.pollRound();
    assert.strictEqual(fatal, 1);
  },

  async '抓到一半 stop()：不再開新的看板，也不誤判 fatal'() {
    const g = gate();
    let n = 0, fatal = 0;
    const p = make(letters(10), { fetchIndex: async () => { n++; await g.wait; throw new Error('x'); } });
    p.on('fatal', () => fatal++);
    await p.refreshBoards();
    const round = p.pollRound();
    await until(() => n === 5, '5 板在抓');
    p.stop();
    g.open();
    await round;
    assert.strictEqual(fatal, 0);
    assert.strictEqual(n, 5, '停止後不重試、不抓新板');
  },
};

(async () => {
  for (const [name, fn] of Object.entries(tests)) {
    try {
      await fn();
    } catch (e) {
      console.error('✗ ' + name);
      throw e;
    }
  }
  console.warn = warn;
  console.log(`輪詢測試 ${Object.keys(tests).length} 項全部通過 ✓`);
})().catch((e) => { console.error(e); process.exit(1); });
