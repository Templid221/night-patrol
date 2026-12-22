// Mainland connections and moving marine traffic around the existing Gotham island.
export function buildHarborTraffic(scene, { islandHalf, waterLevel, colliders, envMap }) {
  const channelWidth = 260;
  const mainlandEdge = islandHalf + channelWidth;
  const mainlandOuter = 2250;
  const rand = (() => {
    let state = 92421;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 4294967296;
    };
  })();

  const material = (color, roughness = 0.72, metalness = 0.15) =>
    new THREE.MeshStandardMaterial({ color, roughness, metalness, envMap, envMapIntensity: 0.65 });
  const asphalt = material(0x151c27, 0.82);
  const concrete = material(0x4d5662, 0.9);
  const steel = material(0x273746, 0.38, 0.7);
  const stone = material(0x393f4c, 0.91);
  const paint = material(0xb4a370, 0.75);
  paint.polygonOffset = true;
  paint.polygonOffsetFactor = -2;
  paint.polygonOffsetUnits = -2;
  const white = material(0xa8b2b9, 0.7);
  white.polygonOffset = true;
  white.polygonOffsetFactor = -2;
  white.polygonOffsetUnits = -2;
  const warm = new THREE.MeshBasicMaterial({ color: 0xffc173 });
  const red = new THREE.MeshBasicMaterial({ color: 0xff4444 });
  const green = new THREE.MeshBasicMaterial({ color: 0x77ffc0 });
  const glass = material(0x162d3c, 0.18, 0.58);

  // Repeated bridge and mainland details share geometry and instanced batches.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitRod = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const boxBatches = new Map(), rodBatches = new Map();
  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const rodDelta = new THREE.Vector3();

  function queue(batch, mat) {
    if (!batch.has(mat)) batch.set(mat, []);
    batch.get(mat).push(matrix.clone());
  }
  function box(x, y, z, w, h, d, mat, solid = false, noGrapple = true) {
    matrix.compose(position.set(x, y, z), rotation.identity(), scale.set(w, h, d));
    queue(boxBatches, mat);
    if (solid) {
      const bounds = new THREE.Box3(
        new THREE.Vector3(x - w / 2, y - h / 2, z - d / 2),
        new THREE.Vector3(x + w / 2, y + h / 2, z + d / 2)
      );
      bounds.noGrapple = noGrapple;
      colliders.push(bounds);
    }
  }
  function rod(a, b, diameter, mat) {
    rodDelta.subVectors(b, a);
    const length = rodDelta.length();
    if (length < 0.001) return;
    rotation.setFromUnitVectors(up, rodDelta.normalize());
    position.copy(a).lerp(b, 0.5);
    matrix.compose(position, rotation, scale.set(diameter, length, diameter));
    queue(rodBatches, mat);
  }

  // Each mainland strip has a single solid top surface. This avoids the
  // overlapping asphalt and foundation planes that flickered at a distance.
  const thickness = mainlandOuter - mainlandEdge;
  for (const sign of [-1, 1]) {
    const center = sign * (mainlandEdge + thickness / 2);
    box(center, -3.5, 0, thickness, 7, mainlandOuter * 2, asphalt, true);
    box(0, -3.5, center, mainlandEdge * 2, 7, thickness, asphalt, true);
  }

  const bridges = [
    { axis: 'z', sign: -1, offset: -145 },
    { axis: 'z', sign: 1, offset: 145 },
    { axis: 'x', sign: -1, offset: -87 },
    { axis: 'x', sign: 1, offset: 87 }
  ];
  const bridgeRoutes = [];

  // The mainland towers use actual textured curtain walls on all four faces.
  // Lit windows are part of the material, eliminating separate overlapping
  // window boxes and keeping even the far skyline visible.
  const towerPalettes = [
    { wall: '#263f68', frame: '#101a2b', accent: '#62beff', lights: ['#b6eaff', '#ffc579'] },
    { wall: '#255e60', frame: '#143536', accent: '#62ead0', lights: ['#d3ffdf', '#ffe3a3'] },
    { wall: '#44315f', frame: '#21182e', accent: '#d3a0ff', lights: ['#c4cbff', '#ffd4a3'] },
    { wall: '#704733', frame: '#34241c', accent: '#ffb04d', lights: ['#ffe1a2', '#ffb997'] },
    { wall: '#592e44', frame: '#2c1624', accent: '#fa88af', lights: ['#ffb7dd', '#f7ce8b'] }
  ];
  const roofMaterial = material(0x2c3546, 0.8);
  function makeTowerStyle(palette, index) {
    const width = 256, height = 512;
    function canvas() {
      const image = document.createElement('canvas');
      image.width = width; image.height = height;
      return image;
    }
    const color = canvas(), glow = canvas(), rough = canvas();
    const ctx = color.getContext('2d'), light = glow.getContext('2d'), surface = rough.getContext('2d');
    ctx.fillStyle = palette.wall; ctx.fillRect(0, 0, width, height);
    light.fillStyle = '#000'; light.fillRect(0, 0, width, height);
    surface.fillStyle = '#d6d6d6'; surface.fillRect(0, 0, width, height);
    const columns = index === 3 ? 6 : 8;
    const rows = 32;
    const cellW = width / columns, cellH = height / rows;
    let seed = 13519 * (index + 1);
    const random = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const x = col * cellW + 2, y = row * cellH + 2;
        const paneW = cellW - 4, paneH = cellH - 4;
        const lit = random() > 0.48;
        ctx.fillStyle = palette.frame;
        ctx.fillRect(x, y, paneW, paneH);
        surface.fillStyle = '#303030';
        surface.fillRect(x, y, paneW, paneH);
        if (lit) {
          const value = palette.lights[random() > 0.6 ? 1 : 0];
          ctx.fillStyle = value;
          ctx.fillRect(x + 1, y + 1, paneW - 2, paneH - 2);
          light.fillStyle = value;
          light.fillRect(x + 1, y + 1, paneW - 2, paneH - 2);
          if (random() > 0.5) {
            light.fillStyle = '#222';
            light.fillRect(x + paneW * 0.52, y + 1, 1, paneH - 2);
          }
        }
      }
      if (row % 8 === 0) {
        ctx.fillStyle = palette.accent; ctx.fillRect(0, row * cellH, width, 2);
        light.fillStyle = palette.accent; light.fillRect(0, row * cellH, width, 1);
      }
    }
    function texture(image, srgb) {
      const map = new THREE.CanvasTexture(image);
      map.anisotropy = 8;
      if (srgb) map.encoding = THREE.sRGBEncoding;
      return map;
    }
    const facade = new THREE.MeshPhysicalMaterial({
      map: texture(color, true), emissiveMap: texture(glow, true),
      emissive: 0xffffff, emissiveIntensity: 1.12,
      roughnessMap: texture(rough, false), roughness: 0.9, metalness: 0.35,
      clearcoat: 0.55, clearcoatRoughness: 0.13, envMap, envMapIntensity: 0.9
    });
    return {
      faces: [facade, facade, roofMaterial, roofMaterial, facade, facade],
      accent: new THREE.MeshBasicMaterial({ color: palette.accent })
    };
  }
  const towerStyles = towerPalettes.map(makeTowerStyle);

  function buildBridge(bridge) {
    const { axis, sign, offset } = bridge;
    const deckWidth = 18, deckHeight = 8.5;
    const start = -9, end = channelWidth + 9, ramp = 84;
    const segmentCount = Math.ceil((end - start) / 3);
    const segmentLength = (end - start) / segmentCount;
    const deckY = along => 0.06 + deckHeight * THREE.MathUtils.clamp(
      Math.min((along - start) / ramp, (end - along) / ramp), 0, 1
    );
    const world = (along, across, y) => axis === 'x'
      ? new THREE.Vector3(sign * (islandHalf + along), y, offset + across)
      : new THREE.Vector3(offset + across, y, sign * (islandHalf + along));
    bridgeRoutes.push({
      axis, sign, offset, islandHalf,
      minAlong: -241, maxAlong: channelWidth + 253,
      roadHeight: along => along < start || along > end ? 0 : deckY(along)
    });
    function bridgeBox(along, across, y, length, width, height, mat, solid = false, noGrapple = true) {
      const p = world(along, across, y);
      box(p.x, p.y, p.z, axis === 'x' ? length : width, height,
        axis === 'x' ? width : length, mat, solid, noGrapple);
    }

    // Short deck segments keep the incline within the player's existing step
    // height, so both approaches and the bridge itself are walkable.
    for (let i = 0; i < segmentCount; i++) {
      const along = start + (i + 0.5) * segmentLength;
      const y = deckY(along);
      bridgeBox(along, 0, y - 0.47, segmentLength, deckWidth, 0.94, asphalt, true);
      for (const edge of [-1, 1]) {
        const across = edge * (deckWidth / 2 - 0.5);
        bridgeBox(along, across, y + 0.08, segmentLength, 1, 0.16, concrete);
        bridgeBox(along, edge * 8.8, y + 0.65, segmentLength, 0.16, 1.2, steel, true);
      }
      if (i % 3 === 0) {
        bridgeBox(along, 0, y + 0.015, 1.65, 0.12, 0.03, paint);
        for (const edge of [-1, 1]) {
          bridgeBox(along, edge * 6.8, y + 0.015, segmentLength, 0.12, 0.03, white);
        }
      }
      if (i % 6 === 0) {
        for (const edge of [-1, 1]) {
          bridgeBox(along, edge * 8.1, y + 2.1, 0.14, 0.14, 4.2, steel);
          bridgeBox(along, edge * 7.7, y + 4.1, 0.8, 0.45, 0.22, warm);
        }
      }
    }

    // High suspension towers stand outside the two shipping lanes. Crossbeams
    // and catenary cables give each bridge a recognizable harbor silhouette.
    const towerLocations = [65, channelWidth - 65];
    const towerTop = 39;
    for (const along of towerLocations) {
      for (const edge of [-1, 1]) {
        bridgeBox(along, edge * 10.1, 15.8, 4.6, 4.6, 47, concrete, true, false);
        bridgeBox(along, edge * 10.1, 38.9, 5.5, 5.5, 1.5, steel);
        bridgeBox(along, edge * 10.1, 40.0, 0.55, 0.55, 0.55, red);
        bridgeBox(along, edge * 10.1, waterLevel + 0.65, 5.6, 5.6, 1.3, stone);
      }
      bridgeBox(along, 0, 32, 2.3, 23, 2.6, steel);
      bridgeBox(along, 0, 37, 2.1, 23, 1.8, steel);
    }

    function cableY(along) {
      const [first, second] = towerLocations;
      if (along < first) return THREE.MathUtils.lerp(4.5, towerTop, (along - start) / (first - start));
      if (along > second) return THREE.MathUtils.lerp(towerTop, 4.5, (along - second) / (end - second));
      const t = (along - first) / (second - first);
      return 15 + (towerTop - 15) * Math.pow(2 * t - 1, 2);
    }
    for (const edge of [-1, 1]) {
      const across = edge * 9.1;
      // Sample each cable span independently so both tower tops are exact.
      const anchors = [start, ...towerLocations, end];
      for (let span = 0; span < anchors.length - 1; span++) {
        const a = anchors[span], b = anchors[span + 1];
        const count = Math.ceil((b - a) / 6);
        let previous = world(a, across, cableY(a));
        for (let i = 1; i <= count; i++) {
          const along = THREE.MathUtils.lerp(a, b, i / count);
          const next = world(along, across, cableY(along));
          rod(previous, next, 0.44, steel);
          if (i % 2 === 0 && next.y > deckY(along) + 1.1) {
            rod(world(along, across, deckY(along) + 0.2), next, 0.14, steel);
          }
          previous = next;
        }
      }
    }

    // Extend painted lanes along both approaches, using the existing ground
    // surface instead of an additional coplanar road mesh.
    for (const [first, last] of [[-250, start], [end, channelWidth + 290]]) {
      for (let along = first + 3; along < last - 2; along += 8) {
        bridgeBox(along, 0, 0.06, 4, 0.22, 0.04, paint);
        for (const side of [-1, 1]) {
          bridgeBox(along, side * 6.8, 0.06, 4, 0.16, 0.04, white);
        }
      }
    }

    // A more varied mainland skyline rises behind each bridge. All tiers have
    // textured illuminated facades and visible colored crown bands.
    for (let row = 0; row < 3; row++) {
      for (let tangent = -900; tangent <= 900; tangent += 67) {
        if (Math.abs(tangent - offset) < 56) continue;
        const across = tangent - offset;
        const along = channelWidth + 47 + row * 104 + rand() * 18;
        const width = 29 + rand() * 18;
        const depth = 30 + rand() * 19;
        const height = row === 0 ? 83 + rand() * 108
          : row === 1 ? 128 + rand() * 154 : 156 + rand() * 176;
        const style = towerStyles[Math.floor(rand() * towerStyles.length)];
        const stepped = rand() > 0.35;
        const baseHeight = stepped ? height * 0.72 : height;
        bridgeBox(along, across, baseHeight / 2, depth, width, baseHeight, style.faces, true, false);
        let crownWidth = width, crownDepth = depth;
        if (stepped) {
          crownWidth = width * 0.7;
          crownDepth = depth * 0.7;
          bridgeBox(along, across, (baseHeight + height) / 2, crownDepth, crownWidth,
            height - baseHeight, style.faces, true, false);
          bridgeBox(along, across, baseHeight + 0.65, depth + 0.6, width + 0.6,
            1.3, style.accent);
        }
        bridgeBox(along, across, height + 0.8, crownDepth + 0.9, crownWidth + 0.9, 1.6, style.accent);
        bridgeBox(along, across, height + 2.4, crownDepth * 0.7, crownWidth * 0.7, 2.8, roofMaterial);
        if (rand() > 0.6) {
          const p = world(along, across, height + 3);
          rod(p, p.clone().add(new THREE.Vector3(0, 13, 0)), 0.65, steel);
          bridgeBox(along, across, height + 16, 0.65, 0.65, 0.7, red);
        }
      }
    }
  }
  bridges.forEach(buildBridge);

  for (const [mat, matrices] of boxBatches) {
    const mesh = new THREE.InstancedMesh(unitBox, mat, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  for (const [mat, matrices] of rodBatches) {
    const mesh = new THREE.InstancedMesh(unitRod, mat, matrices.length);
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    scene.add(mesh);
  }

  // Three distinct boat silhouettes share their prototype geometry and materials.
  const hullColors = [material(0x253f54, 0.38, 0.4), material(0x67352f, 0.46, 0.35), material(0x6b7887, 0.42, 0.35)];
  const deckMaterial = material(0x7f8790, 0.8);
  const containerColors = [material(0x8f502f), material(0x35566c), material(0x626848)];
  const boatLight = new THREE.MeshBasicMaterial({ color: 0xe8f2ff });
  const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
  function part(group, mat, x, y, z, w, h, d, geometry = unitBox) {
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    group.add(mesh);
    return mesh;
  }
  function makeBoat(type, length, width) {
    const model = new THREE.Group();
    const shape = new THREE.Shape();
    shape.moveTo(0, -length * 0.5);
    shape.lineTo(width * 0.44, -length * 0.28);
    shape.lineTo(width * 0.5, length * 0.28);
    shape.lineTo(width * 0.37, length * 0.48);
    shape.lineTo(-width * 0.37, length * 0.48);
    shape.lineTo(-width * 0.5, length * 0.28);
    shape.lineTo(-width * 0.44, -length * 0.28);
    shape.closePath();
    const hullGeometry = new THREE.ExtrudeGeometry(shape, { depth: 1.25, bevelEnabled: true, bevelSegments: 1, steps: 1, bevelSize: 0.18, bevelThickness: 0.18 });
    hullGeometry.rotateX(-Math.PI / 2);
    const hull = new THREE.Mesh(hullGeometry, hullColors[type]);
    hull.position.y = -0.32;
    model.add(hull);
    part(model, deckMaterial, 0, 0.98, -length * 0.035, width * 0.79, 0.18, length * 0.68);

    if (type === 0) { // passenger ferry
      part(model, white, 0, 2.0, -0.65, width * 0.76, 1.8, length * 0.64);
      part(model, glass, 0, 2.25, -0.65, width * 0.78, 0.72, length * 0.60);
      part(model, white, 0, 3.05, -0.65, width * 0.82, 0.25, length * 0.67);
      for (let z = -length * 0.25; z < length * 0.22; z += 2.4) {
        part(model, warm, width * 0.4, 2.24, z, 0.07, 0.46, 1.35);
        part(model, warm, -width * 0.4, 2.24, z, 0.07, 0.46, 1.35);
      }
    } else if (type === 1) { // harbor cargo vessel
      part(model, white, 0, 2.35, -length * 0.29, width * 0.72, 2.6, length * 0.23);
      part(model, glass, 0, 3.2, -length * 0.29, width * 0.74, 0.75, length * 0.22);
      part(model, steel, 0, 4.0, -length * 0.35, 0.7, 2, 0.7, cylinder);
      for (let row = 0; row < 3; row++) {
        for (let column = -1; column <= 1; column++) {
          part(model, containerColors[(row + column + 3) % 3], column * width * 0.24, 1.7,
            -length * 0.05 + row * length * 0.16, width * 0.21, 1.15, length * 0.145);
        }
      }
    } else { // small patrol launch
      part(model, white, 0, 1.75, -length * 0.06, width * 0.68, 1.45, length * 0.33);
      part(model, glass, 0, 2.1, -length * 0.03, width * 0.71, 0.62, length * 0.31);
      part(model, steel, 0, 2.9, -length * 0.12, 0.12, 1.3, 0.12, cylinder);
    }
    part(model, red, -width * 0.48, 1.6, 0.8, 0.24, 0.24, 0.24);
    part(model, green, width * 0.48, 1.6, 0.8, 0.24, 0.24, 0.24);
    part(model, boatLight, 0, 1.25, -length * 0.45, 0.35, 0.25, 0.30);
    part(model, boatLight, 0, 1.25, length * 0.42, 0.35, 0.25, 0.30);
    return model;
  }
  const dimensions = [[22, 5.7], [29, 7.2], [12, 3.5]];
  const prototypes = dimensions.map(([length, width], i) => makeBoat(i, length, width));

  // A translucent foam texture stretches behind each ship at the water surface.
  const wakeCanvas = document.createElement('canvas');
  wakeCanvas.width = 128; wakeCanvas.height = 256;
  const ctx = wakeCanvas.getContext('2d');
  for (let i = 0; i < 90; i++) {
    const t = rand();
    const side = rand() < 0.5 ? -1 : 1;
    const x = 64 + side * (8 + 45 * t) + (rand() - 0.5) * (5 + t * 12);
    const y = 244 - t * 230;
    ctx.fillStyle = `rgba(191, 221, 236, ${(1 - t) * 0.36})`;
    ctx.beginPath();
    ctx.ellipse(x, y, 1 + rand() * 4, 3 + rand() * 9, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  const wakeTexture = new THREE.CanvasTexture(wakeCanvas);
  wakeTexture.encoding = THREE.sRGBEncoding;
  const wakeMaterial = new THREE.MeshBasicMaterial({ map: wakeTexture, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide });
  const wakeGeometry = new THREE.PlaneGeometry(1, 1);
  const boats = [];

  // Constant-speed rounded square loops. Two separated lanes carry traffic
  // in opposite directions and pass through the clear central bridge spans.
  function routePosition(radius, corner, distance, out) {
    const straight = 2 * (radius - corner);
    const quarter = straight + Math.PI * corner / 2;
    const total = quarter * 4;
    const wrapped = ((distance % total) + total) % total;
    const quadrant = Math.floor(wrapped / quarter);
    const local = wrapped - quadrant * quarter;
    let x, z, dx, dz;
    if (local <= straight) {
      x = radius; z = -radius + corner + local; dx = 0; dz = 1;
    } else {
      const angle = (local - straight) / corner;
      x = radius - corner + corner * Math.cos(angle);
      z = radius - corner + corner * Math.sin(angle);
      dx = -Math.sin(angle); dz = Math.cos(angle);
    }
    const turn = quadrant * Math.PI / 2, c = Math.cos(turn), s = Math.sin(turn);
    out.x = x * c - z * s;
    out.z = x * s + z * c;
    out.dx = dx * c - dz * s;
    out.dz = dx * s + dz * c;
  }

  const corner = 60;
  const lanes = [
    { radius: islandHalf + 102, direction: 1, speed: 8 },
    { radius: islandHalf + 158, direction: -1, speed: 9.5 }
  ];
  const boatCount = 16;
  for (const lane of lanes) {
    const total = (2 * (lane.radius - corner) + Math.PI * corner / 2) * 4;
    for (let i = 0; i < boatCount; i++) {
      const type = i % prototypes.length;
      const [length, width] = dimensions[type];
      const root = new THREE.Group();
      const hull = prototypes[type].clone();
      const wake = new THREE.Mesh(wakeGeometry, wakeMaterial);
      wake.rotation.x = -Math.PI / 2;
      wake.position.set(0, 0.025, -length * 0.52 - length);
      wake.scale.set(width * 2.6, length * 2, 1);
      root.add(wake, hull);
      root.position.y = waterLevel;
      scene.add(root);
      boats.push({ root, hull, lane, total, distance: (i + 0.35) * total / boatCount, phase: rand() * Math.PI * 2 });
    }
  }

  let time = 0;
  const point = { x: 0, z: 0, dx: 0, dz: 0 };
  function updateVessels(dt) {
    time += dt;
    for (const boat of boats) {
      const { lane, root, hull, phase } = boat;
      boat.distance = (boat.distance + lane.direction * lane.speed * dt + boat.total) % boat.total;
      routePosition(lane.radius, corner, boat.distance, point);
      root.position.set(point.x, waterLevel, point.z);
      root.rotation.y = Math.atan2(point.dx * lane.direction, point.dz * lane.direction);
      hull.position.y = Math.sin(time * 1.35 + phase) * 0.13;
      hull.rotation.z = Math.sin(time * 0.88 + phase) * 0.022;
      hull.rotation.x = Math.cos(time * 1.1 + phase) * 0.014;
    }
  }
  updateVessels(0);
  return { updateVessels, bridgeRoutes };
}
