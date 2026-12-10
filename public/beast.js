// 原創巨獸模型：四肢著地的裝甲巨獸，背上晶刺、身上發光裂紋（看板顏色），黑化時變紫。
// 也包含「地面裂縫」（蛋）和圍觀鄉民。
import * as THREE from 'three';
import { LAYER_FX } from './comicfx.js';

const TOOTH = new THREE.Color('#fffaf0');
const DARK_ACC = new THREE.Color('#b14bff');
const DARK_BODY = new THREE.Color('#3b2856'), DARK_PLATE = new THREE.Color('#55397a');
const BODY = new THREE.Color('#4d5d84'), PLATE = new THREE.Color('#6d81ab');

// 共用的幾何與材質：所有怪獸拿同一份，尺寸／顏色種類固定所以不會一直長大。
// 這裡拿到的東西不能改屬性，也不能在某隻怪獸離場時 dispose。
const cache = new Map();
const shared = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
const box = (w, h, d) => shared(`box:${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d));
const cone = (r, h, s = 4) => shared(`cone:${r},${h},${s}`, () => new THREE.ConeGeometry(r, h, s));
const cylinder = (...a) => shared(`cylinder:${a}`, () => new THREE.CylinderGeometry(...a));
const circle = (r, s) => shared(`circle:${r},${s}`, () => new THREE.CircleGeometry(r, s));
const toon = (color, gradientMap) => shared(`toon:${color.getHexString()}:${gradientMap?.uuid}`, () => new THREE.MeshToonMaterial({ color, gradientMap }));
const glowMat = (accent, tint) => shared(`glow:${accent.getHexString()}:${tint}`, () => new THREE.MeshBasicMaterial({ color: accent.clone().lerp(new THREE.Color(tint), 0.35) }));
const shadowMat = () => shared('shadow', () => new THREE.MeshBasicMaterial({ color: '#1d2b4a', transparent: true, opacity: 0.25, depthWrite: false }));
// 怪獸身上會隨黑化換掉的材質
const skin = (accent, dark, gradientMap) => ({
  body: toon(dark ? DARK_BODY : BODY, gradientMap),
  plate: toon(dark ? DARK_PLATE : PLATE, gradientMap),
  glow: dark ? glowMat(DARK_ACC, '#f0d8ff') : glowMat(accent, '#fff3b0'),
});

export function createBeast(accentHex, gradientMap) {
  const accent = new THREE.Color(accentHex);
  // 只有強調色 mAcc 每隻各一份（發光強度每格都在變）；其他材質共用，黑化時換材質而不是改顏色
  const normal = skin(accent, false, gradientMap), dark = skin(accent, true, gradientMap);
  const { body: mBody, plate: mPlate, glow: mGlow } = normal;
  const mTooth = toon(TOOTH, gradientMap);
  const mAcc = new THREE.MeshToonMaterial({ color: accent.clone(), emissive: accent.clone(), emissiveIntensity: 0.35, gradientMap });
  const add = (parent, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); parent.add(m); return m; };

  const root = new THREE.Group();     // 位置、朝向
  const rig = new THREE.Group();      // 撲擊、倒下
  root.add(rig);
  const torso = new THREE.Group();
  torso.position.set(0, 24, 0);
  rig.add(torso);
  // 軀幹：後低前高、肩膀厚
  add(torso, box(40, 18, 22), mBody, -4, 0, 0, 0, 0, 0.14);
  add(torso, box(20, 22, 26), mPlate, 14, 3, 0, 0, 0, 0.2);
  add(torso, box(30, 4, 18), mPlate, -6, 9.5, 0, 0, 0, 0.14); // 背甲
  // 背刺
  const spikes = [];
  [[-20, 9, 8], [-12, 11, 11], [-4, 12, 15], [4, 13.5, 17], [12, 15, 14], [19, 15, 9]].forEach(([x, y, h], i) => {
    const s = add(torso, cone(2.6, h), mAcc, x, y + h / 2, 0, 0, Math.PI / 4, 0.35);
    spikes.push(s);
    if (i % 2) { add(torso, cone(1.8, h * 0.6), mAcc, x + 2, y + h * 0.3, 5, 0.35, Math.PI / 4, 0.3); add(torso, cone(1.8, h * 0.6), mAcc, x + 2, y + h * 0.3, -5, -0.35, Math.PI / 4, 0.3); }
  });
  // 發光裂紋（兩側）
  for (const z of [11.2, -11.2]) {
    [[-14, -2, 9, 0.5], [-6, 1, 9, -0.5], [2, -1, 8, 0.6], [10, 2, 8, -0.4]].forEach(([x, y, w, r]) => add(torso, box(w, 0.9, 0.5), mGlow, x, y, z, 0, 0, r));
  }
  // 頭：低頭前伸
  const head = new THREE.Group();
  head.position.set(26, 2, 0);
  torso.add(head);
  add(head, box(16, 8, 12), mPlate, 7, 0, 0, 0, 0, -0.08);
  add(head, box(10, 3, 13), mBody, 4, 4.5, 0); // 眉骨
  const jaw = new THREE.Group();
  jaw.position.set(1, -3.5, 0);
  head.add(jaw);
  add(jaw, box(15, 3, 10), mBody, 7, -1.5, 0);
  for (let i = 0; i < 5; i++) { add(head, cone(0.8, 2.4, 3), mTooth, 5 + i * 2.6, -4.6, 4, Math.PI, 0, 0); add(head, cone(0.8, 2.4, 3), mTooth, 5 + i * 2.6, -4.6, -4, Math.PI, 0, 0); }
  for (let i = 0; i < 4; i++) { add(jaw, cone(0.7, 2, 3), mTooth, 5 + i * 2.8, 0.6, 3.6); add(jaw, cone(0.7, 2, 3), mTooth, 5 + i * 2.8, 0.6, -3.6); }
  add(head, box(3.5, 1.4, 1), mGlow, 11, 1.6, 6.1, 0, 0, -0.2);
  add(head, box(3.5, 1.4, 1), mGlow, 11, 1.6, -6.1, 0, 0, -0.2);
  add(head, cone(1.8, 14), mAcc, -1, 7, 4.5, 0.25, 0, 0.95);
  add(head, cone(1.8, 14), mAcc, -1, 7, -4.5, -0.25, 0, 0.95);
  add(head, cone(1.2, 6), mAcc, 13, 4.5, 0, 0, 0, -0.5);
  // 腳
  const limbs = [];
  const limb = (x, z, len, w, front) => {
    const g = new THREE.Group();
    g.position.set(x, 24, z);
    rig.add(g);
    add(g, box(w, len, w), front ? mPlate : mBody, 0, -len / 2, 0);
    add(g, box(w + 4, 4, w + 3), mBody, front ? 1.5 : 0, -len + 0.5, 0);
    for (let i = -1; i <= 1; i++) add(g, cone(0.9, 2.6, 3), mAcc, (front ? 1.5 : 0) + (w + 4) / 2 + 0.6, -len + 0.4, i * 2.6, 0, 0, -Math.PI / 2);
    limbs.push({ g, front, phase: limbs.length * Math.PI / 2 });
    return g;
  };
  limb(22, 12, 22, 9, true);
  limb(22, -12, 22, 9, true);
  limb(-16, 9, 20, 10, false);
  limb(-16, -9, 20, 10, false);
  // 尾巴
  const tail = [];
  let parent = rig, px = -24, py = 22;
  for (let i = 0; i < 5; i++) {
    const seg = new THREE.Group();
    seg.position.set(i === 0 ? px : -8, i === 0 ? py : 0, 0);
    parent.add(seg);
    const w = 9 - i * 1.5;
    add(seg, box(9, w, w), mBody, -4.5, 0, 0);
    add(seg, cone(1.6, 5 - i * 0.6), mAcc, -4.5, w / 2 + 2, 0, 0, Math.PI / 4, 0.4);
    seg.rotation.z = i === 0 ? 0.16 : 0.05;
    tail.push(seg);
    parent = seg;
  }
  // 腳下的影子（不描邊）
  const shadow = new THREE.Mesh(circle(30, 24), shadowMat());
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 1;
  shadow.scale.set(1.5, 0.8, 1);
  shadow.layers.set(LAYER_FX);
  root.add(shadow);

  const skinMeshes = { body: [], plate: [], glow: [] };
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.userData.beast = root;
    for (const k in normal) if (o.material === normal[k]) skinMeshes[k].push(o);
  });
  const anim = { t: Math.random() * 10, walk: 0, roar: 0, punch: 0, hurt: 0, ko: 0, sleep: 0, rise: 1 };

  function setDark(on) {
    const a = on ? DARK_ACC : accent;
    mAcc.color.copy(a); mAcc.emissive.copy(a);
    const mats = on ? dark : normal;
    for (const k in mats) for (const m of skinMeshes[k]) m.material = mats[k];
  }

  // 每格呼叫：動作參數 0..1 慢慢衰減
  function update(dt, glow = 0) {
    anim.t += dt;
    const t = anim.t;
    for (const k of ['roar', 'punch', 'hurt']) anim[k] = Math.max(0, anim[k] - dt * (k === 'roar' ? 0.6 : 2.2));
    const walk = anim.walk;
    limbs.forEach((l) => { l.g.rotation.z = Math.sin(t * 7 + l.phase) * 0.35 * walk; });
    rig.position.y = Math.abs(Math.sin(t * 7)) * 1.2 * walk + Math.sin(t * 1.6) * 0.4;
    torso.scale.y = 1 + Math.sin(t * 1.6) * 0.02;
    const roar = Math.sin(Math.min(1, anim.roar) * Math.PI);
    head.rotation.z = roar * 0.5 + Math.sin(t * 1.3) * 0.05;
    jaw.rotation.z = -(0.12 + roar * 0.55 + anim.punch * 0.3);
    const p = Math.sin(anim.punch * Math.PI);
    rig.position.x = p * 7 - anim.hurt * 5;
    rig.rotation.z = p * -0.12 + anim.hurt * 0.15;
    tail.forEach((s, i) => { s.rotation.y = Math.sin(t * 2 + i * 0.7) * (0.12 + walk * 0.1); });
    // 倒下 / 睡著
    if (anim.ko > 0) { rig.rotation.x = Math.min(1.45, anim.ko * 1.45); rig.position.y -= anim.ko * 8; }
    if (anim.sleep > 0) { rig.rotation.z += anim.sleep * 0.25; rig.position.y -= anim.sleep * 10; head.rotation.z -= anim.sleep * 0.4; }
    rig.position.y -= (1 - anim.rise) * 60;
    mAcc.emissiveIntensity = 0.3 + glow * 0.5 + roar * 0.4;
  }
  return { root, anim, update, setDark, head };
}

// 地面裂縫＋光柱（蛋）
export function createCrack(accentHex, gradientMap) {
  const g = new THREE.Group();
  const accent = new THREE.Color(accentHex);
  const dark = new THREE.MeshToonMaterial({ color: '#2b2b2b', gradientMap });
  const glow = new THREE.MeshBasicMaterial({ color: accent });
  const pit = new THREE.Mesh(cylinder(9, 9, 0.6, 7), dark);
  pit.position.y = 1;
  g.add(pit);
  const lava = new THREE.Mesh(cylinder(6, 6, 0.8, 7), glow);
  lava.position.y = 1.2;
  g.add(lava);
  const shards = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.random() * 0.4, h = 5 + Math.random() * 8;
    const s = new THREE.Mesh(new THREE.ConeGeometry(2, h, 4), dark); // 高度是亂數，不共用
    s.position.set(Math.cos(a) * 9, h / 2, Math.sin(a) * 9);
    s.rotation.set(Math.sin(a) * 0.4, 0, -Math.cos(a) * 0.4);
    g.add(s);
    shards.push(s);
  }
  const beam = new THREE.Mesh(cylinder(3, 5, 120, 16, 1, true), new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 60;
  beam.layers.set(LAYER_FX);
  g.add(beam);
  let t = Math.random() * 5;
  return {
    root: g,
    update(dt, heat = 0) {
      t += dt;
      beam.material.opacity = 0.16 + 0.1 * Math.sin(t * 3) + heat * 0.15;
      beam.scale.x = beam.scale.z = 1 + 0.15 * Math.sin(t * 2);
      shards.forEach((s, i) => (s.position.y = s.geometry.parameters.height / 2 + Math.abs(Math.sin(t * 4 + i)) * heat * 1.5));
    },
  };
}

// 圍觀鄉民：小小的 Q 版人，推的人穿怪獸的顏色，噓的人穿紫色
export function createCrowd(scene, gradientMap, max = 260) {
  const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.8, 1.1, 2.2, 8).translate(0, 1.1, 0), new THREE.MeshToonMaterial({ gradientMap }), max);
  const head = new THREE.InstancedMesh(new THREE.SphereGeometry(1.15, 10, 8).translate(0, 3.2, 0), new THREE.MeshToonMaterial({ color: '#f1d2b6', gradientMap }), max);
  body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  head.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  body.count = head.count = 0;
  body.frustumCulled = head.frustumCulled = false; // 位置一直在變，別用開局時的空包圍球裁掉
  scene.add(body, head);
  const list = [];
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(1, 1, 1), c = new THREE.Color();
  function add(user, owner, color, now) {
    let f = list.find((x) => x.user === user);
    if (!f) {
      if (list.length >= max) list.shift();
      f = { user, a: Math.random() * Math.PI * 2, r: 0.9 + Math.random() * 0.6 };
      list.push(f);
    }
    f.owner = owner; f.color = color; f.last = now; f.jump = 1;
    return f;
  }
  // positionOf(owner) → { pos: Vector3, radius } 或 null（怪獸不在了）
  function update(dt, now, positionOf) {
    let n = 0;
    for (let i = list.length - 1; i >= 0; i--) {
      const f = list[i];
      const o = positionOf(f.owner);
      if (!o || now - f.last > 45e3) { list.splice(i, 1); continue; }
    }
    for (const f of list) {
      const o = positionOf(f.owner);
      f.jump = Math.max(0, f.jump - dt * 2);
      const r = o.radius * f.r;
      v.set(o.pos.x + Math.cos(f.a) * r, Math.sin(f.jump * Math.PI) * 3 + 0.8, o.pos.z + Math.sin(f.a) * r);
      m4.compose(v, q, s);
      body.setMatrixAt(n, m4);
      head.setMatrixAt(n, m4);
      body.setColorAt(n, c.set(f.color));
      n++;
    }
    body.count = head.count = n;
    body.instanceMatrix.needsUpdate = head.instanceMatrix.needsUpdate = true;
    if (body.instanceColor) body.instanceColor.needsUpdate = true;
  }
  return { add, update, list };
}
