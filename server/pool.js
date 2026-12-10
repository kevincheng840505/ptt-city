// 並行抓看板的小工具，輪詢（poller.js）與快照（snapshot.js）共用。

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 固定 concurrency 個 worker 輪流從 items 前面拿工作，所以排前面的先做，慢的只佔住一個 worker。
// work 要自己處理錯誤；丟出來的錯誤會讓整個 pool 失敗。
async function runPool(items, concurrency, work) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), items.length) }, worker));
}

// 失敗後等 delayMs 再試，最多重試 retries 次。最後一次失敗也會等，worker 才不會立刻衝去抓下一板。
// keepGoing 回傳 false 就不再重試。
async function withRetry(fn, { retries = 1, delayMs = 1000, keepGoing = () => true } = {}) {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      await sleep(delayMs);
      if (i >= retries || !keepGoing()) throw e;
    }
  }
}

// 人多的看板排前面（同人數維持原順序），不動原陣列
const hotFirst = (boards) => [...boards].sort((a, b) => b.nuser - a.nuser);

module.exports = { sleep, runPool, withRetry, hotFirst };
