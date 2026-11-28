// 板戰引擎測試：地圖、開局分配、用示範資料打 15 分鐘
import assert from 'node:assert/strict';
import { buildHexMap, assignBoards } from '../public/hexmap.js';
import { createWar, topicKeys } from '../public/war.js';
import { DEMO_BOARDS, createDemo } from '../public/demo.js';

const map = buildHexMap();
assert.ok(map.cells.length > 550 && map.cells.length < 700, `格子數 ${map.cells.length}`);
assert.ok(map.cells.some((c) => c.island === '澎湖'), '要有澎湖');
assert.ok(map.cells.some((c) => c.elev > 0.8), '要有高山');

const start = assignBoards(map, DEMO_BOARDS);
assert.equal(new Set(start.capitals).size, DEMO_BOARDS.length, '主城不重複');
assert.ok([...start.owner].every((o) => o >= 0 && o < DEMO_BOARDS.length), '每一格都有主人');
for (let i = 0; i < DEMO_BOARDS.length; i++) {
  // 本島領土要連在一起
  const mine = map.cells.filter((c) => start.owner[c.id] === i && !c.island);
  const seen = new Set([start.capitals[i]]);
  const stack = [start.capitals[i]];
  while (stack.length) for (const n of map.cells[stack.pop()].nb) if (start.owner[n] === i && !seen.has(n)) { seen.add(n); stack.push(n); }
  assert.ok(seen.size >= mine.length, `${DEMO_BOARDS[i].name} 領土不連續`);
}
const gossip = start.start[0], cat = start.start[DEMO_BOARDS.findIndex((b) => b.name === 'cat')];
assert.ok(gossip > cat * 3, '大板開局格子要比小板多');

assert.deepEqual(topicKeys('[問卦] 颱風假'), ['颱風', '風假']);
assert.ok(topicKeys('Re: [新聞] iPhone 17 漲價').includes('iphone'));

const war = createWar({ map, boards: DEMO_BOARDS, ...start });
const next = createDemo();
let t = Date.UTC(2026, 10, 28, 4, 0, 0);
const end = t + 15 * 60e3;
const seen = {};
for (const ev of next.seeds) war.ingest(ev, t);
let tick = t;
while (t < end) {
  t += 150 + Math.random() * 450;
  for (const a of war.ingest(next(), t)) seen[a.type] = (seen[a.type] || 0) + 1;
  while (tick < t) { tick += 250; for (const a of war.tick(tick)) seen[a.type] = (seen[a.type] || 0) + 1; }
}
assert.ok(seen.war >= 2, `應該要開戰，實際 ${seen.war}`);
assert.ok(seen.flip >= 10, `應該要有格子換旗，實際 ${seen.flip}`);
assert.ok(seen.shell > 0 && seen.supply > 0 && seen.tower > 0, '砲擊、補給、塔樓都要出現');
start.capitals.forEach((c, i) => assert.equal(war.owner[c], i, '主城不會被打下'));
assert.equal(war.count.reduce((a, b) => a + b, 0), map.cells.length, '格數總和不變');
for (let i = 0; i < DEMO_BOARDS.length; i++) assert.equal(war.count[i], [...war.owner].filter((o) => o === i).length, '計數要和地圖一致');

// 每日 6 點重置
const reset = war.tick(Date.UTC(2026, 10, 28, 22, 30)); // 台灣隔天早上 6:30
if (new Date(Date.UTC(2026, 10, 28, 22, 30)).getHours() >= 6) {
  assert.ok(reset.some((a) => a.type === 'reset'), '過了早上 6 點要重置');
  assert.deepEqual([...war.count], [...war.startCount]);
}
console.log('war ok', seen);
