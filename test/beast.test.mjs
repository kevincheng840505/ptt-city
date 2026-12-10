// 巨獸模型測試：幾何與材質要共用，但黑化、發光不能影響到別隻
import assert from 'node:assert/strict';
import { register } from 'node:module';

// 瀏覽器用 importmap 找 three，這裡用同樣的對應；只建模型不繪圖，所以不需要 WebGL
const three = new URL('../public/vendor/three.module.js', import.meta.url).href;
register('data:text/javascript,' + encodeURIComponent(
  `export const resolve = (s, c, next) => next(s === 'three' ? ${JSON.stringify(three)} : s, c);`));
const THREE = await import('three');
const { createBeast, createCrack } = await import('../public/beast.js');

const grad = new THREE.Texture();
const RED = '#e8322b', BLUE = '#1f7ae0';
const meshes = (b) => { const out = []; (b.root ?? b).traverse((o) => { if (o.isMesh) out.push(o); }); return out; };
// 一隻怪獸現在的長相：每個零件的顏色、發光
const look = (b) => meshes(b).map(({ material: m }) => [m.type, m.color.getHex(), m.emissive?.getHex(), m.emissiveIntensity, m.opacity]);
const isAcc = (m) => m.material.emissive && m.material.emissive.getHex() !== 0;

const tests = {
  '所有怪獸共用同一批幾何'() {
    const a = meshes(createBeast(RED, grad)), b = meshes(createBeast(RED, grad)), c = meshes(createBeast(BLUE, grad));
    assert.ok(a.length > 60);
    a.forEach((m, i) => { assert.equal(m.geometry, b[i].geometry); assert.equal(m.geometry, c[i].geometry); });
    // 同一隻身上尺寸相同的零件也只有一份
    const key = (m) => m.geometry.type + JSON.stringify(m.geometry.parameters);
    assert.equal(new Set(a.map((m) => m.geometry)).size, new Set(a.map(key)).size);
  },
  '同色怪獸只有會發光的強調色材質各自一份'() {
    const a = meshes(createBeast(RED, grad)), b = meshes(createBeast(RED, grad));
    a.forEach((m, i) => { if (isAcc(m)) assert.notEqual(m.material, b[i].material); else assert.equal(m.material, b[i].material); });
    assert.equal(new Set(a.filter(isAcc).map((m) => m.material)).size, 1);
    assert.equal(new Set([...a, ...b].map((m) => m.material)).size, 7); // 共用 5 種 + 強調色 2 份
  },
  '不同色、不同 gradientMap 不會拿錯材質'() {
    const a = meshes(createBeast(RED, grad)), b = meshes(createBeast(BLUE, grad));
    const glow = (list) => list.filter((m) => m.material.isMeshBasicMaterial && !m.material.transparent);
    assert.equal(glow(a).length, 10);
    assert.notEqual(glow(a)[0].material, glow(b)[0].material);
    const g2 = new THREE.Texture();
    for (const m of meshes(createBeast(RED, g2))) if (m.material.isMeshToonMaterial) assert.equal(m.material.gradientMap, g2);
  },
  '一隻黑化、發光不影響別隻，解除後完全復原'() {
    const a = createBeast(RED, grad), b = createBeast(RED, grad), c = createBeast(BLUE, grad);
    const before = [a, b, c].map(look);
    a.setDark(true); a.setDark(true);
    a.update(0, 1);
    assert.deepEqual(look(b), before[1]);
    assert.deepEqual(look(c), before[2]);
    assert.deepEqual(look(createBeast(RED, grad)), before[0], '之後生的怪獸也是正常色');
    c.setDark(true); c.update(0, 1);
    assert.deepEqual(look(a), look(c), '黑化後不分看板都一樣');
    a.setDark(false);
    meshes(a).filter(isAcc).forEach((m) => { m.material.emissiveIntensity = 0.35; });
    assert.deepEqual(look(a), before[0]);
  },
  '黑化的顏色和原本一樣'() {
    const b = createBeast(RED, grad);
    b.setDark(true);
    const glow = new THREE.Color('#b14bff').lerp(new THREE.Color('#f0d8ff'), 0.35).getHexString();
    const colors = new Set(meshes(b).map((m) => m.material.color.getHexString()));
    assert.deepEqual(colors, new Set(['3b2856', '55397a', 'b14bff', glow, 'fffaf0', '1d2b4a']));
  },
  '裂縫共用固定尺寸的幾何，光柱透明度各自獨立'() {
    const a = createCrack(RED, grad), b = createCrack(RED, grad);
    const fixed = (x) => meshes(x).filter((m) => m.geometry.type === 'CylinderGeometry');
    assert.equal(fixed(a).length, 3);
    fixed(a).forEach((m, i) => assert.equal(m.geometry, fixed(b)[i].geometry));
    assert.notEqual(fixed(a)[2].material, fixed(b)[2].material);
  },
};
for (const [name, fn] of Object.entries(tests)) {
  try { fn(); } catch (e) { console.error(`✗ ${name}`); throw e; }
}
console.log(`beast ok（${Object.keys(tests).length} 項）`);
