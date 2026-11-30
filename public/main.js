// PTT 板戰攻城 — 瀏覽器端主程式：資料來源、戰爭引擎、沙盤畫面、導播鏡頭、介面。

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { DEMO_BOARDS, createDemo } from './demo.js';
import { buildHexMap, assignBoards } from './hexmap.js';
import { createWar } from './war.js';
import { PALETTE, buildTable, buildHexes, buildBorders, buildCastle, makeLabel, buildTowers, cellTop } from './scene.js';
import { buildSoldiers, buildHeroes, buildEffects } from './units.js';

const $ = (id) => document.getElementById(id);
const now = () => Date.now();

// ---------- 場景 ----------
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
$('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color('#2a221c');
scene.fog = new THREE.Fog('#2a221c', 700, 1500);
const camera = new THREE.PerspectiveCamera(34, innerWidth / innerHeight, 1, 3000);

const map = buildHexMap();
const bounds = map.cells.reduce((b, c) => ({ minX: Math.min(b.minX, c.x), maxX: Math.max(b.maxX, c.x), minZ: Math.min(b.minZ, c.z), maxZ: Math.max(b.maxZ, c.z) }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
const table = buildTable(scene, bounds);
const CENTER = table.center;

// 桌燈：暖色主光 + 柔和環境光
scene.add(new THREE.HemisphereLight('#fff4e2', '#5a4634', 1.1));
const lamp = new THREE.DirectionalLight('#ffe7c4', 2.3);
lamp.position.set(CENTER.x - 160, 320, CENTER.z + 120);
lamp.target.position.copy(CENTER);
lamp.castShadow = true;
lamp.shadow.mapSize.set(2048, 2048);
const sc = lamp.shadow.camera;
sc.left = -260; sc.right = 260; sc.top = 260; sc.bottom = -260; sc.near = 50; sc.far = 800;
lamp.shadow.bias = -0.0005;
lamp.shadow.normalBias = 0.6;
scene.add(lamp, lamp.target);

const hexes = buildHexes(scene, map);
const borders = buildBorders(scene, map);
const towerView = buildTowers(scene);
const soldierView = buildSoldiers(scene);
const heroView = buildHeroes(scene);
const fx = buildEffects(scene);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.25;
controls.minDistance = 25;
controls.maxDistance = 900;
controls.target.copy(CENTER);
camera.position.set(CENTER.x, 600, CENTER.z + 420);

// ---------- 看板與戰爭 ----------
let world = null;
const cellPos = (id, lift = 0) => { const c = map.cells[id]; return new THREE.Vector3(c.x, cellTop(c) + lift, c.z); };
const shortName = (b) => (b.title?.match(/\[(.+?)\]/) || [])[1]?.trim() || b.name;

function colorBoards(boards, owner) {
  const adj = boards.map(() => new Set());
  for (const c of map.cells) for (const n of c.nb) if (owner[n] !== owner[c.id]) { adj[owner[c.id]].add(owner[n]); adj[owner[n]].add(owner[c.id]); }
  const order = boards.map((_, i) => i).sort((a, b) => adj[b].size - adj[a].size);
  const color = new Array(boards.length), used = new Array(PALETTE.length).fill(0);
  for (const i of order) {
    const bad = new Set([...adj[i]].map((j) => color[j]).filter((x) => x !== undefined));
    let best = -1;
    for (let k = 0; k < PALETTE.length; k++) if (!bad.has(k) && (best < 0 || used[k] < used[best])) best = k;
    if (best < 0) best = used.indexOf(Math.min(...used));
    color[i] = best; used[best]++;
  }
  return color.map((k) => PALETTE[k]);
}

function setupBoards(list) {
  const boards = list.map((b) => ({ ...b, short: shortName(b) }));
  if (world) {
    for (const c of world.castles) c.removeFromParent();
    for (const l of world.labels) l.removeFromParent();
    for (const h of heroView.list) h.dying = h.dying || 0.01;
  }
  const start = assignBoards(map, boards);
  const war = createWar({ map, boards, ...start });
  const colors = colorBoards(boards, start.owner);
  const castles = [], labels = [];
  boards.forEach((b, i) => {
    const c = map.cells[start.capitals[i]];
    const castle = buildCastle(colors[i]);
    castle.position.set(c.x, cellTop(c), c.z);
    castle.rotation.y = Math.random() * 0.6 - 0.3;
    castle.scale.setScalar(1.25);
    scene.add(castle);
    castles.push(castle);
    const label = makeLabel(b.short, b.short !== b.name ? b.name : '', colors[i]);
    label.position.set(c.x, cellTop(c) + 13, c.z);
    label.material.sizeAttenuation = false;
    scene.add(label);
    labels.push(label);
  });
  world = { boards, war, colors, castles, labels, towers: new Map(), seenHeroes: new Map(), soldierSlots: new Map() };
  repaint();
}

function repaint() {
  const { war, colors } = world;
  map.cells.forEach((c, i) => hexes.setColor(i, colors[war.owner[i]], 0.18, c));
  bordersDirty = true;
}

let bordersDirty = true;
function rebuildBorders() {
  const hot = new Set([...world.war.fronts.keys()]);
  borders.rebuild(world.war.owner, hot);
  bordersDirty = false;
}

// ---------- 把戰爭動作演出來 ----------
function handle(actions) {
  const shellTo = new Map();
  for (const a of actions) {
    switch (a.type) {
      case 'shell': {
        const rec = { flips: [] };
        shellTo.set(a.to, rec);
        fx.throw({ from: cellPos(a.from, 2.5), to: cellPos(a.to, 0.6), big: a.big, onHit: () => {
          const p = cellPos(a.to);
          fx.explode(p.x, p.y, p.z, a.big);
          hexes.hurt(a.to);
          for (const f of rec.flips) showFlip(f);
        } });
        break;
      }
      case 'flip': {
        const rec = shellTo.get(a.cell);
        if (rec) rec.flips.push(a); else showFlip(a);
        break;
      }
      case 'supply':
        if (Math.random() < 0.35) fx.throw({ kind: 'supply', from: cellPos(a.from, 6), to: cellPos(a.to, 0.5), onHit: () => { const p = cellPos(a.to); fx.sparkle(p.x, p.y, p.z); } });
        break;
      case 'clash': {
        const p = cellPos(a.from).lerp(cellPos(a.to), 0.5);
        fx.dust(p.x, p.y, p.z);
        break;
      }
      case 'war':
        bordersDirty = true;
        director.alert({ kind: 'war', a: a.a, b: a.b });
        break;
      case 'peace':
        bordersDirty = true;
        break;
      case 'hero':
        director.alert({ kind: 'hero', cell: a.cell, board: a.board });
        break;
      case 'reset':
        repaint();
        break;
      case 'news':
        ticker.push(a);
        break;
    }
  }
}

function showFlip(a) {
  hexes.setColor(a.cell, world.colors[a.to], 0.18, map.cells[a.cell]);
  hexes.pop(a.cell);
  const p = cellPos(a.cell, 1);
  fx.burst(p.x, p.y, p.z, world.colors[a.to], 16, 10);
  bordersDirty = true;
}

// ---------- 每秒更新：小兵站位、英雄、塔樓 ----------
function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
const SLOT = [[0, 0], [2.4, 1.2], [-2.4, 1.2], [0, -2.6], [2.3, -1.3], [-2.3, -1.3]];
const MAX_PER_BOARD = 16;

function placeSoldiers() {
  const { war, boards, colors } = world;
  const want = new Map();
  const own = war.owner;
  boards.forEach((b, i) => {
    const ids = war.soldiers(i).slice(-MAX_PER_BOARD);
    if (!ids.length) return;
    const fronts = war.frontsOf(i);
    let spots = [];
    if (fronts.length) {
      for (const f of fronts) for (const [mine, theirs] of war.borderPairs(i, f.a === i ? f.b : f.a)) spots.push([mine, theirs]);
    }
    if (!spots.length) {
      const cap = war.capitals[i];
      spots = [cap, ...map.cells[cap].nb.filter((n) => own[n] === i)].map((c) => [c, -1]);
    }
    for (const id of ids) {
      const h = hashStr(id);
      const [cell, enemy] = spots[h % spots.length];
      const c = map.cells[cell];
      const [ox, oz] = SLOT[(h >>> 4) % SLOT.length];
      const face = enemy >= 0 ? Math.atan2(map.cells[enemy].x - c.x, map.cells[enemy].z - c.z) : ((h >>> 9) % 628) / 100;
      // 前線的人站在靠敵人那一側
      const lean = enemy >= 0 ? 0.35 : 0;
      const ex = enemy >= 0 ? (map.cells[enemy].x - c.x) * lean : 0, ez = enemy >= 0 ? (map.cells[enemy].z - c.z) * lean : 0;
      const isCap = war.isCapital(cell) && enemy < 0;
      want.set(id, { board: i, color: colors[i], x: c.x + ox * (isCap ? 1.9 : 1) + ex, y: cellTop(c), z: c.z + oz * (isCap ? 1.9 : 1) + ez, fight: enemy >= 0, face });
    }
  });
  soldierView.sync(want);
}

function syncHeroes() {
  const { war, colors, seenHeroes } = world;
  const alive = new Set();
  for (const h of war.heroes) {
    const key = `${h.board}:${h.title}`;
    alive.add(key);
    const p = cellPos(h.cell);
    let v = seenHeroes.get(key);
    if (!v) { v = heroView.spawn({ key, x: p.x, y: p.y, z: p.z, color: colors[h.board], title: h.title }); seenHeroes.set(key, v); }
    v.tx = p.x; v.ty = p.y; v.tz = p.z;
  }
  for (const [key, v] of seenHeroes) if (!alive.has(key)) { v.dying = v.dying || 0.01; seenHeroes.delete(key); }
}

function syncTowers() {
  const { war, colors, towers } = world;
  const list = [];
  for (const [cell, t] of war.towers) {
    if (!towers.has(cell + t.title)) towers.set(cell + t.title, performance.now());
    const p = cellPos(cell);
    list.push({ x: p.x, y: p.y, z: p.z, color: colors[t.board], born: towers.get(cell + t.title) });
  }
  if (towers.size > 400) towers.clear();
  towerView.sync(list, performance.now());
}

// ---------- 導播鏡頭 ----------
const director = (() => {
  let on = true, manualUntil = 0, until = 0, shot = null, alertQ = [], tourAz = 0, frontTurn = 0;
  const desired = { target: CENTER.clone(), dist: 700, polar: 0.6, az: 0 };
  controls.addEventListener('start', () => { manualUntil = performance.now() + 15000; setDirUi(); });

  function frontCenter(f) {
    const pairs = world.war.borderPairs(f.a, f.b);
    if (!pairs.length) return null;
    const v = new THREE.Vector3();
    for (const [x, y] of pairs) { v.add(cellPos(x)); v.add(cellPos(y)); }
    return v.divideScalar(pairs.length * 2);
  }
  function choose(t) {
    const fronts = [...world.war.fronts.values()].sort((a, b) => b.heat - a.heat);
    const al = alertQ.shift();
    if (al) {
      if (al.kind === 'hero') { shot = { kind: 'hero', target: cellPos(al.cell), dist: 115, polar: 0.9, label: `💥 ${world.boards[al.board].short} 英雄登場` }; until = t + 9000; return; }
      const f = world.war.fronts.get(`${al.a}|${al.b}`);
      const c = f && frontCenter(f);
      if (c) { shot = { kind: 'war', target: c, dist: 130, polar: 0.9, label: `⚔ ${world.boards[f.a].short} 對 ${world.boards[f.b].short}` }; until = t + 9000; return; }
    }
    if (fronts.length && frontTurn % 4 !== 3) {
      const f = fronts[frontTurn % Math.min(3, fronts.length)];
      frontTurn++;
      const c = frontCenter(f);
      if (c) { shot = { kind: 'front', target: c, dist: 85 + Math.random() * 35, polar: 0.88 + Math.random() * 0.14, label: `前線：${world.boards[f.a].short} ⚔ ${world.boards[f.b].short}` }; until = t + 13000; return; }
    }
    frontTurn++;
    shot = { kind: 'tour', target: CENTER.clone().add(new THREE.Vector3(10, 0, 18)), dist: 700, polar: 0.6, label: '全島巡視' };
    until = t + 11000;
  }
  const sph = new THREE.Spherical();
  return {
    alert(a) { if (alertQ.length < 3) alertQ.push(a); if (shot && shot.kind !== 'hero') until = Math.min(until, performance.now() + 1500); },
    toggle() { on = !on; manualUntil = 0; setDirUi(); },
    get on() { return on; },
    get manual() { return performance.now() < manualUntil; },
    get label() { return shot?.label || ''; },
    update(dt, t) {
      if (!on || t < manualUntil || !world) return;
      if (!shot || t > until) choose(t);
      tourAz += dt * 0.05;
      desired.target.copy(shot.target);
      desired.dist = shot.dist * Math.max(1, 0.9 / camera.aspect); // 直式手機畫面窄，拉遠一點
      desired.polar = shot.polar;
      desired.az = shot.kind === 'tour' ? Math.sin(tourAz) * 0.5 : Math.sin(tourAz * 1.7) * 0.6 + 0.15;
      const k = 1 - Math.exp(-dt * 1.1);
      controls.target.lerp(desired.target, k);
      sph.set(desired.dist, desired.polar, desired.az);
      const want = new THREE.Vector3().setFromSpherical(sph).add(controls.target);
      camera.position.lerp(want, k);
    },
  };
})();

function setDirUi() {
  const b = $('dirBtn');
  b.classList.toggle('on', director.on && !director.manual);
  b.textContent = !director.on ? '🎥 導播：關' : director.manual ? '🎥 導播：等你放手' : '🎥 導播：開';
}
$('dirBtn').onclick = () => director.toggle();

// ---------- 介面：戰役卡、戰報、排行、資訊卡 ----------
const ticker = (() => {
  const q = [], shown = [];
  let next = 0;
  return {
    push(a) { q.push(a); if (q.length > 12) q.splice(0, q.length - 12); },
    update(t) {
      if (t < next || !q.length) return;
      // 開戰、爆文優先
      const i = q.findIndex((x) => /⚔|💥|🌅/.test(x.text));
      const a = q.splice(i >= 0 ? i : 0, 1)[0];
      shown.unshift(a);
      if (shown.length > 3) shown.pop();
      const color = a.board !== undefined ? world.colors[a.board] : '#c9b28a';
      $('tickerNow').innerHTML = `<span class="dot" style="background:${color}"></span>${esc(a.text)}`;
      $('tickerNow').classList.remove('in'); void $('tickerNow').offsetWidth; $('tickerNow').classList.add('in');
      $('tickerNow').onclick = a.url ? () => open(a.url, '_blank', 'noopener') : null;
      $('tickerNow').classList.toggle('link', !!a.url);
      $('tickerPrev').innerHTML = shown.slice(1).reverse().map((s) => `<li>${esc(s.text)}</li>`).join('');
      next = t + (q.length > 6 ? 1600 : 2800);
    },
  };
})();
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function renderBattles() {
  const { war, boards, colors } = world;
  const fronts = [...war.fronts.values()].sort((a, b) => b.heat - a.heat).slice(0, 3);
  $('battles').innerHTML = fronts.map((f) => {
    const [ta, tb] = f.taken;
    const tot = Math.max(1, ta + tb);
    const mins = Math.floor((now() - f.start) / 60000);
    return `<div class="battle" data-a="${f.a}" data-b="${f.b}">
      <div class="vs"><span class="side"><i style="background:${colors[f.a]}"></i>${esc(boards[f.a].short)}</span><b>${ta}</b><span class="x">⚔</span><b>${tb}</b><span class="side r">${esc(boards[f.b].short)}<i style="background:${colors[f.b]}"></i></span></div>
      <div class="title">「${esc(f.title)}」</div>
      <div class="bar"><span style="width:${(ta / tot) * 100}%;background:${colors[f.a]}"></span><span style="width:${(tb / tot) * 100}%;background:${colors[f.b]}"></span></div>
      <div class="meta">${mins ? `開打 ${mins} 分鐘` : '剛開打'} · 攻下格數</div></div>`;
  }).join('');
}
$('battles').onclick = (e) => {
  const el = e.target.closest('.battle');
  if (!el) return;
  director.alert({ kind: 'war', a: +el.dataset.a, b: +el.dataset.b });
  manualRelease();
};
function manualRelease() { if (!director.on) director.toggle(); }

function renderRank() {
  const { war, boards, colors } = world;
  const rows = boards.map((b, i) => ({ i, n: war.count[i], d: war.count[i] - war.startCount[i] })).sort((a, b) => b.n - a.n);
  const top = rows.slice(0, 6);
  const gain = [...rows].sort((a, b) => b.d - a.d)[0];
  const loss = [...rows].sort((a, b) => a.d - b.d)[0];
  $('rankList').innerHTML = top.map((r) => `<li data-i="${r.i}"><i style="background:${colors[r.i]}"></i><span class="n">${esc(boards[r.i].short)}</span><span class="c">${r.n}</span><span class="d ${r.d > 0 ? 'up' : r.d < 0 ? 'down' : ''}">${r.d > 0 ? '+' + r.d : r.d < 0 ? r.d : '–'}</span></li>`).join('');
  $('rankNote').innerHTML = gain.d > 0 ? `擴張王 <b style="color:${colors[gain.i]}">${esc(boards[gain.i].short)}</b> +${gain.d}${loss.d < 0 ? ` · 最慘 <b style="color:${colors[loss.i]}">${esc(boards[loss.i].short)}</b> ${loss.d}` : ''}` : '各板還在開局位置';
  const soldiers = soldierView.units.size;
  $('statUsers').textContent = soldiers;
  $('statWars').textContent = war.fronts.size;
}
$('rankList').onclick = (e) => {
  const li = e.target.closest('li');
  if (!li) return;
  const c = map.cells[world.war.capitals[+li.dataset.i]];
  flyTo(new THREE.Vector3(c.x, cellTop(c), c.z), 120);
};

function flyTo(target, dist) {
  // 手動飛過去：暫停導播 15 秒
  const dir = camera.position.clone().sub(controls.target).normalize();
  const t0 = controls.target.clone(), c0 = camera.position.clone();
  const c1 = target.clone().addScaledVector(dir, dist);
  let k = 0;
  const step = () => {
    k = Math.min(1, k + 0.035);
    const e = 1 - Math.pow(1 - k, 3);
    controls.target.lerpVectors(t0, target, e);
    camera.position.lerpVectors(c0, c1, e);
    if (k < 1) requestAnimationFrame(step);
  };
  controls.dispatchEvent({ type: 'start' });
  step();
}

// 點格子、點小兵
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6 || !world) return;
  mouse.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const hitU = ray.intersectObjects([soldierView.meshes.head, soldierView.meshes.body], false)[0];
  if (hitU) { const u = soldierView.byIndex(hitU.instanceId); if (u) return showUnit(u); }
  const hitC = ray.intersectObject(hexes.caps, false)[0] || ray.intersectObject(hexes.prisms, false)[0];
  if (hitC) return showCell(hitC.instanceId);
  $('card').classList.add('hidden');
});

