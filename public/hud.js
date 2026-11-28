// 遊戲風介面：GTA 式圓形雷達、進入行政區的大字區名、繁華度星星；以及天空與日夜切換。

import * as THREE from 'three';
import { KM, geo, DISTRICTS } from './taipeiMap.js';

// ---------- 天空與日夜 ----------
const SKY = {
  day: { top: '#3d86d6', horizon: '#d6e6f0', sun: ['#fff1dc', 2.6], hemi: ['#d6e8ff', '#7a8a62', 1.1], exposure: 1.0, glow: 0.12 },
  night: { top: '#14234d', horizon: '#4a4f78', sun: ['#b8c6ff', 0.7], hemi: ['#9fb0e0', '#4a3f3a', 1.0], exposure: 1.35, glow: 1 }, // 藍調時刻：保留建築輪廓，不要黑成一片
};
export function createSky(scene, renderer, { sun, hemi }) {
  const uni = { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() } };
  const dome = new THREE.Mesh(new THREE.SphereGeometry(7000, 32, 16), new THREE.ShaderMaterial({
    uniforms: uni, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying float h; void main(){ h = normalize(position).y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
    fragmentShader: 'uniform vec3 top; uniform vec3 horizon; varying float h; void main(){ gl_FragColor = vec4(mix(horizon, top, pow(clamp(h,0.,1.),0.55)), 1.); }',
  }));
  dome.renderOrder = -1;
  scene.add(dome);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const state = { night: false, glow: SKY.day.glow };
  state.set = (night) => {
    const s = night ? SKY.night : SKY.day;
    state.night = night;
    state.glow = s.glow;
    uni.top.value.set(s.top);
    uni.horizon.value.set(s.horizon);
    scene.fog.color.set(s.horizon);
    scene.background = new THREE.Color(s.horizon);
    sun.color.set(s.sun[0]); sun.intensity = s.sun[1];
    hemi.color.set(s.hemi[0]); hemi.groundColor.set(s.hemi[1]); hemi.intensity = s.hemi[2];
    renderer.toneMappingExposure = s.exposure;
    // 窗戶燈光：白天幾乎不亮，晚上全亮
    scene.traverse((o) => {
      const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
      for (const m of mats) {
        if (!m.emissive || m.userData.dynamic) continue;
        m.userData.baseGlow ??= m.emissiveIntensity;
        m.emissiveIntensity = m.userData.baseGlow * (night ? 1 : 0.15);
      }
    });
  };
  return state;
}

