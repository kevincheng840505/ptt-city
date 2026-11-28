// PTT 視覺化城市 — 前端 (Three.js)
// 一個看板 = 一個城區；人氣與即時流量決定大樓高度與燈光；每個帳號是一個 Q 版小人，發文/推文時跑到該區。

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { DEMO_BOARDS, createDemo } from './demo.js';
import { buildAvatar, avatarMaterial, armRest } from './chibi.js';
import { buildingGeometry, shapeOf, floorsFor, tierOf, TIERS, FLOOR, materials as buildMats, setNight, makeCrane, makeDust, mergeBufs } from './build.js';
import { buildScenery, buildStreets, buildFiller, buildLandmarks, buildMRT, buildAirport } from './city.js';
import { buildGrid, assignBoards, LANDMARKS, geo } from './taipeiMap.js';
import { createSky, createRadar, nearestArea, cutaway, applyCutaway } from './hud.js';

// ---------- 常數 ----------
const CELL = 64; // 一個城區格子（含道路）
const DISTRICT = 46; // 城區地塊大小
const m4 = new THREE.Matrix4();
const MAX_CHIBI = 300;
const ACTIVITY_WINDOW = 5 * 60 * 1000;

// ---------- 小工具 ----------
const $ = (id) => document.getElementById(id);
const hash = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619); return h >>> 0; };
const rng = (seed) => () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296;
const lerp = (a, b, t) => a + (b - a) * t;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const tagClass = (ev) => ev.type === 'post' ? 't-post' : ev.tag?.startsWith('推') ? 't-push' : ev.tag?.startsWith('噓') ? 't-boo' : 't-arrow';

// ---------- 場景 ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a2340);
scene.fog = new THREE.Fog(0x1a2340, 900, 4200);

const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 1, 16000);
// 模擬城市式的斜 45 度俯瞰，從東南方看台北盆地
camera.position.set(60 + 700, 900, 120 + 700);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.maxPolarAngle = Math.PI * 0.46;
controls.minDistance = 20;
controls.maxDistance = 3200;
controls.target.set(60, 0, 120);
// 模擬城市操作：左鍵拖曳平移、右鍵旋轉、滾輪縮放；手機單指平移、雙指縮放旋轉
controls.mouseButtons = { LEFT: THREE.MOUSE.PAN, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };
controls.touches = { ONE: THREE.TOUCH.PAN, TWO: THREE.TOUCH.DOLLY_ROTATE };
controls.screenSpacePanning = false;

const hemi = new THREE.HemisphereLight(0xbcd2ff, 0x2a2238, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xffe2c0, 1.4);
sun.position.set(200, 320, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -320, right: 320, top: 320, bottom: -320, far: 1400 });
scene.add(sun, sun.target);
const SUN_OFFSET = new THREE.Vector3(260, 420, 160);
const sky = createSky(scene, renderer, { sun, hemi });


function textSprite(text, { size = 28, color = '#fff', bg = 'rgba(10,14,28,.75)', pad = 10, radius = 10, border = null } = {}) {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = `bold ${size}px "Noto Sans TC","PingFang TC","Microsoft JhengHei",sans-serif`;
  g.font = font;
  const lines = String(text).split('\n');
  const w = Math.ceil(Math.max(...lines.map((l) => g.measureText(l).width))) + pad * 2;
  const h = lines.length * size * 1.25 + pad * 2;
  c.width = w; c.height = h;
  g.font = font;
  g.fillStyle = bg;
  g.beginPath(); g.roundRect(1, 1, w - 2, h - 2, radius); g.fill();
  if (border) { g.strokeStyle = border; g.lineWidth = 3; g.stroke(); }
  g.fillStyle = color; g.textBaseline = 'top';
  lines.forEach((l, i) => g.fillText(l, pad, pad + i * size * 1.25));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  sp.userData.aspect = w / h;
  sp.userData.h = h;
  return sp;
}
// 固定螢幕大小的標籤：不管鏡頭多近都不會變成巨大招牌（h = 佔畫面高度的比例）
function screenSize(sp, h, parentScale = 1) {
  sp.material.sizeAttenuation = false;
  sp.scale.set((h * sp.userData.aspect) / parentScale, h / parentScale, 1);
}
function disposeSprite(sp) { sp.material.map.dispose(); sp.material.dispose(); }

// ---------- 城區 ----------
const districts = new Map(); // board -> District

// 真實台北地圖網格：每格約 530 公尺見方
const MAP = buildGrid(CELL, DISTRICT);
for (const lm of LANDMARKS) {
  const p = geo(...lm.ll);
  let best = null, bd = Infinity;
  for (const c of MAP.cells) {
    if (c.kind === 'airport' || c.landmark) continue;
    const d = Math.hypot(c.x - p.x, c.z - p.z);
    if (d < bd) { bd = d; best = c; }
  }
  if (best) best.landmark = lm;
}
const scenery = buildScenery(scene, MAP);
const streets = buildStreets(scene, { CELL, DISTRICT, cells: MAP.cells });
const landmarks = buildLandmarks(scene, { DISTRICT, cells: MAP.cells.filter((c) => c.landmark) });
const mrt = buildMRT(scene);
const airport = buildAirport(scene);
const HOTSPOTS = [[121.5645, 25.034, 520], [121.517, 25.047, 360], [121.544, 25.052, 380], [121.544, 25.041, 360], [121.5225, 25.058, 300]]
  .map(([lon, lat, r]) => ({ ...geo(lon, lat), r }));
let filler = null;

const LOT = DISTRICT / 4; // 一格街廓切成 4×4 塊地，一塊地 = 一篇文章
const EDGE = DISTRICT / 2 + 1.3; // 人行道離街廓中心的距離
const DIRT = new THREE.Color(0xa47d55);
const tmpV = new THREE.Vector3();
let lastTierToast = 0;

// 看板城區：一個看板佔 1～4 格街廓（人氣越高越大），每塊地是一篇文章，推文越多蓋越高
class District {
  constructor(info, cells, area) {
    this.info = info;
    this.name = info.name;
    this.cells = cells;
    this.center = new THREE.Vector3(cells.reduce((s, c) => s + c.x, 0) / cells.length, 0, cells.reduce((s, c) => s + c.z, 0) / cells.length);
    this.area = area; // 所在行政區
    this.events = [];
    this.prosperity = 0.2;
    this.group = new THREE.Group();
    scene.add(this.group);
    const h = hash(this.name);
    this.hue = (h % 360) / 360;
    this.zone = new THREE.Color().setHSL(this.hue, 0.3, 0.82); // 模擬城市的分區色
    const zoneDark = new THREE.Color().setHSL(this.hue, 0.75, 0.5);

    // 街廓底座（人行道）＋分區外框
    const plate = new THREE.InstancedMesh(new THREE.BoxGeometry(DISTRICT, 0.6, DISTRICT).translate(0, 0.3, 0), new THREE.MeshStandardMaterial({ color: 0xe2ddd2, roughness: 0.95 }), cells.length);
    const frame = new THREE.InstancedMesh(new THREE.RingGeometry(DISTRICT / 2 - 0.9, DISTRICT / 2 - 0.2, 4, 1).rotateZ(Math.PI / 4).scale(Math.SQRT2, Math.SQRT2, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: zoneDark }), cells.length);
    cells.forEach((c, n) => { plate.setMatrixAt(n, m4.makeTranslation(c.x, 0, c.z)); frame.setMatrixAt(n, m4.makeTranslation(c.x, 0.66, c.z)); });
    plate.receiveShadow = true;
    this.group.add(plate, frame);

