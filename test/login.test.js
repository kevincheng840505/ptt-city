// 模擬 PTT WebSocket 伺服器（Big5 畫面）測試登入流程：node test/login.test.js
const assert = require('assert');
const http = require('http');
const crypto = require('crypto');
const { login } = require('../server/pttLogin');

const big5 = {
  // 以 Big5 編碼的 PTT 畫面提示文字
  id: Buffer.from('bdd0bfe9a44aa54eb8b9a141a9cea54820677565737420b0d1c65ba141a9cea548206e657720b5f9a5553a20', 'hex'),
  pw: Buffer.from('bdd0bfe9a44ab17aaabab14bbd583a20', 'hex'),
  bad: Buffer.from('b14bbd58a4a3b9efa9ceb54ca6b9b162b8b9a143bdd0c0cbac64a46aa470bc67a4cea6b3b54cbfe9a44abff9bb7ea143', 'hex'),
  ok: Buffer.from('bdd0abf6a5f4b74ec1e4c47ec4f2', 'hex'),
};

function frame(buf) {
  const len = buf.length;
  const head = len < 126 ? Buffer.from([0x82, len]) : Buffer.from([0x82, 126, len >> 8, len & 255]);
  return Buffer.concat([head, buf]);
}
function unmask(data) {
  const len = data[1] & 127; const mask = data.slice(2, 6);
  return Buffer.from(data.slice(6, 6 + len).map((b, i) => b ^ mask[i % 4])).toString('latin1');
}

function fakePtt(goodPw) {
  const s = http.createServer();
  s.on('upgrade', (req, sock) => {
    assert.strictEqual(req.headers.origin, 'https://term.ptt.cc');
    const k = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 OK\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${k}\r\n\r\n`);
    sock.write(frame(Buffer.concat([Buffer.from([0xff, 0xfb, 0x01]), big5.id]))); // 含 telnet IAC
    let step = 0;
    sock.on('data', (d) => {
      if ((d[0] & 0x0f) === 8) return sock.end();
      const text = unmask(d);
      if (step === 0) { assert.strictEqual(text, 'tester\r'); sock.write(frame(big5.pw)); step++; }
      else if (step === 1) { sock.write(frame(text === goodPw + '\r' ? big5.ok : big5.bad)); step++; }
    });
    sock.on('error', () => {});
  });
  return new Promise((r) => s.listen(0, '127.0.0.1', () => r(s)));
}

(async () => {
  const s = await fakePtt('secret');
  const url = `ws://127.0.0.1:${s.address().port}`;
  assert.deepStrictEqual(await login('tester', 'secret', { url }), { ok: true, id: 'tester' });
  const bad = await login('tester', 'wrong', { url });
  assert.strictEqual(bad.ok, false);
  assert.match(bad.error, /密碼不對/);
  assert.strictEqual((await login('1bad', 'x', { url })).ok, false);
  s.close();
  console.log('全部通過 ✓');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
