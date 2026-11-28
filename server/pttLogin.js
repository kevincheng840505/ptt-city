// 透過 PTT 官方 WebSocket (wss://ws.ptt.cc/bbs，與 term.ptt.cc 網頁版相同) 驗證帳號。
// 帳密只在這次連線中使用，不寫入檔案、不記錄 log；驗證完成就斷線，避免佔用重複登入。

const WS_URL = 'wss://ws.ptt.cc/bbs';
const decoder = () => new TextDecoder('big5'); // PTT 畫面是 Big5(UAO)，常用字以 big5 解碼即可

function stripTelnet(buf) {
  // 移除 telnet IAC 協商位元組 (0xFF ...)
  const out = [];
  for (let i = 0; i < buf.length; i++) {
    if (buf[i] === 0xff) {
      const cmd = buf[i + 1];
      if (cmd === 0xfa) { // 子協商，跳到 IAC SE
        i += 2;
        while (i < buf.length && !(buf[i] === 0xff && buf[i + 1] === 0xf0)) i++;
        i++;
      } else if (cmd >= 0xfb && cmd <= 0xfe) i += 2;
      else i += 1;
      continue;
    }
    out.push(buf[i]);
  }
  return Buffer.from(out);
}

function login(id, password, { timeoutMs = 20000, url = WS_URL } = {}) {
  return new Promise((resolve) => {
    if (typeof WebSocket === 'undefined') return resolve({ ok: false, error: '需要 Node.js 22 以上版本' });
    if (!/^[A-Za-z][A-Za-z0-9]{1,11}$/.test(id)) return resolve({ ok: false, error: '帳號格式不正確' });

    let ws;
    try {
      // PTT 只接受來自 term.ptt.cc 的 Origin
      ws = new WebSocket(url, { headers: { Origin: 'https://term.ptt.cc' } });
    } catch (e) {
      return resolve({ ok: false, error: e.message });
    }
    ws.binaryType = 'arraybuffer';
    const dec = decoder();
    let screen = '';
    let stage = 'id';
    let done = false;
    const send = (s) => ws.send(Buffer.from(s, 'latin1'));
    const finish = (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { ws.close(); } catch {}
      password = null;
      resolve(r);
    };
    const timer = setTimeout(() => finish({ ok: false, error: '連線逾時' }), timeoutMs);

    ws.onerror = (e) => finish({ ok: false, error: '無法連線到 PTT：' + (e.message || 'WebSocket error') });
    ws.onclose = () => finish({ ok: false, error: '連線被 PTT 關閉' });
    ws.onmessage = (msg) => {
      screen += dec.decode(stripTelnet(Buffer.from(msg.data)), { stream: true });
      if (screen.length > 20000) screen = screen.slice(-8000);

      if (stage === 'id' && screen.includes('請輸入代號')) {
        stage = 'pw';
        screen = '';
        send(id + '\r');
      } else if (stage === 'pw' && screen.includes('請輸入您的密碼')) {
        stage = 'after';
        screen = '';
        send(password + '\r');
      } else if (stage === 'after') {
        if (screen.includes('密碼不對') || screen.includes('無此帳號')) finish({ ok: false, error: '密碼不對或無此帳號' });
        else if (screen.includes('登入太頻繁')) finish({ ok: false, error: '登入太頻繁，請稍後再試' });
        else if (screen.includes('您想刪除其他重複登入') || screen.includes('請按任意鍵繼續') || screen.includes('主功能表') || screen.includes('上方為使用者心情點播')) {
          // 走到這些畫面就代表帳密正確；不刪除其他連線，直接離開
          finish({ ok: true, id });
        }
      }
    };
  });
}

module.exports = { login };
