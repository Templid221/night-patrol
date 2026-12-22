import { buildStreetLife } from './streetLife.js?v=bridge-traffic-18';
import { buildHarborTraffic } from './harborTraffic.js?v=bridge-traffic-18';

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
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d');

    const grad = ctx.createLinearGradient(0, 0, 0, 256);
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
    ctx.fillRect(0, 0, 256, 256);

    // Horizon city light speckles
    if (f !== 2 && f !== 3) {
      for (let i = 0; i < 90; i++) {
        ctx.fillStyle = i % 3 === 0 ? 'rgba(56,232,255,0.75)' : 'rgba(255,210,125,0.75)';
        ctx.fillRect((i * 73) % 256, 130 + ((i * 41) % 84), 2, 2);
      }
      // Layered, backlit skyline silhouettes provide broad shapes for glass to reflect.
      let x = 0;
      while (x < 256) {
        const w = 12 + ((x * 13 + f * 7) % 25);
        const h = 24 + ((x * 17 + f * 19) % 72);
        ctx.fillStyle = `rgba(3,7,16,${0.68 + (x % 3) * 0.08})`;
        ctx.fillRect(x, 213 - h, w, h + 43);
        if ((x + f) % 3 === 0) {
          ctx.fillStyle = 'rgba(68,202,255,0.38)';
          for (let wy = 224 - h; wy < 210; wy += 9) {
            if ((wy + x) % 4 !== 0) ctx.fillRect(x + 4, wy, 2, 3);
            if ((wy + x) % 5 === 0) ctx.fillRect(x + w - 6, wy + 2, 2, 3);
          }
        }
        x += w + 2;
      }
      const glow = ctx.createLinearGradient(0, 150, 0, 225);
      glow.addColorStop(0, 'rgba(45,180,255,0)'); glow.addColorStop(0.65, 'rgba(45,180,255,0.13)'); glow.addColorStop(1, 'rgba(255,151,74,0.12)');
      ctx.fillStyle = glow; ctx.fillRect(0, 150, 256, 80);
    }
    faces.push(canvas);
  }
  const cubeTex = new THREE.CubeTexture(faces);
  cubeTex.encoding = THREE.sRGBEncoding;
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
        ctx.fillStyle = `rgb(${72 + (rand() * 34 | 0)}, ${38 + (rand() * 20 | 0)}, ${30 + (rand() * 14 | 0)})`;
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
        if (rand() < 0.7) { ctx.fillStyle = 'rgba(80,30,20,0.5)'; ctx.fillRect(x0, y0, 9, y1 - y0); ctx.fillRect(x1 - 9, y0, 9, y1 - y0); }   // curtains
        if (rand() < 0.25) { ctx.fillStyle = 'rgba(30,15,8,0.45)'; for (let y = y0; y < y0 + (y1 - y0) * 0.45; y += 7) ctx.fillRect(x0, y, x1 - x0, 3); }   // blinds
        if (rand() < 0.08) { ctx.fillStyle = 'rgba(20,10,6,0.85)'; const mx = (x0 + x1) / 2; ctx.beginPath(); ctx.arc(mx, y1 - 34, 7, 0, 7); ctx.fill(); ctx.fillRect(mx - 9, y1 - 26, 18, 26); }   // someone at the window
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

