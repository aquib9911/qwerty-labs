import * as THREE from 'three';
import { PROJECTS, NEWS, SERVICES } from './data.js';
import { drawTile, loadFonts } from './art.js';

/* =========================================================
   Config
   ========================================================= */
const CONFIG = {
  customCursor: false, // native arrow like the reference; true = ring/dot cursor
  hoverLift: true,     // subtle lift + spotlight on hovered clusters
};

const CW = 1.0, CH = 0.75;            // world size of one grid cell (x, z)
const COLS = 48, ROWS = 32;           // world repeats every COLS x ROWS cells
const W = COLS * CW, H = ROWS * CH;
const SLOT_X = 6, SLOT_Y = 4;         // cluster spacing (4x2 cells + gutters)
const GAP = 0.035;                    // gap between tiles inside a cluster
const RADIUS = 0.03;                  // tile corner radius (world units)
const U = 320, V = 240;               // atlas unit (one normal tile)
const ATLAS_W = U * 8, ATLAS_H = V * PROJECTS.length;
const BG = [24 / 255, 22 / 255, 22 / 255];
const RED = [1.0, 0.23, 0.18];

// cluster = 4 cols x 2 rows. row 0: [wide][1][1]  row 1: [1][1][wide]
const POS = [
  { dx: -1.0, dz: -0.5, w: 2, ax: 0 },
  { dx: 0.5, dz: -0.5, w: 1, ax: 2 },
  { dx: 1.5, dz: -0.5, w: 1, ax: 3 },
  { dx: -1.5, dz: 0.5, w: 1, ax: 4 },
  { dx: -0.5, dz: 0.5, w: 1, ax: 5 },
  { dx: 1.0, dz: 0.5, w: 2, ax: 6 },
];
const SETS = [
  { variants: [0, 1, 4, 3, 2, 5], seed: 0 },
  { variants: [6, 5, 2, 4, 7, 3], seed: 3 },
];

const VIEW_WIDE = { curve: 0.017, camX: 0, camY: 5.0, camZ: 5.6, lookX: 0, lookZ: -2.6, zc: -5, focusT: 0 };
// portrait phones: higher, steeper camera so the field starts right under the header and more clusters fit
const VIEW_TALL = { curve: 0.011, camX: 0, camY: 9.0, camZ: 6.6, lookX: 0, lookZ: -2.4, zc: -5, focusT: 0 };
const view = () => (innerWidth / innerHeight < 1 ? VIEW_TALL : VIEW_WIDE);
const INTRO_FROM = { curve: 0.05, camX: 0, camY: 11.5, camZ: 4.2, lookX: 0, lookZ: -1.4, zc: -5, focusT: 0 };
const FOCUS_Z = 0;

const isTouch = matchMedia('(hover: none), (pointer: coarse)').matches;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const mod = (a, n) => ((a % n) + n) % n;
const seg = (t, a, b) => clamp((t - a) / (b - a), 0, 1);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const easeInOutQuint = (t) => (t < 0.5 ? 16 * t ** 5 : 1 - Math.pow(-2 * t + 2, 5) / 2);
const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t * t;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

if (CONFIG.customCursor && !isTouch) document.body.classList.add('cc');

/* =========================================================
   Tween helper
   ========================================================= */
const tweens = [];
function tween(obj, to, dur, ease = easeInOut, done) {
  for (const t of tweens) if (t.obj === obj) for (const k in to) delete t.to[k];
  const from = {};
  for (const k in to) from[k] = obj[k];
  tweens.push({ obj, from, to, dur, ease, t0: performance.now(), done });
}
const tw = (obj, to, dur, ease) => new Promise((r) => tween(obj, to, dur, ease, r));
function runTweens(now) {
  for (let i = tweens.length - 1; i >= 0; i--) {
    const t = tweens[i];
    const k = clamp((now - t.t0) / t.dur, 0, 1);
    const e = t.ease(k);
    for (const key in t.to) t.obj[key] = t.from[key] + (t.to[key] - t.from[key]) * e;
    if (k >= 1) { tweens.splice(i, 1); t.done && t.done(); }
  }
}

/* =========================================================
   World layout
   ========================================================= */
const clusters = [];
const cellMap = new Int16Array(COLS * ROWS).fill(-1);
for (let sy = 0; sy < ROWS / SLOT_Y; sy++) {
  for (let sx = 0; sx < COLS / SLOT_X; sx++) {
    const col = mod(sx * SLOT_X + (sy % 2) * 3, COLS);
    const row = sy * SLOT_Y + 1;
    const p = mod(sx + sy * 5, PROJECTS.length);
    const id = clusters.length;
    clusters.push({ id, p, col, row, cx: (col + 2) * CW, cz: (row + 1) * CH, hover: 0, hoverTarget: 0 });
    for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) cellMap[(row + r) * COLS + mod(col + c, COLS)] = id;
  }
}

/* =========================================================
   Renderer / scenes
   ========================================================= */
THREE.ColorManagement.enabled = false;
const canvas = $('#gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
renderer.setClearColor(new THREE.Color(...BG), 1);
renderer.autoClear = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 200);
camera.up.set(0, 0, -1); // lets the camera look straight down without gimbal issues

const S = { ...INTRO_FROM };
const offset = new THREE.Vector2(4, 2);
const target = offset.clone();
const vel = new THREE.Vector2();
const velS = new THREE.Vector2();     // smoothed on-screen velocity (drives the elastic warp)
const prevOff = offset.clone();
const mouse = { x: innerWidth / 2, y: innerHeight / 2, nx: 0, ny: 0, inside: false };

const shared = {
  uOffset: { value: offset },
  uWorld: { value: new THREE.Vector2(W, H) },
  uWin: { value: new THREE.Vector2(0, -2.5) },
  uCurve: { value: S.curve },
  uZc: { value: S.zc },
  uBg: { value: new THREE.Vector3(...BG) },
  uFadeX: { value: new THREE.Vector2(9, 17) },
  uFadeZ: { value: new THREE.Vector2(-8.5, -14) },
  uRedT: { value: 0 },
  uRed: { value: new THREE.Vector3(...RED) },
  uVel: { value: velS },
  uTime: { value: 0 },
  uFocusT: { value: 0 },
  uRip: { value: new THREE.Vector3(0, 0, -99) },
};
const GLSL_COMMON = /* glsl */ `
  uniform vec2 uOffset, uWorld, uWin, uFadeX, uFadeZ, uVel;
  uniform float uCurve, uZc, uRedT, uTime, uFocusT;
  uniform vec3 uRed, uRip;
  float bend(vec2 p){ float dx = p.x; float dz = p.y - uZc; return -uCurve * (dx*dx + dz*dz*0.62); }
  // elastic sheet: the far parts of the field trail behind fast pans
  vec2 warp(vec2 p){ float r = length(p * vec2(0.8, 1.0)); return p - uVel * r * 0.55; }
  float edgeFade(vec2 p){
    return (1.0 - smoothstep(uFadeX.x, uFadeX.y, abs(p.x))) * (1.0 - smoothstep(uFadeZ.x, uFadeZ.y, p.y)) * (1.0 - smoothstep(9.0, 12.0, p.y));
  }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  // expanding ring from the last clicked cluster (world units, wrapped)
  float ripple(vec2 world, float width){
    float rt = uTime - uRip.z;
    if (rt < 0.0 || rt > 1.6) return 0.0;
    vec2 d = mod(world - uRip.xy + uWorld * 0.5, uWorld) - uWorld * 0.5;
    float rr = length(d * vec2(1.0, 1.25));
    return smoothstep(width, 0.0, abs(rr - rt * 7.0)) * (1.0 - rt / 1.6);
  }
`;
function bendJS(x, z) { const dz = z - S.zc; return -S.curve * (x * x + dz * dz * 0.62); }

