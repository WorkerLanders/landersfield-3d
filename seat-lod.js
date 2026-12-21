import * as THREE from 'three';

// 좌석 한 개의 원본에서 격자 안 정점을 모은 뒤 면적이 사라진 삼각형을 뺀다.
// 같은 위치의 UV 경계와 앞뒤 법선은 따로 보존한다. 좌표 단위는 cm.
function simplify(source, step) {
  const pos = source.attributes.position;
  const cells = new Map(), points = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const key = [x, y, z].map(v => Math.round(v / step)).join(',');
    let cell = cells.get(key);
    if (!cell) {
      cell = { x: 0, y: 0, z: 0, count: 0 };
      cells.set(key, cell);
    }
    cell.x += x; cell.y += y; cell.z += z; cell.count++;
    points.push(cell);
  }
  const indices = [], src = source.index;
  for (let i = 0; i < (src ? src.count : pos.count); i += 3) {
    const a = src ? src.getX(i) : i, b = src ? src.getX(i + 1) : i + 1, c = src ? src.getX(i + 2) : i + 2;
    if (points[a] !== points[b] && points[a] !== points[c] && points[b] !== points[c]) indices.push(a, b, c);
  }
  if (!indices.length) return null;
  const geo = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(source.attributes)) geo.setAttribute(name, attribute);
  const reduced = pos.clone();
  points.forEach((v, i) => reduced.setXYZ(i, v.x / v.count, v.y / v.count, v.z / v.count));
  geo.setAttribute('position', reduced);
  geo.setIndex(indices);
  return geo;
}

// 한 의자의 재질별 메시들이 같은 행렬과 그늘·색 변형 번호를 공유한다.
function batch(n) {
  return {
    meshes: [], count: 0, ids: new Int32Array(n).fill(-1),
    matrix: new THREE.InstancedBufferAttribute(new Float32Array(n * 16), 16).setUsage(THREE.DynamicDrawUsage),
    shade: new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage),
  };
}

export function makeSeats(scene, parent, name, buf, skyBuf, prepare) {
  const a = new Float32Array(buf), n = a.length / 12;
  const sky = skyBuf && new Uint8Array(skyBuf);
  const near = batch(n), mid = batch(n), far = batch(n);
  const groups = [near, mid, far];
  const matrices = new Float32Array(n * 16);
  const m = new THREE.Matrix4();
  for (let i = 0, j = 0; i < n; i++, j += 12) {
    m.set(a[j], a[j+1], a[j+2], a[j+3], a[j+4], a[j+5], a[j+6], a[j+7], a[j+8], a[j+9], a[j+10], a[j+11], 0, 0, 0, 1);
    m.toArray(matrices, i * 16);
  }
  let radius = 0;
  scene.updateMatrixWorld(true);
  scene.traverse(o => {
    if (!o.isMesh) return;
    const full = o.geometry.applyMatrix4(o.matrixWorld);
    full.computeBoundingSphere();
    radius = Math.max(radius, full.boundingSphere.center.length() + full.boundingSphere.radius);
    for (const [group, geo] of [[near, full], [mid, simplify(full, 9)], [far, simplify(full, 18)]]) {
      if (!geo) continue;
      const im = new THREE.InstancedMesh(geo, o.material, 0);
      im.instanceMatrix = group.matrix;
      geo.setAttribute('seatShade', group.shade);
      im.name = name + '_' + (o.material.name || o.name) + (group === near ? '' : group === mid ? '_mid' : '_far');
      im.frustumCulled = false; // 아래에서 좌석 한 개씩 판정한다.
      prepare(im, group === near);
      group.meshes.push(im);
      parent.add(im);
    }
  });
  // 초기 구장 경계·그림자 범위에는 모든 좌석을 포함한다.
  near.matrix.array.set(matrices);
  for (const mesh of near.meshes) {
    mesh.count = n;
    mesh.computeBoundingBox();
  }
  const sphere = new THREE.Sphere();
  const outside = new Int32Array(n);
  function append(i, d2, cutoff) {
    const group = d2 < cutoff ? near : d2 < 16 * cutoff ? mid : far;
    const k = group.count++;
    if (group.ids[k] === i) return;
    group.changed = true;
    group.ids[k] = i;
    for (let t = 0; t < 16; t++) group.matrix.array[k * 16 + t] = matrices[i * 16 + t];
    group.shade.setXY(k, (sky?.[i] ?? 255) / 255, i);
  }
  return (cameraPos, frustum, distance, shadow) => {
    for (const group of groups) {
      group.count = 0;
      group.changed = false;
    }
    const cutoff = distance * distance;
    let extra = 0;
    sphere.radius = radius * .01;
    for (let i = 0, j = 0; i < n; i++, j += 16) {
      sphere.center.fromArray(matrices, j + 12).multiplyScalar(.01);
      if (frustum.intersectsSphere(sphere)) append(i, sphere.center.distanceToSquared(cameraPos), cutoff);
      else if (shadow) outside[extra++] = i;
    }
    // 화면 밖에서 그림자만 드리우는 좌석은 뒤에 붙인다. 다음 프레임에
    // 인스턴스 수만 줄어도 현재 시야의 좌석 행렬과 색상은 그대로 유지된다.
    for (let k = 0; k < extra; k++) {
      const i = outside[k];
      sphere.center.fromArray(matrices, i * 16 + 12).multiplyScalar(.01);
      append(i, sphere.center.distanceToSquared(cameraPos), cutoff);
    }
    for (const group of groups) {
      for (const mesh of group.meshes) {
        mesh.count = group.count;
        mesh.visible = group.count > 0;
      }
      if (group.changed) group.matrix.needsUpdate = group.shade.needsUpdate = true;
    }
  };
}
