// 輪詢看板，把「新文章」與「新推文」轉成事件。
// 事件格式：{ id, type: 'post'|'push', board, user, text, tag, title, time, post, author, pushes, seed }
// post = 文章網址（城市裡每篇文章是一塊地），pushes = 這篇目前的推文總數（決定大樓蓋幾層），seed = 開站時已存在的舊文章

const { EventEmitter } = require('events');
const ptt = require('./ptt');
const { sleep, runPool, withRetry, hotFirst } = require('./pool');

const FATAL_FAILURES = 5; // 見 pollRound
const MAX_SKIP_ROUNDS = 2; // 壞板最多連續跳過幾輪

class Poller extends EventEmitter {
  constructor({ boards, boardCount = +process.env.BOARD_COUNT || 36, articlesPerBoard = 3, requestGapMs = 400, concurrency = 5, retryDelayMs = 1000, failedRoundDelayMs = 2000, client = ptt }) {
    super();
    this.fixedBoards = boards; // 使用者指定的看板；空的話用熱門看板
    this.boardCount = boardCount;
    this.articlesPerBoard = articlesPerBoard;
    this.requestGapMs = requestGapMs; // 同一板前後兩個請求的間隔
    this.concurrency = concurrency; // 同時抓幾板（＝同時最多幾個請求）
    this.retryDelayMs = retryDelayMs;
    this.failedRoundDelayMs = failedRoundDelayMs;
    this.ptt = client; // 測試可以換成假的
    this.boards = new Map(); // name -> { name, nuser, cls, title }
    this.seenPosts = new Set();
    this.pushCounts = new Map(); // url -> 已看過的推文數
    this.seededBoards = new Set();
    this.boardFailures = new Map(); // name -> { streak: 連續失敗次數, skip: 還要跳過幾輪 }
    this.failuresSinceSuccess = 0; // 上次有任何看板成功之後，累積失敗幾板次
    this.running = false;
    this.seq = 0;
  }

  async refreshBoards() {
    let hot = [];
    try {
      hot = await this.ptt.fetchHotBoards();
    } catch (e) {
      console.warn('[ptt] 熱門看板抓取失敗：', e.message);
    }
    const byName = new Map(hot.map((b) => [b.name, b]));
    const names = this.fixedBoards.length
      ? this.fixedBoards
      : hot.slice(0, this.boardCount).map((b) => b.name);
    if (!names.length) throw new Error('沒有可用的看板');
    const next = new Map();
    for (const n of names) next.set(n, byName.get(n) || this.boards.get(n) || { name: n, nuser: 0, cls: '', title: '' });
    this.boards = next;
    for (const n of this.boardFailures.keys()) if (!next.has(n)) this.boardFailures.delete(n);
    this.emit('boards', [...next.values()]);
  }

  emitEvent(ev) {
    ev.id = ++this.seq;
    this.emit('event', ev);
  }

  async pollBoard(name) {
    const first = !this.seededBoards.has(name);
    const posts = await this.ptt.fetchIndex(name);
    await sleep(this.requestGapMs);

    for (const p of posts) {
      if (this.seenPosts.has(p.url)) continue;
      this.seenPosts.add(p.url);
      // 第一次看到這個看板時，只把最後幾篇當成「剛發生」，其餘是已經蓋好的舊文章（不會派小人過去）
      const seed = first && posts.indexOf(p) < posts.length - 3;
      this.emitEvent({ type: 'post', board: name, user: p.author, author: p.author, text: p.title, title: p.title, time: p.time, post: p.url, pushes: nrecCount(p.nrec), seed });
    }

    const latest = posts.slice(-this.articlesPerBoard);
    for (const p of latest) {
      const pushes = await this.ptt.fetchPushes(p.url);
      await sleep(this.requestGapMs);
      const seen = this.pushCounts.get(p.url);
      const start = seen === undefined ? Math.max(0, pushes.length - 3) : seen;
      this.pushCounts.set(p.url, pushes.length);
      pushes.slice(start).forEach((x, k) => {
        this.emitEvent({ type: 'push', board: name, user: x.user, tag: x.tag, text: x.content, title: p.title, author: p.author, post: p.url, pushes: start + k + 1, time: Date.now() });
      });
    }
    this.seededBoards.add(name);
  }

  // 這一輪要抓的看板：人多的先抓，退避中的壞板跳過。
  // 如果全部都在退避，那不是單板的問題，照樣全部試一次，才看得出 PTT 恢復了沒。
  boardsForRound() {
    const all = hotFirst(this.boards.values()).map((b) => b.name);
    const due = all.filter((name) => {
      const f = this.boardFailures.get(name);
      return !f || f.skip-- <= 0;
    });
    return due.length ? due : all;
  }

  // 抓一輪。單板失敗（含一次重試）只記在那一板：第 1 次失敗下一輪照抓，之後連續失敗就跳過 1、2、2… 輪。
  // fatal（改用示範模式）的條件：這一輪抓的看板全部失敗，而且上次成功之後已累積 FATAL_FAILURES 板次失敗。
  // 好的看板每輪都會抓，所以只要還有一板是好的，就不會 fatal；
  // 累積次數則是讓只看一兩板的人不會因為一次網路不穩就掉進示範模式。
  async pollRound() {
    let ok = 0;
    let lastError = null;
    await runPool(this.boardsForRound(), this.concurrency, async (name) => {
      if (!this.running) return;
      try {
        await withRetry(() => this.pollBoard(name), { delayMs: this.retryDelayMs, keepGoing: () => this.running });
        ok++;
        this.failuresSinceSuccess = 0;
        this.boardFailures.delete(name);
      } catch (e) {
        lastError = e;
        this.failuresSinceSuccess++;
        const streak = (this.boardFailures.get(name)?.streak || 0) + 1;
        this.boardFailures.set(name, { streak, skip: Math.min(streak - 1, MAX_SKIP_ROUNDS) });
        console.warn(`[ptt] ${name} 抓取失敗（連續 ${streak} 次）：`, e.message);
      }
    });
    if (ok || !lastError || !this.running) return;
    if (this.failuresSinceSuccess >= FATAL_FAILURES) this.emit('fatal', lastError);
    if (this.running) await sleep(this.failedRoundDelayMs);
  }

  async start() {
    this.running = true;
    await this.refreshBoards();
    let lastRefresh = Date.now();
    while (this.running) {
      await this.pollRound();
      if (!this.running) break; // 停止後不再更新看板，免得蓋掉示範模式的看板
      if (Date.now() - lastRefresh > 5 * 60 * 1000) {
        await this.refreshBoards().catch(() => {});
        lastRefresh = Date.now();
      }
      // 控制記憶體：只保留近期的文章紀錄
      if (this.pushCounts.size > 2000) this.pushCounts = new Map([...this.pushCounts].slice(-1000));
      if (this.seenPosts.size > 5000) this.seenPosts = new Set([...this.seenPosts].slice(-2500));
    }
  }

  stop() {
    this.running = false;
  }
}

// 文章列表上的推文數：數字、「爆」（100 以上）、X1～XX（噓多於推）
function nrecCount(n) {
  if (!n) return 0;
  if (n === '爆') return 100;
  if (/^\d+$/.test(n)) return +n;
  return 0;
}

module.exports = { Poller, nrecCount };
