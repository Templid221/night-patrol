// streetLife.js
// Shops, signs, street furniture, road markings, fire escapes, billboards and cars for the Gotham grid.
// Almost everything is drawn as instanced batches (one draw call per kind of object).

function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();

// A batch collects instances of one geometry/material and turns them into a single InstancedMesh.
class Batch {
  constructor(geo, mat) { this.geo = geo; this.mat = mat; this.m = []; this.col = []; }
  // Rotation order is Y (face direction), then X (tilt), then Z (lean).
  add(x, y, z, sx, sy, sz, ry = 0, rx = 0, rz = 0, color = null) {
    _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
    this.m.push(new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)));
    if (color !== null) this.col.push(color);
  }
  build(scene) {
    if (!this.m.length) return;
    const mesh = new THREE.InstancedMesh(this.geo, this.mat, this.m.length);
    this.m.forEach((mx, i) => mesh.setMatrixAt(i, mx));
    this.col.forEach((c, i) => mesh.setColorAt(i, _c.set(c)));
    mesh.instanceMatrix.needsUpdate = true;
    // A batch spans many city blocks, so its unit-geometry bounds alone
    // are not sufficient for visibility culling.
    mesh.frustumCulled = false;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    scene.add(mesh);
  }
}

// Merge several transformed geometries into one (so a car is only a few meshes).
function merge(parts) {
  const pos = [], nor = [], col = [];
  for (const p of parts) {
    const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
    g.applyMatrix4(p.m);
    const P = g.attributes.position.array, N = g.attributes.normal.array;
    for (let i = 0; i < P.length; i++) { pos.push(P[i]); nor.push(N[i]); }
    if (p.c !== undefined) { _c.set(p.c); for (let i = 0; i < P.length / 3; i++) col.push(_c.r, _c.g, _c.b); }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  if (col.length) out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
const at = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1));

const LABELS = [
  ['DINER', '#ff6a3d'], ['PAWN SHOP', '#ffd447'], ['PHARMACY', '#4dff9a'], ['BAR', '#ff4d8d'],
  ['NOODLES', '#ff8a3d'], ['HOTEL', '#6ec8ff'], ['COFFEE', '#ffb86b'], ['BOOKS', '#b58cff'],
  ['TAILOR', '#7dffd6'], ['ARCADE', '#ff5cf0'], ['LIQUOR', '#ff4040'], ['CLINIC', '#5cf0ff']
];

function signTexture(text, color) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#0b0e18'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = color; g.lineWidth = 6; g.strokeRect(8, 8, 496, 112);
  g.font = 'bold 66px "Arial Black", Arial, sans-serif';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = color; g.shadowBlur = 18; g.fillStyle = color;
  g.fillText(text, 256, 68);
  g.fillText(text, 256, 68);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  return t;
}