    // 地塊
    this.lots = [];
    for (const c of cells) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
      const x = c.x + (a - 1.5) * LOT, z = c.z + (b - 1.5) * LOT;
      this.lots.push({ x, z, cell: c, post: null, i: this.lots.length });
    }
    this.pads = new THREE.InstancedMesh(new THREE.BoxGeometry(LOT - 1.1, 0.2, LOT - 1.1).translate(0, 0.7, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), this.lots.length);
    this.lots.forEach((l, n) => { this.pads.setMatrixAt(n, m4.makeTranslation(l.x, 0, l.z)); this.pads.setColorAt(n, this.zone); });
    this.pads.receiveShadow = true;
    this.group.add(this.pads);

    // 所有大樓合併成三個網格（一般外牆、玻璃帷幕、鷹架），有變動才重建
    this.meshes = {};
    for (const k of ['apt', 'glass', 'scaffold']) {
      const m = new THREE.Mesh(new THREE.BufferGeometry(), buildMats[k]);
      m.castShadow = k !== 'scaffold';
      m.receiveShadow = k !== 'scaffold';
      m.userData.district = this;
      m.userData.kind = k;
      this.group.add(m);
      this.meshes[k] = m;
      if (k !== 'scaffold') pickables.push(m);
    }
    this.ranges = { apt: [], glass: [] };
    this.posts = new Map();
    this.cranes = new Map();
    this.fx = [];
    this.dirty = true;
    this.lastBuild = 0;
    this.tallest = 0;

    // 熱度圖用的長條（模擬城市資料圖層）
    this.heat = new THREE.Mesh(new THREE.BoxGeometry(14, 1, 14).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: 0x44dd66, transparent: true, opacity: 0.85 }));
    this.heat.position.copy(this.center);
    this.heat.visible = false;
    this.group.add(this.heat);
    this.pulse = 0;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(3, 4.2, 40), new THREE.MeshBasicMaterial({ color: zoneDark, transparent: true, opacity: 0, side: THREE.DoubleSide }));
    this.ring.rotation.x = -Math.PI / 2;
    this.ring.position.copy(this.center).setY(1);
    this.group.add(this.ring);
    this.updateSign();
  }

  // ---- 文章（地塊）----
  findPost(ev) {
    if (ev.post && this.posts.has(ev.post)) return this.posts.get(ev.post);
    if (ev.title) for (const p of this.posts.values()) if (p.title === ev.title) return p;
    return null;
  }
  addPost({ post, title, author, pushes = 0 }, { seed = false, delay = 0 } = {}) {
    const id = post || `${this.name}:${title}:${author}`;
    if (this.posts.has(id)) return this.posts.get(id);
    let lot = null;
    const free = this.lots.filter((l) => !l.post);
    if (free.length) lot = free[Math.floor(Math.random() * free.length)];
    else {
      if (seed) return null; // 開站的舊文章不拆別人的房子
      // 地不夠：拆掉最冷門、最久沒人推的那棟，改蓋新文章
      const now = performance.now();
      let worst = null, ws = Infinity;
      for (const p of this.posts.values()) {
        const sc = (p.pushes + 2) / (1 + (now - p.lastPush) / 60000);
        if (sc < ws && p !== hotPost) { ws = sc; worst = p; }
      }
      if (!worst) return null;
      lot = worst.lot;
      this.removePost(worst);
    }
    const now = performance.now();
    const p = {
      id, title: title || '(無標題)', author: author || '?', board: this.name, pushes, lot, district: this,
      seed: hash(id), built: 0, target: floorsFor(pushes), shape: null, shownFloors: -1, startAt: now + delay,
      foundUntil: now + delay + (seed ? 400 : 1600), doneAt: 0, lastPush: now - (seed ? 600000 : 0), pushers: [], geo: null, recent: [],
    };
    p.shape = shapeOf(p.target, p.seed);
    lot.post = p;
    this.posts.set(id, p);
    this.setPad(p, true);
    this.dirty = true;
    return p;
  }
  removePost(p) {
    this.posts.delete(p.id);
    p.lot.post = null;
    this.setPad(p, false);
    this.dropCrane(p);
    if (p.geo && p.built > 1.5) this.addFx(makeDust(), p.lot.x, p.lot.z, Math.min(3, 1 + p.built / 10));
    this.dirty = true;
  }
  pushPost(p, total) {
    p.pushes = Math.max(p.pushes + 1, total || 0);
    p.lastPush = performance.now();
    p.recent.push(p.lastPush);
    const t = floorsFor(p.pushes);
    if (t !== p.target) {
      const before = tierOf(p.target);
      p.target = t;
      p.shape = shapeOf(t, p.seed);
      p.shownFloors = -1;
      this.setPad(p, true);
      const tier = tierOf(t);
      if (tier > before && tier >= 3 && performance.now() - lastTierToast > 5000) {
        lastTierToast = performance.now();
        toast(`🏗️ ${this.name}「${p.title.slice(0, 18)}」推爆了，正在蓋成${TIERS[tier].name}！（點這裡去看）`, () => flyTo(new THREE.Vector3(p.lot.x, 0, p.lot.z), 110 + t * 3));
      }
    }
  }
  setPad(p, building) {
    this.pads.setColorAt(p.lot.i, building ? DIRT : this.zone);
    this.pads.instanceColor.needsUpdate = true;
  }
  addFx(obj, x, z, s = 1) {
    obj.position.set(x, 0.8, z);
    obj.scale.setScalar(s);
    this.group.add(obj);
    this.fx.push(obj);
  }
  dropCrane(p) {
    const c = this.cranes.get(p);
    if (c) { this.group.remove(c); this.cranes.delete(p); }
  }
  lotFront(p) {
    // 地塊最靠近馬路那一側的人行道
    const c = p.lot.cell, ox = p.lot.x - c.x, oz = p.lot.z - c.z;
    return Math.abs(ox) >= Math.abs(oz)
      ? new THREE.Vector3(c.x + Math.sign(ox) * EDGE, 0.8, p.lot.z + (Math.random() - 0.5) * 4)
      : new THREE.Vector3(p.lot.x + (Math.random() - 0.5) * 4, 0.8, c.z + Math.sign(oz) * EDGE);
  }

  updateSign() {
    if (this.sign) { this.group.remove(this.sign); disposeSprite(this.sign); }
    const recent = this.recentCount();
    this.sign = textSprite(`${this.name}\n${this.area}區 · ${recent} 則/5分`, { size: 30, color: '#1d2433', bg: 'rgba(255,255,255,.92)', border: `hsl(${this.hue * 360},70%,50%)` });
    const s = 9 + Math.sqrt(this.cells.length) * 2;
    this.sign.scale.set(s * this.sign.userData.aspect, s, 1);
    this.sign.position.copy(this.center).setY(this.signY ?? 30);
    this.group.add(this.sign);
    // 最熱門的那篇文章：頂上掛招牌
    let top = null;
    for (const p of this.posts.values()) if (!top || p.pushes > top.pushes) top = p;
    const key = top ? `${top.id}|${top.pushes}|${Math.round(top.built)}` : '';
    if (key !== this.topKey) {
      this.topKey = key;
      if (this.topSign) { this.group.remove(this.topSign); disposeSprite(this.topSign); this.topSign = null; }
      if (top && top.pushes >= 5) {
        let t = top.title;
        if (t.length > 20) t = t.slice(0, 19) + '…';
        this.topSign = textSprite(`🔥 ${t}\n推 ${top.pushes} · ${Math.round(top.built)} 樓`, { size: 24, color: '#fff', bg: 'rgba(200,60,40,.88)', pad: 8, radius: 8 });
        screenSize(this.topSign, 0.045);
        this.topSign.userData.post = top;
        this.group.add(this.topSign);
      }
    }
  }

  recentCount() {
    const cut = Date.now() - ACTIVITY_WINDOW;
    while (this.events.length && this.events[0] < cut) this.events.shift();
    return this.events.length;
  }

  hit() {
    this.events.push(Date.now());
    this.pulse = 1;
  }

  setProsperity(p) {
    this.prosperity = p;
  }

  tick(dt, now) {
    let tallest = 0;
    for (const p of this.posts.values()) {
      if (now < p.foundUntil) continue; // 還在整地、打地基
      if (p.built < p.target && p.frozen == null) { // frozen：截圖用，暫停在施工中
        // 一層一層往上蓋：落後越多蓋越快
        p.built = Math.min(p.target, p.built + dt * (1.1 + (p.target - p.built) * 0.12));
        if (p.built >= p.target) p.doneAt = now;
      } else if (p.built > p.target) p.built = p.target;
      const building = p.built < p.target;
      const floors = Math.max(0, Math.floor(p.built + 1e-6));
      const done = !building && now - p.doneAt > 700;
      const want = floors * 2 + (done ? 1 : 0);
      if (want !== p.shownFloors) {
        p.shownFloors = want;
        p.geo = buildingGeometry(p.shape, floors, done);
        for (const k of ['apt', 'glass', 'scaffold']) offsetBuf(p.geo[k], p.lot.x, 0.8, p.lot.z);
        this.dirty = true;
        if (done) {
          this.setPad(p, false);
          if (p.target >= 7) this.addFx(makeDust(0xffffff), p.lot.x, p.lot.z, 0.8); // 完工剪綵的白煙
        }
      }
      // 10 樓以上用塔式吊車
      const needCrane = p.target >= 8 && (building || now - p.doneAt < 1500);
      let crane = this.cranes.get(p);
      if (needCrane && !crane) {
        crane = makeCrane(p.seed);
        const c = p.lot.cell;
        crane.position.set(p.lot.x + Math.sign(p.lot.x - c.x) * 5.2, 0.8, p.lot.z + Math.sign(p.lot.z - c.z) * 5.2);
        this.group.add(crane);
        this.cranes.set(p, crane);
      } else if (!needCrane && crane) { this.dropCrane(p); crane = null; }
      if (crane) { const H = p.built * FLOOR; crane.userData.set(H + 8, H); crane.userData.update(dt); }
      tallest = Math.max(tallest, p.built * FLOOR + (p.target >= 23 ? p.target * 0.4 + 4 : 3));
    }
    this.tallest = tallest;
    if (this.dirty && now - this.lastBuild > 120) this.rebuild(now);
    for (let k = this.fx.length - 1; k >= 0; k--) {
      const f = this.fx[k];
      if (!f.userData.update(dt)) { this.group.remove(f); f.userData.dispose(); this.fx.splice(k, 1); }
    }
    this.signY = Math.min(Math.max(30, tallest + 12), 240);
    if (this.sign) this.sign.position.y = lerp(this.sign.position.y, this.signY, dt * 2);
    if (this.topSign) {
      const p = this.topSign.userData.post;
      this.topSign.position.set(p.lot.x, 0.8 + p.built * FLOOR + (p.target >= 23 ? p.target * 0.4 + 9 : 7), p.lot.z);
    }
    if (this.heat.visible) {
      const hh = 6 + Math.min(280, this.recentCount() * 10);
      this.heat.scale.y = lerp(this.heat.scale.y, hh, dt * 3);
      this.heat.material.color.setHSL(0.33 * (1 - Math.min(1, this.prosperity * 1.2)), 0.9, 0.5);
    }
    this.pulse = Math.max(0, this.pulse - dt * 0.8);
    this.ring.material.opacity = this.pulse * 0.8;
    const s = 1 + (1 - this.pulse) * 6;
    this.ring.scale.set(s, s, s);
  }

  rebuild(now) {
    this.lastBuild = now;
    this.dirty = false;
    for (const k of ['apt', 'glass', 'scaffold']) {
      const bufs = [], ranges = [];
      let o = 0;
      for (const p of this.posts.values()) {
        const b = p.geo?.[k];
        if (!b || !b.count) continue;
        bufs.push(b);
        ranges.push([o, o + b.count, p]);
        o += b.count;
      }
      const m = this.meshes[k];
      m.geometry.dispose();
      m.geometry = bufs.length ? mergeBufs(bufs) : new THREE.BufferGeometry();
      if (k !== 'scaffold') this.ranges[k] = ranges;
    }
  }
  postAtVertex(kind, v) {
    for (const [a, b, p] of this.ranges[kind]) if (v >= a && v < b) return p;
    return null;
  }

  // 人行道上隨機一點（世界座標）
  randomSpot() {
    const c = this.cells[Math.floor(Math.random() * this.cells.length)];
    const along = (Math.random() - 0.5) * 2 * EDGE;
    const side = Math.random() < 0.5 ? -EDGE : EDGE;
    return Math.random() < 0.5 ? new THREE.Vector3(c.x + along, 0.8, c.z + side) : new THREE.Vector3(c.x + side, 0.8, c.z + along);
  }
}
function offsetBuf(b, x, y, z) {
  for (let i = 0; i < b.p.length; i += 3) { b.p[i] += x; b.p[i + 1] += y; b.p[i + 2] += z; }
}

