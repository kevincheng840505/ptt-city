// PTT 視覺化城市 — 後端
// 用法：node server/index.js [--demo] [--port 8787]
// 環境變數：BOARDS=Gossiping,C_Chat,Stock （不設定就用熱門看板前 16 名）

const http = require('http');
const fs = require('fs');
const path = require('path');
const { Poller } = require('./poller');
const { login } = require('./pttLogin');

const args = process.argv.slice(2);
const PORT = +(args[args.indexOf('--port') + 1] || process.env.PORT || 8787) || 8787;
let demo = args.includes('--demo') || process.env.DEMO === '1';
const BOARDS = (process.env.BOARDS || '').split(',').map((s) => s.trim()).filter(Boolean);
const PUBLIC = path.join(__dirname, '..', 'public');

const state = { boards: [], recent: [], mode: demo ? 'demo' : 'live' };
// 每篇文章目前的狀態（城市裡的一塊地），新連上的瀏覽器一打開就能看到已經蓋好的大樓
const posts = new Map();
function trackPost(ev) {
  if (!ev.post) return;
  const p = posts.get(ev.post) || { post: ev.post, board: ev.board, title: ev.title || ev.text, author: ev.author || (ev.type === 'post' ? ev.user : ''), pushes: 0, time: ev.time };
  p.pushes = Math.max(p.pushes + (ev.type === 'push' ? 1 : 0), ev.pushes || 0);
  posts.delete(ev.post);
  posts.set(ev.post, p);
  if (posts.size > 2000) posts.delete(posts.keys().next().value);
}
const clients = new Set();

function broadcast(type, data) {
  const msg = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const res of clients) res.write(msg);
}

function onEvent(ev) {
  trackPost(ev);
  if (ev.seed) return; // 舊文章只記錄，不當成即時動態
  state.recent.push(ev);
  if (state.recent.length > 300) state.recent.shift();
  broadcast('ptt', ev);
}

function onBoards(boards) {
  state.boards = boards;
  broadcast('boards', boards);
}

async function startDemo() {
  demo = true;
  state.mode = 'demo';
  broadcast('mode', state.mode);
  const { DEMO_BOARDS, createDemo } = await import('../public/demo.js');
  onBoards(DEMO_BOARDS);
  const next = createDemo();
  for (const ev of next.seeds) trackPost(ev);
  const tick = () => {
    onEvent(next());
    setTimeout(tick, 150 + Math.random() * 500);
  };
  tick();
  console.log('[city] 示範模式：使用模擬資料');
}

function startLive() {
  const poller = new Poller({ boards: BOARDS });
  poller.on('event', onEvent);
  poller.on('boards', onBoards);
  poller.once('fatal', (e) => {
    console.warn('[city] 連續抓取失敗，改用示範模式：', e.message);
    poller.stop();
    startDemo();
  });
  poller.start().catch((e) => {
    console.warn('[city] 無法連到 PTT，改用示範模式：', e.message);
    poller.stop();
    startDemo();
  });
  console.log('[city] 即時模式：輪詢 www.ptt.cc', BOARDS.length ? BOARDS.join(',') : '(熱門看板)');
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json' };

function readBody(req, limit = 4096) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > limit) reject(new Error('too large'));
    });
    req.on('end', () => resolve(body));
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');

  if (url.pathname === '/api/state') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ ...state, posts: [...posts.values()] }));
  }

  if (url.pathname === '/api/events') {
    res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
    res.write(`event: mode\ndata: ${JSON.stringify(state.mode)}\n\n`);
    clients.add(res);
    const ping = setInterval(() => res.write(': ping\n\n'), 20000);
    req.on('close', () => {
      clearInterval(ping);
      clients.delete(res);
    });
    return;
  }

  if (url.pathname === '/api/login' && req.method === 'POST') {
    // 帳密只存在這個 request 的變數裡，不寫檔、不印 log
    try {
      const { id, password } = JSON.parse(await readBody(req));
      const result = await login(String(id || ''), String(password || ''));
      res.writeHead(200, { 'content-type': 'application/json' });
      return res.end(JSON.stringify(result));
    } catch {
      res.writeHead(400, { 'content-type': 'application/json' });
      return res.end(JSON.stringify({ ok: false, error: '請求格式錯誤' }));
    }
  }

  // 靜態檔案
  let file = path.normalize(path.join(PUBLIC, url.pathname === '/' ? 'index.html' : url.pathname));
  if (!file.startsWith(PUBLIC)) {
    res.writeHead(403);
    return res.end();
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end('not found');
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`[city] 開啟瀏覽器：http://localhost:${PORT}`);
  if (demo) startDemo();
  else startLive();
});