// The island extends past the last city block, leaving room for a continuous
// waterfront promenade. Water shares the city's fog so its horizon is seamless.
function buildGothamHarbor(scene, islandHalf, waterLevel) {
  const uniforms = THREE.UniformsUtils.merge([
    THREE.UniformsLib.fog,
    {
      time: { value: 0 },
      shoreline: { value: islandHalf }
    }
  ]);

  const waterMaterial = new THREE.ShaderMaterial({
    fog: true,
    uniforms,
    vertexShader: `
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: `
      uniform float time;
      uniform float shoreline;
      varying vec3 vWorld;
      #include <fog_pars_fragment>

      void main() {
        vec2 p = vWorld.xz;
        float waveA = dot(p, vec2(0.13, 0.19)) - time * 0.85;
        float waveB = dot(p, vec2(-0.27, 0.11)) + time * 0.62;
        float waveC = dot(p, vec2(0.64, 0.49)) - time * 1.48;
        float ripple = sin(waveA) * 0.55 + sin(waveB) * 0.28 + sin(waveC) * 0.17;
        vec2 slope = cos(waveA) * vec2(0.13, 0.19) * 0.38
                   + cos(waveB) * vec2(-0.27, 0.11) * 0.23
                   + cos(waveC) * vec2(0.64, 0.49) * 0.09;
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 viewDir = normalize(cameraPosition - vWorld);
        float fresnel = 0.025 + 0.75 * pow(1.0 - max(dot(normal, viewDir), 0.0), 4.0);

        vec3 deepWater = vec3(0.025, 0.088, 0.139);
        vec3 skyColor = vec3(0.088, 0.168, 0.255);
        vec3 color = mix(deepWater, skyColor, fresnel);
        color += vec3(0.014, 0.034, 0.048) * ripple;

        // Soft moon glitter across the wind-driven wave normals.
        vec3 moonDir = normalize(vec3(-0.52, 0.73, 0.40));
        float highlight = pow(max(dot(reflect(-moonDir, normal), viewDir), 0.0), 38.0);
        color += vec3(0.38, 0.52, 0.76) * highlight;

        // The closest quay creates broken streaks of blue and sodium light.
        float shoreDistance = max(abs(p.x), abs(p.y)) - shoreline;
        float alongShore = abs(p.x) > abs(p.y) ? p.y : p.x;
        float reflectedLight = pow(0.5 + 0.5 * sin(alongShore * 0.19 + ripple * 1.8), 12.0);
        float shoreGlow = exp(-min(abs(shoreDistance), abs(260.0 - shoreDistance)) / 50.0);
        vec3 lightColor = mix(vec3(0.055, 0.16, 0.25), vec3(0.29, 0.125, 0.035),
                              step(0.0, sin(alongShore * 0.051)));
        color += lightColor * reflectedLight * shoreGlow * (0.58 + fresnel * 0.8);

        // A thin moving line of disturbed water against the retaining walls.
        float wash = exp(-max(shoreDistance, 0.0) * 0.46)
                   * (0.5 + 0.5 * sin(shoreDistance * 1.7 + ripple * 2.0 - time * 0.8));
        color += vec3(0.040, 0.055, 0.064) * wash;

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <encodings_fragment>
        #include <fog_fragment>
      }
    `
  });

  const water = new THREE.Mesh(new THREE.PlaneGeometry(7200, 7200), waterMaterial);
  water.name = 'Gotham Harbor';
  water.rotation.x = -Math.PI / 2;
  water.position.y = waterLevel;
  scene.add(water);

  const seawall = new THREE.MeshStandardMaterial({ color: 0x353d48, metalness: 0.1, roughness: 0.88 });
  const walkway = new THREE.MeshStandardMaterial({ color: 0x56616b, roughness: 0.84 });
  const cap = new THREE.MeshStandardMaterial({ color: 0x787f86, roughness: 0.79 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x202934, metalness: 0.62, roughness: 0.48 });
  const unit = new THREE.BoxGeometry(1, 1, 1);

  function box(x, y, z, w, h, d, material) {
    const mesh = new THREE.Mesh(unit, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    scene.add(mesh);
  }

  // Four continuous quay walls, a paved waterfront, and low coping stones.
  const span = islandHalf * 2;
  const walkwayWidth = 12;
  for (const side of [-1, 1]) {
    const edge = side * (islandHalf - 0.5);
    box(0, -3.65, edge, span, 7.3, 1, seawall);
    box(edge, -3.65, 0, 1, 7.3, span, seawall);
    box(0, 0.025, side * (islandHalf - walkwayWidth / 2), span, 0.05, walkwayWidth, walkway);
    box(side * (islandHalf - walkwayWidth / 2), 0.025, 0, walkwayWidth, 0.05, span - walkwayWidth * 2, walkway);
    box(0, 0.16, edge, span, 0.32, 1, cap);
    box(edge, 0.16, 0, 1, 0.32, span - 2, cap);
  }

  // Instanced mooring bollards give the edge a human scale from the street.
  const bollardCount = Math.floor((span - 16) / 18) + 1;
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.17, 0.24, 0.75, 8), metal, bollardCount * 4);
  const heads = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.26, 0.26, 0.12, 8), metal, bollardCount * 4);
  const matrix = new THREE.Matrix4();
  let index = 0;
  for (const side of [-1, 1]) {
    for (let i = 0; i < bollardCount; i++) {
      const along = -islandHalf + 8 + i * 18;
      const edge = side * (islandHalf - 2.1);
      for (const [x, z] of [[along, edge], [edge, along]]) {
        posts.setMatrixAt(index, matrix.makeTranslation(x, 0.425, z));
        heads.setMatrixAt(index, matrix.makeTranslation(x, 0.86, z));
        index++;
      }
    }
  }
  posts.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  scene.add(posts, heads);

  return function updateHarbor(dt) {
    uniforms.time.value += dt;
  };
}

export function buildGothamCity(scene) {
  const rand = createSeededRandom(4099);
  const colliders = [];
  const roofPerches = [];
  const blockSpacing = 58;
  const outerGridRadius = 16;
  const islandHalf = (outerGridRadius + 0.5) * blockSpacing + 10;
  const waterLevel = -1.8;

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
  scene.fog = new THREE.FogExp2(0x0b172b, 0.00055);

  scene.add(new THREE.HemisphereLight(0x88a6e8, 0x161224, 1.0));

  const moonLight = new THREE.DirectionalLight(0xd4e2ff, 1.55);
  moonLight.position.set(-140, 220, 110);
  scene.add(moonLight);

  const cityBounceLight = new THREE.DirectionalLight(0x38e8ff, 0.55);
  cityBounceLight.position.set(160, 80, -130);
  scene.add(cityBounceLight);

  // Gotham ends at the quay, with harbor water beyond it.
  const streetMat = new THREE.MeshStandardMaterial({
    color: 0x0f131f,
    roughness: 0.2,
    metalness: 0.58,
    envMap,
    envMapIntensity: 0.6
  });
  const streetMesh = new THREE.Mesh(new THREE.PlaneGeometry(islandHalf * 2, islandHalf * 2), streetMat);
  streetMesh.rotation.x = -Math.PI / 2;
  streetMesh.position.y = 0;
  scene.add(streetMesh);

  const islandGround = new THREE.Box3(
    new THREE.Vector3(-islandHalf, -5, -islandHalf),
    new THREE.Vector3(islandHalf, 0, islandHalf)
  );
  islandGround.noGrapple = true;
  colliders.push(islandGround);
  const updateWater = buildGothamHarbor(scene, islandHalf, waterLevel);
  const { updateVessels, bridgeRoutes } = buildHarborTraffic(scene, { islandHalf, waterLevel, colliders, envMap });
  const updateHarbor = dt => {
    updateWater(dt);
    updateVessels(dt);
  };

  const { map: facadeMap, roughnessMap: facadeRough, emissiveMap: facadeEmi } = createFacadeTextures(rand);

  const glassTowerMat = new THREE.MeshPhysicalMaterial({
    map: facadeMap,
    roughnessMap: facadeRough,
    emissive: 0xffffff,
    emissiveMap: facadeEmi,
    emissiveIntensity: 1.1,
    roughness: 0.1,
    metalness: 0.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    envMap,
    envMapIntensity: 2.15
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
      envMapIntensity: 0.7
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
  const sidewalkJointMat = new THREE.MeshStandardMaterial({ color: 0x4b505b, roughness: 1, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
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
  const distantUnit = new THREE.BoxGeometry(1, 1, 1);
  const distantStyles = [glassTowerMat, ...stoneVariants].map((mat) => ({ mat, matrices: [], colors: [] }));
  const distantSidewalks = [];
  const distantSpireMatrices = [], distantDomeMatrices = [];
  const _distantPos = new THREE.Vector3(), _distantScale = new THREE.Vector3(), _distantQuat = new THREE.Quaternion();
  const distantColor = new THREE.Color();

  function addDistantBlock(gx, gz, R) {
    const cx = gx * blockSpacing, cz = gz * blockSpacing;
    _distantPos.set(cx, 0.21, cz); _distantScale.set(42, 0.42, 42); _distantQuat.identity();
    distantSidewalks.push(new THREE.Matrix4().compose(_distantPos, _distantQuat, _distantScale));
    colliders.push(new THREE.Box3(new THREE.Vector3(cx - 21, 0, cz - 21), new THREE.Vector3(cx + 21, 0.42, cz + 21)));
    const type = distantStyles[Math.floor(R() * distantStyles.length)];
    const form = R();
    let width = form < 0.2 ? 18 + R() * 8 : 25 + R() * 13;
    let depth = form < 0.2 ? 18 + R() * 8 : 25 + R() * 13;
    const footprintW = width, footprintD = depth;
    const tiers = form < 0.22 ? 1 : form < 0.66 ? 2 : 3;
    let y = 0.42;
    const tint = form < 0.3 ? 0x8994a8 : form < 0.66 ? 0x6e8195 : 0x9a8b83;
    for (let t = 0; t < tiers; t++) {
      const h = (form > 0.66 ? 54 : 30) + R() * 54;
      const matrix = new THREE.Matrix4().compose(
        _distantPos.set(cx, y + h / 2, cz), _distantQuat.identity(), _distantScale.set(width, h, depth)
      );
      type.matrices.push(matrix); type.colors.push(tint);
      y += h;
      width = Math.max(9, width - 3 - R() * 5);
      depth = Math.max(9, depth - 3 - R() * 5);
    }
    let topY = y + 1;
    if (R() < 0.26) {
      const height = 7 + R() * 27;
      distantSpireMatrices.push(new THREE.Matrix4().compose(_distantPos.set(cx, y + height / 2, cz), _distantQuat.identity(), _distantScale.set(Math.max(2.5, width * 0.2), height, Math.max(2.5, depth * 0.2))));
      topY += height;
    } else if (R() < 0.3) {
      const radius = 4 + R() * 7;
      distantDomeMatrices.push(new THREE.Matrix4().compose(_distantPos.set(cx, y + radius * 0.48, cz), _distantQuat.identity(), _distantScale.set(radius, radius, radius)));
      topY += radius;
    }
    colliders.push(new THREE.Box3(new THREE.Vector3(cx - footprintW / 2 - 2, 0.42, cz - footprintD / 2 - 2), new THREE.Vector3(cx + footprintW / 2 + 2, topY, cz + footprintD / 2 + 2)));
  }

  function addDistantInstances() {
    const sidewalkMesh = new THREE.InstancedMesh(distantUnit, sidewalkMat, distantSidewalks.length);
    distantSidewalks.forEach((matrix, i) => sidewalkMesh.setMatrixAt(i, matrix));
    sidewalkMesh.instanceMatrix.needsUpdate = true; sidewalkMesh.frustumCulled = false; scene.add(sidewalkMesh);
    distantStyles.forEach(({ mat, matrices, colors }) => {
      if (!matrices.length) return;
      const mesh = new THREE.InstancedMesh(distantUnit, [mat, mat, roofDeckMat, roofDeckMat, mat, mat], matrices.length);
      matrices.forEach((matrix, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, distantColor.setHex(colors[i])); });
      mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.frustumCulled = false; scene.add(mesh);
    });
    const distantRoofMat = new THREE.MeshStandardMaterial({ color: 0x536e6b, roughness: 0.42, metalness: 0.52, envMap, envMapIntensity: 1.1 });
    if (distantSpireMatrices.length) {
      const spires = new THREE.InstancedMesh(new THREE.ConeGeometry(0.5, 1, 6), distantRoofMat, distantSpireMatrices.length);
      distantSpireMatrices.forEach((matrix, i) => spires.setMatrixAt(i, matrix)); spires.instanceMatrix.needsUpdate = true; spires.frustumCulled = false; scene.add(spires);
    }
    if (distantDomeMatrices.length) {
      const domes = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), distantRoofMat, distantDomeMatrices.length);
      distantDomeMatrices.forEach((matrix, i) => domes.setMatrixAt(i, matrix)); domes.instanceMatrix.needsUpdate = true; domes.frustumCulled = false; scene.add(domes);
    }
  }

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

  function addJusticeHall(cx, cz) {
    addSolidBox(cx, cz, 42, 42, 0, 0.42, sidewalkMat, false);
    const stone = new THREE.MeshStandardMaterial({ color: 0x9b9589, roughness: 0.76, metalness: 0.08 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x424958, roughness: 0.42, metalness: 0.52, envMap, envMapIntensity: 0.8 });
    const steps = [
      [31, 0.35, 24, cx, 0.6, cz - 9], [27, 0.35, 20, cx, 0.95, cz - 9], [23, 0.35, 16, cx, 1.3, cz - 9]
    ];
    steps.forEach(([w, h, d, x, y, z]) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stone); m.position.set(x, y, z); scene.add(m); });
    const main = new THREE.Mesh(new THREE.BoxGeometry(32, 20, 23), stone);
    main.position.set(cx, 11.5, cz + 1.5); scene.add(main);
    const columnGeo = new THREE.CylinderGeometry(0.58, 0.78, 15.5, 12, 1);
    for (let i = 0; i < 8; i++) {
      const x = cx - 13 + i * 3.72;
      const col = new THREE.Mesh(columnGeo, stone); col.position.set(x, 9.2, cz - 11.8); scene.add(col);
      const cap = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.45, 1.55), stone); cap.position.set(x, 17.1, cz - 11.8); scene.add(cap);
    }
    const entablature = new THREE.Mesh(new THREE.BoxGeometry(34, 1.8, 4), stone); entablature.position.set(cx, 17.5, cz - 11); scene.add(entablature);
    const pedimentShape = new THREE.Shape(); pedimentShape.moveTo(-16, 0); pedimentShape.lineTo(16, 0); pedimentShape.lineTo(0, 7); pedimentShape.closePath();
    const pedimentGeo = new THREE.ExtrudeGeometry(pedimentShape, { depth: 2.3, bevelEnabled: false });
    const pediment = new THREE.Mesh(pedimentGeo, stone); pediment.position.set(cx, 18.35, cz - 13.3); scene.add(pediment);
    const roofBase = new THREE.Mesh(new THREE.CylinderGeometry(8, 13, 5.8, 12), roof); roofBase.position.set(cx, 23.8, cz + 2); scene.add(roofBase);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(8.4, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), roof); dome.position.set(cx, 26.4, cz + 2); scene.add(dome);
    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 2.2, 3.2, 10), stone); cupola.position.set(cx, 34, cz + 2); scene.add(cupola);
    const statueMat = new THREE.MeshStandardMaterial({ color: 0xd2b66d, roughness: 0.38, metalness: 0.72, envMap, envMapIntensity: 1.1 });
    const statue = new THREE.Group(); statue.position.set(cx, 35.8, cz + 2); scene.add(statue);
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.7, 2.2, 8), statueMat); body.position.y = 1.1; statue.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.48, 8, 6), statueMat); head.position.y = 2.55; statue.add(head);
    const blindfold = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.16, 0.62), statueMat); blindfold.position.set(0, 2.61, 0.03); statue.add(blindfold);
    const sword = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.8, 0.12), statueMat); sword.position.set(0.9, 2.0, 0); sword.rotation.z = -0.24; statue.add(sword);
    const scaleBeam = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.12, 0.12), statueMat); scaleBeam.position.set(-0.9, 2.55, 0); scaleBeam.rotation.z = -0.08; statue.add(scaleBeam);
    const scaleStem = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.9, 0.1), statueMat); scaleStem.position.set(-0.9, 2.1, 0); statue.add(scaleStem);
    for (const s of [-1, 1]) {
      const chain = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.65, 0.05), statueMat); chain.position.set(-0.9 + s * 0.95, 2.15, 0); statue.add(chain);
      const pan = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.25, 0.12, 10), statueMat); pan.position.set(-0.9 + s * 0.95, 1.78, 0); statue.add(pan);
    }
    colliders.push(new THREE.Box3(new THREE.Vector3(cx - 18, 0.42, cz - 16), new THREE.Vector3(cx + 18, 40, cz + 15)));
    roofPerches.push(new THREE.Vector3(cx, 38.5, cz + 2));
  }

  function addWayneTower(cx, cz) {
    addSolidBox(cx, cz, 42, 42, 0, 0.42, sidewalkMat, false);
    const tiers = [[34, 42], [29, 55], [24, 62], [19, 48], [13, 32]];
    let y = 0.42;
    tiers.forEach(([width, height], i) => {
      if (i === 0) shopBlocks.push({ cx, cz, w: width, d: width, y0: y, h: height });
      y = addSolidBox(cx, cz, width, width, y, height, glassTowerMat, true, i === tiers.length - 1);
      if (i < tiers.length - 1) {
        const finMat = new THREE.MeshStandardMaterial({ color: 0x101e31, roughness: 0.22, metalness: 0.8, envMap, envMapIntensity: 1.6, emissive: 0x063750, emissiveIntensity: 0.28 });
        for (const s of [-1, 1]) {
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, height, 0.5), finMat);
          fin.position.set(cx + s * (width / 2 + 0.08), y - height / 2, cz + width * 0.18); scene.add(fin);
        }
      }
    });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x8998aa, roughness: 0.23, metalness: 0.82, envMap, envMapIntensity: 1.8 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.45, 28, 8), spireMat); mast.position.set(cx, y + 14, cz); scene.add(mast);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.75, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff334d })); beacon.position.set(cx, y + 28.4, cz); scene.add(beacon);
    roofPerches.push(new THREE.Vector3(cx, y + 5, cz));
  }

  function addRobinsonPark(cx, cz) {
    const grass = new THREE.MeshStandardMaterial({ color: 0x193b32, roughness: 1 });
    const parkLampMat = new THREE.MeshStandardMaterial({ color: 0x303944, roughness: 0.42, metalness: 0.7 });
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(100, 0.18, 100), grass); lawn.position.set(cx, 0.09, cz); scene.add(lawn);
    colliders.push(new THREE.Box3(new THREE.Vector3(cx - 50, 0, cz - 50), new THREE.Vector3(cx + 50, 0.18, cz + 50)));
    const pathMat = new THREE.MeshStandardMaterial({ color: 0x77746d, roughness: 0.95 });
    const path1 = new THREE.Mesh(new THREE.BoxGeometry(8, 0.12, 100), pathMat); path1.position.set(cx, 0.2, cz); scene.add(path1);
    const path2 = new THREE.Mesh(new THREE.BoxGeometry(100, 0.12, 8), pathMat); path2.position.set(cx, 0.2, cz); scene.add(path2);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 0.25, 32), new THREE.MeshStandardMaterial({ color: 0x8b8479, roughness: 0.85 })); ring.position.set(cx, 0.3, cz); scene.add(ring);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 0.22, 32), new THREE.MeshStandardMaterial({ color: 0x154c60, roughness: 0.16, metalness: 0.56, envMap, envMapIntensity: 1.35 })); water.position.set(cx, 0.43, cz); scene.add(water);
    const fountain = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0x8e958f, roughness: 0.6 })); fountain.position.set(cx, 1.5, cz); scene.add(fountain);
    const stone = new THREE.MeshStandardMaterial({ color: 0x686c6a, roughness: 0.9 });
    const treeGeo = new THREE.CylinderGeometry(0.23, 0.38, 3.2, 7);
    const crownGeo = new THREE.IcosahedronGeometry(2.2, 1);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x49352a, roughness: 1 });
    const crownMats = [0x1b4936, 0x20583e, 0x2d6240].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.96 }));
    const parkRand = createSeededRandom(7819);
    const trunkMesh = new THREE.InstancedMesh(treeGeo, trunkMat, 50), crownMeshes = crownMats.map((mat) => new THREE.InstancedMesh(crownGeo, mat, 150));
    const crownCounts = [0, 0, 0], treeQuat = new THREE.Quaternion(), treeScale = new THREE.Vector3(), treeMatrix = new THREE.Matrix4();
    let trunkCount = 0;
    for (let i = 0; i < 50; i++) {
      const angle = i * 2.39996 + (parkRand() - 0.5) * 0.32, radius = 18 + parkRand() * 26;
      const x = cx + Math.cos(angle) * radius, z = cz + Math.sin(angle) * radius;
      if (Math.abs(x - cx) < 7 || Math.abs(z - cz) < 7) continue;
      const height = 2.5 + parkRand() * 3.9;
      treeMatrix.compose(new THREE.Vector3(x, height / 2, z), treeQuat, treeScale.set(1, height / 3.2, 1)); trunkMesh.setMatrixAt(trunkCount++, treeMatrix);
      for (let lobe = 0; lobe < 2 + Math.floor(parkRand() * 2); lobe++) {
        const size = 0.55 + parkRand() * 0.8, type = Math.floor(parkRand() * crownMeshes.length), slot = crownCounts[type]++;
        treeMatrix.compose(new THREE.Vector3(x + (parkRand() - 0.5) * 2.2, height + size * 1.25, z + (parkRand() - 0.5) * 2.2), treeQuat, treeScale.set(size * (0.75 + parkRand() * 0.3), size * (0.75 + parkRand() * 0.45), size * (0.75 + parkRand() * 0.3)));
        crownMeshes[type].setMatrixAt(slot, treeMatrix);
      }
    }
    trunkMesh.count = trunkCount; trunkMesh.instanceMatrix.needsUpdate = true; scene.add(trunkMesh);
    crownMeshes.forEach((mesh, i) => { mesh.count = crownCounts[i]; mesh.instanceMatrix.needsUpdate = true; scene.add(mesh); });
    const parkLampPosts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 4.5, 8), parkLampMat, 12);
    const parkLampGlobes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd99a }), 12);
    for (let i = 0; i < 12; i++) {
      const a = i * Math.PI / 6, x = cx + Math.cos(a) * 37, z = cz + Math.sin(a) * 37;
      parkLampPosts.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, 2.45, z), treeQuat, treeScale.set(1, 1, 1)));
      parkLampGlobes.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, 4.85, z), treeQuat, treeScale.set(1, 1, 1)));
    }
    parkLampPosts.instanceMatrix.needsUpdate = true; parkLampGlobes.instanceMatrix.needsUpdate = true; scene.add(parkLampPosts, parkLampGlobes);
    const benchSeats = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 0.22, 0.65), stone, 18);
    const benchBacks = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 0.8, 0.18), stone, 18);
    for (let i = 0; i < 18; i++) {
      const a = i * Math.PI * 2 / 18 + 0.3, x = cx + Math.cos(a) * (19 + parkRand() * 12), z = cz + Math.sin(a) * (19 + parkRand() * 12);
      const rotation = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a);
      benchSeats.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, 0.63, z), rotation, treeScale.set(1, 1, 1)));
      benchBacks.setMatrixAt(i, new THREE.Matrix4().compose(new THREE.Vector3(x, 1.08, z), rotation, treeScale.set(1, 1, 1)));
    }
    benchSeats.instanceMatrix.needsUpdate = true; benchBacks.instanceMatrix.needsUpdate = true; scene.add(benchSeats, benchBacks);
    const bushGeo = new THREE.IcosahedronGeometry(0.9, 1);
    const bushMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.98 });
    const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, 84);
    const bushMatrix = new THREE.Matrix4(), bushPos = new THREE.Vector3(), bushScale = new THREE.Vector3(), bushQuat = new THREE.Quaternion();
    const bushColor = new THREE.Color();
    const bushColors = [0x1a402f, 0x27533a, 0x31583a, 0x3a6040];
    for (let i = 0; i < 84; i++) {
      const angle = parkRand() * Math.PI * 2, radius = 15 + parkRand() * 30;
      const x = cx + Math.cos(angle) * radius, z = cz + Math.sin(angle) * radius, size = 0.5 + parkRand() * 0.8;
      bushPos.set(x, 0.18 + 0.72 * size, z); bushScale.set(size * (0.9 + parkRand() * 0.5), size * 0.8, size); bushQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), parkRand() * Math.PI);
      bushMatrix.compose(bushPos, bushQuat, bushScale); bushMesh.setMatrixAt(i, bushMatrix); bushMesh.setColorAt(i, bushColor.setHex(bushColors[Math.floor(parkRand() * bushColors.length)]));
    }
    bushMesh.instanceMatrix.needsUpdate = true; if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true; scene.add(bushMesh);
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0x26333a, metalness: 0.6, roughness: 0.42 })); plaque.position.set(cx + 45, 1.6, cz); scene.add(plaque);
    const signCanvas = document.createElement('canvas'); signCanvas.width = 512; signCanvas.height = 128;
    const signCtx = signCanvas.getContext('2d'); signCtx.fillStyle = '#101b1a'; signCtx.fillRect(0, 0, 512, 128); signCtx.fillStyle = '#d4bb79'; signCtx.font = 'bold 42px Arial'; signCtx.textAlign = 'center'; signCtx.fillText('ROBINSON PARK', 256, 78);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas), side: THREE.DoubleSide })); sign.position.set(cx + 44.92, 2.25, cz); sign.rotation.y = Math.PI / 2; scene.add(sign);
  }

  function addCreatorBalloon() {
    const airship = new THREE.Group();
    // Place it beyond the central rooftops and near the default view line.
    airship.position.set(60, 240, -250);
    const envelope = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshStandardMaterial({ color: 0x982d3c, roughness: 0.38, metalness: 0.28, emissive: 0x26080e, emissiveIntensity: 0.32 })
    );
    envelope.scale.set(36, 24, 25);
    airship.add(envelope);

    // Print the lettering on a curved, transparent texture band so it follows
    // the envelope instead of floating as a separate sign in front of it.
    const signCanvas = document.createElement('canvas'); signCanvas.width = 3072; signCanvas.height = 512;
    const ctx = signCanvas.getContext('2d');
    const message = 'MADE BY SRIDHAR RAJASEKAR';
    ctx.fillStyle = 'rgba(45, 11, 18, 0.96)'; ctx.fillRect(0, 0, signCanvas.width, signCanvas.height);
    ctx.fillStyle = '#e9bc62'; ctx.fillRect(0, 10, signCanvas.width, 10); ctx.fillRect(0, signCanvas.height - 20, signCanvas.width, 10);
    let fontSize = 220;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    do {
      ctx.font = `900 ${fontSize}px Arial, sans-serif`;
      if (ctx.measureText(message).width <= 2800) break;
      fontSize -= 4;
    }
    while (fontSize > 100);
    ctx.lineJoin = 'round'; ctx.lineWidth = 20; ctx.strokeStyle = 'rgba(25, 10, 15, 0.96)';
    ctx.strokeText(message, 1536, 256);
    ctx.fillStyle = '#ffe5a0'; ctx.shadowColor = '#ffd46a'; ctx.shadowBlur = 18;
    ctx.fillText(message, 1536, 256);
    const signTexture = new THREE.CanvasTexture(signCanvas);
    signTexture.colorSpace = THREE.SRGBColorSpace;
    signTexture.wrapS = THREE.RepeatWrapping;
    signTexture.repeat.set(3, 1);
    const signMat = new THREE.MeshBasicMaterial({ map: signTexture, transparent: true, side: THREE.DoubleSide, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -1 });
    const bandGeo = new THREE.BufferGeometry();
    const bandPositions = [], bandUvs = [], bandIndices = [];
    const bandSegments = 256, bandRows = 12, bandY = 9.5, surfaceLift = 1.02;
    for (let i = 0; i <= bandSegments; i++) {
      const theta = (i / bandSegments) * Math.PI * 2;
      for (let row = 0; row <= bandRows; row++) {
        const y = -bandY + (row / bandRows) * bandY * 2;
        const surface = Math.sqrt(1 - (y * y) / (24 * 24)) * surfaceLift;
        const x = Math.cos(theta) * 36 * surface, z = Math.sin(theta) * 25 * surface;
        bandPositions.push(x, y, z);
        bandUvs.push(i / bandSegments, row / bandRows);
      }
      if (i < bandSegments) {
        for (let row = 0; row < bandRows; row++) {
          const a = i * (bandRows + 1) + row;
          const next = a + bandRows + 1;
          bandIndices.push(a, a + 1, next, a + 1, next + 1, next);
        }
      }
    }
    bandGeo.setAttribute('position', new THREE.Float32BufferAttribute(bandPositions, 3));
    bandGeo.setAttribute('uv', new THREE.Float32BufferAttribute(bandUvs, 2));
    bandGeo.setIndex(bandIndices); bandGeo.computeVertexNormals();
    airship.add(new THREE.Mesh(bandGeo, signMat));

    const basket = new THREE.Mesh(new THREE.BoxGeometry(5, 2.2, 4), new THREE.MeshStandardMaterial({ color: 0x34313a, roughness: 0.7, metalness: 0.4 }));
    basket.position.y = -31; basket.scale.set(1.5, 1.5, 1.5); airship.add(basket);
    const ropeMat = new THREE.MeshStandardMaterial({ color: 0xc1a873, roughness: 0.8 });
    for (const x of [-2, 2]) for (const z of [-1.5, 1.5]) {
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 5, 6), ropeMat);
      rope.position.set(x * 1.5, -27, z * 1.5); rope.scale.y = 1.5; airship.add(rope);
    }
    scene.add(airship);
  }

  // Central Wayne / Gotham Clock Tower (Tall landmark)
  let ctY = addSolidBox(0, 0, 28, 28, 0, 75, gothicStoneMat, true);
  ctY = addSolidBox(0, 0, 22, 22, ctY, 62, glassTowerMat, true);
  ctY = addSolidBox(0, 0, 15, 15, ctY, 48, gothicStoneMat, true, true);
  addRooftopGargoyle(0, 8, ctY);

  // A wide Gotham: a detailed core (-5..5) and a simpler outer ring.
  const shopBlocks = [{ cx: 0, cz: 0, w: 28, d: 28, y0: 0, h: 75 }];   // ground floors that get shops and signs
  const billboards = [];
  function buildBlock(gx, gz, R) {
    const cx = gx * blockSpacing;
    const cz = gz * blockSpacing;
    if (lite) { addDistantBlock(gx, gz, R); return; }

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
    // Distinct skyline families: deco, neo-gothic, industrial, brownstone, and glass.
    const facadeFamily = archetypeRoll < 0.2 ? 0 : archetypeRoll < 0.42 ? 1 : archetypeRoll < 0.62 ? 2 : archetypeRoll < 0.8 ? 3 : 4;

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
    if (archetypeRoll < 0.28) width = 28 + Math.floor(R() * 13);
    else if (archetypeRoll > 0.72) width = 17 + Math.floor(R() * 17);
    const baseWidth = width;
    let depth = Math.min(39, R() < 0.38 ? width * (0.68 + R() * 0.5) : 23 + Math.floor(R() * 18));
    const baseDepth = depth;

    for (let t = 0; t < tiers; t++) {
      const tierH = baseMinH + R() * baseRangeH;
      if (!lite && t === 0) shopBlocks.push({ cx, cz, w: width, d: depth, y0: currentY, h: tierH });
      currentY = addSolidBox(cx, cz, width, depth, currentY, tierH, buildingMat, true);
      const trimMat = facadeFamily === 0 ? goldAccentMat : facadeFamily === 1 ? gothicStoneMat : facadeFamily === 2 ? roofDeckMat : copperMat;
      // Family-specific vertical ribs, heavy mechanical bands, or deco setback crown details.
      if (facadeFamily === 0 || facadeFamily === 1) {
        const ribCount = facadeFamily === 0 ? 6 : 4;
        for (let rib = 0; rib < ribCount; rib++) {
          const x = cx - width * 0.42 + rib * width * 0.84 / (ribCount - 1);
          const fin = new THREE.Mesh(new THREE.BoxGeometry(0.42, tierH, 0.58), trimMat); fin.position.set(x, currentY - tierH / 2, cz + depth / 2 + 0.13); scene.add(fin);
        }
      } else if (facadeFamily === 2) {
        for (let band = 0; band < 3; band++) { const ledge = new THREE.Mesh(new THREE.BoxGeometry(width + 0.55, 0.32, depth + 0.55), trimMat); ledge.position.set(cx, currentY - tierH + (band + 1) * tierH / 4, cz); scene.add(ledge); }
      }
      width = Math.max(9, width - (facadeFamily === 0 ? 7 : 4 + Math.floor(R() * 3)));
      depth = Math.max(9, depth - (facadeFamily === 0 ? 7 : 4 + Math.floor(R() * 3)));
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
    if (!lite) {
      const silhouette = R();
      if (silhouette < 0.22 && archetypeRoll > 0.28) {
        const spireH = 10 + R() * 26;
        const spireMat = isGlass ? goldAccentMat : copperMat;
        const spire = new THREE.Mesh(new THREE.ConeGeometry(Math.max(1.2, width * 0.15), spireH, silhouette < 0.1 ? 4 : 8), spireMat);
        spire.position.set(cx, crownY + spireH / 2, cz); scene.add(spire);
        colliders.push(new THREE.Box3(new THREE.Vector3(cx - 2, crownY, cz - 2), new THREE.Vector3(cx + 2, crownY + spireH, cz + 2)));
        roofPerches.push(new THREE.Vector3(cx, crownY + spireH, cz));
      } else if (silhouette < 0.48 && archetypeRoll < 0.3) {
        const turretGeo = new THREE.CylinderGeometry(1.1, 1.5, 9, 10);
        const capGeo = new THREE.ConeGeometry(1.8, 4.5, 8);
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
          const x = cx + sx * Math.max(4, baseWidth * 0.4), z = cz + sz * Math.max(4, baseDepth * 0.4);
          const turret = new THREE.Mesh(turretGeo, buildingMat); turret.position.set(x, currentY + 4.5, z); scene.add(turret);
          const cap = new THREE.Mesh(capGeo, copperMat); cap.position.set(x, currentY + 11.25, z); scene.add(cap);
        }
      } else if (silhouette > 0.84) {
        const dome = new THREE.Mesh(new THREE.SphereGeometry(Math.max(3, width * 0.24), 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), copperMat);
        dome.position.set(cx, crownY + 2.5, cz); scene.add(dome);
      }
    }
  }

  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -5; gz <= 5; gz++) {
      if (gx === 0 && gz === 0) continue;
      if (gx === 0 && gz === -1) { addJusticeHall(0, -blockSpacing); continue; }
      if (gx === 1 && gz === 0) { addWayneTower(blockSpacing, 0); continue; }
      if (gx >= 3 && gx <= 4 && gz >= 3 && gz <= 4) continue;
      buildBlock(gx, gz, rand);                                  // the original core keeps its layout
    }
  }
  lite = true;
  const rand3 = createSeededRandom(555);
  for (let gx = -outerGridRadius; gx <= outerGridRadius; gx++) {
    for (let gz = -outerGridRadius; gz <= outerGridRadius; gz++) {
      if (Math.max(Math.abs(gx), Math.abs(gz)) > 5) buildBlock(gx, gz, rand3);
    }
  }
  lite = false;
  addDistantInstances();
  addRobinsonPark(blockSpacing * 3.5, blockSpacing * 3.5);
  addCreatorBalloon();

  const jointMesh = new THREE.InstancedMesh(sidewalkJointGeo, sidewalkJointMat, sidewalkJointInstances.length);
  sidewalkJointInstances.forEach((matrix, i) => jointMesh.setMatrixAt(i, matrix));
  jointMesh.instanceMatrix.needsUpdate = true;
  jointMesh.frustumCulled = false;
  scene.add(jointMesh);
  const curbGeo = new THREE.BoxGeometry(1, 1, 1);
  const curbMesh = new THREE.InstancedMesh(curbGeo, curbMat, curbInstances.length);
  curbInstances.forEach((c, i) => {
    _sidewalkPos.set(c.x, c.y, c.z); _sidewalkQuat.identity(); _sidewalkScale.set(c.w, c.h, c.d);
    curbMesh.setMatrixAt(i, new THREE.Matrix4().compose(_sidewalkPos, _sidewalkQuat, _sidewalkScale));
  });
  curbMesh.instanceMatrix.needsUpdate = true;
  curbMesh.frustumCulled = false;
  scene.add(curbMesh);

  // Rain-dark asphalt with fine aggregate and irregular reflective puddle streaks.
  const roadCanvas = document.createElement('canvas'); roadCanvas.width = 512; roadCanvas.height = 512;
  const roadCtx = roadCanvas.getContext('2d'); roadCtx.fillStyle = '#171c25'; roadCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 3200; i++) { const v = 18 + (rand() * 35 | 0); roadCtx.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.08 + rand() * 0.2})`; roadCtx.fillRect(rand() * 512, rand() * 512, 1 + rand() * 3, 1); }
  for (let i = 0; i < 34; i++) { roadCtx.fillStyle = `rgba(90,112,136,${0.025 + rand() * 0.045})`; roadCtx.beginPath(); roadCtx.ellipse(rand() * 512, rand() * 512, 10 + rand() * 44, 2 + rand() * 8, rand() * 3.14, 0, Math.PI * 2); roadCtx.fill(); }
  const roadTex = new THREE.CanvasTexture(roadCanvas); roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping; roadTex.repeat.set(islandHalf * 2 * 30 / 1100, islandHalf * 2 * 30 / 1100); roadTex.encoding = THREE.sRGBEncoding; roadTex.anisotropy = 8;
  const wetRoadMat = new THREE.MeshPhysicalMaterial({ map: roadTex, color: 0x818994, roughness: 0.28, metalness: 0.22, clearcoat: 0.85, clearcoatRoughness: 0.12, envMap, envMapIntensity: 0.55 });
  // Reuse the existing island plane. The previous wet-road overlay sat just
  // 0.012 m above it, causing severe depth fighting from tall rooftops.
  streetMesh.material.dispose();
  streetMesh.material = wetRoadMat;
  streetMesh.receiveShadow = true;

  const street = buildStreetLife(scene, { blocks: shopBlocks, billboards, blockSpacing, envMap, colliders, bridgeRoutes });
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

  return { colliders, roofPerches, patrols, cars, updatePedestrians: street.updatePedestrians, updateTraffic: street.updateTraffic, updateHarbor, islandHalf, waterLevel, spawnY: ctY + 2 };
}
