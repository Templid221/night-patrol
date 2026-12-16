function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createFacadeTexture(rand) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#182032';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  for (let i = 0; i < 650; i++) {
    const x = rand() * canvas.width;
    const y = rand() * canvas.height;
    const w = 2 + rand() * 8;
    const h = 1 + rand() * 3;
    ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.18)';
    ctx.fillRect(x, y, w, h);
  }

  const cols = 8;
  const rows = 20;
  const padX = 18;
  const padY = 18;
  const cellW = (canvas.width - padX * 2) / cols;
  const cellH = (canvas.height - padY * 2) / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = padX + c * cellW + 4;
      const wy = padY + r * cellH + 4;
      const ww = cellW - 8;
      const wh = cellH - 8;
      const roll = rand();
      if (roll < 0.14) {
        ctx.fillStyle = '#ffd27d';
      } else if (roll < 0.22) {
        ctx.fillStyle = '#4ad8ff';
      } else {
        ctx.fillStyle = '#0b101d';
      }
      ctx.fillRect(wx, wy, ww, wh);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.encoding = THREE.sRGBEncoding;
  return tex;
}

export function buildGothamCity(scene) {
  const rand = createSeededRandom(2026);
  const colliders = [];
  const roofPerches = [];

  scene.background = new THREE.Color(0x070a18);
  scene.fog = new THREE.FogExp2(0x0c1226, 0.0032);

  scene.add(new THREE.HemisphereLight(0x7c98d8, 0x181326, 0.95));

  const moonLight = new THREE.DirectionalLight(0xc9daff, 1.45);
  moonLight.position.set(-90, 140, 75);
  scene.add(moonLight);

  const rimLight = new THREE.DirectionalLight(0x28d8ff, 0.45);
  rimLight.position.set(110, 60, -85);
  scene.add(rimLight);

  const streetMat = new THREE.MeshStandardMaterial({
    color: 0x121622,
    roughness: 0.45,
    metalness: 0.35
  });
  const streetMesh = new THREE.Mesh(new THREE.PlaneGeometry(1100, 1100), streetMat);
  streetMesh.rotation.x = -Math.PI / 2;
  streetMesh.position.y = 0;
  scene.add(streetMesh);

  colliders.push(
    new THREE.Box3(
      new THREE.Vector3(-550, -5, -550),
      new THREE.Vector3(550, 0, 550)
    )
  );

  const baseTexture = createFacadeTexture(rand);
  const stoneMat = new THREE.MeshStandardMaterial({
    map: baseTexture,
    roughness: 0.68,
    metalness: 0.22
  });
  const ledgeMat = new THREE.MeshStandardMaterial({
    color: 0x2c364b,
    roughness: 0.45,
    metalness: 0.65
  });
  const goldAccentMat = new THREE.MeshStandardMaterial({
    color: 0xd9a738,
    roughness: 0.35,
    metalness: 0.72
  });
  const gargoyleMat = new THREE.MeshStandardMaterial({
    color: 0x3a465e,
    roughness: 0.55,
    metalness: 0.5
  });

  function addSolidBox(cx, cz, w, d, y0, h, mat, addLedge = false) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(cx, y0 + h / 2, cz);
    scene.add(mesh);

    if (addLedge) {
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.5, d + 0.7), ledgeMat);
      ledge.position.set(cx, y0 + h - 0.25, cz);
      scene.add(ledge);
    }

    colliders.push(
      new THREE.Box3(
        new THREE.Vector3(cx - w / 2, y0, cz - d / 2),
        new THREE.Vector3(cx + w / 2, y0 + h, cz + d / 2)
      )
    );
  }

  function addRooftopGargoyle(cx, cz, roofY) {
    const perch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.4, 2.2), gargoyleMat);
    perch.position.set(cx, roofY + 0.7, cz);
    scene.add(perch);

    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 4), goldAccentMat);
    wing.position.set(cx, roofY + 1.8, cz);
    wing.rotation.x = 0.4;
    scene.add(wing);

    roofPerches.push(new THREE.Vector3(cx, roofY + 1.6, cz));
  }

  // Central Gotham Clock Tower
  addSolidBox(0, 0, 26, 26, 0, 22, stoneMat, true);
  addSolidBox(0, 0, 20, 20, 22, 16, stoneMat, true);
  addSolidBox(0, 0, 14, 14, 38, 12, goldAccentMat, true);
  addRooftopGargoyle(0, 7.5, 50);

  const blockSpacing = 56;
  for (let gx = -3; gx <= 3; gx++) {
    for (let gz = -3; gz <= 3; gz++) {
      if (gx === 0 && gz === 0) continue;
      const cx = gx * blockSpacing;
      const cz = gz * blockSpacing;

      addSolidBox(cx, cz, 40, 40, 0, 0.4, ledgeMat, false);

      const tiers = 2 + Math.floor(rand() * 3);
      let currentY = 0.4;
      let width = 24 + Math.floor(rand() * 10);
      let depth = 24 + Math.floor(rand() * 10);

      for (let t = 0; t < tiers; t++) {
        const tierH = 14 + rand() * 22;
        addSolidBox(cx, cz, width, depth, currentY, tierH, stoneMat, true);
        currentY += tierH;
        width = Math.max(8, width - 5);
        depth = Math.max(8, depth - 5);
      }

      addSolidBox(cx, cz, Math.max(5, width - 2), Math.max(5, depth - 2), currentY, 2.2, goldAccentMat, false);
      addRooftopGargoyle(cx, cz + Math.max(2.5, depth * 0.35), currentY + 2.2);
    }
  }

  // Street patrol guards along sidewalks (z = 24 and x = 24)
  const patrols = [];
  const guardBodyMat = new THREE.MeshStandardMaterial({ color: 0x394359, roughness: 0.6 });
  const guardVisorMat = new THREE.MeshBasicMaterial({ color: 0xff5a5f });

  for (let i = -2; i <= 2; i++) {
    const group = new THREE.Group();
    const startX = i * blockSpacing + 12;
    const startZ = 24;
    group.position.set(startX, 0.4, startZ);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.75, 0.42), guardBodyMat);
    body.position.y = 0.875;
    group.add(body);

    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.14, 0.46), guardVisorMat);
    visor.position.set(0, 1.52, 0.02);
    group.add(visor);

    scene.add(group);
    patrols.push({
      mesh: group,
      minX: startX - 10,
      maxX: startX + 10,
      dir: i % 2 === 0 ? 1 : -1,
      speed: 2.8,
      stunTimer: 0,
      blindTimer: 0
    });
  }

  // Moving street cars along East-West and North-South avenues
  const cars = [];
  const carBodyMat = new THREE.MeshStandardMaterial({ color: 0x1d2638, roughness: 0.3, metalness: 0.7 });
  const headlightMat = new THREE.MeshBasicMaterial({ color: 0xfff1b8 });

  for (let lane = -2; lane <= 2; lane++) {
    // East-West car
    const ewCar = new THREE.Group();
    const ewZ = lane * blockSpacing + 25.5;
    const ewX = -160 + (lane + 2) * 65;
    ewCar.position.set(ewX, 0, ewZ);

    const hullEW = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.35, 2.0), carBodyMat);
    hullEW.position.y = 0.75;
    ewCar.add(hullEW);

    const lightR = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.22, 0.36), headlightMat);
    lightR.position.set(2.12, 0.72, 0.65);
    const lightL = lightR.clone();
    lightL.position.z = -0.65;
    ewCar.add(lightR, lightL);

    scene.add(ewCar);
    cars.push({
      mesh: ewCar,
      axis: 'x',
      dir: 1,
      speed: 14 + Math.abs(lane) * 2,
      minBound: -195,
      maxBound: 195,
      halfW: 2.1,
      halfD: 1.0,
      height: 1.45
    });
  }

  return { colliders, roofPerches, patrols, cars };
}