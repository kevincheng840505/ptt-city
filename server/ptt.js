// 從 PTT 網頁版 (www.ptt.cc) 抓取看板、文章與推文。只用 Node 內建的 fetch，不需要額外套件。

const BASE = 'https://www.ptt.cc';
const HEADERS = {
  cookie: 'over18=1',
  'user-agent': 'Mozilla/5.0 (ptt-city visualizer; polite polling)',
};

async function get(path) {
  const res = await fetch(BASE + path, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} ${path}`);
  return res.text();
}

function decode(s) {
  return s
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .trim();
}

// 熱門看板：名稱、人氣（線上人數）、分類、標題
async function fetchHotBoards() {
  const html = await get('/bbs/hotboards.html');
  const boards = [];
  const re = /<div class="b-ent">([\s\S]*?)<\/a>\s*<\/div>/g;
  let m;
  while ((m = re.exec(html))) {
    const block = m[1];
    const name = decode((block.match(/class="board-name">([\s\S]*?)<\/div>/) || [])[1] || '');
    const nuser = parseInt(decode((block.match(/class="board-nuser">([\s\S]*?)<\/div>/) || [])[1] || '0'), 10) || 0;
    const cls = decode((block.match(/class="board-class">([\s\S]*?)<\/div>/) || [])[1] || '');
    const title = decode((block.match(/class="board-title">([\s\S]*?)<\/div>/) || [])[1] || '');
    if (name) boards.push({ name, nuser, cls, title });
  }
  return boards;
}

// 看板首頁的文章列表（略過置底文）
async function fetchIndex(board) {
  const html = await get(`/bbs/${board}/index.html`);
  const main = html.split('<div class="r-list-sep"></div>')[0];
  const posts = [];
  const re = /<div class="r-ent">([\s\S]*?)<div class="mark">/g;
  let m;
  while ((m = re.exec(main))) {
    const b = m[1];
    const link = b.match(/<a href="(\/bbs\/[^"]+\.html)">([\s\S]*?)<\/a>/);
    if (!link) continue; // 已刪除的文章
    const author = decode((b.match(/class="author">([\s\S]*?)<\/div>/) || [])[1] || '');
    const nrec = decode((b.match(/class="nrec">([\s\S]*?)<\/div>/) || [])[1] || '');
    const ts = (link[1].match(/M\.(\d+)\./) || [])[1];
    posts.push({
      url: link[1],
      title: decode(link[2]),
      author,
      nrec,
      time: ts ? +ts * 1000 : Date.now(),
    });
  }
  return posts;
}

// 文章內的推文
async function fetchPushes(url) {
  const html = await get(url);
  const pushes = [];
  const re = /<div class="push">([\s\S]*?)<\/div>/g;
  let m;
  while ((m = re.exec(html))) {
    const b = m[1];
    const tag = decode((b.match(/push-tag">([\s\S]*?)<\/span>/) || [])[1] || '');
    const user = decode((b.match(/push-userid">([\s\S]*?)<\/span>/) || [])[1] || '');
    const content = decode((b.match(/push-content">([\s\S]*?)<\/span>/) || [])[1] || '').replace(/^:\s*/, '');
    const when = decode((b.match(/push-ipdatetime">([\s\S]*?)<\/span>/) || [])[1] || '');
    if (user) pushes.push({ tag, user, content, when });
  }
  return pushes;
}

module.exports = { fetchHotBoards, fetchIndex, fetchPushes };
