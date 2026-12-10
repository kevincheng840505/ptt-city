// PTT 爆文巨獸 — 瀏覽器端主程式：漫畫風城市、巨獸、導播鏡頭、介面、資料來源。

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/OrbitControls.js';
import { DEMO_BOARDS, createDemo } from './demo.js';
import { createKaiju, postUrl, cleanTitle } from './kaiju.js';
import { createComic, toonGradient, LAYER_FX } from './comicfx.js';
import { QUALITY, createQualityMonitor, createPhotoQueue, nextMode } from './quality.js';
import { buildCity, districtCenter } from './city.js';
import { createBeast, createCrack, createCrowd } from './beast.js';

const $ = (id) => document.getElementById(id);
const now = () => Date.now();
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const rand = (a, b) => a + Math.random() * (b - a);

// ---------- 場景 ----------
const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true });
renderer.setPixelRatio(Math.min(QUALITY.high.pixelRatio, devicePixelRatio));
renderer.setSize(innerWidth, innerHeight);
$('app').appendChild(renderer.domElement);
const comic = createComic(renderer);
comic.setSize(innerWidth, innerHeight);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 5, 3000);
camera.layers.enable(LAYER_FX);
scene.add(new THREE.HemisphereLight('#fffaf0', '#8aa0c8', 1.5));
const sun = new THREE.DirectionalLight('#ffffff', 2.4);
sun.position.set(-120, 220, 90);
scene.add(sun);
const grad = toonGradient();
const city = buildCity(scene, grad);
const crowd = createCrowd(scene, grad);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = 1.25;
controls.minDistance = 40;
controls.maxDistance = 700;
camera.position.set(170, 230, 260);
controls.target.set(0, 0, 0);

// 看板顏色：漫畫原色（紫色留給黑化）
const PALETTE = ['#e8322b', '#1fa36b', '#ff8a1f', '#2f7de1', '#e8459a', '#0fb5b5', '#c9a400', '#7cc242'];
const shortName = (b) => (b.title?.match(/\[(.+?)\]/) || [])[1]?.trim() || b.name;
const STAGE = { egg: 0, young: 0.34, giant: 0.58 };
const STAGE_NAME = { egg: '地裂', young: '幼獸', giant: '巨獸' };

let world = null;
let allNames = new Set();
const views = new Map(); // 怪獸 id → 畫面物件
const knowsBoard = (name) => allNames.has(name);

function setupBoards(list) {
  allNames = new Set(list.map((b) => b.name));
  const top = [...list].sort((a, b) => (b.nuser || 0) - (a.nuser || 0)).slice(0, 16).map((b) => ({ ...b, short: shortName(b) }));
  for (const v of views.values()) removeView(v);
  views.clear();
  const districtOf = city.setBoards(top);
  world = {
    boards: top, districtOf,
    engine: createKaiju({ boards: top }),
    color: new Map(top.map((b, i) => [b.name, PALETTE[i % PALETTE.length]])),
    short: new Map(top.map((b) => [b.name, b.short])),
  };
  renderList();
}
const feed = (ev, t) => { if (world) handle(world.engine.ingest(ev, t)); };
const colorOf = (m) => (m.dark ? '#7b3fd6' : world.color.get(m.board) || '#e8322b');
const nameOf = (m) => world.short.get(m.board) || m.board;

// ---------- 怪獸畫面 ----------
function spawnView(m) {
  const c = districtCenter(world.districtOf.get(m.board) ?? 0);
  const home = new THREE.Vector3(c.x + rand(-6, 6), 0, c.z + rand(-6, 6));
  const color = world.color.get(m.board);
  const crack = createCrack(color, grad);
  crack.root.position.copy(home);
  scene.add(crack.root);
  const beast = createBeast(color, grad);
  beast.root.position.copy(home);
  beast.root.rotation.y = rand(0, Math.PI * 2);
  scene.add(beast.root);
  const tag = document.createElement('div');
  tag.className = 'tag';
  tag.onclick = () => showDetail(m.id);
  $('labels').appendChild(tag);
  const v = { m, beast, crack, tag, home, pos: home.clone(), target: null, scale: 0, wander: now() + rand(4e3, 9e3), crushAt: 0, heat: 0, koT: -1, sleepT: -1, crackFade: 0, hatched: m.stage !== 'egg' };
  if (v.hatched) { beast.anim.rise = 0; v.scale = STAGE[m.stage]; city.crush(home.x, home.z, 14 * v.scale + 4, now()); }
  beast.root.visible = v.hatched;
  views.set(m.id, v);
  return v;
}

