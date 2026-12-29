// 랜더스필드 3D 둘러보기 — Blender 실측 모델(glb) + 자유 카메라(비행·걷기) + 좌석 시점
// 좌표: Blender(m) (x, y, z) = (중견수 쪽, 3루 쪽, 위)  →  three (x, z, −y).  glb는 cm라 root를 0.01배.
import * as THREE from 'three';
import { createLandy } from './landy.js?v=2';
import { makeSeats } from './seat-lod.js?v=2';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { computeBoundsTree } from 'three-mesh-bvh';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;

const DEG = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const detail = params.get('detail');
const touchDevice = matchMedia('(pointer: coarse)').matches
  || navigator.userAgentData?.mobile || /Android|iPad|iPhone|iPod/.test(navigator.userAgent);
const lite = detail === 'lite' || (detail !== 'full' && touchDevice);
const switchDetail = () => {
  const url = new URL(location.href);
  url.searchParams.set('detail', lite ? 'full' : 'lite');
  location.assign(url);
};
const fromBlender = (x, y, z) => new THREE.Vector3(x, z, -y);
const fromUE = (x, y, z) => new THREE.Vector3(x / 100, z / 100, y / 100);
// 인천SSG랜더스필드 실제 지리 좌표 및 방위 (구글 지도 Zoom 19 위성사진 · specs.md 1장 검증)
const STADIUM_LAT = 37.437226;     // 홈플레이트 위도 (북위 °)
const STADIUM_LON = 126.693239;    // 홈플레이트 경도 (동경 °)
const STADIUM_TZ = 9;              // 한국표준시 KST (UTC+9, 기준 경선 135°E)
const FIELD_AZIMUTH = 174.1;       // 홈→중견수(+X) 진북 기준 시계방향 방위각 (거의 정남 · 3루 84.1° 동 · 1루 264.1° 서)

// 시점: Blender 좌표(m)·yaw(+X에서 3루 쪽으로 돈 각, 도)·pitch(위 +) 또는 좌석
const PRESETS = [
  { name: '전경', pos: [-150, 0, 110], yaw: 0, pitch: -28 },
  { name: '드론 · 중견수 뒤', pos: [164.84, -1.24, 91.64], yaw: 179.54, pitch: -23.48 },
  { name: '드론 · 3루 외야', pos: [79.85, 120.83, 46.55], yaw: -105.55, pitch: -18.42 },
  { name: '포수 시점', pos: [-1.3, 0, 1.15], yaw: 0, pitch: -1 },
  { name: '마운드', pos: [18.44, 0, 1.9], yaw: 180, pitch: -3 },
  { name: '중견수 앞', pos: [105, 0, 1.7], yaw: 180, pitch: 0 },
  { name: '라이브존 V3', seat: ['V3', 'C'] },
  { name: '1루 응원석 3B', seat: ['3B', 'H'] },
  { name: '4층 홈 뒤 410B', seat: ['410B', 'J'] },
  { name: '외야 좌익 110B', seat: ['110B', 'E'] },
  { name: '그린존 · 크리스피크림', pos: [132.0, 63.2, 13.36], yaw: -66, pitch: 3 },
  { name: '빅보드 밑 · 가챠/만두', pos: [147.86, 19.2, 13.11], yaw: 58, pitch: -2 },
  { name: '외야 7 GATE · 자담', pos: [144.76, -14.4, 13.11], yaw: 44, pitch: -2 },
  { name: '우익 푸드코트 · 26번', pos: [68.0, -28.0, 21.0], yaw: -48, pitch: -8 },
  { name: '1루 2층 스타벅스', pos: [20.5, -93.16, 14.75], yaw: -123.4, pitch: 0.7 },
  { name: '4층 게이트 · 보조계단', pos: [-20.08, 24.1, 27.5], yaw: 117.6, pitch: -15.6 },
];

// 전경 6구역 바로가기 버튼: 3D 앵커(Blender m) + 화면 미세 보정(px) + 클릭 시 가까이 비추는 목표 시점
const OVERVIEW_ZONES = [
  { name: '3루 외야', anchor: [110, 62, 16], ox: 0, oy: 0, pos: [52, 16, 20], yaw: 42, pitch: -12 },
  { name: '1루 외야', anchor: [110, -62, 16], ox: 0, oy: 0, pos: [52, -16, 20], yaw: -42, pitch: -12 },
  { name: '3루 내야', anchor: [34, 58, 14], ox: 0, oy: 0, pos: [38, -12, 22], yaw: 94, pitch: -14 },
  { name: '1루 내야', anchor: [34, -58, 14], ox: 0, oy: 0, pos: [38, 12, 22], yaw: -94, pitch: -14 },
  { name: '중앙 상단', anchor: [-38, 0, 36], ox: 0, oy: -28, pos: [32, 0, 28], yaw: 180, pitch: -5 },
  { name: '중앙 하단', anchor: [-12, 0, 8], ox: 0, oy: 20, pos: [28, 0, 14], yaw: 180, pitch: -8 },
];

const OVERVIEW_GATES = [
  { name: 'GATE 1 (도드람)', anchor: [-24.8, -71.4, 17], ox: 0, oy: 20,
    pos: [-7.87, -106.417, 9.34], yaw: 146.3, pitch: 14.27 },
  { name: 'GATE 5', anchor: [-21.3, 65.8, 16.9], ox: 0, oy: 20,
    pos: [-33.799, 88.884, 13.12], yaw: -61.5, pitch: 8.3 },
  { name: '스카이박스 게이트', anchor: [-69, 0, 11], ox: 0, oy: 0,
    pos: [-75.19, 0, 9.565], yaw: 0, pitch: -0.209 },
];

// ---------- 렌더러·장면 ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({
  canvas, antialias: !lite, logarithmicDepthBuffer: true,
  powerPreference: lite ? 'default' : 'high-performance',
});
// 캔버스 크기는 CSS(화면 전체)가 정하고, 그리는 해상도만 맞춘다 — 인라인 px 크기를 박으면
// 휴대폰을 돌릴 때 옛 크기가 남아 화면이 늘어나거나 iOS가 확대된 채로 남는다 (fitView 참고)
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;   // 정적인 장면: 조명이나 화질이 바뀔 때 그림자를 다시 그린다

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 6000);
camera.rotation.order = 'YXZ';

// 하늘: 해 높이에 따라 낮·노을·박명·밤으로 바뀌는 그라데이션 + 해 둘레 빛
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, zenith: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() },
    sunDisc: { value: 1.0 }, sunGlow: { value: 1.0 },
  },
  vertexShader: `varying vec3 vDir;
    void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vDir = wp.xyz - cameraPosition;
      gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w; }`,
  fragmentShader: `uniform vec3 sunDir, zenith, horizon, sunColor; uniform float sunDisc, sunGlow; varying vec3 vDir;
    void main() { vec3 d = normalize(vDir); float h = d.y;
      vec3 col = h > 0.0 ? mix(horizon, zenith, pow(h, 0.5)) : horizon;
      float s = max(dot(d, sunDir), 0.0);
      col += sunColor * (pow(s, 1500.0) * 30.0 * sunDisc + pow(s, 16.0) * 0.35 * sunGlow + pow(s, 3.0) * 0.08 * sunGlow);
      gl_FragColor = vec4(col, 1.0);
      #include <colorspace_fragment>
    }`,
  side: THREE.BackSide, depthWrite: false, toneMapped: false,
});
const sky = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), skyMat);
sky.scale.setScalar(5000);
sky.frustumCulled = false;
scene.add(sky);

// 환경광: 같은 하늘을 작은 장면에서 PMREM으로 굽는다
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envSky = new THREE.Mesh(sky.geometry, skyMat);
envSky.scale.setScalar(50);
envScene.add(envSky);
let envRT = null;
scene.environmentIntensity = 0.9;

const sun = new THREE.DirectionalLight(0xfff3e2, 2.8);
sun.castShadow = true;
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.05;
scene.add(sun, sun.target);
const hemi = new THREE.HemisphereLight(0xcfe0ff, 0x6b5a48, 0.2);
scene.add(hemi);

// 경기 조명 (v106): 지붕 앞 끝 LED 투광등 28묶음 208개 + 조명탑 2개 × 100개 (2021 진우엘텍 LED, 총 308개).
//   manifest.lamps.groups(Blender m)에서 자리를 받아 스포트라이트(지붕 3·탑 2)와 빛 번짐을 둔다. 저녁부터 자동으로 켜짐(자동·켜기·끄기).
const gameLights = { mode: 'auto', level: 0, spots: [], glows: [], mats: [], warmMats: [], patches: [] };
const WARM_COL = 0xffa04a;   // v107: 지붕 밑 주황 조명 (4층 뒤 벽 위 업라이트)
const PATCH_K = 1.0;          // 막에 비친 주황 빛 세기 (사진 o90 대조)
const LIGHT_COL = 0xf4f7ff;   // LED 5700 K 쯤
function makeGlowTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(252,253,255,0.95)'); gr.addColorStop(0.42, 'rgba(230,238,255,0.35)');
  gr.addColorStop(0.7, 'rgba(215,228,255,0.08)'); gr.addColorStop(1, 'rgba(210,225,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function addSpot(pos, dir, maxI, angle) {
  const l = new THREE.SpotLight(LIGHT_COL, 0, 0, angle, 0.55, 0);   // 거리 감쇠 없음 (방향광처럼 밝기 고정, 원뿔 밖은 어둠)
  l.position.copy(pos);
  const t = dir.y < -0.05 ? pos.clone().addScaledVector(dir, -pos.y / dir.y) : pos.clone().addScaledVector(dir, 100);   // 땅에 닿는 곳
  l.target.position.copy(t);
  scene.add(l, l.target);
  gameLights.spots.push({ light: l, maxI });
}
function makePatchTex() {   // v107: 막 아랫면에 비친 주황 빛 — 가운데 진하고 가장자리로 옅어지는 타원
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'); const gr = g.createRadialGradient(64, 70, 0, 64, 70, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.8)'); gr.addColorStop(0.7, 'rgba(255,255,255,0.28)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function addUplight(g, tex, ptex) {   // v107: 등 빛 번짐(작은 주황 점) + 빛 받는 막 아랫면 격자
  const p = fromBlender(...g.p), d = fromBlender(...g.d).normalize();
  const sm = new THREE.SpriteMaterial({ map: tex, color: WARM_COL, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const sp = new THREE.Sprite(sm);
  sp.position.copy(p).addScaledVector(d, 0.35); sp.scale.set(2.2, 2.2, 1); sp.visible = false; sp.renderOrder = 5;
  scene.add(sp);
  gameLights.glows.push({ sprite: sp, d, base: 0.9 });
  if (!g.g) return;
  const { nx, ny, pts } = g.g;
  const pos = new Float32Array(nx * ny * 3), uv = new Float32Array(nx * ny * 2), idx = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = j * nx + i, v = fromBlender(pts[3 * k], pts[3 * k + 1], pts[3 * k + 2]);
    pos.set([v.x, v.y, v.z], 3 * k); uv.set([i / (nx - 1), j / (ny - 1)], 2 * k);
    if (i < nx - 1 && j < ny - 1) idx.push(k, k + 1, k + nx, k + 1, k + nx + 1, k + nx);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); geo.setIndex(idx);
  const pm = new THREE.MeshBasicMaterial({ map: ptex, color: new THREE.Color().setRGB(1.5, 0.36, 0.06), transparent: true, opacity: 0, depthWrite: false,
    side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false, toneMapped: false });   // 톤 매핑 밖: 노란빛으로 바래지 않게 (사진 o90 진한 주황)
  const mesh = new THREE.Mesh(geo, pm);
  mesh.visible = false; mesh.renderOrder = 4; mesh.frustumCulled = true; geo.computeBoundingSphere();
  scene.add(mesh);
  gameLights.patches.push(mesh);
}
function setupGameLights(groups) {
  if (!groups || !groups.length) {   // 옛 manifest: 대강 자리
    groups = [{ kind: 'tower', n: 100, p: [138, 77, 42], d: [-0.85, -0.45, -0.28] }, { kind: 'tower', n: 100, p: [138, -67, 42], d: [-0.85, 0.45, -0.28] },
      { kind: 'roof', n: 208, p: [-38, 0, 37], d: [0.8, 0, -0.6] }];
  }
  const tex = makeGlowTex(), ptex = makePatchTex();
  const roof = { home: [], b3: [], b1: [] };
  for (const g of groups) {
    if (g.kind === 'uplight') { addUplight(g, tex, ptex); continue; }
    const p = fromBlender(...g.p), d = fromBlender(...g.d).normalize();
    if (g.kind === 'tower') addSpot(p, d, 1.05, 0.62);
    else {
      const dev = 180 - Math.abs(Math.atan2(g.p[1], g.p[0]) / DEG);
      roof[dev < 32 ? 'home' : g.p[1] > 0 ? 'b3' : 'b1'].push({ p, d, n: g.n });
    }
    const m = new THREE.SpriteMaterial({ map: tex, color: LIGHT_COL, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const s = new THREE.Sprite(m);
    s.position.copy(p).addScaledVector(d, g.kind === 'tower' ? 1.2 : 0.6);
    const sz = g.kind === 'tower' ? 18 : 3.0 + 1.5 * Math.sqrt(g.n);   // 사진 o90처럼 등 묶음마다 하얗게 번짐
    s.scale.set(sz, sz, 1);
    s.visible = false; s.renderOrder = 5;
    scene.add(s);
    gameLights.glows.push({ sprite: s, d, base: g.kind === 'tower' ? 1.0 : 0.85 });
  }
  for (const k of ['b3', 'home', 'b1']) {   // 지붕 묶음은 3·홈·1루 세 덩이로 모아 스포트 하나씩 (빛 수를 줄여 휴대폰 부담 낮춤)
    const L = roof[k]; if (!L.length) continue;
    const n = L.reduce((s, q) => s + q.n, 0);
    const p = L.reduce((v, q) => v.addScaledVector(q.p, q.n / n), new THREE.Vector3());
    const d = L.reduce((v, q) => v.addScaledVector(q.d, q.n / n), new THREE.Vector3()).normalize();
    addSpot(p, d, 0.37 + 0.94 * n / 208, 1.05);
  }
}
const _toCam = new THREE.Vector3();
function updateGlows() {   // 빛 번짐: 등이 카메라 쪽을 볼수록 진하게 (컷-오프 바이저라 옆·뒤에선 거의 안 보임)
  const lv = gameLights.level;
  for (const g of gameLights.glows) {
    _toCam.copy(camera.position).sub(g.sprite.position).normalize();
    const f = Math.max(0, Math.min(1, (g.d.dot(_toCam) + 0.15) / 0.75));
    g.sprite.material.opacity = lv * g.base * (0.08 + 0.92 * f * f);
    g.sprite.visible = lv > 0.01;
  }
}
const lampMats = [];   // M_Light_Panel 등 야간 발광 연동 재질
const crownNeonMats = [];   // v129: 빅보드 상단 비행기·배·인천대교 네온사인 및 SSG Landers 로고 야간 발광 재질

const root = new THREE.Group();
root.scale.setScalar(0.01);
scene.add(root);
scene.fog = new THREE.Fog(0xc0d4ea, 450, 3200);   // 먼 땅을 지평선 색에 녹인다
const extras = [];          // 모델 밖에 덧붙인 것 (광장 바깥 땅) — 걷기 충돌에도 넣는다
const layers = {};          // 이름 → THREE.Group
let bounds = new THREE.Box3(new THREE.Vector3(-200, -5, -200), new THREE.Vector3(200, 50, 200));

// ---------- 상태 ----------
// 전경의 도드람 게이트 바로가기와 같은 아치 앞. 걷기에서는 경사로를 바라본다.
const DODRAM = { ...OVERVIEW_GATES[0], pitch: -2 };
let landy;
let animating = false, cameraReturning = false;
const lastView = { pos: new THREE.Vector3(), yaw: NaN, pitch: NaN };
const state = {
  pos: new THREE.Vector3(), yaw: 0, pitch: 0, mode: null, speed: 1.5, vy: 0, grounded: false,
  lastSafe: new THREE.Vector3(),
};
let dirty = true;
const markDirty = () => { dirty = true; };

function setView(p, yawDeg, pitchDeg) {
  state.pos.copy(p);
  state.yaw = yawDeg * DEG;
  state.pitch = pitchDeg * DEG;
  state.vy = 0;
  markDirty();
}
function applyCamera(dt = 0) {
  lastView.pos.copy(state.pos);
  lastView.pitch = state.pitch;
  lastView.yaw = state.yaw;
  camera.position.copy(state.pos);
  camera.rotation.set(state.pitch, state.yaw - Math.PI / 2, 0);
  cameraReturning = state.mode === 'walk' && landy.follow(camera, state, castFirst, dt);
}
function forward(v = new THREE.Vector3()) {
  const cp = Math.cos(state.pitch);
  return v.set(cp * Math.cos(state.yaw), Math.sin(state.pitch), -cp * Math.sin(state.yaw));
}

// ---------- 해 (인천 실제 위도·경도·KST 천문 궤적) ----------
const DIR8 = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
const STADIUM_SIDE8 = ['외야·빅보드', '우익·1루', '1루', '1루·홈', '홈 뒤', '3루·홈', '3루', '좌익·3루'];
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const dir8 = (az) => DIR8[Math.round((((az % 360) + 360) % 360) / 45) % 8];
const stadiumSide = (az) => {
  const rel = (((az - FIELD_AZIMUTH) % 360) + 360) % 360;
  return STADIUM_SIDE8[Math.round(rel / 45) % 8];
};
const fmtHM = (min) => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

const nowKST = new Date(Date.now() + STADIUM_TZ * 3600000);
const initialSunDate = nowKST.toISOString().slice(0, 10);
const initialSunMinutes = nowKST.getUTCHours() * 60 + nowKST.getUTCMinutes();

function parseDateParts(dateStr) {
  const pattern = /^(\d{4})-(\d{2})-(\d{2})$/;
  const [, y, mo, d] = pattern.exec(dateStr) || pattern.exec(initialSunDate);
  return { y: +y, mo: +mo, d: +d };
}
function dayOfYear(y, mo, d) {
  return Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(y, 0, 0)) / 86400000);
}

// NOAA 정밀 태양 위치 계산 (진북 0° 시계방향 방위각, 대기굴절 보정 고도각)
function solarPosition(dateStr, minutesKST) {
  const { y, mo, d } = parseDateParts(dateStr);
  const doy = dayOfYear(y, mo, d);
  const gamma = (2 * Math.PI / 365) * (doy - 1 + (minutesKST / 60 - 12) / 24);
  const eqtime = 229.18 * (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma)
    - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl = 0.006918 - 0.399912 * Math.cos(gamma) + 0.070257 * Math.sin(gamma)
    - 0.006758 * Math.cos(2 * gamma) + 0.000907 * Math.sin(2 * gamma)
    - 0.002697 * Math.cos(3 * gamma) + 0.00148 * Math.sin(3 * gamma);
  const timeOffset = eqtime + 4 * STADIUM_LON - 60 * STADIUM_TZ;
  const tst = minutesKST + timeOffset;
  const ha = (tst / 4 - 180) * DEG;
  const lat = STADIUM_LAT * DEG;
  const E = -Math.cos(decl) * Math.sin(ha);
  const N = Math.sin(decl) * Math.cos(lat) - Math.cos(decl) * Math.sin(lat) * Math.cos(ha);
  const U = Math.sin(decl) * Math.sin(lat) + Math.cos(decl) * Math.cos(lat) * Math.cos(ha);
  const az = ((Math.atan2(E, N) / DEG) + 360) % 360;
  const elTrue = Math.asin(Math.max(-1, Math.min(1, U))) / DEG;
  // 지평선 부근 표준 대기 굴절 보정 (일출·일몰 시 el ≈ 0°)
  let refr = 0;
  if (elTrue > -0.575) {
    if (elTrue > 85) refr = 0;
    else if (elTrue > 5) {
      const te = Math.tan(elTrue * DEG);
      refr = (58.1 / te - 0.07 / (te ** 3) + 0.000086 / (te ** 5)) / 3600;
    } else {
      refr = (1735 + elTrue * (-518.2 + elTrue * (103.4 + elTrue * (-12.79 + elTrue * 0.711)))) / 3600;
    }
  } else {
    refr = (-20.774 / Math.tan(elTrue * DEG)) / 3600;
  }
  const el = elTrue > -2 ? elTrue + Math.max(0, Math.min(0.65, refr)) : elTrue;
  return { az, el, elTrue, eqtime, decl };
}

// 해당 날짜의 일출·남중·일몰 시각(분 KST) 및 방위·고도 계산 (공식 기준 진고도 -0.833°)
function sunEvents(dateStr) {
  const lat = STADIUM_LAT * DEG;
  const ref = solarPosition(dateStr, 750);
  const noonMin = 720 - 4 * STADIUM_LON - ref.eqtime + 60 * STADIUM_TZ;
  const noonPos = solarPosition(dateStr, noonMin);
  const cosHa = (Math.sin(-0.833 * DEG) - Math.sin(lat) * Math.sin(ref.decl)) / (Math.cos(lat) * Math.cos(ref.decl));
  const haDeg = Math.acos(Math.max(-1, Math.min(1, cosHa))) / DEG;
  let riseMin = noonMin - haDeg * 4;
  let setMin = noonMin + haDeg * 4;
  // 일출·일몰 시각에서 1회 보정해 정밀도 향상
  for (let i = 0; i < 2; i++) {
    const r = solarPosition(dateStr, riseMin);
    const rNoon = 720 - 4 * STADIUM_LON - r.eqtime + 60 * STADIUM_TZ;
    const rHa = Math.acos(Math.max(-1, Math.min(1, (Math.sin(-0.833 * DEG) - Math.sin(lat) * Math.sin(r.decl)) / (Math.cos(lat) * Math.cos(r.decl))))) / DEG;
    riseMin = rNoon - rHa * 4;
    const s = solarPosition(dateStr, setMin);
    const sNoon = 720 - 4 * STADIUM_LON - s.eqtime + 60 * STADIUM_TZ;
    const sHa = Math.acos(Math.max(-1, Math.min(1, (Math.sin(-0.833 * DEG) - Math.sin(lat) * Math.sin(s.decl)) / (Math.cos(lat) * Math.cos(s.decl))))) / DEG;
    setMin = sNoon + sHa * 4;
  }
  const risePos = solarPosition(dateStr, riseMin);
  const setPos = solarPosition(dateStr, setMin);
  return { riseMin, riseAz: risePos.az, noonMin, noonEl: noonPos.el, setMin, setAz: setPos.az };
}

const sunState = {
  mode: 'real', date: initialSunDate, minutes: initialSunMinutes, az: 273, el: 36,
  playing: false, quality: 'mid', lastEnvT: 0, lastEnvAz: -999, lastEnvEl: -999,
  evDate: '', ev: null,
};
function getSunEvents(dateStr) {
  if (sunState.evDate !== dateStr || !sunState.ev) {
    sunState.evDate = dateStr;
    sunState.ev = sunEvents(dateStr);
  }
  return sunState.ev;
}

function updateCompass() {
  const camAz = (((FIELD_AZIMUTH - state.yaw / DEG) % 360) + 360) % 360;
  $('compassDial').setAttribute('transform', `rotate(${(-camAz).toFixed(1)} 34 34)`);
  const sRad = sunState.az * DEG;
  const sx = 34 + 26 * Math.sin(sRad);
  const sy = 34 - 26 * Math.cos(sRad);
  const dot = $('compassSun');
  dot.setAttribute('cx', sx.toFixed(1));
  dot.setAttribute('cy', sy.toFixed(1));
  dot.setAttribute('fill', sunState.el > -1 ? '#ffd25a' : '#7a5230');
  dot.setAttribute('opacity', sunState.el > -6 ? '1' : '0.45');
  $('compassLabel').innerHTML = `<b>${Math.round(camAz)}°</b> ${dir8(camAz)}`;
}

function updateSun(fromAnim = false) {
  let az, el, ev = null;
  if (sunState.mode === 'real') {
    sunState.date = $('sunDate').value || initialSunDate;
    if (!fromAnim) sunState.minutes = +$('sunTime').value;
    const pos = solarPosition(sunState.date, sunState.minutes);
    az = pos.az;
    el = pos.el;
    ev = getSunEvents(sunState.date);
    $('sunTimeVal').textContent = fmtHM(sunState.minutes);
    $('sunAz').value = Math.round(az);
    $('sunEl').value = Math.max(-10, Math.min(85, Math.round(el)));
  } else {
    az = +$('sunAz').value;
    el = +$('sunEl').value;
  }
  sunState.az = az;
  sunState.el = el;

  const ys = (FIELD_AZIMUTH - az) * DEG;
  const eSky = el * DEG;
  const skyDir = fromBlender(Math.cos(eSky) * Math.cos(ys), Math.cos(eSky) * Math.sin(ys), Math.sin(eSky)).normalize();
  const eLight = Math.max(1.5, el) * DEG;
  const lightDir = fromBlender(Math.cos(eLight) * Math.cos(ys), Math.cos(eLight) * Math.sin(ys), Math.sin(eLight)).normalize();
  const c = bounds.getCenter(new THREE.Vector3());
  sun.target.position.copy(c);
  sun.position.copy(c).addScaledVector(lightDir, 600);

  const day = clamp01(el / 25);              // 낮 푸른 하늘 비중
  const twi = clamp01((el + 9) / 15);        // 밤(-9°) → 일출/일몰(+6°)
  const above = clamp01((el + 1.2) / 4.2);   // 지평선 통과 시 직사광 부드러운 점멸
  const night = clamp01((5 - el) / 10);      // 해질녘(+5°) → 야간(-5°) 조명탑 점등

  sun.color.setRGB(1, 0.58 + 0.38 * day, 0.32 + 0.58 * day);
  sun.intensity = (0.75 + 2.05 * day) * above;
  sun.castShadow = (sunState.quality !== 'low') && above > 0.08;

  // 경기 조명 (v106): 자동 = 오후에 해 지기 70분 전부터 30분 동안 켜져 밤새 켜짐, 새벽·오전엔 꺼짐 (경기가 없음)
  let auto;
  if (sunState.mode === 'real' && ev) {
    const m = sunState.minutes;
    auto = m < 12 * 60 ? 0 : clamp01((m - (ev.setMin - 70)) / 30);
  } else {
    auto = (((az % 360) + 360) % 360) >= 180 ? clamp01((10 - el) / 6) : 0;   // 직접 조절: 해가 서쪽(오후)이고 낮을 때
  }
  const lv = gameLights.mode === 'on' ? 1 : gameLights.mode === 'off' ? 0 : auto;
  gameLights.level = lv;
  const dark = clamp01((8 - el) / 14);   // 하늘이 어두울수록 조명이 두드러짐 (낮에 켜도 해보다 약함)
  for (const s of gameLights.spots) {
    s.light.visible = lv > 0;
    s.light.intensity = s.maxI * lv * (0.55 + 0.45 * dark);
  }
  for (const m of gameLights.mats) m.emissiveIntensity = lv * (2.5 + 5.5 * dark);
  for (const m of gameLights.warmMats) m.emissiveIntensity = lv * (1.5 + 3.5 * dark);
  for (const pm of gameLights.patches) { pm.material.opacity = lv * (0.25 + 0.75 * dark) * PATCH_K; pm.visible = lv > 0.01; }
  renderer.toneMappingExposure = 1 + 0.5 * lv * dark;   // 밤 경기 사진처럼 조명 받은 곳에 노출을 맞춤 (하늘은 톤 매핑 밖)
  updateGlows();
  for (const m of lampMats) m.emissiveIntensity = 1.0 + 1.8 * night;
  for (const c of crownNeonMats) c.mat.emissiveIntensity = c.day + c.night * Math.max(night, lv * dark);
  hemi.intensity = 0.2 + 0.14 * night;
  hemi.color.setRGB(0.25 + 0.56 * twi, 0.32 + 0.56 * twi, 0.52 + 0.48 * twi);
  hemi.groundColor.setRGB(0.14 + 0.28 * twi, 0.13 + 0.22 * twi, 0.16 + 0.12 * twi);
  scene.environmentIntensity = 0.35 + 0.55 * twi;

  const u = skyMat.uniforms;
  u.sunDir.value.copy(skyDir);
  u.sunDisc.value = clamp01((el + 1.2) / 2.2);
  u.sunGlow.value = clamp01((el + 7) / 11);
  // 낮·노을·박명·밤 하늘색 보간
  const zR = (0.012 + 0.04 * twi) + 0.05 * day;
  const zG = (0.018 + 0.10 * twi) + 0.13 * day;
  const zB = (0.055 + 0.26 * twi) + 0.31 * day;
  const hR = (0.03 + 0.85 * twi) - 0.33 * day;
  const hG = (0.04 + 0.46 * twi) + 0.18 * day;
  const hB = (0.09 + 0.28 * twi) + 0.45 * day;
  u.zenith.value.setRGB(zR, zG, zB);
  u.horizon.value.setRGB(hR, hG, hB);
  u.sunColor.value.copy(sun.color);
  scene.fog.color.copy(u.horizon.value);

  // 타임랩스 중에는 환경맵과 그림자를 일정 간격으로만 다시 굽는다.
  const now = performance.now();
  const movedDeg = Math.hypot(az - sunState.lastEnvAz, el - sunState.lastEnvEl);
  if (!fromAnim || (now - sunState.lastEnvT > 180 && movedDeg > 1.2)) {
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene, 0, 0.1, 100);
    scene.environment = envRT.texture;
    sunState.lastEnvT = now;
    sunState.lastEnvAz = az;
    sunState.lastEnvEl = el;
  }

  $('sunAzVal').textContent = `${Math.round(az)}° ${dir8(az)}`;
  $('sunElVal').textContent = `${el.toFixed(1)}°`;
  if (ev) {
    const lt = lv > 0.98 ? '경기 조명 켜짐' : lv > 0.01 ? '경기 조명 켜는 중' : '';
    const phase = (el > 0 ? `${stadiumSide(az)} 하늘` : (el > -6 ? '박명' : '밤')) + (lt ? ` · ${lt}` : '');
    $('sunInfo').innerHTML =
      `현재 해: <b>${Math.round(az)}° ${dir8(az)}</b> (${phase}) · 고도 <b>${el.toFixed(1)}°</b><br>`
      + `일출 <b>${fmtHM(ev.riseMin)}</b> (${stadiumSide(ev.riseAz)}) · 남중 <b>${fmtHM(ev.noonMin)}</b> (${ev.noonEl.toFixed(0)}°) · 일몰 <b>${fmtHM(ev.setMin)}</b> (${stadiumSide(ev.setAz)})<br>`
      + `구장 실제 방위: 홈(북) → 외야(남 ${FIELD_AZIMUTH}°) · 3루 동 · 1루 서`;
  }
  updateCompass();
  if (!fromAnim || now - lastShadowTime > 130) {
    renderer.shadowMap.needsUpdate = true;
    lastShadowTime = now;
  }
  markDirty();
}
let lastShadowTime = -Infinity;