/* ---------- grid lines ---------- */
const gridMat = new THREE.ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: {
    ...shared,
    uCell: { value: new THREE.Vector2(CW, CH) },
    uGridN: { value: new THREE.Vector2(COLS, ROWS) },
    uHC: { value: new THREE.Vector2(-99, -99) },
    uHCT: { value: 0 },
    uHR: { value: new THREE.Vector4(-99, -99, 4, 2) },
    uHRT: { value: 0 },
    uAlpha: { value: 0 },
  },
  vertexShader: GLSL_COMMON + /* glsl */ `
    varying vec2 vP;
    void main(){
      vec2 p = vec2(position.x, -position.y) + vec2(0.0, -3.0);
      vP = p;
      vec2 q = warp(p);
      gl_Position = projectionMatrix * modelViewMatrix * vec4(q.x, bend(p), q.y, 1.0);
    }`,
  fragmentShader: GLSL_COMMON + /* glsl */ `
    uniform vec2 uCell, uGridN, uHC; uniform float uHCT, uAlpha, uHRT; uniform vec4 uHR;
    varying vec2 vP;
    void main(){
      vec2 w = (vP + uOffset) / uCell;
      vec2 fw = fwidth(w);
      vec2 g = abs(fract(w - 0.5) - 0.5) / max(fw, 1e-4);
      float lx = 1.0 - min(g.x, 1.0), ly = 1.0 - min(g.y, 1.0);
      float line = max(lx, ly);
      vec2 cell = mod(floor(w), uGridN);
      float onCX = 1.0 - step(0.5, abs(cell.x - uHC.x));
      float onCY = 1.0 - step(0.5, abs(cell.y - uHC.y));
      float isH = onCX * onCY * uHCT;
      float cross = max(onCX, onCY) * uHCT * 0.35;
      float sg = step(0.62, hash(floor(w) + vec2(lx > ly ? 0.5 : 0.0, 0.0)));
      float redAmt = uRedT * (0.45 + 0.55 * sg);

      // corner brackets around the hovered cluster (they close in as uHRT -> 1)
      vec2 lc = mod(w - uHR.xy + uGridN * 0.5, uGridN) - uGridN * 0.5;
      vec2 q = lc - uHR.zw * 0.5;
      vec2 hs = uHR.zw * 0.5 + 0.16 + (1.0 - uHRT) * 0.45;
      float L = 0.42;
      float vE = 1.0 - smoothstep(fw.x * 0.6, fw.x * 1.7, abs(abs(q.x) - hs.x));
      float hE = 1.0 - smoothstep(fw.y * 0.6, fw.y * 1.7, abs(abs(q.y) - hs.y));
      float inY = step(abs(q.y), hs.y + fw.y) * step(hs.y - L, abs(q.y));
      float inX = step(abs(q.x), hs.x + fw.x) * step(hs.x - L, abs(q.x));
      float br = max(vE * inY, hE * inX) * uHRT;

      float ring = ripple(vP + uOffset, 0.45);
      vec3 col = mix(vec3(0.953, 0.925, 0.824), uRed, clamp(max(max(isH, cross), max(redAmt, ring)), 0.0, 1.0));
      float a = line * mix(0.12, 0.9, max(isH, cross * 0.6)) + isH * 0.045;
      a = max(a, line * uRedT * mix(0.22, 0.75, sg));
      a = max(a, line * ring);
      float ef = edgeFade(vP) * uAlpha;
      a *= ef * (1.0 - 0.92 * uFocusT);
      col = mix(col, uRed, br);
      a = max(a, br * 0.95 * ef);
      gl_FragColor = vec4(col, a);
    }`,
});
const gridMesh = new THREE.Mesh(new THREE.PlaneGeometry(64, 44, 256, 176), gridMat);
gridMesh.frustumCulled = false;
scene.add(gridMesh);

/* ---------- tiles ---------- */
const N = clusters.length * POS.length;
const aCC = new Float32Array(N * 2), aOff = new Float32Array(N * 2), aSize = new Float32Array(N * 2), aUv = new Float32Array(N * 4);
const aCluster = new Float32Array(N), aDelay = new Float32Array(N), aHover = new Float32Array(N), aSwap = new Float32Array(N);
const swapState = [];
{
  let i = 0;
  for (const cl of clusters) {
    POS.forEach((ps) => {
      aCC[i * 2] = cl.cx; aCC[i * 2 + 1] = cl.cz;
      aOff[i * 2] = ps.dx * CW; aOff[i * 2 + 1] = ps.dz * CH;
      aSize[i * 2] = ps.w * CW - GAP; aSize[i * 2 + 1] = CH - GAP;
      aUv[i * 4] = (ps.ax * U) / ATLAS_W;
      aUv[i * 4 + 1] = 1 - ((cl.p + 1) * V) / ATLAS_H;
      aUv[i * 4 + 2] = (ps.w * U) / ATLAS_W;
      aUv[i * 4 + 3] = V / ATLAS_H;
      aCluster[i] = cl.id;
      const dx = mod(cl.cx - offset.x + W / 2, W) - W / 2 + aOff[i * 2];
      const dz = mod(cl.cz - offset.y + 2.5 + H / 2, H) - H / 2 - 2.5 + aOff[i * 2 + 1];
      aDelay[i] = Math.hypot(dx, dz * 1.2) * 0.06 + Math.random() * 0.35;
      swapState.push({ cur: 0, target: 0, next: 4 + Math.random() * 8 });
      i++;
    });
  }
}
const base = new THREE.PlaneGeometry(1, 1, 8, 4);
const tileGeo = new THREE.InstancedBufferGeometry();
tileGeo.index = base.index;
tileGeo.setAttribute('position', base.attributes.position);
tileGeo.setAttribute('uv', base.attributes.uv);
tileGeo.setAttribute('aCC', new THREE.InstancedBufferAttribute(aCC, 2));
tileGeo.setAttribute('aOff', new THREE.InstancedBufferAttribute(aOff, 2));
tileGeo.setAttribute('aSize', new THREE.InstancedBufferAttribute(aSize, 2));
tileGeo.setAttribute('aUv', new THREE.InstancedBufferAttribute(aUv, 4));
tileGeo.setAttribute('aCluster', new THREE.InstancedBufferAttribute(aCluster, 1));
tileGeo.setAttribute('aDelay', new THREE.InstancedBufferAttribute(aDelay, 1));
const hoverAttr = new THREE.InstancedBufferAttribute(aHover, 1).setUsage(THREE.DynamicDrawUsage);
const swapAttr = new THREE.InstancedBufferAttribute(aSwap, 1).setUsage(THREE.DynamicDrawUsage);
tileGeo.setAttribute('aHover', hoverAttr);
tileGeo.setAttribute('aSwap', swapAttr);
tileGeo.instanceCount = N;

function makeAtlas() {
  const c = document.createElement('canvas');
  c.width = ATLAS_W; c.height = ATLAS_H;
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return { canvas: c, tex: t };
}
const atlases = [makeAtlas(), makeAtlas()];

