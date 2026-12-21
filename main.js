import { buildGothamCity } from './city.js?v=grapple-draw-10';
import { createVigilanteRig, animateVigilante } from './player.js?v=grapple-draw-10';
import { buildRiggedBatman } from './batmanRig.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.15, 1600);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
document.body.appendChild(renderer.domElement);

let colliders = [], roofPerches = [], patrols = [], cars = [];
let updatePedestrians = () => {}, updateTraffic = () => {};
let cityReady = false;
const rig = createVigilanteRig(scene);

// ---- Batman GLB model: one static mesh (no skeleton), so the whole body is animated as a single piece ----
const visual = new THREE.Group();               // pivots at the hips so leaning looks natural
visual.rotation.order = 'YXZ';
scene.add(visual);
visual.visible = false;
let batModel = null;
let batRig = null;                               // bones, once the model has been given a skeleton
let useGLB = false;
let facing = Math.PI;                           // the model's front is +z; start facing away from the camera
const HERO_SCALE = 1.5;                         // make the hero bigger or smaller here
const MODEL_HEIGHT = 1.95 * HERO_SCALE;
const HIP = 1.0 * HERO_SCALE;                   // height of the hip pivot above the feet
const CAM_DIST = 6.2;
rig.root.scale.setScalar(HERO_SCALE);           // the built-in character grows too

function setModelMode(glb) {
  useGLB = glb && Boolean(batModel);
  rig.root.visible = !useGLB;
  visual.visible = useGLB;
}

new THREE.GLTFLoader().load(
  'batman.glb',
  (gltf) => {
    try {                                         // give the static mesh a skeleton so the arms and legs can move
      let src = null;
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
      const geo = src.geometry.clone();
      geo.applyMatrix4(src.matrixWorld);          // bake the file's Z-up rotation into the vertices
      const rigged = buildRiggedBatman(geo, src.material);
      batModel = rigged.mesh;
      batRig = rigged.bones;
    } catch (err) {
      console.warn('Could not rig the model; using it as one solid piece.', err);
      batModel = gltf.scene;
    }
    const box = new THREE.Box3().setFromObject(batModel);
    const s = MODEL_HEIGHT / (box.max.y - box.min.y);
    batModel.scale.setScalar(s);
    batModel.position.y = -box.min.y * s - HIP;   // feet sit one hip-height below the pivot
    batModel.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material.side = THREE.DoubleSide;       // the cape is a single sheet
        o.material.envMapIntensity = 0.7;
      }
    });
    visual.add(batModel);
    setModelMode(true);
  },
  undefined,
  (err) => console.warn('batman.glb could not load, using the built-in character instead.', err)
);

let smLean = 0;
let stridePhase = 0;
let landKick = 0;
let prevGrounded = true;
let maxFall = 0;

function animateModel(dt, speed) {
  const t = clock.elapsedTime;
  if (!grounded) maxFall = Math.min(maxFall, playerVel.y);
  else if (!prevGrounded) { if (maxFall < -8) landKick = 1; maxFall = 0; }
  prevGrounded = grounded;
  landKick = Math.max(0, landKick - dt * 4.5);
  stridePhase += dt * speed * 0.9;

  const run = grounded ? Math.min(1, speed / 10) : 0;
  const sprint = speed > 13 ? 1 : 0;
  let lean = Math.sin(t * 1.6) * 0.03 + run * (0.16 + 0.14 * sprint);
  let stretch = 1 + Math.sin(t * 1.6) * 0.006;
  if (grappleActive) { lean = 0.55; stretch = 1.04; }
  else if (gliding) { lean = 1.15 + Math.sin(t * 10) * 0.03; }          // dive-glide with the cape spread
  else if (!grounded) { lean = playerVel.y > 0 ? 0.12 : -0.08; stretch = playerVel.y > 0 ? 1.05 : 1.0; }
  stretch -= landKick * 0.14;                                           // squash on a hard landing

  smLean += (lean - smLean) * (1 - Math.exp(-14 * dt));
  const bob = Math.abs(Math.sin(stridePhase)) * 0.06 * run;
  const sway = batRig ? 0.4 : 1;                // the limbs do the work once the model is rigged
  visual.rotation.set(smLean, facing + Math.sin(stridePhase) * 0.1 * run * sway, Math.sin(stridePhase) * 0.07 * run * sway);
  visual.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
  visual.position.set(playerPos.x, playerPos.y + HIP + bob - landKick * 0.12, playerPos.z);
  if (batRig) animateBones(dt, speed, run, sprint, t);
}

