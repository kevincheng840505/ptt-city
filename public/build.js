// 模擬城市風格的建築：一篇文章 = 一塊地。推文越多，蓋得越高：
// 地基 → 小屋 → 公寓 → 大樓 → 高樓 → 摩天大樓。施工中會有鷹架、防塵網和塔式吊車，一層一層往上長。

import * as THREE from 'three';
import { applyCutaway } from './hud.js';

export const FLOOR = 3; // 一層樓高
const TILE = 12; // 貼圖一張 = 4 個開間 × 4 層樓 = 12 × 12 單位
const SOLID = [0.004, 0.996]; // 貼圖左上角是素色牆面，屋頂、招牌等不需要窗戶的面都用這裡

// 推文數 → 樓層：0 推是 1 層小屋，3 推 3 層公寓，10 推 6 層，30 推 12 層，爆文（100 推）26 層，200 推 41 層
export const floorsFor = (pushes) => Math.min(48, 1 + Math.round(Math.max(0, pushes) ** 0.7));
export const TIERS = [
  { max: 2, name: '小屋' }, { max: 6, name: '公寓' }, { max: 12, name: '大樓' }, { max: 22, name: '高樓' }, { max: 99, name: '摩天大樓' },
];
export const tierOf = (f) => TIERS.findIndex((t) => f <= t.max);

// ---------- 貼圖 ----------
function canvas(w, h, draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'));
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
const rand = (seed) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;

function windowTextures() {
  const r = rand(7);
  const lit = [];
  for (let i = 0; i < 16; i++) lit.push(r() < 0.55 ? pickWarm(r) : null);
  const wall = canvas(256, 256, (g) => {
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
      const x = b * 64, y = f * 64;
      g.fillStyle = '#e6e1d8'; g.fillRect(x, y + 60, 64, 4); // 樓板線
      g.fillStyle = '#4d6f93'; g.fillRect(x + 14, y + 18, 36, 30);
      g.fillStyle = '#86a9cc'; g.fillRect(x + 14, y + 18, 36, 9);
      g.fillStyle = '#f7f5f0'; g.fillRect(x + 31, y + 18, 2, 30);
      g.fillStyle = '#d9d4ca'; g.fillRect(x + 12, y + 48, 40, 3); // 窗台
    }
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 4, 4);
  });
  const glow = canvas(256, 256, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) for (let b = 0; b < 4; b++) {
      const c = lit[f * 4 + b];
      if (c) { g.fillStyle = c; g.fillRect(b * 64 + 14, f * 64 + 18, 36, 30); }
    }
  });
  wall.colorSpace = THREE.SRGBColorSpace;
  return [wall, glow];
}
function glassTextures() {
  const r = rand(11);
  const wall = canvas(256, 256, (g) => {
    for (let f = 0; f < 4; f++) {
      const grd = g.createLinearGradient(0, f * 64, 0, f * 64 + 64);
      grd.addColorStop(0, '#9cc4e6'); grd.addColorStop(1, '#5d8fbd');
      g.fillStyle = grd; g.fillRect(0, f * 64, 256, 64);
      g.fillStyle = '#3d5f80'; g.fillRect(0, f * 64 + 56, 256, 8); // 樓板
    }
    g.fillStyle = 'rgba(255,255,255,.18)';
    for (let k = 0; k < 6; k++) { g.beginPath(); const x = r() * 256; g.moveTo(x, 0); g.lineTo(x + 40, 0); g.lineTo(x - 60, 256); g.lineTo(x - 100, 256); g.fill(); }
    g.fillStyle = '#eef3f7';
    for (let b = 0; b <= 8; b++) g.fillRect(b * 32 - 1, 0, 3, 256); // 直向窗框
    g.fillRect(0, 0, 4, 4);
  });
  const glow = canvas(256, 256, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 256, 256);
    for (let f = 0; f < 4; f++) for (let b = 0; b < 8; b++) {
      if (r() < 0.5) { g.fillStyle = r() < 0.5 ? '#ffe6b0' : '#d6ecff'; g.fillRect(b * 32 + 2, f * 64 + 4, 28, 50); }
    }
    g.fillStyle = '#000'; g.fillRect(0, 0, 4, 4);
  });
  wall.colorSpace = THREE.SRGBColorSpace;
  return [wall, glow];
}
function pickWarm(r) { return ['#ffd98a', '#ffe9b8', '#fff3d6', '#ffc96b', '#d9ecff'][Math.floor(r() * 5)]; }
function scaffoldTexture() {
  // 一格 = 一個開間 × 一層樓：橘色鋼管＋綠色防塵網
  const t = canvas(64, 64, (g) => {
    g.clearRect(0, 0, 64, 64);
    g.fillStyle = 'rgba(70,160,90,.38)'; g.fillRect(0, 0, 64, 64);
    g.strokeStyle = '#f39a1e'; g.lineWidth = 5;
    g.strokeRect(2.5, 2.5, 59, 59);
    g.lineWidth = 3; g.beginPath(); g.moveTo(4, 60); g.lineTo(60, 4); g.stroke();
    g.fillStyle = '#c96f00'; g.fillRect(0, 30, 64, 3); // 踏板
  });
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const [aptWall, aptGlow] = windowTextures();
const [glsWall, glsGlow] = glassTextures();
export const materials = {
  apt: applyCutaway(new THREE.MeshStandardMaterial({ vertexColors: true, map: aptWall, emissiveMap: aptGlow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.8, metalness: 0.02 })),
  glass: applyCutaway(new THREE.MeshStandardMaterial({ vertexColors: true, map: glsWall, emissiveMap: glsGlow, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.22, metalness: 0.35 })),
  scaffold: new THREE.MeshStandardMaterial({ map: scaffoldTexture(), transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 1 }),
  solid: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }),
};
for (const k of ['apt', 'glass']) materials[k].userData.dynamic = true;
export function setNight(glow) {
  materials.apt.emissiveIntensity = glow * 0.6;
  materials.glass.emissiveIntensity = glow * 0.45;
}

