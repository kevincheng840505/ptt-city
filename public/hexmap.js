// 台灣島六角格：產生格子、相鄰關係，並把看板分配成開局領土。
// 純邏輯，不依賴 three.js，瀏覽器和 node 測試都能用。

import { projMainland, projIslands, inPoly, elevation, nearestPlace, project, BOARD_PINS } from './taiwan.js';

export const HEX_R = 4.8; // 六角格外接圓半徑（公里）
const SQ3 = Math.sqrt(3);
const DIRS = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];

export function hexCenter(q, r, R = HEX_R) {
  return [R * SQ3 * (q + r / 2), R * 1.5 * r];
}

// 回傳 { cells, byKey }；cell = { id, q, r, x, z, elev, island, place, nb: [id] }
export function buildHexMap(R = HEX_R) {
  const cells = [], byKey = new Map();
  const polys = [{ poly: projMainland, island: null }, ...projIslands.map((i) => ({ poly: i.poly, island: i.name }))];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const { poly } of polys) for (const [x, z] of poly) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minZ = Math.min(minZ, z); maxZ = Math.max(maxZ, z);
  }
  const rMin = Math.floor(minZ / (1.5 * R)) - 1, rMax = Math.ceil(maxZ / (1.5 * R)) + 1;
  for (let r = rMin; r <= rMax; r++) {
    const qMin = Math.floor(minX / (R * SQ3) - r / 2) - 1, qMax = Math.ceil(maxX / (R * SQ3) - r / 2) + 1;
    for (let q = qMin; q <= qMax; q++) {
      const [x, z] = hexCenter(q, r, R);
      const hit = polys.find((p) => inPoly([x, z], p.poly));
      if (!hit) continue;
      const cell = { id: cells.length, q, r, x, z, elev: hit.island ? 0.05 : elevation(x, z), island: hit.island, place: nearestPlace(x, z), nb: [] };
      cells.push(cell);
      byKey.set(`${q},${r}`, cell.id);
    }
  }
  for (const c of cells) for (const [dq, dr] of DIRS) {
    const n = byKey.get(`${c.q + dq},${c.r + dr}`);
    if (n !== undefined) c.nb.push(n);
  }
  return { cells, byKey, R };
}

// 同類型的看板放一起：依分類分組，大組在前；組內依人氣
function orderBoards(boards) {
  const groups = new Map();
  for (const b of boards) {
    const k = groupOf(b);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(b);
  }
  const gs = [...groups.values()].map((g) => g.sort((a, b) => b.nuser - a.nuser));
  gs.sort((a, b) => b[0].nuser - a[0].nuser);
  return gs.flat();
}

const GROUP = [
  [/八卦|綜合|政治|軍事|新聞|黑特/, '時事'], [/閒談|遊戲|動漫|電玩|LoL|Steam/, '動漫遊戲'], [/棒球|籃球|運動|足球/, '運動'],
  [/學術|股|省錢|理財|工作|房屋|卡/, '錢與工作'], [/美食|旅遊|汽車|通訊|手機|電腦|購物/, '生活'],
  [/聊天|感情|婚姻|親子|韓星|娛樂|笑話|寵物|靈異/, '心情'],
];
export function groupOf(b) {
  const s = `${b.cls || ''} ${b.name}`;
  for (const [re, g] of GROUP) if (re.test(s)) return g;
  return b.cls || '其他';
}

