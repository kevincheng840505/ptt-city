// 會動的東西：Q 版公仔小兵、爆文英雄、砲彈、補給箱、煙火與爆炸。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/BufferGeometryUtils.js';

const SKINS = ['#ffe3cc', '#f7d2b0', '#eec19a', '#d9a47c', '#b47a55'];
const HAIRS = ['#17171b', '#2a201b', '#3b2a1f', '#5b3a24', '#8b5a2b', '#c49a5a', '#d68aae', '#a3a7ad', '#2f4da0', '#b5402f'];

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

function colorize(geo, color) {
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
const at = (g, x, y, z) => g.translate(x, y, z);

// 公仔的四個部位，各自一個 instanced mesh；底座和衣服用陣營色、臉和頭髮依 ID
function figurineParts() {
  const base = mergeGeometries([colorize(at(new THREE.CylinderGeometry(0.82, 0.92, 0.28, 18), 0, 0.14, 0), '#ffffff')]);
  const body = mergeGeometries([
    colorize(at(new THREE.CylinderGeometry(0.42, 0.66, 1.25, 12), 0, 0.92, 0), '#ffffff'),
    colorize(at(new THREE.SphereGeometry(0.22, 8, 6), -0.62, 1.05, 0.05), '#ffffff'),
    colorize(at(new THREE.SphereGeometry(0.22, 8, 6), 0.62, 1.05, 0.05), '#ffffff'),
  ]);
  const head = mergeGeometries([
    colorize(at(new THREE.SphereGeometry(0.74, 16, 12).scale(1, 0.94, 0.96), 0, 2.2, 0), '#ffffff'),
    colorize(at(new THREE.SphereGeometry(0.085, 6, 4), -0.26, 2.22, 0.68), '#1a1410'),
    colorize(at(new THREE.SphereGeometry(0.085, 6, 4), 0.26, 2.22, 0.68), '#1a1410'),
    colorize(at(new THREE.SphereGeometry(0.1, 6, 4).scale(1.4, 0.6, 0.6), -0.46, 2.02, 0.6), '#f19a9a'),
    colorize(at(new THREE.SphereGeometry(0.1, 6, 4).scale(1.4, 0.6, 0.6), 0.46, 2.02, 0.6), '#f19a9a'),
  ]);
  const hair = mergeGeometries([
    colorize(at(new THREE.SphereGeometry(0.8, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(-0.35), 0, 2.28, -0.04), '#ffffff'),
  ]);
  return { base, body, head, hair };
}

export function buildSoldiers(scene, max = 700) {
  const P = figurineParts();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 });
  const meshes = {};
  for (const k of ['base', 'body', 'head', 'hair']) {
    const m = new THREE.InstancedMesh(P[k], mat, max);
    m.castShadow = true;
    m.count = 0;
    m.frustumCulled = false;
    scene.add(m);
    meshes[k] = m;
  }
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.45, 0.5, 5, 1, true), new THREE.MeshStandardMaterial({ color: '#f2c230', metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }));
  crown.visible = false;
  scene.add(crown);
  const units = new Map(); // id → unit
  const mtx = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color();
  let me = null;

  return {
    meshes, units,
    setMe(id) { me = id; },
    // want: Map(id → { board, x, y, z, color, face }) 由外面決定每個人該站哪
    sync(want) {
      for (const [id, u] of units) if (!want.has(id)) { u.leaving = true; }
      for (const [id, w] of want) {
        let u = units.get(id);
        if (!u) {
          const h = hash(id);
          u = { id, x: w.x, y: w.y + 30, z: w.z, vy: 0, skin: SKINS[h % SKINS.length], hair: HAIRS[(h >>> 8) % HAIRS.length], phase: (h % 100) / 16, face: 0, scale: 1.25 + ((h >>> 16) % 20) / 80 };
          units.set(id, u);
        }
        u.leaving = false;
        u.board = w.board; u.color = w.color; u.tx = w.x; u.ty = w.y; u.tz = w.z; u.fight = w.fight; u.faceTo = w.face;
      }
    },
    update(dt, t) {
      let i = 0;
      for (const [id, u] of units) {
        if (u.leaving) { u.y -= dt * 0; u.fade = (u.fade ?? 1) - dt * 2; if (u.fade <= 0) { units.delete(id); continue; } }
        const dx = u.tx - u.x, dz = u.tz - u.z, d = Math.hypot(dx, dz);
        const speed = d > 60 ? 60 : 9;
        let hop = 0;
        if (d > 0.3) {
          const k = Math.min(1, (speed * dt) / d);
          u.x += dx * k; u.z += dz * k;
          u.face = Math.atan2(dx, dz);
          u.phase += dt * 11;
          hop = Math.abs(Math.sin(u.phase)) * 0.7;
        } else {
          u.phase += dt * (u.fight ? 7 : 2);
          hop = u.fight ? Math.max(0, Math.sin(u.phase)) * 0.9 : Math.abs(Math.sin(u.phase)) * 0.08;
          if (u.faceTo !== undefined) u.face += (u.faceTo - u.face) * Math.min(1, dt * 4);
        }
        // 落地：從天而降或爬上高地
        if (u.y > u.ty) u.y = Math.max(u.ty, u.y - dt * 45); else u.y += (u.ty - u.y) * Math.min(1, dt * 8);
        const sc = u.scale * (u.leaving ? Math.max(0.01, u.fade) : 1);
        p.set(u.x, u.y + hop, u.z);
        q.setFromAxisAngle(up, u.face);
        s.set(sc, sc * (1 + (hop > 0.5 ? -0.06 : 0.04)), sc);
        mtx.compose(p, q, s);
        for (const k in meshes) meshes[k].setMatrixAt(i, mtx);
        col.set(u.color);
        meshes.base.setColorAt(i, col);
        meshes.body.setColorAt(i, col);
        meshes.head.setColorAt(i, col.set(u.skin));
        meshes.hair.setColorAt(i, col.set(u.hair));
        u.index = i;
        if (id === me) { crown.visible = true; crown.position.set(u.x, u.y + hop + 3.15 * sc, u.z); crown.scale.setScalar(sc); }
        i++;
        if (i >= max) break;
      }
      if (!me || !units.has(me)) crown.visible = false;
      for (const k in meshes) {
        meshes[k].count = i;
        meshes[k].instanceMatrix.needsUpdate = true;
        if (meshes[k].instanceColor) meshes[k].instanceColor.needsUpdate = true;
      }
    },
    byIndex(i) {
      for (const u of units.values()) if (u.index === i) return u;
      return null;
    },
  };
}