// ---------- 幾何：自己組三角形，牆面 UV 依世界尺寸，窗戶才會對齊樓層 ----------
const col = new THREE.Color();
const va = new THREE.Vector3(), vb = new THREE.Vector3(), vn = new THREE.Vector3();
export class GeoBuf {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; }
  face(pts, uvs, color) {
    col.set(color);
    va.subVectors(pts[1], pts[0]); vb.subVectors(pts[2], pts[0]); vn.crossVectors(va, vb).normalize();
    const tris = pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2];
    for (const k of tris) {
      const p = pts[k];
      this.p.push(p.x, p.y, p.z); this.n.push(vn.x, vn.y, vn.z);
      this.u.push(uvs ? uvs[k * 2] : SOLID[0], uvs ? uvs[k * 2 + 1] : SOLID[1]);
      this.c.push(col.r, col.g, col.b);
    }
  }
  // 方塊：(x, z) 是中心，y0 是底，窗戶貼圖依世界座標對齊；windows=false 時整面素色
  box(x, y0, z, w, h, d, wall, roof = wall, windows = true) {
    if (h <= 0.001) return;
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, y1 = y0 + h;
    const V = (a, b, c) => new THREE.Vector3(a, b, c);
    const uv = (len) => windows ? [0, y0 / TILE, len / TILE, y0 / TILE, len / TILE, y1 / TILE, 0, y1 / TILE] : null;
    this.face([V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1)], uv(w), wall);
    this.face([V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0)], uv(w), wall);
    this.face([V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1)], uv(d), wall);
    this.face([V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0)], uv(d), wall);
    this.face([V(x0, y1, z1), V(x1, y1, z1), V(x1, y1, z0), V(x0, y1, z0)], null, roof);
  }
  // 斜屋頂（屋脊沿 x 方向）
  gable(x, y, z, w, d, rh, roof, wall) {
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const V = (a, b, c) => new THREE.Vector3(a, b, c);
    this.face([V(x0, y, z1), V(x1, y, z1), V(x1, y + rh, z), V(x0, y + rh, z)], null, roof);
    this.face([V(x1, y, z0), V(x0, y, z0), V(x0, y + rh, z), V(x1, y + rh, z)], null, roof);
    this.face([V(x1, y, z1), V(x1, y, z0), V(x1, y + rh, z)], null, wall);
    this.face([V(x0, y, z0), V(x0, y, z1), V(x0, y + rh, z)], null, wall);
  }
  get count() { return this.p.length / 3; }
}
export function mergeBufs(list) {
  let n = 0;
  for (const b of list) n += b.count;
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), C = new Float32Array(n * 3);
  let o = 0;
  for (const b of list) { P.set(b.p, o * 3); N.set(b.n, o * 3); U.set(b.u, o * 2); C.set(b.c, o * 3); o += b.count; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(U, 2));
  g.setAttribute('color', new THREE.BufferAttribute(C, 3));
  g.computeBoundingSphere();
  return g;
}

