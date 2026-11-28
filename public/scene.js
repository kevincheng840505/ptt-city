// 戰情沙盤的靜態部分：木桌、海、六角格地形、陣營色塊、邊界、主城、塔樓。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

export const PALETTE = ['#d8574a', '#3f7fd0', '#eea944', '#4fae5a', '#8c6bc8', '#2aa89c', '#e07aa5', '#c79a22', '#5c84b8', '#a8613c', '#86b82a', '#58677a'];

const STEP = 6; // 地形分幾階（等高線台階）
export const levelOf = (elev) => Math.min(STEP, Math.round(elev * STEP));
export const prismHeight = (elev) => 1.4 + levelOf(elev) * 2.8;
const CAP = 0.35;
export const cellTop = (c) => prismHeight(c.elev) + CAP;

function tint(geo, color) {
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
const tr = (g, x, y, z, ry = 0) => { if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };

function canvasTex(w, h, draw, repeat) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(repeat, repeat); }
  t.anisotropy = 4;
  return t;
}

function woodTexture() {
  return canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#7a5235'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      const v = Math.sin(y * 0.05) * 10 + Math.sin(y * 0.31) * 6 + Math.random() * 8;
      g.fillStyle = `rgba(${v > 6 ? '40,22,10' : '160,110,70'},${0.05 + Math.abs(v) / 160})`;
      g.fillRect(0, y, w, 2);
    }
    for (let k = 0; k < 6; k++) { // 木節
      const x = Math.random() * w, y = Math.random() * h;
      const gr = g.createRadialGradient(x, y, 1, x, y, 18);
      gr.addColorStop(0, 'rgba(50,28,14,.5)'); gr.addColorStop(1, 'rgba(50,28,14,0)');
      g.fillStyle = gr; g.fillRect(x - 20, y - 20, 40, 40);
    }
  }, 6);
}

function seaTexture() {
  return canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#9fc3cc'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(255,255,255,${Math.random() * 0.05})`;
      g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 10, 1);
    }
  }, 4);
}

export function buildTable(scene, bounds) {
  const { minX, maxX, minZ, maxZ } = bounds;
  const pad = 34;
  const w = maxX - minX + pad * 2, d = maxZ - minZ + pad * 2;
  const cx = (minX + maxX) / 2, cz = (minZ + maxZ) / 2;
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTexture(), roughness: 0.65 });
  const table = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), woodMat);
  table.rotation.x = -Math.PI / 2; table.position.y = -2.2; table.receiveShadow = true;
  scene.add(table);
  // 托盤：海面 + 木框
  const sea = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d), new THREE.MeshStandardMaterial({ map: seaTexture(), roughness: 0.4, metalness: 0.05 }));
  sea.position.set(cx, -0.5, cz); sea.receiveShadow = true;
  scene.add(sea);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#5b3b24', roughness: 0.6 });
  const t = 7, fh = 5;
  for (const [x, z, sx, sz] of [[cx, minZ - pad - t / 2, w + t * 2, t], [cx, maxZ + pad + t / 2, w + t * 2, t], [minX - pad - t / 2, cz, t, d], [maxX + pad + t / 2, cz, t, d]]) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, fh, sz), frameMat);
    m.position.set(x, fh / 2 - 2.2, z); m.castShadow = m.receiveShadow = true;
    scene.add(m);
  }
  // 桌上散落的道具：比例尺與羅盤，讓它看起來像真的作戰桌
  const brass = new THREE.MeshStandardMaterial({ color: '#c9a45c', metalness: 0.6, roughness: 0.35 });
  const compass = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 1.2, 40), brass);
  compass.position.set(maxX + pad + 34, -1.6, minZ + 10); compass.castShadow = true;
  scene.add(compass);
  const needle = new THREE.Mesh(new THREE.ConeGeometry(2, 22, 4), new THREE.MeshStandardMaterial({ color: '#b5322b' }));
  needle.rotation.x = -Math.PI / 2; needle.position.set(maxX + pad + 34, -0.8, minZ + 10);
  scene.add(needle);
  return { center: new THREE.Vector3(cx, 0, cz), size: Math.max(w, d) };
}

