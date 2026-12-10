// 美式漫畫風後製：用深度＋法線找邊畫粗黑線，暗部疊網點。背景透明，讓 CSS 的放射線底色透出來。
import * as THREE from 'three';
import { QUALITY } from './quality.js';

export const LAYER_FX = 1; // 光柱、地面字這類不要描邊的東西放這一層

export function toonGradient() {
  const data = new Uint8Array([150, 150, 150, 255, 205, 205, 205, 255, 255, 255, 255, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

export function createComic(renderer) {
  const size = new THREE.Vector2();
  let cssW = 1, cssH = 1, normalScale = 1;
  const mk = () => {
    const rt = new THREE.WebGLRenderTarget(1, 1, { samples: QUALITY.high.samples, type: THREE.HalfFloatType });
    rt.depthTexture = new THREE.DepthTexture(1, 1);
    rt.depthTexture.type = THREE.UnsignedIntType;
    return rt;
  };
  const rtColor = mk();
  const rtNormal = new THREE.WebGLRenderTarget(1, 1);
  const normalMat = new THREE.MeshNormalMaterial();
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      tColor: { value: rtColor.texture }, tDepth: { value: rtColor.depthTexture }, tNormal: { value: rtNormal.texture },
      res: { value: new THREE.Vector2(1, 1) }, near: { value: 1 }, far: { value: 3000 }, ink: { value: 1.6 }, dotSize: { value: 5.0 },
    },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: `
      uniform sampler2D tColor, tDepth, tNormal; uniform vec2 res; uniform float near, far, ink, dotSize;
      varying vec2 vUv;
      float lin(vec2 uv){ float z = texture2D(tDepth, uv).x * 2. - 1.; return 2. * near * far / (far + near - z * (far - near)); }
      void main(){
        vec2 px = ink / res;
        float d = lin(vUv);
        float raw = texture2D(tDepth, vUv).x;
        vec3 n = texture2D(tNormal, vUv).xyz * 2. - 1.;
        float edge = 0.;
        vec2 offs[4]; offs[0] = vec2(px.x, 0.); offs[1] = vec2(-px.x, 0.); offs[2] = vec2(0., px.y); offs[3] = vec2(0., -px.y);
        float bgN = 0.;
        for (int i = 0; i < 4; i++) {
          vec2 uv = vUv + offs[i];
          float r2 = texture2D(tDepth, uv).x;
          if (r2 >= 0.99999) bgN += 1.;
          float d2 = lin(uv);
          if (abs(d2 - d) / min(d, d2) > 0.035) edge = 1.;
          vec3 n2 = texture2D(tNormal, uv).xyz * 2. - 1.;
          if (dot(n, n2) < 0.75) edge = 1.;
        }
        vec4 c = texture2D(tColor, vUv);
        if (raw >= 0.99999) {
          // 背景：只在物體外緣畫線，其餘透明
          gl_FragColor = bgN < 4. ? vec4(0.07, 0.07, 0.07, 1.) : vec4(0.);
          return;
        }
        vec3 col = c.rgb;
        float lum = dot(col, vec3(0.299, 0.587, 0.114));
        // 45 度網點，越暗點越大
        vec2 g = gl_FragCoord.xy / dotSize;
        g = mat2(0.7071, -0.7071, 0.7071, 0.7071) * g;
        vec2 f = fract(g) - 0.5;
        float rad = clamp((0.58 - lum) * 0.8, 0., 0.42);
        float dots = 1. - smoothstep(rad - 0.06, rad + 0.06, length(f));
        col *= 1. - dots * 0.3;
        col = mix(col, vec3(0.07), edge);
        gl_FragColor = vec4(col, 1.);
      }`,
  }));
  const qScene = new THREE.Scene();
  qScene.add(quad);
  const qCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  function setSize(w, h) {
    cssW = w; cssH = h;
    const dpr = renderer.getPixelRatio();
    size.set(Math.floor(w * dpr), Math.floor(h * dpr));
    rtColor.setSize(size.x, size.y);
    rtNormal.setSize(Math.max(1, Math.floor(size.x * normalScale)), Math.max(1, Math.floor(size.y * normalScale)));
    quad.material.uniforms.res.value.copy(size);
    quad.material.uniforms.ink.value = Math.max(1.2, dpr * 1.1);
    quad.material.uniforms.dotSize.value = 4.5 * dpr;
  }

  // 換畫質：renderer.setPixelRatio 要先設好再呼叫
  function setQuality(level) {
    const q = QUALITY[level];
    normalScale = q.normalScale;
    if (rtColor.samples !== q.samples) {
      rtColor.samples = q.samples;
      rtColor.dispose(); // 尺寸沒變時 setSize 不會重建，要自己丟掉，下次畫才會用新的取樣數
    }
    setSize(cssW, cssH);
  }

  function render(scene, camera) {
    const u = quad.material.uniforms;
    u.near.value = camera.near; u.far.value = camera.far;
    renderer.setClearColor(0x000000, 0);
    renderer.setRenderTarget(rtColor);
    renderer.clear();
    renderer.render(scene, camera);
    const layers = camera.layers.mask;
    camera.layers.disable(LAYER_FX);
    scene.overrideMaterial = normalMat;
    const bg = scene.background; scene.background = null;
    renderer.setRenderTarget(rtNormal);
    renderer.setClearColor(0x8080ff, 1);
    renderer.clear();
    renderer.render(scene, camera);
    scene.overrideMaterial = null; scene.background = bg;
    camera.layers.mask = layers;
    renderer.setRenderTarget(null);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(qScene, qCam);
  }
  return { setSize, setQuality, render };
}