function removeView(v) {
  v.beast.root.removeFromParent();
  v.crack.root.removeFromParent();
  v.tag.remove();
}

function headPos(v, out = new THREE.Vector3()) {
  if (!v.hatched) return out.copy(v.pos).setY(34);
  return out.copy(v.pos).setY(Math.max(18, 66 * v.scale + 10));
}

// ---------- 狀聲字 ----------
let lastBoom = 0;
const tmp = new THREE.Vector3();
function boom(text, pos, { size = 60, purple = false, force = false } = {}) {
  const t = performance.now();
  if (!force && t - lastBoom < 350) return;
  lastBoom = t;
  tmp.copy(pos).project(camera);
  if (tmp.z > 1 || Math.abs(tmp.x) > 1.1 || Math.abs(tmp.y) > 1.1) return;
  const el = document.createElement('div');
  el.className = 'boom' + (purple ? ' purple' : '');
  el.textContent = text;
  el.style.left = `${(tmp.x * 0.5 + 0.5) * innerWidth}px`;
  el.style.top = `${(-tmp.y * 0.5 + 0.5) * innerHeight}px`;
  el.style.fontSize = `${innerWidth < 640 ? size * 0.6 : size}px`;
  el.style.setProperty('--r', `${rand(-12, 8)}deg`);
  $('booms').appendChild(el);
  setTimeout(() => el.remove(), 1150);
}

// ---------- 把引擎的動作演出來 ----------
function handle(actions) {
  for (const a of actions) {
    const v = a.m ? views.get(a.m.id) : null;
    switch (a.type) {
      case 'spawn': {
        const nv = spawnView(a.m);
        boom(a.m.stage === 'egg' ? '喀啦！' : '吼——！', headPos(nv), { size: 54 });
        photo(`spawn:${a.m.id}`, nv);
        break;
      }
      case 'stage': {
        if (!v) break;
        if (!v.hatched) { v.hatched = true; v.beast.root.visible = true; v.beast.anim.rise = 0; v.crackFade = 0.001; }
        v.beast.anim.roar = 1;
        city.crush(v.pos.x, v.pos.z, 14 * STAGE[a.m.stage] + 4, now());
        boom(a.m.stage === 'giant' ? '吼——！' : '破殼！', headPos(v), { size: a.m.stage === 'giant' ? 84 : 56, force: true });
        if (a.m.stage === 'giant') { photo(`giant:${a.m.id}`, v, 1.6); director.cut(a.m.id); }
        break;
      }
      case 'dark':
        if (!v) break;
        v.beast.setDark(a.on);
        if (a.on) { boom('黑化！', headPos(v), { size: 64, purple: true, force: true }); photo(`dark:${a.m.id}`, v, 1.2); }
        break;
      case 'cheer': {
        if (!v) break;
        v.heat = Math.min(1, v.heat + 0.25);
        const col = a.user && a.user === myId ? '#ffd23f' : a.tag === '噓' ? '#4a2a7a' : world.color.get(a.m.board);
        if (a.user) crowd.add(a.user, a.m.id, col, now());
        if (a.user && a.user === myId) toastMsg(`你的推文正在餵「${nameOf(a.m)}」的怪獸！`);
        break;
      }
      case 'fight': {
        const va = views.get(a.a.id), vb = views.get(a.b.id);
        if (!va || !vb) break;
        const mid = va.pos.clone().add(vb.pos).multiplyScalar(0.5);
        const dir = vb.pos.clone().sub(va.pos).setY(0);
        if (dir.lengthSq() < 1) dir.set(1, 0, 0);
        dir.normalize();
        const gap = 44 * (va.scale + vb.scale) + 4;
        va.target = city.clamp(mid.clone().addScaledVector(dir, -gap / 2));
        vb.target = city.clamp(mid.clone().addScaledVector(dir, gap / 2));
        va.foe = vb; vb.foe = va;
        boom('開打！', mid.setY(40), { size: 80, force: true });
        director.cut(null);
        setTimeout(() => photo(`fight:${a.a.id}`, va, 2.2, vb), 2500);
        break;
      }
      case 'hit': {
        const vf = views.get(a.from.id), vt = views.get(a.to.id);
        if (!vf || !vt) break;
        vf.beast.anim.punch = 1;
        vt.beast.anim.hurt = 1;
        const words = a.crit ? ['轟！', '暴怒！'] : ['碰！', '砰！', '啪！', '咚！'];
        boom(words[Math.floor(Math.random() * words.length)], headPos(vt).add(tmp.set(rand(-6, 6), 0, rand(-6, 6))), { size: a.crit ? 72 : 54, purple: a.from.dark });
        if (Math.random() < 0.25) city.crush(vt.pos.x + rand(-12, 12), vt.pos.z + rand(-12, 12), 7, now());
        break;
      }
      case 'ko': {
        const vw = views.get(a.winner.id), vl = views.get(a.loser.id);
        if (vl) { vl.koT = 0; vl.foe = null; boom('K.O.!', headPos(vl), { size: 96, force: true }); city.crush(vl.pos.x, vl.pos.z, 18, now()); }
        if (vw) { vw.beast.anim.roar = 1; vw.foe = null; vw.target = vw.home.clone(); photo(`ko:${a.winner.id}`, vw, 1.8, vl); }
        break;
      }
      case 'draw':
        for (const m of [a.a, a.b]) { const x = views.get(m.id); if (x) { x.foe = null; x.target = x.home.clone(); } }
        break;
      case 'leave': {
        if (!v) break;
        v.tag.remove();
        if (v.koT < 0) { v.sleepT = 0; if (v.hatched) boom('Zzz…', headPos(v), { size: 46 }); }
        v.leaving = true;
        break;
      }
      case 'news': setNews(a.text, a.m); break;
    }
  }
}