// Arms and legs. Positive x rotation swings a hanging limb backward; negative swings it forward.
function animateBones(dt, speed, run, sprint, t) {
  const R = batRig, k = 1 - Math.exp(-16 * dt);
  const s = Math.sin(stridePhase), c = Math.cos(stridePhase);
  let thP = 0, thN = 0, knP = 0, knN = 0, swP = 0, swN = 0, elP = -0.15, elN = -0.15, adduct = 0.15 + Math.sin(t * 1.6) * 0.02;
  let shoulderZP = -adduct, shoulderZN = adduct, shoulderYP = 0, forearmYP = 0;
  let shoulderYN = 0, forearmYN = 0;
  if (grappleActive) {                                        // brace, snap the launcher arm overhead, then hold through the pull
    const throwT = grappleThrowElapsed;
    const rise = THREE.MathUtils.smoothstep(throwT, 0.18, 0.54);
    const release = THREE.MathUtils.smoothstep(throwT, 0.5, 0.78);
    const pocket = 1 - THREE.MathUtils.smoothstep(throwT, 0, 0.28);
    const recoil = Math.exp(-Math.pow((throwT - 0.68) / 0.1, 2));
    swP = THREE.MathUtils.lerp(-0.95, -0.62, rise) - 0.18 * recoil;
    elP = THREE.MathUtils.lerp(-0.14, -1.18, 1 - release);
    // Keep the free arm extended out from the torso so it stays readable from below.
    swN = -0.22; elN = -0.08;
    adduct = 0.1;
    shoulderZP = THREE.MathUtils.lerp(-2.55, -0.72, pocket);
    shoulderZN = 1.28;
    shoulderYP = THREE.MathUtils.lerp(-0.22, 0.08, pocket);
    forearmYP = -0.16; shoulderYN = 0.12; forearmYN = -0.08;
    thP = -0.34; knP = 0.92; thN = 0.22; knN = 0.5;
  } else if (gliding) {                                       // arms stay spread to hold the cape out
    adduct = 0; elP = elN = 0; thP = thN = 0.18; knP = knN = 0.1;
  } else if (!grounded) {
    adduct = 0.25; swP = swN = -0.9; elP = elN = -0.4;
    if (playerVel.y > 0) { thP = -0.9; knP = 1.2; thN = 0.2; knN = 0.5; }   // rising: one knee driven up
    else { thP = -0.4; knP = 0.6; thN = 0.3; knN = 0.3; }                  // falling: legs reaching for the ground
  } else if (speed > 0.5) {                                   // run cycle: opposite arm and leg swing together
    const aH = 0.55 + 0.3 * sprint, aK = 0.9 + 0.4 * sprint, aS = 0.5 + 0.3 * sprint;
    thP = -s * aH; thN = s * aH; knP = Math.max(0, c) * aK; knN = Math.max(0, -c) * aK;
    swP = s * aS; swN = -s * aS; elP = elN = -(0.5 + 0.4 * sprint); adduct = 0.8;   // arms drop to his sides
  }
  if (landKick > 0) { thP = thN = -0.7 * landKick; knP = knN = 1.3 * landKick; }  // crouch on landing
  const ease = (o, axis, v) => { o.rotation[axis] += (v - o.rotation[axis]) * k; };
  ease(R.thP, 'x', thP); ease(R.thN, 'x', thN); ease(R.shP, 'x', knP); ease(R.shN, 'x', knN);
  ease(R.uaP, 'x', swP); ease(R.uaN, 'x', swN); ease(R.faP, 'x', elP); ease(R.faN, 'x', elN);
  ease(R.uaP, 'z', shoulderZP); ease(R.uaN, 'z', shoulderZN);
  ease(R.uaP, 'y', shoulderYP); ease(R.faP, 'y', forearmYP);
  ease(R.uaN, 'y', shoulderYN); ease(R.faN, 'y', forearmYN);
}

const cableGeo = new THREE.CylinderGeometry(0.065, 0.065, 1, 8);
cableGeo.rotateX(Math.PI / 2);
const cableMat = new THREE.MeshBasicMaterial({ color: 0x38e8ff });
const grappleCable = new THREE.Mesh(cableGeo, cableMat);
grappleCable.visible = false;
scene.add(grappleCable);

