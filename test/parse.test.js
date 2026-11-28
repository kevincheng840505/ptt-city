// 用仿照 ptt.cc 真實結構的 HTML 測試解析器：node test/parse.test.js
const assert = require('assert');
const pages = {
  '/bbs/hotboards.html': `<div class="b-list-container action-bar-margin bbs-screen">
<div class="b-ent">
	<a class="board" href="/bbs/Gossiping/index.html">
		<div class="board-name">Gossiping</div>
		<div class="board-nuser"><span class="hl f6">13429</span></div>
		<div class="board-class">綜合</div>
		<div class="board-title">◎[八卦]沒有開放政問 謝謝</div>
	</a>
</div>
<div class="b-ent">
	<a class="board" href="/bbs/C_Chat/index.html">
		<div class="board-name">C_Chat</div>
		<div class="board-nuser"><span class="hl f3">4721</span></div>
		<div class="board-class">閒談</div>
		<div class="board-title">◎[希洽] 恭喜 &amp; 道賀</div>
	</a>
</div></div>`,
  '/bbs/Gossiping/index.html': `<div class="r-list-container action-bar-margin bbs-screen">
<div class="r-ent">
	<div class="nrec"><span class="hl f2">5</span></div>
	<div class="title">
		<a href="/bbs/Gossiping/M.1729780000.A.1B2.html">[問卦] 有沒有&lt;測試&gt;的八卦</a>
	</div>
	<div class="meta">
		<div class="author">alice123</div>
		<div class="article-menu"></div>
		<div class="date">10/24</div>
		<div class="mark"></div>
	</div>
</div>
<div class="r-ent">
	<div class="nrec"></div>
	<div class="title">
		(本文已被刪除) [bob]
	</div>
	<div class="meta">
		<div class="author">-</div>
		<div class="article-menu"></div>
		<div class="date">10/24</div>
		<div class="mark"></div>
	</div>
</div>
<div class="r-list-sep"></div>
<div class="r-ent">
	<div class="nrec"></div>
	<div class="title"><a href="/bbs/Gossiping/M.1600000000.A.000.html">[公告] 置底</a></div>
	<div class="meta"><div class="author">admin</div><div class="article-menu"></div><div class="date"> 1/01</div><div class="mark">M</div></div>
</div></div>`,
  '/bbs/Gossiping/M.1729780000.A.1B2.html': `<div id="main-content" class="bbs-screen bbs-content">內文
<div class="push"><span class="hl push-tag">推 </span><span class="f3 hl push-userid">carol</span><span class="f3 push-content">: 推推 &amp; 笑死</span><span class="push-ipdatetime"> 10/24 23:01
</span></div><div class="push"><span class="f1 hl push-tag">噓 </span><span class="f3 hl push-userid">dave99</span><span class="f3 push-content">: 不推</span><span class="push-ipdatetime"> 10/24 23:02
</span></div></div>`,
};
global.fetch = async (url) => {
  const path = url.replace('https://www.ptt.cc', '');
  return { ok: path in pages, status: path in pages ? 200 : 404, text: async () => pages[path] };
};
const ptt = require('../server/ptt');
const { Poller } = require('../server/poller');

(async () => {
  const hot = await ptt.fetchHotBoards();
  assert.deepStrictEqual(hot.map((b) => [b.name, b.nuser]), [['Gossiping', 13429], ['C_Chat', 4721]]);
  assert.strictEqual(hot[1].title, '◎[希洽] 恭喜 & 道賀');

  const idx = await ptt.fetchIndex('Gossiping');
  assert.strictEqual(idx.length, 1, '略過刪除文與置底文');
  assert.strictEqual(idx[0].author, 'alice123');
  assert.strictEqual(idx[0].title, '[問卦] 有沒有<測試>的八卦');
  assert.strictEqual(idx[0].time, 1729780000000);

  const pushes = await ptt.fetchPushes(idx[0].url);
  assert.deepStrictEqual(pushes.map((p) => [p.tag, p.user, p.content]), [['推', 'carol', '推推 & 笑死'], ['噓', 'dave99', '不推']]);

  // 輪詢器：第一輪發出近期事件，之後只發新增的推文
  const p = new Poller({ boards: ['Gossiping'], requestGapMs: 0 });
  const events = [];
  p.on('event', (e) => events.push(e));
  await p.refreshBoards();
  await p.pollBoard('Gossiping');
  assert.deepStrictEqual(events.map((e) => [e.type, e.user]), [['post', 'alice123'], ['push', 'carol'], ['push', 'dave99']]);
  // 城市裡每篇文章是一塊地：事件要帶文章網址與目前推文數（決定大樓蓋幾層）
  const url = '/bbs/Gossiping/M.1729780000.A.1B2.html';
  assert.deepStrictEqual(events.map((e) => [e.post, e.pushes]), [[url, 5], [url, 1], [url, 2]]);
  assert.strictEqual(events[1].author, 'alice123');
  pages['/bbs/Gossiping/M.1729780000.A.1B2.html'] += '<div class="push"><span class="hl push-tag">→ </span><span class="f3 hl push-userid">erin</span><span class="f3 push-content">: 新的</span><span class="push-ipdatetime"> 10/24 23:05\n</span></div>';
  events.length = 0;
  await p.pollBoard('Gossiping');
  assert.deepStrictEqual(events.map((e) => [e.type, e.user, e.text, e.pushes]), [['push', 'erin', '新的', 3]]);
  const { nrecCount } = require('../server/poller');
  assert.deepStrictEqual(['爆', '12', 'X3', ''].map(nrecCount), [100, 12, 0, 0]);
  console.log('全部通過 ✓');
})().catch((e) => { console.error(e); process.exit(1); });