// 六角格：石膏地形（依高度分階）+ 上面一層陣營色
export function buildHexes(scene, map) {
  const R = map.R;
  const n = map.cells.length;
  const prismGeo = new THREE.CylinderGeometry(R * 0.985, R * 0.985, 1, 6);
  prismGeo.translate(0, 0.5, 0);
  const capGeo = new THREE.CylinderGeometry(R * 0.9, R * 0.93, CAP, 6);
  capGeo.translate(0, CAP / 2, 0);
  const plaster = new THREE.MeshStandardMaterial({ roughness: 0.92 });
  const paint = new THREE.MeshStandardMaterial({ roughness: 0.7 });
  const prisms = new THREE.InstancedMesh(prismGeo, plaster, n);
  const caps = new THREE.InstancedMesh(capGeo, paint, n);
  prisms.castShadow = prisms.receiveShadow = true;
  caps.receiveShadow = true; caps.castShadow = true;
  const LEVEL_COL = ['#efe7d4', '#e9dfc6', '#e1d4b6', '#d6c7a6', '#cbb995', '#bfac86', '#b39f79'];
  const m = new THREE.Matrix4(), col = new THREE.Color();
  map.cells.forEach((c, i) => {
    const h = prismHeight(c.elev);
    m.makeScale(1, h, 1).setPosition(c.x, 0, c.z);
    prisms.setMatrixAt(i, m);
    prisms.setColorAt(i, col.set(LEVEL_COL[levelOf(c.elev)]));
    m.makeTranslation(c.x, h, c.z);
    caps.setMatrixAt(i, m);
    caps.setColorAt(i, col.set('#ffffff'));
  });
  scene.add(prisms, caps);
  const bounce = new Float32Array(n); // 翻格時的彈跳動畫進度
  const flash = new Float32Array(n);
  const base = map.cells.map((c) => prismHeight(c.elev));
  return {
    prisms, caps,
    setColor(i, color, mixLevel = 0.18, cell) {
      const lv = LEVEL_COL[levelOf(cell.elev)];
      col.set(color).lerp(new THREE.Color(lv), mixLevel).multiplyScalar(1.04 - levelOf(cell.elev) * 0.045); // 越高越深，看得出山脈
      caps.setColorAt(i, col);
      caps.instanceColor.needsUpdate = true;
    },
    pop(i) { bounce[i] = 1; },
    hurt(i) { flash[i] = Math.max(flash[i], 0.35); },
    update(dt) {
      let dirty = false;
      for (let i = 0; i < n; i++) {
        if (bounce[i] <= 0 && flash[i] <= 0) continue;
        bounce[i] = Math.max(0, bounce[i] - dt * 1.6);
        flash[i] = Math.max(0, flash[i] - dt * 1.5);
        const t = 1 - bounce[i];
        const lift = bounce[i] > 0 ? Math.sin(t * Math.PI) * 3.2 * bounce[i] : 0;
        const shake = flash[i] > 0 ? Math.sin(flash[i] * 60) * 0.25 : 0;
        const c = map.cells[i];
        m.makeScale(1, 1 + lift * 0.6, 1).setPosition(c.x + shake, base[i] + lift, c.z);
        caps.setMatrixAt(i, m);
        dirty = true;
      }
      if (dirty) caps.instanceMatrix.needsUpdate = true;
    },
  };
}

// 陣營邊界：在兩個不同陣營的格子之間放一條深色細條；交戰中的邊界是紅色、比較粗
export function buildBorders(scene, map) {
  const max = map.cells.length * 3;
  const geo = new THREE.BoxGeometry(1, 1, 1);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.6 }), max);
  mesh.count = 0;
  mesh.frustumCulled = false; // 數量會變，不要用一開始算好的包圍球裁掉
  scene.add(mesh);
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const dark = new THREE.Color('#3b3026'), hot = new THREE.Color('#e0442c');
  return {
    mesh,
    rebuild(owner, hotPairs) {
      let k = 0;
      const R = map.R;
      for (const c of map.cells) for (const nId of c.nb) {
        if (nId < c.id || owner[nId] === owner[c.id]) continue;
        const n = map.cells[nId];
        const war = hotPairs.has(owner[c.id] < owner[nId] ? `${owner[c.id]}|${owner[nId]}` : `${owner[nId]}|${owner[c.id]}`);
        const y = Math.max(cellTop(c), cellTop(n)) + 0.1;
        const dx = n.x - c.x, dz = n.z - c.z;
        p.set((c.x + n.x) / 2, y, (c.z + n.z) / 2);
        q.setFromAxisAngle(up, Math.atan2(dx, dz)); // 長邊沿著格子邊
        s.set(R * 1.0, war ? 0.9 : 0.45, war ? 1.1 : 0.55);
        m.compose(p, q, s);
        mesh.setMatrixAt(k, m);
        mesh.setColorAt(k, war ? hot : dark);
        k++;
      }
      mesh.count = k;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    },
  };
}