function setSunMode(mode) {
  sunState.mode = mode;
  if (mode !== 'real' && sunState.playing) setSunPlay(false);
  for (const b of $('sunModeSeg').children) b.classList.toggle('on', b.dataset.sunmode === mode);
  $('sunRealBox').classList.toggle('hidden', mode !== 'real');
  $('sunManualBox').classList.toggle('hidden', mode !== 'manual');
  updateSun(false);
}

function setSunPlay(on) {
  sunState.playing = on;
  const btn = $('sunPlayBtn');
  btn.classList.toggle('on', on);
  btn.textContent = on ? '❚❚ 정지' : '▶ 재생';
  if (!on) updateSun(false);   // 정지 시 최종 고품질 환경맵 1회 갱신
  markDirty();
}

function fitShadow() {
  const size = bounds.getSize(new THREE.Vector3());
  const r = 0.5 * Math.hypot(size.x, size.y, size.z);
  const sc = sun.shadow.camera;
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 600 - r; sc.far = 600 + r;
  sc.updateProjectionMatrix();
}

let stillRatio = 1;
function setQuality(q) {
  sunState.quality = q;
  const dpr = devicePixelRatio || 1;
  const coarse = matchMedia('(pointer: coarse)').matches;
  stillRatio = q === 'high' ? Math.min(dpr, 2) : q === 'mid' ? Math.min(dpr, coarse ? 1.25 : 1.5) : Math.min(dpr, 1) * 0.85;
  renderer.setPixelRatio(stillRatio);
  const shadows = q !== 'low';
  const map = Math.min(renderer.capabilities.maxTextureSize, q === 'high' ? 8192 : coarse ? 2048 : 4096);
  sun.castShadow = shadows && sunState.el > -1;
  if (sun.shadow.map && sun.shadow.mapSize.x !== map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  sun.shadow.mapSize.set(map, map);
  renderer.shadowMap.needsUpdate = true;
  markDirty();
}

// ---------- 머티리얼 손보기 (Blender 색만 있음 — 유리·그물·화면) ----------
function fixMaterial(mesh) {
  const m = mesh.material;
  const n = m.name || '';
  // Preserve grain and lettering at shallow angles along the right-field line.
  const bullpen = /^M_(Logo_Bullpen_(NoLimits|Banner|Kimchi)$|RF26_DodramCanopy$|RF172_)/.test(n);
  if (bullpen || /^M_(Wall256|Food219|Board218|Square217|Wing216|Deck215|Shop214|F212|Aloha211|Choi210|Sky209|Concourse208|Square207|Hall19[5789]|Gate20[123])_/.test(n) || /^M_(BBQ171_|RF167_OiledAsh|Logo_BBQ_|Logo_RF167_(Whale|Mart|Pork)|RF26_(UpperGoraeitCampaign|RedColumnEnamel|WeatheredZinc))/.test(n)) {
    const aniso = Math.min(matchMedia('(pointer: coarse)').matches ? 8 : 16, renderer.capabilities.getMaxAnisotropy());
    for (const t of [m.map, m.roughnessMap, m.normalMap]) {
      if (t && aniso > t.anisotropy) { t.anisotropy = aniso; t.needsUpdate = true; }
    }
  }
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (n.startsWith('M_Market251_') || n.startsWith('M_Kiosk251_')) {
    for (const texture of [m.map, m.normalMap, m.roughnessMap]) {
      if (!texture) continue;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      texture.needsUpdate = true;
    }
    if (n === 'M_Kiosk251_Brand') {
      m.alphaTest = .48;
      m.transparent = false;
      m.depthWrite = true;
    }
    // Reflected light under the two curved awnings and contact at the base of the facade.
    m.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
        vec3 pos251 = cameraPosition - vViewPosition * mat3(viewMatrix);
        vec2 r251 = vec2(pos251.x, -pos251.z) - vec2(51.31, -3.876);
        float s251 = 104. * (atan(r251.y,r251.x) + .4114);
        float d251 = length(r251) - 104.;
        float z251 = pos251.y - 11.535;
        float roof251 = (1. - smoothstep(2.3,3.64,d251)) * (1. - smoothstep(2.39,2.52,z251))
          * smoothstep(-11.7,-11.1,s251) * (1. - smoothstep(10.27,10.9,s251));
        float base251 = (1. - smoothstep(.10,.42,z251)) * (1. - smoothstep(.23,.79,d251));
        float wall251 = 1. - smoothstep(.18,.68,d251);
        outgoingLight *= (1.-.30*base251-.12*wall251)
          * mix(vec3(1.),vec3(.83,.79,.74),roof251);
        #include <opaque_fragment>
      `);
    };
  }
  if (n.startsWith('M_Left253_') || n.startsWith('M_Terrain250_') || n.startsWith('M_Edge252_') || n.startsWith('M_Verge252_')) {
    // Grazing views along the plaza wash out the joints without anisotropy.
    for (const tex of [m.map, m.normalMap, m.roughnessMap]) {
      if (!tex) continue;
      tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      tex.needsUpdate = true;
    }
  }
  if (n.startsWith('M_Access248_') || n.startsWith('M_Portal249_')) {
    if (m.map) {
      m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      m.map.needsUpdate = true;
    }
    if (n.endsWith('_Lamp')) {
      mesh.castShadow = false;
      m.emissive.setHex(0xffdfa2);
      m.emissiveIntensity = .88;
    } else if (n.endsWith('_Signs')) {
      m.emissive.copy(m.color);
      m.emissiveMap = m.map;
      m.emissiveIntensity = .18;
    } else if (!n.endsWith('_Glass')) {
      // Warm reflected light beneath the first-base deck. Soften wall/floor contacts
      // in the shaded arcade even where real-time shadows are disabled.
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 pos248 = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec2 q248 = vec2(pos248.x,-pos248.z) + vec2(31.583,58.869);
          float s248 = dot(q248, vec2(.83205,-.5547));
          float d248 = dot(q248, vec2(-.5547,-.83205));
          float z248 = pos248.y - 7.74;
          float bay248 = smoothstep(-17.,-8.,s248) * (1.-smoothstep(56.,63.,s248));
          float reach248 = 7.4 + 2.56*smoothstep(-3.,4.,s248)*(1.-smoothstep(20.,23.,s248));
          float roof248 = (1.-smoothstep(reach248-2.,reach248+1.4,d248))*bay248;
          float curve248 = (1.-smoothstep(-21.,-10.,s248))*smoothstep(13.,22.,pos248.z);
          float front248 = length(pos248.xz - vec2(10.6,0.));
          roof248 = max(roof248,(1.-smoothstep(79.,84.,front248))*curve248);
          float bridge249 = smoothstep(1.6,4.2,s248) * (1.-smoothstep(20.,23.,s248)) * smoothstep(8.,10.,d248) * (1.-smoothstep(16.8,18.4,d248));
          float gate249 = smoothstep(10.8,12.,pos248.z)*(1.-smoothstep(33.,38.,pos248.z)) * smoothstep(-72.,-69.7,pos248.x);
          roof248 = max(roof248,max(bridge249,gate249));
          float lamp248 = max(0.,1.-distance(vec2(mod(s248-1.5,6.)-3.,d248-5.45),vec2(0.))*.29);
          float ao248 = .71+.29*smoothstep(.0,.66,max(z248,.5*abs((normal*mat3(viewMatrix)).y)));
          float warm248 = 1.0-.37*roof248-.07*max(bridge249,gate249)+.105*lamp248*bay248;
          outgoingLight *= mix(vec3(1.),vec3(1.13,1.02,.91),roof248)*warm248*ao248;
          #include <opaque_fragment>
        `);
      };
    }
  }