// ---------- 字幕列 ----------
let newsPost = null;
function setNews(text, m) {
  const el = $('news');
  el.textContent = text;
  newsPost = m ? postUrl(m.post) : null;
  el.classList.toggle('link', !!newsPost);
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
}
$('news').onclick = () => { if (newsPost) open(newsPost, '_blank', 'noopener'); };

// ---------- 介面 ----------
function stageLabel(m) { return (m.dark ? '黑化' : '') + STAGE_NAME[m.stage]; }
function renderList() {
  if (!world) return;
  const ms = world.engine.monsters.sort((a, b) => b.pushes - a.pushes);
  $('monsters').innerHTML = ms.map((m) => `<li data-id="${m.id}"><i style="background:${colorOf(m)}"></i><span class="nm">${esc(nameOf(m))}${esc(stageLabel(m))}</span><small>${m.pushes} 推${m.fighting ? ' ・ 對決中' : m.stage === 'egg' ? ' ・ 快孵化' : ''}</small></li>`).join('');
}
$('monsters').onclick = (e) => { const li = e.target.closest('li'); if (li) { director.focus(+li.dataset.id); showDetail(+li.dataset.id); } };

function renderFight() {
  const f = world?.engine.fight;
  $('fight').classList.toggle('hidden', !f);
  document.body.classList.toggle('fighting', !!f);
  if (!f) return;
  const side = (m, r) => `<div class="${r ? 'r' : ''}"><small>${esc(nameOf(m))}板 ・ ${esc(stageLabel(m))}</small><b>${esc(cleanTitle(m.title))}</b><div class="hp"><span style="width:${m.hp}%;background:${colorOf(m)}"></span></div></div>`;
  $('fight').innerHTML = `<div class="row">${side(f.a)}<div class="vs">VS</div>${side(f.b, 1)}</div><p>每一個推 = 補血＋出拳 ・ 每一個噓 = 暴怒重擊，但自己也更脆 ・ 打太久雙方撤退</p>`;
}

function renderTag(v) {
  const m = v.m;
  v.tag.classList.toggle('small', m.stage !== 'giant');
  const hp = m.fighting ? `<div class="hp"><span style="width:${m.hp}%;background:${colorOf(m)}"></span></div>` : '';
  const html = `<div class="hd"><i style="background:${colorOf(m)}"></i>${esc(nameOf(m))} ・ ${esc(stageLabel(m))}<b>${m.pushes} 推</b></div><div class="t">${esc(cleanTitle(m.title))}</div>${hp}`;
  if (html !== v.tagHtml) { v.tag.innerHTML = html; v.tagHtml = html; }
}