function showCell(id) {
  const { war, boards, colors } = world;
  const c = map.cells[id], b = war.owner[id];
  const terrain = c.elev > 0.6 ? '高山（守方加成大）' : c.elev > 0.3 ? '丘陵' : '平原';
  const tower = war.towers.get(id);
  const fronts = war.frontCells();
  $('card').innerHTML = `<button class="close" aria-label="關閉">×</button>
    <div class="id">${esc(c.place)}${c.island ? `（${esc(c.island)}）` : ''}</div>
    <div class="who"><i style="background:${colors[b]}"></i>${esc(boards[b].short)} 的領地${war.isCapital(id) ? ' · 主城（打不下來）' : ''}</div>
    <ul><li>地形：${terrain}</li><li>耐久：${Math.round(war.hp[id])}%</li>${fronts.has(id) ? '<li class="hot">正在交戰</li>' : ''}${tower ? `<li>塔樓：「${esc(tower.title)}」</li>` : ''}</ul>`;
  $('card').classList.remove('hidden');
}
function showUnit(u) {
  const { war, boards, colors } = world;
  const bs = [...(war.userBoards(u.id)?.keys() || [])].map((i) => boards[i].short);
  $('card').innerHTML = `<button class="close" aria-label="關閉">×</button>
    <div class="id">${esc(u.id)}${u.id === myId ? ' 👑' : ''}</div>
    <div class="who"><i style="background:${colors[u.board]}"></i>效忠 ${esc(boards[u.board].short)}</div>
    <ul><li>最近出沒：${bs.map(esc).join('、') || '—'}</li>${bs.length > 1 ? '<li>跨板傭兵：哪邊最近有發言就幫哪邊打</li>' : ''}</ul>`;
  $('card').classList.remove('hidden');
}
$('card').onclick = (e) => { if (e.target.closest('.close')) $('card').classList.add('hidden'); };