if (n.startsWith('M_Food219_')) {
    if (n.endsWith('_Glass')) {
      m.transparent = true; m.depthWrite = false; m.opacity = .16;
      mesh.castShadow = false; m.side = THREE.DoubleSide;
    } else if (/_(Light|Lit)$/.test(n)) {
      mesh.castShadow = false; m.emissive.copy(m.color); m.emissiveIntensity = 1.4;
    } else {
      // Shading in the orthonormal 206 frame. Daylight from Gate 5 and counter task lighting.
      const metal219 = /_(Inox|Metal|Steel)$/.test(n);
      const art219 = n.endsWith('_Print');
      if (metal219) m.defines = { ...m.defines, LF219_BRUSHED: 1 };
      if (art219) m.defines = { ...m.defines, LF219_ART: 1 };
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 pos219 = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec2 base219 = vec2(pos219.x,-pos219.z)-vec2(-8.792406,65.3181885);
          vec2 hall219 = vec2(dot(base219,vec2(.8347051,.5506972)),dot(base219,vec2(-.5506972,.8347051)));
          float hx = hall219.x, hy = hall219.y, hz = pos219.y-13.;
          float street = (1. - smoothstep(7.,13.,abs(hx+10.))) * smoothstep(1.,9.,hy);
          float shop219 = max(max(1.-smoothstep(2.64,3.,abs(hx+17.5)),1.-smoothstep(2.6,2.96,abs(hx+3.4))),1.-smoothstep(5.28,5.65,abs(hx-9.35)));
          float in219 = 1.-smoothstep(-1.8,.45,hy);
          float floor219 = 1.-smoothstep(.03,.17,hz);
          float c219 = 1.-smoothstep(.31,.98,length(vec2(min(min(abs(hx-2.28),abs(hx-8.1)),min(abs(hx-14.05),abs(hx-20.8))),hy-6.18)));
          float touch219 = max(c219,shop219*(1.-smoothstep(.02,.85,hy)));
          float shelf219 = min(length(vec2(max(0.,abs(hx-7.94)-1.1),hy-.55)),length(vec2(max(0.,abs(hx-4.82)-.68),hy-.48)));
          float prop219 = min(length(vec2(hx+3.83,hy-.51)),length(vec2(hx+14.62,hy-.39)));
          touch219=max(touch219,1.-smoothstep(.2,.65,min(prop219,shelf219)));
          float end219=smoothstep(14.,25.69,hx);
          float sun219 = .52 + .19*street - .23*in219 + .15*end219;
          float under219 = 1.-smoothstep(-1.,.1,(normal * mat3(viewMatrix)).y);
          float spot219 = length(vec2(mod(hx+1.94+2.105,4.21)-2.105,hy-3.8));
          float lamp219 = .16*exp(-spot219*spot219*.84);
          float bar219 = (1.-smoothstep(.2,1.28,abs(hy-.1)))*shop219*(1.-smoothstep(2.,2.4,hz));
          vec3 fill219 = vec3(1.,.90,.71) * (.13+lamp219+bar219*.37) + vec3(.12,.14,.175)*in219;
          vec3 light219 = outgoingLight * sun219 * vec3(1.08,.988,.86) * (1.-.36*under219)
                     + diffuseColor.rgb * fill219;
          light219 += floor219*diffuseColor.rgb*vec3(.12,.105,.083)*smoothstep(.1,.96,hy);
          light219 *= 1.-.51*floor219*touch219;
          light219 *= 1.-.21*(1.-smoothstep(.1,.69,abs(hz-3.45)))*(1.-smoothstep(0.,1.6,hy));
          light219 *= 1.-.30*(1.-smoothstep(0.,.7,abs(hx-25.65)))*floor219;
          light219 *= 1.-.12*(1.-smoothstep(.07,.25,hz));
          #ifdef LF219_ART
            light219 = light219*.65 + diffuseColor.rgb*(.34+.43*smoothstep(1.64,1.92,hz));
          #endif
          #ifdef LF219_BRUSHED
            vec3 r219 = reflect(normalize(pos219-cameraPosition),normal * mat3(viewMatrix));
            float g219 = .08 + .36*smoothstep(.01,.12,r219.y) + .38*pow(abs(r219.x),18.);
            light219 = light219*.58 + diffuseColor.rgb*vec3(1.,.99,.93)*g219;
          #endif
          outgoingLight = light219;
          #include <opaque_fragment>
        `);
      };
      m.customProgramCacheKey = () => metal219 ? 'food219m' : art219 ? 'food219a' : 'food219';
    }
  } else if (n.startsWith('M_Board218_')) {
    if (n.endsWith('_Glass')) {
      m.transparent = true; m.depthWrite = false; m.opacity = .17;
      mesh.castShadow = false; m.side = THREE.DoubleSide;
    } else if (/_(Light|Lit)$/.test(n)) {
      mesh.castShadow = false; m.emissive.copy(m.color); m.emissiveIntensity = 1.5;
    } else {
      // Covered passage, local metres. Retain daylight toward the two open ends.
      const brushed = /_(Inox|Steel|Metal)$/.test(n);
      if (brushed) m.defines = { ...m.defines, LF218_METAL: 1 };
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 wp218 = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec2 xy218 = vec2(wp218.x,-wp218.z)-vec2(157.055127,-25.867844);
          vec2 hall = vec2(dot(xy218,vec2(-.033994,.999422)),dot(xy218,vec2(-.999422,-.033994)));
          float height218 = wp218.y - 11.54;
          float facing218 = (normal * mat3(viewMatrix)).y;
          float floor218 = 1. - smoothstep(.017,.17,height218);
          float lid218 = smoothstep(2.26,2.36,height218);
          float shade = .58 + .27*smoothstep(6.6,10.5,hall.y);
          shade += .18*(1.-smoothstep(0.,5.,hall.x));
          shade *= 1.-.4*smoothstep(8.66,9.36,hall.y)*smoothstep(18.6,20.1,hall.x)*(1.-smoothstep(42.5,44.,hall.x));
          shade *= mix(.71,1.,smoothstep(-1.,.1,facing218));
          float column = length(vec2(min(min(min(abs(hall.x-8.686),abs(hall.x-17.56)),min(abs(hall.x-26.88),abs(hall.x-35.947))),
                                  min(min(abs(hall.x-44.63),abs(hall.x-52.62)),min(abs(hall.x-62.38),abs(hall.x)))),hall.y-8.7));
          float windowY = hall.x<14.2 ? 4.66 : hall.x<17.56 ? 3.8 : hall.x<26.88 ? 0. : hall.x<43.3 ? 5.55 : hall.x<53.06 ? 3.31 : hall.x<57.96 ? 3.57 : 2.4;
          float contact = max(1.-smoothstep(.39,.97,column),1.-smoothstep(windowY,windowY+.76,hall.y));
          float bay = hall.x<8.686 ? 0. : hall.x<17.56 ? 8.686 : hall.x<26.88 ? 17.56 : hall.x<35.947 ? 26.88 : hall.x<44.63 ? 35.947 : hall.x<52.62 ? 44.63 : 52.62;
          float span = bay<1. ? 8.686 : bay<10. ? 8.875 : bay<20. ? 9.32 : bay<30. ? 9.067 : bay<40. ? 8.683 : bay<50. ? 7.99 : 9.76;
          float dx = (fract(3.*(hall.x-bay)/span)-.5)*span/3.;
          vec2 ly = hall.x<14.2 ? vec2(5.89,7.77) : hall.x<26.88 ? vec2(4.87,7.34) : hall.x<35.95 ? vec2(7.12) : hall.x<44.63 ? vec2(4.20,6.85) : vec2(4.60,7.25);
          float dist = length(vec2(dx,min(abs(hall.y-ly.x),abs(hall.y-ly.y))));
          float glow = .15*exp(-1.42*dist*dist) + lid218*.7*exp(-37.*dist*dist);
          float shade218 = shade*(1.-.48*contact*floor218)*(1.-.13*(1.-smoothstep(.02,.18,height218)));
          outgoingLight = outgoingLight * shade218 * vec3(1.15,1.045,.86) + diffuseColor.rgb * vec3(1.,.88,.68)*glow;
          // Indirect light retained in the sheltered, north-facing food service windows.
          float counter218 = (1.-smoothstep(14.2,14.5,hall.x))*(1.-smoothstep(4.48,5.0,hall.y))
            + smoothstep(60.41,61.22,hall.x)*(1.-smoothstep(6.6,6.94,hall.y));
          vec3 ambient218 = vec3(.25,.196,.11) * (counter218 + .72*floor218 + .31*lid218);
          outgoingLight += diffuseColor.rgb * ambient218 * (1.-.62*contact*floor218);
          #ifdef LF218_METAL
            vec3 rr218 = reflect(normalize(wp218-cameraPosition),normal * mat3(viewMatrix));
            float shine218 = .14 + .38*smoothstep(.04,.13,rr218.y) + .5*pow(abs(rr218.x),16.);
            outgoingLight = outgoingLight*.67 + vec3(1.,.96,.83)*shine218*diffuseColor.rgb;
          #endif
          #include <opaque_fragment>
        `);
      };
      m.customProgramCacheKey = () => brushed ? 'board218-metal' : 'board218';
    }
  } else if (n.startsWith('M_Square217_')) {
    if (n.endsWith('_Smoke')) {
      m.transparent = true; m.depthWrite = false; m.opacity = .20;
      m.side = THREE.FrontSide;
      mesh.castShadow = false;
      m.color.setHex(0x384841);
    } else if (n.endsWith('_Crest')) {
      m.transparent = false; m.alphaTest = .50; m.side = THREE.DoubleSide;
    } else if (/_(Cold|Amber|Warm)$/.test(n)) {
      mesh.castShadow = false;
      m.emissive.copy(m.color); m.emissiveIntensity = n.endsWith('_Cold') ? 1.7 : .7;
    } else {
      // Soft ambient occlusion below the ticket fascia and the board service deck.
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 wp217 = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec2 xy217 = vec2(wp217.x, -wp217.z) - vec2(157.055127,-25.867844);
          vec2 apron = vec2(dot(xy217,vec2(-.033994,.999422)),dot(xy217,vec2(-.999422,-.033994)));
          vec2 rel = apron - vec2(55.25,-24.20);
          vec2 tk = vec2(dot(rel,vec2(-.20768,-.97820)),dot(rel,vec2(.97820,-.20768)));
          float z217 = wp217.y - 11.54;
          float interior217 = (1.-smoothstep(7.1,7.8,abs(tk.x))) * smoothstep(-2.08,.20,tk.y)
                    * (1.-smoothstep(2.97,3.65,tk.y)) * (1.-smoothstep(3.49,3.78,z217));
          float facing217 = (normal * mat3(viewMatrix)).y;
          float shade217 = 1.-.43*interior217;
          shade217 *= 1.-.44*smoothstep(.10,.91,tk.y)*interior217;
          shade217 *= mix(.42,1.,smoothstep(-1.,0.,facing217));
          shade217 *= 1.-.28*(1.-smoothstep(6.81,10.,z217))*smoothstep(.1,5.,apron.y);
          float floor217 = 1.-smoothstep(.045,.14,z217);
          float sill217 = smoothstep(-1.04,.0,tk.y)*(1.-smoothstep(6.87,7.74,abs(tk.x)))*
                          (1.-smoothstep(3.22,3.91,tk.y));
          shade217 *= 1.-.40*floor217*max(sill217, smoothstep(-1.0,.1,apron.y));
          float canopy217 = (1. - smoothstep(3.25,3.58,z217)) * smoothstep(1.74,3.28,z217)
            * (1. - smoothstep(6.85,7.66,abs(tk.x))) * smoothstep(-1.6,-.17,tk.y) * (1.-smoothstep(2.74,3.8,tk.y));
          vec2 post = vec2(abs(tk.x)-7.64,tk.y+1.64);
          float baseShade = max(max(1.-smoothstep(.25,.78,length(post)),1.-smoothstep(.55,1.56,length(apron-vec2(30.2,-24.75)))),
                 (1.-smoothstep(3.3,4.,abs(tk.y-.3)))*(1.-smoothstep(7.,8.6,abs(tk.x))));
          shade217 *= (1.-.25*canopy217)*(1.-floor217*.45*baseShade);
          float innerWindow = smoothstep(.02,.45,tk.y) * (1. - smoothstep(2.8,3.12,tk.y)) *
            (1. - smoothstep(6.5,6.94,abs(tk.x))) * smoothstep(.98,1.15,z217)*(1.-smoothstep(1.72,1.92,z217));
          float sky217 = .65+.35*smoothstep(-.5,.20,facing217);
          float blue217 = smoothstep(-.07,.09,tk.x);
          vec3 bounce217 = mix(vec3(.36,.32,.16),vec3(.15,.14,.10),blue217)*innerWindow*sky217;
          outgoingLight = outgoingLight*vec3(1.105,1.01,.925)*shade217 + diffuseColor.rgb*bounce217;
          #include <opaque_fragment>
        `);
      };
      m.customProgramCacheKey = () => 'square217';
    }
  } else if (n.startsWith('M_Wing216_')) {
    if (n.endsWith('_Light')) {
      m.emissive.copy(m.color);
      m.emissiveIntensity = 2.4;
      mesh.castShadow = false;
    } else {
      // Ambient light occlusion under the upper bowl, measured across each gate.
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 wing = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec2 fromGate = vec2(wing.x, -abs(wing.z)) - vec2(21.6703, -94.38466);
          float along = dot(fromGate, vec2(-.832, .5548));
          float depth = dot(fromGate, vec2(-.5548, -.832));
          float up = (normal * mat3(viewMatrix)).y;
          float rim = 5.0 - .0057*pow(max(along-66., 0.), 2.);
          float covered = (1.-smoothstep(rim-6., rim+1., depth)) * (1.-smoothstep(29.6, 30.5, wing.y));
          float shade = mix(1., .44, covered) * mix(.63, 1., smoothstep(-.94,-.1,up));
          outgoingLight *= vec3(1.23, 1., .84) * shade;
          #include <opaque_fragment>
        `);
      };
      m.customProgramCacheKey = () => 'wing216';
    }
  } else if (n.startsWith('M_Deck215_')) {
    if (/_(Light|Amber)$/.test(n)) {
      mesh.castShadow = false;
      m.emissive.copy(m.color);
      m.emissiveIntensity = 2.35;
    } else if (/_(Glass|Shade)$/.test(n)) {
      m.transparent = true; m.depthWrite = false;
      m.opacity = n.endsWith('_Glass') ? .078 : .45;
      m.side = THREE.DoubleSide;
      mesh.castShadow = false;
    } else {
      m.emissive.copy(m.color); m.emissiveMap = m.map;
      m.emissiveIntensity = n.endsWith('_Screen') ? .68 : .11;
      // The interior lies behind the glazing, with daylight at the window
      // and warm pools of light repeated along the black ceiling beams.
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 p215 = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec2 rel215 = vec2(p215.x,-p215.z) - vec2(145.92242,36.68068);
          vec2 xy215 = vec2(dot(rel215,vec2(.033994,-.999422)),dot(rel215,vec2(.999422,.033994)));
          float z215 = p215.y - 14.36;
          if (xy215.x > .01 && xy215.x < 17.94 && xy215.y > .025 && xy215.y < 8.84 && z215 > -.03) {
            vec3 n215 = normal * mat3(viewMatrix);
            vec3 ln215 = vec3(dot(n215.xz,vec2(.034,.99942)),dot(n215.xz,vec2(.99942,-.034)),n215.y);
            vec2 offset215 = vec2(mod(xy215.x-.13,2.16)-1.08,mod(xy215.y-.06,2.61)-1.305);
            vec3 toLight215 = normalize(vec3(-offset215,3.12-z215));
            float under215 = max(0.,dot(ln215,toLight215));
            float edge215 = min(xy215.y,8.82-xy215.y);
            float light215 = .64 + .61*under215 + .34*max(0.,-ln215.y) + .24*exp(-dot(offset215,offset215));
            float floor215 = 1.-smoothstep(.015,.32,z215);
            float chairs215 = min(abs(xy215.y-4.45),min(abs(xy215.y-2.41),abs(xy215.y-.84)));
            float contact215 = min(min(edge215,abs(xy215.y-6.8)),min(abs(xy215.x-15.08),chairs215));
            outgoingLight *= vec3(1.13,1.07,.97)*light215*(1.-.4*floor215*(1.-smoothstep(.02,.56,contact215)));
            outgoingLight += diffuseColor.rgb * vec3(.18,.16,.14);
          }
          #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => 'deck215';
    }
  } else if (n.startsWith('M_Shop214_')) {
    if (/_(LED|Cold|Mint)$/.test(n)) {
      mesh.castShadow = false;
      m.emissive.copy(m.color);
      m.emissiveIntensity = 2.65;
    } else if (n.endsWith('_Film')) {
      m.transparent = true; m.depthWrite = false; m.opacity = .076;
      m.side = THREE.DoubleSide; mesh.castShadow = false;
    } else {
      m.emissive.copy(m.color); m.emissiveMap = m.map;
      m.emissiveIntensity = n.endsWith('_Screen') ? .94 : .24;
      // Approximate the two track rows and central LED grid in the shop's
      // local coordinates. Restrict the extra fill to the enclosed room.
      m.onBeforeCompile = shader => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 w214 = cameraPosition - vViewPosition * mat3(viewMatrix);
          vec2 v214 = vec2(w214.x, -w214.z) - vec2(157.05513,-25.86784);
          float x214 = dot(v214, vec2(-.033994,.999422));
          float y214 = dot(v214, vec2(-.999422,-.033994));
          float z214 = w214.y - 11.54;
          if (x214 < 17.54 && y214 > .01 && z214 < 2.38) {
            vec3 n214 = normal * mat3(viewMatrix);
            float edge214 = min(y214,3.66-y214);
            float beam214 = max(0., cos(x214*9.82-.2));
            vec3 localN214 = vec3(dot(n214.xz,vec2(-.034,-.99942)),dot(n214.xz,vec2(-.99942,.034)),n214.y);
            float grid214 = mod(x214+.29,1.28)-.64;
            vec3 spot214 = normalize(vec3(-grid214,1.81-y214,2.52-z214));
            vec3 fill214 = normalize(vec3(.42,-.54,.84));
            float key214 = max(0.,dot(spot214,localN214));
            float fillKey214 = max(0.,dot(fill214,localN214));
            float light214 = .36 + .61*key214 + .34*fillKey214 + .15*max(0.,localN214.z);
            float bounce214 = light214 + (.14+.47*beam214)*smoothstep(.65,1.73,z214)*(1.-smoothstep(.08,.89,edge214));
            vec3 lightWorld214=normalize(vec3(-.034*spot214.x-.99942*spot214.y,spot214.z,-.99942*spot214.x+.034*spot214.y));
            float sheen214=pow(max(0.,dot(n214,normalize(lightWorld214+normalize(cameraPosition-w214)))),28.);
            float rim214=pow(1.-clamp(dot(n214,normalize(cameraPosition-w214)),0.,1.),3.);
            float shadow214=smoothstep(.42,.67,edge214)*.23+.77;
            float rail214=smoothstep(.06,.38,abs(z214-1.5));
            float ao214=mix(shadow214*(.82+.18*rail214),1.,smoothstep(.03,.52,edge214));
            float feet214 = max(abs(y214-1.89)-.325, min(min(abs(x214-2.85)-.81,abs(x214-6.12)-.73),abs(x214-9.51)-1.13));
            float plinth214 = min(min(abs(x214-13.56)-.52,abs(x214-15.48)-.38),feet214);
            float contact214 = 1.-smoothstep(.0,.39,min(edge214-.43,plinth214));
            outgoingLight *= vec3(1.1,1.04,.975)*bounce214*ao214*(1.-.64*contact214*(1.-smoothstep(0.,.48,z214)));
            outgoingLight += vec3(.93,.89,.79)*(.125*sheen214+.028*rim214)*smoothstep(.05,.58,z214);
            if(z214<.03) outgoingLight += vec3(.04)*pow(max(0.,sin(6.51*(x214+y214*.8))),6.)*.25;
          }
          #include <opaque_fragment>`);
      };
      m.customProgramCacheKey = () => 'shop214';
    }
  } else if (/^M_Aloha211_(Lamp|Cold)$/.test(n)) {
    m.emissive.setHex(n.endsWith('Cold') ? 0xe8faff : 0xffebc9);
    m.emissiveIntensity = 2.1; mesh.castShadow = false;
  } else if (n === 'M_Aloha211_Glass') {
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide;
    m.opacity = .075; m.roughness = .15; m.metalness = .04; mesh.castShadow = false;
  } else if (n.startsWith('M_Aloha211_')) {
    m.emissive.copy(m.color).multiply(new THREE.Color(1, .95, .9)); m.emissiveMap = m.map;
    m.emissiveIntensity = n.endsWith('Signs') ? .76 : /Steel|Rope|Black/.test(n) ? .19 : .48;
    // Use the ceiling tracks only for the B1 finishes. Project view-space
    // fragments into the room's longitudinal and depth coordinates in metres.
    if (!n.endsWith('Signs')) {
      m.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
          vec3 world211 = cameraPosition - (vViewPosition * mat3(viewMatrix));
          vec2 delta211 = vec2(world211.x, -world211.z) - vec2(-12.03, 20.81);
          float s211 = dot(delta211, vec2(-.2, -.979796));
          float d211 = dot(delta211, vec2(-.979796, .2));
          float z211 = world211.y + 1.14;
          vec3 norm211 = normal * mat3(viewMatrix);
          float track211 = 1.0 - smoothstep(.05, 1.8, min(abs(d211+.84), abs(d211-2.56)));
          float lamp211 = .5+.5*cos((s211-3.925)*3.244);
          float bounce211 = .49 + .25*max(0.,norm211.y) + .16*track211 + .14*lamp211*track211;
          float edge211 = min(abs(d211-5.1),abs(s211-18.57));
          float floor211 = 1.-smoothstep(.025,.42,z211);
          float bar211 = max(abs(s211-6.08)-3.04,abs(d211-2.95)-.27);
          float wall211 = min(edge211, max(0.,bar211));
          float stools211 = 1.-smoothstep(-.91,-.28,d211);
          float column211 = max(abs(d211-1.)-.30,
            min(abs(s211-4.08),min(abs(s211-10.16),abs(s211-15.84)))-.30);
          float contact211 = 1.-smoothstep(.0,.52,min(wall211,column211));
          float ao211 = 1.-floor211*(.43*contact211+.29*stools211+.09);
          outgoingLight *= vec3(1.065,.982,.92) * bounce211 * ao211;
          #include <opaque_fragment>
        `);
      };
      m.customProgramCacheKey = () => 'aloha211';
    }
  } else if (n === 'M_Choi210_Lamp') {
    m.emissive.setHex(0xffeddc); m.emissiveIntensity = 2.1; mesh.castShadow = false;
  } else if (n === 'M_Choi210_Glass') {
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide;
    m.opacity = .095; m.roughness = .145; m.metalness = .12; mesh.castShadow = false;
  } else if (n.startsWith('M_Choi210_')) {
    m.emissive.copy(m.color); m.emissiveMap = m.map;
    m.emissiveIntensity = /Pillar|Precast/.test(n) ? .07 : /Gold|Print/.test(n) ? .38 : .22;
  } else if (n.startsWith('M_Room254_')) {
    // Modest bounce inside the separated rooms and underneath the ramp.
    m.emissive.copy(m.color);
    m.emissiveMap = m.map;
    m.emissiveIntensity = /Light/.test(n) ? 1.5 : /Board/.test(n) ? .12 : /Ash|Linen/.test(n) ? .38 : .27;
    if (m.map) m.map.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  } else if (n === 'M_Sky209_WhiteLED') {
    m.emissive.setHex(0xfff5e7); m.emissiveIntensity = 2.2;
    mesh.castShadow = false;
  } else if (n.startsWith('M_Sky209_')) {
    m.emissive.copy(m.color); m.emissiveMap = m.map;
    m.emissiveIntensity = /SkyPrint/.test(n) ? .61 : /Chrome|Gilt/.test(n) ? .22 : .40;
  } else if (/^SM_Skybox_(Rooms|Furniture)$/.test(mesh.parent?.name) && n !== 'M_FR1_Tile') {
    // Local indirect light behind the new openings. Other stands share the original materials.
    const room = mesh.material = m.clone();
    room.emissive.copy(room.color).multiply(new THREE.Color(1, .93, .83));
    room.emissiveMap = room.map;
    room.emissiveIntensity = /Concrete/.test(n) ? .17 : /Wall/.test(n) ? .32 : .24;
  } else if (n === 'M_Concourse208_Print') {
    m.emissive.copy(m.color); m.emissiveMap = m.map; m.emissiveIntensity = 0.24;
  } else if (n === 'M_Concourse208_Light208') {
    m.emissive.setHex(0xffeed7); m.emissiveIntensity = 2;
    mesh.castShadow = false;
  } else if (n === 'M_Square207_Spray') {
    m.transparent = false; m.alphaTest = 0.45; m.side = THREE.DoubleSide;
  } else if (n === 'M_Square207_Frost') {
    m.emissive.setHex(WARM_COL); m.emissiveIntensity = gameLights.level * 4;
    mesh.castShadow = false;
    if (!gameLights.warmMats.includes(m)) gameLights.warmMats.push(m);
  } else if (/Glass/.test(n)) {
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide;
    m.opacity = n === 'M_Hall195_Glass' ? 0.14 : n === 'M_Mini194_Glass' ? 0.135 : /Railing/.test(n) ? 0.22 : 0.5;
    m.roughness = 0.05; m.metalness = 0.0;
    mesh.castShadow = false;
  } else if (n.startsWith('M_Mini194_') && n !== 'M_Mini194_Downlight') {
    // Soft fill from the recessed lights without adding stadium-wide point lights.
    m.emissive.copy(m.color);
    m.emissiveMap = m.map;
    m.emissiveIntensity = /Panel|Walkway/.test(n) ? 0.095 : 0.34;
  } else if (/^M_(Hall19[5789]|Gate20[123])_/.test(n) && !/_(Light|Warm)$/.test(n)) {
    // Diffuse ceiling light in the covered arcade and backlit lettering.
    m.emissive.copy(m.color);
    m.emissiveMap = m.map;
    m.emissiveIntensity = /_(Print|Directions)$/.test(n) ? 0.69 : /Terrazzo|Enamel|Vinyl|Plaster/.test(n) ? 0.49 : 0.34;
  } else if (n === 'M_Logo_1B2F_SecSigns' && m.map) {
    m.emissive.copy(m.color);
    m.emissiveMap = m.map;
    m.emissiveIntensity = 0.52;
  } else if (n === 'M_Backstop_Net') {
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.opacity = 0.25;
    mesh.castShadow = false;
  } else if (/Seat_Number/.test(n)) {
    m.transparent = false; m.alphaTest = 0.5; m.depthWrite = true;
    mesh.castShadow = false;
  }
  // Keep the full silicone lattice close up. Past the subpixel threshold, integrate
  // its measured coverage into the LED colour to avoid aliasing across the field.
  if (n === 'M_Wall256_Silicone' || n === 'M_Wall256_Pixels') {
    const wire = n === 'M_Wall256_Silicone';
    mesh.castShadow = false;
    if (wire) {
      m.transparent = true;
      m.depthWrite = false;
      m.side = THREE.FrontSide;
    }
    m.customProgramCacheKey = () => wire ? 'lf256-guard' : 'lf256-led';
    m.onBeforeCompile = shader => {
      const code = wire
        ? 'diffuseColor.a *= 1.0 - lfFar;'
        : 'outgoingLight = mix(outgoingLight, outgoingLight * .8502 + vec3(.004,.006,.005), lfFar);';
      shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>',
        'float lfFar = smoothstep(4.6, 15.0, length(vViewPosition));\n' + code + '\n#include <opaque_fragment>');
    };
  }
  if (/^M_Logo_(BigBoard|Backstop_LED|LineScore413)/.test(n) && m.map) {
    m.emissiveMap = m.map; m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.9;
  } else if (n === 'M_LED_Ribbon' || n === 'M_Light_Panel' || n === 'M_LineScore_Led' || n === 'M_Clock_Orange' || n === 'M_Facade_PinkLight') {
    m.emissive.copy(m.color); m.emissiveIntensity = 1.0;
    if (n === 'M_Light_Panel' && !lampMats.includes(m)) lampMats.push(m);
  } else if (n === 'M_Lamp_Warm') {   // v107: 지붕 밑 주황 업라이트 앞 유리
    m.emissive.setHex(WARM_COL); m.emissiveIntensity = gameLights.level * 4;
    mesh.castShadow = false;
    if (!gameLights.warmMats.includes(m)) gameLights.warmMats.push(m);
  } else if (n === 'M_Lamp_LED') {   // v106: 경기장 LED 투광등 앞 유리 — 경기 조명이 켜지면 발광
    m.emissive.setHex(LIGHT_COL); m.emissiveIntensity = gameLights.level * 8;
    mesh.castShadow = false;
    if (!gameLights.mats.includes(m)) gameLights.mats.push(m);
  } else if (n === 'M_Crown_NeonW') {   // v129: 빅보드 상단 인천대교·비행기·배 네온사인 채널
    m.emissive.setHex(0xdff4ff); m.emissiveIntensity = 0.06;
    if (!crownNeonMats.some((c) => c.mat === m)) crownNeonMats.push({ mat: m, day: 0.06, night: 1.55 });
  } else if (n === 'M_Crown_LogoRed') {   // v129: 빅보드 상단 SSG Landers 빨간 입체 로고
    m.emissive.setHex(0xff1e26); m.emissiveIntensity = 0.08;
    if (!crownNeonMats.some((c) => c.mat === m)) crownNeonMats.push({ mat: m, day: 0.08, night: 1.95 });
  } else if (n === 'M_Crown_LogoGold') {   // v129: 빅보드 상단 SSG Landers 노란 별·궤적
    m.emissive.setHex(0xffc61c); m.emissiveIntensity = 0.08;
    if (!crownNeonMats.some((c) => c.mat === m)) crownNeonMats.push({ mat: m, day: 0.08, night: 1.95 });
  } else if (n === 'M_Crown_Blue') {   // v129: 비행기·배 내부 하늘색 루버(야간 네온 반사)
    m.emissive.setHex(0x4cb8e8); m.emissiveIntensity = 0.0;
    if (!crownNeonMats.some((c) => c.mat === m)) crownNeonMats.push({ mat: m, day: 0.0, night: 0.55 });
  }
}

const SKY_DOOR_DATA = [
  ["R18",17.622295,-79.992052,-0.550695,-0.834707,17.223201,-79.707186],
  ["R17",14.128866,-77.687261,-0.550699,-0.834704,13.729774,-77.402394],
  ["R16",10.635432,-75.38247,-0.550699,-0.834704,10.23634,-75.097604],
  ["R15",7.142003,-73.077671,-0.550693,-0.834708,6.742909,-72.792812],
  ["R14",3.648581,-70.772879,-0.550694,-0.834707,3.249487,-70.488021],
  ["R13",0.155145,-68.468081,-0.550695,-0.834707,-0.243949,-68.183215],
  ["R12",-3.338278,-66.163296,-0.550693,-0.834708,-3.737372,-65.878438],
  ["R11",-6.831716,-63.858492,-0.550694,-0.834707,-7.23081,-63.573633],
  ["R10",-10.325147,-61.553704,-0.5507,-0.834703,-10.724239,-61.268834],
  ["R9",-13.818577,-59.248916,-0.550693,-0.834708,-14.217672,-58.96405],
  ["R8",-17.313054,-56.943425,-0.550694,-0.834707,-17.712147,-56.658559],
  ["R7",-21.259075,-54.82835,-0.397473,-0.917614,-21.701551,-54.617069],
  ["R6",-26.028648,-52.86021,-0.405466,-0.91411,-26.469265,-52.645081],
  ["R5",-30.955099,-49.971367,-0.556504,-0.830845,-31.352196,-49.683727],
  ["R4",-36.051384,-45.37355,-0.797371,-0.60349,-36.332745,-44.971973],
  ["R3",-39.972706,-39.78656,-0.839347,-0.543596,-40.223957,-39.365494],
  ["R2",-43.340538,-34.019432,-0.885898,-0.463881,-43.551895,-33.576992],
  ["R1",-46.116566,-28.082363,-0.924038,-0.382301,-46.287262,-27.622704],
  ["C1",-49.117237,-19.285156,-0.965174,-0.261608,-49.228054,-18.807512],
  ["C2",-51.653637,2.238502,-0.999531,0.030619,-51.620644,2.727721],
  ["L1",-46.044308,28.256273,-0.923045,0.384691,-45.839195,28.701641],
  ["L2",-43.254757,34.182644,-0.884706,0.466149,-43.010418,34.607758],
  ["L3",-39.872253,39.941101,-0.837931,0.545776,-39.589741,40.341866],
  ["L4",-35.934639,45.526684,-0.792691,0.609623,-35.621658,45.904129],
  ["L5",-30.841696,50.048611,-0.556808,0.830641,-30.424658,50.306496],
  ["L6",-25.8901,52.920662,-0.402004,0.915638,-25.434202,53.101162],
  ["L7",-21.126003,54.886295,-0.40019,0.916432,-20.669748,55.065895],
  ["L8",-16.903559,57.213593,-0.550694,0.834707,-16.48464,57.468407],
  ["L9",-13.410122,59.518388,-0.550694,0.834707,-12.991203,59.773202],
  ["L10",-9.916686,61.823191,-0.550699,0.834704,-9.497768,62.078009],
  ["L11",-6.423267,64.127977,-0.550693,0.834708,-6.004348,64.382791],
  ["L12",-2.929839,66.43277,-0.5507,0.834704,-2.510922,66.687591],
  ["L13",0.563595,68.737576,-0.550694,0.834707,0.982514,68.992391],
  ["L14",4.05703,71.042361,-0.550692,0.834708,4.475949,71.297176],
  ["L15",7.550456,73.347162,-0.550694,0.834707,7.969375,73.601976],
  ["L16",11.043882,75.651962,-0.550699,0.834704,11.462798,75.906783],
  ["L17",14.537312,77.956754,-0.550694,0.834707,14.956231,78.211568],
  ["L18",18.030768,80.261567,-0.550694,0.834707,18.449687,80.516381],
];
// 3F suite entries use the same hinge coordinates (in metres) as the Blender model.
const galleryDoors = [];
function bindGalleryDoors(group) {
  for (const [key, x, y, nx, ny, hx, hy] of SKY_DOOR_DATA) {
    const leaf = group.getObjectByName('SM_Sky209_Leaf_' + key);
    if (!leaf) continue;
    const pivot = new THREE.Group();
    pivot.position.copy(fromBlender(hx * 100, hy * 100, 0));
    group.add(pivot);
    pivot.add(leaf);
    leaf.position.sub(pivot.position);
    leaf.traverse(o => { if (o.isMesh) o.castShadow = false; });
    galleryDoors.push({ pivot, x, y, nx, ny, amount: 0 });
  }
}
function updateGalleryDoors(p, dt) {
  let changed = false;
  for (const d of galleryDoors) {
    if (!d.amount && (p.y < 16.72 || p.y > 18.90)) continue;
    const x = p.x - d.x, y = -p.z - d.y;
    const depth = x * d.nx + y * d.ny;
    const lateral = y * d.nx - x * d.ny;
    const nearDoor = p.y > 16.72 && p.y < 18.90 && Math.abs(lateral) < (d.amount ? .85 : .66)
      && depth < (d.amount ? 1.25 : 1.05) && depth > -1.74;
    const a = Math.max(0, Math.min(1, d.amount + (nearDoor ? 1 : -1) * dt * 4.1));
    if (d.amount === a) continue;
    d.amount = a;
    d.pivot.rotation.y = a*a*(3-2*a)*Math.PI/2;
    d.pivot.updateMatrixWorld(true);
    changed = true;
  }
  return changed;
}
// Only the two surveyed lobbies are destinations. No unverified intermediate stop.
const liftAction = $('skyLift');
function skyLobby(p, yaw) {
  const x = p.x, y = -p.z;
  if (p.y > 8.15 && p.y < 10.1 && Math.abs(x + 60.60) < 1.42 &&
      y > -2.10 && y < .86 && Math.sin(yaw) > .26) return 1;
  if (p.y > 17.15 && p.y < 19.1 && x < -51.71 && x > -53.86 &&
      Math.abs(y) < 2.60 && Math.cos(yaw) < -.26) return 3;
  return 0;
}
function offerLift() {
  const floor = skyLobby(state.pos, state.yaw);
  if (liftAction.dataset.floor === String(floor)) return;
  liftAction.dataset.floor = String(floor);
  liftAction.hidden = !floor;
  if (floor) liftAction.textContent = '승강기 · ' + (floor === 1 ? '3층 스카이박스로' : '1층 로비로') + (matchMedia('(pointer: coarse)').matches ? '' : ' (F)');
}
function goSky(x, y, h, yaw, label) {
  cancelFly();
  closePanelIfNarrow();
  setView(fromBlender(x,y,h),yaw,-3);
  if (state.mode === 'walk') landy.reset(state);
  state.grounded = false;
  state.lastSafe.copy(state.pos);
  state.lastSafe.y -= EYE;
  writeHash(true);
  offerLift();
  toast(label);
}
function rideLift() {
  const floor = skyLobby(state.pos, state.yaw);
  if (floor === 1) goSky(-52.75, -1.40, 18.312, 72, '3층 · 스카이박스');
  if (floor === 3) goSky(-60.60, -.71, 9.36, -92, '1층 · 스카이박스 게이트');
}
liftAction.addEventListener('click', rideLift);
$('sky1').addEventListener('click', () => goSky(-60.60, -1.32, 9.36, 90, '스카이박스 게이트 · 1층'));
$('sky3').addEventListener('click', () => goSky(-52.14, -1.42, 18.312, 180, '스카이박스 · 3층'));
$('hall309').addEventListener('click', () => goSky(-61.64, -9.53, 22.80, 91.56, '4층 중앙 통로 · 309번 앞'));


// Left-field photo stops. The 112B view is above the bullpen.
function showPhotoStop(x, y, z, yaw, pitch, title) {
  cancelFly(); closePanelIfNarrow();
  setMode('fly', true);
  setView(fromBlender(x, y, z), yaw, pitch);
  writeHash(true); offerLift(); toast(title);
}
$('dugout1B').addEventListener('click', () => showPhotoStop(3.28928, -29.50219, 0.88, 147.94437, -4.19944, '1루 홈 덕아웃'));
$('dugout3B').addEventListener('click', () => showPhotoStop(-7.53701, 22.32358, 0.88, 36.05855, -4.64922, '3루 원정 덕아웃'));
$('lf229fr3').addEventListener('click', () => showPhotoStop(36.56004, 46.49275, 2.2, 113.0228, -13.0308, '3루 프렌들리존 입구'));
$('lf229top').addEventListener('click', () => showPhotoStop(27.80854, 62.16364, 9.36, -59.61898, -29.03519, '31B·118B 계단'));
$('lf230rim').addEventListener('click', () => showPhotoStop(64.96734, 78.41279, 9.36, -58.81802, -32.50246, '115B 끝계단'));
$('lf230well').addEventListener('click', () => showPhotoStop(71.65755, 68.68993, 9.93, 117.22809, -37.32447, '115B 하부 전경'));
$('lf231join').addEventListener('click', () => showPhotoStop(67.69444, 80.87091, 9.36, -163.519, -0.1837, '115B 뒤 중간 통로'));
$('lf231edge').addEventListener('click', () => showPhotoStop(68.06036, 87.76138, 14.7, -164.7742, -2.3315, '207B·그린존 경계'));
$('lf232deck').addEventListener('click', () => showPhotoStop(54.4, 59.3, 29.2, 106.1, -32.3, '207B 뒤 전경'));
$('lf232lawn').addEventListener('click', () => showPhotoStop(74.67208, 89.09818, 14.35823, -157.77597, -2.70558, '그린존 잔디 경사'));
$('lf232hut').addEventListener('click', () => showPhotoStop(80.875, 87.94944, 14.63, 101.30548, -2.73499, '그린존 초가정자'));
$('lf2390').addEventListener('click', () => showPhotoStop(61.44402, 61.47233, 16.7, 122.37323, -69.48357, '3루 앞벽 전체'));
$('lf2391').addEventListener('click', () => showPhotoStop(64.39794, 63.80455, 6.92, 108.78911, -35.64475, '115B 앞줄'));
$('lf2392').addEventListener('click', () => showPhotoStop(55.76889, 57.90787, 5.52, 105.01803, -33.9513, '116B 앞줄'));
$('lf2393').addEventListener('click', () => showPhotoStop(64.62456, 65.36774, 7.89, 64.88654, -54.87424, '좌익 폴 연결벽'));
$('lf2394').addEventListener('click', () => showPhotoStop(63.377, 71.25362, 6.75, -61.45653, -47.82858, '115B 계단참'));
$('lf2380').addEventListener('click', () => showPhotoStop(-13.92018, 35.69933, 9.34, -56.58514, -19.39781, '23B 휠체어석'));
$('lf2381').addEventListener('click', () => showPhotoStop(-11.96857, 35.50136, 8.58, -21.96916, -11.92598, '23B 동반석'));
$('lf2382').addEventListener('click', () => showPhotoStop(-8.08473, 39.72898, 9.42, -80.41704, -37.55403, '25B 휠체어석'));
$('lf2383').addEventListener('click', () => showPhotoStop(28.07972, 61.74354, 9.36, -56.39479, -46.02788, '31B·118B 계단'));
$('lf2384').addEventListener('click', () => showPhotoStop(65.09085, 78.21024, 9.36, -86.76993, -34.86848, '115B 끝계단'));
$('lf2370').addEventListener('click', () => showPhotoStop(63.24435, 66.7334, 5.01, -152.8291, -16.1739, '115B 앞줄과 통로'));
$('lf2371').addEventListener('click', () => showPhotoStop(63.99706, 68.06297, 5.49678, 50.5177, -16.3474, '폴 옆 경사 난간'));
$('lf2372').addEventListener('click', () => showPhotoStop(37.98673, 69.6811, 9.315, -57.2502, -35.0958, '117B 구역 안내'));
$('lf2373').addEventListener('click', () => showPhotoStop(73.79707, 74.35268, 6.15, -111.8214, -21.6862, '114B 불펜 앞'));
$('lf2374').addEventListener('click', () => showPhotoStop(134.78001, 19.79644, 9.336, -142.2008, -23.8986, '107B 중계단'));
$('lf236entry').addEventListener('click', () => showPhotoStop(36.58125, 82.08816, 14.78, 171.8622, -2.7265, '207B 뒤 본관 진입부'));
$('lf236inside').addEventListener('click', () => showPhotoStop(26.88412, 78.44595, 14.6, 43.3512, -0.8238, '2층 복도에서 그린존 방향'));
$('lf233plan').addEventListener('click', () => showPhotoStop(49.07758, 85.30091, 45.0, 123.4108, -89.9857, '3루·그린존 평면'));
$('lf233curve').addEventListener('click', () => showPhotoStop(38.20805, 68.54552, 11.2, 33.693, -3.5001, '208B에서 외야 방향'));
$('lf233upper').addEventListener('click', () => showPhotoStop(20.96533, 70.34793, 14.58, 68.3057, -1.23656, '3루 2층 후면 통로'));
$('lf235down').addEventListener('click', () => showPhotoStop(65.09085, 78.21024, 9.36, -86.76993, -34.86848, '115B 계단 위에서'));
$('lf234lower').addEventListener('click', () => showPhotoStop(65.59028, 69.36073, 5.19, 93.2301, 14.23833, '115B 폴 옆 계단'));
$('lf234trail').addEventListener('click', () => showPhotoStop(58.47487, 84.14628, 14.13988, 25.15397, -1.59784, '그린존 돌길 입구'));
$('lf234deck').addEventListener('click', () => showPhotoStop(126.63303, 65.66474, 13.112, 135.98016, -1.7752, '전광판 옆 돌길'));
$('lf214gate').addEventListener('click', () => showPhotoStop(161.9472, -3.48861, 13.09, -178.05191, 1.45251, '7번 게이트'));
$('lf214till').addEventListener('click', () => showPhotoStop(156.18311, -14.35083, 13.16, 133.1776, -8.73517, '랜더스샵'));
$('lf214walk').addEventListener('click', () => showPhotoStop(155.59563, -14.14068, 13.14, -95.02171, -3.74905, '상품 통로'));
$('lf215deck').addEventListener('click', () => showPhotoStop(139.15171, 40.25305, 13.05, -157.41846, -10.1378, '로케트 파티덱'));
$('lf215outdoor').addEventListener('click', () => showPhotoStop(142.68918, 53.87792, 15.99, -101.09345, -5.18694, '테라스'));
$('lf215room').addEventListener('click', () => showPhotoStop(150.98099, 35.63203, 16.0, -93.06503, -0.95953, '크리스피크림'));
$('lf216one').addEventListener('click', () => showPhotoStop(-6.24776, -119.39854, 13.65, 92.27217, 13.78461, '1루 외벽'));
$('lf216three').addEventListener('click', () => showPhotoStop(-17.034, 120.271, 13.87, -90.27341, 9.76328, '3루 외벽'));
$('lf216steps').addEventListener('click', () => showPhotoStop(-28.29717, -95.05585, 14.33, 31.03535, 7.4214, '4층 바깥계단'));
$('lf217ticket').addEventListener('click', () => showPhotoStop(177.35186, 17.37755, 13.19, 81.06756, 3.09348, '외야 매표소'));
$('lf217kiosk').addEventListener('click', () => showPhotoStop(168.26407, 33.79293, 13.21, -10.35671, -5.71051, '무인발권기'));
$('lf217rear').addEventListener('click', () => showPhotoStop(183.96847, -2.26931, 13.26, 175.4851, 16.07676, '빅보드 후면'));
$('lf218covered').addEventListener('click', () => showPhotoStop(148.94512, -14.82715, 13.15, 92.05573, -0.2153, '빅보드 통로'));
$('lf218cards').addEventListener('click', () => showPhotoStop(148.79229, 26.73167, 13.13, 39.06202, -2.43893, '포토카드존'));
$('lf218food').addEventListener('click', () => showPhotoStop(148.87822, -10.50693, 13.1, -60.33043, -0.79555, '외야 매장'));
$('lf220wide').addEventListener('click', () => showPhotoStop(-32.4, 0.03, 31.6, -0.01989, -19.50245, '홈 뒤 전경'));
$('lf220field').addEventListener('click', () => showPhotoStop(20.2, 0, 58, 0.0, -89.93085, '내야 위에서'));
$('lf220first').addEventListener('click', () => showPhotoStop(18.48, -18.9, 1.53, -10.35905, -57.69151, '1루 베이스'));
$('lf220press').addEventListener('click', () => showPhotoStop(90.24, 56.89, 6.99, 58.07598, -2.25648, '112B 정면'));
$('lf219shops').addEventListener('click', () => showPhotoStop(-17.48168, 65.35993, 14.61, 14.79281, 1.09216, '5번 게이트 매장'));
$('lf219mart').addEventListener('click', () => showPhotoStop(-6.53603, 72.55737, 14.6, -27.86607, 1.15135, '206번 편의점'));
$('lf219coffee').addEventListener('click', () => showPhotoStop(-24.249, 60.76341, 14.57, -82.71059, 1.74696, '자담치킨·커피'));
$('locker207').addEventListener('click', () =>
  showPhotoStop(34.9766, 88.69688, 14.78, 116.81, -1.198, '207B · 라커룸 포토존과 최정존'));
$('beyond112').addEventListener('click', () =>
  showPhotoStop(91.95, 60.49, 8.65, 56.55, -5.6, '112B · BEYOND 500 홈런 존'));

$('alohaStair').addEventListener('click', () =>
  showPhotoStop(-10.9889, 21.9017, 2.7700, -61.79, -35.15, '알로하 카페 · 입구 계단'));
$('alohaCafe').addEventListener('click', () =>
  showPhotoStop(-13.7528, 20.0799, 0.5150, -99.82, -7.31, '알로하 카페 · B1 알로하'));
$('alohaView').addEventListener('click', () =>
  showPhotoStop(-14.2025, 3.6574, 0.4750, -14.44, 3.83, '알로하 카페 · 관람창'));

// 걷기 전용. 3루 하단 지주 사이로 충돌 광선이 빠져나가지 않도록
// 상부 손잡이 바로 아래까지 수직면을 잇는다. 단위는 모델과 같은 cm.
function addWalkGuard(details, name, paths) {
  const positions = [], indices = [];
  for (const path of paths) {
    const start = positions.length;
    for (const [x,y,z,top] of path) {
      const i = positions.length / 3;
      if (positions.length > start) indices.push(i-2,i-1,i, i,i-1,i+1);
      positions.push(x,z,-y, x,top,-y);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  const guard = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({visible:false}));
  guard.name = name;
  details.add(guard);
}

function addThirdBaseGuard(details) {
  // 115B~117B 필드 쪽 난간을 따라 이어지는 보행 경계
  if (details.getObjectByName('SM_Front237_FieldRail')) {
    addWalkGuard(details, 'Front237WalkGuard', [
  [
    [
      5210.92773,
      5878.80127,
      80.0,
      192.0
    ],
    [
      5233.41016,
      5893.75391,
      80.0,
      196.97
    ],
    [
      5261.7207,
      5912.58203,
      80.0,
      203.23
    ],
    [
      5290.03125,
      5931.41064,
      80.0,
      209.49
    ],
    [
      5318.34229,
      5950.23926,
      80.0,
      215.75
    ],
    [
      5321.67285,
      5952.45459,
      121.0,
      216.49
    ],
    [
      5341.32666,
      5966.24561,
      121.0,
      220.91
    ],
    [
      5346.14453,
      5969.83838,
      121.0,
      222.01
    ],
    [
      5373.4458,
      5990.19775,
      121.0,
      228.27
    ],
    [
      5380.67236,
      5995.58691,
      121.0,
      229.93
    ],
    [
      5400.74658,
      6010.55664,
      121.0,
      234.53
    ],
    [
      5428.04736,
      6030.91553,
      121.0,
      240.79
    ],
    [
      5455.34863,
      6051.27539,
      121.0,
      247.05
    ],
    [
      5469.80225,
      6062.05371,
      121.0,
      250.36
    ],
    [
      5482.04248,
      6072.5542,
      121.0,
      253.31
    ],
    [
      5508.00244,
      6094.94678,
      121.0,
      259.57
    ],
    [
      5521.74512,
      6106.80176,
      162.0,
      262.88
    ],
    [
      5530.90771,
      6114.70508,
      162.0,
      265.09
    ],
    [
      5534.19824,
      6116.98096,
      162.0,
      265.83
    ],
    [
      5548.18213,
      6126.65479,
      162.0,
      268.96
    ],
    [
      5562.1665,
      6136.32861,
      162.0,
      272.09
    ],
    [
      5590.13477,
      6155.67627,
      162.0,
      278.35
    ],
    [
      5596.71582,
      6160.22803,
      162.0,
      279.82
    ],
    [
      5613.40039,
      6171.25635,
      162.0,
      283.51
    ],
    [
      5618.57373,
      6174.31006,
      162.0,
      284.61
    ],
    [
      5647.8916,
      6191.61279,
      162.0,
      290.87
    ],
    [
      5677.20898,
      6208.91553,
      162.0,
      297.13
    ],
    [
      5692.72998,
      6218.07568,
      162.0,
      300.44
    ],
    [
      5705.65088,
      6227.54541,
      162.0,
      303.39
    ],
    [
      5723.4165,
      6240.56592,
      162.0,
      307.44
    ],
    [
      5731.49219,
      6246.48438,
      195.85715,
      309.28
    ],
    [
      5733.10742,
      6247.66846,
      195.85715,
      309.65
    ],
    [
      5747.64355,
      6258.32178,
      195.85715,
      312.96
    ],
    [
      5761.23193,
      6266.7793,
      195.85715,
      315.91
    ],
    [
      5790.10791,
      6284.75146,
      195.85715,
      322.17
    ],
    [
      5818.9834,
      6302.72363,
      195.85715,
      328.43
    ],
    [
      5847.85889,
      6320.69678,
      195.85715,
      334.69
    ],
    [
      5849.55762,
      6321.75342,
      195.85715,
      335.06
    ],
    [
      5866.396,
      6332.54834,
      195.85715,
      338.74
    ],
    [
      5876.10205,
      6339.62793,
      195.85715,
      340.95
    ],
    [
      5892.27783,
      6351.42773,
      195.85715,
      344.63
    ],
    [
      5903.60059,
      6359.6875,
      195.85715,
      347.21
    ],
    [
      5906.83545,
      6362.04736,
      229.71428,
      347.95
    ],
    [
      5931.09912,
      6379.74707,
      229.71428,
      353.47
    ],
    [
      5958.59814,
      6399.80664,
      229.71428,
      359.73
    ],
    [
      5971.53857,
      6409.24561,
      229.71428,
      362.68
    ],
    [
      5974.72949,
      6411.67285,
      263.57144,
      363.41
    ],
    [
      5985.89844,
      6420.1665,
      263.57144,
      365.99
    ],
    [
      5987.49414,
      6421.37939,
      263.57144,
      366.36
    ],
    [
      6013.3291,
      6440.32861,
      263.57144,
      372.25
    ],
    [
      6040.7793,
      6460.46191,
      263.57144,
      378.51
    ],
    [
      6056.92676,
      6472.30469,
      263.57144,
      382.19
    ],
    [
      6068.229,
      6480.59521,
      263.57144,
      384.77
    ],
    [
      6084.37646,
      6492.43799,
      263.57144,
      388.45
    ],
    [
      6095.26807,
      6501.35156,
      263.57144,
      391.03
    ],
    [
      6121.78613,
      6522.89746,
      263.57144,
      397.29
    ],
    [
      6142.06445,
      6539.37402,
      297.42856,
      402.08
    ],
    [
      6148.3042,
      6544.44336,
      297.42856,
      403.55
    ],
    [
      6154.54395,
      6549.51318,
      297.42856,
      405.02
    ],
    [
      6176.16602,
      6563.95215,
      297.42856,
      409.81
    ],
    [
      6197.78857,
      6578.3916,
      297.42856,
      414.6
    ],
    [
      6204.44141,
      6582.83447,
      297.42856,
      416.07
    ],
    [
      6232.7168,
      6601.7168,
      297.42856,
      422.33
    ],
    [
      6254.33936,
      6616.15576,
      297.42856,
      427.12
    ],
    [
      6260.67236,
      6621.08398,
      297.42856,
      428.59
    ],
    [
      6268.58789,
      6627.24463,
      297.42856,
      430.43
    ],
    [
      6286.52148,
      6643.64355,
      297.42856,
      434.85
    ],
    [
      6310.43262,
      6665.50977,
      331.28571,
      440.74
    ],
    [
      6311.92676,
      6666.87646,
      331.28571,
      441.11
    ],
    [
      6335.83789,
      6688.74219,
      331.28571,
      447.0
    ],
    [
      6337.33203,
      6690.10889,
      331.28571,
      447.0
    ],
    [
      6344.8042,
      6696.94189,
      331.28571,
      447.0
    ],
    [
      6352.58447,
      6703.30762,
      331.28571,
      447.0
    ],
    [
      6362.65479,
      6713.46631,
      331.28571,
      447.0
    ],
    [
      6387.11182,
      6738.13623,
      331.28571,
      447.0
    ],
    [
      6388.55078,
      6739.58789,
      331.28571,
      447.0
    ],
    [
      6420.07666,
      6772.52686,
      331.28571,
      447.0
    ],
    [
      6446.68164,
      6807.87939,
      331.28571,
      447.0
    ],
    [
      6450.3877,
      6812.354,
      331.28571,
      447.0
    ],
    [
      6463.35693,
      6828.01221,
      331.28571,
      447.0
    ],
    [
      6481.88525,
      6850.38184,
      331.28571,
      447.0
    ],
    [
      6514.15674,
      6887.2373,
      331.28571,
      447.0
    ],
    [
      6525.93701,
      6899.65332,
      331.28571,
      447.0
    ],
    [
      6548.24854,
      6921.33203,
      331.28571,
      447.0
    ],
    [
      6568.67725,
      6940.8208,
      331.28571,
      447
    ],
    [
      6581.64111,
      6956.4873,
      331.28571,
      447
    ],
    [
      6611.10693,
      6992.09619,
      331.28571,
      447
    ]
  ]
]);
  }
  if (details.getObjectByName('SM_Trail234_Border')) {
    addWalkGuard(details, 'Trail234WalkGuard', [
  [
    [
      13242.234,
      6409.695,
      1149.0,
      1239.0
    ],
    [
      13151.273,
      6528.655,
      1149.0,
      1239.0
    ],
    [
      13060.312,
      6647.615,
      1149.0,
      1239.0
    ],
    [
      12965.254,
      6764.253,
      1149.0,
      1239.0
    ],
    [
      12870.197,
      6880.892,
      1149.0,
      1239.0
    ],
    [
      12771.025,
      6995.048,
      1151.31,
      1241.31
    ],
    [
      12671.854,
      7109.203,
      1153.63,
      1243.63
    ],
    [
      12568.543,
      7220.711,
      1158.16,
      1248.16
    ],
    [
      12465.233,
      7332.218,
      1162.69,
      1252.69
    ],
    [
      12357.77,
      7440.898,
      1167.29,
      1257.29
    ],
    [
      12250.307,
      7549.578,
      1171.89,
      1261.89
    ],
    [
      12138.676,
      7655.25,
      1176.56,
      1266.56
    ],
    [
      12027.045,
      7760.921,
      1181.23,
      1271.23
    ],
    [
      11911.243,
      7863.388,
      1185.97,
      1275.97
    ],
    [
      11795.441,
      7965.855,
      1190.71,
      1280.71
    ],
    [
      11675.475,
      8064.912,
      1195.51,
      1285.51
    ],
    [
      11555.507,
      8163.968,
      1200.31,
      1290.31
    ],
    [
      11431.379,
      8259.406,
      1205.17,
      1295.17
    ],
    [
      11307.252,
      8354.845,
      1210.03,
      1300.03
    ],
    [
      11178.984,
      8446.442,
      1214.95,
      1304.95
    ],
    [
      11050.717,
      8538.04,
      1219.86,
      1309.86
    ],
    [
      10918.34,
      8625.566,
      1224.83,
      1314.83
    ],
    [
      10785.962,
      8713.092,
      1229.8,
      1319.8
    ],
    [
      10649.518,
      8796.308,
      1234.81,
      1324.81
    ],
    [
      10513.074,
      8879.523,
      1239.82,
      1329.82
    ],
    [
      10419.438,
      8931.963,
      1243.19,
      1333.19
    ],
    [
      10325.803,
      8984.401,
      1246.56,
      1336.56
    ],
    [
      10232.166,
      9036.84,
      1249.93,
      1339.93
    ],
    [
      10135.903,
      9086.072,
      1253.33,
      1343.33
    ],
    [
      10039.64,
      9135.305,
      1256.72,
      1346.72
    ],
    [
      9943.377,
      9184.536,
      1260.12,
      1350.12
    ],
    [
      9844.543,
      9230.389,
      1263.53,
      1353.53
    ],
    [
      9745.71,
      9276.24,
      1266.94,
      1356.94
    ],
    [
      9646.876,
      9322.092,
      1270.36,
      1360.36
    ],
    [
      9545.545,
      9364.387,
      1273.78,
      1363.78
    ],
    [
      9444.214,
      9406.68,
      1277.21,
      1367.21
    ],
    [
      9342.883,
      9448.975,
      1280.64,
      1370.64
    ],
    [
      9239.135,
      9487.532,
      1284.08,
      1374.08
    ],
    [
      9135.386,
      9526.091,
      1287.52,
      1377.52
    ],
    [
      9031.637,
      9564.648,
      1290.96,
      1380.96
    ],
    [
      8925.566,
      9599.289,
      1294.4,
      1384.4
    ],
    [
      8819.496,
      9633.931,
      1297.84,
      1387.84
    ],
    [
      8713.427,
      9668.571,
      1301.29,
      1391.29
    ],
    [
      8605.145,
      9699.115,
      1304.73,
      1394.73
    ],
    [
      8496.863,
      9729.66,
      1308.17,
      1398.17
    ],
    [
      8388.582,
      9760.204,
      1311.61,
      1401.61
    ],
    [
      8278.213,
      9786.472,
      1312.07,
      1402.07
    ],
    [
      8167.843,
      9812.74,
      1312.54,
      1402.54
    ],
    [
      8057.474,
      9839.008,
      1313.0,
      1403.0
    ],
    [
      7945.155,
      9860.823,
      1313.0,
      1403.0
    ],
    [
      7832.836,
      9882.639,
      1313.0,
      1403.0
    ],
    [
      7720.517,
      9904.454,
      1313.0,
      1403.0
    ],
    [
      7583.947,
      9925.484,
      1313.0,
      1403.0
    ],
    [
      7447.378,
      9946.516,
      1313.0,
      1403.0
    ],
    [
      7394.818,
      9941.798,
      1313.0,
      1403.0
    ],
    [
      7245.551,
      9945.932,
      1313.0,
      1403.0
    ],
    [
      7125.449,
      9946.158,
      1313.0,
      1403.0
    ],
    [
      7005.347,
      9946.386,
      1313.0,
      1403.0
    ],
    [
      6851.262,
      9936.107,
      1313.0,
      1403.0
    ],
    [
      6697.177,
      9925.828,
      1313.0,
      1403.0
    ],
    [
      6589.911,
      9898.061,
      1313.0,
      1403.0
    ],
    [
      6482.646,
      9870.293,
      1313.0,
      1403.0
    ],
    [
      6375.381,
      9842.525,
      1313.0,
      1403.0
    ]
  ]
]);
  }
  if (details.getObjectByName('SM_Visitor_Rails')) {
    addWalkGuard(details, 'Arc233CentreGuard', [[
      [2572.678, 6349.406, 856, 942],
      [2540.484, 6398.204, 899, 985],
      [2508.289, 6447.002, 942, 1028],
      [2476.095, 6495.8, 985, 1071],
      [2443.9, 6544.598, 1028, 1114],
      [2411.705, 6593.396, 1071, 1157],
      [2369.852, 6656.834, 1114, 1200],
      [2327.999, 6720.272, 1157, 1243],
      [2286.146, 6783.709, 1200, 1286],
      [2244.293, 6847.147, 1243, 1329],
      [2202.44, 6910.584, 1286, 1372]
    ], [[2571.932, 6345.089, 850, 942], [2576.94, 6348.393, 850, 942]]]);
  }
  // 207B 끝계단 쪽 난간에서 그린존 전면으로 이어지는 상단 모서리.
  if (details.getObjectByName('SM_Field3_Edge231')) {
    addWalkGuard(details, 'GreenCornerWalkGuard', [
  [
    [
      5566.766,
      8739.429,
      1240.0,
      1351.0
    ],
    [
      5599.162,
      8623.284,
      1240.0,
      1351.0
    ],
    [
      5628.036,
      8512.479,
      1240.0,
      1351.0
    ],
    [
      5668.151,
      8384.631,
      1240.0,
      1351.0
    ],
    [
      5710.834,
      8252.892,
      1240.0,
      1351.0
    ],
    [
      5757.565,
      8115.019,
      1240.0,
      1351.0
    ],
    [
      5784.012,
      8022.927,
      1240.0,
      1351.0
    ],
    [
      5804.039,
      8027.251,
      1240.0,
      1351.0
    ],
    [
      5829.054,
      8036.725,
      1240.0,
      1351.0
    ],
    [
      5854.11,
      8046.138,
      1240.0,
      1351.0
    ],
    [
      5879.208,
      8055.486,
      1240.0,
      1351.0
    ],
    [
      5904.348,
      8064.771,
      1240.0,
      1351.0
    ],
    [
      5929.531,
      8073.99,
      1240.0,
      1351.0
    ],
    [
      5954.759,
      8083.143,
      1240.0,
      1351.0
    ],
    [
      5980.031,
      8092.228,
      1240.0,
      1351.0
    ],
    [
      6005.349,
      8101.244,
      1240.0,
      1351.0
    ],
    [
      6027.848,
      8109.184,
      1240.0,
      1351.0
    ],
    [
      6050.385,
      8117.069,
      1240.0,
      1351.0
    ],
    [
      6072.959,
      8124.896,
      1240.0,
      1351.0
    ],
    [
      6095.57,
      8132.667,
      1240.0,
      1351.0
    ],
    [
      6118.221,
      8140.381,
      1240.0,
      1351.0
    ],
    [
      6140.91,
      8148.035,
      1240.0,
      1351.0
    ],
    [
      6163.638,
      8155.629,
      1240.0,
      1351.0
    ],
    [
      6186.406,
      8163.163,
      1240.0,
      1351.0
    ],
    [
      6209.214,
      8170.635,
      1240.0,
      1351.0
    ],
    [
      6232.063,
      8178.046,
      1240.0,
      1351.0
    ],
    [
      6254.954,
      8185.395,
      1240.0,
      1351.0
    ],
    [
      6277.886,
      8192.68,
      1240.0,
      1351.0
    ],
    [
      6300.862,
      8199.9,
      1240.0,
      1351.0
    ],
    [
      6323.879,
      8207.056,
      1240.0,
      1351.0
    ],
    [
      6346.939,
      8214.146,
      1240.0,
      1351.0
    ],
    [
      6370.044,
      8221.17,
      1240.0,
      1351.0
    ],
    [
      6396.506,
      8223.105,
      1240.0,
      1351.0
    ]
  ]
]);
  }
  if (details.getObjectByName('SM_Park232_Guards')) {
    addWalkGuard(details, 'ParkRearWalkGuard', [
  [
    [
      4376.829,
      8072.796,
      1321.28,
      1420.28
    ],
    [
      4484.381,
      8124.044,
      1316.95,
      1415.95
    ],
    [
      4592.719,
      8174.099,
      1311.79,
      1410.79
    ],
    [
      4701.788,
      8223.047,
      1305.08,
      1404.08
    ],
    [
      4811.536,
      8270.966,
      1296.4,
      1395.4
    ],
    [
      4921.906,
      8317.942,
      1285.67,
      1384.67
    ],
    [
      5032.847,
      8364.055,
      1276.55,
      1375.55
    ],
    [
      5144.3,
      8409.387,
      1269.1,
      1368.1
    ],
    [
      5256.214,
      8454.023,
      1261.65,
      1360.65
    ],
    [
      5368.535,
      8498.042,
      1254.2,
      1353.2
    ],
    [
      5481.287,
      8541.407,
      1248.32,
      1347.32
    ]
  ],
  [
    [
      5481.47,
      8543.562,
      1240.45,
      1339.45
    ],
    [
      5466.193,
      8597.88,
      1240.45,
      1339.45
    ],
    [
      5455.58,
      8649.851,
      1240.45,
      1339.45
    ],
    [
      5440.308,
      8707.934,
      1240.45,
      1339.45
    ]
  ],
  [
    [
      3537.471,
      10044.146,
      1327.0,
      1426.0
    ],
    [
      3640.669,
      10060.234,
      1327.0,
      1426.0
    ],
    [
      3754.692,
      10059.914,
      1327.0,
      1426.0
    ],
    [
      3879.219,
      10043.676,
      1327.0,
      1426.0
    ],
    [
      4012.418,
      10014.291,
      1327.0,
      1426.0
    ],
    [
      4151.486,
      9976.01,
      1327.0,
      1426.0
    ],
    [
      4293.604,
      9933.106,
      1327.0,
      1426.0
    ],
    [
      4435.953,
      9889.855,
      1327.0,
      1426.0
    ],
    [
      4575.71,
      9850.529,
      1327.0,
      1426.0
    ],
    [
      4711.441,
      9817.307,
      1327.0,
      1426.0
    ],
    [
      4844.729,
      9787.787,
      1327.0,
      1426.0
    ],
    [
      4975.553,
      9762.004,
      1327.0,
      1426.0
    ],
    [
      5103.808,
      9740.113,
      1327.0,
      1426.0
    ],
    [
      5229.393,
      9722.271,
      1327.0,
      1426.0
    ],
    [
      5352.205,
      9708.63,
      1327.0,
      1426.0
    ],
    [
      5472.132,
      9699.361,
      1327.0,
      1426.0
    ],
    [
      5588.807,
      9695.023,
      1327.0,
      1426.0
    ],
    [
      5701.668,
      9696.465,
      1327.0,
      1426.0
    ],
    [
      5810.153,
      9704.54,
      1327.0,
      1426.0
    ],
    [
      5913.833,
      9719.899,
      1327.0,
      1426.0
    ],
    [
      6014.943,
      9739.153,
      1327.0,
      1426.0
    ],
    [
      6114.357,
      9760.977,
      1327.0,
      1426.0
    ],
    [
      6211.935,
      9785.585,
      1327.0,
      1426.0
    ],
    [
      6307.536,
      9813.188,
      1327.0,
      1426.0
    ],
    [
      6379.568,
      9836.566,
      1327.0,
      1426.0
    ]
  ]
]);
  }
  if (details.getObjectByName('SM_Field3_Handrail229')) {
    addWalkGuard(details, 'LowerThirdBaseWalkGuard', [[
      [3619.365, 4845.54, 100, 185],
      [3595.285, 4888.355, 100.0, 178.0],
      [3499.058, 5052.496, 182.0, 260.0],
      [2960.187, 5971.676, 656.0, 734.0],
      [2863.96, 6135.816, 757.14, 835.14]
    ]]);
  }
  // 115B 개구부 양쪽 경사와 L열 앞. 짧은 계단과 좌석 진입로는 열어 둔다.
  if (details.getObjectByName('SM_Field3_BayRail230')) {
    addWalkGuard(details, 'Bay115WalkGuard', [
  [
    [
      6612.03125,
      7001.73291,
      326.0,
      410.0
    ],
    [
      6582.43164,
      7526.21582,
      656.0,
      740.0
    ],
    [
      6587.10107,
      7534.57373,
      656.0,
      739.0
    ],
    [
      6746.50195,
      7575.92432,
      656.0,
      739.0
    ],
    [
      6901.66016,
      7623.7041,
      656.0,
      739.0
    ],
    [
      7053.53906,
      7676.45557,
      656.0,
      739.0
    ],
    [
      7062.20312,
      7667.86328,
      656.0,
      740.0
    ],
    [
      7052.88477,
      7362.39209,
      416.0,
      500.0
    ]
  ],
  [
    [
      7053.53906,
      7676.45557,
      656.0,
      739.0
    ],
    [
      7067.34668,
      7688.21289,
      656.0,
      739.0
    ],
    [
      7104.29883,
      7759.31494,
      656.0,
      739.0
    ],
    [
      7118.9707,
      7766.7666,
      656.0,
      739.0
    ]
  ]
]);
  }
}

// 3루 30B. Keep door transforms below the centimetre-scale root so walking
// uses the very same moving leaves as the visible geometry.
const suiteDoors = [];
function bindSuiteDoors(entrances) {
  const point = (x, y) => fromBlender(929.2267 + .834705*x - .550697*y,
                                      3065.9268 + .550697*x + .834705*y, 0);
  for (const [id, x, y, swing] of [
    ['Entry',930,2806,true], ['L1',1006,2729,false], ['L2',1277,2729,false],
    ['L3',1545,2729,false], ['L4',1731,2806,true],
  ]) {
    const leaf = entrances.getObjectByName('SM_Mini194_Door'+id);
    if (!leaf) continue;
    const pivot = new THREE.Group();
    const origin = point(x, swing ? 2852 : y);
    pivot.position.copy(origin);
    entrances.add(pivot);
    const keypad = id === 'Entry' && entrances.getObjectByName('SM_Mini194_Keypad');
    for (const node of [leaf, keypad]) {
      if (!node) continue;
      pivot.add(node);
      node.position.sub(origin);
      node.traverse(o => { if (o.isMesh) o.castShadow = false; });
    }
    suiteDoors.push({pivot, origin, center: point(x,y).multiplyScalar(.01), swing, amount:0});
  }
}
function updateSuiteDoors(p, dt) {
  let changed = false;
  for (const door of suiteDoors) {
    const dx = p.x - door.center.x, dy = door.center.z - p.z;
    const u = Math.abs(.834705*dx + .550697*dy);
    const v = Math.abs(.834705*dy - .550697*dx);
    const near = p.y > 13.15 && p.y < 15.5 &&
      (door.swing ? u < 1.32 && v < .66 : u < .66 && v < 1.18);
    const value = Math.max(0, Math.min(1, door.amount + (near ? 1 : -1)*dt*3.6));
    if (value === door.amount) continue;
    door.amount = value;
    const t = value*value*(3 - 2*value);
    if (door.swing) door.pivot.rotation.y = t*Math.PI/2;
    else door.pivot.position.copy(door.origin).addScaledVector(suiteSlideAxis, 86*t);
    door.pivot.updateMatrixWorld(true);
    changed = true;
  }
  return changed;
}
const suiteSlideAxis = fromBlender(.834705,.550697,0);

// ---------- 불러오기 ----------
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
if (lite) draco.setWorkerLimit(1);
const loader = new GLTFLoader().setDRACOLoader(draco);
let manifest = null;
let seatData = null;

// v104d: 지붕 그늘 — 환경광(하늘)은 지붕에 가려지지 않으므로, 의자마다 잰 하늘 보임(0~1, export_web.py)만큼
// 그 의자의 간접광(환경광·반구광)을 줄이고 가려진 만큼 색을 무채색 쪽으로 돌린다(그늘 속은 파란 하늘빛보다 주변 반사광).
// 해 직사광과 그림자는 그대로다. SKY_FLOOR = 완전히 가려져도 남는 반사광.
const SKY_FLOOR = 0.45;   // 410B Q06 13시 그늘 의자 면 sRGB (102,108,117) — 드론 98초 (99,101,110)·사진 410B (115,121,128) 사이
// 원래 좌석 번호로 질감을 골라 시야에 따라 인스턴스 순서가 달라져도 같은 질감을 유지한다.
function addSkyShade(mat, variants = 1) {
  const nv = variants.toFixed(1);
  const pick = variants > 1 ? `
#ifdef USE_INSTANCING
  float seatVar = floor(fract(seatShade.y * 0.6180339887) * ${nv});
  #ifdef USE_MAP
    vMapUv.x = (seatVar + clamp(vMapUv.x, 0.004, 0.996)) / ${nv};
  #endif
  #ifdef USE_NORMALMAP
    vNormalMapUv.x = (seatVar + clamp(vNormalMapUv.x, 0.004, 0.996)) / ${nv};
  #endif
  #ifdef USE_ROUGHNESSMAP
    vRoughnessMapUv.x = (seatVar + clamp(vRoughnessMapUv.x, 0.004, 0.996)) / ${nv};
  #endif
#endif` : '';
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
attribute vec2 seatShade;
varying float vSkyVis;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>${pick}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vSkyVis = seatShade.x;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying float vSkyVis;`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
  {
    float skyK = ${SKY_FLOOR.toFixed(3)} + ${(1 - SKY_FLOOR).toFixed(3)} * vSkyVis;
    float li = dot(reflectedLight.indirectDiffuse, vec3(0.2126, 0.7152, 0.0722));
    reflectedLight.indirectDiffuse = mix(reflectedLight.indirectDiffuse, vec3(li), 0.7 * (1.0 - vSkyVis)) * skyK;
    reflectedLight.indirectSpecular *= skyK;
  }`);
  };
  mat.customProgramCacheKey = () => `skyVis2_${variants}`;
  mat.needsUpdate = true;
}

