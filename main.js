// 랜더스필드 3D 둘러보기 — Blender 실측 모델(glb) + 자유 카메라(비행·걷기) + 좌석 시점
// 좌표: Blender(m) (x, y, z) = (중견수 쪽, 3루 쪽, 위)  →  three (x, z, −y).  glb는 cm라 root를 0.01배.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { computeBoundsTree } from 'three-mesh-bvh';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;

const DEG = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const fromBlender = (x, y, z) => new THREE.Vector3(x, z, -y);
const fromUE = (x, y, z) => new THREE.Vector3(x / 100, z / 100, y / 100);
const FIELD_AZIMUTH = 174.1;   // 중견수 방향(+X) 방위각 (specs.md 0장)

const LAYER_NAMES = {
  Field: '그라운드', Logos: '로고·광고', Fence: '펜스', Stands: '관중석 바닥',
  Structures: '지붕·전광판', Details: '좌석·난간', Exterior: '외관', Entrances: '출입구·콘코스',
};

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
  { name: '그린존 · 크리스피크림', pos: [132.0, 63.2, 15.0], yaw: -66, pitch: 3 },
  { name: '빅보드 밑 · 가챠/만두', pos: [147.86, 19.2, 14.75], yaw: 58, pitch: -2 },
  { name: '외야 7 GATE · 자담', pos: [144.76, -14.4, 14.75], yaw: 44, pitch: -2 },
  { name: '우익 푸드코트 · 26번', pos: [68.0, -28.0, 21.0], yaw: -48, pitch: -8 },
];

// ---------- 렌더러·장면 ----------
const canvas = $('view');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, logarithmicDepthBuffer: true, powerPreference: 'high-performance' });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.shadowMap.autoUpdate = false;   // 정적인 장면: 해·보이기가 바뀔 때만 그림자를 다시 그린다

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.1, 6000);
camera.rotation.order = 'YXZ';