export function buildStreetLife(scene, { blocks, billboards, blockSpacing, envMap, colliders, bridgeRoutes = [] }) {
  const rand = seeded(2024);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const box = new THREE.BoxGeometry(1, 1, 1), plane = new THREE.PlaneGeometry(1, 1), cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const std = (color, rough = 0.8, metal = 0.1) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const bright = () => new THREE.MeshBasicMaterial({ color: 0xffffff });          // colour comes from each instance

  // ---------------- Shop fronts ----------------
  const recess = new Batch(box, std(0x1b1512, 0.9));
  const glass = new Batch(box, bright());
  const door = new Batch(box, std(0x2a1b12, 0.85));
  const awning = new Batch(box, std(0xffffff, 0.85));
  const blade = new Batch(box, bright());
  const fascia = LABELS.map(([text, color]) => new Batch(plane, new THREE.MeshBasicMaterial({ map: signTexture(text, color), side: THREE.DoubleSide })));
  const metal = new Batch(box, std(0x1a1d24, 0.5, 0.6));

  const GLASS = [0xffd27a, 0xffd27a, 0x8fe9ff, 0xff8fc4, 0x1a2233];
  const AWN = [0x7a1f2b, 0x1f3a5f, 0x1f5a3f, 0x5a3a1f, 0x3a2a5a];
  const NEON = [0x38e8ff, 0xff4d8d, 0xff8a3d];
  const FACES = [[0, 'w', 'd'], [Math.PI, 'w', 'd'], [Math.PI / 2, 'd', 'w'], [-Math.PI / 2, 'd', 'w']];
  // world position of a point u along a face and n out from the building centre (ry says which face)
  const place = (b, ry, u, n) => [b.cx + u * Math.cos(ry) + n * Math.sin(ry), b.cz - u * Math.sin(ry) + n * Math.cos(ry)];

  for (const b of blocks) {
    for (const [ry, lenKey, offKey] of FACES) {
      const L = b[lenKey], n = b[offKey] / 2, count = Math.max(1, Math.floor((L - 2) / 6.2)), u0 = -(count - 1) * 6.2 / 2;
      for (let k = 0; k < count; k++) {
        const u = u0 + k * 6.2, y0 = b.y0;
        let [x, z] = place(b, ry, u, n + 0.12);
        recess.add(x, y0 + 1.85, z, 5.3, 3.7, 0.3, ry);
        [x, z] = place(b, ry, u + 0.7, n + 0.3);
        glass.add(x, y0 + 1.65, z, 3.2, 2.2, 0.06, ry, 0, 0, pick(GLASS));
        [x, z] = place(b, ry, u - 1.8, n + 0.3);
        door.add(x, y0 + 1.25, z, 1.0, 2.5, 0.1, ry);
        [x, z] = place(b, ry, u, n + 0.8);
        awning.add(x, y0 + 3.0, z, 5.2, 0.1, 1.5, ry, 0.3, 0, pick(AWN));
        [x, z] = place(b, ry, u, n + 0.1);
        const f = fascia[Math.floor(rand() * fascia.length)];
        f.add(x, y0 + 3.95, z, 4.4, 1.05, 1, ry);
        if (rand() < 0.22) {
          [x, z] = place(b, ry, u + 2.6, n + 0.75);
          blade.add(x, y0 + 4.7, z, 0.12, 1.1, 1.1, ry, 0, 0, pick(NEON));
        }
      }
      // fire escapes on some faces: a platform, railing and diagonal stair per floor, zigzagging up
      if (rand() < 0.3 && b.h > 14) {
        const u = (rand() - 0.5) * Math.max(0, L - 10);
        const top = Math.min(b.y0 + b.h - 2, b.y0 + 26);
        let dirn = 1;
        for (let y = b.y0 + 5; y + 3.6 < top; y += 3.6, dirn = -dirn) {
          let [x, z] = place(b, ry, u, n + 0.55);
          metal.add(x, y, z, 3.2, 0.1, 1.1, ry);
          [x, z] = place(b, ry, u, n + 1.05);
          metal.add(x, y + 0.5, z, 3.2, 0.9, 0.05, ry);
          [x, z] = place(b, ry, u + dirn * 0.2, n + 0.55);
          metal.add(x, y + 1.8, z, 3.7, 0.08, 0.8, ry, 0, 0, dirn * 0.78);
        }
      }
    }
  }

  // ---------------- Rooftop billboards ----------------
  const backing = new Batch(box, std(0x15171f, 0.8, 0.4));
  for (const bb of billboards) {
    const s = rand() < 0.5 ? 1 : -1, ry = s > 0 ? 0 : Math.PI;
    const z = bb.cz + s * (bb.d / 2 - 1.2);
    fascia[Math.floor(rand() * fascia.length)].add(bb.cx, bb.topY + 4.4, z + s * 0.12, 10, 2.4, 1, ry);
    backing.add(bb.cx, bb.topY + 4.4, z, 10.4, 2.8, 0.2);
    [-3.6, 3.6].forEach((dx) => metal.add(bb.cx + dx, bb.topY + 1.6, z - s * 0.1, 0.25, 3.2, 0.25));
  }

  // ---------------- Street furniture on each sidewalk ----------------
  const pole = new Batch(cyl, std(0x20242e, 0.5, 0.6));
  const lampHead = new Batch(box, new THREE.MeshPhysicalMaterial({ color: 0x252a32, emissive: 0xff8b2a, emissiveIntensity: 2.1, roughness: 0.34, metalness: 0.6 }));
  const lampArm = new Batch(cyl, std(0x252a32, 0.38, 0.72));
  const lampLens = new Batch(box, new THREE.MeshBasicMaterial({ color: 0xffa03a }));
  const tlHead = new Batch(box, std(0x101218, 0.6, 0.4));
  const tlLamp = new Batch(box, bright());
  const hydrant = new Batch(cyl, std(0xb8221c, 0.6, 0.3));
  const bin = new Batch(cyl, std(0x3a404c, 0.7, 0.4));
  const grid = [];
  for (let gx = -5; gx <= 5; gx++) for (let gz = -5; gz <= 5; gz++) if (gx || gz) grid.push({ cx: gx * blockSpacing, cz: gz * blockSpacing });

  for (const { cx, cz } of grid) {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      pole.add(cx + sx * 19.6, 2.6, cz + sz * 19.6, 0.22, 5.2, 0.22);                          // traffic light on each corner
      tlHead.add(cx + sx * 19.6 + sx * 0.5, 4.6, cz + sz * 19.6, 0.4, 1.2, 0.5);
      tlHead.add(cx + sx * 19.6, 4.6, cz + sz * 19.6 + sz * 0.5, 0.5, 1.2, 0.4);
      const c = rand() < 0.5 ? 0xff3030 : 0x35ff6a;
      tlLamp.add(cx + sx * 19.6 + sx * 0.72, 4.9, cz + sz * 19.6, 0.06, 0.26, 0.26, 0, 0, 0, c);
      tlLamp.add(cx + sx * 19.6, 4.9, cz + sz * 19.6 + sz * 0.72, 0.26, 0.26, 0.06, 0, 0, 0, c);
    }
    for (const side of [-1, 1]) for (const along of [-9, 9]) {                                   // street lamps
      pole.add(cx + side * 20, 3.1, cz + along, 0.16, 6.2, 0.16);
      lampArm.add(cx + side * 19.72, 6.1, cz + along, 0.09, 0.82, 0.09, 0, 0, Math.PI / 2);
      lampHead.add(cx + side * 19.05, 6.05, cz + along, 0.88, 0.22, 0.42, 0, 0, -side * 0.08);
      lampLens.add(cx + side * 18.98, 5.92, cz + along, 0.48, 0.025, 0.25);
      pole.add(cx + along, 3.1, cz + side * 20, 0.16, 6.2, 0.16);
      lampArm.add(cx + along, 6.1, cz + side * 19.72, 0.09, 0.82, 0.09, 0, 0, Math.PI / 2);
      lampHead.add(cx + along, 6.05, cz + side * 19.05, 0.42, 0.22, 0.88, 0, 0, side * 0.08);
      lampLens.add(cx + along, 5.92, cz + side * 18.98, 0.25, 0.025, 0.48);
    }
    hydrant.add(cx + (rand() - 0.5) * 30, 0.42 + 0.4, cz + (rand() < 0.5 ? 20.2 : -20.2), 0.35, 0.8, 0.35);
    for (let i = 0; i < 3; i++) bin.add(cx + (rand() < 0.5 ? 20.3 : -20.3), 0.42 + 0.45, cz + (rand() - 0.5) * 34, 0.55, 0.9, 0.55);
  }

  // ---------------- Road markings ----------------
  const paintW = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const paintY = new THREE.MeshStandardMaterial({ color: 0xb89a2a, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const white = new Batch(box, paintW), yellow = new Batch(box, paintY);
  for (let g = -9; g <= 8; g++) {
    const c = g * blockSpacing + 29;
    for (let t = -520; t <= 520; t += 7) {
      const m = (((t - 29) % blockSpacing) + blockSpacing) % blockSpacing;
      if (m < 10 || m > blockSpacing - 10) continue;                                             // leave intersections clear
      yellow.add(t, 0.025, c - 0.2, 3.2, 0.03, 0.14);
      yellow.add(t, 0.025, c + 0.2, 3.2, 0.03, 0.14);
      yellow.add(c - 0.2, 0.025, t, 0.14, 0.03, 3.2);
      yellow.add(c + 0.2, 0.025, t, 0.14, 0.03, 3.2);
    }
    for (let h = -9; h <= 8; h++) {                                                              // zebra crossings
      const ix = c, iz = h * blockSpacing + 29;
      for (let i = -4; i <= 4; i++) {
        for (const s of [-9.5, 9.5]) {
          white.add(ix + s, 0.025, iz + i * 1.6, 3, 0.03, 0.7);
          white.add(ix + i * 1.6, 0.025, iz + s, 0.7, 0.03, 3);
        }
      }
    }
  }

  // ---------------- Cars ----------------
  const carBody = merge([
    { geo: box, m: at(0, 0.56, 0).scale(new THREE.Vector3(4.6, 0.54, 1.92)) },
    { geo: box, m: at(-0.25, 1.12, 0).scale(new THREE.Vector3(2.15, 0.5, 1.6)) },
    { geo: new THREE.ConeGeometry(0.97, 1.05, 4), m: at(2.05, 0.53, 0, 0, 0, -Math.PI / 2).scale(new THREE.Vector3(1, 0.48, 1)) },
    { geo: box, m: at(-2.05, 0.37, 0).scale(new THREE.Vector3(0.32, 0.16, 1.5)) },
    { geo: box, m: at(-1.35, 0.84, 0).scale(new THREE.Vector3(0.12, 0.08, 1.5)) }
  ]);
  const carDark = merge([
    { geo: box, m: at(-0.2, 1.32, 0).scale(new THREE.Vector3(2.0, 0.42, 1.76)) },
    ...[[1.4, 0.95], [1.4, -0.95], [-1.4, 0.95], [-1.4, -0.95]].map(([x, z]) => ({ geo: new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12), m: at(x, 0.38, z, Math.PI / 2, 0, 0) }))
  ]);
  const carLights = merge([
    ...[0.65, -0.65].map((z) => ({ geo: box, m: at(2.2, 0.72, z).scale(new THREE.Vector3(0.1, 0.2, 0.4)), c: 0xfff1b8 })),
    ...[0.65, -0.65].map((z) => ({ geo: box, m: at(-2.2, 0.72, z).scale(new THREE.Vector3(0.1, 0.2, 0.4)), c: 0xff2a2a }))
  ]);
  const PAINTS = [0x15181f, 0x1d2a44, 0x4a1a22, 0x3a3f4a, 0x24352c, 0x6b6f78, 0x15181f, 0xd9a521];   // the last one is a taxi
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0a0d14, roughness: 0.3, metalness: 0.6 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const paintMats = PAINTS.map((c) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.22, metalness: 0.62, clearcoat: 1, clearcoatRoughness: 0.05, envMap, envMapIntensity: 1.0 }));

  // moving traffic: two lanes on every street, in both directions
  const cars = [];
  for (let g = -6; g <= 5; g++) {
    const c = g * blockSpacing + 29;
    for (const axis of ['x', 'z']) {
      for (const dir of [1, -1]) {
        for (let i = 0; i < 2; i++) {
          const mesh = new THREE.Group();
          mesh.add(new THREE.Mesh(carBody, pick(paintMats)), new THREE.Mesh(carDark, darkMat), new THREE.Mesh(carLights, lightMat));
          let lane = c + (axis === 'x' ? 1 : -1) * dir * 3.2;                                   // drive on the right
          // Robinson Park occupies the 100 m block centered at (3.5 blocks, 3.5 blocks).
          // Route the two approaching avenues around its east/north edge instead of through the fountain.
          const parkCenter = blockSpacing * 3.5;
          if (Math.abs(lane - parkCenter) < 58) lane = parkCenter + (lane >= parkCenter ? 59 : -59);
          const along = -300 + rand() * 600;
          if (axis === 'x') { mesh.position.set(along, 0, lane); mesh.rotation.y = dir > 0 ? 0 : Math.PI; }
          else { mesh.position.set(lane, 0, along); mesh.rotation.y = dir > 0 ? -Math.PI / 2 : Math.PI / 2; }
          scene.add(mesh);
          cars.push({ mesh, axis, dir, speed: 8 + rand() * 8, minBound: -345, maxBound: 345, halfW: 2.2, halfD: 1.0, height: 1.7 });
        }
      }
    }
  }

  // Bridge traffic uses the same cars, lights, and collider dimensions as
  // ordinary city traffic. Every route is a continuous two-lane circuit
  // between an outer Gotham avenue and the mainland, with U-turns at its ends.
  const laneRadius = 3.2;
  const arcLength = Math.PI * laneRadius;
  function updateBridgeCar(car, dt) {
    const route = car.bridgeRoute, straight = route.maxAlong - route.minAlong;
    const straightTime = straight / car.speed;
    const turnTime = arcLength / 4.0;
    const cycleTime = 2 * (straightTime + turnTime);
    car.routeTime = (car.routeTime + dt) % cycleTime;
    // Every vehicle has the same time profile, so they slow down for the
    // turnarounds and retain their spacing even as they change speed.
    let t = car.routeTime, d;
    if (t < straightTime) d = t * car.speed;
    else if ((t -= straightTime) < turnTime) d = straight + t * 4.0;
    else if ((t -= turnTime) < straightTime) d = straight + arcLength + t * car.speed;
    else d = straight * 2 + arcLength + (t - straightTime) * 4.0;
    const outbound = route.axis === 'x' ? route.sign : -route.sign;
    let along, across, dAlong, dAcross;
    if (d < straight) {
      along = route.minAlong + d;
      across = outbound * laneRadius;
      dAlong = 1; dAcross = 0;
    } else if ((d -= straight) < arcLength) {
      const angle = d / laneRadius;
      along = route.maxAlong + laneRadius * Math.sin(angle);
      across = outbound * laneRadius * Math.cos(angle);
      dAlong = Math.cos(angle); dAcross = -outbound * Math.sin(angle);
    } else if ((d -= arcLength) < straight) {
      along = route.maxAlong - d;
      across = -outbound * laneRadius;
      dAlong = -1; dAcross = 0;
    } else {
      const angle = (d - straight) / laneRadius;
      along = route.minAlong - laneRadius * Math.sin(angle);
      across = -outbound * laneRadius * Math.cos(angle);
      dAlong = -Math.cos(angle); dAcross = outbound * Math.sin(angle);
    }

    const height = route.roadHeight(along);
    const slope = (route.roadHeight(along + dAlong * 0.75)
      - route.roadHeight(along - dAlong * 0.75)) / 1.5;
    const longitudinal = route.sign * (route.islandHalf + along);
    const lateral = route.offset + across;
    const dx = route.axis === 'x' ? route.sign * dAlong : dAcross;
    const dz = route.axis === 'z' ? route.sign * dAlong : dAcross;
    if (route.axis === 'x') car.mesh.position.set(longitudinal, height, lateral);
    else car.mesh.position.set(lateral, height, longitudinal);
    // Cars face local +X. Their pitch follows the deck grade, including the
    // approach ramp, while the yaw follows the circular turnarounds.
    car.mesh.rotation.set(0, Math.atan2(-dz, dx), Math.atan(slope), 'YXZ');
  }

  for (const route of bridgeRoutes) {
    const speed = 13.5;
    const cycleTime = 2 * ((route.maxAlong - route.minAlong) / speed + arcLength / 4.0);
    const count = 18;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Group();
      mesh.add(new THREE.Mesh(carBody, pick(paintMats)), new THREE.Mesh(carDark, darkMat), new THREE.Mesh(carLights, lightMat));
      scene.add(mesh);
      const car = {
        mesh, bridgeRoute: route, routeTime: (i + 0.23) * cycleTime / count,
        speed, axis: route.axis, halfW: 2.5, halfD: 1.0, height: 1.7
      };
      updateBridgeCar(car, 0);
      cars.push(car);
    }
  }

  // parked cars along the kerbs (solid, but the grapple ignores them)
  const parked = { paint: new Batch(carBody, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, metalness: 0.7, envMap, envMapIntensity: 1.0 })),
    dark: new Batch(carDark, darkMat), lights: new Batch(carLights, lightMat) };
  for (const { cx, cz } of grid) {
    for (const [ry, sx, sz] of [[0, 0, 1], [0, 0, -1], [Math.PI / 2, 1, 0], [Math.PI / 2, -1, 0]]) {
      for (let u = -15; u <= 15; u += 6) {
        if (rand() > 0.22) continue;
        const flip = rand() < 0.5 ? 0 : Math.PI;
        const x = cx + (sx ? sx * 22.4 : u), z = cz + (sz ? sz * 22.4 : u);
        const rot = ry === 0 ? flip : (flip ? Math.PI / 2 : -Math.PI / 2);
        parked.paint.add(x, 0, z, 1, 1, 1, rot, 0, 0, pick(PAINTS));
        parked.dark.add(x, 0, z, 1, 1, 1, rot);
        parked.lights.add(x, 0, z, 1, 1, 1, rot);
        const alongX = ry === 0, hw = alongX ? 2.2 : 1.0, hd = alongX ? 1.0 : 2.2;
        const col = new THREE.Box3(new THREE.Vector3(x - hw, 0, z - hd), new THREE.Vector3(x + hw, 1.6, z + hd));
        col.noGrapple = true;
        colliders.push(col);
      }
    }
  }

  [recess, glass, door, awning, blade, ...fascia, metal, backing, pole, lampArm, lampHead, lampLens, tlHead, tlLamp, hydrant, bin, white, yellow,
    parked.paint, parked.dark, parked.lights].forEach((b) => b.build(scene));

  function updateTraffic(dt) {
    for (const car of cars) {
      if (car.bridgeRoute) {
        updateBridgeCar(car, dt);
        continue;
      }
      const step = car.dir * car.speed * dt;
      if (car.axis === 'x') {
        car.mesh.position.x += step;
        if (car.mesh.position.x > car.maxBound) car.mesh.position.x = car.minBound;
        else if (car.mesh.position.x < car.minBound) car.mesh.position.x = car.maxBound;
      } else {
        car.mesh.position.z += step;
        if (car.mesh.position.z > car.maxBound) car.mesh.position.z = car.minBound;
        else if (car.mesh.position.z < car.minBound) car.mesh.position.z = car.maxBound;
      }
    }
  }

  // Sidewalk citizens: articulated low-poly silhouettes with varied coats and gait.
  const pedestrians = [];
  const cloth = [0x242936, 0x38332f, 0x1c2d3a, 0x51443a, 0x303b3a].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.92 }));
  const skin = new THREE.MeshStandardMaterial({ color: 0x927866, roughness: 0.86 });
  const limbGeo = new THREE.CylinderGeometry(0.055, 0.07, 0.42, 7);
  for (let i = 0; i < 44; i++) {
    const g = new THREE.Group(), coat = pick(cloth); g.userData.phase = rand() * Math.PI * 2;
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.23, 0.65, 8), coat); torso.position.y = 1.02; g.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), skin); head.position.y = 1.48; g.add(head);
    const arms = [], legs = [];
    for (const side of [-1, 1]) {
      const arm = new THREE.Group(); arm.position.set(side * 0.23, 1.25, 0); const upper = new THREE.Mesh(limbGeo, coat); upper.position.y = -0.19; arm.add(upper); g.add(arm); arms.push(arm);
      const leg = new THREE.Group(); leg.position.set(side * 0.11, 0.7, 0); const trouser = new THREE.Mesh(limbGeo, coat); trouser.position.y = -0.21; leg.add(trouser); const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.25), darkMat); shoe.position.set(0, -0.43, 0.05); leg.add(shoe); g.add(leg); legs.push(leg);
    }
    const axis = rand() < 0.5 ? 'x' : 'z', side = rand() < 0.5 ? -1 : 1, block = Math.floor(rand() * 9) - 4;
    const lane = block * blockSpacing + (axis === 'x' ? side * 19.1 : side * 19.1);
    g.position.set(axis === 'x' ? -300 + rand() * 600 : lane, 0.42, axis === 'z' ? -300 + rand() * 600 : lane);
    scene.add(g); pedestrians.push({ g, axis, dir: rand() < 0.5 ? -1 : 1, speed: 0.7 + rand() * 0.5, arms, legs, lane });
  }
  let walkTime = 0;
  function updatePedestrians(dt) {
    walkTime += dt;
    for (const p of pedestrians) {
      // Slow and reverse when traffic or another citizen enters the sidewalk safety radius.
      let blocked = false;
      for (const car of cars) if (Math.abs(car.mesh.position.x - p.g.position.x) < 3.4 && Math.abs(car.mesh.position.z - p.g.position.z) < 3.0) { blocked = true; break; }
      if (!blocked) for (const other of pedestrians) if (other !== p && p.g.position.distanceToSquared(other.g.position) < 1.6) { blocked = true; break; }
      const coordinate = p.axis === 'x' ? 'x' : 'z';
      p.g.position[coordinate] += p.dir * p.speed * dt * (blocked ? -0.45 : 1);
      if (Math.abs(p.g.position[coordinate]) > 320) { p.dir *= -1; p.g.position[coordinate] = THREE.MathUtils.clamp(p.g.position[coordinate], -319, 319); }
      if (p.axis === 'x') p.g.position.z = p.lane; else p.g.position.x = p.lane;
      p.g.rotation.y = p.axis === 'x' ? (p.dir > 0 ? Math.PI / 2 : -Math.PI / 2) : (p.dir > 0 ? 0 : Math.PI);
      const phase = walkTime * 5 * p.speed + p.g.userData.phase;
      p.legs[0].rotation.x = Math.sin(phase) * 0.45; p.legs[1].rotation.x = -Math.sin(phase) * 0.45;
      p.arms[0].rotation.x = -Math.sin(phase) * 0.32; p.arms[1].rotation.x = Math.sin(phase) * 0.32;
    }
  }

  return { cars, updateTraffic, pedestrians, updatePedestrians };
}