// 看板大小：最熱門的 4 個看板佔 2×2 格，接下來 8 個佔 2 格，其他 1 格
const cellsFor = (rank) => (rank < 4 ? 4 : rank < 12 ? 2 : 1);
let hotPost = null;
let introDone = false;

function layoutDistricts(boards) {
  const sorted = [...boards].sort((a, b) => (b.nuser || 0) - (a.nuser || 0));
  const known = sorted.filter((b) => districts.has(b.name));
  // 已存在的城區保留位置，只有新看板要找空位；看板組合變化太大就整個重排
  if (known.length < sorted.length / 2 || districts.size === 0) {
    for (const d of districts.values()) { scene.remove(d.group); for (const m of Object.values(d.meshes)) { const i = pickables.indexOf(m); if (i >= 0) pickables.splice(i, 1); } }
    districts.clear();
    // 看板依主題放進對應的行政區（股票在信義、科技工作在內湖…），其餘依人氣從市中心往外排
    const placed = assignBoards(sorted, MAP.cells, (b, rank) => cellsFor(rank));
    for (const b of sorted) { const p = placed.get(b.name); if (p) districts.set(b.name, new District(b, p.cells, p.district)); }
    const used = new Set([...placed.values()].flatMap((p) => p.cells));
    filler?.dispose();
    filler = buildFiller(scene, { CELL, DISTRICT, hotspots: HOTSPOTS, cells: MAP.cells.filter((c) => !used.has(c) && !c.landmark && c.kind !== 'airport') });
    for (const d of districts.values()) d.heat.visible = heat;
    sky.set(sky.night); // 新蓋的大樓也套用目前的日夜燈光
    if (!introDone && sorted.length) {
      // 一開場先飛到最熱門的看板，看得到一棟棟大樓正在施工
      introDone = true;
      const c = districts.get(sorted[0].name).center;
      controls.target.copy(c);
      camera.position.set(c.x + 260, 330, c.z + 260);
    }
  } else {
    for (const b of sorted) if (districts.has(b.name)) districts.get(b.name).info = b;
  }
  recomputeProsperity();
}


