// Q 版小人產生器：依帳號 ID 決定外型，同一個 ID 永遠長一樣。
// 每個小人把靜態部位合併成一個帶頂點顏色的幾何體，手腳另外做成可擺動的幾何體，以減少繪製次數。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

export const avatarMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });

const SKINS = ['#ffe3cc', '#f7d2b0', '#f7d2b0', '#eec19a', '#eec19a', '#d9a47c', '#b47a55'];
const HAIR = ['#17171b', '#17171b', '#17171b', '#2a201b', '#3b2a1f', '#5b3a24', '#8b5a2b', '#c49a5a', '#d68aae', '#a3a7ad', '#2f4da0', '#b5402f'];
const TOPS = ['#1f2a44', '#f3f3f0', '#202124', '#8a8f98', '#d8c7a8', '#b8322f', '#d9a521', '#3f6b4f', '#8fb3d9', '#e8a0b4', '#5a4a7a', '#e46a2e', '#2e7d7a', '#f0e2c0', '#6d3b2a'];
const BOTTOMS = ['#2d3e5e', '#1d2433', '#20201f', '#bfa77a', '#5b6470', '#3c4f3a', '#6b4a3a'];
const SKIRTS = ['#20201f', '#2d3e5e', '#b8322f', '#d8c7a8', '#e8a0b4', '#5a4a7a', '#8a8f98'];
const SHOES = ['#f2f2f2', '#1a1a1a', '#6b4a2b', '#c0392b', '#2f4da0'];
const HATS = ['#202124', '#f3f3f0', '#b8322f', '#2f4da0', '#d9a521', '#3f6b4f', '#e8a0b4'];
const HELMETS = ['#e94f86', '#3cb371', '#f2f2f2', '#2f4da0', '#f0c419', '#202124'];
const BAGS = ['#202124', '#2d3e5e', '#b8322f', '#6b4a2b', '#3f6b4f', '#d9a521', '#8a8f98'];

