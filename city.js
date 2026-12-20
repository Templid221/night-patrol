import { buildStreetLife } from './streetLife.js';

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Procedural night-sky reflection cubemap so glass towers reflect the city lights & moon
function createGothamEnvMap() {
  const faces = [];
  for (let f = 0; f < 6; f++) {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    if (f === 2) {
      // Top sky
      grad.addColorStop(0, '#091126');
      grad.addColorStop(1, '#142447');
    } else if (f === 3) {
      // Bottom street bounce
      grad.addColorStop(0, '#1c1815');
      grad.addColorStop(1, '#080a12');
    } else {
      // Horizon skyline glow
      grad.addColorStop(0, '#0b152e');
      grad.addColorStop(0.52, '#1c355e');
      grad.addColorStop(0.68, '#38e8ff');
      grad.addColorStop(0.75, '#f2c14e');
      grad.addColorStop(1, '#090d1a');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    // Horizon city light speckles
    if (f !== 2 && f !== 3) {
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(56,232,255,0.75)' : 'rgba(255,210,125,0.75)';
        ctx.fillRect((i * 37) % 128, 62 + ((i * 19) % 42), 2, 2);
      }
    }
    faces.push(canvas);
  }
  const cubeTex = new THREE.CubeTexture(faces);
  cubeTex.needsUpdate = true;
  return cubeTex;
}

// Procedural building facades. 'glass' is the original look; the others are stone styles with window surrounds,
// sills and horizontal bands so the buildings read as brick, limestone or soot-dark Gotham stone.
function createFacadeTextures(rand, style = 'glass') {
  const S = {
    glass: { wall: '#121826', lit: ['#ffcf70', '#38e8ff'], dark: ['#1c3354', '#0e1b30'], frame: null, brick: false, rough: 215, glassRough: 18 },
    brick: { wall: '#4a2a22', lit: ['#ffcf70', '#ffb15c'], dark: ['#0d1118', '#141b27'], frame: '#bdb5a3', brick: true, rough: 235, glassRough: 40 },
    limestone: { wall: '#6f6d68', lit: ['#ffcf70', '#7fe9ff'], dark: ['#10151f', '#182233'], frame: '#a9a597', brick: false, rough: 225, glassRough: 40 },
    darkstone: { wall: '#252b3a', lit: ['#ffcf70', '#ff9f5c'], dark: ['#0b1018', '#121a2a'], frame: '#4a5268', brick: false, rough: 225, glassRough: 40 }
  }[style];

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = 256;
  colorCanvas.height = 512;
  const ctx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 256;
  roughCanvas.height = 512;
  const rCtx = roughCanvas.getContext('2d');

  ctx.fillStyle = S.wall;
  ctx.fillRect(0, 0, 256, 512);
  rCtx.fillStyle = `rgb(${S.rough}, ${S.rough}, ${S.rough})`;
  rCtx.fillRect(0, 0, 256, 512);

  if (S.brick) {                                   // individual bricks with slight colour variation
    for (let y = 0; y < 512; y += 8) {
      for (let x = (y / 8) % 2 ? -8 : 0; x < 256; x += 16) {
        ctx.fillStyle = `rgb(${70 + (Math.random() * 30 | 0)}, ${38 + (Math.random() * 18 | 0)}, ${30 + (Math.random() * 14 | 0)})`;
        ctx.fillRect(x + 1, y + 1, 14, 6);
      }
    }
  }

  const cols = 8;
  const rows = 22;
  const padX = 14;
  const padY = 14;
  const cellW = (256 - padX * 2) / cols;
  const cellH = (512 - padY * 2) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 3;
      const wy = padY + r * cellH + 3;
      const ww = cellW - 6;
      const wh = cellH - 6;
      const roll = rand();

      if (S.frame) {                               // stone surround and sill
        ctx.fillStyle = S.frame;
        ctx.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
        ctx.fillRect(wx - 5, wy + wh, ww + 10, 4);
      }

      rCtx.fillStyle = `rgb(${S.glassRough}, ${S.glassRough}, ${S.glassRough})`;
      rCtx.fillRect(wx, wy, ww, wh);

      if (roll < 0.13) ctx.fillStyle = S.lit[0];
      else if (roll < 0.21) ctx.fillStyle = S.lit[1];
      else if (roll < 0.55) ctx.fillStyle = S.dark[0];
      else ctx.fillStyle = S.dark[1];
      ctx.fillRect(wx, wy, ww, wh);

      if (style === 'glass') {
        ctx.fillStyle = 'rgba(180, 235, 255, 0.14)';
        ctx.fillRect(wx + 2, wy + 2, ww * 0.35, wh - 4);
      }
    }
    if (S.frame && r % 4 === 3) {                  // horizontal stone band every few floors
      ctx.fillStyle = S.frame;
      ctx.fillRect(0, padY + (r + 1) * cellH - 2, 256, 3);
    }
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.encoding = THREE.sRGBEncoding;
  map.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;

  return { map, roughnessMap };
}