const anchorMarker = new THREE.Mesh(
  new THREE.OctahedronGeometry(0.42, 0),
  new THREE.MeshBasicMaterial({ color: 0xf2c14e })
);
anchorMarker.visible = false;
scene.add(anchorMarker);

const playerPos = new THREE.Vector3(0, 86.0, 10);
const playerVel = new THREE.Vector3(0, 0, 0);
const PLAYER_RADIUS = 0.45 * HERO_SCALE;
const PLAYER_HEIGHT = 1.9 * HERO_SCALE;
const STEP_HEIGHT = 0.5;      // ledges and curbs lower than this are stepped onto instead of blocking
let grounded = false;
let gliding = false;
let yaw = 0;
let pitch = 0.12;
let smoothedCamDist = CAM_DIST;

let selectedGear = null;
let deployed = false;
let grappleActive = false;
let grappleThrowElapsed = Infinity;
let grappleFacing = Math.PI;
let grappleWindupGrounded = false;
const grappleTarget = new THREE.Vector3();
let shockCooldown = 0;
let smokeCooldown = 0;
let activeSmokeCloud = null;
let pedestrianUpdateClock = 0;
let trafficUpdateClock = 0;

const keys = new Set();

const hud = document.getElementById('hud');
const stateReadout = document.getElementById('stateReadout');
const gadgetReadout = document.getElementById('gadgetReadout');
const reticle = document.getElementById('reticle');
const grappleBadge = document.getElementById('grappleBadge');
const loadoutOverlay = document.getElementById('loadoutOverlay');
const selectionStatus = document.getElementById('selectionStatus');
const deployBtn = document.getElementById('deployBtn');
const cards = Array.from(document.querySelectorAll('.card'));

const gearNames = {
  grapple: 'Grapple Launcher [E]',
  shock: 'Shock Gauntlets [F]',
  smoke: 'Smoke Pellet [Q]'
};

function updateLoadoutUI() {
  cards.forEach((card) => {
    card.classList.toggle('selected', card.dataset.gear === selectedGear);
  });
  if (!cityReady) {
    deployBtn.disabled = true;
    selectionStatus.textContent = 'City startup failed. Check the browser console for the scene error.';
    gadgetReadout.textContent = selectedGear ? `Equipped: ${gearNames[selectedGear]}` : 'No primary gadget active';
    return;
  }
  deployBtn.disabled = !selectedGear;
  selectionStatus.textContent = selectedGear
    ? `Ready: ${gearNames[selectedGear]}`
    : 'Select a gadget to deploy.';
  gadgetReadout.textContent = selectedGear
    ? `Equipped: ${gearNames[selectedGear]}`
    : 'No primary gadget active';
}

function selectGear(card) {
  if (!card || !gearNames[card.dataset.gear]) return;
  selectedGear = card.dataset.gear;
  updateLoadoutUI();
}

const cardsPanel = document.querySelector('.cards');
cardsPanel.addEventListener('pointerdown', (event) => {
  const card = event.target.closest('.card');
  if (card && cardsPanel.contains(card)) selectGear(card);
});
cardsPanel.addEventListener('click', (event) => {
  const card = event.target.closest('.card');
  if (card && cardsPanel.contains(card)) selectGear(card);
});

function openMenu() {
  deployed = false;
  grappleActive = false;
  grappleThrowElapsed = Infinity;
  grappleCable.visible = false;
  anchorMarker.visible = false;
  loadoutOverlay.classList.remove('hidden');
  reticle.classList.add('hidden');
  hud.classList.add('menu-open');
  if (document.pointerLockElement) {
    document.exitPointerLock();
  }
}

function closeMenuAndLock() {
  if (!selectedGear || !cityReady) return;
  loadoutOverlay.classList.add('hidden');
  reticle.classList.remove('hidden');
  hud.classList.remove('menu-open');
  deployed = true;
  renderer.domElement.requestPointerLock?.();
}

deployBtn.addEventListener('click', closeMenuAndLock);

const creditsModal = document.getElementById('creditsModal');
document.getElementById('creditsBtn').addEventListener('click', () => creditsModal.classList.remove('hidden'));
document.getElementById('closeCreditsBtn').addEventListener('click', () => creditsModal.classList.add('hidden'));