// v104e: 셸 질감 (make_seat_tex.py) — 반사율(색 포함, sRGB)·거칠기(G)·법선. UV는 glTF 그대로라 flipY 없음.
const SEAT_NORMAL_SCALE = 1.0;
const seatTextures = new Map();
function applySeatTextures(mat, tex, readTexture) {
  const images = new THREE.ImageLoader();
  const load = (url, srgb) => {
    if (seatTextures.has(url)) return seatTextures.get(url);
    const t = new THREE.Texture();
    seatTextures.set(url, t);
    t.flipY = false;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    readTexture(url).then(async data => {
      const src = URL.createObjectURL(new Blob([data], { type: 'image/webp' }));
      try {
        t.image = await images.loadAsync(src);
        t.needsUpdate = true;
        markDirty();
      } finally {
        URL.revokeObjectURL(src);
      }
    }).catch(error => console.warn('좌석 질감 불러오기 실패', url, error));
    return t;
  };
  mat.map = load(tex.albedo, true);
  mat.normalMap = load(tex.normal, false);
  mat.normalScale.set(SEAT_NORMAL_SCALE, SEAT_NORMAL_SCALE);
  mat.roughnessMap = load(tex.rough, false);
  mat.color.setRGB(1, 1, 1);          // 색은 텍스처에 들어 있음 (06_details "seat_sky" 0.46)
  mat.roughness = 1.0;                // 최종 거칠기 = 1 × 텍스처 G
  mat.needsUpdate = true;
}