function showDetail(id) {
  const m = world?.engine.monsters.find((x) => x.id === id);
  if (!m) return;
  const url = postUrl(m.post);
  $('detail').innerHTML = `<h3><i style="display:inline-block;width:12px;height:12px;border-radius:50%;border:2px solid #111;background:${colorOf(m)}"></i> ${esc(nameOf(m))}板的${esc(stageLabel(m))}</h3>
    <p>${esc(cleanTitle(m.title))}</p>
    <p>${m.pushes} 推 ・ ${m.fans.size} 位鄉民在腳邊加油${m.wins ? ` ・ 打贏 ${m.wins} 場` : ''}</p>
    ${m.quote ? `<p class="q">「推」${esc(m.quote)}</p>` : ''}
    <div class="bar">${url ? `<a href="${esc(url)}" target="_blank" rel="noopener">看原文 ↗</a>` : '<span style="color:#555;font-size:13px">示範資料沒有原文</span>'}<button style="margin-left:auto" id="detailClose">關閉</button></div>`;
  $('detail').classList.remove('hidden');
  $('detailClose').onclick = () => $('detail').classList.add('hidden');
}

let toastT;
function toastMsg(s, onclick = null) {
  const el = $('toast');
  el.textContent = s;
  el.style.cursor = onclick ? 'pointer' : '';
  el.onclick = onclick;
  el.classList.remove('hidden');
  clearTimeout(toastT);
  toastT = setTimeout(() => el.classList.add('hidden'), 5000);
}

// ---------- 點怪獸 ----------
const ray = new THREE.Raycaster();
let downAt = null;
renderer.domElement.addEventListener('pointerdown', (e) => { downAt = [e.clientX, e.clientY]; });
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 6) return;
  ray.setFromCamera(new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1), camera);
  const objs = [...views.values()].filter((v) => !v.leaving).map((v) => v.beast.root);
  const hit = ray.intersectObjects(objs, true)[0];
  if (hit) { const v = [...views.values()].find((x) => x.beast.root === hit.object.userData.beast); if (v) showDetail(v.m.id); }
});