function recomputeProsperity() {
  const list = [...districts.values()];
  if (!list.length) return;
  const maxUser = Math.max(1, ...list.map((d) => d.info.nuser || 0));
  const maxAct = Math.max(15, ...list.map((d) => d.recentCount()));
  for (const d of list) {
    const pop = (d.info.nuser || 0) / maxUser;
    const act = d.recentCount() / maxAct;
    d.setProsperity(Math.min(1, 0.5 * Math.sqrt(pop) + 0.5 * act));
    d.updateSign();
  }
  renderRank(list);
}

// 走人行道：沿著街廓邊緣走到轉角，再沿馬路兩側的人行道走到目的街廓的轉角，最後沿邊走到目的地
const cellOf = (p) => ({ x: Math.round(p.x / CELL) * CELL, z: Math.round(p.z / CELL) * CELL });
function edgePoint(p) {
  const c = cellOf(p);
  const dx = p.x - c.x, dz = p.z - c.z;
  const vertical = Math.abs(Math.abs(dx) - EDGE) < Math.abs(Math.abs(dz) - EDGE);
  return { c, vertical };
}
function roadPath(from, to, lane = 0) {
  const A = edgePoint(from), B = edgePoint(to);
  const V = (x, z) => new THREE.Vector3(x, 0.8, z);
  const out = [];
  const sx = Math.sign(B.c.x - A.c.x) || Math.sign(to.x - from.x) || 1;
  const sz = Math.sign(B.c.z - A.c.z) || Math.sign(to.z - from.z) || 1;
  const cA = V(A.c.x + sx * EDGE + lane, A.c.z + sz * EDGE + lane);
  const cB = V(B.c.x - sx * EDGE + lane, B.c.z - sz * EDGE + lane);
  if (A.c.x === B.c.x && A.c.z === B.c.z) {
    // 同一個街廓：沿邊繞過去
    if (A.vertical === B.vertical && Math.abs((A.vertical ? from.x - to.x : from.z - to.z)) < 1) return [to.clone()];
    if (A.vertical !== B.vertical) return [A.vertical ? V(from.x, to.z) : V(to.x, from.z), to.clone()];
    const zc = A.c.z + EDGE * (Math.random() < 0.5 ? -1 : 1), xc = A.c.x + EDGE * (Math.random() < 0.5 ? -1 : 1);
    return A.vertical ? [V(from.x, zc), V(to.x, zc), to.clone()] : [V(xc, from.z), V(xc, to.z), to.clone()];
  }
  out.push(A.vertical ? V(from.x, cA.z) : V(cA.x, from.z), cA, V(cB.x, cA.z), cB, B.vertical ? V(to.x, cB.z) : V(cB.x, to.z), to.clone());
  return out;
}

// ---------- Q 版小人 ----------
const chibis = new Map(); // id -> Chibi
const pickables = [];
const crownGeo = new THREE.ConeGeometry(0.5, 0.6, 5);
const crownMat = new THREE.MeshStandardMaterial({ color: 0xffd34d, emissive: 0x996600, metalness: 0.6 });
const CHIBI_SCALE = 3.2;
const haloGeo = new THREE.RingGeometry(0.9, 1.25, 24).rotateX(-Math.PI / 2);