// ---------- 建築外型 ----------
const HOUSE_WALL = ['#f6e7c9', '#eed6b4', '#f3dcd4', '#e2ecd2', '#dbe6f1', '#fbf4e4', '#f1e2a8'];
const HOUSE_ROOF = ['#c8553d', '#9d5b3b', '#4f6f94', '#6b8048', '#b86b3c', '#7c4f7a'];
const APT_WALL = ['#efe3cc', '#e3c9b7', '#d8dde0', '#d3e0cc', '#f0d9a8', '#e9e4da', '#dccfe3', '#f6efe2', '#cfe0e8'];
const GLASS_TINT = ['#d9ecff', '#cdeeea', '#e0e2f6', '#f0f5fa', '#d5e8d5', '#f5e6cf'];
const pick = (r, a) => a[Math.floor(r() * a.length)];

// 依目標樓層算出各段量體；built 是目前蓋到第幾層（可以是小數），done = 完工才加屋頂設備
export function shapeOf(floors, seed) {
  const r = rand(seed);
  const tier = tierOf(floors);
  const segs = [];
  const extras = [];
  if (tier === 0) {
    const w = 6 + Math.floor(r() * 2) * 1.5, d = 6;
    const wall = pick(r, HOUSE_WALL), roof = pick(r, HOUSE_ROOF);
    segs.push({ w, d, from: 0, to: floors, wall, roof: wall, mat: 'apt', dx: -1.2, dz: -0.8 });
    extras.push((b, top) => {
      b.gable(-1.2, top, -0.8, w + 0.8, d + 0.8, 2.6, roof, wall);
      b.box(-1.2 + w / 4, top + 0.6, -0.8 - d / 5, 0.8, 2.6, 0.8, '#8a5a44', '#5e3d2f', false); // 煙囪
      b.box(3.4, 0, 3.2, 0.5, 1.6, 0.5, '#7a5a3a', '#7a5a3a', false); // 院子的樹
      b.box(3.4, 1.4, 3.2, 2.6, 2.4, 2.6, '#5fa04a', '#73b55a', false);
    });
  } else if (tier === 1) {
    const wall = pick(r, APT_WALL);
    const w = 9, d = 7.5;
    segs.push({ w, d, from: 0, to: floors, wall, roof: '#9aa0a6', mat: 'apt' });
    extras.push((b, top) => {
      b.box(-1.5, top, -1, 3, 2.4, 3, wall, '#c25b45', false); // 頂樓加蓋
      b.box(2.4, top, 1.4, 1.8, 0.8, 1.8, '#bfc5ca', '#bfc5ca', false);
      b.box(2.4, top + 0.8, 1.4, 1.6, 1.4, 1.6, '#e9edf0', '#dfe5ea', false); // 水塔
    });
  } else if (tier === 2) {
    const glass = r() < 0.5;
    const wall = glass ? pick(r, GLASS_TINT) : pick(r, APT_WALL);
    segs.push({ w: 9, d: 9, from: 0, to: floors, wall, roof: '#8d939a', mat: glass ? 'glass' : 'apt' });
    extras.push((b, top) => {
      b.box(0, top, 0, 9.6, 0.6, 9.6, '#f2f2ee', '#c9ccd0', false); // 女兒牆
      b.box(-1.5, top + 0.6, 1, 4, 2, 3.5, '#b7bcc2', '#9aa1a8', false); // 機房
      b.box(2.6, top + 0.6, -2.4, 1.6, 1.6, 1.6, '#e6e9ec', '#d0d5da', false);
    });
  } else if (tier === 3) {
    const wall = pick(r, GLASS_TINT);
    const pod = Math.min(3, floors);
    const mid = Math.round(floors * 0.86);
    segs.push({ w: 10.5, d: 10.5, from: 0, to: pod, wall: '#eef0f2', roof: '#9aa0a6', mat: 'apt' });
    segs.push({ w: 8, d: 8, from: pod, to: mid, wall, roof: '#8a9096', mat: 'glass' });
    segs.push({ w: 6, d: 6, from: mid, to: floors, wall, roof: '#6f767d', mat: 'glass' });
    extras.push((b, top) => {
      b.box(0, top, 0, 4.4, 0.3, 4.4, '#3b4148', '#3b4148', false); // 直升機停機坪
      b.box(0, top + 0.3, 0, 2, 0.05, 0.4, '#f5f5f5', '#f5f5f5', false);
      b.box(2.2, top, 2.2, 0.25, 6, 0.25, '#c9ced3', '#c9ced3', false);
      b.box(2.2, top + 6, 2.2, 0.5, 0.5, 0.5, '#ff3b30', '#ff3b30', false);
    });
  } else {
    const wall = pick(r, GLASS_TINT);
    const f = floors;
    const cuts = [0, 4, Math.round(f * 0.55), Math.round(f * 0.78), Math.round(f * 0.92), f];
    const widths = [10.8, 9, 7.8, 6.4, 5];
    for (let k = 0; k < 5; k++) segs.push({ w: widths[k], d: widths[k], from: cuts[k], to: cuts[k + 1], wall: k ? wall : '#eef0f2', roof: '#7d848b', mat: k ? 'glass' : 'apt' });
    extras.push((b, top) => {
      b.box(0, top, 0, 3, 2.5, 3, '#c9ced3', '#aab1b8', false);
      b.box(0, top + 2.5, 0, 0.6, f * 0.35, 0.6, '#dfe3e7', '#dfe3e7', false); // 尖塔
      b.box(0, top + 2.5 + f * 0.35, 0, 0.9, 0.9, 0.9, '#ff3b30', '#ff3b30', false);
    });
  }
  return { tier, segs, extras };
}

