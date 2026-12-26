import * as THREE from 'three';

// 좌우 두 걸음의 이동 거리(m). scripts/landy/motion.py와 같은 값.
const WALK_STRIDE = 1.02, RUN_STRIDE = 1.94;
const BOOM = 4.35;
const UP = new THREE.Vector3(0, 1, 0);

// 구장 그림자는 캐시되므로 움직이는 몸의 접지 그림자는 별도로 그린다.
function makeShadow() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(0,0,0,.48)');
  gradient.addColorStop(.5, 'rgba(0,0,0,.27)');
  gradient.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(1.52, 1.52).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true, depthWrite: false }),
  );
}

export function createLandy(scene, gltf, eyeHeight, lite) {
  // 구장 root는 cm, 랜디와 충돌 좌표는 m.
  const body = gltf.scene;
  body.name = 'Landy';
  body.traverse(o => { if (o.isMesh) o.receiveShadow = true; });
  const mixer = new THREE.AnimationMixer(body);
  const action = name => mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, name)).play();
  const idle = action('Idle');
  const walk = action('Walk');
  // 배포 도중 이전 모델이 캐시에 남아 있어도 걷기 모드는 유지한다.
  const runClip = THREE.AnimationClip.findByName(gltf.animations, 'Run');
  const run = runClip && mixer.clipAction(runClip).play();
  // 두 동작의 같은 쪽 발이 동시에 닿도록 진행률을 직접 맞춘다.
  walk.paused = true;
  if (run) run.paused = true;
  const shadow = makeShadow();
  body.visible = shadow.visible = false;
  scene.add(body, shadow);

  const arm = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const idleInterval = 1 / (lite ? 12 : 18);
  let elapsed = 0, weight = 0, distance = BOOM;
  let phase = 0, runWeight = 0;
  let heading = 0, elevation = 1;

  function reset(state) {
    elapsed = weight = 0;
    distance = BOOM;
    elevation = 1;
    heading = body.rotation.y = Math.PI / 2 + state.yaw;
    phase = runWeight = walk.time = 0;
    walk.setEffectiveWeight(0);
    if (run) {
      run.time = 0;
      run.setEffectiveWeight(0);
    }
    idle.setEffectiveWeight(1);
    mixer.update(0);
  }

  function ground(y, n) {
    shadow.position.y = y + .015;
    normal.copy(n);
    if (normal.y < 0) normal.negate();
    shadow.quaternion.setFromUnitVectors(UP, normal);
  }

  function animate(dt, dx, dz, grounded, sprint = false) {
    elapsed += dt;
    const travel = Math.hypot(dx, dz);
    const moving = travel > 1e-5;
    if (moving) heading = Math.atan2(dx, dz);
    const delta = heading - body.rotation.y;
    const turn = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (!moving && !weight && Math.abs(turn) < .001 && elapsed < idleInterval) return false;
    body.rotation.y += turn * (1 - Math.exp(-18 * elapsed));

    // 벽에 막혀 멈췄을 때나 점프 중에는 제자리걸음이 나오지 않게 한다.
    const target = moving && grounded ? 1 : 0;
    if (target) {
      const running = sprint && run ? 1 : 0;
      runWeight = weight ? THREE.MathUtils.damp(runWeight, running, 18, elapsed) : running;
      if (Math.abs(runWeight - running) < .005) runWeight = running;
      // 충돌 처리 뒤 실제 이동 거리만큼 진행한다. Shift 전환 중에도 발 순서를 유지한다.
      const stride = running ? RUN_STRIDE : WALK_STRIDE;
      const duration = running ? runClip.duration : walk.getClip().duration;
      phase = (phase + Math.min(travel / stride, 2.25 * elapsed / duration)) % 1;
      walk.time = phase * walk.getClip().duration;
      if (run) run.time = phase * runClip.duration;
    }
    weight = THREE.MathUtils.damp(weight, target, 16, elapsed);
    if (Math.abs(weight - target) < .005) weight = target;
    idle.setEffectiveWeight(1 - weight);
    walk.setEffectiveWeight(weight * (1 - runWeight));
    if (run) run.setEffectiveWeight(weight * runWeight);
    mixer.update(elapsed);
    elapsed = 0;
    return true;
  }

  function follow(camera, state, castFirst, dt) {
    const { pos, yaw, pitch } = state;
    body.position.copy(pos);
    body.position.y -= eyeHeight;
    shadow.position.x = pos.x;
    shadow.position.z = pos.z;
    // 천장이 낮은 통로는 먼저 카메라 높이를 낮춰 등 뒤의 거리를 확보한다.
    const tilt = pitch - .105;
    const probe = angle => {
      const c = Math.cos(angle);
      arm.set(-c * Math.cos(yaw), -Math.sin(angle), c * Math.sin(yaw));
      return castFirst(pos, arm, BOOM + .22);
    };
    let hit = probe(tilt);
    let rising = false;
    if (tilt >= 0 || tilt <= -.55) {
      elevation = 1;
    } else if (hit) {
      const low = probe(0);
      if (!low || low.distance > hit.distance + .3) {
        elevation = 0;
        hit = low;
      } else {
        elevation = 1;
        hit = probe(tilt);
      }
    } else if (elevation < 1) {
      elevation = Math.min(1, elevation + dt * 2.5);
      rising = elevation < 1;
      hit = probe(tilt * elevation);
    }
    // 벽 앞에서는 당겨 오고 공간이 생기면 원래 거리로 천천히 복귀한다.
    const limit = hit ? Math.max(0, hit.distance - .22) : BOOM;
    distance = Math.min(limit, distance + 6 * dt);
    body.visible = distance > 1.65;
    shadow.visible = body.visible && state.grounded;
    if (body.visible) {
      camera.position.addScaledVector(arm, distance);
      camera.rotation.x = tilt * elevation + .105;
    }
    return distance < limit || rising;
  }

  function hide() { body.visible = shadow.visible = false; }
  return { reset, ground, animate, follow, hide };
}