// 하늘: 해 높이에 따라 색이 바뀌는 그라데이션 + 해 둘레 빛 (물리 하늘은 해가 높으면 회색으로 바램)
const skyMat = new THREE.ShaderMaterial({
  uniforms: {
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, zenith: { value: new THREE.Color() },
    horizon: { value: new THREE.Color() }, sunColor: { value: new THREE.Color() }, groundCol: { value: new THREE.Color(0.22, 0.22, 0.22) },
  },
  vertexShader: `varying vec3 vDir;
    void main() { vec4 wp = modelMatrix * vec4(position, 1.0); vDir = wp.xyz - cameraPosition;
      gl_Position = projectionMatrix * viewMatrix * wp; gl_Position.z = gl_Position.w; }`,
  fragmentShader: `uniform vec3 sunDir, zenith, horizon, sunColor, groundCol; varying vec3 vDir;
    void main() { vec3 d = normalize(vDir); float h = d.y;
      vec3 col = h > 0.0 ? mix(horizon, zenith, pow(h, 0.5)) : horizon;
      float s = max(dot(d, sunDir), 0.0);
      col += sunColor * (pow(s, 1500.0) * 30.0 + pow(s, 16.0) * 0.35 + pow(s, 3.0) * 0.08);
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

const root = new THREE.Group();
root.scale.setScalar(0.01);
scene.add(root);
scene.fog = new THREE.Fog(0xc0d4ea, 450, 3200);   // 먼 땅을 지평선 색에 녹인다
const extras = [];          // 모델 밖에 덧붙인 것 (광장 바깥 땅) — 걷기 충돌에도 넣는다
const layers = {};          // 이름 → THREE.Group
let bounds = new THREE.Box3(new THREE.Vector3(-200, -5, -200), new THREE.Vector3(200, 50, 200));

// ---------- 상태 ----------
const state = {
  pos: new THREE.Vector3(), yaw: 0, pitch: 0, mode: 'fly', speed: 10, vy: 0, grounded: false,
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
function applyCamera() {
  camera.position.copy(state.pos);
  camera.rotation.set(state.pitch, state.yaw - Math.PI / 2, 0);
}
function forward(v = new THREE.Vector3()) {
  const cp = Math.cos(state.pitch);
  return v.set(cp * Math.cos(state.yaw), Math.sin(state.pitch), -cp * Math.sin(state.yaw));
}

// ---------- 해 ----------
function updateSun() {
  const az = +$('sunAz').value, el = +$('sunEl').value;
  const ys = (FIELD_AZIMUTH - az) * DEG, e = el * DEG;
  const dir = fromBlender(Math.cos(e) * Math.cos(ys), Math.cos(e) * Math.sin(ys), Math.sin(e)).normalize();
  const c = bounds.getCenter(new THREE.Vector3());
  sun.target.position.copy(c);
  sun.position.copy(c).addScaledVector(dir, 600);
  const t = Math.min(1, el / 25);   // 낮은 해는 주황빛·약하게, 하늘도 노을빛
  sun.color.setRGB(1, 0.72 + 0.24 * t, 0.5 + 0.4 * t);
  sun.intensity = 1.0 + 1.8 * t;
  const u = skyMat.uniforms;
  u.sunDir.value.copy(dir);
  u.zenith.value.setRGB(0.05 + 0.05 * t, 0.12 + 0.13 * t, 0.32 + 0.3 * t);
  u.horizon.value.setRGB(0.85 - 0.3 * t, 0.55 + 0.13 * t, 0.4 + 0.42 * t);
  u.sunColor.value.copy(sun.color);
  scene.fog.color.copy(u.horizon.value);
  if (envRT) envRT.dispose();
  envRT = pmrem.fromScene(envScene, 0, 0.1, 100);
  scene.environment = envRT.texture;
  const names = ['북', '북동', '동', '남동', '남', '남서', '서', '북서'];
  $('sunAzVal').textContent = `${az}° ${names[Math.round(az / 45) % 8]}`;
  $('sunElVal').textContent = `${el}°`;
  renderer.shadowMap.needsUpdate = true;
  markDirty();
}

function fitShadow() {
  const size = bounds.getSize(new THREE.Vector3());
  const r = 0.5 * Math.hypot(size.x, size.y, size.z);
  const sc = sun.shadow.camera;
  sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 600 - r; sc.far = 600 + r;
  sc.updateProjectionMatrix();
}

function setQuality(q) {
  const dpr = devicePixelRatio || 1;
  const coarse = matchMedia('(pointer: coarse)').matches;
  renderer.setPixelRatio(q === 'high' ? Math.min(dpr, 2) : q === 'mid' ? Math.min(dpr, coarse ? 1.25 : 1.5) : Math.min(dpr, 1) * 0.85);
  const shadows = q !== 'low';
  const map = q === 'high' ? 8192 : coarse ? 2048 : 4096;
  sun.castShadow = shadows;
  if (sun.shadow.map && sun.shadow.mapSize.x !== map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  sun.shadow.mapSize.set(map, map);
  renderer.shadowMap.needsUpdate = true;
  scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
  markDirty();
}

// ---------- 머티리얼 손보기 (Blender 색만 있음 — 유리·그물·화면) ----------
function fixMaterial(mesh) {
  const m = mesh.material;
  const n = m.name || '';
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  if (/Glass/.test(n)) {
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide;
    m.opacity = /Railing/.test(n) ? 0.22 : 0.5;
    m.roughness = 0.05; m.metalness = 0.0;
    mesh.castShadow = false;
  } else if (n === 'M_Backstop_Net') {
    m.transparent = true; m.depthWrite = false; m.side = THREE.DoubleSide; m.opacity = 0.25;
    mesh.castShadow = false;
  } else if (/Seat_Number/.test(n)) {
    m.transparent = false; m.alphaTest = 0.5; m.depthWrite = true;
    mesh.castShadow = false;
  }
  if (/^M_Logo_(BigBoard|Backstop_LED|LineScore413)/.test(n) && m.map) {
    m.emissiveMap = m.map; m.emissive.setRGB(1, 1, 1); m.emissiveIntensity = 0.9;
  } else if (n === 'M_LED_Ribbon' || n === 'M_Light_Panel' || n === 'M_LineScore_Led' || n === 'M_Clock_Orange') {
    m.emissive.copy(m.color); m.emissiveIntensity = 1.0;
  }
}

// ---------- 불러오기 ----------
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
const loader = new GLTFLoader().setDRACOLoader(draco);
let manifest = null;
let seatData = null;

async function loadAll() {
  manifest = await (await fetch('models/manifest.json', { cache: 'no-cache' })).json();
  $('ver').textContent = manifest.version;
  const total = manifest.files.reduce((s, f) => s + f.bytes, 0);
  const got = {};
  let decoded = 0;
  const show = () => {
    const sum = Object.values(got).reduce((s, v) => s + v, 0);
    $('loadBar').style.width = `${Math.min(100, (sum / total) * 95 + (decoded / manifest.files.length) * 5).toFixed(1)}%`;
    $('loadText').textContent = sum < total
      ? `내려받는 중 ${(sum / 1e6).toFixed(1)} / ${(total / 1e6).toFixed(1)} MB`
      : `압축 푸는 중 ${decoded} / ${manifest.files.length}`;
  };
  const seatsP = fetch(`data/seats.json?v=${manifest.version}`).then((r) => r.json()).catch(() => null);
  await Promise.all(manifest.files.map((f) => new Promise((resolve, reject) => {
    loader.load(`models/${f.file}?v=${manifest.version}`, (gltf) => {
      const g = gltf.scene;
      g.name = f.name;
      g.traverse((o) => { if (o.isMesh) fixMaterial(o); });
      root.add(g);
      layers[f.name] = g;
      decoded++; show(); resolve();
    }, (e) => { got[f.name] = e.loaded; show(); }, reject);
  })));
  seatData = await seatsP;
  root.updateMatrixWorld(true);
  bounds = new THREE.Box3().setFromObject(root);
  fitShadow();
  addOuterGround();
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

// ---------- 보이기 ----------
function buildLayerUI() {
  const box = $('layers');
  for (const f of manifest.files) {
    const id = `layer-${f.name}`;
    const label = document.createElement('label');
    label.innerHTML = `<input type="checkbox" id="${id}" checked> ${LAYER_NAMES[f.name] || f.name}`;
    label.title = `${f.name}.glb · 삼각형 ${f.tris.toLocaleString()}개`;
    box.appendChild(label);
    label.querySelector('input').addEventListener('change', (e) => {
      layers[f.name].visible = e.target.checked;
      collidersDirty = true;
      renderer.shadowMap.needsUpdate = true;
      markDirty();
    });
  }
  const tris = manifest.files.reduce((s, f) => s + f.tris, 0);
  $('info').textContent = `${manifest.blend} · 삼각형 ${(tris / 1e6).toFixed(2)}M · ${manifest.generated} 내보냄`;
}

// ---------- 좌석 ----------
const ZONE_ORDER = ['랜더스 라이브존', '피코크 테이블석', '노브랜드 테이블석', '덕아웃 상단석', '1루 응원석', '3루 원정응원석',
  '이마트 프렌들리존', '1루 내야필드석', '3루 내야필드석', '외야 우익', '외야 좌익', 'SKY탁자석', '4층 SKY뷰석 앞 띠', '4층 SKY뷰석', '기타'];
function zoneOf(b) {
  if (/^V\d/.test(b)) return '랜더스 라이브존';
  if (/^N\d/.test(b)) return '1루 응원석';
  if (/^FR/.test(b)) return '이마트 프렌들리존';
  const n = parseInt(b, 10);
  if (n >= 401) return '4층 SKY뷰석';
  if (n >= 301) return '4층 SKY뷰석 앞 띠';
  if (n >= 207) return '3루 내야필드석';
  if (n >= 204) return '외야 우익';
  if (n >= 201) return '1루 내야필드석';
  if (n >= 115) return '3루 내야필드석';
  if (n >= 107) return '외야 좌익';
  if (n >= 104) return '외야 우익';
  if (n >= 101) return '1루 내야필드석';
  if (n >= 36) return 'SKY탁자석';
  if (n >= 27) return '3루 원정응원석';
  if ([7, 9, 23, 25].includes(n)) return '덕아웃 상단석';
  if (n >= 11 && n <= 22) return n % 2 ? '피코크 테이블석' : '노브랜드 테이블석';
  if (n <= 6) return '1루 응원석';
  return '기타';
}
const natural = (a, b) => a.localeCompare(b, 'ko', { numeric: true });

function buildSeatUI() {
  const selB = $('seatBlock'), selR = $('seatRow'), selN = $('seatNo');
  if (!seatData) { $('seatNote').textContent = '좌석 표(data/seats.json)를 불러오지 못했습니다.'; return; }
  const groups = {};
  for (const b of Object.keys(seatData.blocks).sort(natural)) (groups[zoneOf(b)] ||= []).push(b);
  for (const z of ZONE_ORDER) {
    if (!groups[z]) continue;
    const og = document.createElement('optgroup');
    og.label = z;
    for (const b of groups[z]) og.appendChild(new Option(b, b));
    selB.appendChild(og);
  }
  const fillRows = () => {
    selR.innerHTML = '';
    for (const r of Object.keys(seatData.blocks[selB.value]).sort(natural)) selR.appendChild(new Option(`${r}열`, r));
    fillNos();
  };
  const fillNos = () => {
    selN.innerHTML = '';
    for (const s of seatData.blocks[selB.value][selR.value]) selN.appendChild(new Option(`${s[0]}번`, s[0]));
    selN.selectedIndex = Math.floor(selN.options.length / 2);
  };
  selB.addEventListener('change', fillRows);
  selR.addEventListener('change', fillNos);
  selB.value = 'V3';
  fillRows();
  $('seatGo').addEventListener('click', () => { sitAt(selB.value, selR.value, +selN.value); closePanelIfNarrow(); });
}

function seatRecord(block, row, no) {
  const r = seatData?.blocks[block]?.[row];
  if (!r) return null;
  return (no != null && r.find((s) => s[0] === no)) || r[Math.floor(r.length / 2)];
}
function sitAt(block, row, no) {
  const s = seatRecord(block, row, no);
  if (!s) return toast('그 좌석을 찾지 못했습니다');
  const [num, x, y, z, yawUE] = s;
  const dir = new THREE.Vector3(Math.cos(yawUE * DEG), 0, Math.sin(yawUE * DEG));
  const eye = fromUE(x, y, z).addScaledVector(dir, 0.25);
  eye.y += 0.5;   // 등판 뒤 번호 가운데 → 앉은 눈높이
  setMode('fly', true);
  setView(eye, -yawUE, -9);
  toast(`${block} ${row}열 ${num}번에 앉았습니다`);
}

// ---------- 시점 버튼 ----------
function buildPresetUI() {
  const box = $('presets');
  PRESETS.forEach((p, i) => {
    const b = document.createElement('button');
    b.className = 'btn';
    b.innerHTML = `${p.name}${i < 9 ? `<kbd>${i + 1}</kbd>` : ''}`;
    b.addEventListener('click', () => { goPreset(i); closePanelIfNarrow(); });
    box.appendChild(b);
  });
}
function goPreset(i) {
  const p = PRESETS[i];
  if (!p) return;
  if (p.seat) return sitAt(p.seat[0], p.seat[1], null);
  setMode('fly', true);
  setView(fromBlender(...p.pos), p.yaw, p.pitch);
  toast(p.name);
}

// ---------- 충돌 (걷기) ----------
const EYE = 1.6, RADIUS = 0.3, STEP = 0.55, JUMP = 4.2, GRAVITY = 9.8;
let colliders = [];          // { mesh, box(world) }
let collidersDirty = true;
let bvhReady = false;

async function buildBVH() {
  const meshes = [];
  root.traverse((o) => { if (o.isMesh && !/Seat_Number/.test(o.material.name)) meshes.push(o); });
  meshes.push(...extras);
  const total = meshes.reduce((s, m) => s + (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3, 0);
  let done = 0;
  for (const m of meshes) {
    if (!m.geometry.boundsTree) m.geometry.computeBoundsTree();
    done += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
    $('walkNote').textContent = `충돌 준비 중… ${Math.round((done / total) * 100)}%`;
    await new Promise((r) => setTimeout(r, 0));
  }
  bvhReady = true;
  $('walkNote').textContent = '걷기: 중력·충돌이 켜지고 계단을 오를 수 있습니다.';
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
  near = colliders.filter((c) => c.box.distanceToPoint(feet) < 4);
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
  if (state.grounded) state.lastSafe.copy(feet);
  if (feet.y < bounds.min.y - 30) { feet.copy(state.lastSafe); state.vy = 0; toast('떨어져서 마지막 자리로 돌아왔습니다'); }
  state.pos.copy(feet).setY(feet.y + EYE);
}

async function setMode(mode, quiet = false) {
  if (mode === state.mode) return;
  if (mode === 'walk') {
    if (!bvhReady) { toast('충돌 준비 중…'); await ensureBVH(); }
    refreshColliders();
    // 발밑 바닥으로 바로 내려선다
    near = colliders;
    const g = castFirst(state.pos, DOWN, 2000);
    if (!g) { toast('발밑에 바닥이 없습니다 — 바닥 위로 가서 다시 해 보세요'); return; }
    state.pos.y -= g.distance - EYE;
    state.vy = 0; state.grounded = true;
    state.lastSafe.copy(state.pos).setY(state.pos.y - EYE);
    state.pitch = Math.max(-20 * DEG, Math.min(20 * DEG, state.pitch));
  }
  state.mode = mode;
  for (const b of $('modeSeg').children) b.classList.toggle('on', b.dataset.mode === mode);
  $('modeBadge').textContent = mode === 'walk' ? '걷기' : '비행';
  $('upBtn').textContent = mode === 'walk' ? '⤒' : '▲';
  $('downBtn').style.visibility = mode === 'walk' ? 'hidden' : 'visible';
  if (!quiet) toast(mode === 'walk' ? '걷기 — 중력·충돌 켬' : '비행 — 자유 카메라');
  markDirty();
}

// ---------- 입력 ----------
const keys = new Set();
const touch = { joyId: null, jcx: 0, jcy: 0, jx: 0, jy: 0, lookId: null, lx: 0, ly: 0, up: false, down: false };
const SENS = 0.0022;
function look(dx, dy, k = 1) {
  state.yaw -= dx * SENS * k;
  state.pitch = Math.max(-89 * DEG, Math.min(89 * DEG, state.pitch - dy * SENS * k));
  markDirty();
}
const typing = (e) => e.target instanceof HTMLElement && e.target.closest('select, input, textarea');
addEventListener('keydown', (e) => {
  if (typing(e)) return;
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'KeyG') setMode(state.mode === 'walk' ? 'fly' : 'walk');
  else if (e.code === 'KeyH') $('help').classList.toggle('hidden');
  else if (e.code === 'KeyM') $('panel').classList.toggle('hidden');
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
document.addEventListener('pointerlockchange', () => canvas.classList.toggle('locked', document.pointerLockElement === canvas));
canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const s = $('speed');
  s.value = Math.max(0, Math.min(100, +s.value + (e.deltaY < 0 ? 4 : -4)));
  updateSpeed();
}, { passive: false });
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
  state.speed = Math.pow(200, +$('speed').value / 100);   // 1 ~ 200 m/s
  $('speedVal').textContent = `${state.speed < 10 ? state.speed.toFixed(1) : Math.round(state.speed)} m/s`;
}
$('speed').addEventListener('input', updateSpeed);
$('menuBtn').addEventListener('click', () => $('panel').classList.toggle('hidden'));
for (const b of $('modeSeg').children) b.addEventListener('click', () => setMode(b.dataset.mode));
$('sunAz').addEventListener('input', updateSun);
$('sunEl').addEventListener('input', updateSun);
$('quality').addEventListener('change', (e) => setQuality(e.target.value));
$('copyLink').addEventListener('click', async () => {
  writeHash(true);
  try { await navigator.clipboard.writeText(location.href); toast('시점 링크를 복사했습니다'); }
  catch { toast('복사가 막혀 있어 주소창의 링크를 쓰세요'); }
});
if (innerWidth <= 640) { $('panel').classList.add('hidden'); $('help').classList.add('hidden'); }

function closePanelIfNarrow() { if (innerWidth <= 640) $('panel').classList.add('hidden'); }

let toastTimer = 0;
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 1800);
}

// ---------- 시점 링크 (#x,y,z,yaw,pitch — Blender m·도) ----------
let lastHash = '';
function writeHash(force = false) {
  const p = state.pos;
  const h = `#${[p.x, -p.z, p.y].map((v) => v.toFixed(2)).join(',')},${(state.yaw / DEG).toFixed(1)},${(state.pitch / DEG).toFixed(1)}`;
  if (h !== lastHash || force) { history.replaceState(null, '', h); lastHash = h; }
}
function readHash() {
  const v = location.hash.slice(1).split(',').map(Number);
  if (v.length >= 5 && v.every(Number.isFinite)) { setView(fromBlender(v[0], v[1], v[2]), v[3], v[4]); return true; }
  return false;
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
  const speed = (fast ? 4.5 : 1.5) * (slow ? 0.4 : 1);
  _f.set(Math.cos(state.yaw), 0, -Math.sin(state.yaw));
  _r.set(Math.sin(state.yaw), 0, Math.cos(state.yaw));
  _mv.set(0, 0, 0).addScaledVector(_f, fwd).addScaledVector(_r, side);
  if (_mv.lengthSq() > 1) _mv.normalize();
  _mv.multiplyScalar(speed * dt);
  const before = state.pos.clone();
  walkStep(dt, _mv);
  return before.distanceToSquared(state.pos) > 1e-10;
}

let last = performance.now(), frames = 0, fpsT = last, hashT = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  const moved = update(dt);
  if (moved || dirty) {
    applyCamera();
    renderer.render(scene, camera);
    dirty = false;
    frames++;
    const p = state.pos;
    $('pos').innerHTML = `X <b>${p.x.toFixed(1)}</b> Y <b>${(-p.z).toFixed(1)}</b> Z <b>${p.y.toFixed(1)}</b> m · 방향 <b>${(((state.yaw / DEG) % 360 + 360) % 360).toFixed(0)}°</b>`;
    hashT = now;
  }
  if (hashT && now - hashT > 500) { writeHash(); hashT = 0; }
  if (now - fpsT > 1000) {
    $('fps').textContent = frames ? `${Math.round((frames * 1000) / (now - fpsT))} fps` : '멈춤 (움직이면 그림)';
    frames = 0; fpsT = now;
  }
}

// 콘솔 점검용 (성능 재기·걷기 시험)
window.__lf = { THREE, renderer, scene, camera, state, setMode, update, applyCamera, sitAt, goPreset };

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
  markDirty();
});

// ---------- 시작 ----------
(async () => {
  try {
    if (!renderer.capabilities.isWebGL2) throw new Error('WebGL2를 쓸 수 없는 브라우저입니다');
    updateSpeed();
    await loadAll();
    buildLayerUI();
    buildPresetUI();
    buildSeatUI();
    setQuality($('quality').value);
    updateSun();
    if (!readHash()) goPreset(0);
    $('loading').remove();
    requestAnimationFrame(frame);
    // 데스크톱은 걷기용 충돌 구조를 미리 만들어 둔다 (휴대폰은 메모리 때문에 걷기를 켤 때)
    if (!matchMedia('(pointer: coarse)').matches) setTimeout(ensureBVH, 1500);
  } catch (err) {
    console.error(err);
    $('loading').classList.add('error');
    $('loadText').textContent = `불러오지 못했습니다: ${err.message || err}`;
  }
})();