export function buildGothamCity(scene) {
  const rand = createSeededRandom(4099);
  const colliders = [];
  const roofPerches = [];

  // Rooftop clutter is drawn as a few instanced batches so it costs almost nothing per frame.
  const rand2 = createSeededRandom(77);           // separate stream so the city layout does not change
  const props = { box: [], tank: [], cone: [], ant: [], beacon: [] };
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  function inst(kind, x, y, z, sx, sy, sz, ry = 0) {
    _q.setFromEuler(_e.set(0, ry, 0));
    props[kind].push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), _q, new THREE.Vector3(sx, sy, sz)));
  }
  function decorateRoof(cx, cz, w, d, topY, isTop) {
    const n = 1 + Math.floor(rand2() * 3);                       // air-conditioning units and vents
    for (let i = 0; i < n; i++) {
      const bw = 1.2 + rand2() * 1.6, bh = 0.8 + rand2() * 0.9, bd = 1.2 + rand2() * 1.4;
      inst('box', cx + (rand2() - 0.5) * Math.max(0, w - bw - 3), topY + bh / 2, cz + (rand2() - 0.5) * Math.max(0, d - bd - 3), bw, bh, bd, rand2() * Math.PI);
    }
    if (!isTop) return;
    if (rand2() < 0.45 && w > 7) {                               // wooden water tank on legs
      const x = cx + w * 0.28, z = cz - d * 0.28, legH = 1.6;
      [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([a, b]) => inst('box', x + a * 0.9, topY + legH / 2, z + b * 0.9, 0.14, legH, 0.14));
      inst('tank', x, topY + legH + 1.3, z, 2.5, 2.6, 2.5);
      inst('cone', x, topY + legH + 3.2, z, 2.8, 1.2, 2.8);
    }
    if (rand2() < 0.5) {                                         // antenna with a red beacon
      const x = cx - w * 0.3, z = cz + d * 0.3, ah = 5 + rand2() * 6;
      inst('ant', x, topY + ah / 2, z, 0.12, ah, 0.12);
      inst('beacon', x, topY + ah + 0.1, z, 0.35, 0.35, 0.35);
    }
  }
  function buildRoofProps() {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.5, metalness: 0.6 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x4a3426, roughness: 0.9 });
    const defs = {
      box: [unit, metal],
      tank: [new THREE.CylinderGeometry(0.5, 0.5, 1, 12), wood],
      cone: [new THREE.ConeGeometry(0.5, 1, 12), new THREE.MeshStandardMaterial({ color: 0x353a4b, roughness: 0.85 })],
      ant: [new THREE.CylinderGeometry(0.5, 0.5, 1, 5), metal],
      beacon: [new THREE.SphereGeometry(0.5, 6, 4), new THREE.MeshBasicMaterial({ color: 0xff3b30 })]
    };
    for (const k in defs) {
      const list = props[k];
      if (!list.length) continue;
      const mesh = new THREE.InstancedMesh(defs[k][0], defs[k][1], list.length);
      list.forEach((mx, i) => mesh.setMatrixAt(i, mx));
      mesh.instanceMatrix.needsUpdate = true;
      scene.add(mesh);
    }
  }

  const envMap = createGothamEnvMap();
  scene.environment = envMap;
  scene.background = new THREE.Color(0x060916);
  scene.fog = new THREE.FogExp2(0x0b1226, 0.0021);

  scene.add(new THREE.HemisphereLight(0x88a6e8, 0x161224, 1.0));

  const moonLight = new THREE.DirectionalLight(0xd4e2ff, 1.55);
  moonLight.position.set(-140, 220, 110);
  scene.add(moonLight);

  const cityBounceLight = new THREE.DirectionalLight(0x38e8ff, 0.55);
  cityBounceLight.position.set(160, 80, -130);
  scene.add(cityBounceLight);

  // Expanded Gotham ground (1600 x 1600)
  const streetMat = new THREE.MeshStandardMaterial({
    color: 0x0f131f,
    roughness: 0.32,
    metalness: 0.45,
    envMap,
    envMapIntensity: 0.6
  });
  const streetMesh = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), streetMat);
  streetMesh.rotation.x = -Math.PI / 2;
  streetMesh.position.y = 0;
  scene.add(streetMesh);

  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(-800, -5, -800),
      new THREE.Vector3(800, 0, 800)
    )
  );

  const { map: facadeMap, roughnessMap: facadeRough } = createFacadeTextures(rand);

  const glassTowerMat = new THREE.MeshStandardMaterial({
    map: facadeMap,
    roughnessMap: facadeRough,
    roughness: 0.25,
    metalness: 0.82,
    envMap,
    envMapIntensity: 1.45
  });

  glassTowerMat.userData.facade = true;

  // Three stone styles (brick, limestone, dark stone) with their own textures
  const stoneVariants = ['brick', 'limestone', 'darkstone'].map((style, i) => {
    const tex = createFacadeTextures(createSeededRandom(31 + i), style);
    const mat = new THREE.MeshStandardMaterial({
      map: tex.map,
      roughnessMap: tex.roughnessMap,
      roughness: 1,
      metalness: 0.08,
      envMap,
      envMapIntensity: 0.35
    });
    mat.userData.facade = true;
    return mat;
  });
  const gothicStoneMat = stoneVariants[1];

  const roofDeckMat = new THREE.MeshStandardMaterial({
    color: 0x14161f,
    roughness: 0.95,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x5a6073,
    roughness: 0.8,
    metalness: 0.15,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });

  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: 0xe6b445,
    roughness: 0.28,
    metalness: 0.85,
    envMap,
    envMapIntensity: 1.2
  });

  const copperMat = new THREE.MeshStandardMaterial({     // weathered green copper for crowns
    color: 0x3f7a6e,
    roughness: 0.5,
    metalness: 0.45,
    envMap,
    envMapIntensity: 0.8
  });

  const gargoyleMat = new THREE.MeshStandardMaterial({
    color: 0x424f69,
    roughness: 0.5,
    metalness: 0.55
  });

  // Scale a box's texture coordinates so every window is the same real-world size (about 3.4 m x 3.6 m).
  function scaleFacadeUV(geo, w, d, h) {
    const uv = geo.attributes.uv;
    const rows = Math.max(1, Math.round(h / 3.6)) / 22;
    const colsW = Math.max(1, Math.round(w / 3.4)) / 8;
    const colsD = Math.max(1, Math.round(d / 3.4)) / 8;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);                // BoxGeometry order: +x, -x, +y, -y, +z, -z
      uv.setXY(i, uv.getX(i) * (face < 2 ? colsD : colsW), uv.getY(i) * rows);
    }
  }

  // Zero-Z-fighting solid building tier with separated roof cap & cornice trim
  function addSolidBox(cx, cz, w, d, y0, h, mat, addRoofCap = false, isTop = false) {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (mat.userData && mat.userData.facade) scaleFacadeUV(geo, w, d, h);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, y0 + h / 2, cz);
    scene.add(mesh);

    let topY = y0 + h;

    if (addRoofCap) {
      // Cornice collar sits strictly below topY so it never shares the top face
      const collarH = 0.55;
      const collar = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.65, collarH, d + 0.65),
        trimMat
      );
      collar.position.set(cx, topY - collarH / 2 - 0.05, cz);
      scene.add(collar);

      // Dedicated solid roof deck slab sitting cleanly ON TOP of the tower
      const deckH = 0.22;
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(w - 0.15, deckH, d - 0.15),
        roofDeckMat
      );
      deck.position.set(cx, topY + deckH / 2, cz);
      scene.add(deck);

      topY += deckH;
    if (addRoofCap) decorateRoof(cx, cz, w, d, topY, isTop);
    }

    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(cx - w / 2, y0, cz - d / 2),
        new THREE.Vector3(cx + w / 2, topY, cz + d / 2)
      )
    );

    return topY;
  }

  function addRooftopGargoyle(cx, cz, roofY) {
    const perch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.2), gargoyleMat);
    perch.position.set(cx, roofY + 0.7, cz);
    scene.add(perch);

    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 4), gargoyleMat);
    wing.position.set(cx, roofY + 1.8, cz);
    wing.rotation.x = 0.4;
    scene.add(wing);

    roofPerches.push(new THREE.Vector3(cx, roofY + 1.6, cz));
  }

  // Central Wayne / Gotham Clock Tower (Tall landmark)
  let ctY = addSolidBox(0, 0, 28, 28, 0, 34, gothicStoneMat, true);
  ctY = addSolidBox(0, 0, 22, 22, ctY, 28, glassTowerMat, true);
  ctY = addSolidBox(0, 0, 15, 15, ctY, 22, gothicStoneMat, true, true);
  addRooftopGargoyle(0, 8, ctY);

  // Expanded 11x11 Gotham District (-5 to +5) with wide height variation
  const shopBlocks = [{ cx: 0, cz: 0, w: 28, d: 28, y0: 0, h: 34 }];   // ground floors that get shops and signs
  const billboards = [];
  const blockSpacing = 58;
  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -5; gz <= 5; gz++) {
      if (gx === 0 && gz === 0) continue;
      const cx = gx * blockSpacing;
      const cz = gz * blockSpacing;

      // Sidewalk base
      let currentY = addSolidBox(cx, cz, 42, 42, 0, 0.42, trimMat, false);

      // Height archetypes: 0 = low warehouse/brownstone, 1 = mid-rise, 2 = supertall skyscraper
      const archetypeRoll = rand();
      const isGlass = rand() > 0.38;
      const buildingMat = isGlass ? glassTowerMat : stoneVariants[Math.floor(rand2() * 3)];

      let tiers;
      let baseMinH;
      let baseRangeH;
      if (archetypeRoll < 0.28) {
        // Low-rise Gotham block (16m - 34m)
        tiers = 1 + Math.floor(rand() * 2);
        baseMinH = 14;
        baseRangeH = 14;
      } else if (archetypeRoll < 0.72) {
        // Mid-rise tower (42m - 88m)
        tiers = 2 + Math.floor(rand() * 2);
        baseMinH = 22;
        baseRangeH = 24;
      } else {
        // Supertall Gotham skyscraper (95m - 165m)
        tiers = 3 + Math.floor(rand() * 2);
        baseMinH = 30;
        baseRangeH = 32;
      }

      let width = 24 + Math.floor(rand() * 12);
      let depth = 24 + Math.floor(rand() * 12);

      for (let t = 0; t < tiers; t++) {
        const tierH = baseMinH + rand() * baseRangeH;
        if (t === 0) shopBlocks.push({ cx, cz, w: width, d: depth, y0: currentY, h: tierH });
        currentY = addSolidBox(cx, cz, width, depth, currentY, tierH, buildingMat, true);
        width = Math.max(9, width - (4 + Math.floor(rand() * 3)));
        depth = Math.max(9, depth - (4 + Math.floor(rand() * 3)));
      }

      if (archetypeRoll < 0.28) billboards.push({ cx, cz, w: width, d: depth, topY: currentY });

      // Penthouse / spire crown
      const crownY = addSolidBox(
        cx,
        cz,
        Math.max(5.5, width - 2.5),
        Math.max(5.5, depth - 2.5),
        currentY,
        2.6 + rand() * 3.5,
        copperMat,
        true,
        true
      );
      addRooftopGargoyle(cx, cz + Math.max(2.6, depth * 0.34), crownY);
    }
  }

  const street = buildStreetLife(scene, { blocks: shopBlocks, billboards, blockSpacing, envMap, colliders });
  buildRoofProps();

  // Street patrol guards across expanded avenues
  const patrols = [];
  const guardBodyMat = new THREE.MeshStandardMaterial({ color: 0x394359, roughness: 0.6 });
  const guardVisorMat = new THREE.MeshBasicMaterial({ color: 0xff5a5f });

  for (let i = -4; i <= 4; i++) {
    const group = new THREE.Group();
    const startX = i * blockSpacing + 12;
    const startZ = (i % 2 === 0 ? 1 : -1) * 25;
    group.position.set(startX, 0.42, startZ);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.75, 0.42), guardBodyMat);
    body.position.y = 0.875;
    group.add(body);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.46), guardVisorMat);
    visor.position.set(0, 1.52, 0.02);
    group.add(visor);

    scene.add(group);
    patrols.push({
      mesh: group,
      minX: startX - 12,
      maxX: startX + 12,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 2.9,
      stunTimer: 0,
      blindTimer: 0
    });
  }

  // Traffic (moving cars on every street) comes from streetLife.js
  const cars = street.cars;

  return { colliders, roofPerches, patrols, cars };
}