renderer.domElement.addEventListener('click', () => {
  if (deployed && document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.();
  }
});

// Attach the menu controls before building the large city so they remain responsive during startup.
try {
  const city = buildGothamCity(scene);
  colliders = city.colliders;
  roofPerches = city.roofPerches;
  patrols = city.patrols;
  cars = city.cars;
  updatePedestrians = city.updatePedestrians;
  updateTraffic = city.updateTraffic;
  cityReady = true;
} catch (err) {
  console.error('Gotham failed to initialize.', err);
  loadoutOverlay.classList.remove('hidden');
  selectionStatus.textContent = 'City startup failed. Check the browser console for the scene error.';
  deployBtn.disabled = true;
}

window.addEventListener('mousemove', (e) => {
  if (!deployed || document.pointerLockElement !== renderer.domElement) return;
  const sensitivity = 0.0022;
  yaw -= e.movementX * sensitivity;
  pitch = THREE.MathUtils.clamp(pitch + e.movementY * sensitivity, -1.25, 1.25);
});

window.addEventListener('keydown', (e) => {
  if (e.code === 'Escape') creditsModal.classList.add('hidden');
  if (e.code === 'Tab') {
    e.preventDefault();
    if (deployed) openMenu();
    else if (selectedGear) closeMenuAndLock();
    return;
  }
  if (e.repeat) return; // key-repeat must not restart the grapple while holding E
  keys.add(e.code);
  if (e.code === 'KeyV' && batModel) setModelMode(!useGLB);     // switch between the Batman model and the built-in character
  if (!deployed) return;

  if (e.code === 'Space') {
    if (grounded) {
      playerVel.y = 11.5;
      grounded = false;
      gliding = false;
    } else if (!gliding && playerVel.y < 2) {
      gliding = true;
    }
  } else if (e.code === 'KeyE') {
    triggerGrapple();
  } else if (e.code === 'KeyF' && shockCooldown <= 0) {
    triggerShock();
  } else if (e.code === 'KeyQ' && smokeCooldown <= 0) {
    triggerSmoke();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') {
    gliding = false;
  }
});

function findGrappleDestination() {
  const origin = camera.position.clone();
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);

  // Check if aiming near a rooftop gargoyle perch first
  for (let p = 0; p < roofPerches.length; p++) {
    const perch = roofPerches[p];
    const toPerch = new THREE.Vector3().subVectors(perch, origin);
    const dist = toPerch.length();
    if (dist > 3 && dist < 125) {
      toPerch.normalize();
      if (dir.dot(toPerch) > 0.965) {
        return perch.clone().add(new THREE.Vector3(0, 0.8, 0));
      }
    }
  }

  // Otherwise raycast against building colliders and snap to rooftop surface
  const maxDist = 115;
  const step = 0.75;
  const probe = new THREE.Vector3();

  for (let d = 2.0; d <= maxDist; d += step) {
    probe.copy(origin).addScaledVector(dir, d);
    for (let i = 0; i < colliders.length; i++) {
      const box = colliders[i];
      if (box.noGrapple) continue;                  // parked cars are solid but not grapple targets
      if (
        probe.x >= box.min.x && probe.x <= box.max.x &&
        probe.y >= box.min.y && probe.y <= box.max.y &&
        probe.z >= box.min.z && probe.z <= box.max.z
      ) {
        const roofY = box.max.y + 1.1;
        const centerX = THREE.MathUtils.clamp(probe.x, box.min.x + 1.5, box.max.x - 1.5);
        const centerZ = THREE.MathUtils.clamp(probe.z, box.min.z + 1.5, box.max.z - 1.5);
        return new THREE.Vector3(centerX, roofY, centerZ);
      }
    }
  }
  return null;
}

function triggerGrapple() {
  if (grappleActive) return;
  const dest = findGrappleDestination();
  if (!dest) return;
  grappleTarget.copy(dest);
  facing = Math.atan2(dest.x - playerPos.x, dest.z - playerPos.z);
  grappleFacing = facing;
  grappleWindupGrounded = grounded;
  grappleActive = true;
  grappleThrowElapsed = 0;
  grounded = false;
  gliding = false;
  anchorMarker.position.copy(grappleTarget);
  anchorMarker.visible = true;
}