// 產生一棟（含施工中狀態）的幾何：回傳 { apt, glass, scaffold }，座標以地塊中心為原點
export function buildingGeometry(shape, built, done) {
  const out = { apt: new GeoBuf(), glass: new GeoBuf(), scaffold: new GeoBuf(), top: 0 };
  const H = built * FLOOR;
  let topSeg = null;
  for (const s of shape.segs) {
    const y0 = s.from * FLOOR, y1 = Math.min(s.to, built) * FLOOR;
    if (y1 > y0) { out[s.mat].box(s.dx || 0, y0, s.dz || 0, s.w, y1 - y0, s.d, s.wall, s.roof); topSeg = s; }
  }
  out.top = H;
  if (done) for (const e of shape.extras) e(topSeg && topSeg.mat === 'glass' ? out.glass : out.apt, H);
  else if (topSeg) {
    // 鷹架：包住正在施工的最上面兩層，多高出一層
    const y0 = Math.max(0, H - 2 * FLOOR), y1 = H + FLOOR;
    const s = topSeg, w = s.w + 1.2, d = s.d + 1.2, x = s.dx || 0, z = s.dz || 0;
    const sc = out.scaffold;
    const V = (a, b, c) => new THREE.Vector3(a, b, c);
    const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    const uv = (len) => [0, y0 / FLOOR, len / FLOOR, y0 / FLOOR, len / FLOOR, y1 / FLOOR, 0, y1 / FLOOR];
    sc.face([V(x0, y0, z1), V(x1, y0, z1), V(x1, y1, z1), V(x0, y1, z1)], uv(w), '#ffffff');
    sc.face([V(x1, y0, z0), V(x0, y0, z0), V(x0, y1, z0), V(x1, y1, z0)], uv(w), '#ffffff');
    sc.face([V(x1, y0, z1), V(x1, y0, z0), V(x1, y1, z0), V(x1, y1, z1)], uv(d), '#ffffff');
    sc.face([V(x0, y0, z0), V(x0, y0, z1), V(x0, y1, z1), V(x0, y1, z0)], uv(d), '#ffffff');
  }
  return out;
}
// ---------- 塔式吊車 ----------
const craneMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 });
export function makeCrane(seed) {
  const g = new THREE.Group();
  const mast = new GeoBuf();
  mast.box(0, 0, 0, 1, 1, 1, '#f2b705', '#f2b705', false);
  const mastMesh = new THREE.Mesh(mergeBufs([mast]), craneMat);
  mastMesh.castShadow = true;
  const head = new THREE.Group();
  const jb = new GeoBuf();
  jb.box(0, 0, 0, 1.6, 1.6, 1.6, '#f2b705', '#e0a800', false); // 駕駛室
  jb.box(0, 0.4, 0, 0.6, 2.6, 0.6, '#f2b705', '#f2b705', false);
  jb.box(5.5, 1.4, 0, 14, 0.7, 0.7, '#f2b705', '#f2b705', false); // 吊臂
  jb.box(-3.2, 1.4, 0, 5, 0.7, 0.9, '#f2b705', '#f2b705', false); // 平衡臂
  jb.box(-4.8, 0.3, 0, 1.6, 1.2, 1.4, '#9aa0a6', '#8a9096', false); // 配重
  jb.box(9, -0.1, 0, 0.12, -1, 0.12, '#333', '#333', false);
  const jib = new THREE.Mesh(mergeBufs([jb]), craneMat);
  jib.castShadow = true;
  const cable = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1, 0.08).translate(0, -0.5, 0), new THREE.MeshBasicMaterial({ color: 0x333333 }));
  cable.position.set(9.5, 1.4, 0);
  const hook = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.4), new THREE.MeshStandardMaterial({ color: 0x8a6a3a }));
  head.add(jib, cable, hook);
  g.add(mastMesh, head);
  const spin = (seed % 2 ? 1 : -1) * (0.15 + (seed % 7) * 0.03);
  g.userData = {
    set(h, target) {
      mastMesh.scale.set(1, h, 1);
      head.position.y = h;
      const drop = Math.max(2, h - target);
      cable.scale.y = drop;
      hook.position.set(9.5, 1.4 - drop - 0.45, 0);
    },
    update(dt) { head.rotation.y += spin * dt; },
  };
  return g;
}

// ---------- 拆除／完工的煙塵 ----------
const puffGeo = new THREE.IcosahedronGeometry(1, 0);
export function makeDust(color = 0xcfc6b5) {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false, flatShading: true });
  const parts = [];
  for (let k = 0; k < 10; k++) {
    const m = new THREE.Mesh(puffGeo, mat);
    const a = (k / 10) * Math.PI * 2;
    m.userData.v = new THREE.Vector3(Math.cos(a) * (2 + Math.random() * 3), 1 + Math.random() * 3, Math.sin(a) * (2 + Math.random() * 3));
    m.position.set(0, 1, 0);
    g.add(m);
    parts.push(m);
  }
  let t = 0;
  g.userData.update = (dt) => {
    t += dt;
    for (const m of parts) { m.position.addScaledVector(m.userData.v, dt); m.userData.v.multiplyScalar(1 - dt * 1.5); m.scale.setScalar(1.5 + t * 3); }
    mat.opacity = Math.max(0, 0.85 - t * 0.7);
    return t < 1.3;
  };
  g.userData.dispose = () => mat.dispose();
  return g;
}