class Chibi {
  constructor(id, pos) {
    this.id = id;
    this.boards = new Map();
    this.log = [];
    this.lastActive = Date.now();
    const h = hash(id);
    const g = (this.group = new THREE.Group());
    // 依 ID 長出獨一無二的外型：髮型、膚色、衣服、帽子、口罩、眼鏡、背包、手上的珍奶/手機/雨傘…
    const av = (this.avatar = buildAvatar(h));
    const rig = (this.rig = new THREE.Group());
    rig.scale.setScalar(av.scale);
    const body = new THREE.Mesh(av.body, avatarMaterial);
    this.legs = [-1, 1].map((sx) => { const m = new THREE.Mesh(av.leg, avatarMaterial); m.position.set(sx * av.legX, av.hipY, 0); return m; });
    this.arms = [[av.armL, -1, av.poseL], [av.armR, 1, av.poseR]].map(([geo, sx, pose]) => {
      const m = new THREE.Mesh(geo, avatarMaterial);
      m.position.set(sx * av.shoulderX, av.shoulderY, 0);
      m.userData.pose = pose;
      return m;
    });
    for (const m of [body, ...this.legs, ...this.arms]) m.castShadow = true;
    body.userData.chibi = this;
    pickables.push(body);
    rig.add(body, ...this.legs, ...this.arms);
    g.add(rig);
    this.parts = [body];
    this.lane = ((h >> 3) % 7 - 3) * 0.35; // 每個人走的位置略有不同，不會排成一直線

    this.label = textSprite(id, { size: 24, bg: 'rgba(0,0,0,.45)', pad: 6, radius: 6 });
    screenSize(this.label, 0.022, CHIBI_SCALE);
    this.label.position.y = av.top * av.scale + 0.8;
    this.label.material.depthTest = false; // 被大樓擋住也看得到名字
    this.label.renderOrder = 10;
    g.add(this.label);
    // 腳下的彩色光圈：PTT 鄉民和一般路人一眼就分得出來
    this.halo = new THREE.Mesh(haloGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color().setHSL((h % 360) / 360, 0.9, 0.6), transparent: true, opacity: 0.85, depthWrite: false }));
    this.halo.position.y = 0.05;
    g.add(this.halo);

    g.scale.setScalar(CHIBI_SCALE);
    g.position.copy(pos);
    this.path = [];
    this.speed = 14;
    this.walkT = Math.random() * 10;
    this.idleUntil = 0;
    this.spawnY = 25; // 從天而降
    g.position.y = this.spawnY;
    scene.add(g);
  }

  goTo(target, pending) {
    this.path = roadPath(this.group.position.clone().setY(0.8), target, this.lane);
    const dist = this.path.reduce((s, p, k) => s + p.distanceTo(k ? this.path[k - 1] : this.group.position), 0);
    this.speed = Math.max(12, dist / 6); // 遠距離跑快一點，最多大約 6 秒到
    this.pending = pending;
  }

  say(ev) {
    if (this.bubble) { this.group.remove(this.bubble); disposeSprite(this.bubble); }
    const tag = ev.type === 'post' ? '發文' : ev.tag?.trim() || '→';
    const color = ev.type === 'post' ? '#79c0ff' : tag.startsWith('推') ? '#7ee787' : tag.startsWith('噓') ? '#ff7b72' : '#e3b341';
    let text = ev.text || '';
    if (text.length > 22) text = text.slice(0, 21) + '…';
    this.bubble = textSprite(`${tag} ${text}`, { size: 26, color, bg: 'rgba(255,255,255,.92)', pad: 10, radius: 14 });
    this.bubble.material.color.set(0xffffff);
    screenSize(this.bubble, 0.03, this.group.scale.x);
    this.bubble.position.y = this.avatar.top * this.avatar.scale + 2.1;
    this.bubble.material.depthTest = false;
    this.bubble.renderOrder = 11;
    this.bubble.userData.until = performance.now() + 5000;
    this.group.add(this.bubble);
  }

  setMe(on) {
    if (on && !this.crown) {
      this.crown = new THREE.Mesh(crownGeo, crownMat);
      this.crown.position.y = this.avatar.top * this.avatar.scale + 0.1;
      this.group.add(this.crown);
      this.label.position.y += 0.5;
      this.group.scale.setScalar(CHIBI_SCALE * 1.4);
    }
  }

  tick(dt, now) {
    const g = this.group;
    if (g.position.y > 0.8) g.position.y = Math.max(0.8, g.position.y - dt * 40);
    const walking = this.path.length > 0;
    if (walking) {
      const tgt = this.path[0];
      const d = tgt.clone().sub(g.position).setY(0);
      const step = this.speed * dt;
      if (d.length() <= step) {
        g.position.x = tgt.x; g.position.z = tgt.z;
        this.path.shift();
        if (!this.path.length && this.pending) { this.say(this.pending); this.pending = null; this.idleUntil = now + 2000 + Math.random() * 4000; }
      } else {
        d.normalize();
        g.position.addScaledVector(d, step);
        g.rotation.y = Math.atan2(d.x, d.z);
      }
      this.walkT += dt * 12;
    } else if (now > this.idleUntil && this.home) {
      // 閒晃：在目前的城區廣場裡走走
      this.path = [this.home.randomSpot()];
      this.speed = 4;
      this.idleUntil = now + 3000 + Math.random() * 8000;
    }
    const swing = walking ? Math.sin(this.walkT) * (this.speed > 8 ? 0.8 : 0.5) : 0;
    this.legs[0].rotation.x = swing;
    this.legs[1].rotation.x = -swing;
    this.arms.forEach((m, k) => {
      const pose = m.userData.pose;
      m.rotation.x = armRest[pose] + (pose === 'swing' ? (k ? swing : -swing) * 0.9 : swing * 0.1);
      m.rotation.z = (k ? 1 : -1) * 0.08;
    });
    this.rig.position.y = walking ? Math.abs(Math.sin(this.walkT)) * 0.12 : Math.sin(now / 600 + this.lane) * 0.02;
    if (this.bubble && now > this.bubble.userData.until) { this.group.remove(this.bubble); disposeSprite(this.bubble); this.bubble = null; }
  }

  dispose() {
    scene.remove(this.group);
    disposeSprite(this.label);
    if (this.bubble) disposeSprite(this.bubble);
    this.halo.material.dispose();
    for (const p of this.parts) pickables.splice(pickables.indexOf(p), 1);
    for (const k of ['body', 'leg', 'armL', 'armR']) this.avatar[k].dispose();
  }
}

// ---------- 事件處理 ----------
const queue = [];
const feed = [];
let totalEvents = 0;
const rateWindow = [];
let myId = null;
let follow = null;
let followSince = 0;

function handleEvent(ev) {
  const d = districts.get(ev.board);
  if (!d || !ev.user) return;
  totalEvents++;
  rateWindow.push(Date.now());
  d.hit();

  // 這則動態對應的文章（地塊）：發文就開一塊新地，推文就讓那棟樓多蓋幾層
  let post = d.findPost(ev);
  if (ev.type === 'post') post = post || d.addPost({ post: ev.post, title: ev.title || ev.text, author: ev.user, pushes: ev.pushes || 0 });
  else {
    post = post || d.addPost({ post: ev.post, title: ev.title || '(舊文章)', author: ev.author, pushes: Math.max(0, (ev.pushes || 1) - 1) });
    if (post) { d.pushPost(post, ev.pushes); post.pushers.unshift(ev); post.pushers.length = Math.min(post.pushers.length, 6); }
  }
  if (post && (!hotPost || post.recent.length > hotPost.recent.length || !hotPost.district.posts.has(hotPost.id))) hotPost = post;

  let c = chibis.get(ev.user);
  if (!c) {
    if (chibis.size >= MAX_CHIBI) {
      const oldest = [...chibis.values()].filter((x) => x.id !== myId).sort((a, b) => a.lastActive - b.lastActive)[0];
      if (oldest) { oldest.dispose(); chibis.delete(oldest.id); }
    }
    c = new Chibi(ev.user, d.randomSpot());
    chibis.set(ev.user, c);
    if (ev.user.toLowerCase() === myId?.toLowerCase()) { c.setMe(true); follow = c; toast(`找到你了！${ev.user} 出現在 ${ev.board}`); }
  }
  c.lastActive = Date.now();
  c.boards.set(ev.board, (c.boards.get(ev.board) || 0) + 1);
  c.log.unshift(ev);
  c.log.length = Math.min(c.log.length, 8);
  c.home = d;
  c.goTo(post ? d.lotFront(post) : d.randomSpot(), ev);
  pushFeed(ev);
}

// 開站時已經存在的文章：不派小人，直接在幾十秒內陸續開工，看得到整座城市蓋起來
function seedPosts(list) {
  const n = list.length;
  list.forEach((p, k) => {
    const d = districts.get(p.board);
    if (!d || d.findPost(p)) return;
    d.addPost(p, { seed: true, delay: (k / Math.max(1, n)) * 22000 + Math.random() * 2000 });
  });
}

