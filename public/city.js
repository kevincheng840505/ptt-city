// 依真實台北地圖建出整座城市：街道、車流、路人、一般街廓、河流、山、捷運高架、機場、地標與地名。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';
import { avatarMaterial, mergedAvatar } from './chibi.js';
import {
  vc, carGeo, busGeo, scooterGeo, trainGeo, planeGeo, makeLandmark, apartmentTextures, glassTextures, signTextures, TILE_COLORS,
} from './taipei.js';
import { KM, geo, MOUNTAINS, DISTRICTS, MRT, ROADS, AIRPORT } from './taipeiMap.js';
import { applyCutaway } from './hud.js';
import { buildingGeometry, shapeOf, mergeBufs, materials as buildMaterials } from './build.js';

const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
const pos = new THREE.Vector3(), scl = new THREE.Vector3(), color = new THREE.Color();
const key = (i, j) => `${i},${j}`;

function labelSprite(text, { size = 64, color = '#fff', bg = 'rgba(0,0,0,0)', stroke = 'rgba(0,0,0,.65)', pad = 12 } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `900 ${size}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + pad * 2;
  c.height = size * 1.3 + pad * 2;
  g.font = font;
  g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
  g.textBaseline = 'middle';
  g.lineWidth = size / 8; g.strokeStyle = stroke; g.strokeText(text, pad, c.height / 2);
  g.fillStyle = color; g.fillText(text, pad, c.height / 2);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
  sp.userData.aspect = c.width / c.height;
  return sp;
}

// ---------- 遠景：草地、河流、山、行政區名 ----------
export function buildScenery(scene, map) {
  const g = new THREE.Group();
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), new THREE.MeshStandardMaterial({ color: 0x7cb85c, roughness: 1 }));
  grass.rotation.x = -Math.PI / 2;
  grass.receiveShadow = true;
  g.add(grass);

  // 河流：沿中心線做成帶狀，兩側是河濱公園的草地
  const water = new THREE.MeshStandardMaterial({ color: 0x4a9fe0, metalness: 0.2, roughness: 0.25 });
  for (const r of map.rivers) {
    const w = (r.width * KM) / 2;
    const verts = [], idx = [];
    r.xy.forEach((p, k) => {
      const a = r.xy[Math.max(0, k - 1)], b = r.xy[Math.min(r.xy.length - 1, k + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz) || 1;
      const nx = -dz / L, nz = dx / L;
      verts.push(p.x + nx * w, 0.08, p.z + nz * w, p.x - nx * w, 0.08, p.z - nz * w);
      if (k) { const o = (k - 1) * 2; idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    });
    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geom.setIndex(idx);
    geom.computeVertexNormals();
    const m = new THREE.Mesh(geom, water);
    m.material.side = THREE.DoubleSide;
    g.add(m);
    const lbl = labelSprite(r.name, { size: 48, color: '#bfe3ff' });
    const mid = r.xy[Math.floor(r.xy.length / 2)];
    lbl.position.set(mid.x, 14, mid.z);
    lbl.scale.set(18 * lbl.userData.aspect, 18, 1);
    g.add(lbl);
  }

  // 山：照真實位置與海拔（1 公里 = 120 單位）
  const mtn = new THREE.MeshStandardMaterial({ color: 0x5f9f4c, flatShading: true, roughness: 1 });
  for (const [name, lon, lat, elev, rad] of MOUNTAINS) {
    const p = geo(lon, lat);
    const h = Math.max(18, (elev / 1000) * KM * 1.3);
    const cone = new THREE.ConeGeometry(rad * KM, h, 10, 3);
    const v = cone.attributes.position;
    for (let i = 0; i < v.count; i++) {
      const y = v.getY(i);
      if (y < h / 2 - 0.01) { v.setX(i, v.getX(i) * (0.85 + Math.random() * 0.3)); v.setZ(i, v.getZ(i) * (0.85 + Math.random() * 0.3)); v.setY(i, y + (Math.random() - 0.5) * h * 0.08); }
    }
    cone.computeVertexNormals();
    const m = new THREE.Mesh(cone, mtn);
    m.position.set(p.x, h / 2 - 1, p.z);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    if (elev > 350) {
      const l = labelSprite(name, { size: 40, color: '#d9f0dc' });
      l.position.set(p.x, h + 12, p.z);
      l.scale.set(14 * l.userData.aspect, 14, 1);
      g.add(l);
    }
  }

  // 行政區名（鏡頭拉近時隱藏，改由右下角大字區名提示）
  const areaLabels = [];
  for (const [name, [lon, lat]] of Object.entries(DISTRICTS)) {
    const p = geo(lon, lat);
    const l = labelSprite(name + '區', { size: 80, color: 'rgba(255,255,255,.92)' });
    l.position.set(p.x, 95, p.z);
    l.scale.set(30 * l.userData.aspect, 30, 1);
    g.add(l);
    areaLabels.push(l);
  }
  scene.add(g);
  return { group: g, areaLabels };
}

// ---------- 街道：柏油、標線、橋、斑馬線、行道樹、車流、路人 ----------
export function buildStreets(scene, { CELL, DISTRICT, cells }) {
  const root = new THREE.Group();
  scene.add(root);
  const ROAD_W = CELL - DISTRICT;
  const roadCells = cells.filter((c) => c.kind !== 'airport');
  const has = new Set(roadCells.map((c) => key(c.i, c.j)));
  const updaters = [];

  // 柏油：每個街廓一塊（含四周半條路）
  const asphalt = new THREE.InstancedMesh(new THREE.PlaneGeometry(CELL + ROAD_W, CELL + ROAD_W).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5b6068, roughness: 1 }), roadCells.length);
  roadCells.forEach((c, n) => asphalt.setMatrixAt(n, m4.makeTranslation(c.x, 0.02, c.z)));
  asphalt.receiveShadow = true;
  root.add(asphalt);

  // 道路：每條網格線上連續的路段（中間只隔一格河或公園就搭橋）
  const runs = [];
  const lines = new Map();
  for (const c of roadCells) for (const [axis, line, s] of [['x', c.j - 0.5, c.i], ['x', c.j + 0.5, c.i], ['z', c.i - 0.5, c.j], ['z', c.i + 0.5, c.j]]) {
    const k = axis + line;
    if (!lines.has(k)) lines.set(k, { axis, line, set: new Set() });
    lines.get(k).set.add(s);
  }
  for (const { axis, line, set } of lines.values()) {
    const list = [...set].sort((a, b) => a - b);
    let start = list[0], prev = list[0];
    const bridges = [];
    const flush = () => runs.push({ axis, off: line * CELL, a: (start - 0.5) * CELL, b: (prev + 0.5) * CELL, bridges: bridges.splice(0) });
    for (const s of list.slice(1)) {
      if (s - prev === 2) bridges.push(s - 1); // 隔一格：橋
      else if (s - prev > 2) { flush(); start = s; }
      prev = s;
    }
    flush();
  }

  // 標線
  const stripe = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const flat = (list, col, y) => {
    const im = new THREE.InstancedMesh(stripe, new THREE.MeshBasicMaterial({ color: col }), Math.max(1, list.length));
    list.forEach(([x, z, sx, sz], i) => im.setMatrixAt(i, m4.compose(pos.set(x, y, z), q.identity(), scl.set(sx, 1, sz))));
    root.add(im);
  };
  const yellow = [], dashes = [], zebra = [];
  for (const r of runs) {
    const mid = (r.a + r.b) / 2, len = r.b - r.a;
    for (const d of [-0.35, 0.35]) yellow.push(r.axis === 'x' ? [mid, r.off + d, len, 0.25] : [r.off + d, mid, 0.25, len]);
    for (let s = r.a + 4; s < r.b; s += 7) {
      const toX = ((s - CELL / 2) % CELL + CELL) % CELL;
      if (toX < ROAD_W / 2 + 2 || toX > CELL - ROAD_W / 2 - 2) continue;
      for (const side of [-1, 1]) dashes.push(r.axis === 'x' ? [s, r.off + side * 4.4, 3, 0.25] : [r.off + side * 4.4, s, 0.25, 3]);
    }
  }
  for (const c of roadCells) {
    for (const sz of [-1, 1]) {
      if (sz < 0 && has.has(key(c.i, c.j - 1))) continue;
      for (let k = 0; k < 8; k++) zebra.push([c.x, c.z + sz * (DISTRICT / 2 + 1.5 + k * 2), 5, 1]);
    }
    for (const sx of [-1, 1]) {
      if (sx < 0 && has.has(key(c.i - 1, c.j))) continue;
      for (let k = 0; k < 8; k++) zebra.push([c.x + sx * (DISTRICT / 2 + 1.5 + k * 2), c.z, 1, 5]);
    }
  }
  flat(yellow, 0xe8c547, 0.31);
  flat(dashes, 0xd8d8d8, 0.31);
  flat(zebra, 0xf2f2f2, 0.32);

  // 橋：跨河的路面與欄杆
  const bridgeList = [];
  for (const r of runs) for (const s of r.bridges) bridgeList.push([r.axis, r.off, s * CELL]);
  const deck = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x5d6168, roughness: 0.9 }), Math.max(1, bridgeList.length * 3));
  let bi = 0;
  for (const [axis, off, s] of bridgeList) {
    const parts = [[0, 0.15, ROAD_W, 0.3], [-ROAD_W / 2, 1, 0.5, 1.6], [ROAD_W / 2, 1, 0.5, 1.6]];
    for (const [o, y, w, h] of parts) {
      if (axis === 'x') m4.compose(pos.set(s, y, off + o), q.identity(), scl.set(CELL + ROAD_W, h, w));
      else m4.compose(pos.set(off + o, y, s), q.identity(), scl.set(w, h, CELL + ROAD_W));
      deck.setMatrixAt(bi++, m4);
    }
  }
  deck.castShadow = deck.receiveShadow = true;
  root.add(deck);

  // 行道樹
  const trees = [];
  for (const c of roadCells) for (let s = -DISTRICT / 2 + 3; s <= DISTRICT / 2 - 3; s += 7) {
    if (Math.abs(s) < DISTRICT / 10 + 2) continue;
    const e = DISTRICT / 2 + 1.6;
    trees.push([c.x + s, c.z + e], [c.x + s, c.z - e], [c.x + e, c.z + s], [c.x - e, c.z + s]);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.35, 0.45, 4, 6).translate(0, 2, 0), new THREE.MeshStandardMaterial({ color: 0x5a4030 }), trees.length);
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.4, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 }), trees.length);
  trees.forEach(([x, z], i) => {
    const s = 0.5 + Math.random() * 0.25;
    trunk.setMatrixAt(i, m4.compose(pos.set(x, 0, z), q.identity(), scl.setScalar(s)));
    crown.setMatrixAt(i, m4.compose(pos.set(x, 4.6 * s, z), q.setFromAxisAngle(up, Math.random() * 3), scl.set(s, s * 1.1, s)));
    crown.setColorAt(i, color.setHSL(0.26 + Math.random() * 0.08, 0.5, 0.34 + Math.random() * 0.12));
  });
  crown.castShadow = trunk.castShadow = true;
  root.add(trunk, crown);

  // 車流：機車最多，其次是汽車、小黃、公車
  const totalLen = runs.reduce((s, r) => s + (r.b - r.a), 0);
  const pickRun = () => { let x = Math.random() * totalLen; for (const r of runs) if ((x -= r.b - r.a) < 0) return r; return runs[0]; };
  const segs = totalLen / CELL;
  const types = [
    { geo: scooterGeo(), count: Math.min(260, Math.round(segs * 0.45)), lane: 6.3, speed: [13, 20], colors: ['#e94f86', '#3cb371', '#f2f2f2', '#2f4da0', '#f0c419', '#9aa0a8', '#c0392b', '#202124'] },
    { geo: carGeo(false), count: Math.min(160, Math.round(segs * 0.22)), lane: 2.5, speed: [14, 20], colors: ['#f2f2f2', '#202124', '#9aa0a8', '#2f4da0', '#8b1e1e', '#c9c2b0'] },
    { geo: carGeo(true), count: Math.min(70, Math.round(segs * 0.1)), lane: 2.5, speed: [15, 21], colors: ['#f6c600'] },
    { geo: busGeo(), count: Math.min(40, Math.round(segs * 0.05)), lane: 2.5, speed: [9, 12], colors: ['#2f6fd6', '#d23b3b', '#2e9b62', '#e8e8e8'] },
  ];
  const vehicles = [];
  for (const t of types) {
    t.im = new THREE.InstancedMesh(t.geo, vc, Math.max(1, t.count));
    t.im.castShadow = true;
    t.im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    root.add(t.im);
    for (let i = 0; i < t.count; i++) {
      t.im.setColorAt(i, color.set(t.colors[i % t.colors.length]));
      const run = pickRun();
      vehicles.push({ im: t.im, i, run, dir: Math.random() < 0.5 ? 1 : -1, s: run.a + Math.random() * (run.b - run.a),
        speed: t.speed[0] + Math.random() * (t.speed[1] - t.speed[0]), lane: t.lane + (t.lane > 5 ? (Math.random() - 0.5) * 2.4 : 0) });
    }
  }
  updaters.push((dt, t) => {
    for (const v of vehicles) {
      const r = v.run;
      // 紅綠燈：每 12 秒切換方向，接近路口時停車
      const green = (Math.floor(t / 12) % 2 === 0) === (r.axis === 'x');
      const ahead = v.s + v.dir * 6;
      const toX = ((ahead - CELL / 2) % CELL + CELL) % CELL;
      const stop = !green && (toX < ROAD_W / 2 + 1 || toX > CELL - ROAD_W / 2 - 1);
      v.cur = (v.cur ?? v.speed) + ((stop ? 0 : v.speed) - (v.cur ?? v.speed)) * Math.min(1, dt * 3);
      v.s += v.dir * v.cur * dt;
      if (v.s > r.b) v.s = r.a;
      if (v.s < r.a) v.s = r.b;
      const lane = v.dir * v.lane;
      if (r.axis === 'x') { pos.set(v.s, 0.05, r.off + lane); q.setFromAxisAngle(up, v.dir > 0 ? Math.PI / 2 : -Math.PI / 2); }
      else { pos.set(r.off - lane, 0.05, v.s); q.setFromAxisAngle(up, v.dir > 0 ? 0 : Math.PI); }
      const fade = Math.min(1, (v.s - r.a) / 8, (r.b - v.s) / 8);
      v.im.setMatrixAt(v.i, m4.compose(pos, q, scl.setScalar(Math.max(0.001, fade))));
    }
    for (const t of types) t.im.instanceMatrix.needsUpdate = true;
  });

  // 路人
  const TEMPLATES = 40, PER = 2;
  const meshes = [];
  const total = roadCells.length * PER;
  for (let k = 0; k < TEMPLATES; k++) {
    const im = new THREE.InstancedMesh(mergedAvatar(0x9e37 * (k + 1) + 17), avatarMaterial, Math.ceil(total / TEMPLATES));
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    meshes.push(im);
    root.add(im);
  }
  const walkers = [];
  let idx = 0;
  for (const c of roadCells) for (let j = 0; j < PER; j++, idx++) {
    walkers.push({ im: meshes[idx % TEMPLATES], i: Math.floor(idx / TEMPLATES), c, onArm: Math.random() < 0.35, axis: Math.random() < 0.5,
      r: DISTRICT / 2 - 1.2 + (Math.random() - 0.5) * 1.2, t: Math.random() * 1000,
      speed: (Math.random() < 0.12 ? 0 : 2.5 + Math.random() * 2.5) * (Math.random() < 0.5 ? 1 : -1),
      face: Math.random() * Math.PI * 2, bob: Math.random() * 10, scale: 1.9 + Math.random() * 0.3 });
  }
  for (const im of meshes) for (let i = 0; i < im.count; i++) im.setMatrixAt(i, m4.makeScale(0, 0, 0));
  updaters.push((dt, t, focus) => {
    for (const w of walkers) {
      // 遠處的路人不用每格更新
      const far = focus && Math.abs(w.c.x - focus.x) + Math.abs(w.c.z - focus.z) > 900;
      if (far && w.done) continue;
      w.done = true;
      w.t += w.speed * dt;
      let x, z, heading;
      if (w.onArm) {
        const span = DISTRICT - 6;
        const p = ((w.t % (2 * span)) + 2 * span) % (2 * span);
        const along = p < span ? p - span / 2 : span * 1.5 - p;
        const fwd = p < span;
        const keep = fwd ? 1.2 : -1.2;
        x = w.axis ? along : -keep; z = w.axis ? keep : along;
        heading = w.axis ? (fwd ? Math.PI / 2 : -Math.PI / 2) : (fwd ? 0 : Math.PI);
      } else {
        const S = 2 * w.r, per = 4 * S;
        const p = ((w.t % per) + per) % per;
        const seg = Math.floor(p / S), l = p - seg * S - w.r;
        const fwd = w.speed >= 0;
        if (seg === 0) { x = l; z = -w.r; heading = fwd ? Math.PI / 2 : -Math.PI / 2; }
        else if (seg === 1) { x = w.r; z = l; heading = fwd ? 0 : Math.PI; }
        else if (seg === 2) { x = -l; z = w.r; heading = fwd ? -Math.PI / 2 : Math.PI / 2; }
        else { x = -w.r; z = -l; heading = fwd ? Math.PI : 0; }
      }
      if (w.speed === 0) heading = w.face;
      w.bob += dt * 9;
      pos.set(w.c.x + x, 0.7 + (w.speed ? Math.abs(Math.sin(w.bob)) * 0.15 : 0), w.c.z + z);
      q.setFromAxisAngle(up, heading);
      w.im.setMatrixAt(w.i, m4.compose(pos, q, scl.setScalar(w.scale)));
    }
    for (const im of meshes) im.instanceMatrix.needsUpdate = true;
  });

  // 主要道路名稱（綠底路牌）：只在中等距離顯示
  const roadLabels = [];
  for (const r of ROADS) {
    const line = r.axis === 'x' ? Math.round(geo(121.54, r.ll).z / CELL - 0.5) + 0.5 : Math.round(geo(r.ll, 25.05).x / CELL - 0.5) + 0.5;
    const a = r.axis === 'x' ? geo(r.from, r.ll).x : geo(r.ll, r.to).z;
    const b = r.axis === 'x' ? geo(r.to, r.ll).x : geo(r.ll, r.from).z;
    for (let s = Math.min(a, b); s <= Math.max(a, b); s += CELL * 3) {
      const l = labelSprite(r.name, { size: 40, bg: '#1d6b3a', stroke: 'rgba(0,0,0,0)', color: '#ffffff' });
      l.scale.set(5 * l.userData.aspect, 5, 1);
      if (r.axis === 'x') l.position.set(Math.round(s / CELL) * CELL, 9, line * CELL);
      else l.position.set(line * CELL, 9, Math.round(s / CELL) * CELL);
      root.add(l);
      roadLabels.push(l);
    }
  }

  return {
    roadLabels,
    update(dt, t, focus) { for (const u of updaters) u(dt, t, focus); },
  };
}

// ---------- 一般街廓（沒有看板的地方）：模擬城市風格的低矮住宅、公寓、公園，全部用 InstancedMesh ----------
// 每格切成 4×4 塊地。離信義、車站、南京東路越近，樓越高；外圍多是透天小屋和公園。
export function buildFiller(scene, { CELL, DISTRICT, cells, hotspots }) {
  const root = new THREE.Group();
  scene.add(root);
  const LOT = DISTRICT / 4;
  // 先做好一批建築樣板（不同樓層 × 不同外型），之後每塊地挑一個樣板放上去
  const KINDS = [[1, 3], [2, 3], [3, 3], [4, 3], [5, 3], [6, 2], [8, 3], [10, 2], [12, 2]];
  const variants = [];
  for (const [floors, n] of KINDS) for (let k = 0; k < n; k++) {
    const g = buildingGeometry(shapeOf(floors, floors * 977 + k * 131 + 5), floors, true);
    variants.push({ floors, apt: g.apt.count ? mergeBufs([g.apt]) : null, glass: g.glass.count ? mergeBufs([g.glass]) : null, list: [] });
  }
  const byFloor = (f) => variants.filter((v) => v.floors === f);
  const lawn = [], paved = [], parks = [], parkTrees = [];
  for (const c of cells) {
    const near = Math.max(0, ...hotspots.map((h) => 1 - Math.hypot(c.x - h.x, c.z - h.z) / h.r));
    const outer = c.kind === 'outer';
    const park = Math.random() < (outer ? 0.08 : 0.05) * (1 - near);
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const x = c.x + (a - 1.5) * LOT, z = c.z + (b - 1.5) * LOT;
      if (park || Math.random() < 0.05) {
        parks.push([x, z]);
        const n = 1 + Math.floor(Math.random() * 3);
        for (let t = 0; t < n; t++) parkTrees.push([x + (Math.random() - 0.5) * (LOT - 4), z + (Math.random() - 0.5) * (LOT - 4)]);
        continue;
      }
      // 外圍是 1～2 層小屋，市區是 3～6 層公寓，熱區才有大樓
      const roll = Math.random();
      let f;
      // 高樓留給 PTT 的熱門文章，一般街廓最多 12 層
      if (near > 0.25 && roll < near * 0.3) f = [8, 10, 12][Math.min(2, Math.floor(Math.random() * (1 + near * 3)))];
      else if (outer || roll > 0.75) f = Math.random() < 0.55 ? 1 : 2;
      else f = [3, 4, 5, 6][Math.floor(Math.random() * 4)];
      const opts = byFloor(f);
      const v = opts[Math.floor(Math.random() * opts.length)];
      v.list.push([x, z, Math.floor(Math.random() * 4)]);
      (f <= 2 ? lawn : paved).push([x, z]);
    }
  }
  // 街廓底座（人行道色）＋每塊地的地坪：小屋有草皮，其他是淺灰鋪面
  const plate = new THREE.InstancedMesh(new THREE.BoxGeometry(DISTRICT, 0.6, DISTRICT).translate(0, 0.3, 0), new THREE.MeshStandardMaterial({ color: 0xd8d3c8, roughness: 0.95 }), Math.max(1, cells.length));
  cells.forEach((c, n) => plate.setMatrixAt(n, m4.makeTranslation(c.x, 0, c.z)));
  plate.receiveShadow = true;
  root.add(plate);
  const pad = new THREE.BoxGeometry(LOT - 1.1, 0.2, LOT - 1.1).translate(0, 0.7, 0);
  for (const [list, col] of [[lawn, 0x8cc46a], [paved, 0xc3c0b8], [parks, 0x6fb257]]) {
    const im = new THREE.InstancedMesh(pad, new THREE.MeshStandardMaterial({ color: col, roughness: 1 }), Math.max(1, list.length));
    list.forEach(([x, z], n) => im.setMatrixAt(n, m4.makeTranslation(x, 0, z)));
    im.receiveShadow = true;
    root.add(im);
  }
  const trunk = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.3, 0.4, 2.4, 5).translate(0, 1.2, 0), new THREE.MeshStandardMaterial({ color: 0x7a5a3a }), Math.max(1, parkTrees.length));
  const crown = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 0.9 }), Math.max(1, parkTrees.length));
  parkTrees.forEach(([x, z], i) => {
    const sc = 0.55 + Math.random() * 0.35;
    trunk.setMatrixAt(i, m4.compose(pos.set(x, 0.7, z), q.identity(), scl.setScalar(sc)));
    crown.setMatrixAt(i, m4.compose(pos.set(x, 0.7 + 3.2 * sc, z), q.setFromAxisAngle(up, Math.random() * 3), scl.setScalar(sc)));
    crown.setColorAt(i, color.setHSL(0.25 + Math.random() * 0.08, 0.5, 0.36 + Math.random() * 0.12));
  });
  trunk.castShadow = crown.castShadow = true;
  root.add(trunk, crown);

  for (const v of variants) {
    if (!v.list.length) continue;
    for (const k of ['apt', 'glass']) {
      if (!v[k]) continue;
      const im = new THREE.InstancedMesh(v[k], buildMaterials[k], v.list.length);
      v.list.forEach(([x, z, rot], n) => im.setMatrixAt(n, m4.compose(pos.set(x, 0.8, z), q.setFromAxisAngle(up, rot * Math.PI / 2), scl.setScalar(1))));
      im.castShadow = im.receiveShadow = true;
      root.add(im);
    }
  }
  return { dispose() { scene.remove(root); root.traverse((o) => o.isInstancedMesh && o.dispose()); } };
}

// ---------- 地標 ----------
export function buildLandmarks(scene, { DISTRICT, cells }) {
  const updates = [];
  for (const c of cells) {
    const g = new THREE.Group();
    g.position.set(c.x, 0, c.z);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(DISTRICT, 0.6, DISTRICT).translate(0, 0.3, 0), new THREE.MeshStandardMaterial({ color: 0x8c8a84, roughness: 0.95 }));
    plate.receiveShadow = true;
    const lm = makeLandmark(c.landmark.id);
    lm.position.y = 0.6;
    g.add(plate, lm);
    const h = lm.userData.height || new THREE.Box3().setFromObject(lm).max.y;
    const l = labelSprite(c.landmark.name, { size: 44, bg: 'rgba(10,14,28,.7)', stroke: 'rgba(0,0,0,0)', color: '#ffe8a3' });
    l.scale.set(7 * l.userData.aspect, 7, 1);
    l.position.y = h + 8;
    g.add(l);
    scene.add(g);
    if (lm.userData.tip) updates.push(() => (lm.userData.tip.visible = performance.now() % 1600 < 800));
    updates.push((dt) => lm.userData.update?.(dt));
  }
  return { update(dt) { updates.forEach((u) => u(dt)); } };
}

// ---------- 捷運高架（文湖線、淡水線北段） ----------
export function buildMRT(scene) {
  const updates = [];
  const H = 15;
  const conc = applyCutaway(new THREE.MeshStandardMaterial({ color: 0x9a9c9e, roughness: 0.9 }));
  for (const line of MRT) {
    const pts = line.stations.map(([, lon, lat]) => { const p = geo(lon, lat); return new THREE.Vector3(p.x, H, p.z); });
    const segLen = [];
    let total = 0;
    for (let k = 0; k < pts.length - 1; k++) {
      const a = pts[k], b = pts[k + 1], L = a.distanceTo(b);
      segLen.push(L); total += L;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(5.5, 1.6, L + 3), conc);
      beam.position.copy(a).add(b).multiplyScalar(0.5);
      beam.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      beam.castShadow = true;
      scene.add(beam);
      for (let s = 0; s < L; s += 26) {
        const p = new THREE.Mesh(new THREE.BoxGeometry(2.2, H, 2.2).translate(0, H / 2, 0), conc);
        p.position.lerpVectors(a, b, s / L).setY(0);
        scene.add(p);
      }
    }
    // 車站與站名
    line.stations.forEach(([name], k) => {
      const st = new THREE.Mesh(new THREE.BoxGeometry(12, 5, 30), new THREE.MeshStandardMaterial({ color: 0xdfe3e6, roughness: 0.6 }));
      const dir = pts[Math.min(k + 1, pts.length - 1)].clone().sub(pts[Math.max(k - 1, 0)]);
      st.position.copy(pts[k]).setY(H + 3.3);
      st.rotation.y = Math.atan2(dir.x, dir.z);
      const band = new THREE.Mesh(new THREE.BoxGeometry(12.2, 1, 30.2), new THREE.MeshBasicMaterial({ color: line.color }));
      band.position.copy(st.position).setY(H + 5.6); band.rotation.y = st.rotation.y;
      const l = labelSprite(name, { size: 40, bg: line.color, stroke: 'rgba(0,0,0,0)' });
      l.scale.set(4.5 * l.userData.aspect, 4.5, 1);
      l.position.copy(st.position).setY(H + 10);
      scene.add(st, band, l);
    });
    // 列車：沿線來回，每站停 3 秒
    const at = (s) => {
      let k = 0;
      while (k < segLen.length - 1 && s > segLen[k]) { s -= segLen[k]; k++; }
      const a = pts[k], b = pts[k + 1];
      return { p: a.clone().lerp(b, Math.min(1, s / segLen[k])), yaw: Math.atan2(b.x - a.x, b.z - a.z) };
    };
    const stationS = [0]; segLen.forEach((L) => stationS.push(stationS.at(-1) + L));
    for (let n = 0; n < 2; n++) {
      const train = new THREE.Mesh(trainGeo(line.color), vc);
      train.castShadow = true;
      scene.add(train);
      const st = { s: n * total * 0.5, dir: n ? -1 : 1, wait: 0 };
      updates.push((dt) => {
        if (st.wait > 0) st.wait -= dt;
        else {
          const prev = st.s;
          st.s += st.dir * 22 * dt;
          for (const x of stationS) if ((prev - x) * (st.s - x) < 0) { st.s = x; st.wait = 3; }
          if (st.s >= total || st.s <= 0) { st.s = Math.max(0, Math.min(total, st.s)); st.dir *= -1; st.wait = 3; }
        }
        const { p, yaw } = at(st.s);
        train.position.copy(p).setY(H + 0.8);
        train.rotation.y = yaw;
      });
    }
  }
  return { update(dt) { updates.forEach((u) => u(dt)); } };
}

// ---------- 松山機場 ----------
export function buildAirport(scene) {
  const a = geo(...AIRPORT.from), b = geo(...AIRPORT.to);
  const len = Math.hypot(b.x - a.x, b.z - a.z), yaw = Math.atan2(b.x - a.x, b.z - a.z);
  const mid = new THREE.Vector3((a.x + b.x) / 2, 0, (a.z + b.z) / 2);
  const g = new THREE.Group();
  g.position.copy(mid);
  g.rotation.y = yaw;
  const apron = new THREE.Mesh(new THREE.PlaneGeometry(70, len + 40).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x3f6b46, roughness: 1 }));
  apron.position.y = 0.05;
  const runway = new THREE.Mesh(new THREE.PlaneGeometry(16, len).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x33363c, roughness: 1 }));
  runway.position.y = 0.1;
  g.add(apron, runway);
  for (let s = -len / 2 + 10; s < len / 2 - 10; s += 14) {
    const d = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 7).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xf2f2f2 }));
    d.position.set(0, 0.12, s);
    g.add(d);
  }
  const terminal = new THREE.Mesh(new THREE.BoxGeometry(14, 8, 60).translate(0, 4, 0), new THREE.MeshStandardMaterial({ color: 0xd8dde2 }));
  terminal.position.set(-28, 0, 0);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2, 22, 8).translate(0, 11, 0), new THREE.MeshStandardMaterial({ color: 0xd8dde2 }));
  tower.position.set(-28, 0, 40);
  g.add(terminal, tower);
  const pg = planeGeo();
  for (const z of [-20, 0, 20]) {
    const p = new THREE.Mesh(pg, vc);
    p.position.set(-14, 2.2, z);
    p.rotation.y = Math.PI / 2;
    g.add(p);
  }
  const lbl = labelSprite(AIRPORT.name, { size: 44, bg: 'rgba(10,14,28,.7)', stroke: 'rgba(0,0,0,0)', color: '#ffe8a3' });
  lbl.scale.set(7 * lbl.userData.aspect, 7, 1);
  lbl.position.set(-28, 30, 0);
  g.add(lbl);
  // 每 30 秒一架飛機起飛
  const plane = new THREE.Mesh(pg, vc);
  plane.castShadow = true;
  g.add(plane);
  let t = 0;
  scene.add(g);
  return {
    update(dt) {
      t = (t + dt) % 30;
      const s = t < 14 ? 1.2 * t * t : 235 + (t - 14) * 34;
      const z = -len / 2 + s;
      const y = 2.2 + Math.max(0, z - (-len / 2 + 180)) * 0.25;
      plane.position.set(0, y, z);
      plane.rotation.x = y > 3 ? -0.18 : 0;
      plane.visible = t < 26;
    },
  };
}