const tileMat = new THREE.ShaderMaterial({
  uniforms: {
    ...shared,
    uAtlasA: { value: atlases[0].tex },
    uAtlasB: { value: atlases[1].tex },
    uIntro: { value: 0 },
    uHoverAny: { value: 0 },
    uFocus: { value: -1 },
    uFocusHide: { value: 0 },
    uRadius: { value: RADIUS },
  },
  vertexShader: GLSL_COMMON + /* glsl */ `
    attribute vec2 aCC, aOff, aSize; attribute vec4 aUv; attribute float aCluster, aDelay, aHover, aSwap;
    uniform float uIntro, uHoverAny, uFocus, uFocusHide;
    varying vec2 vUv, vLocal, vSize; varying float vFade, vShade, vSwap, vBump;
    void main(){
      vec2 cc = mod(aCC - uOffset - uWin + uWorld * 0.5, uWorld) - uWorld * 0.5 + uWin;
      float t = clamp((uIntro - aDelay) / 0.7, 0.0, 1.0);
      float e = t * t * (3.0 - 2.0 * t);
      float h = aHover;
      float isF = 1.0 - step(0.5, abs(aCluster - uFocus));
      vec2 local = position.xy * aSize * (1.0 + h * 0.02);
      vec2 p = cc + aOff * (1.0 + h * 0.03) + vec2(local.x, -local.y);
      float bump = ripple(cc + aOff + uOffset, 0.9);
      float y = bend(p) + 0.004 + h * 0.07 + bump * 0.12;
      vec2 q = warp(p);
      vFade = edgeFade(p) * e * mix(1.0, isF, uFocusT) * (1.0 - isF * uFocusHide);
      vShade = (1.0 - 0.28 * uHoverAny * (1.0 - h)) * (1.0 + bump * 0.22);
      vLocal = position.xy; vSize = aSize; vSwap = aSwap; vBump = bump;
      vUv = aUv.xy + uv * aUv.zw;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(q.x, y, q.y, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D uAtlasA, uAtlasB; uniform vec3 uBg, uRed; uniform float uRadius, uRedT;
    varying vec2 vUv, vLocal, vSize; varying float vFade, vShade, vSwap, vBump;
    void main(){
      vec2 q = abs(vLocal) * vSize - (vSize * 0.5 - uRadius);
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uRadius;
      if (d > 0.0) discard;
      // diagonal wipe between the two artwork sets, with a thin light seam on the front
      float k = vLocal.x * 0.7 - vLocal.y * 0.3 + 0.5;
      float f = vSwap * 1.16 - k;
      float s = smoothstep(0.0, 0.14, f);
      float seam = (1.0 - smoothstep(0.0, 0.05, abs(f - 0.07))) * step(0.001, vSwap) * step(vSwap, 0.999);
      vec3 c = mix(texture2D(uAtlasA, vUv).rgb, texture2D(uAtlasB, vUv).rgb, s);
      c = c * vShade + seam * 0.2;
      float edge = smoothstep(-0.03, -0.006, d);
      c = mix(c, uRed, edge * max(uRedT * 0.9, vBump * 0.7));
      gl_FragColor = vec4(mix(uBg, c, vFade), 1.0);
    }`,
});
const tiles = new THREE.Mesh(tileGeo, tileMat);
tiles.frustumCulled = false;
tiles.renderOrder = 1;
scene.add(tiles);

function paintAtlases() {
  SETS.forEach((set, si) => {
    const ctx = atlases[si].canvas.getContext('2d');
    PROJECTS.forEach((p, pi) => {
      POS.forEach((ps, k) => {
        ctx.save();
        ctx.translate(ps.ax * U, pi * V);
        ctx.beginPath(); ctx.rect(0, 0, ps.w * U, V); ctx.clip();
        drawTile(ctx, ps.w * U, V, p, set.variants[k], set.seed);
        ctx.restore();
      });
    });
    atlases[si].tex.needsUpdate = true;
  });
}

/* =========================================================
   Intro globe (separate ortho scene in pixel units)
   ========================================================= */