function pushFeed(ev) {
  feed.unshift(ev);
  const li = document.createElement('li');
  const tag = ev.type === 'post' ? '發文' : (ev.tag || '→').trim();
  li.innerHTML = `<span class="b">${esc(ev.board)}</span> <span class="u">${esc(ev.user)}</span> <span class="${tagClass(ev)}">${esc(tag)}</span> ${esc(ev.text || '')}`;
  li.onclick = () => followUser(ev.user);
  const list = $('feedList');
  list.prepend(li);
  while (list.children.length > 40) list.lastChild.remove();
}

$('rankList').addEventListener('click', (e) => {
  const li = e.target.closest('li');
  if (li && districts.has(li.dataset.b)) flyTo(districts.get(li.dataset.b).center, 140);
});
// 熱門工地：最近一分鐘推文最多的文章，點了就飛過去看它長高
function renderWorks() {
  const cut = performance.now() - 60000;
  const all = [];
  for (const d of districts.values()) for (const p of d.posts.values()) {
    while (p.recent.length && p.recent[0] < cut) p.recent.shift();
    if (p.recent.length >= 2) all.push(p);
  }
  all.sort((a, b) => b.recent.length - a.recent.length);
  works = all.slice(0, 5);
  $('worksList').innerHTML = works.map((p, k) => {
    const pct = Math.min(100, (p.built / Math.max(1, p.target)) * 100);
    const state = p.built < p.target ? `施工中 ${Math.floor(p.built)}/${p.target} 樓` : `${TIERS[tierOf(p.target)].name} ${p.target} 樓`;
    return `<li data-k="${k}"><span class="b">${esc(p.board)}</span> ${esc(p.title.length > 16 ? p.title.slice(0, 15) + '…' : p.title)}
      <span class="meta">推 ${p.pushes} · ${state}</span><div class="bar" style="width:${pct}%"></div></li>`;
  }).join('') || '<li class="hint">等待推文湧入…</li>';
}
let works = [];
// 側欄分頁：熱門工地／繁華榜／即時動態，可收合（手機預設收合）
const side = $('side');
if (innerWidth < 760) side.classList.add('collapsed');
side.querySelectorAll('[data-tab]').forEach((b) => b.onclick = () => {
  side.querySelectorAll('[data-tab]').forEach((x) => x.classList.toggle('on', x === b));
  for (const id of ['works', 'rank', 'feed']) $(id).classList.toggle('hidden', id !== b.dataset.tab);
  side.classList.remove('collapsed');
});
$('sideToggle').onclick = () => side.classList.toggle('collapsed');
$('worksList').addEventListener('click', (e) => {
  const li = e.target.closest('li[data-k]');
  const p = li && works[+li.dataset.k];
  if (!p) return;
  flyTo(new THREE.Vector3(p.lot.x, p.built * FLOOR * 0.4, p.lot.z), 90 + p.target * 4);
  showPostCard(p);
});
function renderRank(list) {
  if ($('rank').matches(':hover')) return; // 滑鼠在榜單上時先不重排，才點得到
  const sorted = [...list].sort((a, b) => b.prosperity - a.prosperity);
  $('rankList').innerHTML = sorted.map((d) =>
    `<li data-b="${esc(d.name)}"><span class="name">${esc(d.name)}</span><span class="meta">${d.recentCount()} 則/5分</span><div class="bar" style="width:${Math.max(4, d.prosperity * 100)}%"></div></li>`).join('');
}

// ---------- 鏡頭 ----------
let fly = null;
function flyTo(target, dist = 120) {
  follow = null;
  const dir = camera.position.clone().sub(controls.target).normalize();
  fly = { target: target.clone(), cam: target.clone().addScaledVector(dir, dist), t: 0 };
}
function followUser(id) {
  const c = [...chibis.values()].find((x) => x.id.toLowerCase() === id.toLowerCase());
  if (!c) return toast(`城裡還沒看到 ${id}，等他發文或推文就會出現`);
  follow = c;
  fly = null;
  showCard(c);
}

function showCard(c) {
  const boards = [...c.boards].sort((a, b) => b[1] - a[1]).map(([b, n]) => `${esc(b)}(${n})`).join('、');
  $('card').innerHTML = `<button class="close" id="cardClose">✕</button><div class="id">${esc(c.id)}${c.id === myId ? ' 👑' : ''}</div>
    <div class="hint">出沒城區：${boards}</div>
    <ul>${c.log.map((e) => `<li><span class="b">${esc(e.board)}</span> <span class="${tagClass(e)}">${e.type === 'post' ? '發文' : esc((e.tag || '').trim())}</span> ${esc(e.text || '')}</li>`).join('')}</ul>`;
  $('card').classList.remove('hidden');
  $('cardClose').onclick = () => { $('card').classList.add('hidden'); follow = null; };
}

let toastTimer;
function toast(msg, onClick = null) {
  $('toast').textContent = msg;
  $('toast').classList.remove('hidden');
  $('toast').classList.toggle('click', !!onClick);
  $('toast').onclick = onClick ? () => { onClick(); $('toast').classList.add('hidden'); } : null;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.add('hidden'), onClick ? 6000 : 3500);
}

// 點大樓：看這篇文章的標題、推文數、樓層、最近推文的人
function showPostCard(p) {
  const tier = TIERS[tierOf(p.target)].name;
  const state = p.built < p.target ? `🏗️ 施工中 ${Math.floor(p.built)} / ${p.target} 樓` : `🏢 ${tier} · ${p.target} 樓`;
  $('card').innerHTML = `<button class="close" id="cardClose">✕</button><div class="id">${esc(p.title)}</div>
    <div class="hint"><span class="b">${esc(p.board)}</span> · 作者 ${esc(p.author)} · 推文 ${p.pushes} · ${state}</div>
    <ul>${p.pushers.map((e) => `<li><span class="u">${esc(e.user)}</span> <span class="${tagClass(e)}">${esc((e.tag || '').trim())}</span> ${esc(e.text || '')}</li>`).join('') || '<li class="hint">還沒有人推文，推文越多這棟樓會蓋越高</li>'}</ul>`;
  $('card').classList.remove('hidden');
  $('cardClose').onclick = () => $('card').classList.add('hidden');
}

// 點擊小人
const ray = new THREE.Raycaster();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => (downAt = [e.clientX, e.clientY]));
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  const hit = ray.intersectObjects(pickables, false)[0];
  if (!hit) return;
  if (hit.object.userData.chibi) { follow = hit.object.userData.chibi; showCard(follow); return; }
  const d = hit.object.userData.district;
  const p = d?.postAtVertex(hit.object.userData.kind, hit.face.a);
  if (p) { follow = null; showPostCard(p); }
});
controls.addEventListener('start', () => { fly = null; });