// 主城：石造城堡 + 陣營色屋頂 + 旗子 + 看板名牌
const STONE = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
let castleGeo, roofGeo;
function castleGeometry() {
  if (castleGeo) return castleGeo;
  const parts = [tint(tr(new THREE.BoxGeometry(4.6, 2.6, 4.6), 0, 1.3, 0), '#d9d0bd')];
  for (const [x, z] of [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]]) parts.push(tint(tr(new THREE.CylinderGeometry(0.85, 0.95, 3.8, 10), x, 1.9, z), '#cfc5b0'));
  parts.push(tint(tr(new THREE.BoxGeometry(2.4, 4.6, 2.4), 0, 2.3, 0), '#e2dacb'));
  parts.push(tint(tr(new THREE.BoxGeometry(1.2, 1.4, 0.3), 0, 0.7, 2.35), '#6b4a2f')); // 城門
  parts.push(tint(tr(new THREE.CylinderGeometry(0.08, 0.08, 4.2, 6), 0, 6.6, 0), '#5a4632')); // 旗桿
  castleGeo = mergeGeometries(parts);
  const roofs = [];
  for (const [x, z] of [[-2.3, -2.3], [2.3, -2.3], [-2.3, 2.3], [2.3, 2.3]]) roofs.push(tr(new THREE.ConeGeometry(1.15, 1.6, 10), x, 4.6, z));
  roofs.push(tr(new THREE.ConeGeometry(1.9, 1.8, 4, 1).rotateY(Math.PI / 4), 0, 5.5, 0));
  roofGeo = mergeGeometries(roofs);
  return castleGeo;
}

export function makeLabel(text, sub, color) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const font = '700 44px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif';
  const subFont = '500 26px "Noto Sans TC", sans-serif';
  g.font = font;
  const w1 = g.measureText(text).width;
  g.font = subFont;
  const w2 = sub ? g.measureText(sub).width + 18 : 0;
  cv.width = Math.ceil(w1 + w2 + 70); cv.height = 76;
  g.fillStyle = 'rgba(251,247,238,.94)';
  g.beginPath(); g.roundRect(2, 4, cv.width - 4, 68, 34); g.fill();
  g.strokeStyle = 'rgba(70,52,36,.35)'; g.lineWidth = 3; g.stroke();
  g.fillStyle = color; g.beginPath(); g.arc(34, 38, 13, 0, Math.PI * 2); g.fill();
  g.fillStyle = '#2d241c'; g.font = font; g.textBaseline = 'middle'; g.fillText(text, 56, 40);
  if (sub) { g.fillStyle = '#857463'; g.font = subFont; g.fillText(sub, 56 + w1 + 14, 42); }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false }));
  sp.center.set(0.5, 0);
  sp.userData.aspect = cv.width / cv.height;
  return sp;
}

export function buildCastle(color) {
  const g = new THREE.Group();
  const stone = new THREE.Mesh(castleGeometry(), STONE);
  stone.castShadow = stone.receiveShadow = true;
  const roof = new THREE.Mesh(roofGeo, new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  roof.castShadow = true;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5, 6, 1), new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide, roughness: 0.8 }));
  flag.geometry.translate(1.3, 0, 0);
  flag.position.set(0.08, 8, 0);
  flag.castShadow = true;
  g.add(stone, roof, flag);
  g.userData.flag = flag;
  return g;
}

// 新文章蓋的木造塔樓（instanced）
export function buildTowers(scene, max = 160) {
  const legs = [];
  for (const [x, z] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) legs.push(tr(new THREE.BoxGeometry(0.28, 4.2, 0.28), x, 2.1, z));
  legs.push(tr(new THREE.BoxGeometry(2.6, 0.35, 2.6), 0, 4.2, 0));
  legs.push(tr(new THREE.BoxGeometry(2.6, 0.9, 0.18), 0, 4.8, 1.25), tr(new THREE.BoxGeometry(2.6, 0.9, 0.18), 0, 4.8, -1.25));
  const body = new THREE.InstancedMesh(mergeGeometries(legs), new THREE.MeshStandardMaterial({ color: '#9a6b42', roughness: 0.8 }), max);
  const roof = new THREE.InstancedMesh(tr(new THREE.ConeGeometry(2.1, 1.6, 4).rotateY(Math.PI / 4), 0, 6.3, 0), new THREE.MeshStandardMaterial({ roughness: 0.6 }), max);
  body.castShadow = roof.castShadow = true;
  body.count = roof.count = 0;
  body.frustumCulled = roof.frustumCulled = false;
  scene.add(body, roof);
  const m = new THREE.Matrix4(), col = new THREE.Color();
  return {
    body, roof,
    // list: [{ x, y, z, color, born }]
    sync(list, now) {
      const n = Math.min(max, list.length);
      for (let i = 0; i < n; i++) {
        const t = list[i];
        const k = Math.min(1, (now - t.born) / 600);
        const s = 0.2 + 0.8 * (1 - Math.pow(1 - k, 3)) * (k < 1 ? 1 + Math.sin(k * Math.PI) * 0.25 : 1);
        m.makeScale(s, s, s).setPosition(t.x + 1.6, t.y, t.z + 1.2);
        body.setMatrixAt(i, m); roof.setMatrixAt(i, m);
        roof.setColorAt(i, col.set(t.color));
      }
      body.count = roof.count = n;
      body.instanceMatrix.needsUpdate = roof.instanceMatrix.needsUpdate = true;
      if (roof.instanceColor) roof.instanceColor.needsUpdate = true;
    },
  };
}