// ---------- 登入（只用來讓你的公仔戴皇冠） ----------
let myId = localStorage.getItem('pttWarMe') || null;
let backend = false;
if (myId) { soldierView.setMe(myId); $('loginBtn').textContent = `👑 ${myId}`; $('loginBtn').classList.add('me'); }
$('loginBtn').onclick = () => {
  if (!backend) return toastMsg('網頁版沒有後端，無法替你連 PTT 驗證帳號（PTT 只接受官方網頁的連線）。下載專案在自己電腦 npm start 就能登入');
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
    localStorage.setItem('pttWarMe', myId);
    soldierView.setMe(myId);
    $('loginBtn').textContent = `👑 ${myId}`;
    $('loginBtn').classList.add('me');
    $('loginModal').classList.add('hidden');
    toastMsg(`歡迎，${myId}！你一推文，戴皇冠的公仔就會出現在那一板`);
  } catch (err) {
    $('loginMsg').textContent = '登入失敗：' + err.message;
  } finally {
    $('loginSubmit').disabled = false;
  }
};
let toastT;
function toastMsg(s) { $('toast').textContent = s; $('toast').classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => $('toast').classList.add('hidden'), 4500); }

// ---------- 資料來源 ----------
const queue = [];
let rate = [];
let snapshotAge = 0;
function setMode(mode) {
  const label = mode === 'live' ? '即時 · PTT' : mode === 'snapshot' ? `PTT 真實資料 · 延遲約 ${Math.max(12, Math.round(snapshotAge / 60000))} 分` : '示範資料';
  $('mode').textContent = label;
  $('mode').className = 'badge ' + (mode === 'demo' ? 'demo' : 'live');
}

