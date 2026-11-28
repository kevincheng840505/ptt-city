// 台北街景的模型與貼圖：建築外牆、霓虹招牌、101、車輛、捷運列車、其他地標。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

export const vc = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.15 });

export function colored(geo, color, m) {
  const g = geo.clone();
  if (m) g.applyMatrix4(m);
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
export const M = (x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));
export const BOX = new THREE.BoxGeometry(1, 1, 1);
export const CYL = new THREE.CylinderGeometry(1, 1, 1, 12);
export const SPH = new THREE.SphereGeometry(1, 12, 8);

// ---------- 建築外牆貼圖 ----------
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }
function tex(c) { const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; }

// 老公寓：磁磚牆、鐵窗、冷氣機，一張 = 4 層樓
export function apartmentTextures() {
  const [wall, gw] = canvas(64, 128), [glow, gg] = canvas(64, 128);
  gw.fillStyle = '#e9e6df'; gw.fillRect(0, 0, 64, 128);
  gw.strokeStyle = 'rgba(0,0,0,.06)';
  for (let y = 0; y < 128; y += 4) { gw.beginPath(); gw.moveTo(0, y); gw.lineTo(64, y); gw.stroke(); }
  gg.fillStyle = '#000'; gg.fillRect(0, 0, 64, 128);
  for (let f = 0; f < 4; f++) for (let x = 0; x < 2; x++) {
    const X = 8 + x * 30, Y = 6 + f * 32;
    const lit = Math.random() < 0.45;
    const col = lit ? `hsl(${35 + Math.random() * 20},85%,${62 + Math.random() * 15}%)` : '#2b3242';
    gw.fillStyle = col; gw.fillRect(X, Y, 18, 16);
    if (lit) { gg.fillStyle = col; gg.fillRect(X, Y, 18, 16); }
    gw.strokeStyle = '#3d3f44'; gw.lineWidth = 1.5; // 鐵窗
    gw.strokeRect(X - 2, Y - 2, 22, 20);
    for (let k = 1; k < 4; k++) { gw.beginPath(); gw.moveTo(X - 2 + k * 5.5, Y - 2); gw.lineTo(X - 2 + k * 5.5, Y + 18); gw.stroke(); }
    if (Math.random() < 0.6) { gw.fillStyle = '#c9cbcf'; gw.fillRect(X + 2, Y + 20, 12, 6); } // 冷氣機
  }
  return [tex(wall), tex(glow)];
}

// 辦公大樓：玻璃帷幕
export function glassTextures() {
  const [wall, gw] = canvas(64, 128), [glow, gg] = canvas(64, 128);
  gw.fillStyle = '#5d7590'; gw.fillRect(0, 0, 64, 128);
  gg.fillStyle = '#000'; gg.fillRect(0, 0, 64, 128);
  for (let f = 0; f < 8; f++) for (let x = 0; x < 4; x++) {
    const lit = Math.random() < 0.4;
    const col = lit ? `hsl(${200 + Math.random() * 30},60%,${75 + Math.random() * 15}%)` : `hsl(210,25%,${30 + Math.random() * 12}%)`;
    gw.fillStyle = col; gw.fillRect(x * 16 + 1, f * 16 + 1, 14, 13);
    if (lit) { gg.fillStyle = col; gg.fillRect(x * 16 + 1, f * 16 + 1, 14, 13); }
  }
  return [tex(wall), tex(glow)];
}

export const TILE_COLORS = ['#e8dcc4', '#dcb9a8', '#cfd3d6', '#c8d4c0', '#e6cfa0', '#bfb7ad', '#d6c6d8', '#f0ece2'];

// ---------- 直式霓虹招牌 ----------
const SIGN_WORDS = ['牛肉麵', '珍珠奶茶', '鹽酥雞', '卡拉OK', '補習班', '診所', '當舖', '眼鏡行', '自助餐', '便當', '刺青', '網咖', '按摩', '旅社', '書局', '麻辣鍋', '早餐店', '水餃', '牙醫', '銀樓', '藥局', '滷肉飯', '豆花', '咖啡', '理髮', '手機', '火鍋', '熱炒', '電影院', '彩券'];
const SIGN_COLORS = [['#d7263d', '#fff7c2'], ['#1b4dd6', '#ffffff'], ['#0f8a5f', '#fff7c2'], ['#7a1fa2', '#ffe1f5'], ['#f08a00', '#ffffff'], ['#101418', '#ff4fa3'], ['#101418', '#39d0ff'], ['#ffd400', '#d7263d']];
let signTexCache;
export function signTextures() {
  if (signTexCache) return signTexCache;
  signTexCache = SIGN_WORDS.map((w, i) => {
    const [c, g] = canvas(64, 64 + 56 * w.length);
    const [bg, fg] = SIGN_COLORS[i % SIGN_COLORS.length];
    g.fillStyle = bg; g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(4, 4, c.width - 8, c.height - 8);
    g.fillStyle = fg; g.font = 'bold 46px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    [...w].forEach((ch, k) => g.fillText(ch, 32, 60 + k * 56));
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return { tex: t, aspect: c.width / c.height };
  });
  return signTexCache;
}

