// 輪詢看板，把「新文章」與「新推文」轉成事件。
// 事件格式：{ id, type: 'post'|'push', board, user, text, tag, title, time, post, author, pushes, seed }
// post = 文章網址（城市裡每篇文章是一塊地），pushes = 這篇目前的推文總數（決定大樓蓋幾層），seed = 開站時已存在的舊文章

const { EventEmitter } = require('events');
const ptt = require('./ptt');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Poller extends EventEmitter {
  constructor({ boards, boardCount = +process.env.BOARD_COUNT || 36, articlesPerBoard = 3, requestGapMs = 400 }) {
    super();
    this.fixedBoards = boards; // 使用者指定的看板；空的話用熱門看板
    this.boardCount = boardCount;
    this.articlesPerBoard = articlesPerBoard;
    this.requestGapMs = requestGapMs;
    this.boards = new Map(); // name -> { name, nuser, cls, title }
    this.seenPosts = new Set();
    this.pushCounts = new Map(); // url -> 已看過的推文數
    this.seededBoards = new Set();
    this.failures = 0;
    this.running = false;
    this.seq = 0;
  }

  async refreshBoards() {
    let hot = [];
    try {
      hot = await ptt.fetchHotBoards();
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
    this.emit('boards', [...next.values()]);
  }

  emitEvent(ev) {
    ev.id = ++this.seq;
    this.emit('event', ev);
  }

  async pollBoard(name) {
    const first = !this.seededBoards.has(name);
    const posts = await ptt.fetchIndex(name);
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
      const pushes = await ptt.fetchPushes(p.url);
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

  async start() {
    this.running = true;
    await this.refreshBoards();
    let lastRefresh = Date.now();
    while (this.running) {
      for (const name of [...this.boards.keys()]) {
        if (!this.running) break;
        try {
          await this.pollBoard(name);
          this.failures = 0;
        } catch (e) {
          this.failures++;
          console.warn(`[ptt] ${name} 抓取失敗：`, e.message);
          if (this.failures >= 5) this.emit('fatal', e);
          await sleep(2000);
        }
      }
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