async function connect() {
  try {
    const st = await fetch('api/state', { signal: AbortSignal.timeout(6000) }).then((r) => { if (!r.ok) throw 0; return r.json(); });
    backend = true;
    setMode(st.mode);
    if (st.boards.length) setupBoards(st.boards);
    // 已經存在的文章先餵進去當話題，讓一打開就有戰事
    for (const p of (st.posts || []).slice(-600)) world?.war.ingest({ type: 'post', board: p.board, title: p.title, post: p.post, user: p.author }, now());
    for (const ev of st.recent.slice(-120)) queue.push(ev);
    const es = new EventSource('api/events');
    es.addEventListener('ptt', (m) => { const ev = JSON.parse(m.data); if (!ev.seed) queue.push(ev); });
    es.addEventListener('boards', (m) => {
      // 熱門看板名單會變：有新板加入或伺服器改成示範模式時重新開局，只是排名變動就沿用目前戰局
      const list = JSON.parse(m.data);
      if (!world || list.some((b) => world.war.boardIndex(b.name) === undefined)) setupBoards(list);
    });
    es.addEventListener('mode', (m) => setMode(JSON.parse(m.data)));
    return;
  } catch {}
  // 沒有後端（GitHub Pages）：讀 GitHub Actions 每 10 分鐘爬一次 ptt.cc 產生的 live.json，依真實時間重播
  if (await connectSnapshot()) return;
  startDemo();
}