const seatBatches = [];
const viewFrustum = new THREE.Frustum(), viewProjection = new THREE.Matrix4();
function placeInstances(s, gltf, buf, skyBuf, readTexture) {
  seatBatches.push(makeSeats(gltf.scene, layers[s.layer] || root, s.name, buf, skyBuf, (mesh, full) => {
    if (full) {
      const tex = !lite && s.tex && mesh.material.name === s.tex.material ? s.tex : null;
      if (tex) applySeatTextures(mesh.material, tex, readTexture);
      addSkyShade(mesh.material, tex ? tex.variants : 1);
    }
    fixMaterial(mesh);
  }));
}

// 거리에 따라 생략할 작은 부품과 내부 집기. 카메라 레이어로 거르므로
// 걷기 충돌과 문 애니메이션이 참조하는 visible 값은 바뀌지 않는다.
const motionDetails = [];
function indexMotionDetails() {
  root.traverse(o => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const name = o.parent.name + ' ' + o.name;
    let range;
    const hall = /SM_Hall\d+_/.test(name);
    if (o.material.name === 'M_Wall256_Silicone') range = 16;
    else if (/Seat_Number/.test(o.material.name)) range = 0;
    else if (hall) range = 42;
    else if (/Fastener|_Joint$|_ShellEdge$|_Lip$|_Bolt|^M_FR[13]_(Trim|Cast|Steel)$/.test(o.material.name)) range = 18;
    else if (/SM_Int_\w+Text|SM_Sky_\w*(Text|Labels)|Numbers/.test(name)) range = 35;
    else return;
    motionDetails.push({ mesh: o, box: new THREE.Box3().setFromObject(o), range, hall });
  });
}