const introScene = new THREE.Scene();
const introCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -5000, 5000);
const sphereMat = new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
  uniforms: { uTime: { value: 0 }, uAlpha: { value: 0 }, uColor: { value: 0 }, uWarm: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv; varying float vFacing;
    void main(){
      vUv = uv;
      vFacing = normalize(normalMatrix * normal).z;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uAlpha, uColor, uWarm;
    varying vec2 vUv; varying float vFacing;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main(){
      vec2 g = vUv * vec2(56.0, 26.0);
      vec2 fw = fwidth(g);
      vec2 dd = abs(fract(g - 0.5) - 0.5) / max(fw, 1e-4);
      float line = 1.0 - min(min(dd.x, dd.y), 1.0);
      float node = (1.0 - min(dd.x * 0.5, 1.0)) * (1.0 - min(dd.y * 0.5, 1.0));
      vec2 cell = floor(g);
      float ph = (1.0 - vUv.y) * 3.2 - uTime * 0.9;
      float bi = mod(floor(ph), 4.0);
      vec3 c0 = vec3(0.28, 0.2, 1.0), c1 = vec3(0.68, 0.24, 1.0), c2 = vec3(0.24, 0.88, 0.42), c3 = vec3(1.0, 0.24, 0.2);
      vec3 band = bi < 0.5 ? c0 : bi < 1.5 ? c1 : bi < 2.5 ? c2 : c3;
      float patchA = step(0.42, hash(floor(cell / vec2(4.0, 2.0)) + floor(uTime * 2.2)));
      float lit = uColor * patchA * smoothstep(0.0, 0.25, fract(ph)) * smoothstep(1.0, 0.7, fract(ph));
      vec3 gray = vec3(0.56, 0.53, 0.49);
      vec3 warm = mix(vec3(1.0, 0.33, 0.22), vec3(1.0, 0.55, 0.38), hash(cell));
      vec3 col = mix(gray, band, lit);
      col = mix(col, warm, uWarm);
      float front = gl_FrontFacing ? 1.0 : 0.22;
      float rim = mix(0.55, 1.0, abs(vFacing));
      float a = line * mix(0.2, 0.95, max(lit, uWarm * 0.75)) * front * rim;
      a += node * (0.35 + lit) * front;                        // glowing intersections
      float fres = pow(1.0 - abs(vFacing), 3.0) * (gl_FrontFacing ? 1.0 : 0.0);
      a += fres * 0.16;                                          // soft atmosphere on the rim
      col = mix(col, mix(vec3(0.5, 0.4, 1.0), warm, uWarm), fres * 0.6);
      a += (gl_FrontFacing ? 0.025 : 0.0);
      gl_FragColor = vec4(col, a * uAlpha);
    }`,
});
const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 112, 64), sphereMat);
sphere.rotation.x = 0.32;
introScene.add(sphere);

/* =========================================================
   Picking
   ========================================================= */
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function hitSurface(cx, cy) {
  ndc.set((cx / innerWidth) * 2 - 1, -(cy / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const o = ray.ray.origin, d = ray.ray.direction;
  const f = (t) => o.y + d.y * t - bendJS(o.x + d.x * t, o.z + d.z * t);
  let prev = 0; const step = 0.25;
  if (f(0) <= 0) return null;
  for (let t = step; t < 90; t += step) {
    if (f(t) <= 0) {
      let a = prev, b = t;
      for (let k = 0; k < 14; k++) { const m = (a + b) / 2; f(m) > 0 ? (a = m) : (b = m); }
      return { x: o.x + d.x * b, z: o.z + d.z * b };
    }
    prev = t;
  }
  return null;
}
function cellAt(hit) {
  const wx = hit.x + offset.x, wz = hit.z + offset.y;
  const col = mod(Math.floor(wx / CW), COLS), row = mod(Math.floor(wz / CH), ROWS);
  return { col, row, cluster: cellMap[row * COLS + col] };
}
function displayedCenter(cl) {
  return {
    x: mod(cl.cx - offset.x + W / 2, W) - W / 2,
    z: mod(cl.cz - offset.y + 2.5 + H / 2, H) - H / 2 - 2.5,
  };
}

/* =========================================================
   State
   ========================================================= */
const state = {
  ready: false, introDone: false, introT0: 0, hovered: -1, dragging: false, moved: false,
  dragStart: null, dragOffset: new THREE.Vector2(), panel: null, project: null,
  locked: false, flyP: null, pendingCluster: null, hcellT: 0, focusCluster: -1, seq: 0, labelCluster: -1,
};
const cursorEl = $('#cursor');

/* =========================================================
   Pointer / wheel controls
   ========================================================= */
const samples = [];
canvas.addEventListener('pointerdown', (e) => {
  if (state.locked || state.project || !state.introDone) return;
  if (state.panel) { go('#/'); return; }
  canvas.setPointerCapture(e.pointerId);
  state.dragging = true; state.moved = false;
  state.dragStart = { x: e.clientX, y: e.clientY, hit: hitSurface(e.clientX, e.clientY) };
  state.dragOffset.copy(target);
  vel.set(0, 0); samples.length = 0;
});
canvas.addEventListener('pointermove', (e) => {
  if (!state.dragging) return;
  if (Math.hypot(e.clientX - state.dragStart.x, e.clientY - state.dragStart.y) > (e.pointerType === 'touch' ? 10 : 6)) state.moved = true;
  const h = hitSurface(e.clientX, e.clientY);
  if (h && state.dragStart.hit) {
    const px = target.x, py = target.y;
    target.set(state.dragOffset.x + (state.dragStart.hit.x - h.x), state.dragOffset.y + (state.dragStart.hit.z - h.z));
    samples.push({ t: performance.now(), dx: target.x - px, dy: target.y - py });
    if (samples.length > 6) samples.shift();
  }
});
function endDrag() {
  if (!state.dragging) return;
  state.dragging = false;
  canvas.style.cursor = '';
  if (!state.moved) {
    // use where the finger/mouse went down: on touch screens a tap fires no pointermove,
    // so the last known mouse position can belong to an earlier tap
    const h = hitSurface(state.dragStart.x, state.dragStart.y);
    const c = h && cellAt(h);
    if (c && c.cluster >= 0) { openProject(c.cluster); return; }
  }
  const recent = samples.filter((s) => performance.now() - s.t < 90);
  if (recent.length) {
    const sx = recent.reduce((a, s) => a + s.dx, 0) / recent.length;
    const sy = recent.reduce((a, s) => a + s.dy, 0) / recent.length;
    vel.set(clamp(sx, -0.6, 0.6), clamp(sy, -0.6, 0.6));
  }
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
canvas.addEventListener('pointerleave', () => { mouse.inside = false; });

addEventListener('wheel', (e) => {
  if (state.project || state.panel || state.locked || !state.introDone) return;
  if (e.target.closest('#about, #contact, #project')) return;
  e.preventDefault();
  const k = e.deltaMode === 1 ? 0.12 : 0.0042;
  vel.x += e.deltaX * k * 0.35;
  vel.y += e.deltaY * k * 0.35;
}, { passive: false });

addEventListener('pointermove', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  mouse.nx = (e.clientX / innerWidth) * 2 - 1;
  mouse.ny = -(e.clientY / innerHeight) * 2 + 1;
  mouse.inside = e.target === canvas;
});

addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && (state.project || state.panel)) go('#/');
  if (!state.project && !state.panel && !e.target.closest('input,textarea')) {
    const k = 0.35;
    if (e.key === 'ArrowLeft') vel.x -= k;
    if (e.key === 'ArrowRight') vel.x += k;
    if (e.key === 'ArrowUp') vel.y -= k;
    if (e.key === 'ArrowDown') vel.y += k;
  }
});

/* =========================================================
   Hover on the grid: brackets, label, tile shuffle
   ========================================================= */
const hl = $('#hl');
function showLabel(id) {
  const cl = clusters[id], p = PROJECTS[cl.p];
  hl.classList.remove('show');
  $('.hl-idx', hl).textContent = String(cl.p + 1).padStart(2, '0');
  $('.hl-name', hl).textContent = p.name;
  $('.hl-meta', hl).textContent = `${p.cat} · ${p.year} — View ↗`;
  state.labelCluster = id;
  void hl.offsetWidth;
  hl.classList.add('show');
}
function hideLabel() { hl.classList.remove('show'); }

function updateHover() {
  let hovered = -1, hcell = null;
  if (state.introDone && !state.project && !state.panel && !state.locked && mouse.inside && !isTouch) {
    const h = hitSurface(mouse.x, mouse.y);
    if (h) { const c = cellAt(h); if (c.cluster >= 0) hovered = c.cluster; else hcell = c; }
  }
  if (state.dragging && state.moved) hovered = -1;
  if (hovered !== state.hovered) {
    state.hovered = hovered;
    canvas.style.cursor = hovered >= 0 ? 'pointer' : '';
    if (hovered >= 0) {
      const cl = clusters[hovered];
      gridMat.uniforms.uHR.value.set(cl.col, cl.row, 4, 2);
      showLabel(hovered);
      // quick staggered shuffle of the cluster's artwork
      const t = clock.elapsedTime, i0 = hovered * POS.length;
      for (let k = 0; k < POS.length; k++) swapState[i0 + k].next = t + 0.04 + k * 0.07;
    } else hideLabel();
    if (CONFIG.customCursor) {
      if (hovered >= 0) { const p = PROJECTS[clusters[hovered].p]; setCursor('view', `<b>${p.name}</b>${p.cat} · ${p.year}`); }
      else setCursor(null);
    }
  }
  if (state.dragging && state.moved) canvas.style.cursor = 'grabbing';
  clusters.forEach((c) => (c.hoverTarget = CONFIG.hoverLift && c.id === hovered ? 1 : 0));
  const u = gridMat.uniforms;
  if (hcell) { u.uHC.value.set(hcell.col, hcell.row); state.hcellT = 1; } else state.hcellT = 0;
  u.uHCT.value = lerp(u.uHCT.value, state.hcellT, 0.15);
  u.uHRT.value = lerp(u.uHRT.value, hovered >= 0 ? 1 : 0, hovered >= 0 ? 0.16 : 0.2);
}

const v3 = new THREE.Vector3();
function updateLabel() {
  const id = state.labelCluster;
  if (id < 0) return;
  const cl = clusters[id];
  const d = displayedCenter(cl);
  const x = d.x - 2 * CW - 0.16, z = d.z - CH - 0.16;
  v3.set(x, bendJS(x, z) + cl.hover * 0.07, z).project(camera);
  hl.style.transform = `translate3d(${((v3.x + 1) / 2) * innerWidth}px, ${((1 - v3.y) / 2) * innerHeight}px, 0)`;
}

/* =========================================================
   Cursor (optional ring/dot + the services pill in project view)
   ========================================================= */
const cRing = $('.c-ring'), cDot = $('.c-dot'), cPill = $('.c-pill'), cPillIn = $('.c-pill-in');
const cur = { rx: mouse.x, ry: mouse.y, px: mouse.x, py: mouse.y, mode: null };
function setCursor(mode, pill, marquee = false) {
  cur.mode = mode;
  cursorEl.classList.toggle('is-view', mode === 'view');
  if (pill) {
    cPillIn.innerHTML = marquee ? pill + pill : pill;
    cPill.classList.toggle('marq', marquee);
    cursorEl.classList.add('has-pill');
  } else cursorEl.classList.remove('has-pill');
}
document.addEventListener('pointerover', (e) => {
  const t = e.target;
  const isText = t.closest('input, textarea');
  const isLink = !isText && t.closest('a, button, [data-cursor="link"], .sel-list li, .ab-group h3');
  cursorEl.classList.toggle('is-text', !!isText);
  cursorEl.classList.toggle('is-link', !!isLink);
  const fig = t.closest('#project figure');
  if (fig && state.project) {
    setCursor(null, state.project.services.map((s) => `<span>${s}&nbsp;•&nbsp;</span>`).join(''), true);
  } else if (cur.mode !== 'view' && cursorEl.classList.contains('has-pill')) {
    setCursor(null);
  }
});
document.addEventListener('pointerleave', () => cursorEl.classList.add('is-hidden'));
document.addEventListener('pointerenter', () => cursorEl.classList.remove('is-hidden'));
function updateCursor() {
  cursorEl.classList.toggle('is-drag', state.dragging && state.moved);
  cur.rx = lerp(cur.rx, mouse.x, 0.2); cur.ry = lerp(cur.ry, mouse.y, 0.2);
  cur.px = lerp(cur.px, mouse.x, 0.14); cur.py = lerp(cur.py, mouse.y, 0.14);
  if (CONFIG.customCursor) {
    cDot.style.transform = `translate3d(${mouse.x}px, ${mouse.y}px, 0)`;
    cRing.style.transform = `translate3d(${cur.rx}px, ${cur.ry}px, 0)`;
  }
  const pillW = cPill.offsetWidth;
  const flip = cur.px + pillW + 40 > innerWidth ? -pillW - 36 : 0;
  cPill.style.transform = `translate3d(${cur.px + flip}px, ${cur.py}px, 0)`;
}

$$('[data-magnetic]').forEach((el) => {
  el.addEventListener('pointermove', (e) => {
    const r = el.getBoundingClientRect();
    el.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.2}px, ${(e.clientY - r.top - r.height / 2) * 0.25}px)`;
  });
  el.addEventListener('pointerleave', () => {
    el.style.transition = 'transform .6s cubic-bezier(.16,1,.3,1)';
    el.style.transform = '';
    setTimeout(() => (el.style.transition = ''), 600);
  });
});

