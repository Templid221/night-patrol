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

export function buildStreetLife(scene, { blocks, billboards, blockSpacing, envMap, colliders }) {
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
  const lampHead = new Batch(new THREE.CylinderGeometry(0.22, 0.42, 0.48, 10), new THREE.MeshStandardMaterial({ color: 0x303741, roughness: 0.4, metalness: 0.68 }));
  const lampArm = new Batch(cyl, std(0x252c36, 0.42, 0.72));
  const lampBulb = new Batch(new THREE.SphereGeometry(0.24, 10, 7), new THREE.MeshBasicMaterial({ color: 0xffc978 }));
  const lampGlow = new Batch(new THREE.SphereGeometry(0.5, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffb85e, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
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
      lampArm.add(cx + side * 19.55, 6.0, cz + along, 0.12, 1.05, 0.12, 0, 0, Math.PI / 2);
      lampHead.add(cx + side * 19.05, 5.9, cz + along, 1, 1, 1);
      lampBulb.add(cx + side * 19.05, 5.62, cz + along, 1, 1, 1);
      lampGlow.add(cx + side * 19.05, 5.52, cz + along, 2.6, 1.3, 2.6);
      pole.add(cx + along, 3.1, cz + side * 20, 0.16, 6.2, 0.16);
      lampArm.add(cx + along, 6.0, cz + side * 19.55, 0.12, 1.05, 0.12, 0, Math.PI / 2, 0);
      lampHead.add(cx + along, 5.9, cz + side * 19.05, 1, 1, 1);
      lampBulb.add(cx + along, 5.62, cz + side * 19.05, 1, 1, 1);
      lampGlow.add(cx + along, 5.52, cz + side * 19.05, 2.6, 1.3, 2.6);
    }
    hydrant.add(cx + (rand() - 0.5) * 30, 0.42 + 0.4, cz + (rand() < 0.5 ? 20.2 : -20.2), 0.35, 0.8, 0.35);
    for (let i = 0; i < 3; i++) bin.add(cx + (rand() < 0.5 ? 20.3 : -20.3), 0.42 + 0.45, cz + (rand() - 0.5) * 34, 0.55, 0.9, 0.55);
  }
  for (let gx = -16; gx <= 16; gx++) for (let gz = -16; gz <= 16; gz++) {
    if (Math.max(Math.abs(gx), Math.abs(gz)) <= 5 || (gx >= 3 && gx <= 4 && gz >= 3 && gz <= 4)) continue;
    const cx = gx * blockSpacing, cz = gz * blockSpacing;
    for (const side of [-1, 1]) for (const along of [-9, 9]) {
      pole.add(cx + side * 20, 3.1, cz + along, 0.16, 6.2, 0.16);
      lampArm.add(cx + side * 19.55, 6.0, cz + along, 0.12, 1.05, 0.12, 0, 0, Math.PI / 2);
      lampHead.add(cx + side * 19.05, 5.9, cz + along, 1, 1, 1);
      lampBulb.add(cx + side * 19.05, 5.62, cz + along, 1, 1, 1);
      lampGlow.add(cx + side * 19.05, 5.52, cz + along, 2.6, 1.3, 2.6);
      pole.add(cx + along, 3.1, cz + side * 20, 0.16, 6.2, 0.16);
      lampArm.add(cx + along, 6.0, cz + side * 19.55, 0.12, 1.05, 0.12, 0, Math.PI / 2, 0);
      lampHead.add(cx + along, 5.9, cz + side * 19.05, 1, 1, 1);
      lampBulb.add(cx + along, 5.62, cz + side * 19.05, 1, 1, 1);
      lampGlow.add(cx + along, 5.52, cz + side * 19.05, 2.6, 1.3, 2.6);
    }
  }

  // ---------------- Road markings ----------------
  const paintW = new THREE.MeshStandardMaterial({ color: 0xc9ccd2, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const paintY = new THREE.MeshStandardMaterial({ color: 0xb89a2a, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  const white = new Batch(box, paintW), yellow = new Batch(box, paintY);
  for (let g = -16; g <= 15; g++) {
    const c = g * blockSpacing + 29;
    for (let t = -920; t <= 920; t += 7) {
      const m = (((t - 29) % blockSpacing) + blockSpacing) % blockSpacing;
      if (m < 10 || m > blockSpacing - 10) continue;                                             // leave intersections clear
      yellow.add(t, 0.025, c - 0.2, 3.2, 0.03, 0.14);
      yellow.add(t, 0.025, c + 0.2, 3.2, 0.03, 0.14);
      yellow.add(c - 0.2, 0.025, t, 0.14, 0.03, 3.2);
      yellow.add(c + 0.2, 0.025, t, 0.14, 0.03, 3.2);
    }
    for (let h = -16; h <= 15; h++) {                                                            // zebra crossings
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
  const bodyProfiles = [
    [[-2.35, 0.42], [-2.3, 0.72], [-1.65, 0.91], [-0.9, 1.05], [-0.55, 1.32], [0.35, 1.3], [0.95, 1.08], [1.85, 0.98], [2.3, 0.73], [2.25, 0.42]],
    [[-2.35, 0.42], [-2.2, 0.75], [-1.35, 0.98], [-0.8, 1.04], [-0.42, 1.3], [0.62, 1.32], [1.1, 1.12], [1.95, 0.98], [2.34, 0.7], [2.24, 0.42]],
    [[-2.35, 0.42], [-2.27, 0.78], [-1.8, 0.97], [-1.05, 1.03], [-0.72, 1.34], [0.18, 1.38], [0.86, 1.1], [1.78, 0.97], [2.28, 0.72], [2.22, 0.42]]
  ];
  const carBodies = bodyProfiles.map((profile) => {
    const shape = new THREE.Shape(); shape.moveTo(profile[0][0], profile[0][1]);
    profile.slice(1).forEach(([x, y]) => shape.lineTo(x, y)); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.78, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.06, bevelSegments: 1, curveSegments: 2 });
    geo.translate(0, 0, -0.89); geo.computeVertexNormals(); return geo;
  });
  const canopyProfiles = [
    [[-1.55, 0.94], [-0.82, 1.34], [0.3, 1.32], [0.9, 1.08], [0.72, 0.98], [-1.3, 0.98]],
    [[-1.38, 1.0], [-0.68, 1.34], [0.53, 1.34], [1.12, 1.1], [0.9, 1.0]],
    [[-1.62, 0.98], [-0.92, 1.39], [0.28, 1.4], [0.94, 1.11], [0.7, 1.0]]
  ];
  const carCanopies = canopyProfiles.map((profile) => {
    const shape = new THREE.Shape(); shape.moveTo(profile[0][0], profile[0][1]);
    profile.slice(1).forEach(([x, y]) => shape.lineTo(x, y)); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.36, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.025, bevelSegments: 1 });
    geo.translate(0, 0, -0.68); geo.computeVertexNormals(); return geo;
  });
  const carDark = merge([
    ...[[1.4, 0.95], [1.4, -0.95], [-1.4, 0.95], [-1.4, -0.95]].map(([x, z]) => ({ geo: new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12), m: at(x, 0.38, z, Math.PI / 2, 0, 0) })),
    ...[[1.4, 0.95], [1.4, -0.95], [-1.4, 0.95], [-1.4, -0.95]].map(([x, z]) => ({ geo: new THREE.CylinderGeometry(0.16, 0.16, 0.315, 10), m: at(x, 0.38, z, Math.PI / 2, 0, 0) }))
  ]);
  const carLights = merge([
    ...[0.65, -0.65].map((z) => ({ geo: box, m: at(2.2, 0.72, z).scale(new THREE.Vector3(0.1, 0.2, 0.4)), c: 0xfff1b8 })),
    ...[0.65, -0.65].map((z) => ({ geo: box, m: at(-2.2, 0.72, z).scale(new THREE.Vector3(0.1, 0.2, 0.4)), c: 0xff2a2a }))
  ]);
  const PAINTS = [0x15181f, 0x1d2a44, 0x4a1a22, 0x3a3f4a, 0x24352c, 0x6b6f78, 0x15181f, 0xd9a521];   // the last one is a taxi
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0c1928, roughness: 0.12, metalness: 0.78, envMap, envMapIntensity: 1.8 });
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x111318, roughness: 0.92, metalness: 0.05 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  const paintMats = PAINTS.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.21, metalness: 0.82, envMap, envMapIntensity: 1.65, emissive: c, emissiveIntensity: 0.025 }));

  // Moving cars are instanced by model/material so the expanded street grid adds little draw-call cost.
  const cars = [];
  const carsByLane = new Map();
  const parkCenter = blockSpacing * 3.5;
  const parkHalfSize = 50;
  // Keep traffic out of the park footprint, including its central fountain.
  const overlapsPark = (x, z, halfW, halfD) =>
    x + halfW > parkCenter - parkHalfSize && x - halfW < parkCenter + parkHalfSize &&
    z + halfD > parkCenter - parkHalfSize && z - halfD < parkCenter + parkHalfSize;
  for (let g = -16; g <= 15; g++) {
    const c = g * blockSpacing + 29;
    for (const axis of ['x', 'z']) {
      for (const dir of [1, -1]) {
        const lane = c + (axis === 'x' ? 1 : -1) * dir * 3.2;
        const laneId = `${axis}:${dir}:${lane}`;
        const laneCars = [];
        carsByLane.set(laneId, laneCars);
        for (let i = 0; i < 4; i++) {
          const along = -920 + i * 460 + rand() * 18;
          const car = { axis, dir, lane, laneId, speed: 7.5 + rand() * 8.5, position: axis === 'x' ? new THREE.Vector3(along, 0, lane) : new THREE.Vector3(lane, 0, along), minBound: -920, maxBound: 920, halfW: 2.35, halfD: 1.08, height: 1.7, style: Math.floor(rand() * carBodies.length), paint: Math.floor(rand() * paintMats.length) };
          const hw = axis === 'z' ? car.halfD : car.halfW, hd = axis === 'z' ? car.halfW : car.halfD;
          // Lanes at the park center cross its block; spawn those cars beyond it.
          for (let skip = 0; skip < 240 && overlapsPark(car.position.x, car.position.z, hw, hd); skip++) {
            if (axis === 'x') car.position.x += dir * 8; else car.position.z += dir * 8;
            if (car.position.x > car.maxBound) car.position.x -= 1840;
            else if (car.position.x < car.minBound) car.position.x += 1840;
            if (car.position.z > car.maxBound) car.position.z -= 1840;
            else if (car.position.z < car.minBound) car.position.z += 1840;
          }
          cars.push(car); laneCars.push(car);
        }
      }
    }
  }
  // Stagger vehicles that spawn too close to a perpendicular lane at an intersection.
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i];
    for (let attempt = 0; attempt < 36; attempt++) {
      const hw = car.axis === 'z' ? car.halfD : car.halfW, hd = car.axis === 'z' ? car.halfW : car.halfD;
      const conflict = cars.slice(0, i).some((other) => {
        const otherHW = other.axis === 'z' ? other.halfD : other.halfW, otherHD = other.axis === 'z' ? other.halfW : other.halfD;
        return Math.abs(car.position.x - other.position.x) < hw + otherHW && Math.abs(car.position.z - other.position.z) < hd + otherHD;
      });
      if (!conflict) break;
      const coordinate = car.axis === 'x' ? car.position.x : car.position.z;
      let shifted = coordinate + car.dir * 7;
      if (shifted > car.maxBound) shifted -= 1840; else if (shifted < car.minBound) shifted += 1840;
      if (car.axis === 'x') car.position.x = shifted; else car.position.z = shifted;
    }
  }
  const bodyMeshes = [], canopyMeshes = [], wheelMesh = new THREE.InstancedMesh(carDark, wheelMat, cars.length), lightMesh = new THREE.InstancedMesh(carLights, lightMat, cars.length);
  cars.forEach((car) => {
    const bodyKey = `${car.style}:${car.paint}`;
    if (!bodyMeshes[bodyKey]) { bodyMeshes[bodyKey] = new THREE.InstancedMesh(carBodies[car.style], paintMats[car.paint], cars.length); bodyMeshes[bodyKey].count = 0; }
    if (!canopyMeshes[car.style]) { canopyMeshes[car.style] = new THREE.InstancedMesh(carCanopies[car.style], darkMat, cars.length); canopyMeshes[car.style].count = 0; }
    car.bodyMesh = bodyMeshes[bodyKey]; car.bodySlot = car.bodyMesh.count++;
    car.canopyMesh = canopyMeshes[car.style]; car.canopySlot = car.canopyMesh.count++;
  });
  const _trafficMatrix = new THREE.Matrix4(), _trafficPos = new THREE.Vector3(), _trafficCandidate = new THREE.Vector3(), _trafficAxis = new THREE.Vector3(0, 1, 0), _trafficQuat = new THREE.Quaternion(), _trafficScale = new THREE.Vector3(1, 1, 1);
  const updateTraffic = (dt) => {
    const cellSize = 10, cells = new Map();
    const cellKey = (x, z) => `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
    const addToCell = (car) => { const key = cellKey(car.position.x, car.position.z); if (!cells.has(key)) cells.set(key, []); cells.get(key).push(car); car._trafficCell = key; };
    cars.forEach(addToCell);
    cars.forEach((car, i) => {
      const oldX = car.position.x, oldZ = car.position.z, oldCell = cells.get(car._trafficCell);
      oldCell.splice(oldCell.indexOf(car), 1);
      if (!oldCell.length) cells.delete(car._trafficCell);
      const coordinate = car.axis === 'x' ? car.position.x : car.position.z;
      let gap = Infinity;
      for (const lead of carsByLane.get(car.laneId)) {
        if (lead === car) continue;
        const leadAt = lead.axis === 'x' ? lead.position.x : lead.position.z;
        const distance = car.dir > 0 ? (leadAt - coordinate + 1840) % 1840 : (coordinate - leadAt + 1840) % 1840;
        if (distance > 0.01 && distance < gap) gap = distance;
      }
      const advance = Math.min(car.speed * dt, Math.max(0, gap - 6.3));
      let along = coordinate + car.dir * advance;
      if (along > car.maxBound) along -= 1840;
      else if (along < car.minBound) along += 1840;
      const candidate = car.axis === 'x' ? _trafficCandidate.set(along, 0, car.lane) : _trafficCandidate.set(car.lane, 0, along);
      const halfW = car.axis === 'z' ? car.halfD : car.halfW, halfD = car.axis === 'z' ? car.halfW : car.halfD;
      let blocked = overlapsPark(candidate.x, candidate.z, halfW, halfD);
      const cellX = Math.floor(candidate.x / cellSize), cellZ = Math.floor(candidate.z / cellSize);
      for (let dx = -1; dx <= 1 && !blocked; dx++) for (let dz = -1; dz <= 1 && !blocked; dz++) {
        const nearby = cells.get(`${cellX + dx},${cellZ + dz}`) || [];
        for (const other of nearby) {
          const otherHW = other.axis === 'z' ? other.halfD : other.halfW, otherHD = other.axis === 'z' ? other.halfW : other.halfD;
          if (Math.abs(candidate.x - other.position.x) < halfW + otherHW && Math.abs(candidate.z - other.position.z) < halfD + otherHD) { blocked = true; break; }
        }
      }
      if (!blocked) car.position.copy(candidate);
      else car.position.set(oldX, 0, oldZ);
      addToCell(car);
      _trafficPos.copy(car.position); _trafficQuat.setFromAxisAngle(_trafficAxis, car.axis === 'x' ? (car.dir > 0 ? 0 : Math.PI) : (car.dir > 0 ? -Math.PI / 2 : Math.PI / 2));
      _trafficMatrix.compose(_trafficPos, _trafficQuat, _trafficScale);
      car.bodyMesh.setMatrixAt(car.bodySlot, _trafficMatrix); car.canopyMesh.setMatrixAt(car.canopySlot, _trafficMatrix);
      wheelMesh.setMatrixAt(i, _trafficMatrix); lightMesh.setMatrixAt(i, _trafficMatrix);
    });
    [...Object.values(bodyMeshes), ...Object.values(canopyMeshes), wheelMesh, lightMesh].forEach((mesh) => { if (!mesh) return; mesh.instanceMatrix.needsUpdate = true; mesh.frustumCulled = false; });
  };
  [...Object.values(bodyMeshes), ...Object.values(canopyMeshes), wheelMesh, lightMesh].forEach((mesh) => { if (mesh) scene.add(mesh); });
  updateTraffic(0);

  // Sidewalk pedestrians share four instanced meshes, with each walker following a short blockside route.
  const peopleRand = seeded(9081);
  const people = [];
  const peopleColors = [0x374761, 0x60414b, 0x53634e, 0x77716a, 0x2c3942, 0x7a593c, 0x465b75, 0x744e37];
  const addWalker = (data) => {
    const sizes = [0.61, 0.73, 0.86, 0.96, 1.08, 1.15];
    people.push({ ...data, phase: peopleRand() * Math.PI * 2, speed: 0.72 + peopleRand() * 0.9, size: sizes[Math.floor(peopleRand() * sizes.length)], color: peopleColors[Math.floor(peopleRand() * peopleColors.length)] });
  };
  for (let gx = -16; gx <= 16; gx++) for (let gz = -16; gz <= 16; gz++) {
    if (gx === 0 && gz === 0) continue;
    for (let n = 0; n < 2; n++) {
      const horizontal = peopleRand() < 0.5;
      const fixed = (horizontal ? gz : gx) * blockSpacing + (peopleRand() < 0.5 ? -20.15 : 20.15);
      const center = (horizontal ? gx : gz) * blockSpacing;
      addWalker({ horizontal, fixed, center, groundY: 0.42 });
    }
  }
  for (let n = 0; n < 38; n++) {
    const horizontal = peopleRand() < 0.5, sign = peopleRand() < 0.5 ? -1 : 1;
    const side = peopleRand() < 0.5 ? -1 : 1;
    addWalker({ horizontal, fixed: parkCenter + side * (2.5 + peopleRand() * 1.2), center: parkCenter + sign * 29, groundY: 0.18, park: true });
  }
  const personGeo = {
    torso: new THREE.BoxGeometry(0.46, 0.9, 0.28),
    head: new THREE.SphereGeometry(0.19, 8, 6),
    leg: new THREE.BoxGeometry(0.17, 0.62, 0.2)
  };
  const personMats = {
    torso: new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88 }),
    head: std(0xb39a82, 0.9),
    leg: std(0x202630, 0.9)
  };
  const personMeshes = {
    torso: new THREE.InstancedMesh(personGeo.torso, personMats.torso, people.length),
    head: new THREE.InstancedMesh(personGeo.head, personMats.head, people.length),
    leftLeg: new THREE.InstancedMesh(personGeo.leg, personMats.leg, people.length),
    rightLeg: new THREE.InstancedMesh(personGeo.leg, personMats.leg, people.length)
  };
  const walkerMatrix = new THREE.Matrix4(), walkerPos = new THREE.Vector3(), walkerScale = new THREE.Vector3(), walkerQuat = new THREE.Quaternion(), walkerEuler = new THREE.Euler();
  const updatePedestrians = (time) => {
    people.forEach((person, i) => {
      const travel = Math.sin(time * person.speed * 0.28 + person.phase) * 17;
      const swing = Math.sin(time * person.speed * 2.8 + person.phase) * 0.34;
      const x = person.horizontal ? person.center + travel : person.fixed;
      const z = person.horizontal ? person.fixed : person.center + travel;
      const ry = person.horizontal ? (Math.cos(time * person.speed * 0.28 + person.phase) > 0 ? Math.PI / 2 : -Math.PI / 2) : (Math.cos(time * person.speed * 0.28 + person.phase) > 0 ? 0 : Math.PI);
      const placePart = (mesh, index, px, py, pz, sx, sy, sz, rz = 0) => {
        walkerPos.set(px, py, pz); walkerScale.set(sx, sy, sz); walkerQuat.setFromEuler(walkerEuler.set(0, ry, rz));
        walkerMatrix.compose(walkerPos, walkerQuat, walkerScale); mesh.setMatrixAt(index, walkerMatrix);
      };
      const s = person.size;
      placePart(personMeshes.torso, i, x, person.groundY + 1.28 * s, z, s, s, s);
      personMeshes.torso.setColorAt(i, _c.set(person.color));
      placePart(personMeshes.head, i, x, person.groundY + 1.9 * s, z, s, s, s);
      placePart(personMeshes.leftLeg, i, x - 0.13 * s, person.groundY + 0.78 * s, z, s, s, s, swing);
      placePart(personMeshes.rightLeg, i, x + 0.13 * s, person.groundY + 0.78 * s, z, s, s, s, -swing);
    });
    Object.values(personMeshes).forEach((mesh) => { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; });
  };
  Object.values(personMeshes).forEach((mesh) => { mesh.frustumCulled = false; scene.add(mesh); });
  updatePedestrians(0);

  // parked cars along the kerbs (solid, but the grapple ignores them)
  const parked = { paint: carBodies.map((geo) => new Batch(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.21, metalness: 0.82, envMap, envMapIntensity: 1.65 }))),
    dark: new Batch(carDark, wheelMat), lights: new Batch(carLights, lightMat) };
  for (const { cx, cz } of grid) {
    for (const [ry, sx, sz] of [[0, 0, 1], [0, 0, -1], [Math.PI / 2, 1, 0], [Math.PI / 2, -1, 0]]) {
      for (let u = -15; u <= 15; u += 6) {
        if (rand() > 0.22) continue;
        const flip = rand() < 0.5 ? 0 : Math.PI;
        const x = cx + (sx ? sx * 22.4 : u), z = cz + (sz ? sz * 22.4 : u);
        const rot = ry === 0 ? flip : (flip ? Math.PI / 2 : -Math.PI / 2);
        parked.paint[Math.floor(rand() * parked.paint.length)].add(x, 0, z, 1, 1, 1, rot, 0, 0, pick(PAINTS));
        parked.dark.add(x, 0, z, 1, 1, 1, rot);
        parked.lights.add(x, 0, z, 1, 1, 1, rot);
        const alongX = ry === 0, hw = alongX ? 2.2 : 1.0, hd = alongX ? 1.0 : 2.2;
        const col = new THREE.Box3(new THREE.Vector3(x - hw, 0, z - hd), new THREE.Vector3(x + hw, 1.6, z + hd));
        col.noGrapple = true;
        colliders.push(col);
      }
    }
  }

  [recess, glass, door, awning, blade, ...fascia, metal, backing, pole, lampArm, lampHead, lampBulb, lampGlow, tlHead, tlLamp, hydrant, bin, white, yellow,
    ...parked.paint, parked.dark, parked.lights].forEach((b) => b.build(scene));

  return { cars, updatePedestrians, updateTraffic };
}
