// 爆文巨獸引擎測試：規則單元測試 + 用示範資料跑 20 分鐘
import assert from 'node:assert/strict';
import { createKaiju, topicKeys } from '../public/kaiju.js';
import { DEMO_BOARDS, createDemo } from '../public/demo.js';

assert.deepEqual(topicKeys('[問卦] 颱風假'), ['颱風', '風假']);
assert.ok(topicKeys('Re: [新聞] iPhone 17 漲價').includes('iphone'));

const boards = [{ name: 'Gossiping' }, { name: 'HatePolitics' }, { name: 'cat' }];
const types = (acts) => acts.map((a) => a.type);
{
  const k = createKaiju({ boards });
  let t = 0, n = 0;
  const push = (post, board, title, tag = '推', user = 'u' + n) => k.ingest({ type: 'push', post, board, title, tag, text: '推推', user, pushes: ++n }, (t += 1000));
  // 不在名單上的看板不理
  assert.deepEqual(k.ingest({ type: 'push', post: 'x', board: 'Nope', title: 'a', tag: '推', pushes: 1 }, t), []);
  push('g1', 'Gossiping', '[新聞] 颱風假出爐');
  push('g1', 'Gossiping', '[新聞] 颱風假出爐');
  push('g1', 'Gossiping', '[新聞] 颱風假出爐');
  assert.equal(k.monsters.length, 0, '熱度不夠不生蛋');
  assert.ok(types(push('g1', 'Gossiping', '[新聞] 颱風假出爐')).includes('spawn'), '4 推生蛋');
  const g = k.monsters[0];
  assert.equal(g.stage, 'egg');
  while (n < 29) push('g1', 'Gossiping', '[新聞] 颱風假出爐');
  const acts = push('g1', 'Gossiping', '[新聞] 颱風假出爐');
  assert.ok(acts.some((a) => a.type === 'stage' && a.m.stage === 'young'), '30 推變幼獸');
  // 黑特那邊也在吵颱風假，噓很多 → 黑化
  let m = 0;
  const hp = (tag) => k.ingest({ type: 'push', post: 'h1', board: 'HatePolitics', title: '[討論] 颱風假放不放', tag, text: tag === '噓' ? '噓爆' : '好', user: 'h' + m, pushes: 30 + ++m }, (t += 1000));
  for (let i = 0; i < 4; i++) hp('推');
  for (let i = 0; i < 4; i++) hp('噓');
  const h = k.monsters.find((x) => x.board === 'HatePolitics');
  assert.ok(h, '黑特生出怪獸');
  assert.equal(h.stage, 'young', '已經 30 推以上直接是幼獸');
  assert.ok(h.dark, '噓多黑化');
  // 話題重疊 → 對決
  const f = k.tick((t += 5000));
  assert.ok(types(f).includes('fight'), '同話題開打');
  assert.ok(k.fight && g.fighting === h);
  // 推 = 出拳，打到 KO
  let ko = null;
  for (let i = 0; i < 40 && !ko; i++) ko = push('g1', 'Gossiping', '[新聞] 颱風假出爐').find((a) => a.type === 'ko');
  assert.ok(ko, '一直被推就會把對方打倒');
  assert.equal(ko.winner, g);
  assert.ok(!k.monsters.includes(h), '輸的退場');
  assert.equal(k.fight, null);
  // 沒人推 → 睡著
  const sleep = k.tick((t += 6 * 60e3));
  assert.ok(sleep.some((a) => a.type === 'leave' && a.m === g && a.quote === '推推'), '5 分鐘沒人推睡著、留下名言');
  assert.equal(k.monsters.length, 0);
  // 剛退場的文章短時間內不會再生
  for (let i = 0; i < 6; i++) push('g1', 'Gossiping', '[新聞] 颱風假出爐');
  assert.equal(k.monsters.length, 0, '退場冷卻');
  const hl = k.highlights(0, t);
  assert.ok(hl.length >= 3 && hl.some((x) => x.kind === 'ko'), '漫畫戰報要有 KO');
  assert.ok(hl.every((x, i) => i === 0 || hl[i - 1].time <= x.time), '依時間排序');
}

// 示範資料跑 20 分鐘（模擬時間）；示範資料用亂數，固定種子讓 CI 結果穩定
{
  let seed = 20261130;
  const realRandom = Math.random;
  Math.random = () => { seed = (seed + 0x6d2b79f5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  const k = createKaiju({ boards: DEMO_BOARDS });
  const next = createDemo();
  for (const ev of next.seeds) k.ingest(ev, 0);
  const seen = { spawn: 0, giant: 0, fight: 0, ko: 0, hit: 0, leave: 0, draw: 0 };
  let t = 0, maxAlive = 0;
  for (let i = 0; i < 20 * 60 * 3; i++) {
    t += 333;
    for (const a of k.ingest(next(), t)) { if (a.type in seen) seen[a.type]++; if (a.type === 'stage' && a.m.stage === 'giant') seen.giant++; }
    if (i % 6 === 0) for (const a of k.tick(t)) if (a.type in seen) seen[a.type]++;
    maxAlive = Math.max(maxAlive, k.monsters.length);
  }
  console.log('示範 20 分鐘：', seen, '同時最多', maxAlive, '隻');
  assert.ok(maxAlive <= k.opts.maxMonsters, '不超過上限');
  assert.ok(seen.spawn >= 4, '要有怪獸出生');
  assert.ok(seen.giant >= 2, '要有巨獸');
  assert.ok(seen.fight >= 1, '要有對決');
  assert.ok(seen.hit >= 10, '要有出拳');
  Math.random = realRandom;
}
console.log('kaiju ok');