/* Letter-roll split */
$$('.roll').forEach((el) => {
  const text = el.textContent.trim();
  el.setAttribute('aria-label', text);
  // letters are grouped per word so narrow buttons can wrap between words (never mid-word)
  let i = 0;
  const chSpan = (ch) => `<span class="ch" style="--i:${i++}" data-ch="${ch}" aria-hidden="true"><span>${ch}</span></span>`;
  el.innerHTML = text.split(' ').map((word) => `<span class="rw">${[...word].map(chSpan).join('')}</span>`).join(chSpan(' '));
});

/* =========================================================
   Header bits: mascot, ticker, coords
   ========================================================= */
const mascot = $('.mascot');
const pupils = $$('.m-pupil');
mascot.addEventListener('click', () => {
  mascot.classList.remove('say'); void mascot.offsetWidth; mascot.classList.add('say');
  const lines = ['hi!', 'drag me!', 'click a tile', 'psst… scroll', 'hire us :)'];
  $('.m-bubble').textContent = lines[(mascot._n = ((mascot._n || 0) + 1) % lines.length)];
  clearTimeout(mascot._t); mascot._t = setTimeout(() => mascot.classList.remove('say'), 1600);
});
function updateMascotEyes() {
  const r = mascot.getBoundingClientRect();
  const dx = clamp((mouse.x - (r.left + r.width / 2)) / 300, -1, 1), dy = clamp((mouse.y - (r.top + r.height / 2)) / 300, -1, 1);
  pupils.forEach((p) => p.setAttribute('transform', `translate(${dx * 2.2 - 1.3} ${dy * 2.4 + 1.6})`));
}

$$('[data-ext]').forEach((a) => a.addEventListener('click', (e) => e.preventDefault()));
$('.cta').addEventListener('click', (e) => { if (state.panel === 'contact') { e.preventDefault(); go('#/'); } });
$('.nav-link[data-route="about"]').addEventListener('click', (e) => { if (state.panel === 'about') { e.preventDefault(); go('#/'); } });

const tickerHTML = NEWS.map((n) => `<span>${n} •</span>`).join('');
$('#tk-track').innerHTML = tickerHTML + tickerHTML;

const coordL = $('#coord-l'), coordR = $('#coord-r');
function updateCoords() {
  coordL.textContent = (19.07609 - offset.y * 0.0137).toFixed(6);
  coordR.textContent = (72.877426 + offset.x * 0.0137).toFixed(6);
}

/* About services accordion */
{
  let d = 0;
  $('#ab-services').innerHTML = Object.entries(SERVICES).map(([k, list]) => `
    <div class="ab-group">
      <h3 class="lift" style="--d:${4 + d++}" role="button" tabindex="0">${k}<i>⌄</i></h3>
      <ul><div>${list.map((s, i) => `<li style="--d:${d * 4 + i}">${s}</li>`).join('')}</div></ul>
    </div>`).join('');
  $$('.ab-group h3').forEach((h) => h.addEventListener('click', () => h.parentElement.classList.toggle('closed')));
  $$('#about .ab-copy, #about .ab-title .lift').forEach((el, i) => el.style.setProperty('--d', i));
  $$('#contact .lift').forEach((el, i) => el.style.setProperty('--d', i));
}

/* Contact form */
const budget = $('#budget');
$('.sel-btn', budget).addEventListener('click', () => budget.classList.toggle('open'));
$$('.sel-list li', budget).forEach((li) => li.addEventListener('click', () => {
  budget.dataset.value = li.dataset.v; $('.sel-val', budget).textContent = li.dataset.v;
  budget.classList.add('has'); budget.classList.remove('open', 'invalid');
}));
document.addEventListener('click', (e) => { if (!budget.contains(e.target)) budget.classList.remove('open'); });
$('#ct-form').addEventListener('submit', (e) => {
  e.preventDefault();
  let ok = true;
  $$('#ct-form [required]').forEach((inp) => {
    const bad = !inp.value.trim() || (inp.type === 'email' && !/^\S+@\S+\.\S+$/.test(inp.value));
    const f = inp.closest('.fld');
    f.classList.remove('invalid'); void f.offsetWidth;
    if (bad) { f.classList.add('invalid'); ok = false; }
  });
  if (!budget.dataset.value) { budget.classList.remove('invalid'); void budget.offsetWidth; budget.classList.add('invalid'); ok = false; }
  $('.ct-ok').textContent = ok ? 'Thanks — we’ll be in touch within two working days.' : 'Please fill in the highlighted fields.';
  if (ok) { e.target.reset(); budget.classList.remove('has'); $('.sel-val', budget).textContent = 'Budget *'; budget.dataset.value = ''; }
});

/* Contact globe (SVG) */
const globeG = $('#globe-g');
function drawGlobe(t) {
  const R = 100;
  let s = `<circle r="${R}"/>`;
  for (let i = 1; i < 6; i++) { const y = -R + (i * 2 * R) / 6; const rx = Math.sqrt(R * R - y * y); s += `<ellipse cx="0" cy="${y.toFixed(2)}" rx="${rx.toFixed(2)}" ry="${(rx * 0.12).toFixed(2)}"/>`; }
  for (let i = 0; i < 8; i++) { const a = t * 0.00025 + (i * Math.PI) / 8; s += `<ellipse rx="${Math.abs(Math.cos(a) * R).toFixed(2)}" ry="${R}"/>`; }
  globeG.innerHTML = s;
}