// ---------- 雷達小地圖 ----------
export function createRadar(canvas, map, { CELL, DISTRICT }) {
  const S = 0.25; // 底圖：每單位 0.25 像素
  const xs = map.cells.map((c) => c.x), zs = map.cells.map((c) => c.z);
  const minX = Math.min(...xs) - 600, maxX = Math.max(...xs) + 600, minZ = Math.min(...zs) - 600, maxZ = Math.max(...zs) + 600;
  const base = document.createElement('canvas');
  base.width = Math.ceil((maxX - minX) * S); base.height = Math.ceil((maxZ - minZ) * S);
  const b = base.getContext('2d');
  const px = (x) => (x - minX) * S, pz = (z) => (z - minZ) * S;
  b.fillStyle = '#4d6b45'; b.fillRect(0, 0, base.width, base.height);
  b.fillStyle = '#3c3f46';
  for (const c of map.cells) b.fillRect(px(c.x - CELL / 2 - 4), pz(c.z - CELL / 2 - 4), (CELL + 8) * S, (CELL + 8) * S);
  for (const c of map.cells) {
    b.fillStyle = c.kind === 'airport' ? '#7d8a6c' : c.kind === 'outer' ? '#8c8f95' : '#a9acb2';
    b.fillRect(px(c.x - DISTRICT / 2), pz(c.z - DISTRICT / 2), DISTRICT * S, DISTRICT * S);
  }
  b.strokeStyle = '#4f97dd'; b.lineCap = b.lineJoin = 'round';
  for (const r of map.rivers) {
    b.lineWidth = Math.max(3, r.width * KM * S);
    b.beginPath();
    r.xy.forEach((p, k) => (k ? b.lineTo(px(p.x), pz(p.z)) : b.moveTo(px(p.x), pz(p.z))));
    b.stroke();
  }
  const ctx = canvas.getContext('2d');
  const R = canvas.width / 2;
  const RANGE = 650; // 雷達半徑涵蓋的世界單位
  const Z = R / RANGE;
  return {
    draw(target, az, blips) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath(); ctx.arc(R, R, R - 3, 0, Math.PI * 2); ctx.clip();
      ctx.fillStyle = '#2b3a2a'; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.translate(R, R); ctx.rotate(az); ctx.scale(Z / S, Z / S);
      ctx.drawImage(base, -px(target.x), -pz(target.z));
      ctx.restore();
      const cos = Math.cos(az), sin = Math.sin(az);
      const toR = (x, z) => { const dx = (x - target.x) * Z, dz = (z - target.z) * Z; return [dx * cos - dz * sin, dx * sin + dz * cos]; };
      for (const bl of blips) {
        let [x, y] = toR(bl.x, bl.z);
        const d = Math.hypot(x, y);
        if (d > R - 10) { if (!bl.edge) continue; x *= (R - 10) / d; y *= (R - 10) / d; } // 畫面外的城區貼在雷達邊緣
        ctx.fillStyle = bl.color; ctx.strokeStyle = '#000'; ctx.lineWidth = 1.5;
        if (bl.square) { ctx.fillRect(R + x - bl.size, R + y - bl.size, bl.size * 2, bl.size * 2); ctx.strokeRect(R + x - bl.size, R + y - bl.size, bl.size * 2, bl.size * 2); }
        else { ctx.beginPath(); ctx.arc(R + x, R + y, bl.size, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
      }
      // 自己（鏡頭）的位置
      ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(R, R - 9); ctx.lineTo(R + 7, R + 7); ctx.lineTo(R, R + 3); ctx.lineTo(R - 7, R + 7); ctx.closePath(); ctx.fill(); ctx.stroke();
      // 外框與北方
      ctx.lineWidth = 6; ctx.strokeStyle = '#111'; ctx.beginPath(); ctx.arc(R, R, R - 3, 0, Math.PI * 2); ctx.stroke();
      const nx = R + sin * (R - 3), ny = R - cos * (R - 3);
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(nx, ny, 10, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 13px "Bebas Neue", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('N', nx, ny + 1);
    },
  };
}

// ---------- 行政區名（GTA 進入新區域時右下角出現） ----------
const AREA_XY = Object.entries(DISTRICTS).map(([name, [lon, lat]]) => ({ name, ...geo(lon, lat) }));
export function nearestArea(p) {
  let best = null, bd = Infinity;
  for (const a of AREA_XY) { const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < bd) { bd = d; best = a; } }
  return bd < 1500 ? best.name : null;
}

// ---------- 透視切除：鏡頭和焦點之間的大樓變成網點透明，才看得到街上的人 ----------
export const cutaway = {
  uniforms: { uCutA: { value: new THREE.Vector3() }, uCutB: { value: new THREE.Vector3() }, uCutR: { value: 40 }, uCutOn: { value: 0 } },
  update(camera, target, enabled = true) {
    const dist = camera.position.distanceTo(target);
    this.uniforms.uCutOn.value = enabled && dist < 700 ? 1 : 0;
    this.uniforms.uCutA.value.copy(camera.position);
    this.uniforms.uCutB.value.copy(target).setY(4);
    this.uniforms.uCutR.value = 26 + dist * 0.06;
  },
};
export function applyCutaway(mat) {
  if (mat.userData.cut) return mat;
  mat.userData.cut = true;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, cutaway.uniforms);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW;').replace('#include <project_vertex>', `#include <project_vertex>
      vec4 cutW = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        cutW = instanceMatrix * cutW;
      #endif
      vCutW = (modelMatrix * cutW).xyz;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCutW; uniform vec3 uCutA; uniform vec3 uCutB; uniform float uCutR; uniform float uCutOn;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uCutOn > 0.5 && vCutW.y > 3.0) {
        vec3 ab = uCutB - uCutA;
        float t = dot(vCutW - uCutA, ab) / dot(ab, ab);
        float d = length(vCutW - (uCutA + ab * clamp(t, 0.0, 1.0)));
        if (t > 0.0 && t < 0.96 && d < uCutR) {
          float k = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 3.0);
          if (d < uCutR * 0.7 || k > 0.5) discard;
        }
      }`);
  };
  mat.customProgramCacheKey = () => 'cutaway';
  return mat;
}