let lastMotion = -Infinity, preview = false, slowFrames = 0;
function updatePreview(now) {
  const moving = !lastView.pos.equals(state.pos) || lastView.yaw !== state.yaw
    || lastView.pitch !== state.pitch || cameraReturning || sunState.playing;
  const elapsed = now - lastMotion;
  if (moving) lastMotion = now;
  const active = sunState.quality !== 'high' && (moving ? elapsed < 350 || preview : preview && elapsed < 180);
  if (active !== preview) {
    preview = active;
    slowFrames = 0;
    document.body.classList.toggle('moving', preview);
    markDirty(); // 멈췄을 때 한 번 더 그려 원래 해상도와 세부를 복구한다.
  }
  // 느린 프레임이 이어질 때만 한 단계 더 내린다. 같은 이동 중에는 해상도가 오르내리지 않게 한다.
  if (preview && moving && slowFrames < 4) {
    slowFrames = elapsed > 35 ? slowFrames + 1 : Math.max(0, slowFrames - 1);
  }
}

function updateDetail() {
  const scale = slowFrames >= 4 ? .65 : .8;
  const ratio = preview ? Math.min(stillRatio, 1.25) * scale : stillRatio;
  if (renderer.getPixelRatio() !== ratio) renderer.setPixelRatio(ratio);
  camera.updateMatrixWorld();
  viewFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
  // 그림자를 갱신할 때만 화면 밖에서 그늘을 드리우는 좌석까지 그린다.
  const shadow = sun.castShadow && renderer.shadowMap.needsUpdate;
  const range = sunState.quality === 'high' ? 30 : sunState.quality === 'mid' ? (preview ? 7 : 15)
    : lite ? (preview ? 3 : 6) : (preview ? 5 : 9);
  for (const update of seatBatches) update(camera.position, viewFrustum, range, shadow);
  for (const { mesh, box, range, hall } of motionDetails) {
    if (mesh.material.name === 'M_Wall256_Silicone') {
      mesh.layers.set(box.distanceToPoint(camera.position) < range ? 0 : 1);
      continue;
    }
    const cull = preview || (lite && sunState.quality === 'low' && range > 0);
    const show = !cull || shadow || (
      (!hall || camera.position.y < box.max.y + 10) &&
      box.distanceToPoint(camera.position) < range && viewFrustum.intersectsBox(box)
    );
    mesh.layers.set(show ? 0 : 1);
  }
}

// v112: 여러 glb에 같은 이름·같은 텍스처로 들어간 재질(관중석 콘크리트 등)은 처음 것 하나만 쓴다 — 텍스처를 GPU에 한 번만 올린다.
const sharedMats = new Map();
function shareMaterial(o) {
  const m = o.material;
  if (!m || Array.isArray(m) || !m.map || !m.name) return;
  const key = `${m.name}|${m.vertexColors}|${m.flatShading}`;
  const s = sharedMats.get(key);
  if (!s) { sharedMats.set(key, m); return; }
  if (s === m) return;
  o.material = s;
  for (const k of ['map', 'roughnessMap', 'metalnessMap', 'normalMap']) if (m[k] && m[k] !== s[k]) m[k].dispose();
  m.dispose();
}

function assetURL(path, packed = false) {
  const tag = manifest.assets?.[path]?.tag || manifest.version;
  return path + (packed ? '.gz' : '') + '?v=' + tag;
}

async function openAssetCache(assets) {
  if (!assets || !globalThis.crypto?.subtle) return null;
  try {
    const cache = await globalThis.caches?.open('landersfield-3d-assets-v1');
    if (!cache) return null;
    const current = new Set(Object.keys(assets).map(path => new URL(assetURL(path), document.baseURI).href));
    const stored = await cache.keys();
    await Promise.allSettled(stored.filter(request => !current.has(request.url)).map(request => cache.delete(request)));
    return cache;
  } catch {
    return null;
  }
}

async function saveAsset(cache, key, data, tag) {
  try {
    // 배포 직후 파일과 매니페스트의 반영 시점이 달라도 잘못된 내용을 저장하지 않는다.
    const digest = await crypto.subtle.digest('SHA-256', data);
    const actualTag = Array.from(new Uint8Array(digest, 0, 8), b => b.toString(16).padStart(2, '0')).join('');
    if (actualTag === tag) await cache.put(key, new Response(data));
  } catch {
    // 저장소가 제한되어도 읽어 온 파일은 그대로 사용한다.
  }
}

async function loadAll() {
  const response = await fetch('models/manifest.json' + new URL(import.meta.url).search, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`models/manifest.json HTTP ${response.status}`);
  manifest = await response.json();
  $('ver').textContent = manifest.version;
  const files = lite ? manifest.mobile : manifest.files;
  if (!files?.length) throw new Error('간편 모델을 사용할 수 없습니다.');
  const inst = manifest.instances || [];
  const assets = manifest.assets;
  const cache = await openAssetCache(assets);
  const canUnzip = typeof DecompressionStream !== 'undefined' && typeof TransformStream !== 'undefined';
  const modelPaths = new Set(['data/seats.json', 'models/Landy.glb']);
  for (const model of [...files, ...inst]) {
    for (const path of [model.file, model.matrices, model.sky]) {
      if (path) modelPaths.add('models/' + path);
    }
  }
  const total = assets
    ? [...modelPaths].reduce((sum, path) => sum + ((canUnzip && assets[path]?.gzip) || assets[path]?.bytes || 0), 0)
    : [...files, ...inst].reduce((s, f) => s + f.bytes, 0);
  let loaded = 0, decoded = 0, pending = false;
  const models = files.length + inst.length + 1;
  function progress() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      if (!$('loading') || $('loading').classList.contains('error')) return;
      $('loadBar').style.width = (Math.min(1, loaded / total) * 90 + decoded / models * 10) + '%';
      $('loadText').textContent = loaded < total
        ? `리소스 불러오는 중 ${(loaded / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB`
        : `모델 준비 중 ${decoded} / ${models}`;
    });
  }

  async function read(path, trackProgress = true) {
    const asset = assets?.[path];
    const packed = canUnzip && !!asset?.gzip;
    const size = packed ? asset.gzip : asset?.bytes;
    const key = cache && asset?.tag ? assetURL(path) : null;
    const advance = bytes => {
      if (!trackProgress) return;
      loaded += bytes;
      progress();
    };

    if (key) {
      const data = await cache.match(key).then(response => response?.arrayBuffer()).catch(() => null);
      if (data?.byteLength === asset.bytes) {
        advance(size);
        return data;
      }
    }

    let counted = 0;
    async function download(packed) {
      const response = await fetch(assetURL(path, packed));
      if (!response.ok) throw new Error(path + ' HTTP ' + response.status);
      let body = response.body;
      if (body && typeof TransformStream !== 'undefined') {
        body = body.pipeThrough(new TransformStream({
          transform(chunk, controller) {
            const delta = Math.min(chunk.length, (size ?? Infinity) - counted);
            counted += delta;
            advance(delta);
            controller.enqueue(chunk);
          },
        }));
        // Content-Encoding이 gzip이면 브라우저가 이미 압축을 풀었다.
        if (packed && !response.headers.get('Content-Encoding')?.includes('gzip')) {
          body = body.pipeThrough(new DecompressionStream('gzip'));
        }
      }
      const data = await (body ? new Response(body) : response).arrayBuffer();
      if (asset && data.byteLength !== asset.bytes) throw new Error(path + ' 크기 불일치');
      return data;
    }

    let data;
    try {
      data = await download(packed);
    } catch (error) {
      if (!packed) throw error;
      advance(-counted);
      counted = 0;
      console.warn('압축본 대신 원본 사용', path, error);
      data = await download(false);
    }
    advance((size ?? data.byteLength) - counted);
    if (key) await saveAsset(cache, key, data, asset.tag);
    return data;
  }
  async function model(file) {
    const gltf = await loader.parseAsync(await read('models/' + file), 'models/');
    decoded++; progress();
    return gltf;
  }
  const seatsP = read('data/seats.json').then(b => JSON.parse(new TextDecoder().decode(b))).catch(() => null);
  const instP = Promise.all(inst.map(s => Promise.all([
    model(s.file), read('models/' + s.matrices),
    s.sky ? read('models/' + s.sky).catch(() => null) : null,
  ])));
  async function loadLayer(f) {
    const g = (await model(f.file)).scene;
    g.name = f.name;
    g.traverse((o) => { if (o.isMesh) { shareMaterial(o); fixMaterial(o); } });
    if (f.name === 'Entrances') { bindSuiteDoors(g); bindGalleryDoors(g); }
    const parasols = g.getObjectByName('SM_BBQ167_ParasolStudy');
    if (parasols) parasols.visible = params.get('parasol') === '1';
    if (f.name === 'Details') addThirdBaseGuard(g);
    if (f.name === 'Exterior' && g.getObjectByName('SM_Left253_GreenFence')) addWalkGuard(g, 'Left253FenceGuard', [[[5975.306,10521.851,775.6,1009.6],[6155.888,10604.03,775.6,1009.6],[6336.495,10686.195,775.6,1009.6],[6530.861,10754.018,775.6,1009.6],[6726.898,10820.091,775.6,1009.6],[6936.647,10868.764,775.6,1009.6],[7147.678,10909.019,775.6,1009.6],[7359.463,10932.7,775.6,1009.6],[7564.822,10939.357,775.6,1009.6],[7780.061,10912.273,775.6,1009.6],[7993.739,10875.246,775.6,1009.6],[8203.826,10834.444,775.6,1009.6],[8412.682,10787.625,775.6,1009.6],[8620.973,10738.054,775.6,1009.6],[8827.393,10680.735,775.6,1009.6],[9033.295,10621.443,775.6,1009.6],[9237.163,10554.865,775.6,1009.6],[9440.029,10485.137,775.6,1009.6],[9641.286,10410.344,775.6,1009.6],[9840.678,10330.344,775.6,1009.6],[10039.067,10247.543,775.6,1009.6],[10234.538,10157.469,775.6,1009.6],[10429.01,10065.108,775.6,1009.6],[10620.9,9966.972,775.6,1009.6],[10810.788,9864.806,775.6,1009.6],[10999.053,9759.374,775.6,1009.6],[11183.891,9647.718,775.6,1009.6],[11367.323,9533.678,775.6,1009.6],[11547.615,9414.474,775.6,1009.6],[11725.323,9291.412,776.868,1010.868],[11901.292,9165.754,784.668,1018.668],[12072.861,9034.093,799.468,1033.468],[12242.61,8900.14,816.703,1050.703],[12409.375,8762.445,833.937,1067.937],[12572.455,8620.475,851.172,1085.172],[12733.525,8476.243,868.407,1102.407],[12890.533,8327.618,885.642,1119.642],[13074.786,8208.34,902.876,1136.876],[13277.306,8108.714,920.111,1154.111],[13504.131,8031.793,937.346,1171.346],[13717.767,7938.223,954.581,1188.581],[13909.193,7816.63,971.815,1205.815],[13989.879,7606.106,989.05,1223.05],[14036.301,7369.801,1006.285,1240.285],[14050.476,7259.135,1014.197,1248.197],[14064.648,7148.471,1022.109,1256.109],[14163.011,6924.619,1039.437,1273.437],[14325.684,6718.456,1056.765,1290.765],[14480.438,6527.378,1074.093,1308.093],[14633.618,6339.305,1091.421,1325.421]]]);
    // 우측 외야 일체형 탁자와 벤치. 계단보다 낮은 좌판 아래로 통과하지 않도록 한다.
    if (f.name === 'Exterior' && g.getObjectByName('SM_Edge252_Tables')) {
      addWalkGuard(g, 'Edge252TableGuard', [
        [[15239.395,-6393.35,1153.5,1230.5],[15335.919,-6219.326,1153.5,1230.5],[15485.458,-6302.269,1153.5,1230.5],[15388.934,-6476.292,1153.5,1230.5],[15239.395,-6393.35,1153.5,1230.5]],
        [[15447.96,-6015.334,1153.5,1230.5],[15546.919,-5842.684,1153.5,1230.5],[15695.277,-5927.719,1153.5,1230.5],[15596.318,-6100.369,1153.5,1230.5],[15447.96,-6015.334,1153.5,1230.5]],
        [[15652.914,-5633.373,1153.5,1230.5],[15736.597,-5452.822,1153.5,1230.5],[15891.742,-5524.73,1153.5,1230.5],[15808.06,-5705.28,1153.5,1230.5],[15652.914,-5633.373,1153.5,1230.5]],
        [[15942.825,-4993.934,1153.5,1230.5],[16025.174,-4812.772,1153.5,1230.5],[16180.844,-4883.536,1153.5,1230.5],[16098.495,-5064.697,1153.5,1230.5],[15942.825,-4993.934,1153.5,1230.5]],
        [[16094.832,-4633.298,1153.5,1230.5],[16162.044,-4445.992,1153.5,1230.5],[16322.997,-4503.746,1153.5,1230.5],[16255.785,-4691.052,1153.5,1230.5],[16094.832,-4633.298,1153.5,1230.5]]
      ]);
    }
    root.add(g);
    layers[f.name] = g;
  }
  async function loadLayers() {
    if (!lite) return Promise.all(files.map(loadLayer));
    // Limit simultaneous GLB buffers and image decoding on mobile.
    for (const file of files) await loadLayer(file);
  }
  const layersP = loadLayers();
  const [instances, seats, avatar] = await Promise.all([instP, seatsP, model('Landy.glb'), layersP]);
  landy = createLandy(scene, avatar, EYE, lite);
  draco.dispose();
  const textureReads = [];
  function readTexture(path) {
    const data = read(path, false);
    textureReads.push(data);
    return data;
  }
  instances.forEach(([gltf, buf, sky], i) => placeInstances(inst[i], gltf, buf, sky, readTexture));
  seatData = seats;
  root.updateMatrixWorld(true);
  indexMotionDetails();
  bounds = new THREE.Box3().setFromObject(root);
  fitShadow();
  addOuterGround();
  // 준비 표시가 사라진 직후 탭을 닫아도 좌석 질감의 캐시 저장이 끝나 있어야 한다.
  await Promise.allSettled(textureReads);
}

// 광장 원판(SM_Ext_Plaza) 바깥을 잇는 큰 고리 땅 — 원판보다 5 cm 낮게, 안쪽은 원판 밑에 숨김
function addOuterGround() {
  const plaza = root.getObjectByName('SM_Ext_Plaza');
  if (!plaza) return;
  const b = new THREE.Box3().setFromObject(plaza);
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3());
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.5 * Math.min(s.x, s.z) - 6, 4000, 128, 1),
    new THREE.MeshStandardMaterial({ color: new THREE.Color(0.24, 0.29, 0.21), roughness: 1 }),
  );
  ring.name = 'OuterGround';
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(c.x, b.min.y - 0.05, c.z);
  ring.receiveShadow = true;
  scene.add(ring);
  ring.updateMatrixWorld(true);
  extras.push(ring);
}

function showModelInfo() {
  const files = lite ? manifest.mobile : manifest.files;
  const tris = files.reduce((s, f) => s + f.tris, 0);
  $('info').textContent = `${manifest.blend} · ${lite ? '간편 모델' : '상세 모델'} · 삼각형 ${(tris / 1e6).toFixed(2)}M · ${manifest.generated} 내보냄`;
}

// ---------- 좌석 ----------
const ZONE_ORDER = ['으쓱이존', '1루 덕아웃 상단석', '3루 덕아웃 상단석', '3루 원정응원석',
  '랜더스 라이브존', '피코크 테이블석', '노브랜드 테이블석', '1루 내야패밀리존', '3루 내야패밀리존',
  '이마트 프렌들리존', '1루 내야필드석 (아래 단)', '1루 내야필드석 (위 단)',
  '3루 내야필드석 (아래 단)', '3루 내야필드석 (위 단)', '1루 외야필드석 (아래 단)',
  '1루 외야필드석 (위 단)', '3루 외야필드석', 'SKY탁자석', '4층 SKY뷰석 (앞 띠)', '4층 SKY뷰석', '기타'];
function zoneOf(b) {
  if (/^V\d/.test(b)) return '랜더스 라이브존';
  if (/^N\d/.test(b)) return '으쓱이존';
  if (/^FR/.test(b)) return '이마트 프렌들리존';
  const n = parseInt(b, 10);
  if (n >= 401 && n <= 418) return '4층 SKY뷰석';
  if (n >= 301 && n <= 308) return '4층 SKY뷰석 (앞 띠)';
  if (n >= 207 && n <= 209) return '3루 내야필드석 (위 단)';
  if (n >= 204 && n <= 206) return '1루 외야필드석 (위 단)';
  if (n >= 201 && n <= 203) return '1루 내야필드석 (위 단)';
  if (n >= 115 && n <= 118) return '3루 내야필드석 (아래 단)';
  if (n >= 107 && n <= 114) return '3루 외야필드석';
  if (n >= 104 && n <= 106) return '1루 외야필드석 (아래 단)';
  if (n >= 101 && n <= 103) return '1루 내야필드석 (아래 단)';
  if (n >= 36 && n <= 45) return 'SKY탁자석';
  if (n >= 27 && n <= 32) return '3루 원정응원석';
  if (n === 7 || n === 9) return '1루 덕아웃 상단석';
  if (n === 23 || n === 25) return '3루 덕아웃 상단석';
  if (n === 8 || n === 10) return '1루 내야패밀리존';
  if (n === 24 || n === 26) return '3루 내야패밀리존';
  if (n >= 11 && n <= 22) return n % 2 ? '피코크 테이블석' : '노브랜드 테이블석';
  if (n >= 1 && n <= 6) return '으쓱이존';
  return '기타';
}
const natural = (a, b) => a.localeCompare(b, 'ko', { numeric: true });