const makeG = (n) => ({
  sphere: new THREE.SphereGeometry(1, n, Math.ceil(n * 0.7)),
  hemi: new THREE.SphereGeometry(1, n, Math.ceil(n / 2), 0, Math.PI * 2, 0, Math.PI / 2),
  bob: new THREE.SphereGeometry(1, n, Math.ceil(n * 0.65), Math.PI * 0.8, Math.PI * 1.4, 0, Math.PI * 0.62),
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, Math.max(6, n - 4)),
  cone: new THREE.ConeGeometry(1, 1, Math.max(6, n - 4)),
  torus: new THREE.TorusGeometry(1, 0.22, 4, Math.max(8, n)),
});
const G_HI = makeG(14), G_LO = makeG(7); // 路人用低面數，遠看差不多，效能好很多

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler();
function part(geo, color, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, s } = {}) {
  const g = geo.clone();
  if (s !== undefined) sx = sy = sz = s;
  g.applyMatrix4(_m.compose(new THREE.Vector3(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return g;
}

function rand(seed) {
  let s = seed >>> 0 || 1;
  const r = () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
  r.pick = (a) => a[Math.floor(r() * a.length)];
  r.chance = (p) => r() < p;
  return r;
}

// 回傳 { body, leg, armL, armR, poseL, poseR, hipY, shoulderX, shoulderY, scale, top }
// 原點在腳底，面向 +z
export function buildAvatar(seed, low = false) {
  const G = low ? G_LO : G_HI;
  const r = rand(seed);
  const kid = r.chance(0.08);
  const elder = !kid && r.chance(0.1);
  const skin = r.pick(SKINS);
  const hair = elder ? r.pick(['#d8d8d8', '#a3a7ad', '#f0f0f0']) : r.pick(HAIR);
  const top = r.pick(TOPS);
  const skirt = r.chance(0.28);
  const bottom = skirt ? r.pick(SKIRTS) : r.pick(BOTTOMS);
  const shoe = r.pick(SHOES);
  const w = 0.88 + r() * 0.32; // 胖瘦
  const tall = kid ? 0.75 : 0.9 + r() * 0.22;

  const hipY = 0.6;
  const torsoH = 0.95 * (0.9 + r() * 0.2);
  const neckY = hipY + torsoH;
  const headR = 0.8;
  const headY = neckY + headR * 0.92;
  const parts = [];

  // 身體
  parts.push(part(G.cyl, top, { y: hipY + torsoH / 2, sx: 0.5 * w, sy: torsoH, sz: 0.42 * w }));
  parts.push(part(G.sphere, top, { y: neckY - 0.05, sx: 0.52 * w, sy: 0.2, sz: 0.44 * w }));
  if (r.chance(0.35)) parts.push(part(G.box, r.pick(TOPS), { y: hipY + torsoH * 0.55, z: 0.4 * w, sx: 0.45 * w, sy: torsoH * 0.5, sz: 0.06 })); // 印花/外套內搭
  if (skirt) parts.push(part(G.cone, bottom, { y: hipY + 0.05, sx: 0.72 * w, sy: 0.7, sz: 0.66 * w }));
  else parts.push(part(G.cyl, bottom, { y: hipY + 0.08, sx: 0.52 * w, sy: 0.22, sz: 0.44 * w }));

  // 頭與臉
  parts.push(part(G.sphere, skin, { y: headY, s: headR }));
  const eyeY = headY - 0.02;
  for (const sx of [-1, 1]) {
    parts.push(part(G.sphere, '#16161a', { x: sx * 0.27, y: eyeY, z: headR * 0.9, s: 0.1 }));
    if (r.chance(0.5)) parts.push(part(G.sphere, '#f4a3a3', { x: sx * 0.45, y: eyeY - 0.2, z: headR * 0.8, sx: 0.13, sy: 0.07, sz: 0.05 })); // 腮紅
  }
  const mask = r.chance(0.15);
  if (mask) parts.push(part(G.box, r.pick(['#f3f3f0', '#cfe3f0', '#202124', '#e8a0b4']), { y: headY - 0.32, z: headR * 0.72, sx: 0.66, sy: 0.34, sz: 0.3 }));
  else parts.push(part(G.box, '#a0524a', { y: headY - 0.3, z: headR * 0.92, sx: 0.16, sy: 0.04, sz: 0.04 }));
  if (r.chance(elder ? 0.6 : 0.28)) {
    const frame = r.pick(['#16161a', '#6b4a2b', '#b0b0b0', '#c0392b']);
    for (const sx of [-1, 1]) parts.push(part(G.torus, frame, { x: sx * 0.27, y: eyeY, z: headR * 0.95, s: 0.17 }));
    parts.push(part(G.box, frame, { y: eyeY, z: headR * 0.98, sx: 0.2, sy: 0.04, sz: 0.04 }));
  }

  // 髮型 / 帽子
  const hatType = r.chance(0.3) ? r.pick(['cap', 'beanie', 'helmet', 'bucket']) : null;
  const style = elder && r.chance(0.4) ? 'buzz' : r.pick(['short', 'short', 'long', 'bob', 'bun', 'pony', 'spiky', 'buzz', 'long']);
  const hairBase = { y: headY + 0.05, rx: -0.28, s: headR * 1.06 };
  if (hatType !== 'helmet') {
    if (style === 'bob') parts.push(part(G.bob, hair, { y: headY + 0.02, s: headR * 1.1 }));
    else parts.push(part(G.hemi, hair, style === 'buzz' ? { y: headY + 0.08, rx: -0.2, s: headR * 1.02 } : hairBase));
    if (style === 'long') parts.push(part(G.box, hair, { y: headY - 0.45, z: -0.42, sx: 1.45, sy: 1.25, sz: 0.55 }));
    if (style === 'bun' && !hatType) parts.push(part(G.sphere, hair, { y: headY + 0.85, z: -0.25, s: 0.34 }));
    if (style === 'pony') parts.push(part(G.cyl, hair, { y: headY - 0.1, z: -0.95, rx: 0.5, sx: 0.17, sy: 0.9, sz: 0.17 }));
    if (style === 'spiky' && !hatType) for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      parts.push(part(G.cone, hair, { x: Math.cos(a) * 0.4, y: headY + 0.75, z: Math.sin(a) * 0.4 - 0.1, rx: Math.sin(a) * 0.5, rz: -Math.cos(a) * 0.5, sx: 0.22, sy: 0.55, sz: 0.22 }));
    }
  }
  const hatC = r.pick(HATS);
  if (hatType === 'cap') {
    parts.push(part(G.hemi, hatC, { y: headY + 0.12, s: headR * 1.1 }));
    parts.push(part(G.box, hatC, { y: headY + 0.18, z: headR * 0.95, sx: 1.1, sy: 0.07, sz: 0.75 }));
  } else if (hatType === 'beanie') {
    parts.push(part(G.hemi, hatC, { y: headY + 0.1, sx: headR * 1.1, sy: headR * 1.25, sz: headR * 1.1 }));
    parts.push(part(G.sphere, '#f3f3f0', { y: headY + 1.15, s: 0.2 }));
  } else if (hatType === 'bucket') {
    parts.push(part(G.cyl, hatC, { y: headY + 0.42, sx: 0.85, sy: 0.6, sz: 0.85 }));
    parts.push(part(G.cyl, hatC, { y: headY + 0.15, sx: 1.25, sy: 0.06, sz: 1.25 }));
  } else if (hatType === 'helmet') {
    // 騎機車的安全帽
    const hc = r.pick(HELMETS);
    parts.push(part(G.hemi, hc, { y: headY - 0.05, s: headR * 1.22 }));
    parts.push(part(G.box, '#202124', { y: headY - 0.02, z: headR * 0.95, sx: 1.2, sy: 0.12, sz: 0.25 }));
  }

  // 背包 / 側背包
  const bag = r.chance(0.32) ? r.pick(['backpack', 'backpack', 'tote']) : null;
  if (bag === 'backpack') parts.push(part(G.box, r.pick(BAGS), { y: hipY + torsoH * 0.55, z: -0.45 * w - 0.2, sx: 0.8 * w, sy: torsoH * 0.85, sz: 0.4 }));
  if (bag === 'tote') parts.push(part(G.box, r.pick(['#d8c7a8', '#f3f3f0', '#202124']), { x: 0.62 * w, y: hipY + 0.05, sx: 0.12, sy: 0.65, sz: 0.55 }));

  // 腳：褲管 + 鞋子，原點在髖部
  const legParts = [
    part(G.box, skirt ? (r.chance(0.5) ? skin : '#2a2a2e') : bottom, { y: -0.3, sx: 0.26 * w, sy: 0.6, sz: 0.28 }),
    part(G.box, shoe, { y: -0.56, z: 0.07, sx: 0.3 * w, sy: 0.14, sz: 0.42 }),
  ];

  // 手：原點在肩膀，往下垂；有些人拿東西
  const sleeve = r.chance(0.5) ? top : skin;
  const arm = (item) => {
    const p = [part(G.cyl, sleeve, { y: -0.3, sx: 0.13, sy: 0.6, sz: 0.13 }), part(G.sphere, skin, { y: -0.66, s: 0.15 })];
    if (item === 'tea') { // 珍珠奶茶
      p.push(part(G.cyl, '#c8a27a', { y: -0.75, z: 0.12, sx: 0.17, sy: 0.4, sz: 0.17 }));
      p.push(part(G.cyl, '#f3f3f0', { y: -0.53, z: 0.12, sx: 0.18, sy: 0.04, sz: 0.18 }));
      p.push(part(G.cyl, '#202124', { y: -0.42, z: 0.12, sx: 0.03, sy: 0.25, sz: 0.03 }));
    }
    if (item === 'phone') p.push(part(G.box, '#202124', { y: -0.78, z: 0.05, sx: 0.22, sy: 0.04, sz: 0.36 }));
    if (item === 'umbrella') {
      // 手舉起來時傘柄往手的延伸方向（局部 -y），傘面尖端朝上
      p.push(part(G.cyl, '#3a3a3a', { y: -1.5, sx: 0.03, sy: 1.8, sz: 0.03 }));
      p.push(part(G.cone, r.pick(['#2f4da0', '#b8322f', '#3f6b4f', '#f0c419', '#e8a0b4', '#202124']), { y: -2.45, rx: Math.PI, sx: 1.4, sy: 0.55, sz: 1.4 }));
    }
    if (item === 'bag') p.push(part(G.box, r.pick(['#f3f3f0', '#d8c7a8']), { y: -0.95, sx: 0.4, sy: 0.45, sz: 0.2 })); // 塑膠袋/便當
    return mergeGeometries(p);
  };
  const itemR = r.chance(0.16) ? 'tea' : r.chance(0.2) ? 'phone' : r.chance(0.08) ? 'bag' : null;
  const itemL = r.chance(0.07) ? 'umbrella' : null;
  const result = {
    body: mergeGeometries(parts),
    leg: mergeGeometries(legParts),
    armL: arm(itemL),
    armR: arm(itemR),
    poseL: itemL === 'umbrella' ? 'up' : 'swing',
    poseR: itemR === 'phone' ? 'phone' : itemR === 'tea' ? 'hold' : 'swing',
    hipY,
    shoulderX: 0.5 * w + 0.1,
    shoulderY: neckY - 0.12,
    legX: 0.17 * w,
    scale: tall,
    top: headY + headR + (hatType ? 0.4 : 0.2),
    helmet: hatType === 'helmet',
  };
  for (const g of parts.concat(legParts)) g.dispose();
  return result;
}

// 路人用：手腳也併成一個幾何體（不擺動），可以用 InstancedMesh 大量繪製
export function mergedAvatar(seed) {
  const a = buildAvatar(seed, true);
  const place = (g, x, y, rx = 0) => g.clone().applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)), new THREE.Vector3(1, 1, 1)));
  const armRx = (pose) => (pose === 'up' ? -2.6 : pose === 'phone' ? -1.2 : pose === 'hold' ? -0.5 : 0);
  const geo = mergeGeometries([
    a.body,
    place(a.leg, -a.legX, a.hipY, 0.25),
    place(a.leg, a.legX, a.hipY, -0.25),
    place(a.armL, -a.shoulderX, a.shoulderY, armRx(a.poseL) || -0.3),
    place(a.armR, a.shoulderX, a.shoulderY, armRx(a.poseR) || 0.3),
  ]);
  geo.scale(a.scale, a.scale, a.scale);
  for (const g of [a.body, a.leg, a.armL, a.armR]) g.dispose();
  return geo;
}

export const armRest = { swing: 0, up: -2.6, phone: -1.2, hold: -0.5 };