// 開局分配：回傳 { owner: Int16Array(cell→board index), capitals: [cellId] }
// 1. 地區看板釘在真實位置；其他看板的主城用「最遠點取樣」散開，再依緯度由北到南排，讓同組看板當鄰居
// 2. 各看板從主城向外長，人越多開局格子越多；山區比較難長過去
export function assignBoards(map, boards) {
  const { cells } = map;
  const land = cells.filter((c) => !c.island);
  const ordered = orderBoards(boards);
  const capitals = new Array(boards.length);
  const taken = new Set();
  const nearestCell = (x, z, pool) => pool.reduce((best, c) => ((c.x - x) ** 2 + (c.z - z) ** 2 < (best.x - x) ** 2 + (best.z - z) ** 2 ? c : best));

  const free = [];
  for (const b of ordered) {
    const pin = BOARD_PINS[b.name];
    const i = boards.indexOf(b);
    if (pin) {
      const [x, z] = project(pin[0], pin[1]);
      const pool = (pin[0] < 120 ? cells.filter((c) => c.island) : land).filter((c) => !taken.has(c.id));
      const c = nearestCell(x, z, pool.length ? pool : land);
      capitals[i] = c.id; taken.add(c.id);
    } else free.push(i);
  }

  // 主城候選：避開高山，最遠點取樣，從台北附近開始
  const lowland = land.filter((c) => c.elev < 0.45);
  const seeds = [];
  const [tx, tz] = project(121.52, 25.04);
  const dist = new Map(lowland.map((c) => [c.id, Infinity]));
  const relax = (s) => { for (const c of lowland) dist.set(c.id, Math.min(dist.get(c.id), (c.x - s.x) ** 2 + (c.z - s.z) ** 2)); };
  for (const id of taken) relax(cells[id]);
  if (!taken.size && free.length) { const s = nearestCell(tx, tz, lowland); seeds.push(s); relax(s); }
  while (seeds.length < free.length) {
    const s = lowland.reduce((a, c) => (dist.get(c.id) > dist.get(a.id) ? c : a));
    seeds.push(s); relax(s);
  }
  // 由北到南（同緯度帶內由西到東）配對，讓排序相鄰的同組看板在地圖上也相鄰
  const band = 30;
  seeds.sort((a, b) => Math.floor(a.z / band) - Math.floor(b.z / band) || a.x - b.x);
  free.forEach((bi, k) => { capitals[bi] = seeds[k].id; });

  // 成長
  const owner = new Int16Array(cells.length).fill(-1);
  const weight = boards.map((b) => Math.sqrt(Math.max(50, b.nuser || 50)));
  const wsum = weight.reduce((a, b) => a + b, 0);
  const quota = weight.map((w) => Math.max(4, Math.round((w / wsum) * land.length)));
  const count = new Array(boards.length).fill(0);
  const frontier = boards.map(() => []);
  boards.forEach((_, i) => {
    const c = capitals[i];
    owner[c] = i; count[i] = 1;
    frontier[i].push(c);
  });
  const cost = (c) => 1 + c.elev * 3;
  // 每一步讓「目前格數 / 應得格數」最低的看板長一格，大板一開始就會先搶到空間
  const done = new Array(boards.length).fill(false);
  for (;;) {
    let i = -1, ratio = Infinity;
    for (let k = 0; k < boards.length; k++) if (!done[k] && count[k] / quota[k] < ratio) { ratio = count[k] / quota[k]; i = k; }
    if (i < 0) break;
    const cap = cells[capitals[i]];
    let best = -1, bd = Infinity;
    for (const f of frontier[i]) for (const n of cells[f].nb) {
      if (owner[n] !== -1) continue;
      const c = cells[n];
      const d = Math.hypot(c.x - cap.x, c.z - cap.z) * cost(c);
      if (d < bd) { bd = d; best = n; }
    }
    if (best < 0) { done[i] = true; continue; }
    owner[best] = i; count[i]++; frontier[i].push(best);
    frontier[i] = frontier[i].filter((f) => cells[f].nb.some((n) => owner[n] === -1));
  }
  // 還沒人要的格子（例如離島）：給人最少的看板
  for (const c of cells) if (owner[c.id] === -1) {
    const nbOwner = c.nb.map((n) => owner[n]).find((o) => o >= 0);
    owner[c.id] = nbOwner ?? count.indexOf(Math.min(...count));
    count[owner[c.id]]++;
  }
  return { owner, capitals, start: count };
}