function buildSeatUI() {
  const selT = $('seatType'), selB = $('seatBlock'), selR = $('seatRow'), selN = $('seatNo');
  const go = $('seatGo');
  if (!seatData?.blocks) { $('seatNote').textContent = '좌석 표(data/seats.json)를 불러오지 못했습니다.'; return; }
  const groups = {};
  for (const b of Object.keys(seatData.blocks).sort(natural)) (groups[zoneOf(b)] ||= []).push(b);
  const setOptions = (select, values, suffix = '') => {
    select.options.length = 1;
    for (const value of values) select.add(new Option(value + suffix, value));
    select.selectedIndex = 0;
    select.disabled = !values.length;
  };
  const lean = $('seatLean');
  const syncLean = () => lean.classList.toggle('hidden', !(selN.value && selR.value === 'A' && zoneOf(selB.value) === 'SKY탁자석'));
  lean.addEventListener('click', () => { sitAt(selB.value, selR.value, +selN.value, true); closePanelIfNarrow(); });
  const fillNos = () => {
    lean.classList.add('hidden');
    const seats = seatData.blocks[selB.value]?.[selR.value] ?? [];
    setOptions(selN, seats.map((seat) => seat[0]), '번');
    go.disabled = true;
  };
  const fillRows = () => {
    const rows = seatData.blocks[selB.value] ?? {};
    setOptions(selR, Object.keys(rows).sort(natural), '열');
    fillNos();
  };
  selT.addEventListener('change', () => {
    setOptions(selB, groups[selT.value] ?? []);
    fillRows();
  });
  selB.addEventListener('change', fillRows);
  selR.addEventListener('change', fillNos);
  selN.addEventListener('change', () => { go.disabled = !selN.value; syncLean(); });
  go.addEventListener('click', () => { sitAt(selB.value, selR.value, +selN.value); closePanelIfNarrow(); });
  setOptions(selT, ZONE_ORDER.filter((zone) => groups[zone]));
}

function seatRecord(block, row, no) {
  const r = seatData?.blocks[block]?.[row];
  if (!r) return null;
  return no == null ? r[Math.floor(r.length / 2)] : r.find((s) => s[0] === no);
}
function sitAt(block, row, no, lean = false) {
  const s = seatRecord(block, row, no);
  if (!s) return toast('그 좌석을 찾지 못했습니다');
  cancelFly();
  const [num, x, y, z, yawUE] = s;
  const dir = new THREE.Vector3(Math.cos(yawUE * DEG), 0, Math.sin(yawUE * DEG));
  const eye = fromUE(x, y, z).addScaledVector(dir, 0.25);
  eye.y += 0.5;   // 등판 뒤 번호 가운데 → 앉은 눈높이
  setMode('fly', true);
  if (lean && row === 'A' && zoneOf(block) === 'SKY탁자석') {
    // A separate seated posture, relative to the seat, without removing any obstructions.
    eye.addScaledVector(dir, 0.37);
    eye.y += 0.07;
    setView(eye, Math.atan2(eye.z, -eye.x) / DEG, Math.atan2(1.15 - eye.y, Math.hypot(eye.x, eye.z)) / DEG);
    toast(`${block} ${row}열 ${num}번 · 앞으로 기대어 홈 보기`);
    return;
  }
  // 폴 옆 두 블록은 의자 방향으로 눈 위치를 잡고, 마운드를 보며 시작한다.
  if (block === '115B' || block === '116B') {
    const dx = 18.44 - eye.x;
    setView(eye, Math.atan2(eye.z, dx) / DEG, Math.atan2(1.15 - eye.y, Math.hypot(dx, eye.z)) / DEG);
  } else {
    setView(eye, -yawUE, -9);
  }
  toast(`${block} ${row}열 ${num}번에 앉았습니다`);
}

// ---------- 구역 번호 보기: 좌석 블록(구역)마다 반투명 음영 + 구역 번호 (좌석 번호 표 data/seats.json 기준) ----------
//   의자마다 줄 간격 × 옆 의자 간격 크기의 판을 의자 등판 위(번호 판 + 22 cm)에 깔아 블록 전체를 한 색으로 덮고,
//   서로 맞닿은 블록은 다른 색(욕심쟁이 색칠)이 되게 한다. 충돌(걷기)·그림자에는 넣지 않는다 (root 밖 scene에 붙임).
//   번호표는 깊이 검사를 켜서 지붕·벽 뒤에 숨은 블록 번호가 비쳐 보이지 않게 한다.
const ZONE_HUES = [4, 208, 48, 285, 140, 24, 182, 330, 96, 250];   // 서로 멀리 떨어진 색상(°)
const zoneView = { group: null, labels: [], on: false };
function buildZoneOverlay() {
  if (zoneView.group || !seatData) return;
  const blocks = Object.keys(seatData.blocks).sort(natural);
  const info = blocks.map((b) => {
    const rows = Object.keys(seatData.blocks[b]).sort(natural)
      .map((r) => seatData.blocks[b][r].map((s) => ({ p: fromUE(s[1], s[2], s[3]), yaw: s[4] * DEG })));
    const all = rows.flat();
    const box = new THREE.Box3();
    all.forEach((q) => box.expandByPoint(q.p));
    const step = Math.max(1, Math.floor(all.length / 40));
    return { b, rows, all, box, sample: all.filter((_, i) => i % step === 0) };
  });
  // 맞닿은 블록 (가장 가까운 의자 사이 2.6 m 안)
  const near = info.map(() => []);
  for (let i = 0; i < info.length; i++) {
    for (let j = i + 1; j < info.length; j++) {
      const A = info[i], B = info[j];
      if (A.box.clone().expandByScalar(3).intersectsBox(B.box) === false) continue;
      let hit = false;
      for (const a of A.sample) {
        for (const c of B.all) if (Math.hypot(a.p.x - c.p.x, a.p.z - c.p.z) < 2.6 && Math.abs(a.p.y - c.p.y) < 3) { hit = true; break; }
        if (hit) break;
      }
      if (!hit) for (const a of B.sample) {
        for (const c of A.all) if (Math.hypot(a.p.x - c.p.x, a.p.z - c.p.z) < 2.6 && Math.abs(a.p.y - c.p.y) < 3) { hit = true; break; }
        if (hit) break;
      }
      if (hit) { near[i].push(j); near[j].push(i); }
    }
  }
  const hue = new Array(info.length).fill(-1);
  info.forEach((_, i) => {
    const used = new Set(near[i].map((j) => hue[j]).filter((h) => h >= 0));
    let k = i % ZONE_HUES.length;
    for (let t = 0; t < ZONE_HUES.length && used.has(k); t++) k = (k + 1) % ZONE_HUES.length;
    hue[i] = k;
  });
  const pos = [], col = [];
  const g = new THREE.Group();
  g.name = 'ZoneOverlay';
  info.forEach((B, bi) => {
    const c = new THREE.Color().setHSL(ZONE_HUES[hue[bi]] / 360, 0.85, 0.52);
    let sx = 0, sz = 0, top = -1e9;
    B.rows.forEach((row, ri) => {
      // 줄 간격·단 높이: 앞(보는 쪽) 이웃 줄까지 수평 거리·높이 차의 가운데값 (맨 앞 줄은 뒤 줄 값을 씀, 테이블석은 넓게)
      //   판은 수평이 아니라 관중석 경사를 따라 기울여, 앞 줄 판과 끊김 없이 한 면이 된다 (그라운드에서 봐도 옆으로 누워 얇게 보이지 않음)
      const steps = [B.rows[ri - 1], B.rows[ri + 1]].filter((o) => o && o.length).map((o) => zoneRowStep(row, o));
      const front = steps.find((t) => t.d > 0.25), back = steps.find((t) => t.d < -0.25);
      let pitch = 0.8, rise = 0, last = false;
      if (front) { pitch = front.d; rise = -front.dy; }
      else if (back) { pitch = -back.d; rise = back.dy; last = true; }
      pitch = Math.min(1.9, Math.max(0.6, pitch));
      rise = Math.min(1.5, Math.max(-0.3, rise));
      for (const s of row) {
        let w = 1e9;
        for (const o of row) if (o !== s) w = Math.min(w, Math.hypot(o.p.x - s.p.x, o.p.z - s.p.z));
        w = Math.min(0.7, Math.max(0.42, w > 1e8 ? 0.5 : w)) + 0.02;
        const fx = Math.cos(s.yaw), fz = Math.sin(s.yaw);       // 앉은 사람이 보는 쪽
        const ax = -fz, az = fx;                                // 줄 방향
        const b0 = -0.12, b1 = (last ? Math.min(pitch, 0.75) : pitch) - 0.12;
        const q = (u, v) => [s.p.x + fx * u + ax * v, s.p.y + 0.22 - (rise * u) / pitch, s.p.z + fz * u + az * v];
        const p00 = q(b0, -w / 2), p01 = q(b0, w / 2), p10 = q(b1, -w / 2), p11 = q(b1, w / 2);
        pos.push(...p00, ...p10, ...p11, ...p00, ...p11, ...p01);
        for (let k = 0; k < 6; k++) col.push(c.r, c.g, c.b);
        sx += s.p.x + fx * 0.3; sz += s.p.z + fz * 0.3; top = Math.max(top, s.p.y);
      }
    });
    const n = B.all.length;
    const lab = makeZoneLabel(B.b, c);
    lab.position.set(sx / n, top + 1.3, sz / n);
    g.add(lab);
    zoneView.labels.push(lab);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  mesh.name = 'ZoneShade';
  mesh.renderOrder = 5;
  g.add(mesh);
  g.visible = false;
  scene.add(g);
  zoneView.group = g;
}
// 줄 row → 이웃 줄 other: 보는 쪽(+)으로 잰 수평 거리 d·높이 차 dy (의자 9개쯤 골라 가장 가까운 의자까지, 가운데값)
function zoneRowStep(row, other) {
  const ds = [], dys = [];
  const st = Math.max(1, Math.floor(row.length / 9));
  for (let k = 0; k < row.length; k += st) {
    const s = row[k];
    let best = other[0], m = 1e9;
    for (const o of other) { const d = Math.hypot(o.p.x - s.p.x, o.p.z - s.p.z); if (d < m) { m = d; best = o; } }
    ds.push((best.p.x - s.p.x) * Math.cos(s.yaw) + (best.p.z - s.p.z) * Math.sin(s.yaw));
    dys.push(best.p.y - s.p.y);
  }
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  return { d: med(ds), dy: med(dys) };
}
function makeZoneLabel(text, color) {
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d');
  const font = '700 64px "Pretendard", "Malgun Gothic", "Apple SD Gothic Neo", sans-serif';
  ctx.font = font;
  const tw = Math.ceil(ctx.measureText(text).width);
  cv.width = tw + 44; cv.height = 92;
  ctx.font = font;
  const r = 22, W = cv.width, H = cv.height;
  ctx.fillStyle = `rgba(${Math.round(color.r * 150)}, ${Math.round(color.g * 150)}, ${Math.round(color.b * 150)}, 0.92)`;
  ctx.beginPath();
  ctx.moveTo(r, 2); ctx.arcTo(W - 2, 2, W - 2, H - 2, r); ctx.arcTo(W - 2, H - 2, 2, H - 2, r); ctx.arcTo(2, H - 2, 2, 2, r); ctx.arcTo(2, 2, W - 2, 2, r);
  ctx.closePath(); ctx.fill();
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(text, W / 2, H / 2 + 3);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: true, depthWrite: false, toneMapped: false, transparent: true }));
  sp.renderOrder = 20;
  sp.userData.aspect = W / H;
  sp.name = `ZoneLabel_${text}`;
  return sp;
}
const _zl = new THREE.Vector3();
function updateZoneLabels() {
  // 거리마다 글자 높이를 바꿔 멀리서도 읽히게 (화면에서 대략 일정한 크기, 0.9~7 m)
  for (const lab of zoneView.labels) {
    const d = _zl.copy(lab.position).distanceTo(camera.position);
    const h = Math.min(7, Math.max(0.9, d * 0.032));
    lab.scale.set(h * lab.userData.aspect, h, 1);
  }
}
function setZoneView(on) {
  if (on) buildZoneOverlay();
  zoneView.on = on && !!zoneView.group;
  if (zoneView.group) zoneView.group.visible = zoneView.on;
  if (on && !zoneView.group) toast('좌석 표를 불러오지 못해 구역을 그릴 수 없습니다');
  markDirty();
}

// ---------- 전경 구역·게이트 바로가기 · 탑뷰 복귀 버튼 · 부드러운 카메라 비행 ----------
const overviewPins = { el: $('overviewPins'), buttons: [], visible: false };
const overviewObstacles = ['panel', 'help', 'topbar', 'touchUD', 'compass', 'hud'].map($);
const topViewBtn = { el: $('topViewBtn'), visible: false };
const overviewPreset = PRESETS[0];
const overviewPosition = fromBlender(...overviewPreset.pos);
const overviewAngleTolerance = 2 * DEG;
const _proj = new THREE.Vector3();
let flyAnim = null;

function showTopViewBtn() {
  if (!topViewBtn.el || topViewBtn.visible) return;
  topViewBtn.visible = true;
  topViewBtn.el.classList.remove('hidden');
  requestAnimationFrame(() => { if (topViewBtn.visible) topViewBtn.el.classList.add('show'); });
}
function hideTopViewBtn() {
  if (!topViewBtn.el || !topViewBtn.visible) return;
  topViewBtn.visible = false;
  topViewBtn.el.classList.remove('show');
  topViewBtn.el.classList.add('hidden');
}

function cancelFly() {
  if (!flyAnim) return;
  flyAnim = null;
  markDirty();
}
function flyTo(pos, yawDeg, pitchDeg, duration = 0.85, onDone = null) {
  setMode('fly', true);
  const startYaw = state.yaw;
  let dYaw = (yawDeg * DEG) - startYaw;
  dYaw = Math.atan2(Math.sin(dYaw), Math.cos(dYaw));   // 최단 각도 회전
  flyAnim = {
    t: 0, dur: duration, onDone,
    p0: state.pos.clone(), p1: pos.clone(),
    y0: startYaw, y1: startYaw + dYaw,
    pt0: state.pitch, pt1: pitchDeg * DEG,
  };
  markDirty();
}
function updateFly(dt) {
  if (!flyAnim) return false;
  flyAnim.t = Math.min(flyAnim.dur, flyAnim.t + dt);
  const u = flyAnim.t / flyAnim.dur;
  const e = u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;   // easeInOutCubic
  state.pos.lerpVectors(flyAnim.p0, flyAnim.p1, e);
  state.yaw = flyAnim.y0 + (flyAnim.y1 - flyAnim.y0) * e;
  state.pitch = flyAnim.pt0 + (flyAnim.pt1 - flyAnim.pt0) * e;
  state.vy = 0;
  if (flyAnim.t >= flyAnim.dur) {
    const cb = flyAnim.onDone;
    flyAnim = null;
    if (cb) cb();
  }
  return true;
}

function makeOverviewButton(view) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'zone-pin';
  button.textContent = view.name;
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    flyTo(fromBlender(...view.pos), view.yaw, view.pitch);
    toast(view.name);
    closePanelIfNarrow();
  });
  return button;
}

function buildOverviewPins() {
  const box = overviewPins.el;
  if (box) {
    box.innerHTML = '';
    const addPin = (z, gate = false) => {
      const b = makeOverviewButton(z);
      b.classList.toggle('gate-pin', gate);
      box.appendChild(b);
      return { z, b, anchor: fromBlender(...z.anchor), gate };
    };
    overviewPins.buttons = [
      ...OVERVIEW_ZONES.map((z) => addPin(z)),
      ...OVERVIEW_GATES.map((z) => addPin(z, true)),
    ];
  }
  if (topViewBtn.el) {
    topViewBtn.el.addEventListener('click', (e) => {
      e.stopPropagation();
      flyTo(overviewPosition, overviewPreset.yaw, overviewPreset.pitch);
      toast('탑뷰 (전경)');
    });
  }
}
function showOverviewPins() {
  if (!overviewPins.el || !overviewPins.buttons.length || overviewPins.visible) return;
  overviewPins.visible = true;
  overviewPins.el.classList.remove('hidden');
  requestAnimationFrame(() => { if (overviewPins.visible) overviewPins.el.classList.add('show'); });
}
function hideOverviewPins() {
  if (!overviewPins.visible) return;
  overviewPins.visible = false;
  overviewPins.el.classList.remove('show');
  overviewPins.el.classList.add('hidden');
}
function placeGatePin(x, y, halfW, halfH, w, h, obstacles) {
  // 메뉴나 다른 버튼에 가리면 앵커와 가장 가까운 빈 위치로 옮긴다.
  const gap = 6;
  const minX = halfW + gap, maxX = w - minX;
  const minY = halfH + gap, maxY = h - minY;
  const preferredX = THREE.MathUtils.clamp(x, minX, maxX);
  const preferredY = THREE.MathUtils.clamp(y, minY, maxY);
  const xs = [preferredX], ys = [preferredY];
  const blocked = obstacles.map(({ left, right, top, bottom }) => ({
    left: left - halfW - gap, right: right + halfW + gap,
    top: top - halfH - gap, bottom: bottom + halfH + gap,
  }));
  const overlaps = (px, py) => blocked.some((r) => px > r.left && px < r.right && py > r.top && py < r.bottom);
  if (!overlaps(preferredX, preferredY)) return [preferredX, preferredY];
  for (const r of blocked) {
    xs.push(r.left, r.right);
    ys.push(r.top, r.bottom);
  }
  let result = [preferredX, preferredY], distance = Infinity;
  for (const px of xs) {
    if (px < minX || px > maxX) continue;
    for (const py of ys) {
      const d = (px - preferredX) ** 2 + (py - preferredY) ** 2;
      if (py < minY || py > maxY || d >= distance || overlaps(px, py)) continue;
      result = [px, py];
      distance = d;
    }
  }
  return result;
}
function updateOverviewPins() {
  if (!overviewPins.visible) return;
  const w = viewW || canvas.clientWidth || innerWidth;
  const h = viewH || canvas.clientHeight || innerHeight;
  if (!w || !h) return;
  applyCamera();
  camera.updateMatrixWorld();
  const obstacles = overviewObstacles.map((el) => el.getBoundingClientRect()).filter((r) => r.width && r.height);
  const pins = overviewPins.buttons;
  const sizes = pins.map(({ b }) => [b.offsetWidth / 2, b.offsetHeight / 2]);
  pins.forEach(({ z, b, anchor, gate }, i) => {
    _proj.copy(anchor).project(camera);
    b.style.display = _proj.z > 1 ? 'none' : '';
    if (_proj.z > 1) return;
    const x = (_proj.x * 0.5 + 0.5) * w + z.ox;
    const y = (-_proj.y * 0.5 + 0.5) * h + z.oy;
    const [halfW, halfH] = sizes[i];
    const [sx, sy] = gate ? placeGatePin(x, y, halfW, halfH, w, h, obstacles)
      : [THREE.MathUtils.clamp(x, 56, w - 56), THREE.MathUtils.clamp(y, 26, h - 26)];
    b.style.left = `${sx.toFixed(1)}px`;
    b.style.top = `${sy.toFixed(1)}px`;
    obstacles.push({ left: sx - halfW, right: sx + halfW, top: sy - halfH, bottom: sy + halfH });
  });
}

function toggleOverlay(id) {
  $(id).classList.toggle('hidden');
  if (overviewPins.visible) markDirty();
}

function updateOverviewControls() {
  // 시점 링크의 반올림과 탑뷰에서의 작은 시점 조정을 허용한다.
  const atOverview = !flyAnim && state.pos.distanceToSquared(overviewPosition) <= 4
    && Math.cos(state.yaw - overviewPreset.yaw * DEG) >= Math.cos(overviewAngleTolerance)
    && Math.abs(state.pitch - overviewPreset.pitch * DEG) <= overviewAngleTolerance;
  if (atOverview) {
    showOverviewPins();
    updateOverviewPins();
  } else {
    hideOverviewPins();
  }
  if (atOverview || flyAnim?.p1.equals(overviewPosition)) hideTopViewBtn();
  else showTopViewBtn();
}

// ---------- 시점 단축키 ----------
function goPreset(i, quiet = false) {
  const p = PRESETS[i];
  if (!p) return;
  cancelFly();
  if (p.seat) return sitAt(p.seat[0], p.seat[1], null);
  setMode('fly', true);
  setView(fromBlender(...p.pos), p.yaw, p.pitch);
  if (!quiet) toast(p.name);
}

// ---------- 충돌 (걷기) ----------
const EYE = 1.6, RADIUS = 0.3, STEP = 0.55, JUMP = 4.2, GRAVITY = 9.8;
let colliders = [];          // { mesh, box(world) }
let collidersDirty = true;
let bvhReady = false;

async function buildBVH() {
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && !/Seat_Number/.test(o.material.name)) meshes.push(o); });   // 반복 의자(InstancedMesh)는 충돌 없음
  meshes.push(...extras);
  const total = meshes.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);
  let done = 0, slice = performance.now();
  for (const m of meshes) {
    if (!m.geometry.boundsTree) m.geometry.computeBoundsTree();
    done += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    if (performance.now() - slice > 8) {
      const note = $('loadText') || $('walkNote');
      note.textContent = `걷기 준비 중… ${Math.round((done / total) * 100)}%`;
      await new Promise(requestAnimationFrame);
      slice = performance.now();
    }
  }
  bvhReady = true;
  $('walkNote').textContent = touchDevice
    ? '랜디와 함께 걸으며 계단을 오르거나 점프할 수 있습니다.'
    : '이동 중 Shift를 누르면 달리고, 놓으면 다시 걷습니다. Space로 점프합니다.';
}
let bvhPromise = null;
const ensureBVH = () => (bvhPromise ||= buildBVH());
function refreshColliders() {
  colliders = [];
  const add = (o) => {
    if (o.isMesh && o.geometry.boundsTree && isShown(o)) colliders.push({ mesh: o, box: new THREE.Box3().setFromObject(o), s: o.matrixWorld.getMaxScaleOnAxis() });
  };
  root.traverse(add);
  extras.forEach(add);
  collidersDirty = false;
}
function isShown(o) {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
}