$('search').addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.value.trim()) followUser(e.target.value.trim()); });

// ---------- 登入 ----------
let backend = false;
$('loginBtn').onclick = () => {
  if (!backend) return toast('登入需要在自己電腦上執行 node server/index.js（示範頁面無法登入）');
  $('loginModal').classList.remove('hidden');
  $('loginId').focus();
};
$('loginCancel').onclick = () => $('loginModal').classList.add('hidden');
$('loginForm').onsubmit = async (e) => {
  e.preventDefault();
  $('loginMsg').textContent = '連線 PTT 驗證中…';
  $('loginSubmit').disabled = true;
  try {
    const r = await fetch('api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: $('loginId').value.trim(), password: $('loginPw').value }) }).then((x) => x.json());
    $('loginPw').value = '';
    if (!r.ok) { $('loginMsg').textContent = '登入失敗：' + r.error; return; }
    myId = r.id;
    $('loginBtn').textContent = `👑 ${myId}`;
    $('loginBtn').classList.add('me');
    $('loginModal').classList.add('hidden');
    const c = chibis.get(myId);
    if (c) { c.setMe(true); follow = c; }
    toast(c ? `歡迎回來，${myId}！` : `登入成功！你一發文或推文，就會從天而降`);
  } catch (err) {
    $('loginMsg').textContent = '登入失敗：' + err.message;
  } finally {
    $('loginSubmit').disabled = false;
  }
};

// ---------- 資料來源 ----------
function setMode(mode) {
  $('mode').textContent = mode === 'live' ? '即時 · PTT' : '示範資料';
  $('mode').className = 'badge ' + mode;
}

async function connect() {
  try {
    const st = await fetch('api/state', { signal: AbortSignal.timeout(8000) }).then((r) => { if (!r.ok) throw 0; return r.json(); });
    backend = true;
    setMode(st.mode);
    if (st.boards.length) layoutDistricts(st.boards);
    seedPosts(st.posts || []);
    for (const ev of st.recent.slice(-80)) queue.push(ev);
    const es = new EventSource('api/events');
    es.addEventListener('ptt', (m) => { const ev = JSON.parse(m.data); if (ev.seed) seedPosts([ev]); else queue.push(ev); });
    es.addEventListener('boards', (m) => layoutDistricts(JSON.parse(m.data)));
    es.addEventListener('mode', (m) => setMode(JSON.parse(m.data)));
  } catch {
    // 沒有後端（例如直接打開 html 或線上預覽）：在瀏覽器裡跑示範資料
    setMode('demo');
    layoutDistricts(DEMO_BOARDS);
    const next = createDemo();
    seedPosts(next.seeds);
    // 依經過時間補發事件（平均每秒約 2.7 則），分頁卡頓時也不會變慢
    let due = performance.now();
    const tick = () => {
      const now = performance.now();
      while (due <= now) { queue.push(next()); due += 150 + Math.random() * 450; }
      if (due < now - 3000) due = now;
      setTimeout(tick, Math.max(16, due - now));
    };
    for (let k = 0; k < 20; k++) queue.push(next());
    tick();
  }
}
connect();

// ---------- 遊戲介面：雷達、區名、星星、視角、圖層 ----------
const radar = createRadar($('radar'), MAP, { CELL, DISTRICT });
let chase = false; // 街頭視角（GTA 式追蹤鏡頭）
let heat = false;
let lastArea = null, areaTimer;
let rotRemain = 0;
const keys = new Set();
const setOn = (id, on) => $(id).classList.toggle('on', on);

function enterStreet() {
  if (!follow || chibis.get(follow.id) !== follow) {
    follow = [...chibis.values()].sort((a, b) => b.lastActive - a.lastActive)[0];
    if (!follow) return toast('城裡還沒有人，等一下就有鄉民出現');
    showCard(follow);
  }
  chase = true;
  fly = null;
  controls.enabled = false;
  setOn('btnStreet', true); setOn('btnCity', false);
  toast(`街頭視角：跟著 ${follow.id} 走（按 Esc 或「城市視角」回到空中）`);
}
function enterCity() {
  if (chase) {
    const t = controls.target.clone();
    const dir = camera.position.clone().sub(t).setY(0).normalize();
    fly = { target: t, cam: t.clone().addScaledVector(dir, 220).setY(260), t: 0 };
  }
  chase = false;
  controls.enabled = true;
  setOn('btnStreet', false); setOn('btnCity', true);
}
$('btnStreet').onclick = enterStreet;
$('btnCity').onclick = enterCity;
$('btnHeat').onclick = () => {
  heat = !heat;
  setOn('btnHeat', heat);
  for (const d of districts.values()) d.heat.visible = heat;
  toast(heat ? '熱度圖：柱子越高、越紅，代表 5 分鐘內留言越多' : '熱度圖已關閉');
};
$('btnNight').onclick = () => {
  sky.set(!sky.night);
  $('btnNight').textContent = sky.night ? '白天' : '夜景';
};
$('rotL').onclick = () => (rotRemain += Math.PI / 2);
$('rotR').onclick = () => (rotRemain -= Math.PI / 2);
addEventListener('keydown', (e) => {
  if (e.target.closest('input, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === 'escape') enterCity();
  else if (k === 'q') rotRemain += Math.PI / 2;
  else if (k === 'e') rotRemain -= Math.PI / 2;
  else if (k === 'v') (chase ? enterCity : enterStreet)();
  else keys.add(k);
});
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

function showArea(name) {
  const boards = [...districts.values()].filter((d) => d.area === name).map((d) => d.name);
  $('area').querySelector('.area-name').textContent = name + '區';
  $('area').querySelector('.area-sub').textContent = boards.length ? boards.slice(0, 4).join(' · ') : 'TAIPEI CITY';
  $('area').classList.remove('hidden');
  clearTimeout(areaTimer);
  areaTimer = setTimeout(() => $('area').classList.add('hidden'), 3500);
}

function updateHud() {
  const t = controls.target;
  const az = Math.atan2(camera.position.x - t.x, camera.position.z - t.z);
  const blips = [];
  for (const d of districts.values()) blips.push({ x: d.center.x, z: d.center.z, color: `hsl(${d.hue * 360},85%,60%)`, size: 4 + d.prosperity * 4, square: true, edge: true });
  for (const c of chibis.values()) if (c !== follow) blips.push({ x: c.group.position.x, z: c.group.position.z, color: '#ffffff', size: 2 });
  if (follow && chibis.get(follow.id) === follow) blips.push({ x: follow.group.position.x, z: follow.group.position.z, color: '#ffd23f', size: 5, edge: true });
  radar.draw(t, az, blips);

  const area = nearestArea(t);
  if (area && area !== lastArea) { if (lastArea !== null) showArea(area); lastArea = area; }

  let best = null, bd = 420;
  for (const d of districts.values()) { const dd = Math.hypot(d.center.x - t.x, d.center.z - t.z); if (dd < bd) { bd = dd; best = d; } }
  const n = best ? Math.max(1, Math.round(best.prosperity * 5)) : 0;
  const html = `<span class="lbl">${best ? esc(best.name) : ''}</span>` + [0, 1, 2, 3, 4].map((k) => `<span class="${k < n ? 'on' : ''}">★</span>`).join('');
  if ($('stars').innerHTML !== html) $('stars').innerHTML = html;
}

// ---------- 主迴圈 ----------
const clock = new THREE.Clock();
window.__city = { camera, controls, renderer, chibis, districts, flyTo, get hotPost() { return hotPost; } }; // 方便除錯
let nextDrain = 0;
let lastStats = 0;
let lastFollow = null;
let lastHud = 0;
function loop() {
  const rawDt = Math.min(clock.getDelta(), 1); // 工地進度用真實時間（分頁切走再回來也會蓋好）
  const dt = Math.min(rawDt, 0.1);
  const now = performance.now();

  // 事件依佇列長度平均播放，避免一次湧入
  if (nextDrain < now - 1500) nextDrain = now - 1500; // 掉幀時也照時間播放，但不要一次補太多
  let budget = 30;
  while (queue.length && now >= nextDrain && budget--) {
    handleEvent(queue.shift());
    nextDrain += Math.max(30, Math.min(500, 900 / (queue.length + 1)));
  }

  setNight(sky.night ? 1 : 0);
  for (const d of districts.values()) d.tick(rawDt, now);
  streets.update(dt, clock.elapsedTime, controls.target);
  landmarks.update(dt);
  mrt.update(dt);
  airport.update(dt);
  // 陰影只算鏡頭附近
  sun.target.position.copy(controls.target);
  sun.position.copy(controls.target).add(SUN_OFFSET);
  for (const c of chibis.values()) c.tick(dt, now);

  const followAlive = follow && chibis.get(follow.id) === follow;
  if (chase && !followAlive) enterCity();
  if (chase) {
    // GTA 式追蹤鏡頭：在小人背後、略高的位置
    const p = follow.group.position;
    const h = follow.group.rotation.y;
    const fwd = new THREE.Vector3(Math.sin(h), 0, Math.cos(h));
    const want = p.clone().addScaledVector(fwd, -24).setY(p.y + 12);
    camera.position.lerp(want, Math.min(1, dt * 2.5));
    controls.target.lerp(p.clone().addScaledVector(fwd, 6).setY(4), Math.min(1, dt * 4));
    camera.lookAt(controls.target);
  } else if (fly) {
    fly.t = Math.min(1, fly.t + dt * 1.2);
    controls.target.lerp(fly.target, fly.t);
    camera.position.lerp(fly.cam, fly.t);
    if (fly.t >= 1) fly = null;
  } else if (followAlive) {
    const p = follow.group.position;
    if (follow !== lastFollow) { lastFollow = follow; followSince = now; }
    if (now - followSince < 1500) {
      // 剛開始跟隨時把鏡頭拉近、拉高，避免被大樓擋住
      const off = camera.position.clone().sub(controls.target).setY(0).normalize().multiplyScalar(45).setY(55);
      camera.position.lerp(controls.target.clone().add(off), dt * 3);
    }
    const delta = p.clone().setY(0).sub(controls.target);
    controls.target.add(delta.multiplyScalar(Math.min(1, dt * 3)));
    camera.position.add(delta);
  }

  if (now - lastStats > 2000) {
    lastStats = now;
    recomputeProsperity();
    renderWorks();
    const cut = Date.now() - 60000;
    while (rateWindow.length && rateWindow[0] < cut) rateWindow.shift();
    $('statUsers').textContent = chibis.size;
    $('statEvents').textContent = totalEvents;
    $('statRate').textContent = rateWindow.length;
  }

  if (!chase) {
    // WASD／方向鍵平移，Q/E 每次轉 90 度
    if (keys.size) {
      const fwd = controls.target.clone().sub(camera.position).setY(0).normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const v = new THREE.Vector3();
      if (keys.has('w') || keys.has('arrowup')) v.add(fwd);
      if (keys.has('s') || keys.has('arrowdown')) v.sub(fwd);
      if (keys.has('d') || keys.has('arrowright')) v.add(right);
      if (keys.has('a') || keys.has('arrowleft')) v.sub(right);
      if (v.lengthSq()) {
        v.normalize().multiplyScalar(camera.position.distanceTo(controls.target) * 0.9 * dt);
        camera.position.add(v); controls.target.add(v);
        follow = null; fly = null;
      }
    }
    if (Math.abs(rotRemain) > 1e-4) {
      const step = Math.sign(rotRemain) * Math.min(Math.abs(rotRemain), dt * Math.PI * 1.6);
      rotRemain -= step;
      camera.position.sub(controls.target).applyAxisAngle(new THREE.Vector3(0, 1, 0), step).add(controls.target);
    }
    controls.update();
  }
  cutaway.update(camera, controls.target, chase || followAlive); // 只有跟著小人時才把擋路的大樓變透明
  const camDist = camera.position.distanceTo(controls.target);
  for (const l of scenery.areaLabels) l.visible = camDist > 650;
  // 標籤依距離與重要度顯示：拉遠只看到最熱鬧的幾區，拉近才看到附近細節，避免整片漂浮標籤
  const tx = controls.target.x, tz = controls.target.z;
  const near = (o, r) => Math.hypot(o.x - tx, o.z - tz) < r;
  const signTop = camDist > 600 ? 6 : camDist > 250 ? 10 : 0;
  const ranked = [...districts.values()].sort((a, b) => b.prosperity - a.prosperity);
  const hotSet = new Set(works.slice(0, 3));
  ranked.forEach((d, k) => {
    if (!d.sign) return;
    d.signShow = k < signTop || (camDist <= 250 && near(d.center, Math.max(160, camDist * 0.7)));
  });
  for (const l of streets.roadLabels) l.visible = !chase && camDist > 180 && camDist < 450;
  let bubbles = 0;
  for (const c of chibis.values()) {
    const p = c.group.position;
    const close = !chase ? camDist < 160 && near(p, camDist * 0.5) : p.distanceTo(camera.position) < 60;
    c.label.visible = c === follow || !!c.crown || close;
    if (c.bubble) c.bubble.visible = (c === follow || (close && bubbles < 5)) && ++bubbles > 0;
  }
  for (const d of districts.values()) {
    if (d.sign) {
      d.sign.visible = !chase && camDist > 90 && d.signShow; // 街頭視角時看板會擋住整個畫面
      const k = Math.min(2.6, Math.max(0.45, camDist / 500)), s = (9 + Math.sqrt(d.cells.length) * 2) * k;
      d.sign.scale.set(s * d.sign.userData.aspect, s, 1);
    }
    if (d.topSign) d.topSign.visible = !chase && (hotSet.has(d.topSign.userData.post) ? camDist < 700 : camDist < 260 && near(d.center, 220));
  }
  if (now - lastHud > 66) { lastHud = now; updateHud(); }
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});