// ---------- 台北 101 ----------
export function makeTaipei101() {
  const g = new THREE.Group();
  const glass = new THREE.MeshStandardMaterial({ color: 0x5f8f86, metalness: 0.6, roughness: 0.25, emissive: 0x2a6b5f, emissiveIntensity: 0.35 });
  const light = new THREE.MeshBasicMaterial({ color: 0xa8ffe8 });
  const frustum = (rb, rt, h) => new THREE.CylinderGeometry(rt, rb, h, 4, 1).rotateY(Math.PI / 4);
  let y = 0;
  const add = (geo, mat, h) => { const m = new THREE.Mesh(geo, mat); m.position.y = y + h / 2; m.castShadow = true; g.add(m); y += h; };
  add(new THREE.BoxGeometry(14, 6, 14), new THREE.MeshStandardMaterial({ color: 0x6f7c80, roughness: 0.6 }), 6); // 裙樓
  add(frustum(7.2, 5.4, 34), glass, 34); // 塔身底座
  for (let k = 0; k < 8; k++) { // 八節「竹節」
    add(frustum(4.6, 6.3, 13), glass, 13);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(9, 0.35, 9), light);
    ring.position.y = y - 0.2; g.add(ring);
  }
  add(frustum(4.4, 3.4, 6), glass, 6);
  add(frustum(3, 2.2, 5), glass, 5);
  add(new THREE.CylinderGeometry(0.5, 0.9, 26, 8), new THREE.MeshStandardMaterial({ color: 0xc0c6c8, metalness: 0.8, roughness: 0.3 }), 26);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 6), new THREE.MeshBasicMaterial({ color: 0xff3b3b }));
  tip.position.y = y; g.add(tip);
  g.userData.height = y;
  g.userData.tip = tip;
  return g;
}

// ---------- 車輛模型（面向 +z，白色車身讓 instanceColor 上色） ----------
function wheels(len, w, r) {
  const out = [];
  for (const z of [-len * 0.32, len * 0.32]) for (const x of [-w / 2, w / 2])
    out.push(colored(CYL, '#1a1a1a', M(x, r, z, r, 0.5, r, 0, 0, Math.PI / 2)));
  return out;
}
export function carGeo(taxi) {
  const p = [
    colored(BOX, '#ffffff', M(0, 1.6, 0, 4.4, 1.6, 9)),
    colored(BOX, '#2a3442', M(0, 3.1, -0.4, 3.9, 1.5, 5)),
    colored(BOX, '#ffeaa0', M(0, 1.8, 4.5, 3.6, 0.5, 0.1)), // 車頭燈
    colored(BOX, '#ff3030', M(0, 1.8, -4.5, 3.6, 0.4, 0.1)),
    ...wheels(9, 4.2, 0.85),
  ];
  if (taxi) p.push(colored(BOX, '#ffffff', M(0, 4.1, -0.4, 1.6, 0.5, 0.8)));
  return mergeGeometries(p);
}
export function busGeo() {
  return mergeGeometries([
    colored(BOX, '#ffffff', M(0, 2.9, 0, 4.6, 4.4, 17)),
    colored(BOX, '#2a3442', M(0, 3.6, 0.2, 4.7, 1.6, 15.5)),
    colored(BOX, '#2a3442', M(0, 3.2, 8.52, 4.2, 2.4, 0.05)),
    colored(BOX, '#ffb000', M(0, 4.75, 8.53, 3, 0.5, 0.05)), // 路線牌
    ...wheels(17, 4.4, 1.0),
  ]);
}
export function scooterGeo() {
  // 機車＋騎士（台北街頭的主角）
  return mergeGeometries([
    colored(BOX, '#ffffff', M(0, 1.3, -0.3, 1.2, 1.0, 3.2)),
    colored(BOX, '#ffffff', M(0, 1.9, 1.2, 1.1, 1.6, 0.4)),
    colored(BOX, '#202124', M(0, 2.0, -0.6, 1.0, 0.3, 1.8)),
    colored(CYL, '#1a1a1a', M(0, 0.6, 1.4, 0.6, 0.35, 0.6, 0, 0, Math.PI / 2)),
    colored(CYL, '#1a1a1a', M(0, 0.6, -1.5, 0.6, 0.35, 0.6, 0, 0, Math.PI / 2)),
    colored(CYL, '#3c4b63', M(0, 3.0, -0.5, 0.5, 1.4, 0.4)),
    colored(SPH, '#ffe0c7', M(0, 4.1, -0.4, 0.6, 0.6, 0.6)),
    colored(SPH, '#ffffff', M(0, 4.25, -0.45, 0.7, 0.62, 0.7)),
    colored(BOX, '#202124', M(0, 4.15, 0.15, 1.0, 0.3, 0.2)),
  ]);
}
export function trainGeo(band = '#1f5fbf') {
  // 捷運列車（三節），白色車身、藍色腰帶
  const p = [];
  for (const z of [-12.6, 0, 12.6]) {
    p.push(colored(BOX, '#e9edf0', M(0, 1.8, z, 3.8, 3.4, 12.2)));
    p.push(colored(BOX, band, M(0, 1.0, z, 3.85, 0.5, 12.25)));
    p.push(colored(BOX, '#1f2730', M(0, 2.4, z, 3.86, 1.1, 10.5)));
  }
  return mergeGeometries(p);
}