// ---------- 導播 ----------
const director = {
  on: true, manualUntil: 0, az: 0.6, focusId: null, focusUntil: 0,
  cut(id) { if (id) { this.focusId = id; this.focusUntil = now() + 12e3; } },
  focus(id) { this.focusId = id; this.focusUntil = now() + 25e3; this.manualUntil = 0; },
  update(dt) {
    if (!this.on || !world || now() < this.manualUntil) return;
    const center = new THREE.Vector3();
    let dist = 360, azT = null;
    const f = world.engine.fight;
    const fv = f && views.get(f.a.id), gv = f && views.get(f.b.id);
    const pick = this.focusId && now() < this.focusUntil ? views.get(this.focusId) : null;
    if (pick && !pick.leaving) { center.copy(pick.pos); dist = 210 + 110 * pick.scale; }
    else if (fv && gv) {
      center.copy(fv.pos).add(gv.pos).multiplyScalar(0.5);
      const d = gv.pos.clone().sub(fv.pos);
      dist = Math.max(260, d.length() * 2.4 + 190);
      azT = Math.atan2(-d.z, d.x);
    } else {
      const live = [...views.values()].filter((v) => !v.leaving && v.hatched).sort((a, b) => b.m.pushes - a.m.pushes);
      if (live[0]) { center.copy(live[0].pos).lerp(new THREE.Vector3(), 0.3); dist = 260 + 120 * live[0].scale; }
      else this.az += dt * 0.05;
    }
    if (innerWidth < 640) dist *= 1.35;
    center.y = 14;
    if (azT !== null) {
      // 兩個方向都能看到雙方並排：選比較近的那個
      let d1 = ((azT - this.az + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
      if (Math.abs(d1) > Math.PI / 2) d1 = d1 > 0 ? d1 - Math.PI : d1 + Math.PI;
      this.az += d1 * Math.min(1, dt * 0.8);
    } else this.az += dt * 0.04;
    const pol = 0.98;
    const want = new THREE.Vector3(Math.sin(this.az) * Math.sin(pol), Math.cos(pol), Math.cos(this.az) * Math.sin(pol)).multiplyScalar(dist).add(center);
    const k = 1 - Math.exp(-dt * 1.1);
    controls.target.lerp(center, k);
    camera.position.lerp(want, k);
  },
};
controls.addEventListener('start', () => { director.manualUntil = Infinity; });
controls.addEventListener('end', () => { director.manualUntil = now() + 15e3; director.az = Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z); });
function setDirUi() { $('dirBtn').textContent = director.on ? '🎥 導播：開' : '🎥 導播：關'; $('dirBtn').classList.toggle('on', director.on); }
$('dirBtn').onclick = () => { director.on = !director.on; director.manualUntil = 0; setDirUi(); };

// ---------- 畫質：太卡自動降，也可以手動選 ----------
const quality = createQualityMonitor(localStorage.getItem('pttQuality'));
const QUALITY_NAME = { auto: '自動', high: '高', medium: '中', low: '低' };
let appliedLevel = 'high';
function applyQuality() {
  const { mode, level } = quality;
  if (level !== appliedLevel) {
    appliedLevel = level;
    renderer.setPixelRatio(Math.min(QUALITY[level].pixelRatio, devicePixelRatio));
    comic.setQuality(level);
  }
  const text = `畫質：${QUALITY_NAME[mode]}${mode === 'auto' ? `（${QUALITY_NAME[level]}）` : ''}`;
  if ($('qualityBtn').textContent !== text) $('qualityBtn').textContent = text;
}
$('qualityBtn').onclick = () => {
  quality.setMode(nextMode(quality.mode));
  localStorage.setItem('pttQuality', quality.mode);
};

// ---------- 整點漫畫戰報：精彩時刻自動拍照 ----------
const shots = new Map(); // `${kind}:${id}` → dataURL
const photos = createPhotoQueue();
const photoCam = new THREE.PerspectiveCamera(34, 3 / 4, 5, 3000);
photoCam.layers.enable(LAYER_FX);
function photo(key, v, zoom = 1, other = null) { photos.push({ key, v, zoom, other }, performance.now()); }
const snap = document.createElement('canvas');
snap.width = 360; snap.height = 480;
function takePhotos() {
  const p = photos.next(performance.now(), quality.busy, (x) => x.v && views.get(x.v.m.id) === x.v);
  if (!p) return;
  const c = p.v.pos.clone();
  if (p.other) c.add(p.other.pos).multiplyScalar(0.5);
  const reach = (p.other ? p.v.pos.distanceTo(p.other.pos) * 1.2 : 0) + 110 * Math.max(0.5, p.v.scale) + 60;
  const az = director.az + rand(-0.4, 0.4);
  photoCam.position.set(c.x + Math.sin(az) * reach, 26 + reach * 0.35, c.z + Math.cos(az) * reach);
  photoCam.lookAt(c.x, 22 * Math.max(0.5, p.v.scale), c.z);
  photoCam.aspect = innerWidth / innerHeight;
  photoCam.updateProjectionMatrix();
  comic.render(scene, photoCam);
  const W = renderer.domElement.width, H = renderer.domElement.height;
  const g = snap.getContext('2d');
  g.fillStyle = '#ffd23f'; g.fillRect(0, 0, 360, 480);
  const sw = Math.min(W, H * 0.75), sh = sw / 0.75;
  g.drawImage(renderer.domElement, (W - sw) / 2, Math.max(0, (H - sh) / 2), sw, Math.min(H, sh), 0, 0, 360, 480);
  shots.set(p.key, snap.toDataURL('image/jpeg', 0.82));
  if (shots.size > 60) shots.delete(shots.keys().next().value);
  $('comicBtn').classList.add('new');
}
const BOOM_OF = { spawn: '喀啦！', giant: '吼——！', fight: '開打！', ko: 'K.O.!', dark: '黑化！', leave: 'Zzz…' };
function openComic() {
  $('comicBtn').classList.remove('new');
  const t = now();
  const list = world ? world.engine.highlights(t - 3600e3, t) : [];
  const hhmm = (x) => new Date(x).toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false });
  $('comicWhen').textContent = `${hhmm(t - 3600e3)} – ${hhmm(t)} ・ 自動生成`;
  if (!list.length) { $('panels').innerHTML = '<div class="none" style="grid-column:1/-1">這一小時城裡還很平靜，等第一隻怪獸破土吧。</div>'; }
  else $('panels').innerHTML = list.map((x) => {
    const img = shots.get(`${x.kind}:${x.id}`) || [...shots.entries()].reverse().find(([k]) => k.endsWith(`:${x.id}`))?.[1];
    const sp = x.quote ? `「推」${x.quote}` : cleanTitle(x.title || '');
    return `<div class="pn">${img ? `<img src="${img}" alt="">` : ''}<div class="cap">${hhmm(x.time)} ${esc(x.text)}</div><div class="boom${x.kind === 'dark' ? ' purple' : ''}" style="right:14px;top:56px;font-size:46px">${BOOM_OF[x.kind] || '碰！'}</div>${sp ? `<div class="sp">${esc(sp)}</div>` : ''}</div>`;
  }).join('');
  $('comic').classList.remove('hidden');
}
$('comicBtn').onclick = openComic;
$('comicClose').onclick = () => $('comic').classList.add('hidden');
$('comic').onclick = (e) => { if (e.target.id === 'comic') $('comic').classList.add('hidden'); };
let lastHour = new Date().getHours();

