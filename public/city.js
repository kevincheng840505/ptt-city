// 漫畫城市：4×4 個街區，一個看板一個街區，每區 3×3 塊地。大樓會被怪獸踩倒，過一陣子再蓋回來。
import * as THREE from 'three';
import { LAYER_FX } from './comicfx.js';

export const LOT = 10, ROAD = 8, GRID = 4, LOTS = 3;
export const BLOCK = LOT * LOTS, PITCH = BLOCK + ROAD, SIZE = GRID * PITCH - ROAD;
const HALF = SIZE / 2;
const REBUILD = 90e3;

const BLUES = ['#8fbbe6', '#7fb0e2', '#9fc7ee', '#86b5e4'];
const RUBBLE = new THREE.Color('#a59b8a');

export function districtCenter(d) {
  const gx = d % GRID, gz = Math.floor(d / GRID);
  return new THREE.Vector3(-HALF + gx * PITCH + BLOCK / 2, 0, -HALF + gz * PITCH + BLOCK / 2);
}

// 中間四區給最熱門的看板
export const DISTRICT_ORDER = [5, 6, 9, 10, 1, 2, 4, 8, 7, 11, 13, 14, 0, 3, 12, 15];

export function buildCity(scene, gradientMap) {
  const toon = (c) => new THREE.MeshToonMaterial({ color: c, gradientMap });
  // 底座
  const base = new THREE.Mesh(new THREE.BoxGeometry(SIZE + 16, 6, SIZE + 16), [toon('#1d2b4a'), toon('#1d2b4a'), toon('#efe0bd'), toon('#1d2b4a'), toon('#2b3a5c'), toon('#2b3a5c')]);
  base.position.y = -3;
  scene.add(base);
  const slabGeo = new THREE.BoxGeometry(BLOCK, 0.8, BLOCK);
  const slabMat = toon('#fff6dc');
  for (let d = 0; d < GRID * GRID; d++) {
    const s = new THREE.Mesh(slabGeo, slabMat);
    s.position.copy(districtCenter(d)).setY(0.4);
    scene.add(s);
  }
  // 大樓（一塊地一棟），屋頂另外一層淺色
  const n = GRID * GRID * LOTS * LOTS;
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const bodies = new THREE.InstancedMesh(box, new THREE.MeshToonMaterial({ gradientMap }), n);
  const roofs = new THREE.InstancedMesh(box, toon('#fff6dc'), n);
  bodies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  roofs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  bodies.frustumCulled = roofs.frustumCulled = false;
  scene.add(bodies, roofs);
  const lots = [];
  for (let d = 0; d < GRID * GRID; d++) {
    const c = districtCenter(d);
    for (let i = 0; i < LOTS; i++) for (let j = 0; j < LOTS; j++) {
      lots.push({ d, x: c.x + (i - 1) * LOT, z: c.z + (j - 1) * LOT, w: 5.5 + Math.random() * 2, dpt: 5.5 + Math.random() * 2, h: 8, cur: 8, color: new THREE.Color(BLUES[(i * 3 + j + d) % BLUES.length]), down: 0, rebuildAt: 0 });
    }
  }
  // 地上的區名
  const labels = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  function write() {
    lots.forEach((l, i) => {
      const h = Math.max(0.6, l.cur);
      m4.compose(v.set(l.x, 0.8, l.z), q, sc.set(l.w, h, l.dpt));
      bodies.setMatrixAt(i, m4);
      m4.compose(v.set(l.x, 0.8 + h, l.z), q, sc.set(l.w * 1.06, l.down ? 0.01 : 0.8, l.dpt * 1.06));
      roofs.setMatrixAt(i, m4);
      bodies.setColorAt(i, l.down ? RUBBLE : l.color);
    });
    bodies.instanceMatrix.needsUpdate = roofs.instanceMatrix.needsUpdate = true;
    bodies.instanceColor.needsUpdate = true;
  }

  function label(text) {
    const cv = document.createElement('canvas');
    cv.width = 512; cv.height = 96;
    const g = cv.getContext('2d');
    g.font = '900 64px "Noto Sans TC", sans-serif';
    g.fillStyle = 'rgba(29,43,74,.55)';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, 256, 52);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(26, 26 * 96 / 512), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    m.rotation.x = -Math.PI / 2;
    m.layers.set(LAYER_FX);
    return m;
  }

  // 依看板熱度決定大樓高度
  function setBoards(list) {
    for (const l of labels) { l.removeFromParent(); l.material.map.dispose(); }
    labels.length = 0;
    const maxU = Math.max(1, ...list.map((b) => b.nuser || 1));
    const districtOf = new Map();
    list.forEach((b, k) => {
      const d = DISTRICT_ORDER[k];
      districtOf.set(b.name, d);
      const pop = Math.sqrt((b.nuser || 1) / maxU);
      for (const l of lots) if (l.d === d) { l.h = 3 + Math.random() * 5 + pop * (5 + Math.random() * 12); l.cur = l.h; l.down = 0; }
      const lb = label(b.short || b.name);
      const c = districtCenter(d);
      lb.position.set(c.x, 0.9, c.z + BLOCK / 2 + ROAD / 2);
      scene.add(lb);
      labels.push(lb);
    });
    for (const l of lots) if (![...districtOf.values()].includes(l.d)) { l.h = 2.5 + Math.random() * 3; l.cur = l.h; }
    write();
    return districtOf;
  }

  // 踩倒半徑內的大樓，回傳倒了幾棟
  function crush(x, z, r, now) {
    let n = 0;
    for (const l of lots) {
      if (l.down) continue;
      if (Math.hypot(l.x - x, l.z - z) < r) { l.down = 1; l.cur = 1.2; l.rebuildAt = now + REBUILD + Math.random() * 20e3; n++; }
    }
    if (n) write();
    return n;
  }

  function update(now, dt) {
    let dirty = false;
    for (const l of lots) {
      if (l.down && now > l.rebuildAt) { l.down = 0; l.cur = 1.2; dirty = true; }
      if (!l.down && l.cur < l.h) { l.cur = Math.min(l.h, l.cur + dt * l.h / 4); dirty = true; }
    }
    if (dirty) write();
  }

  const clamp = (p, m = 6) => { p.x = Math.max(-HALF - m, Math.min(HALF + m, p.x)); p.z = Math.max(-HALF - m, Math.min(HALF + m, p.z)); return p; };
  return { setBoards, crush, update, clamp, lots, size: SIZE };
}