// ---------- 其他地標（簡化但認得出來的造型） ----------
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra });
function mesh(geo, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, ry = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.y = ry;
  m.castShadow = m.receiveShadow = true;
  return m;
}
const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const roofGeo = (sides = 4) => new THREE.CylinderGeometry(0.5, 1, 1, sides).rotateY(Math.PI / sides).translate(0, 0.5, 0); // 四面坡屋頂
const lit = (color) => new THREE.MeshBasicMaterial({ color });

export function makeLandmark(id) {
  if (id === '101') return makeTaipei101();
  const g = new THREE.Group();
  const add = (...a) => { const m = mesh(...a); g.add(m); return m; };
  const updates = [];
  switch (id) {
    case 'station': { // 台北車站：方正的米色大樓、深色四坡屋頂
      add(box, std('#d9cba8'), 0, 0, 0, 44, 14, 28);
      add(box, lit('#ffe2a8'), 0, 3, 0, 44.2, 2, 28.2);
      add(roofGeo(), std('#55666a'), 0, 14, 0, 34, 8, 22);
      break;
    }
    case 'office': { // 總統府：紅磚白飾帶、中央高塔
      const brick = std('#b5523b');
      add(box, brick, 0, 0, 0, 42, 12, 12);
      for (const y of [4, 8, 12]) add(box, std('#f0ece2'), 0, y, 0, 42.3, 0.6, 12.3);
      add(box, brick, 0, 0, 0, 8, 36, 8);
      add(box, std('#f0ece2'), 0, 36, 0, 9, 2, 9);
      add(roofGeo(), std('#3a4e5c'), 0, 38, 0, 6, 5, 6);
      break;
    }
    case 'cks': { // 中正紀念堂：白色八角殿、藍色琉璃瓦屋頂
      const white = std('#f4f3ee');
      add(box, white, 0, 0, 0, 34, 5, 34);
      add(new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0), white, 0, 5, 0, 10, 14, 10);
      add(roofGeo(8), std('#2d4fa3', { roughness: 0.4 }), 0, 19, 0, 14, 6, 14);
      add(roofGeo(8), std('#2d4fa3', { roughness: 0.4 }), 0, 25, 0, 8, 6, 8);
      add(new THREE.SphereGeometry(1, 12, 8), std('#e6b33a', { metalness: 0.8 }), 0, 31.5, 0, 1.2, 1.2, 1.2);
      break;
    }
    case 'grand': { // 圓山大飯店：紅柱金頂的宮殿式大樓
      add(box, std('#b8322f'), 0, 0, 0, 44, 30, 14);
      add(box, lit('#ffd27a'), 0, 8, 7.05, 40, 14, 0.1);
      add(roofGeo(), std('#e2a33b', { metalness: 0.3 }), 0, 30, 0, 52, 8, 22);
      add(box, std('#b8322f'), 0, 38, 0, 10, 5, 8);
      add(roofGeo(), std('#e2a33b', { metalness: 0.3 }), 0, 43, 0, 14, 5, 12);
      break;
    }
    case 'temple': { // 龍山寺：紅色殿宇、橘色燕尾屋頂
      add(box, std('#c0392b'), 0, 0, 0, 30, 7, 22);
      add(roofGeo(), std('#e07b2e'), 0, 7, 0, 36, 6, 28);
      add(box, std('#c0392b'), 0, 13, 0, 12, 4, 10);
      add(roofGeo(), std('#e07b2e'), 0, 17, 0, 16, 4, 13);
      add(box, lit('#ffcf6b'), 0, 1, 11.1, 20, 4, 0.1);
      break;
    }
    case 'redhouse': { // 西門紅樓：紅磚八角樓
      add(new THREE.CylinderGeometry(1, 1, 1, 8).translate(0, 0.5, 0), std('#a84632'), 0, 0, 0, 9, 12, 9);
      add(roofGeo(8), std('#3a3f4b'), 0, 12, 0, 9.5, 5, 9.5);
      add(box, std('#a84632'), 0, 0, -12, 18, 9, 14);
      add(box, lit('#ffd27a'), 0, 3, 0, 9.3, 1.2, 9.3);
      break;
    }
    case 'sysmh': { // 國父紀念館：白牆黃色大屋頂
      add(box, std('#efe9dc'), 0, 0, 0, 40, 10, 30);
      add(roofGeo(), std('#e3b23c'), 0, 10, 0, 50, 9, 38);
      break;
    }
    case 'arena': { // 小巨蛋
      add(new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#d7dde2', { metalness: 0.5, roughness: 0.3 }), 0, 0, 0, 24, 10, 18);
      break;
    }
    case 'dome': { // 大巨蛋
      add(new THREE.SphereGeometry(1, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2), std('#eef1f3', { metalness: 0.4, roughness: 0.3 }), 0, 0, 0, 27, 13, 27);
      add(new THREE.TorusGeometry(27, 0.8, 6, 40).rotateX(Math.PI / 2), lit('#9fd3ff'), 0, 1, 0);
      break;
    }
    case 'wheel': { // 美麗華摩天輪（會轉）
      add(box, std('#cfc6b8'), 0, 0, 0, 34, 12, 24);
      const wheel = new THREE.Group();
      wheel.position.set(0, 30, 6);
      const R = 17;
      wheel.add(new THREE.Mesh(new THREE.TorusGeometry(R, 0.5, 6, 48), lit('#ff6fa8')));
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * Math.PI * 2;
        const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.3, R, 0.3), std('#dddddd'));
        spoke.position.set(Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0); spoke.rotation.z = a - Math.PI / 2;
        const cab = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), std(['#e94f86', '#f0c419', '#3cb371', '#2f4da0'][k % 4]));
        cab.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
        cab.userData.cab = true;
        wheel.add(spoke, cab);
      }
      add(box, std('#999'), -6, 12, 6, 1, 18, 1);
      add(box, std('#999'), 6, 12, 6, 1, 18, 1);
      g.add(wheel);
      updates.push((dt) => { wheel.rotation.z += dt * 0.12; for (const c of wheel.children) if (c.userData.cab) c.rotation.z = -wheel.rotation.z; });
      break;
    }
    case 'ntu': { // 台大：椰林大道與圖書館
      add(box, std('#b8644a'), 0, 0, -14, 26, 10, 10);
      add(roofGeo(), std('#6b4a3a'), 0, 10, -14, 28, 4, 12);
      for (let z = -6; z <= 18; z += 6) for (const x of [-4, 4]) {
        add(new THREE.CylinderGeometry(0.4, 0.5, 1, 6).translate(0, 0.5, 0), std('#9b8a70'), x, 0, z, 1, 12, 1);
        add(new THREE.ConeGeometry(3, 2.5, 6), std('#3f7a3a', { flatShading: true }), x, 12.5, z);
      }
      break;
    }
    case 'market': { // 士林夜市：一排排攤販與燈籠
      for (let x = -15; x <= 15; x += 6) for (const z of [-8, 0, 8]) {
        add(box, std(['#c0392b', '#2f4da0', '#f0c419', '#3cb371'][(x + z + 40) % 4]), x, 0, z, 4.5, 3, 4);
        add(new THREE.SphereGeometry(0.6, 8, 6), lit(z % 16 ? '#ffd27a' : '#ff5a5a'), x, 4, z + 2.4);
      }
      break;
    }
  }
  g.userData.update = (dt) => updates.forEach((u) => u(dt));
  return g;
}

// 飛機（松山機場起降用）
export function planeGeo() {
  return mergeGeometries([
    colored(CYL, '#f2f2f2', M(0, 0, 0, 1.6, 22, 1.6, Math.PI / 2)),
    colored(SPH, '#f2f2f2', M(0, 0, 11, 1.6, 1.6, 2.4)),
    colored(BOX, '#e0e0e0', M(0, -0.2, 1, 26, 0.4, 4)),
    colored(BOX, '#e0e0e0', M(0, 0.2, -9.5, 9, 0.3, 2.2)),
    colored(BOX, '#2f6fd6', M(0, 3, -9.5, 0.4, 6, 3)),
    colored(BOX, '#2f6fd6', M(0, -0.4, 0, 1.65, 0.5, 21)),
  ]);
}
