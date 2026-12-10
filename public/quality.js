// 畫質決策：看影格時間決定要不要降畫質，以及戰報照片什麼時候拍。純邏輯，不碰 DOM 和 THREE，時間都由外面傳進來。

export const LEVELS = ['high', 'medium', 'low'];
// pixelRatio 是上限；normalScale 是法線圖（描邊用）相對畫面的解析度
export const QUALITY = {
  high: { pixelRatio: 2, samples: 4, normalScale: 1 },
  medium: { pixelRatio: 1, samples: 2, normalScale: 1 },
  low: { pixelRatio: 1, samples: 0, normalScale: 0.5 },
};
const MODES = ['auto', ...LEVELS];
export const nextMode = (mode) => MODES[(MODES.indexOf(mode) + 1) % MODES.length];

const GAP = 2000; // 超過這麼久沒畫面（切分頁）就重新計時
const SETTLE = 2000; // 剛開始或剛換畫質時會卡一下，先不算
const BUCKET = 1000; // 每秒結算一次平均 FPS
const LOW_FPS = 28, LOW_FOR = 3; // 連續 3 秒低於 28 → 降一級
const GOOD_FPS = 45, GOOD_FOR = 10; // 連續 10 秒高於 45 → 升一級
const MAX_GOOD_FOR = 300;
const TRIAL = 30e3; // 升上去後 30 秒內又降回來，算升級失敗，下次等兩倍久

export function createQualityMonitor(initialMode = 'auto') {
  let mode, idx, settle, time, frames, low, good, lagging;
  let need; // 升到某一級之前要順多少秒
  let trial = null; // 升級後的觀察期：{ idx, ms }
  const resetCount = () => { time = frames = low = good = 0; lagging = false; };
  const moveTo = (i) => { idx = i; settle = SETTLE; resetCount(); };

  function setMode(m) {
    mode = MODES.includes(m) ? m : 'auto';
    need = LEVELS.map(() => GOOD_FOR);
    trial = null;
    moveTo(mode === 'auto' ? 0 : LEVELS.indexOf(mode));
  }
  function degrade() {
    if (trial?.idx === idx) need[idx] = Math.min(MAX_GOOD_FOR, need[idx] * 2);
    trial = null;
    moveTo(idx + 1);
  }
  function recover() {
    moveTo(idx - 1);
    trial = { idx, ms: 0 };
  }
  // 每一格呼叫一次，ms 是沒有設上限的影格時間
  function frame(ms) {
    if (!(ms > 0)) return;
    if (ms > GAP) return resetCount();
    if (trial && (trial.ms += ms) > TRIAL) { need[trial.idx] = GOOD_FOR; trial = null; }
    if (settle > 0) { settle -= ms; return; }
    time += ms; frames++;
    if (time < BUCKET) return;
    const fps = frames * 1000 / time, sec = time / 1000;
    time = frames = 0;
    lagging = fps < LOW_FPS;
    low = lagging ? low + sec : 0;
    good = fps > GOOD_FPS ? good + sec : 0;
    if (mode !== 'auto') return;
    if (low >= LOW_FOR && idx < LEVELS.length - 1) degrade();
    else if (idx > 0 && good >= need[idx - 1]) recover();
  }
  setMode(initialMode);
  return {
    frame, setMode,
    get mode() { return mode; },
    get level() { return LEVELS[idx]; },
    get busy() { return idx > 0 || lagging; },
  };
}

// 戰報照片每張都要多畫一次整個場景，所以排隊慢慢拍
export function createPhotoQueue({ gap = 1000, maxDefer = 4000, cap = 6 } = {}) {
  const items = []; // { item, at }
  let last = -Infinity;
  return {
    get length() { return items.length; },
    push(item, t) {
      const old = items.find((x) => x.item.key === item.key);
      if (old) { old.item = item; return; } // 沿用原本的排隊時間，才不會一直往後延
      items.push({ item, at: t });
      if (items.length <= cap) return;
      const spawn = items.findIndex((x) => x.item.key.startsWith('spawn:'));
      items.splice(Math.max(0, spawn), 1);
    },
    // 現在該拍哪張；還不該拍就回傳 null。忙的時候先等，但排隊超過 maxDefer 就照拍
    next(t, busy, valid = () => true) {
      while (items.length && !valid(items[0].item)) items.shift();
      if (!items.length || t - last < gap) return null;
      if (busy && t - items[0].at < maxDefer) return null;
      last = t;
      return items.shift().item;
    },
  };
}