/* =========================================================
   Routing
   ========================================================= */
function go(hash) { if (location.hash !== hash) location.hash = hash; else route(); }
addEventListener('hashchange', route);
function route() {
  if (!state.introDone) return;
  const h = location.hash.replace(/^#/, '') || '/';
  const [, a, b] = h.split('/');
  if (a === 'about') { closeProject(); setPanel('about'); }
  else if (a === 'contact') { closeProject(); setPanel('contact'); }
  else if (a === 'work' && b) {
    setPanel(null);
    const pi = PROJECTS.findIndex((p) => p.slug === b);
    if (pi < 0) return go('#/');
    if (!state.project || state.project.slug !== b) {
      const cl = state.pendingCluster != null && clusters[state.pendingCluster].p === pi ? clusters[state.pendingCluster] : nearestCluster(pi);
      state.pendingCluster = null;
      flyToProject(cl);
    }
  } else { setPanel(null); closeProject(); }
  $$('.nav-link[data-route]').forEach((n) => n.classList.toggle('active', n.dataset.route === 'about' && a === 'about'));
}
function nearestCluster(pi) {
  let best = null, bd = Infinity;
  for (const c of clusters) if (c.p === pi) { const d = displayedCenter(c); const dd = d.x * d.x + (d.z + 1) ** 2; if (dd < bd) { bd = dd; best = c; } }
  return best;
}
function setPanel(name) {
  if (state.panel === name) return;
  state.panel = name;
  document.body.classList.toggle('about-open', name === 'about');
  document.body.classList.toggle('contact-open', name === 'contact');
  document.body.classList.toggle('panel-open', !!name);
  $('#about').setAttribute('aria-hidden', name !== 'about');
  $('#contact').setAttribute('aria-hidden', name !== 'contact');
  if (name) { setCursor(null); hideLabel(); }
}

/* =========================================================
   Project: the camera dives onto the cluster, which becomes the page
   ========================================================= */
const projEl = $('#project'), pjScroll = $('#pj-scroll'), pjCl = $('#pj-cl');
function openProject(clusterId) {
  state.pendingCluster = clusterId;
  go(`#/work/${PROJECTS[clusters[clusterId].p].slug}`);
}

// Lay the cluster's six tiles out in the DOM at exactly the proportions they have in 3D.
function layoutProject() {
  const pad = parseFloat(getComputedStyle(pjScroll).paddingLeft) || 0;
  const availW = pjScroll.clientWidth - pad * 2;
  const availH = innerHeight - headerH() - 24 - (innerWidth < 860 ? 120 : 170);
  const s = Math.max(40, Math.min(availW / 4, availH / (2 * CH)));
  pjCl.style.width = `${4 * CW * s}px`; pjCl.style.height = `${2 * CH * s}px`;
  $('#pj-strip').style.width = `${4 * CW * s}px`;
  $$('figure', pjCl).forEach((fig, k) => {
    const ps = POS[k];
    const wpx = (ps.w * CW - GAP) * s, hpx = (CH - GAP) * s;
    Object.assign(fig.style, {
      left: `${(ps.dx * CW + 2 * CW) * s - wpx / 2}px`, top: `${(ps.dz * CH + CH) * s - hpx / 2}px`,
      width: `${wpx}px`, height: `${hpx}px`, borderRadius: `${RADIUS * s}px`,
    });
  });
  return s;
}
// Camera state that puts the 3D cluster exactly on top of its DOM twin (straight down, no curvature).
function focusState() {
  const s = layoutProject();
  const r = pjCl.getBoundingClientRect();
  const w = innerWidth, h = innerHeight, o = headerH() * 0.35;
  const hgt = h / (2 * s * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  const camX = -(r.left + r.width / 2 - w / 2) / s;
  const camZ = FOCUS_Z - (r.top + r.height / 2 - h / 2 - o) / s;
  return { curve: 0, camX, camY: hgt, camZ, lookX: camX, lookZ: camZ, zc: S.zc, focusT: 1 };
}

function paintCanvas(box, p, variant, seed, aspect) {
  const dpr = Math.min(devicePixelRatio, 2);
  const r = box.getBoundingClientRect();
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(r.width * dpr));
  c.height = Math.max(2, Math.round(aspect ? c.width / aspect : r.height * dpr));
  drawTile(c.getContext('2d'), c.width, c.height, p, variant, seed);
  return c;
}

function buildProject(p, cl) {
  pjScroll.scrollTop = 0;
  document.body.classList.remove('pj-scrolled', 'pj-reading'); lastScrollTop = 0;
  const pi = PROJECTS.indexOf(p);
  // hero = the cluster itself, using the artwork currently showing on each 3D tile
  pjCl.innerHTML = '';
  const i0 = cl.id * POS.length;
  const figs = POS.map(() => {
    const fig = document.createElement('figure');
    fig.className = 'pj-tile';
    pjCl.appendChild(fig);
    return fig;
  });
  layoutProject();
  figs.forEach((fig, k) => {
    const set = SETS[swapState[i0 + k].target];
    fig.appendChild(paintCanvas(fig, p, set.variants[k], set.seed, (POS[k].w * U) / V));
  });
  $('#pj-strip-name').textContent = p.name;
  $('#pj-strip-meta').textContent = `${p.cat} — ${p.year}`;
  $('#pj-eyebrow').textContent = `Project ${String(pi + 1).padStart(2, '0')} / ${String(PROJECTS.length).padStart(2, '0')}`;
  $('#pj-title').innerHTML = p.name.split(' ').map((w, wi) =>
    `<span class="w">${[...w].map((c, i) => `<span style="--i:${wi * 6 + i}">${c}</span>`).join('')}</span>`).join(' ');
  $('#pj-desc').textContent = p.desc;
  const rows = [['Client', p.name], ['Sector', p.cat], ['Year', p.year], ['Tagline', p.tagline], ['Services', p.services.join('<br>')]];
  $('#pj-meta').innerHTML = rows.map(([k, v], i) => `<div style="--i:${i}"><dt class="mono">${k}</dt><dd>${v}</dd></div>`).join('');
  const next = PROJECTS[(pi + 1) % PROJECTS.length];
  $('#pj-next-name').textContent = next.name;
  $('#pj-next').onclick = (e) => { e.preventDefault(); go(`#/work/${next.slug}`); };
  document.documentElement.style.setProperty('--badge', p.bg);
  // gallery below the info block
  $$('#project .pj-row figure').forEach((fig) => {
    fig.classList.remove('in');
    fig.innerHTML = '';
    const inner = document.createElement('div'); inner.className = 'fig-in';
    const par = document.createElement('div'); par.className = 'fig-par';
    inner.appendChild(par); fig.appendChild(inner);
    par.appendChild(paintCanvas(par, p, +fig.dataset.v, +(fig.dataset.seed || 1)));
  });
  $$('#project .pj-row').forEach((row) => $$('figure', row).forEach((f, i) => f.style.setProperty('--d', i)));
  const thumb = $('#pj-next-thumb'); thumb.innerHTML = '';
  thumb.appendChild(paintCanvas(thumb, next, 0, 0));
  $('.pj-info').classList.remove('in');
}

let io;
function observeReveal() {
  io && io.disconnect();
  io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
  }), { root: pjScroll, threshold: 0.12 });
  $$('#project .pj-row figure, #project .pj-info').forEach((el) => io.observe(el));
}
function updateParallax() {
  const vh = innerHeight;
  $$('#project .fig-par').forEach((el) => {
    const r = el.parentElement.getBoundingClientRect();
    const c = (r.top + r.height / 2 - vh / 2) / vh;
    el.style.transform = `translate3d(0, ${(-c * r.height * 0.1).toFixed(1)}px, 0)`;
  });
}
let lastScrollTop = 0;
pjScroll.addEventListener('scroll', () => {
  const st = pjScroll.scrollTop;
  document.body.classList.toggle('pj-scrolled', st > 40);
  // phones: tuck the back badge away while reading down, bring it back on any scroll up
  if (Math.abs(st - lastScrollTop) > 6) {
    document.body.classList.toggle('pj-reading', st > lastScrollTop && st > 160);
    lastScrollTop = st;
  }
  // fallback for fast jumps that skip past the observer threshold
  if (document.body.classList.contains('project-shown')) {
    $$('#project .pj-row figure:not(.in), #project .pj-info:not(.in)').forEach((el) => {
      if (el.getBoundingClientRect().top < innerHeight * 0.92) el.classList.add('in');
    });
  }
  updateParallax();
}, { passive: true });