// 爆文英雄：三倍大的公仔，戴金冠，腳下有光圈
export function buildHeroes(scene) {
  const P = figurineParts();
  const list = [];
  const ringGeo = new THREE.RingGeometry(3.2, 4.4, 32).rotateX(-Math.PI / 2);
  return {
    list,
    spawn({ key, x, y, z, color, title }) {
      const g = new THREE.Group();
      const skinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, color: '#f7d2b0' });
      const body = new THREE.Mesh(mergeGeometries([P.base, P.body]), new THREE.MeshStandardMaterial({ vertexColors: true, color, roughness: 0.45 }));
      const head = new THREE.Mesh(P.head, skinMat);
      const hair = new THREE.Mesh(P.hair, new THREE.MeshStandardMaterial({ vertexColors: true, color: '#2a201b' }));
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.5, 0.55, 5, 1, true), new THREE.MeshStandardMaterial({ color: '#f2c230', metalness: 0.7, roughness: 0.3, side: THREE.DoubleSide }));
      crown.position.y = 3.15;
      const cape = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 1.6), new THREE.MeshStandardMaterial({ color: '#c0262d', side: THREE.DoubleSide }));
      cape.position.set(0, 1.1, -0.62); cape.rotation.x = 0.25;
      for (const m of [body, head, hair, crown, cape]) { m.castShadow = true; g.add(m); }
      g.scale.setScalar(0.01);
      const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: '#ffd34d', transparent: true, opacity: 0.7, depthWrite: false }));
      scene.add(g, ring);
      const h = { key, g, ring, x, y, z, tx: x, ty: y, tz: z, color, title, born: performance.now(), dying: 0 };
      g.position.set(x, y, z);
      list.push(h);
      return h;
    },
    update(dt, t) {
      for (let i = list.length - 1; i >= 0; i--) {
        const h = list[i];
        const age = (performance.now() - h.born) / 1000;
        const grow = Math.min(1, age / 0.8);
        let sc = 3.2 * (1 - Math.pow(1 - grow, 3)) * (grow < 1 ? 1 + Math.sin(grow * Math.PI) * 0.3 : 1);
        if (h.dying) { h.dying += dt; sc *= Math.max(0, 1 - h.dying * 1.5); if (h.dying > 0.7) { h.g.removeFromParent(); h.ring.removeFromParent(); list.splice(i, 1); continue; } }
        const dx = h.tx - h.x, dz = h.tz - h.z, d = Math.hypot(dx, dz);
        if (d > 0.2) { const k = Math.min(1, (7 * dt) / d); h.x += dx * k; h.z += dz * k; h.g.rotation.y = Math.atan2(dx, dz); }
        h.y += (h.ty - h.y) * Math.min(1, dt * 4);
        const stomp = Math.max(0, Math.sin(t * 3.2)) * 0.8;
        h.g.position.set(h.x, h.y + stomp, h.z);
        h.g.scale.setScalar(Math.max(0.01, sc));
        h.ring.position.set(h.x, h.y + 0.15, h.z);
        h.ring.material.opacity = 0.45 + Math.sin(t * 5) * 0.25;
        h.ring.scale.setScalar(1 + Math.sin(t * 2.5) * 0.08);
      }
    },
  };
}