// ---------- 登入（只用來讓你在城裡變成金色小人） ----------
let myId = localStorage.getItem('pttWarMe') || null;
let backend = false;
if (myId) { $('loginBtn').textContent = `👑 ${myId}`; $('loginBtn').classList.add('me'); }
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
    $('loginBtn').textContent = `👑 ${myId}`;
    $('loginBtn').classList.add('me');
    $('loginModal').classList.add('hidden');
    toastMsg(`歡迎，${myId}！你推的文變成怪獸時，你會是牠腳邊那個金色的小人`);
  } catch (err) {
    $('loginMsg').textContent = '登入失敗：' + err.message;
  } finally {
    $('loginSubmit').disabled = false;
  }
};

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
    for (const p of (st.posts || []).slice(-600)) feed({ type: 'post', board: p.board, title: p.title, post: p.post, user: p.author }, now());
    for (const ev of st.recent.slice(-120)) queue.push(ev);
    const es = new EventSource('api/events');
    es.addEventListener('ptt', (m) => { const ev = JSON.parse(m.data); if (!ev.seed) queue.push(ev); });
    es.addEventListener('boards', (m) => {
      // 熱門看板名單會變：有新板加入或伺服器改成示範模式時重新開局，只是排名變動就沿用目前戰局
      const list = JSON.parse(m.data);
      if (!world || list.some((b) => !knowsBoard(b.name))) setupBoards(list);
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
  for (const ev of next.seeds) feed(ev, now());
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
      for (const p of (s.posts || []).slice(-600)) feed({ type: 'post', board: p.board, title: p.title, post: p.post, user: p.author }, now());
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
        if (s.boards.some((b) => !knowsBoard(b.name))) {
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
let acc = 0, slow = 0;
const hp = new THREE.Vector3();
function frame() {
  requestAnimationFrame(frame);
  const rawDt = clock.getDelta();
  const dt = Math.min(0.1, rawDt);
  quality.frame(rawDt * 1000);
  applyQuality();
  const t = now();
  if (world) {
    // 事件依數量調整消化速度：平常一則一則演，湧入時加快
    acc += dt * Math.max(4, queue.length / 3);
    while (acc >= 1 && queue.length) {
      acc -= 1;
      rate.push(performance.now());
      feed(queue.shift(), t);
    }
    if (!queue.length) acc = Math.min(acc, 1);
    slow += dt;
    if (slow > 0.25) {
      slow = 0;
      handle(world.engine.tick(t));
      renderList();
      renderFight();
      rate = rate.filter((x) => performance.now() - x < 60000);
      const h = new Date().getHours();
      if (h !== lastHour) { lastHour = h; $('comicBtn').classList.add('new'); toastMsg('📰 整點漫畫戰報出爐了，點這裡看', openComic); }
    }
    updateViews(dt, t);
  }
  city.update(t, dt);
  crowd.update(dt, t, (id) => { const v = views.get(id); return v && !v.leaving && v.hatched ? { pos: v.pos, radius: 12 + 20 * v.scale } : null; });
  director.update(dt);
  controls.update();
  takePhotos();
  comic.render(scene, camera);
  placeTags();
}

function updateViews(dt, t) {
  for (const v of [...views.values()]) {
    const m = v.m;
    const b = v.beast;
    // 長大
    const want = v.hatched ? STAGE[m.stage] : 0;
    v.scale += (want - v.scale) * Math.min(1, dt * 1.5);
    if (v.hatched) b.anim.rise = Math.min(1, b.anim.rise + dt * 0.7);
    b.root.scale.setScalar(Math.max(0.01, v.scale));
    // 裂縫：孵化後慢慢收掉
    v.crack.update(dt, v.heat);
    if (v.crackFade > 0) { v.crackFade += dt; v.crack.root.scale.setScalar(Math.max(0.001, 1 - v.crackFade / 3)); if (v.crackFade > 3) v.crack.root.visible = false; }
    v.heat = Math.max(0, v.heat - dt * 0.4);
    // 走路：對決時走向對手，平常在自己街區晃
    if (!v.leaving && v.hatched && !v.foe && !v.target && t > v.wander) {
      v.wander = t + rand(7e3, 14e3);
      v.target = v.home.clone().add(new THREE.Vector3(rand(-9, 9), 0, rand(-9, 9)));
    }
    if (v.target && v.koT < 0 && v.sleepT < 0) {
      const d = v.target.clone().sub(v.pos).setY(0);
      const len = d.length();
      if (len < 0.8) { v.target = null; b.anim.walk = Math.max(0, b.anim.walk - dt * 3); }
      else {
        const step = Math.min(len, dt * (6 + 14 * v.scale));
        v.pos.addScaledVector(d.normalize(), step);
        b.anim.walk = Math.min(1, b.anim.walk + dt * 3);
        turnTo(b.root, Math.atan2(-d.z, d.x), dt);
        if (v.scale > 0.3 && t > v.crushAt) { v.crushAt = t + 500; city.crush(v.pos.x, v.pos.z, 9 * v.scale + 3, t); }
      }
    } else b.anim.walk = Math.max(0, b.anim.walk - dt * 3);
    if (!v.foe && v.hatched && !v.leaving) for (const o of views.values()) {
      if (o === v || o.leaving || !o.hatched || o.foe) continue;
      const d = v.pos.clone().sub(o.pos).setY(0), min = 45 * (v.scale + o.scale);
      const len = d.length();
      if (len < min) { if (len < 0.01) d.set(1, 0, 0); v.pos.addScaledVector(d.normalize(), Math.min(min - len, dt * 10)); city.clamp(v.pos); v.home.copy(v.pos); }
    }
    if (v.foe && !v.target) { const d = v.foe.pos.clone().sub(v.pos); turnTo(b.root, Math.atan2(-d.z, d.x), dt); }
    b.root.position.copy(v.pos);
    // 退場：被打倒（倒下再沉下去）或睡著（趴下沉下去）
    if (v.koT >= 0) { v.koT += dt; b.anim.ko = Math.min(1, v.koT / 1.1); if (v.koT > 2.2) b.anim.sleep = Math.min(1, (v.koT - 2.2) / 2); if (v.koT > 4.5) { removeView(v); views.delete(m.id); continue; } }
    else if (v.sleepT >= 0) { v.sleepT += dt; b.anim.sleep = Math.min(1, v.sleepT / 3); if (!v.hatched) v.crack.root.scale.setScalar(Math.max(0.001, 1 - v.sleepT / 2)); if (v.sleepT > 3.2) { removeView(v); views.delete(m.id); continue; } }
    b.update(dt, v.heat);
  }
}

function turnTo(obj, ang, dt) {
  let d = ang - obj.rotation.y;
  d = ((d + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  obj.rotation.y += d * Math.min(1, dt * 3);
}

function placeTags() {
  const small = innerWidth < 640;
  for (const v of views.values()) {
    if (v.leaving) continue;
    renderTag(v);
    headPos(v, hp).project(camera);
    const off = hp.z > 1 || Math.abs(hp.x) > 1.05 || Math.abs(hp.y) > 1.05;
    v.tag.style.display = off ? 'none' : '';
    if (off) continue;
    const w = v.tag.offsetWidth, h = v.tag.offsetHeight;
    const x = Math.round((hp.x * 0.5 + 0.5) * innerWidth - w / 2), y = Math.round((-hp.y * 0.5 + 0.5) * innerHeight - h - (small ? 10 : 16));
    v.tag.style.transform = `translate(${x}px,${y}px)`;
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  comic.setSize(innerWidth, innerHeight);
});

setDirUi();
connect();
frame();

// 截圖與除錯用：網址加上 ?debug
if (location.search.includes('debug')) window.__k = { get world() { return world; }, views, director, camera, controls, THREE, openComic, shots, queue };