async function leavePage() {
  if (pjScroll.scrollTop > 2) await tw(pjScroll, { scrollTop: 0 }, Math.min(900, 300 + pjScroll.scrollTop * 0.4), easeInOut);
  if (state.focusCluster >= 0) Object.assign(S, focusState()); // re-align in case the window changed size
  tileMat.uniforms.uFocusHide.value = 0;
  document.body.classList.remove('project-shown');
  await wait(320);
}

async function flyToProject(cl) {
  const my = ++state.seq;
  const p = PROJECTS[cl.p];
  state.locked = true;
  setCursor(null); hideLabel();
  vel.set(0, 0);
  if (state.project) {
    await leavePage();
    if (my !== state.seq) return;
    await tw(S, view(), 1000, easeInOut);
    if (my !== state.seq) return;
  }
  state.project = p; state.focusCluster = cl.id;
  document.body.classList.add('project-open');
  projEl.setAttribute('aria-hidden', 'false');
  tileMat.uniforms.uFocus.value = cl.id;
  tileMat.uniforms.uFocusHide.value = 0;
  buildProject(p, cl);
  shared.uRip.value.set(cl.cx, cl.cz, clock.elapsedTime);
  const F = focusState();
  const d = displayedCenter(cl);
  const P = { x: offset.x, y: offset.y };
  state.flyP = P;
  const dur = 1600;
  tween(P, { x: offset.x + d.x, y: offset.y + (d.z - FOCUS_Z) }, dur, easeInOutQuint);
  await tw(S, F, dur, easeInOutQuint);
  if (my !== state.seq) return;
  state.flyP = null; target.copy(offset);
  document.body.classList.add('project-shown');
  requestAnimationFrame(() => { observeReveal(); updateParallax(); });
  setTimeout(() => { if (my === state.seq) tileMat.uniforms.uFocusHide.value = 1; }, 400);
}

async function closeProject() {
  if (!state.project) return;
  const my = ++state.seq;
  state.project = null; state.flyP = null; state.locked = true;
  io && io.disconnect();
  setCursor(null);
  if (document.body.classList.contains('project-shown')) await leavePage();
  if (my !== state.seq) return;
  await tw(S, view(), 1400, easeInOutQuint);
  if (my !== state.seq) return;
  state.locked = false; state.focusCluster = -1; tileMat.uniforms.uFocus.value = -1;
  target.copy(offset);
  document.body.classList.remove('project-open');
  projEl.setAttribute('aria-hidden', 'true');
}
$('#badge').addEventListener('click', () => go('#/'));

/* Next-project thumbnail that trails the cursor */
const nextEl = $('#pj-next'), thumbEl = $('#pj-next-thumb');
const nt = { x: 0, y: 0, tx: 0, ty: 0, sc: 0, on: 0, rot: 0 };
nextEl.addEventListener('pointerenter', (e) => { nt.on = 1; const r = nextEl.getBoundingClientRect(); nt.x = nt.tx = e.clientX - r.left; nt.y = nt.ty = e.clientY - r.top; });
nextEl.addEventListener('pointerleave', () => { nt.on = 0; });
nextEl.addEventListener('pointermove', (e) => { const r = nextEl.getBoundingClientRect(); nt.tx = e.clientX - r.left; nt.ty = e.clientY - r.top; });
function updateNextThumb() {
  if (!state.project) return;
  const px = nt.x;
  nt.x = lerp(nt.x, nt.tx, 0.12); nt.y = lerp(nt.y, nt.ty, 0.12);
  nt.sc = lerp(nt.sc, nt.on, 0.12);
  nt.rot = lerp(nt.rot, clamp((nt.x - px) * 0.6, -12, 12), 0.15);
  thumbEl.style.transform = `translate3d(${nt.x}px, ${nt.y}px, 0) translate(-50%, -50%) rotate(${nt.rot.toFixed(2)}deg) scale(${nt.sc.toFixed(3)})`;
}

/* =========================================================
   Floating brand logo (centre of screen during intro → header)
   ========================================================= */
const brand = $('#brand');
function headerH() { return $('#hdr').offsetHeight; }
function placeBrand(yPx) { brand.style.transform = `translate(-50%, ${yPx}px) translateY(-50%)`; }

/* =========================================================
   Intro timeline (seconds)
   ========================================================= */
const T = {
  logoIn: [0.0, 0.45], logoUp: [0.25, 1.05], sweep: [0.55, 2.0], warmIn: [1.85, 2.15], warmPos: [2.05, 3.0], dock: [2.3, 2.85],
  sphIn: [0.1, 0.5], sphGrow: [0.12, 0.8], color: [0.45, 0.85], colorOut: [1.9, 2.2], warm: [1.9, 2.25],
  expand: [1.95, 2.7], sphOut: [2.45, 2.8], header: 1.7, field: [2.3, 2.85], camStart: 2.3, red: [3.2, 4.3], tiles: 2.75, done: 4.6,
};
let camStarted = false, headerShown = false;
function introUpdate(t) {
  const w = innerWidth, h = innerHeight, hh = headerH();

  // brand: focus-pull (blur → sharp) and tracking tightening, then rise and dock
  const yStart = h * 0.5, yUp = h * 0.335, yDock = hh / 2;
  let y = lerp(yStart, yUp, easeInOut(seg(t, ...T.logoUp)));
  y = lerp(y, yDock, easeInOut(seg(t, ...T.dock)));
  placeBrand(y);
  brand.style.setProperty('--bo', (0.38 + 0.62 * seg(t, 0.5, 0.9)) * easeOut(seg(t, ...T.logoIn)));
  brand.style.setProperty('--bl', `${((1 - easeOut(seg(t, 0, 0.8))) * 12).toFixed(2)}px`);
  brand.style.setProperty('--ls', `${((1 - easeOut(seg(t, 0, 1.1))) * 0.32).toFixed(3)}em`);
  brand.style.setProperty('--gp', `${100 - 100 * easeInOut(seg(t, ...T.sweep))}%`);
  brand.style.setProperty('--wo', seg(t, ...T.warmIn));
  brand.style.setProperty('--wp', `${100 * easeInOut(seg(t, ...T.warmPos))}%`);

  if (!headerShown && t >= T.header) { headerShown = true; document.body.classList.add('intro'); }

  // globe
  const r0 = h * 0.04, r1 = h * 0.155, r2 = h * 0.168, rBig = Math.max(w, h) * 1.7;
  let r = lerp(r0, r1, easeOut(seg(t, ...T.sphGrow)));
  r = lerp(r, r2, seg(t, T.sphGrow[1], T.expand[0]));
  const ex = easeIn(seg(t, ...T.expand));
  r = lerp(r, rBig, ex);
  const cyBefore = lerp(h * 0.585, h * 0.555, easeOut(seg(t, ...T.sphGrow)));
  const top = lerp(cyBefore - r2, h * 0.17, easeInOut(seg(t, ...T.expand)));
  const cy = ex > 0 ? top + r : cyBefore;
  introCam.left = -w / 2; introCam.right = w / 2; introCam.top = h / 2; introCam.bottom = -h / 2;
  introCam.updateProjectionMatrix();
  sphere.position.set(0, h / 2 - cy, 0);
  sphere.scale.setScalar(r);
  sphere.rotation.y = t * 0.45;
  sphere.rotation.x = lerp(0.32, 0.9, ex);
  const su = sphereMat.uniforms;
  su.uTime.value = t;
  su.uAlpha.value = easeOut(seg(t, ...T.sphIn)) * (1 - seg(t, ...T.sphOut));
  su.uColor.value = seg(t, ...T.color) * (1 - seg(t, ...T.colorOut));
  su.uWarm.value = seg(t, ...T.warm);

  // field takes over
  gridMat.uniforms.uAlpha.value = easeOut(seg(t, ...T.field));
  if (!camStarted && t >= T.camStart) { camStarted = true; tween(S, view(), 2600, easeOut); }
  shared.uRedT.value = t < T.red[0] ? seg(t, T.field[0], T.field[1]) : 1 - easeInOut(seg(t, ...T.red));
  tileMat.uniforms.uIntro.value = Math.max(0, (t - T.tiles) * 1.15);
}