function startDemo() {
  setMode('demo');
  setupBoards(DEMO_BOARDS);
  const next = createDemo();
  for (const ev of next.seeds) world.war.ingest(ev, now());
  let due = performance.now();
  const tick = () => {
    const t = performance.now();
    while (due <= t) { queue.push(next()); due += 150 + Math.random() * 450; }
    if (due < t - 3000) due = t;
    setTimeout(tick, Math.max(16, due - t));
  };
  tick();
}

const SNAPSHOT_MAX_AGE = 6 * 3600e3; // 快照太舊（Actions 停了）就改回示範資料
async function fetchSnapshot() {
  const r = await fetch('live.json?t=' + Math.floor(Date.now() / 60000), { signal: AbortSignal.timeout(10000), cache: 'no-store' });
  if (!r.ok) throw new Error('no snapshot');
  return r.json();
}
async function connectSnapshot() {
  let snap;
  try { snap = await fetchSnapshot(); } catch { return false; }
  if (!snap?.events || !snap.boards?.length || Date.now() - snap.generatedAt > SNAPSHOT_MAX_AGE) return false;
  setupBoards(snap.boards);
  // 播放時鐘比真實時間慢一個爬蟲週期，這樣兩次快照之間一直有東西可以演
  const LAG = 12 * 60e3;
  const seen = new Set();
  // 推文用「文章網址＋第幾推」當身分，同一人在同篇重複推一樣的字也不會被當成重複
  const key = (e) => (e.type === 'push' ? `push|${e.post}|${e.pushes}` : `post|${e.post}`);
  let pending = [];
  const playClock = () => Date.now() - LAG;
  const merge = (s, first) => {
    snapshotAge = Date.now() - s.generatedAt;
    setMode('snapshot');
    const fresh = s.events.filter((e) => !seen.has(key(e)));
    for (const e of fresh) seen.add(key(e));
    if (first) {
      for (const p of (s.posts || []).slice(-600)) world.war.ingest({ type: 'post', board: p.board, title: p.title, post: p.post, user: p.author }, now());
      // 已經過了播放時鐘的動態：最近的一些直接補演，太舊的略過
      const past = fresh.filter((e) => e.time <= playClock());
      for (const e of past.slice(-120)) queue.push(e);
      pending = fresh.filter((e) => e.time > playClock());
    } else {
      // 新快照：漏演的（已經過了播放時鐘）立刻補上，其餘排隊
      for (const e of fresh.filter((e) => e.time <= playClock()).slice(-80)) queue.push(e);
      pending = pending.concat(fresh.filter((e) => e.time > playClock())).sort((a, b) => a.time - b.time);
    }
  };
  merge(snap, true);
  const playTimer = setInterval(() => {
    const c = playClock();
    while (pending.length && pending[0].time <= c) queue.push(pending.shift());
  }, 250);
  let last = snap.generatedAt;
  const pollTimer = setInterval(async () => {
    // 快照一直沒更新（Actions 停了或一直抓不到）：停止重播、改回示範資料
    if (Date.now() - last > SNAPSHOT_MAX_AGE) {
      clearInterval(playTimer);
      clearInterval(pollTimer);
      queue.length = 0;
      startDemo();
      return;
    }
    try {
      const s = await fetchSnapshot();
      if (s.generatedAt > last) {
        last = s.generatedAt;
        if (s.boards.some((b) => world.war.boardIndex(b.name) === undefined)) {
          // 熱門看板換了一批：重新開局
          setupBoards(s.boards);
          pending = [];
          seen.clear();
          merge(s, true);
        } else merge(s, false);
      } else {
        snapshotAge = Date.now() - s.generatedAt;
        setMode('snapshot');
      }
    } catch {}
  }, 90000);
  return true;
}