function triggerShock() {
  shockCooldown = 2.0;
  if (!grounded) {
    playerVel.y = -24;
  }

  // Stun nearby street patrols within 11 units
  for (let i = 0; i < patrols.length; i++) {
    const guard = patrols[i];
    if (guard.mesh.position.distanceTo(playerPos) < 11) {
      guard.stunTimer = 4.0;
    }
  }

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.4, 1.1, 24),
    new THREE.MeshBasicMaterial({ color: 0x38e8ff, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(playerPos.x, playerPos.y + 0.2, playerPos.z);
  scene.add(ring);

  let scale = 1;
  const expand = setInterval(() => {
    scale += 1.4;
    ring.scale.setScalar(scale);
    if (scale > 9) {
      clearInterval(expand);
      scene.remove(ring);
    }
  }, 24);
}

function triggerSmoke() {
  smokeCooldown = 3.0;
  const cloud = new THREE.Mesh(
    new THREE.IcosahedronGeometry(4.2, 1),
    new THREE.MeshBasicMaterial({ color: 0x1b2436, transparent: true, opacity: 0.75 })
  );
  cloud.position.set(playerPos.x, playerPos.y + 1.2, playerPos.z);
  scene.add(cloud);
  activeSmokeCloud = cloud;

  for (let i = 0; i < patrols.length; i++) {
    const guard = patrols[i];
    if (guard.mesh.position.distanceTo(playerPos) < 15) {
      guard.blindTimer = 4.5;
    }
  }

  setTimeout(() => {
    scene.remove(cloud);
    if (activeSmokeCloud === cloud) activeSmokeCloud = null;
  }, 3400);
}

function updatePatrolsAndCars(dt) {
  pedestrianUpdateClock += dt;
  if (pedestrianUpdateClock >= 1 / 15) {
    updatePedestrians(clock.elapsedTime);
    pedestrianUpdateClock %= 1 / 15;
  }
  for (let i = 0; i < patrols.length; i++) {
    const guard = patrols[i];
    if (guard.stunTimer > 0) guard.stunTimer = Math.max(0, guard.stunTimer - dt);
    if (guard.blindTimer > 0) guard.blindTimer = Math.max(0, guard.blindTimer - dt);

    if (guard.stunTimer <= 0) {
      guard.mesh.position.x += guard.dir * guard.speed * dt;
      if (guard.mesh.position.x > guard.maxX) {
        guard.mesh.position.x = guard.maxX;
        guard.dir = -1;
      } else if (guard.mesh.position.x < guard.minX) {
        guard.mesh.position.x = guard.minX;
        guard.dir = 1;
      }
      guard.mesh.rotation.y = guard.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
    }
  }

  trafficUpdateClock += dt;
  if (trafficUpdateClock >= 1 / 30) {
    updateTraffic(trafficUpdateClock);
    trafficUpdateClock = 0;
  }
}

function getDynamicColliders() {
  const dynamicBoxes = colliders.slice();
  for (let c = 0; c < cars.length; c++) {
    const car = cars[c];
    const cx = car.position.x;
    const cz = car.position.z;
    const hw = car.axis === 'z' ? car.halfD : car.halfW;      // cars driving along z are turned sideways
    const hd = car.axis === 'z' ? car.halfW : car.halfD;
    dynamicBoxes.push(
      new THREE.Box3(
        new THREE.Vector3(cx - hw, 0, cz - hd),
        new THREE.Vector3(cx + hw, car.height, cz + hd)
      )
    );
  }
  return dynamicBoxes;
}

function resolveCollisions(pos, vel, activeColliders) {
  grounded = false;

  pos.x += vel.x * lastDt;
  for (let i = 0; i < activeColliders.length; i++) {
    const b = activeColliders[i];
    if (
      pos.y + PLAYER_HEIGHT > b.min.y &&
      pos.y < b.max.y - STEP_HEIGHT &&
      pos.z + PLAYER_RADIUS > b.min.z &&
      pos.z - PLAYER_RADIUS < b.max.z
    ) {
      if (vel.x > 0 && pos.x + PLAYER_RADIUS > b.min.x && pos.x - PLAYER_RADIUS < b.min.x) {
        pos.x = b.min.x - PLAYER_RADIUS;
        vel.x = 0;
      } else if (vel.x < 0 && pos.x - PLAYER_RADIUS < b.max.x && pos.x + PLAYER_RADIUS > b.max.x) {
        pos.x = b.max.x + PLAYER_RADIUS;
        vel.x = 0;
      }
    }
  }

  pos.z += vel.z * lastDt;
  for (let i = 0; i < activeColliders.length; i++) {
    const b = activeColliders[i];
    if (
      pos.y + PLAYER_HEIGHT > b.min.y &&
      pos.y < b.max.y - STEP_HEIGHT &&
      pos.x + PLAYER_RADIUS > b.min.x &&
      pos.x - PLAYER_RADIUS < b.max.x
    ) {
      if (vel.z > 0 && pos.z + PLAYER_RADIUS > b.min.z && pos.z - PLAYER_RADIUS < b.min.z) {
        pos.z = b.min.z - PLAYER_RADIUS;
        vel.z = 0;
      } else if (vel.z < 0 && pos.z - PLAYER_RADIUS < b.max.z && pos.z + PLAYER_RADIUS > b.max.z) {
        pos.z = b.max.z + PLAYER_RADIUS;
        vel.z = 0;
      }
    }
  }

  pos.y += vel.y * lastDt;
  for (let i = 0; i < activeColliders.length; i++) {
    const b = activeColliders[i];
    if (
      pos.x + PLAYER_RADIUS > b.min.x &&
      pos.x - PLAYER_RADIUS < b.max.x &&
      pos.z + PLAYER_RADIUS > b.min.z &&
      pos.z - PLAYER_RADIUS < b.max.z
    ) {
      if (vel.y <= 0 && pos.y <= b.max.y && pos.y >= b.min.y) {
        pos.y = b.max.y;
        vel.y = 0;
        grounded = true;
        gliding = false;
      } else if (vel.y > 0 && pos.y + PLAYER_HEIGHT >= b.min.y && pos.y < b.min.y) {
        pos.y = b.min.y - PLAYER_HEIGHT;
        vel.y = 0;
      }
    }
  }
}

function updateCableVisual() {
  if (!grappleActive) {
    grappleCable.visible = false;
    return;
  }
  // Give the reach and draw gesture room to read before the hook leaves his hand.
  if (grappleThrowElapsed < 0.58) {
    grappleCable.visible = false;
    if (grappleWindupGrounded) {
      playerVel.set(0, 0, 0);
    } else {
      const drag = Math.exp(-2.4 * lastDt);
      playerVel.x *= drag; playerVel.z *= drag;
      playerVel.y -= 18 * lastDt;
    }
    return;
  }
  const forward = new THREE.Vector3(Math.sin(grappleFacing), 0, Math.cos(grappleFacing));
  const right = new THREE.Vector3(Math.cos(grappleFacing), 0, -Math.sin(grappleFacing));
  const start = new THREE.Vector3(playerPos.x, playerPos.y + 1.48, playerPos.z).addScaledVector(right, 0.48).addScaledVector(forward, 0.28);
  const delta = new THREE.Vector3().subVectors(grappleTarget, start);
  const len = delta.length();
  if (len <= 2.0) {
    grappleActive = false;
    grappleThrowElapsed = Infinity;
    grappleCable.visible = false;
    anchorMarker.visible = false;
    const fwd = new THREE.Vector3(Math.sin(grappleFacing), 0, Math.cos(grappleFacing));
    playerVel.x = fwd.x * 13;
    playerVel.z = fwd.z * 13;
    playerVel.y = 4.5;
    return;
  }

  grappleCable.visible = true;
  const shotProgress = THREE.MathUtils.smoothstep(grappleThrowElapsed, 0.58, 0.86);
  const cableEnd = start.clone().addScaledVector(delta, Math.max(0.06, shotProgress));
  const cableVisualDelta = cableEnd.sub(start);
  const cableVisualLength = cableVisualDelta.length();
  grappleCable.position.copy(start).addScaledVector(cableVisualDelta, 0.5);
  grappleCable.scale.set(1, 1, cableVisualLength);
  grappleCable.lookAt(cableEnd);

  const dirToAnchor = delta.normalize();
  // Brake into the roof instead of applying a fixed-speed pull that can
  // overshoot the anchor and reverse direction on the next frame.
  const remaining = Math.max(0, len - 1.8);
  const brakeSpeed = Math.sqrt(2 * 44 * remaining);
  const noOvershootSpeed = remaining * 0.8 / Math.max(lastDt, 1 / 120);
  playerVel.copy(dirToAnchor).multiplyScalar(Math.min(28, brakeSpeed, noOvershootSpeed));
}

function updateSimulation(dt) {
  if (grappleActive) grappleThrowElapsed += dt;
  updatePatrolsAndCars(dt);
  const activeColliders = getDynamicColliders();

  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

  if (deployed) {
    let moveF = 0;
    let moveR = 0;
    if (keys.has('KeyW')) moveF += 1;
    if (keys.has('KeyS')) moveF -= 1;
    if (keys.has('KeyD')) moveR += 1;
    if (keys.has('KeyA')) moveR -= 1;

    const wish = new THREE.Vector3()
      .addScaledVector(forward, moveF)
      .addScaledVector(right, moveR);
    if (wish.lengthSq() > 0) wish.normalize();

    const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 15.5 : 10.5;
    if (!grappleActive) {
      const accel = grounded ? 14 : gliding ? 6.5 : 8.5;
      playerVel.x = THREE.MathUtils.lerp(playerVel.x, wish.x * speed, Math.min(1, accel * dt));
      playerVel.z = THREE.MathUtils.lerp(playerVel.z, wish.z * speed, Math.min(1, accel * dt));

      if (!grounded) {
        if (gliding) {
          playerVel.y = Math.max(playerVel.y - 4.5 * dt, -2.6);
          playerVel.x += forward.x * 5.0 * dt;
          playerVel.z += forward.z * 5.0 * dt;
        } else {
          playerVel.y -= 26 * dt;
        }
      }
    }
  }

  if (deployed) resolveCollisions(playerPos, playerVel, activeColliders);   // frozen while the gear menu is open
  updateCableVisual();

  const horizSpeed = Math.hypot(playerVel.x, playerVel.z);
  if (grappleActive) {
    facing = grappleFacing;
  } else if (horizSpeed > 0.6) {              // the model's front is +z, so turn it toward the direction of travel
    const target = Math.atan2(playerVel.x, playerVel.z);
    let diff = target - facing;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    facing += diff * Math.min(1, 14 * dt);
  }
  rig.root.position.copy(playerPos);
  rig.root.rotation.y = facing;
  if (useGLB) {
    animateModel(dt, horizSpeed);
  } else {
    animateVigilante(rig, { speed: horizSpeed, grounded, gliding, grappleActive, grappleThrowElapsed, time: clock.elapsedTime, dt });
  }

  const pivot = new THREE.Vector3(playerPos.x, playerPos.y + 1.85 * HERO_SCALE, playerPos.z);
  const camOffset = new THREE.Vector3(
    Math.sin(yaw) * Math.cos(pitch),
    Math.sin(pitch),
    Math.cos(yaw) * Math.cos(pitch)
  ).multiplyScalar(CAM_DIST);

  let targetDist = CAM_DIST;
  const probeDir = camOffset.clone().normalize();
  for (let d = 1.0; d <= CAM_DIST; d += 0.35) {
    const p = pivot.clone().addScaledVector(probeDir, d);
    const hit = activeColliders.some((b) => b.containsPoint(p));
    if (hit) {
      targetDist = Math.max(1.2, d - 0.35);
      break;
    }
  }

  smoothedCamDist = THREE.MathUtils.lerp(smoothedCamDist, targetDist, Math.min(1, 14 * dt));
  camera.position.copy(pivot).addScaledVector(probeDir, smoothedCamDist);
  camera.lookAt(pivot);

  const canGrapple = deployed && Boolean(findGrappleDestination());
  grappleBadge.classList.toggle('active', canGrapple);

  if (!deployed) {
    stateReadout.textContent = 'LOADOUT STANDBY';
  } else if (grappleActive) {
    stateReadout.textContent = 'GRAPPLING TO ROOFTOP';
  } else if (gliding) {
    stateReadout.textContent = 'CAPE GLIDE';
  } else if (!grounded) {
    stateReadout.textContent = 'AIRBORNE';
  } else {
    stateReadout.textContent = 'PATROL ACTIVE';
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
let lastDt = 0.016;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  lastDt = dt;

  if (shockCooldown > 0) shockCooldown = Math.max(0, shockCooldown - dt);
  if (smokeCooldown > 0) smokeCooldown = Math.max(0, smokeCooldown - dt);

  updateSimulation(dt);
  renderer.render(scene, camera);
}

updateLoadoutUI();
animate();
