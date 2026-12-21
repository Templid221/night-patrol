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

// Procedural building facades: gothic pointed and round arches, brick with stone lintels, curtain-wall glass.
// Each style also makes a 'glow map' so only the lit windows light up at night.
// Procedural Gotham facade textures (shared by the game and by this preview test)
function createFacadeTextures(rand, style = 'glass') {
  const visualRand = createSeededRandom(({ glass: 1049, brick: 2309, limestone: 4093, darkstone: 5101 })[style]);
  const S = {
    glass:     { wall: '#10151f', frame: '#222c3f', shape: 'flat',  brick: false, rough: 200, glassRough: 14, curtain: true },
    brick:     { wall: '#4a2a22', frame: '#c2b9a6', shape: 'flat',  brick: true,  rough: 235, glassRough: 38 },
    limestone: { wall: '#716f69', frame: '#b0ab9b', shape: 'point', brick: false, rough: 225, glassRough: 38 },
    darkstone: { wall: '#272d3c', frame: '#566079', shape: 'round', brick: false, rough: 225, glassRough: 38 }
  }[style];
  const SIZE = 1024, N = 8, C = SIZE / N;                       // an 8 x 8 grid of windows, 128 px each
  const mk = () => { const c = document.createElement('canvas'); c.width = SIZE; c.height = SIZE; return [c, c.getContext('2d')]; };
  const [colorCanvas, ctx] = mk(), [roughCanvas, rCtx] = mk(), [emiCanvas, eCtx] = mk();
  const grey = (v) => `rgb(${v},${v},${v})`;
  ctx.fillStyle = S.wall; ctx.fillRect(0, 0, SIZE, SIZE);
  rCtx.fillStyle = grey(S.rough); rCtx.fillRect(0, 0, SIZE, SIZE);
  eCtx.fillStyle = '#000'; eCtx.fillRect(0, 0, SIZE, SIZE);

  if (S.brick) {                                                  // individual bricks, slightly different in colour
    for (let y = 0; y < SIZE; y += 16) {
      for (let x = (y / 16) % 2 ? -16 : 0; x < SIZE; x += 32) {
        ctx.fillStyle = `rgb(${72 + (Math.random() * 34 | 0)}, ${38 + (Math.random() * 20 | 0)}, ${30 + (Math.random() * 14 | 0)})`;
        ctx.fillRect(x + 2, y + 2, 28, 12);
      }
    }
  }

  // outline of a window opening: flat, round-arched or pointed (gothic)
  function path(c, x0, y0, x1, y1, shape) {
    const cx = (x0 + x1) / 2, w = x1 - x0;
    c.beginPath(); c.moveTo(x0, y1);
    if (shape === 'flat') { c.lineTo(x0, y0); c.lineTo(x1, y0); }
    else if (shape === 'round') { c.lineTo(x0, y0 + w / 2); c.arc(cx, y0 + w / 2, w / 2, Math.PI, 0); }
    else { c.lineTo(x0, y0 + w * 0.75); c.quadraticCurveTo(x0, y0 + w * 0.2, cx, y0); c.quadraticCurveTo(x1, y0 + w * 0.2, x1, y0 + w * 0.75); }
    c.lineTo(x1, y1); c.closePath();
  }

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const ox = c * C, oy = r * C, roll = rand();
      const curtain = S.curtain;
      const x0 = ox + (curtain ? 6 : 38), x1 = ox + (curtain ? 122 : 90);
      const y0 = oy + (curtain ? 10 : 16), y1 = oy + (curtain ? 104 : 112);
      const shape = S.shape;

      if (!curtain) {                                             // stone surround, lintel and sill
        ctx.fillStyle = S.frame;
        path(ctx, x0 - 7, y0 - 7, x1 + 7, y1, shape); ctx.fill();
        ctx.fillRect(x0 - 11, y1, x1 - x0 + 22, 8);
        ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(x0 - 11, y1 + 8, x1 - x0 + 22, 3);
        if (style === 'brick') { ctx.fillStyle = S.frame; ctx.fillRect(x0 - 12, y0 - 16, x1 - x0 + 24, 10); }
        rCtx.fillStyle = grey(150); path(rCtx, x0 - 7, y0 - 7, x1 + 7, y1, shape); rCtx.fill();
      }

      const lit = roll < 0.13 ? ['#ffe2a0', '#ffb25c'] : roll < 0.18 ? ['#bfe6ff', '#5aa0d8'] : roll < 0.22 ? ['#a8763a', '#6b4420'] : null;
      const darkGlass = [
        ['#080d17', '#111d30'], ['#0b1422', '#182940'], ['#101725', '#202b3b'],
        ['#09121d', '#1a2c43'], ['#111a29', '#26354a'], ['#070c15', '#142238']
      ];
      const unlit = darkGlass[Math.floor(visualRand() * darkGlass.length)];
      const g = ctx.createLinearGradient(x0, y0, x1, y1); const cols = lit || unlit; g.addColorStop(0, cols[0]); g.addColorStop(1, cols[1]);

      ctx.save(); path(ctx, x0, y0, x1, y1, shape); ctx.clip();
      ctx.fillStyle = g; ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      if (lit) {
        if (Math.random() < 0.7) { ctx.fillStyle = 'rgba(80,30,20,0.5)'; ctx.fillRect(x0, y0, 9, y1 - y0); ctx.fillRect(x1 - 9, y0, 9, y1 - y0); }   // curtains
        if (Math.random() < 0.25) { ctx.fillStyle = 'rgba(30,15,8,0.45)'; for (let y = y0; y < y0 + (y1 - y0) * 0.45; y += 7) ctx.fillRect(x0, y, x1 - x0, 3); }   // blinds
        if (Math.random() < 0.08) { ctx.fillStyle = 'rgba(20,10,6,0.85)'; const mx = (x0 + x1) / 2; ctx.beginPath(); ctx.arc(mx, y1 - 34, 7, 0, 7); ctx.fill(); ctx.fillRect(mx - 9, y1 - 26, 18, 26); }   // someone at the window
      } else {
        // Layered, soft skyline reflections; the angle and strength vary from pane to pane.
        const shine = 0.07 + visualRand() * 0.13;
        const offset = 12 + visualRand() * 42;
        ctx.fillStyle = `rgba(165,205,245,${shine})`;
        ctx.beginPath(); ctx.moveTo(x0 + offset, y1); ctx.lineTo(x0 + offset + 20, y0); ctx.lineTo(x0 + offset + 37, y0); ctx.lineTo(x0 + offset + 17, y1); ctx.fill();
        ctx.fillStyle = `rgba(56,232,255,${0.025 + visualRand() * 0.045})`;
        ctx.fillRect(x0 + 5 + visualRand() * Math.max(1, (x1 - x0) * 0.45), y0, 2 + visualRand() * 5, y1 - y0);
        ctx.fillStyle = 'rgba(210,225,255,0.08)';
        ctx.fillRect(x0 + 4, y0 + (y1 - y0) * (0.18 + visualRand() * 0.5), x1 - x0 - 8, 1 + visualRand() * 2);
      }
      ctx.restore();

      if (lit) {                                                  // the glow map only has the lit windows
        const eg = eCtx.createLinearGradient(0, y0, 0, y1); eg.addColorStop(0, lit[0]); eg.addColorStop(1, lit[1]);
        eCtx.save(); path(eCtx, x0, y0, x1, y1, shape); eCtx.clip(); eCtx.fillStyle = eg; eCtx.fillRect(x0, y0, x1 - x0, y1 - y0);
        eCtx.fillStyle = 'rgba(0,0,0,0.55)'; eCtx.fillRect(x0, y0, 9, y1 - y0); eCtx.fillRect(x1 - 9, y0, 9, y1 - y0); eCtx.restore();
      }
      rCtx.fillStyle = grey(lit ? S.glassRough + 20 : 8 + Math.floor(visualRand() * 25)); path(rCtx, x0, y0, x1, y1, shape); rCtx.fill();

      // window bars: a vertical bar and a transom (curtain walls get two vertical bars)
      ctx.fillStyle = curtain ? S.frame : '#0a0d14'; eCtx.fillStyle = '#000';
      const bars = curtain ? [x0 + (x1 - x0) / 3, x0 + 2 * (x1 - x0) / 3] : [(x0 + x1) / 2];
      bars.forEach((bx) => { ctx.fillRect(bx - 2, y0, 4, y1 - y0); eCtx.fillRect(bx - 2, y0, 4, y1 - y0); });
      if (!curtain) { const ty = y0 + (y1 - y0) * 0.36; ctx.fillRect(x0, ty, x1 - x0, 4); eCtx.fillRect(x0, ty, x1 - x0, 4); }
      if (curtain) { ctx.fillStyle = '#0c1018'; ctx.fillRect(ox, oy + 104, C, 24); }          // spandrel panel under each glass window
    }
    if (!S.curtain && r % 4 === 3) {                              // stone band every few floors
      ctx.fillStyle = S.frame; ctx.fillRect(0, (r + 1) * C - 6, SIZE, 6);
      ctx.fillStyle = 'rgba(0,0,0,0.3)'; ctx.fillRect(0, (r + 1) * C, SIZE, 3);
    }
  }
  if (style === 'glass') for (let k = 0; k < 176 - N * N; k++) rand();   // keeps the rest of the city layout identical

  const tex = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (srgb) t.encoding = THREE.sRGBEncoding; return t; };
  return { map: tex(colorCanvas, true), roughnessMap: tex(roughCanvas, false), emissiveMap: tex(emiCanvas, true) };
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
  scene.fog = new THREE.FogExp2(0x0b1226, 0.0017);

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
  const streetMesh = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), streetMat);
  streetMesh.rotation.x = -Math.PI / 2;
  streetMesh.position.y = 0;
  scene.add(streetMesh);

  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(-1300, -5, -1300),
      new THREE.Vector3(1300, 0, 1300)
    )
  );

  const { map: facadeMap, roughnessMap: facadeRough, emissiveMap: facadeEmi } = createFacadeTextures(rand);

  const glassTowerMat = new THREE.MeshStandardMaterial({
    map: facadeMap,
    roughnessMap: facadeRough,
    emissive: 0xffffff,
    emissiveMap: facadeEmi,
    emissiveIntensity: 1.1,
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
      emissive: 0xffffff,
      emissiveMap: tex.emissiveMap,
      emissiveIntensity: 0.9,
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

  const sidewalkMat = new THREE.MeshStandardMaterial({ color: 0x777b84, roughness: 0.94, metalness: 0.02 });
  const sidewalkJointMat = new THREE.MeshStandardMaterial({ color: 0x4b505b, roughness: 1 });
  const curbMat = new THREE.MeshStandardMaterial({ color: 0x9699a0, roughness: 0.88 });
  const sidewalkJointGeo = new THREE.BoxGeometry(0.055, 0.012, 39.5);
  const sidewalkJointInstances = [];
  const curbInstances = [];
  const _sidewalkQuat = new THREE.Quaternion();
  const _sidewalkScale = new THREE.Vector3(1, 1, 1);
  const _sidewalkPos = new THREE.Vector3();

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
    const rows = Math.max(1, Math.round(h / 3.6)) / 8;
    const colsW = Math.max(1, Math.round(w / 3.4)) / 8;
    const colsD = Math.max(1, Math.round(d / 3.4)) / 8;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);                // BoxGeometry order: +x, -x, +y, -y, +z, -z
      uv.setXY(i, uv.getX(i) * (face < 2 ? colsD : colsW), uv.getY(i) * rows);
    }
  }

  // The outer ring of the city is built 'lite' (no collar, deck or rooftop props) so a much wider city stays smooth.
  let lite = false;

  // Zero-Z-fighting solid building tier with separated roof cap & cornice trim
  function addSolidBox(cx, cz, w, d, y0, h, mat, addRoofCap = false, isTop = false) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const facade = mat.userData && mat.userData.facade;
    if (facade) scaleFacadeUV(geo, w, d, h);
    const material = lite && facade ? [mat, mat, roofDeckMat, roofDeckMat, mat, mat] : mat;   // dark roof, not a window texture
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(cx, y0 + h / 2, cz);
    scene.add(mesh);

    let topY = y0 + h;

    if (addRoofCap && !lite) {
      // Cornice collar sits strictly below topY so it never shares the top face
      const collarH = 0.55;
      const collar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.65, collarH, d + 0.65), trimMat);
      collar.position.set(cx, topY - collarH / 2 - 0.05, cz);
      scene.add(collar);

      // Dedicated solid roof deck slab sitting cleanly ON TOP of the tower
      const deckH = 0.22;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w - 0.15, deckH, d - 0.15), roofDeckMat);
      deck.position.set(cx, topY + deckH / 2, cz);
      scene.add(deck);

      topY += deckH;
      decorateRoof(cx, cz, w, d, topY, isTop);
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
  let ctY = addSolidBox(0, 0, 28, 28, 0, 75, gothicStoneMat, true);
  ctY = addSolidBox(0, 0, 22, 22, ctY, 62, glassTowerMat, true);
  ctY = addSolidBox(0, 0, 15, 15, ctY, 48, gothicStoneMat, true, true);
  addRooftopGargoyle(0, 8, ctY);

  // A wide Gotham: a detailed core (-5..5) and a simpler outer ring out to +/-8, with much taller towers
  const shopBlocks = [{ cx: 0, cz: 0, w: 28, d: 28, y0: 0, h: 75 }];   // ground floors that get shops and signs
  const billboards = [];
  const blockSpacing = 58;

  function buildBlock(gx, gz, R) {
    const cx = gx * blockSpacing;
    const cz = gz * blockSpacing;

    // Raised sidewalk apron around every building block, with joints and a curb at the road edge.
    let currentY = addSolidBox(cx, cz, 42, 42, 0, 0.42, sidewalkMat, false);
    const jointY = currentY + 0.008;
    for (let p = -19.5; p <= 19.5; p += 3.25) {
      _sidewalkPos.set(cx + p, jointY, cz); _sidewalkQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0);
      sidewalkJointInstances.push(new THREE.Matrix4().compose(_sidewalkPos.clone(), _sidewalkQuat.clone(), _sidewalkScale));
      _sidewalkPos.set(cx, jointY, cz + p); _sidewalkQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
      sidewalkJointInstances.push(new THREE.Matrix4().compose(_sidewalkPos.clone(), _sidewalkQuat.clone(), _sidewalkScale));
    }
    const curbH = 0.12;
    [
      [42, curbH, 0.22, cx, currentY + curbH / 2, cz - 20.9],
      [42, curbH, 0.22, cx, currentY + curbH / 2, cz + 20.9],
      [0.22, curbH, 42, cx - 20.9, currentY + curbH / 2, cz],
      [0.22, curbH, 42, cx + 20.9, currentY + curbH / 2, cz]
    ].forEach(([w, h, d, x, y, z]) => curbInstances.push({ w, h, d, x, y, z }));

    // Height archetypes: 0 = low brownstone block, 1 = mid-rise, 2 = supertall skyscraper
    const archetypeRoll = R();
    const isGlass = R() > 0.38;
    const buildingMat = isGlass ? glassTowerMat : stoneVariants[Math.floor(rand2() * 3)];

    let tiers;
    let baseMinH;
    let baseRangeH;
    if (archetypeRoll < 0.28) {
      // Low-rise block: one or two tiers of 21 m - 42 m
      tiers = 1 + Math.floor(R() * 2);
      baseMinH = 21;
      baseRangeH = 21;
    } else if (archetypeRoll < 0.72) {
      // Mid-rise tower: two or three tiers of 33 m - 69 m (about 65 m - 205 m)
      tiers = 2 + Math.floor(R() * 2);
      baseMinH = 33;
      baseRangeH = 36;
    } else {
      // Supertall skyscraper: three or four tiers of 45 m - 93 m (about 135 m - 370 m)
      tiers = 3 + Math.floor(R() * 2);
      baseMinH = 45;
      baseRangeH = 48;
    }

    let width = 24 + Math.floor(R() * 12);
    let depth = 24 + Math.floor(R() * 12);

    for (let t = 0; t < tiers; t++) {
      const tierH = baseMinH + R() * baseRangeH;
      if (!lite && t === 0) shopBlocks.push({ cx, cz, w: width, d: depth, y0: currentY, h: tierH });
      currentY = addSolidBox(cx, cz, width, depth, currentY, tierH, buildingMat, true);
      width = Math.max(9, width - (4 + Math.floor(R() * 3)));
      depth = Math.max(9, depth - (4 + Math.floor(R() * 3)));
    }

    if (!lite && archetypeRoll < 0.28) billboards.push({ cx, cz, w: width, d: depth, topY: currentY });

    // Penthouse / spire crown
    const crownY = addSolidBox(
      cx,
      cz,
      Math.max(5.5, width - 2.5),
      Math.max(5.5, depth - 2.5),
      currentY,
      2.6 + R() * 3.5,
      copperMat,
      true,
      true
    );
    if (!lite) addRooftopGargoyle(cx, cz + Math.max(2.6, depth * 0.34), crownY);
  }

  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -5; gz <= 5; gz++) {
      if (gx !== 0 || gz !== 0) buildBlock(gx, gz, rand);       // the original core keeps its layout
    }
  }
  lite = true;
  const rand3 = createSeededRandom(555);
  for (let gx = -8; gx <= 8; gx++) {
    for (let gz = -8; gz <= 8; gz++) {
      if (Math.max(Math.abs(gx), Math.abs(gz)) > 5) buildBlock(gx, gz, rand3);
    }
  }
  lite = false;

  const jointMesh = new THREE.InstancedMesh(sidewalkJointGeo, sidewalkJointMat, sidewalkJointInstances.length);
  sidewalkJointInstances.forEach((matrix, i) => jointMesh.setMatrixAt(i, matrix));
  jointMesh.instanceMatrix.needsUpdate = true;
  scene.add(jointMesh);
  const curbGeo = new THREE.BoxGeometry(1, 1, 1);
  const curbMesh = new THREE.InstancedMesh(curbGeo, curbMat, curbInstances.length);
  curbInstances.forEach((c, i) => {
    _sidewalkPos.set(c.x, c.y, c.z); _sidewalkQuat.identity(); _sidewalkScale.set(c.w, c.h, c.d);
    curbMesh.setMatrixAt(i, new THREE.Matrix4().compose(_sidewalkPos, _sidewalkQuat, _sidewalkScale));
  });
  curbMesh.instanceMatrix.needsUpdate = true;
  scene.add(curbMesh);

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

  return { colliders, roofPerches, patrols, cars, updatePedestrians: street.updatePedestrians, spawnY: ctY + 2 };
}