// ---------- 主迴圈 ----------
const clock = new THREE.Clock();
let acc = 0, slow = 0, smokeAcc = 0;
function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, clock.getDelta());
  const t = performance.now();
  if (world) {
    // 事件依數量調整消化速度：平常一則一則演，湧入時加快
    acc += dt * Math.max(4, queue.length / 3);
    while (acc >= 1 && queue.length) {
      acc -= 1;
      const ev = queue.shift();
      rate.push(t);
      handle(world.war.ingest(ev, now()));
    }
    if (!queue.length) acc = Math.min(acc, 1);
    slow += dt;
    if (slow > 0.25) {
      slow = 0;
      handle(world.war.tick(now()));
      placeSoldiers();
      syncHeroes();
      syncTowers();
      renderBattles();
      renderRank();
      rate = rate.filter((x) => t - x < 60000);
      $('statRate').textContent = rate.length;
      setDirUi();
      $('shot').textContent = director.on && !director.manual ? director.label : '';
    }
    if (bordersDirty) rebuildBorders();
    // 前線冒煙：血少的格子煙比較濃
    smokeAcc += dt;
    if (smokeAcc > 0.12) {
      smokeAcc = 0;
      for (const id of world.war.frontCells()) {
        const hp = world.war.hp[id];
        if (hp < 70 && Math.random() < (hp < 40 ? 0.5 : 0.18)) { const p = cellPos(id); fx.smoke(p.x, p.y, p.z, hp < 40); }
      }
    }
    // 名牌：拉遠時只留大板
    const dist = camera.position.distanceTo(controls.target);
    const rank = world.war.count.map((n, i) => [n, i]).sort((a, b) => b[0] - a[0]);
    const keep = new Set(rank.slice(0, dist > 450 ? 10 : dist > 250 ? 20 : 99).map((r) => r[1]));
    const s = innerWidth < 700 ? 0.026 : 0.02;
    world.labels.forEach((l, i) => { l.visible = keep.has(i); l.scale.set(s * l.userData.aspect, s, 1); });
    world.castles.forEach((c, i) => { const f = c.userData.flag; f.rotation.y = Math.sin(t / 400 + i) * 0.35; });
    ticker.update(t);
  }
  director.update(dt, t);
  controls.update();
  hexes.update(dt);
  soldierView.update(dt, t / 1000);
  heroView.update(dt, t / 1000);
  fx.update(dt);
  renderer.render(scene, camera);
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

connect();
frame();

// 截圖與除錯用：網址加上 ?debug
if (location.search.includes('debug')) window.__war = { get world() { return world; }, director, camera, controls, THREE };
