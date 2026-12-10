import assert from 'node:assert/strict';
import { LEVELS, QUALITY, createQualityMonitor, createPhotoQueue, nextMode } from '../public/quality.js';

// 用固定 FPS 餵幾秒的影格；沒有計時器，時間全靠傳進去的毫秒數
const run = (q, fps, sec) => { for (let i = 0; i < Math.round(fps * sec); i++) q.frame(1000 / fps); return q.level; };
// 一直餵到畫質改變，回傳花了幾秒
const until = (q, fps, level, max = 1000) => {
  let t = 0;
  while (q.level !== level && t < max) { q.frame(1000 / fps); t += 1 / fps; }
  assert.equal(q.level, level, `${max} 秒內沒有變成 ${level}`);
  return t;
};
const tests = {
  '高畫質設定就是原本的畫面'() {
    assert.deepEqual(LEVELS, ['high', 'medium', 'low']);
    assert.deepEqual(QUALITY.high, { pixelRatio: 2, samples: 4, normalScale: 1 });
    assert.equal(QUALITY.low.samples, 0);
    assert.ok(QUALITY.low.normalScale < 1);
  },
  '順暢時維持高畫質'() { assert.equal(run(createQualityMonitor(), 60, 60), 'high'); },
  '穩定 30 FPS 不降級'() { assert.equal(run(createQualityMonitor(), 30, 60), 'high'); },
  '持續低 FPS 逐級降，最低停在 low'() {
    const q = createQualityMonitor();
    const t = until(q, 20, 'medium');
    assert.ok(t >= 3 && t <= 7, `第一次降級花 ${t} 秒`);
    const t2 = until(q, 20, 'low');
    assert.ok(t2 >= 3 && t2 <= 6, `第二次降級花 ${t2} 秒`);
    assert.equal(run(q, 10, 60), 'low');
  },
  '短暫卡頓不降級'() {
    const q = createQualityMonitor();
    run(q, 60, 10);
    for (let i = 0; i < 10; i++) { run(q, 15, 2); run(q, 60, 3); }
    assert.equal(q.level, 'high');
  },
  '切分頁的長空檔不算，並重新計時'() {
    const q = createQualityMonitor();
    run(q, 60, 10);
    for (let i = 0; i < 20; i++) { run(q, 20, 2); q.frame(5000); }
    assert.equal(q.level, 'high');
  },
  '變順要撐一陣子才一級一級升回來'() {
    const q = createQualityMonitor();
    until(q, 20, 'low');
    assert.equal(run(q, 60, 8), 'low');
    until(q, 60, 'medium', 10);
    assert.equal(run(q, 60, 8), 'medium');
    until(q, 60, 'high', 10);
  },
  '中間地帶（不卡也不夠順）不升也不降'() {
    const q = createQualityMonitor();
    until(q, 20, 'medium');
    assert.equal(run(q, 36, 120), 'medium');
  },
  '升級後很快又卡，下次等更久，但有上限'() {
    const q = createQualityMonitor();
    until(q, 20, 'medium');
    const waits = [];
    for (let i = 0; i < 8; i++) { waits.push(until(q, 60, 'high')); until(q, 20, 'medium'); }
    assert.ok(waits[1] > waits[0] * 1.5 && waits[2] > waits[1] * 1.5, waits.join());
    assert.ok(waits[7] < 310 && Math.abs(waits[7] - waits[6]) < 2, waits.join());
  },
  '升級後撐得住，等待時間恢復正常'() {
    const q = createQualityMonitor();
    until(q, 20, 'medium');
    const base = until(q, 60, 'high');
    until(q, 20, 'medium');
    assert.ok(until(q, 60, 'high') > base * 1.5);
    run(q, 60, 60);
    until(q, 20, 'medium');
    assert.ok(Math.abs(until(q, 60, 'high') - base) < 2);
  },
  '手動選擇不受 FPS 影響，選回自動才恢復'() {
    const q = createQualityMonitor();
    q.setMode('high');
    assert.equal(run(q, 10, 30), 'high');
    q.setMode('low');
    assert.equal(q.level, 'low');
    assert.equal(run(q, 60, 60), 'low');
    q.setMode('auto');
    assert.equal(q.level, 'high');
    until(q, 20, 'medium', 10);
  },
  '存檔裡的怪值當成自動'() {
    const q = createQualityMonitor('toString');
    assert.equal(q.mode, 'auto');
    assert.equal(createQualityMonitor(null).mode, 'auto');
    assert.equal(createQualityMonitor('low').level, 'low');
  },
  '按鈕循環'() {
    const seen = ['auto'];
    for (let i = 0; i < 4; i++) seen.push(nextMode(seen.at(-1)));
    assert.deepEqual(seen, ['auto', 'high', 'medium', 'low', 'auto']);
  },
  'busy：降級中或剛卡過'() {
    const q = createQualityMonitor();
    run(q, 60, 10);
    assert.equal(q.busy, false);
    run(q, 15, 2.5);
    assert.equal(q.busy, true);
    run(q, 60, 3);
    assert.equal(q.busy, false);
    q.setMode('low');
    assert.equal(q.busy, true);
  },
  '照片：至少隔 1 秒'() {
    const p = createPhotoQueue();
    p.push({ key: 'giant:1' }, 0); p.push({ key: 'giant:2' }, 0);
    assert.equal(p.next(0, false).key, 'giant:1');
    assert.equal(p.next(900, false), null);
    assert.equal(p.next(1000, false).key, 'giant:2');
    assert.equal(p.next(9000, false), null);
  },
  '照片：忙的時候延後，最多 4 秒'() {
    const p = createPhotoQueue();
    p.push({ key: 'ko:1' }, 0);
    assert.equal(p.next(3900, true), null);
    assert.equal(p.next(4000, true).key, 'ko:1');
  },
  '照片：重複的換成新的，但不重新等'() {
    const p = createPhotoQueue();
    p.push({ key: 'dark:1', n: 1 }, 0);
    p.push({ key: 'dark:1', n: 2 }, 3000);
    assert.equal(p.length, 1);
    assert.equal(p.next(4000, true).n, 2);
  },
  '照片：滿了先丟最舊的破土照'() {
    const p = createPhotoQueue();
    for (const k of ['giant:1', 'spawn:1', 'spawn:2', 'ko:1', 'dark:1', 'fight:1', 'giant:2']) p.push({ key: k }, 0);
    const out = [];
    for (let t = 0; p.length; t += 1000) out.push(p.next(t, false).key);
    assert.deepEqual(out, ['giant:1', 'spawn:2', 'ko:1', 'dark:1', 'fight:1', 'giant:2']);
  },
  '照片：沒有破土照可丟就丟最舊的；新來的破土照擠不進去'() {
    const p = createPhotoQueue();
    for (let i = 1; i <= 7; i++) p.push({ key: `giant:${i}` }, 0);
    p.push({ key: 'spawn:9' }, 0);
    assert.equal(p.length, 6);
    assert.equal(p.next(0, false).key, 'giant:2');
  },
  '照片：已經離場的直接跳過，不佔間隔'() {
    const p = createPhotoQueue();
    p.push({ key: 'ko:1', gone: true }, 0); p.push({ key: 'ko:2' }, 0);
    assert.equal(p.next(0, false, (x) => !x.gone).key, 'ko:2');
  },
};
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); } catch (e) { console.error(`✗ ${name}`); throw e; }
}
console.log(`quality ok（${Object.keys(tests).length} 項）`);