function softTexture(inner, outer) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 2, 32, 32, 31);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// 砲彈、補給箱、粒子（煙、火、爆炸、彩帶）
export function buildEffects(scene) {
  const shellGeo = new THREE.SphereGeometry(0.55, 10, 8);
  const shellMat = new THREE.MeshStandardMaterial({ color: '#ff9a3c', emissive: '#ff6a00', emissiveIntensity: 1.4 });
  const crateGeo = new THREE.BoxGeometry(1.1, 0.9, 1.1);
  const crateMat = new THREE.MeshStandardMaterial({ color: '#c99a5b', roughness: 0.7 });
  const flying = [];
  const smokeTex = softTexture('rgba(255,255,255,.95)', 'rgba(255,255,255,0)');
  const parts = [];
  const pool = [];
  const sprite = () => {
    const s = pool.pop() || new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true }));
    scene.add(s);
    return s;
  };
  function particle({ x, y, z, vx = 0, vy = 2, vz = 0, size = 2, grow = 2, life = 1.4, color = '#8d8478', opacity = 0.7, additive = false, gravity = 0 }) {
    if (parts.length > 420) return;
    const s = sprite();
    s.material.color.set(color);
    s.material.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    parts.push({ s, vx, vy, vz, size, grow, life, age: 0, opacity, gravity });
  }
  function burst(x, y, z, color, n = 14, power = 9) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, u = Math.random();
      particle({ x, y, z, vx: Math.cos(a) * power * u, vy: 6 + Math.random() * power, vz: Math.sin(a) * power * u, size: 0.7, grow: -0.2, life: 1.1, color, opacity: 1, gravity: 22 });
    }
  }
  function explode(x, y, z, big) {
    const k = big ? 1.8 : 1;
    particle({ x, y: y + 1, z, vy: 1, size: 3 * k, grow: 9 * k, life: 0.45, color: '#ffcf6a', opacity: 0.95, additive: true });
    for (let i = 0; i < (big ? 7 : 4); i++) particle({ x: x + (Math.random() - 0.5) * 2, y: y + 1, z: z + (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 4, vy: 3 + Math.random() * 3, vz: (Math.random() - 0.5) * 4, size: 2.2 * k, grow: 3.5 * k, life: 1.6, color: '#7d7468', opacity: 0.65 });
  }
  return {
    // 從 a 丟到 b，抵達時呼叫 onHit
    throw({ from, to, kind = 'shell', big = false, onHit }) {
      const m = new THREE.Mesh(kind === 'supply' ? crateGeo : shellGeo, kind === 'supply' ? crateMat : shellMat);
      if (big) m.scale.setScalar(1.8);
      m.castShadow = true;
      scene.add(m);
      const dist = from.distanceTo(to);
      const dur = kind === 'supply' ? 1.4 + dist / 120 : 0.7 + dist / 90;
      flying.push({ m, from: from.clone(), to: to.clone(), t: 0, dur, arc: kind === 'supply' ? 6 + dist * 0.25 : 5 + dist * 0.45, kind, onHit, big });
    },
    burst, explode,
    smoke(x, y, z, heavy) {
      particle({ x: x + (Math.random() - 0.5) * 3, y, z: z + (Math.random() - 0.5) * 3, vx: 0.6, vy: 2.2 + Math.random(), vz: -0.3, size: heavy ? 2.4 : 1.6, grow: 2.6, life: 2.6, color: heavy ? '#5f5850' : '#9a9187', opacity: 0.5 });
      if (heavy && Math.random() < 0.6) particle({ x: x + (Math.random() - 0.5) * 2, y: y + 0.4, z: z + (Math.random() - 0.5) * 2, vy: 2.5, size: 1.2, grow: -0.6, life: 0.6, color: '#ff8a2a', opacity: 0.9, additive: true });
    },
    sparkle(x, y, z, color = '#9be37a') {
      for (let i = 0; i < 5; i++) particle({ x: x + (Math.random() - 0.5) * 3, y: y + 0.5, z: z + (Math.random() - 0.5) * 3, vy: 3 + Math.random() * 2, size: 0.8, grow: -0.4, life: 0.9, color, opacity: 0.95, additive: true });
    },
    dust(x, y, z) {
      for (let i = 0; i < 3; i++) particle({ x: x + (Math.random() - 0.5) * 2, y: y + 0.3, z: z + (Math.random() - 0.5) * 2, vx: (Math.random() - 0.5) * 3, vy: 1, vz: (Math.random() - 0.5) * 3, size: 1.2, grow: 2, life: 0.8, color: '#c8b89a', opacity: 0.6 });
    },
    update(dt) {
      for (let i = flying.length - 1; i >= 0; i--) {
        const f = flying[i];
        f.t += dt / f.dur;
        const t = Math.min(1, f.t);
        f.m.position.lerpVectors(f.from, f.to, t);
        f.m.position.y += Math.sin(t * Math.PI) * f.arc;
        if (f.kind === 'supply') f.m.rotation.y += dt * 4;
        else if (Math.random() < 0.5) particle({ x: f.m.position.x, y: f.m.position.y, z: f.m.position.z, vy: 0.3, size: 0.8, grow: 1.6, life: 0.5, color: '#b8ada0', opacity: 0.5 });
        if (t >= 1) {
          f.m.removeFromParent();
          flying.splice(i, 1);
          f.onHit?.();
        }
      }
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.age += dt;
        const k = p.age / p.life;
        if (k >= 1) { p.s.removeFromParent(); pool.push(p.s); parts.splice(i, 1); continue; }
        p.vy -= p.gravity * dt;
        p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
        p.s.scale.setScalar(Math.max(0.05, p.size + p.grow * p.age));
        p.s.material.opacity = p.opacity * (1 - k) * Math.min(1, p.age * 8);
      }
    },
  };
}