const _inv = new THREE.Matrix4(), _ray = new THREE.Ray(), _o = new THREE.Vector3(), _d = new THREE.Vector3();
const DOWN = new THREE.Vector3(0, -1, 0);
let near = [];
function castFirst(origin, dir, far) {
  let best = null;
  for (const c of near) {
    _ray.origin.copy(origin); _ray.direction.copy(dir);
    _inv.copy(c.mesh.matrixWorld).invert();
    _ray.applyMatrix4(_inv);
    const hit = c.mesh.geometry.boundsTree.raycastFirst(_ray, THREE.DoubleSide, 0, far / c.s);
    if (hit) {
      const d = hit.distance * c.s;
      if (d <= far && (!best || d < best.distance)) best = { distance: d, normal: hit.face.normal.clone().transformDirection(c.mesh.matrixWorld) };
    }
  }
  return best;
}

function moveHorizontal(feet, mv) {
  const m = mv.clone();
  for (let iter = 0; iter < 3; iter++) {
    const len = m.length();
    if (len < 1e-5) return m.set(0, 0, 0);
    _d.copy(m).divideScalar(len);
    let wall = null;
    for (const h of [STEP + 0.03, 1.0, 1.5]) {
      _o.set(feet.x, feet.y + h, feet.z);
      const hit = castFirst(_o, _d, len + RADIUS);
      if (hit && Math.abs(hit.normal.y) < 0.6 && (!wall || hit.distance < wall.distance)) wall = hit;
    }
    if (!wall) return m;
    const n = wall.normal.setY(0).normalize();
    if (n.dot(_d) > 0) n.negate();
    m.addScaledVector(n, -m.dot(n));   // 벽으로 들어가는 성분을 빼고 미끄러진다
  }
  return m.set(0, 0, 0);
}

function walkStep(dt, mvH) {
  if (collidersDirty) refreshColliders();
  const feet = state.pos.clone(); feet.y -= EYE;
  // 한 프레임의 이동량과 3인칭 카메라까지 포함한다.
  near = colliders.filter((c) => c.box.distanceToPoint(state.pos) < 6);
  feet.add(moveHorizontal(feet, mvH));
  state.vy = Math.max(-45, state.vy - GRAVITY * dt);
  _o.set(feet.x, feet.y + STEP, feet.z);
  const g = castFirst(_o, DOWN, STEP + 120);
  const groundY = g ? feet.y + STEP - g.distance : -Infinity;
  let y = feet.y + state.vy * dt;
  if (y <= groundY) { y = groundY; state.vy = 0; state.grounded = true; }
  else if (state.grounded && state.vy <= 0 && feet.y - groundY < STEP) { y = groundY; state.vy = 0; }   // 내려가는 계단에 붙기
  else state.grounded = false;
  feet.y = y;
  if (state.grounded) {
    state.lastSafe.copy(feet);
    landy.ground(y, g.normal);
  }
  if (feet.y < bounds.min.y - 30) { feet.copy(state.lastSafe); state.vy = 0; toast('떨어져서 마지막 자리로 돌아왔습니다'); }
  state.pos.copy(feet).setY(feet.y + EYE);
}

const walkPitch = pitch => THREE.MathUtils.clamp(pitch, -65 * DEG, 25 * DEG);
let modeRequest = 0;
async function setMode(mode, quiet = false, start = null) {
  const request = ++modeRequest;
  if (!landy || (mode === state.mode && !start)) return;
  if (mode === 'walk') {
    if (!bvhReady) {
      if (!quiet) toast('걷기 준비 중…');
      await ensureBVH();
      if (request !== modeRequest) return;
    }
    if (collidersDirty) refreshColliders();
    // 발밑 바닥으로 바로 내려선다
    near = colliders;
    const origin = start ? fromBlender(...start.pos) : state.pos;
    const g = castFirst(origin, DOWN, 2000);
    if (!g) {
      if (!state.mode) return setMode('fly', true);
      toast('발밑에 바닥이 없습니다 — 바닥 위로 가서 다시 해 보세요');
      return;
    }
    cancelFly();
    if (start) setView(origin, start.yaw, start.pitch);
    state.pos.y -= g.distance - EYE;
    state.vy = 0; state.grounded = true;
    state.lastSafe.copy(state.pos).setY(state.pos.y - EYE);
    state.pitch = walkPitch(state.pitch);
    landy.reset(state);
    landy.ground(state.lastSafe.y, g.normal);
    near = colliders.filter(c => c.box.distanceToPoint(state.pos) < 6);
  } else {
    landy.hide();
    state.grounded = false;
  }
  state.mode = mode;
  updateSpeed();
  for (const b of $('modeSeg').children) b.classList.toggle('on', b.dataset.mode === mode);
  $('modeBadge').textContent = mode === 'walk' ? '걷기' : '비행';
  $('upBtn').textContent = mode === 'walk' ? '⤒' : '▲';
  $('upBtn').setAttribute('aria-label', mode === 'walk' ? '점프' : '위로');
  $('downBtn').style.visibility = mode === 'walk' ? 'hidden' : 'visible';
  if (!quiet) toast(mode === 'walk' ? '걷기 — 중력·충돌 켬' : '비행 — 자유 카메라');
  markDirty();
}

// ---------- 입력 ----------
const keys = new Set();
const touch = { joyId: null, jcx: 0, jcy: 0, jx: 0, jy: 0, lookId: null, lx: 0, ly: 0, up: false, down: false };
const SENS = 0.0022;
function look(dx, dy, k = 1) {
  if (dx || dy) cancelFly();
  state.yaw -= dx * SENS * k;
  const pitch = state.pitch - dy * SENS * k;
  state.pitch = state.mode === 'walk' ? walkPitch(pitch) : THREE.MathUtils.clamp(pitch, -89 * DEG, 89 * DEG);
  markDirty();
}
const typing = (e) => e.target instanceof HTMLElement && e.target.closest('select, input, textarea');
addEventListener('keydown', (e) => {
  if (typing(e) || $('loading')) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyG') setMode(state.mode === 'walk' ? 'fly' : 'walk');
  else if (e.code === 'KeyF') rideLift();
  else if (e.code === 'KeyH') toggleOverlay('help');
  else if (e.code === 'KeyM') toggleOverlay('panel');
  else if (e.code === 'KeyB') setZoneView(!zoneView.on);
  else if (/^Digit[1-9]$/.test(e.code)) goPreset(+e.code.slice(5) - 1);
  else if (e.code === 'Space' && state.mode === 'walk' && state.grounded) { state.vy = JUMP; state.grounded = false; }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

let drag = null;
canvas.addEventListener('mousedown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: false }; canvas.focus(); });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas) look(e.movementX, e.movementY);
  else if (drag && e.buttons) {
    look(e.movementX, e.movementY);
    if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 5) drag.moved = true;
  }
});
addEventListener('mouseup', () => {
  if (drag && !drag.moved && document.pointerLockElement !== canvas && canvas.requestPointerLock) {
    try { const p = canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* 잠금이 막힌 곳에서는 드래그로 */ }
  }
  drag = null;
});
document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === canvas;
  canvas.classList.toggle('locked', locked);
  if (locked) cancelFly();
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  cancelFly();
  const s = $('speed');
  s.value = Math.max(0, Math.min(100, +s.value + (e.deltaY < 0 ? 4 : -4)));
  updateSpeed();
}, { passive: false });
addEventListener('wheel', (e) => {
  if (!(e.target instanceof HTMLElement && e.target.closest('#panel, #help'))) cancelFly();
}, { passive: true });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (touch.joyId === null && t.clientX < innerWidth * 0.45 && t.clientY > innerHeight * 0.45) {
      Object.assign(touch, { joyId: t.identifier, jcx: t.clientX, jcy: t.clientY, jx: 0, jy: 0 });
      const j = $('joy'); j.style.left = `${t.clientX}px`; j.style.top = `${t.clientY}px`; j.style.display = 'block';
      j.firstElementChild.style.transform = '';
    } else if (touch.lookId === null) {
      Object.assign(touch, { lookId: t.identifier, lx: t.clientX, ly: t.clientY });
    }
  }
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    if (t.identifier === touch.joyId) {
      let dx = t.clientX - touch.jcx, dy = t.clientY - touch.jcy;
      const l = Math.hypot(dx, dy), max = 48;
      if (l > max) { dx *= max / l; dy *= max / l; }
      touch.jx = dx / max; touch.jy = dy / max;
      $('joy').firstElementChild.style.transform = `translate(${dx}px, ${dy}px)`;
      markDirty();
    } else if (t.identifier === touch.lookId) {
      look(t.clientX - touch.lx, t.clientY - touch.ly, 2.2);
      touch.lx = t.clientX; touch.ly = t.clientY;
    }
  }
}, { passive: false });
const endTouch = (e) => {
  for (const t of e.changedTouches) {
    if (t.identifier === touch.joyId) { touch.joyId = null; touch.jx = touch.jy = 0; $('joy').style.display = 'none'; }
    if (t.identifier === touch.lookId) touch.lookId = null;
  }
};
canvas.addEventListener('touchend', endTouch);
canvas.addEventListener('touchcancel', endTouch);
const hold = (el, key) => {
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault(); touch[key] = true;
    if (key === 'up' && state.mode === 'walk' && state.grounded) { state.vy = JUMP; state.grounded = false; }
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, () => { touch[key] = false; });
};
hold($('upBtn'), 'up');
hold($('downBtn'), 'down');
if (matchMedia('(pointer: coarse)').matches) $('touchUD').style.display = 'flex';

// ---------- 패널 ----------
function updateSpeed() {
  const value = +$('speed').value;
  state.speed = state.mode === 'walk' ? 1.5 * 2 ** ((value - 45) / 45) : 200 ** (value / 100);
  $('speedVal').textContent = `${state.speed < 10 ? state.speed.toFixed(1) : Math.round(state.speed)} m/s`;
}
$('speed').addEventListener('input', updateSpeed);
// Walk-in points along the first-base exterior, in Blender metres.
for (const [id, x, y, yaw, pitch] of [
  ['ticket1B', 44, -105.7, 123, 2],
  ['starGate', -35.95, -65.52, 22, 5],
  ['gateThree', -79.65, -15.25, 3, 6],
  ['skyGate', -80.4, -2.5, 15, 7],
]) {
  $(id).addEventListener('click', async () => {
    closePanelIfNarrow();
    await setMode('walk', true, {pos: [x, y, 9.39], yaw, pitch});
    writeHash(true);
  });
}
$('dodramStart').addEventListener('click', async () => {
  closePanelIfNarrow();
  await setMode('walk', true, DODRAM);
  writeHash(true);
});
$('menuBtn').addEventListener('click', () => toggleOverlay('panel'));
for (const b of $('modeSeg').children) b.addEventListener('click', () => setMode(b.dataset.mode));
$('sunAz').addEventListener('input', () => updateSun(false));
$('sunEl').addEventListener('input', () => updateSun(false));
for (const b of $('sunModeSeg').children) b.addEventListener('click', () => setSunMode(b.dataset.sunmode));
function syncSeasonChips() {
  const md = $('sunDate').value.slice(5);
  for (const b of $('seasonChips').children) b.classList.toggle('on', b.dataset.md === md);
}
$('sunDate').addEventListener('change', () => {
  $('sunDate').value ||= initialSunDate;
  syncSeasonChips();
  updateSun(false);
});
for (const b of $('seasonChips').children) {
  b.addEventListener('click', () => {
    const y = ($('sunDate').value || initialSunDate).slice(0, 4);
    $('sunDate').value = `${y}-${b.dataset.md}`;
    syncSeasonChips();
    updateSun(false);
  });
}
$('sunTime').addEventListener('input', () => {
  if (sunState.playing) setSunPlay(false);
  updateSun(false);
});
for (const b of $('timeChips').children) {
  if (b.id === 'sunPlayBtn') continue;
  b.addEventListener('click', () => {
    if (sunState.playing) setSunPlay(false);
    const ev = sunEvents($('sunDate').value);
    const t = b.dataset.t === 'rise' ? Math.round(ev.riseMin)
      : b.dataset.t === 'noon' ? Math.round(ev.noonMin)
      : b.dataset.t === 'set' ? Math.round(ev.setMin) : +b.dataset.t;
    $('sunTime').value = t;
    updateSun(false);
  });
}
$('sunPlayBtn').addEventListener('click', () => {
  if (!sunState.playing) {
    const ev = getSunEvents($('sunDate').value);
    if (+$('sunTime').value >= Math.min(1400, ev.setMin + 115)) {
      const startM = Math.max(270, Math.round(ev.riseMin - 15));
      $('sunTime').value = startM;
      sunState.minutes = startM;
    }
  }
  setSunPlay(!sunState.playing);
});
$('quality').addEventListener('change', (e) => setQuality(e.target.value));
$('gameLight').addEventListener('change', (e) => { gameLights.mode = e.target.value; updateSun(false); });
$('copyLink').addEventListener('click', async () => {
  writeHash(true);
  try { await navigator.clipboard.writeText(location.href); toast('시점 링크를 복사했습니다'); }
  catch { toast('복사가 막혀 있어 주소창의 링크를 쓰세요'); }
});
if (isCompact()) { $('panel').classList.add('hidden'); $('help').classList.add('hidden'); }

// 휴대폰(세로·가로 모두) 또는 좁은 창: 메뉴가 화면을 많이 가린다
function isPhone() { return matchMedia('(pointer: coarse)').matches && Math.min(innerWidth, innerHeight) <= 500; }
function isCompact() { return innerWidth <= 640 || isPhone(); }
function closePanelIfNarrow() { if (isCompact()) $('panel').classList.add('hidden'); }

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------- 시점 링크 (#x,y,z,yaw,pitch[,walk] — Blender m·도) ----------
let lastHash = '';
function writeHash(force = false) {
  const p = state.pos;
  const h = `#${[p.x, -p.z, p.y].map((v) => v.toFixed(2)).join(',')},${(state.yaw / DEG).toFixed(1)},${(state.pitch / DEG).toFixed(1)}${state.mode === 'walk' ? ',walk' : ''}`;
  if (h !== lastHash || force) { history.replaceState(null, '', h); lastHash = h; }
}
function readHash() {
  const parts = location.hash.slice(1).split(',');
  const walk = parts[5] === 'walk';
  if (parts.length !== (walk ? 6 : 5)) return null;
  const v = parts.slice(0, 5).map(Number);
  if (parts.slice(0, 5).some(value => !value.trim()) || !v.every(Number.isFinite)) return null;
  setView(fromBlender(v[0], v[1], v[2]), v[3], v[4]);
  return walk ? 'walk' : 'fly';
}

// ---------- 매 프레임 ----------
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _mv = new THREE.Vector3();
function update(dt) {
  const k = (c) => keys.has(c);
  const fwd = (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0) - touch.jy;
  const side = (k('KeyD') || k('ArrowRight') ? 1 : 0) - (k('KeyA') || k('ArrowLeft') ? 1 : 0) + touch.jx;
  const fast = k('ShiftLeft') || k('ShiftRight'), slow = k('ControlLeft') || k('ControlRight');
  if (state.mode === 'fly') {
    const up = (k('KeyE') || k('Space') || touch.up ? 1 : 0) - (k('KeyQ') || k('KeyC') || touch.down ? 1 : 0);
    if (!fwd && !side && !up) return false;
    forward(_f);
    _r.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
    _mv.set(0, 0, 0).addScaledVector(_f, fwd).addScaledVector(_r, side);
    _mv.y += up;
    if (_mv.lengthSq() > 1) _mv.normalize();
    state.pos.addScaledVector(_mv, state.speed * (fast ? 4 : 1) * (slow ? 0.2 : 1) * dt);
    return true;
  }
  if (!fwd && !side && state.grounded && !collidersDirty && !dirty) {
    animating = landy.animate(dt, 0, 0, true);
    return false;
  }
  const speed = state.speed * (fast ? 3 : 1) * (slow ? 0.4 : 1);
  _f.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  _r.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  _mv.set(0, 0, 0).addScaledVector(_f, fwd).addScaledVector(_r, side);
  if (_mv.lengthSq() > 1) _mv.normalize();
  _mv.multiplyScalar(speed * dt);
  const before = state.pos.clone();
  walkStep(dt, _mv);
  animating = landy.animate(dt, state.pos.x - before.x, state.pos.z - before.z, state.grounded, fast);
  return before.distanceToSquared(state.pos) > 1e-10;
}

let last = performance.now(), frames = 0, fpsT = last, hashT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (sunState.playing && sunState.mode === 'real') {
    const ev = getSunEvents(sunState.date);
    const startM = Math.max(270, ev.riseMin - 20);
    const endM = Math.min(1410, ev.setMin + 120);   // v106: 해 진 뒤 2시간까지 (경기 조명이 켜진 밤도 보이게)
    let nextM = sunState.minutes + dt * 75;
    if (nextM > endM) nextM = startM;
    sunState.minutes = nextM;
    $('sunTime').value = Math.round(nextM);
    updateSun(true);
  }
  const flying = updateFly(dt);
  animating = false;
  const moved = update(dt);
  const doorMoved = updateSuiteDoors(state.pos, dt);
  const galleryMoved = updateGalleryDoors(state.pos, dt);
  offerLift();
  if (moved) cancelFly();
  updatePreview(now);
  const changed = flying || moved || dirty || doorMoved || galleryMoved || cameraReturning;
  if (changed) {
    applyCamera(dt);
    updateDetail();
    updateOverviewControls();
    if (gameLights.level > 0.01) updateGlows();
    if (zoneView.on) updateZoneLabels();
    dirty = false;
    const p = state.pos;
    const camAz = (((FIELD_AZIMUTH - state.yaw / DEG) % 360) + 360) % 360;
    $('pos').innerHTML = `X <b>${p.x.toFixed(1)}</b> Y <b>${(-p.z).toFixed(1)}</b> Z <b>${p.y.toFixed(1)}</b> m · 방위 <b>${Math.round(camAz)}° ${dir8(camAz)}</b>`;
    updateCompass();
    hashT = now;
  }
  // 제자리 호흡만 바뀌면 좌석 LOD·HUD·공유 주소 갱신을 건너뛴다.
  if (changed || animating) {
    renderer.render(scene, camera);
    frames++;
  }
  if (hashT && now - hashT > 500) { writeHash(); hashT = 0; }
  if (now - fpsT > 1000) {
    $('fps').textContent = frames ? `${Math.round((frames * 1000) / (now - fpsT))} fps` : '멈춤 (움직이면 그림)';
    frames = 0; fpsT = now;
  }
}

// 콘솔 점검용 (성능 재기·걷기·태양 궤적 시험)
window.__lf = { THREE, renderer, scene, camera, state, sunState, solarPosition, sunEvents, setSunMode, setSunPlay, updateSun, setMode, update, applyCamera, sitAt, goPreset, flyTo, showOverviewPins, hideOverviewPins };

// ---------- 화면 크기 · 가로/세로 전환 ----------
// 휴대폰을 돌리면 캔버스(CSS로 화면 전체)가 새 크기가 되고, 그 크기에 해상도·화면비를 맞춘다.
// iOS는 resize 때 innerWidth/innerHeight가 늦게 바뀌는 일이 있어 실제 캔버스 크기를 재고,
// 돌린 뒤 잠깐 더 다시 잰다.
let viewW = 0, viewH = 0, viewLand = null;
function fitView() {
  const w = canvas.clientWidth || innerWidth, h = canvas.clientHeight || innerHeight;
  if (!w || !h) return;
  if (w !== viewW || h !== viewH) {
    viewW = w; viewH = h;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    markDirty();
  }
  const land = w > h;
  if (viewLand !== null && land !== viewLand) onRotate(land);
  viewLand = land;
}
function onRotate(land) {
  // 돌리는 동안 떨어진 손가락은 놓은 것으로 (조이스틱이 밀린 채 남지 않게)
  touch.joyId = touch.lookId = null; touch.jx = touch.jy = 0; touch.up = touch.down = false;
  $('joy').style.display = 'none';
  if (document.activeElement instanceof HTMLElement && document.activeElement.matches('select, input')) document.activeElement.blur();
  if (isPhone()) {
    // 휴대폰 가로 = 꽉 찬 3D 보기: 메뉴·도움말을 접는다 (☰로 다시 열기)
    $('help').classList.add('hidden');
    if (land) $('panel').classList.add('hidden');
  }
}
function refitSoon() {
  fitView();
  requestAnimationFrame(fitView);
  setTimeout(fitView, 150);
  setTimeout(fitView, 500);
}
if ('ResizeObserver' in window) new ResizeObserver(fitView).observe(canvas);
addEventListener('resize', refitSoon);
addEventListener('orientationchange', refitSoon);
if (screen.orientation && screen.orientation.addEventListener) screen.orientation.addEventListener('change', refitSoon);
if (window.visualViewport) visualViewport.addEventListener('resize', fitView);
fitView();

// ---------- 시작 ----------
(async () => {
  const otherMode = lite ? '상세 모델 열기' : '간편 모델 열기';
  $('detailSwitch').textContent = otherMode;
  $('detailSwitch').addEventListener('click', () => { writeHash(true); switchDetail(); });
  $('loadDetailSwitch').textContent = otherMode;
  $('loadDetailSwitch').hidden = false;
  $('loadDetailSwitch').addEventListener('click', switchDetail);
  try {
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2를 쓸 수 없는 브라우저입니다');
    $('loadModel').textContent = lite ? '간편 3D 모델을 불러오는 중입니다.' : '상세 3D 모델을 불러오는 중입니다.';
    if (lite) $('quality').value = 'low';
    updateSpeed();
    $('sunDate').value = initialSunDate;
    $('sunTime').value = initialSunMinutes;
    $('sunTimeVal').textContent = fmtHM(initialSunMinutes);
    syncSeasonChips();
    await loadAll();
    setupGameLights(manifest.lamps && manifest.lamps.groups);   // v106
    showModelInfo();
    buildOverviewPins();
    buildSeatUI();
    setQuality($('quality').value);
    updateSun();
    const savedMode = readHash();
    if (savedMode) await setMode(savedMode, true);
    else await setMode('walk', true, DODRAM);
    applyCamera();
    $('loading').remove();
    requestAnimationFrame(frame);
  } catch (err) {
    window.showViewerError(err);
  }
})();