/* =========================================================
   Resize
   ========================================================= */
function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w / h < 1 ? 58 : 36;
  camera.updateProjectionMatrix();
  camera.setViewOffset(w, h, 0, -headerH() * 0.35, w, h);
  if (state.introDone) placeBrand(headerH() / 2);
  if (state.project && !state.flyP) { Object.assign(S, focusState()); updateParallax(); }
  // rotating a phone swaps between the portrait and landscape grid cameras
  const tall = w / h < 1;
  if (tall !== lastTall) {
    lastTall = tall;
    if (state.introDone && !state.project && !state.locked && !state.flyP) tween(S, view(), 700, easeOut);
  }
}
let lastTall = innerWidth / innerHeight < 1;
addEventListener('resize', resize);

/* =========================================================
   Loop
   ========================================================= */
const clock = new THREE.Clock();
const camLook = new THREE.Vector3();
const camPar = { x: 0, y: 0 };
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.elapsedTime;
  runTweens(now);

  let introT = Infinity;
  if (!state.introDone && state.ready) {
    introT = (now - state.introT0) / 1000;
    introUpdate(introT);
    if (introT >= T.done) {
      state.introDone = true;
      shared.uRedT.value = 0;
      placeBrand(headerH() / 2);
      brand.style.setProperty('--bl', '0px'); brand.style.setProperty('--ls', '0em');
      brand.classList.add('docked');
      route();
    }
  }

  // --- panning ---
  if (state.flyP) {
    offset.set(state.flyP.x, state.flyP.y); target.copy(offset);
  } else if (!state.locked) {
    if (!state.dragging) {
      target.add(vel);
      vel.multiplyScalar(Math.pow(0.9, dt * 60));
      if (!state.panel && state.ready) {
        target.x += 0.0006 * dt * 60;
        target.y += 0.0009 * dt * 60;
        if (mouse.inside && state.introDone && !isTouch) {
          const dz = 0.22;
          const f = (n) => (Math.abs(n) < dz ? 0 : Math.sign(n) * Math.pow((Math.abs(n) - dz) / (1 - dz), 2));
          target.x += f(mouse.nx) * 0.02 * dt * 60;
          target.y -= f(mouse.ny) * 0.02 * dt * 60;
        }
      }
    }
    offset.lerp(target, state.dragging ? 0.3 : 0.085);
  }
  const live = !state.flyP && !state.project && !state.locked ? 1 : 0;
  velS.x = lerp(velS.x, clamp(offset.x - prevOff.x, -0.3, 0.3) * live, 0.12);
  velS.y = lerp(velS.y, clamp(offset.y - prevOff.y, -0.3, 0.3) * live, 0.12);
  prevOff.copy(offset);

  // --- camera (parallax + a little lead and roll in the direction of travel) ---
  const parOn = state.introDone && !state.project && !state.locked && !isTouch ? 1 : 0;
  const pr = parOn ? 0.04 : 0.09;
  camPar.x = lerp(camPar.x, mouse.nx * 0.45 * parOn, pr);
  camPar.y = lerp(camPar.y, mouse.ny * 0.25 * parOn, pr);
  camera.up.set(clamp(-velS.x * 0.5, -0.05, 0.05), 0, -1).normalize();
  camera.position.set(S.camX + camPar.x, S.camY + camPar.y, S.camZ);
  camLook.set(S.lookX + camPar.x * 0.3 + velS.x * 3, 0, S.lookZ + velS.y * 2);
  camera.lookAt(camLook);
  shared.uCurve.value = S.curve;
  shared.uZc.value = S.zc;
  shared.uFocusT.value = S.focusT;
  shared.uTime.value = time;

  // --- hover + image cycling ---
  updateHover();
  let any = 0;
  for (const c of clusters) {
    c.hover = lerp(c.hover, c.hoverTarget, c.hoverTarget > c.hover ? 0.14 : 0.1);
    if (c.hover < 0.001) c.hover = 0;
    any = Math.max(any, c.hover);
    const i0 = c.id * POS.length;
    for (let k = 0; k < POS.length; k++) aHover[i0 + k] = c.hover;
  }
  hoverAttr.needsUpdate = true;
  tileMat.uniforms.uHoverAny.value = any;
  updateLabel();
  if (state.introDone) {
    for (let i = 0; i < N; i++) {
      const s = swapState[i];
      const frozen = state.focusCluster >= 0 && aCluster[i] === state.focusCluster;
      if (!frozen && time > s.next) { s.target = 1 - s.target; s.next = time + 3.5 + Math.random() * 7; }
      s.cur = clamp(s.cur + Math.sign(s.target - s.cur) * dt / 0.8, 0, 1);
      aSwap[i] = s.cur;
    }
    swapAttr.needsUpdate = true;
  } else for (const s of swapState) s.next = time + 2 + Math.random() * 8;

  updateCursor();
  updateNextThumb();
  updateMascotEyes();
  updateCoords();
  if (state.panel === 'contact') drawGlobe(now);

  renderer.clear();
  renderer.render(scene, camera);
  if (!state.introDone && introT < T.sphOut[1] + 0.1) renderer.render(introScene, introCam);
}

/* =========================================================
   Boot
   ========================================================= */
async function boot() {
  resize();
  placeBrand(innerHeight * 0.5);
  brand.style.setProperty('--bo', 0);
  requestAnimationFrame(frame);
  await loadFonts();
  paintAtlases();
  drawGlobe(0);
  renderer.compile(scene, camera);
  renderer.compile(introScene, introCam);
  await wait(150);
  state.ready = true;
  state.introT0 = performance.now();
  document.body.classList.remove('is-loading');
}
boot();
