import {buildParkSports,sportsFootprint} from './parkSports.js?v=103';
import {inPlayArea} from './parkActivities.js';
import {createBenches} from './benches.js?v=104';
import {personalCars} from './fleetModels.js?v=117';
import {createBatmobile} from './batmobile.js';
import {brickPaving,wetAsphalt,dirtPaving,stonePaving} from './paving.js?v=108';
import {addStreetTiles,addStreetRepairs,addTreeSoil} from './streetSurface.js?v=108';
export { landmarks };
import {buildCivic, landmarks, districtSites} from './civic.js?v=105';
import { createDistricts } from './spatial.js?v=108';
import { buildStreetLife } from './streetLife.js?v=129';
import { buildHarborTraffic, BRIDGE_LAYOUT, BRIDGE_DECK_WIDTH, shoreSegments } from './harborTraffic.js?v=108';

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
      grad.addColorStop(0.68, '#344d68');
      grad.addColorStop(0.75, '#554938');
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

// Shared stone, glass, relief and room-light atlases. Each tile is eight
// vertical window bays by eight storeys and repeats at building-scale UVs.
function createDecoFacadeTextures(seed, palette) {
  const random = createSeededRandom(seed);
  const width = 1024, height = 1024, columns = 8, rows = 8;
  const cellW = width / columns, cellH = height / rows;
  const canvas = () => {
    const image = document.createElement('canvas');
    image.width = width; image.height = height;
    return image;
  };
  const diffuse = canvas(), bump = canvas(), roughness = canvas(), emissive = canvas(), metallic=canvas();
  const ctx = diffuse.getContext('2d'), relief = bump.getContext('2d');
  const rough = roughness.getContext('2d'), glow = emissive.getContext('2d'), metal=metallic.getContext('2d');
  const gray = v => `rgb(${v},${v},${v})`;

  ctx.fillStyle = palette.stone; ctx.fillRect(0, 0, width, height);
  relief.fillStyle = gray(145); relief.fillRect(0, 0, width, height);
  rough.fillStyle = gray(232); rough.fillRect(0, 0, width, height);
  glow.fillStyle = '#000'; glow.fillRect(0, 0, width, height);
  metal.fillStyle=gray(18);metal.fillRect(0,0,width,height);

  // Fine rain staining and irregular limestone/black granite joints.
  for (let y = 0; y < height; y += 32) {
    const shift = (Math.floor(y / 32) % 2) * 24;
    for (let x = -shift; x < width; x += 48) {
      const shade = random() > 0.52 ? '255,255,255' : '0,0,0';
      ctx.fillStyle = `rgba(${shade},${0.025 + random() * 0.075})`;
      ctx.fillRect(x + 1, y + 1, 46, 30);
      ctx.fillStyle = '#171b22'; ctx.fillRect(x, y, 48, 1);
      ctx.fillRect(x, y, 1, 32);
      relief.fillStyle = gray(113);
      relief.fillRect(x, y, 48, 1);
      relief.fillRect(x, y, 1, 32);
    }
  }
  for (let i = 0; i < 8500; i++) {
    const x = random() * width, y = random() * height;
    const light = random() > 0.5;
    ctx.fillStyle = light ? 'rgba(180,193,202,0.065)' : 'rgba(0,0,0,0.10)';
    ctx.fillRect(x, y, 1 + random() * 2, 1 + random() * 3);
    relief.fillStyle = gray(light ? 163 : 126);
    relief.fillRect(x, y, 1, 2);
  }

  // Stepped shoulders and a pointed central arch give the narrow bays their
  // Gothic Art Deco character; the surrounding flutes are raised stone.
  function opening(c, x0, y0, x1, y1) {
    const mid = (x0 + x1) / 2, shoulder = (x1 - x0) * 0.22;
    c.beginPath();
    c.moveTo(x0, y1); c.lineTo(x0, y0 + 16);
    c.lineTo(x0 + shoulder, y0 + 16); c.lineTo(x0 + shoulder, y0 + 9);
    c.lineTo(mid, y0);
    c.lineTo(x1 - shoulder, y0 + 9); c.lineTo(x1 - shoulder, y0 + 16);
    c.lineTo(x1, y0 + 16); c.lineTo(x1, y1); c.closePath();
  }
  const amber = [
    ['#ffe3a7', '#e6a65a'], ['#f4ca84', '#ab6c33'],
    ['#fff0ce', '#d5ab70'], ['#dca45c', '#794a2b'],
    ['#b7e4ff','#55759e'], ['#d8c5ff','#745e9a']
  ];
  for (let col = 0; col < columns; col++) {
    const x = col * cellW;
    const flute = ctx.createLinearGradient(x, 0, x + 18, 0);
    flute.addColorStop(0, '#161b22'); flute.addColorStop(0.35, palette.edge);
    flute.addColorStop(0.7, palette.stone); flute.addColorStop(1, '#141a21');
    ctx.fillStyle = flute; ctx.fillRect(x, 0, 15, height);
    relief.fillStyle = gray(195); relief.fillRect(x + 3, 0, 10, height);
    relief.fillStyle = gray(106); relief.fillRect(x + 13, 0, 2, height);
    for (let row = 0; row < rows; row++) {
      const y = row * cellH;
      const x0 = x + 24, x1 = x + cellW - 10;
      const y0 = y + 10, y1 = y + cellH - 17;
      const choice = random();
      const lit = choice < 0.29;
      const colors = amber[Math.floor(random() * amber.length)];
      ctx.fillStyle = palette.edge;
      opening(ctx, x0 - 5, y0 - 4, x1 + 5, y1 + 4); ctx.fill();
      relief.fillStyle = gray(204);
      opening(relief, x0 - 5, y0 - 4, x1 + 5, y1 + 4); relief.fill();
      const glass = ctx.createLinearGradient(x0, y0, x1, y1);
      glass.addColorStop(0,lit?colors[0]:'#233b58');
      glass.addColorStop(0.46,lit?colors[1]:'#497597');
      glass.addColorStop(0.62,lit?colors[0]:'#243e60');
      glass.addColorStop(1,lit?colors[1]:'#0a172c');
      ctx.fillStyle = glass; opening(ctx, x0, y0, x1, y1); ctx.fill();
      relief.fillStyle = gray(44); opening(relief, x0, y0, x1, y1); relief.fill();
      rough.fillStyle=gray(22);opening(rough,x0,y0,x1,y1);rough.fill();
      metal.fillStyle=gray(lit?122:208);opening(metal,x0,y0,x1,y1);metal.fill();
      ctx.save();opening(ctx,x0,y0,x1,y1);ctx.clip();
      const sheen=ctx.createLinearGradient(x0,y0,x1,y1);
      sheen.addColorStop(0,'rgba(145,204,255,0)');
      sheen.addColorStop(0.38,'rgba(145,204,255,0.08)');
      sheen.addColorStop(0.49,'rgba(198,227,255,0.32)');
      sheen.addColorStop(0.54,'rgba(145,204,255,0.02)');
      sheen.addColorStop(1,'rgba(145,204,255,0)');
      ctx.fillStyle=sheen;ctx.fillRect(x0,y0,x1-x0,y1-y0);ctx.restore();

      if (lit) {
        const light = glow.createLinearGradient(0, y0, 0, y1);
        light.addColorStop(0, colors[0]); light.addColorStop(1, colors[1]);
        glow.fillStyle = light; opening(glow, x0, y0, x1, y1); glow.fill();
        // One partly closed blind or curtain, so adjacent offices vary.
        glow.save(); opening(glow, x0, y0, x1, y1); glow.clip();
        glow.fillStyle = 'rgba(40,22,12,0.56)';
        const curtain = 5 + random() * 18;
        glow.fillRect(random() > 0.5 ? x0 : x1 - curtain, y0, curtain, y1 - y0);
        glow.restore();
      }

      // Thin mullions, transom and strong horizontal sill.
      const mid = (x0 + x1) / 2, transom = y0 + 34;
      for (const target of [ctx, glow, relief, rough,metal]) {
        target.fillStyle = target === glow ? '#000' : target === relief ? gray(175)
          : target === rough ? gray(220) : target===metal?gray(20):'#252a32';
        target.fillRect(mid - 2, y0 + 8, 4, y1 - y0 - 8);
        target.fillRect(x0, transom, x1 - x0, 3);
      }
      ctx.fillStyle = palette.edge; ctx.fillRect(x0 - 6, y1 + 3, x1 - x0 + 12, 5);
      relief.fillStyle = gray(205); relief.fillRect(x0 - 6, y1 + 3, x1 - x0 + 12, 5);
      if (row % 4 === 3) {
        ctx.fillStyle = 'rgba(18,22,28,0.8)'; ctx.fillRect(x + 15, y + cellH - 3, cellW - 15, 3);
      }
    }
  }

  function makeTexture(image, srgb) {
    const texture = new THREE.CanvasTexture(image);
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    // WebGL1 requires power-of-two dimensions for repeat/mipmaps.
    texture.anisotropy = 8;
    if (srgb) texture.encoding = THREE.sRGBEncoding;
    return texture;
  }
  return {
    map: makeTexture(diffuse, true),
    bumpMap: makeTexture(bump, false),
    roughnessMap: makeTexture(roughness, false),
    metalnessMap:makeTexture(metallic,false),
    emissiveMap: makeTexture(emissive, true)
  };
}

// A single shared unit-box can have correctly sized windows on every instance.
// Derive UV repeat from the instance's physical dimensions, and offset by a
// whole window tile so neighbors don't repeat the same lit-room pattern.
function scaleInstancedFacadeUV(material) {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `
      #include <uv_vertex>
      #if defined(USE_INSTANCING) && defined(USE_UV)
        vec3 size = vec3(length(instanceMatrix[0].xyz),
                         length(instanceMatrix[1].xyz),
                         length(instanceMatrix[2].xyz));
        float faceWidth = abs(normal.x) > 0.5 ? size.z : size.x;
        vec2 repeats = vec2(max(1.0, floor(faceWidth / 3.4 + 0.5)),
                            max(1.0, floor(size.y / 4.4 + 0.5))) / 8.0;
        vec3 location = instanceMatrix[3].xyz;
        vec2 shift = floor(fract(vec2(
          sin(dot(location, vec3(0.123, 0.158, 0.291))),
          sin(dot(location, vec3(0.379, 0.076, 0.114)))
        ) * 4375.758) * 8.0) / 8.0;
        vUv = uv * repeats + shift;
      #endif
    `);
  };
  material.customProgramCacheKey = () => 'gotham-deco-facade-v1';
}

// Dark overcast sky baked once into a seamless panoramic texture. Its
// background geometry follows the player, independent of the city footprint.
function buildOvercastSky(scene) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024; canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const pixels = ctx.createImageData(canvas.width, canvas.height);
  const tau = Math.PI * 2;
  for (let y = 0; y < canvas.height; y++) {
    const v = y / (canvas.height - 1);
    const horizon = Math.exp(-Math.pow((v - 0.5) * 5, 2));
    for (let x = 0; x < canvas.width; x++) {
      const u = x / canvas.width * tau;
      const cloud = Math.sin(u * 3 + v * 8 + Math.sin(u * 2 - v * 10) * 1.5)
        + 0.58 * Math.sin(u * 9 - v * 20 + Math.sin(u * 4 + v * 13))
        + 0.22 * Math.sin(u * 19 + v * 37);
      const band = THREE.MathUtils.clamp(0.5 + cloud * 0.23, 0, 1);
      const fogGlow = horizon * (0.65 + band * 0.35);
      const i = (y * canvas.width + x) * 4;
      pixels.data[i] = 6 + fogGlow * 10 + band * 8;
      pixels.data[i + 1] = 10 + fogGlow * 13 + band * 10;
      pixels.data[i + 2] = 19 + fogGlow * 19 + band * 12;
      pixels.data[i + 3] = 255;
    }
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new THREE.CanvasTexture(canvas);
  map.encoding = THREE.sRGBEncoding;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2900, 32, 16),
    new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false, toneMapped: false }));
  const random = createSeededRandom(1307);
  const stars = [], colors = [];
  for (let i = 0; i < 4800; i++) {
    const azimuth = random() * tau, h = 0.04 + random() * 0.96;
    const r = Math.sqrt(1 - h * h);
    stars.push(2800 * r * Math.cos(azimuth), 2800 * h, 2800 * r * Math.sin(azimuth));
    const light = (0.08 + 0.92 * random() ** 4) * Math.min(1, h * 4);
    colors.push(light * 0.76, light * 0.87, light);
  }
  const field = new THREE.BufferGeometry();
  field.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
  field.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  sky.add(new THREE.Points(field, new THREE.PointsMaterial({
    vertexColors: true, size: 1.35, sizeAttenuation: false, fog: false,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false
  })));
  sky.frustumCulled = false;
  sky.renderOrder = -1000;
  scene.add(sky);
  return sky;
}

// The island extends past the last city block, leaving room for a continuous
// waterfront promenade. Water shares the city's fog so its horizon is seamless.
function buildGothamHarbor(scene, islandHalf, waterLevel, walkway, solidBounds) {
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

  const water = new THREE.Mesh(new THREE.PlaneGeometry(11600, 11600), waterMaterial);
  water.name = 'Gotham Harbor';
  water.rotation.x = -Math.PI / 2;
  water.position.y = waterLevel;
  scene.add(water);

  const seawall = new THREE.MeshStandardMaterial({ color: 0x353d48, metalness: 0.1, roughness: 0.88 });

  const cap = new THREE.MeshStandardMaterial({ color: 0x787f86, roughness: 0.79 });
  const metal = new THREE.MeshStandardMaterial({ color: 0x202934, metalness: 0.62, roughness: 0.48 });
  const unit = new THREE.BoxGeometry(1, 1, 1);

  function box(x, y, z, w, h, d, material) {
    const mesh = new THREE.Mesh(unit, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    solidBounds(x,z,w,d,y-h/2,y+h/2,true);
    scene.add(mesh);
  }

  // Four continuous quay walls, a paved waterfront, and low coping stones.
  const span = islandHalf * 2;
  const walkwayWidth = 5;
  for (const side of [-1, 1]) {
    const edge = side * (islandHalf - 0.5);
    box(0, -3.65, edge, span, 7.3, 1, seawall);
    box(edge, -3.65, 0, 1, 7.3, span, seawall);
    for(const axis of ['x','z']) {
      const halfSpan=islandHalf-(axis==='x'?walkwayWidth:0);
      const center=side*(islandHalf-walkwayWidth/2);
      for(const [lo,hi] of shoreSegments(axis,side,-halfSpan,halfSpan)) {
        const mid=(lo+hi)/2,length=hi-lo;
        box(axis==='x'?center:mid,0.025,axis==='x'?mid:center,
          axis==='x'?walkwayWidth:length,0.05,axis==='x'?length:walkwayWidth,walkway);
      }
      for(const [lo,hi] of shoreSegments(axis,side,-islandHalf,islandHalf)) {
        const mid=(lo+hi)/2,length=hi-lo;
        box(axis==='x'?edge:mid,0.16,axis==='x'?mid:edge,
          axis==='x'?1:length,0.32,axis==='x'?length:1,cap);
      }
    }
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
      for (const [axis,x,z] of [['z',along,edge],['x',edge,along]]) {
        if(BRIDGE_LAYOUT.some(b=>b.axis===axis && b.sign===side && Math.abs(b.offset-along)<BRIDGE_DECK_WIDTH/2+2))continue;
        solidBounds(x,z,.52,.52,.05,.92,true);
        posts.setMatrixAt(index, matrix.makeTranslation(x, 0.425, z));
        heads.setMatrixAt(index, matrix.makeTranslation(x, 0.86, z));
        index++;
      }
    }
  }
  posts.count=heads.count=index;
  posts.instanceMatrix.needsUpdate = true;
  heads.instanceMatrix.needsUpdate = true;
  scene.add(posts, heads);

  return function updateHarbor(dt) {
    uniforms.time.value += dt;
  };
}

import {solidMember} from './collisionShapes.js';
export function buildGothamCity(scene) {
  const rand = createSeededRandom(4099);
  const colliders = [];
  const benches=createBenches(scene,colliders);
  const roofPerches = [],helipads=[],parkLamps=[];
  const blockSpacing = 58;
  const districts = createDistricts(scene);
  const outerGridRadius = 16;
  const islandHalf = (outerGridRadius + 0.5) * blockSpacing + 10;
  const waterLevel = -1.8;

  // Rooftop clutter is drawn as a few instanced batches so it costs almost nothing per frame.
  const rand2 = createSeededRandom(77);           // separate stream so the city layout does not change
  const props = { box: [], tank: [], cone: [], ant: [], beacon: [], beaconAlt: [] };
  const beaconMaterials = [new THREE.MeshBasicMaterial({ color: 0xff3b30 }), new THREE.MeshBasicMaterial({ color: 0xff3b30 })];
  let beaconTime = 0;
  const _q = new THREE.Quaternion();
  const _e = new THREE.Euler();
  function inst(kind, x, y, z, sx, sy, sz, ry = 0) {
    _q.setFromEuler(_e.set(0, ry, 0));
    const matrix=new THREE.Matrix4().compose(new THREE.Vector3(x,y,z),_q,new THREE.Vector3(sx,sy,sz));
    props[kind].push(matrix);
    if(kind==='cone')taper(x,z,y-sy/2,sy,sx,4);
    else{
      const b=new THREE.Box3(new THREE.Vector3(-0.5,-0.5,-0.5),new THREE.Vector3(0.5,0.5,0.5)).applyMatrix4(matrix);
      b.noGrapple=true;colliders.push(b);
    }
  }
  function addWaterTower(x, z, roofY, scale = 1) {
    const legH = 1.6 * scale;
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      inst('box', x + a * 0.9 * scale, roofY + legH / 2, z + b * 0.9 * scale,
        0.14 * scale, legH, 0.14 * scale);
    }
    inst('tank', x, roofY + legH + 1.3 * scale, z, 2.5 * scale, 2.6 * scale, 2.5 * scale);
    inst('cone', x, roofY + legH + 3.2 * scale, z, 2.8 * scale, 1.2 * scale, 2.8 * scale);
    inst('box', x, roofY + legH - 0.08 * scale, z, 2.75 * scale, 0.16 * scale, 2.75 * scale);
  }
  function decorateRoof(cx, cz, w, d, topY, isTop) {
    if (!isTop) return;
    if (rand2() < 0.55 && w > 7 && d > 7) {
      addWaterTower(cx + w * 0.25, cz - d * 0.25, topY);
    }
    if (rand2() < 0.7) {
      const x = cx - w * 0.28, z = cz + d * 0.28, ah = 4 + rand2() * 5;
      inst('ant', x, topY + ah / 2, z, 0.13, ah, 0.13);
      inst(rand2() > 0.5 ? 'beacon' : 'beaconAlt', x, topY + ah + 0.16, z, 0.48, 0.48, 0.48);
    }
  }
  function buildRoofProps() {
    const unit = new THREE.BoxGeometry(1, 1, 1);
    const metal = new THREE.MeshStandardMaterial({ color: 0x323943, roughness: 0.58, metalness: 0.5 });
    const wood = new THREE.MeshStandardMaterial({ color: 0x45372b, roughness: 0.9 });
    const bulbGeometry = new THREE.SphereGeometry(0.5, 6, 4);
    const defs = {
      box: [unit, metal],
      tank: [new THREE.CylinderGeometry(0.5, 0.5, 1, 12), wood],
      cone: [new THREE.ConeGeometry(0.5, 1, 12), new THREE.MeshStandardMaterial({ color: 0x373c44, roughness: 0.85 })],
      ant: [new THREE.CylinderGeometry(0.5, 0.5, 1, 5), metal],
      beacon: [bulbGeometry, beaconMaterials[0]],
      beaconAlt: [bulbGeometry, beaconMaterials[1]]
    };
    for (const k in defs) {
      const list = props[k];
      if (!list.length) continue;
      const beacon = k.startsWith('beacon');
      districts.add(...defs[k], list, beacon ? 1500 : 490, false, !beacon);
    }
  }

  const envMap = createGothamEnvMap();
  scene.environment = envMap;
  scene.background = new THREE.Color(0x101a2b);
  scene.fog = new THREE.FogExp2(0x101b2c, 0.00068);
  const sky = buildOvercastSky(scene);
  scene.add(new THREE.HemisphereLight(0x9aafce, 0x211b1b, 0.78));

  // One cool grazing light, with a compact shadow map that follows the
  // player. Static shadows only refresh when crossing a snapped cell.
  const moonLight = new THREE.DirectionalLight(0xc3d5ff, 1.55);
  const moonOffset = new THREE.Vector3(-185, 245, 105);
  moonLight.position.copy(moonOffset);
  moonLight.castShadow = true;
  moonLight.shadow.mapSize.set(1536, 1536);
  Object.assign(moonLight.shadow.camera, {
    left: -112, right: 112, top: 112, bottom: -112, near: 1, far: 620
  });
  moonLight.shadow.camera.updateProjectionMatrix();
  moonLight.shadow.bias = -0.00035;
  moonLight.shadow.normalBias = 0.14;
  moonLight.shadow.autoUpdate = false;
  moonLight.shadow.needsUpdate = true;
  scene.add(moonLight, moonLight.target);
  const shadowCell = new THREE.Vector3(Infinity, Infinity, Infinity);
  function updateLighting(playerPosition) {
    sky.position.copy(playerPosition);
    const x = Math.round(playerPosition.x / 24) * 24;
    const y = Math.round(playerPosition.y / 24) * 24;
    const z = Math.round(playerPosition.z / 24) * 24;
    if (x === shadowCell.x && y === shadowCell.y && z === shadowCell.z) return false;
    shadowCell.set(x, y, z);
    moonLight.target.position.copy(shadowCell);
    moonLight.position.copy(shadowCell).add(moonOffset);
    moonLight.shadow.needsUpdate = true;
    return true;
  }

  const cityBounceLight = new THREE.DirectionalLight(0x7c9fd3, 0.40);
  cityBounceLight.position.set(160, 80, -130);
  scene.add(cityBounceLight);

  // Gotham ends at the quay, with harbor water beyond it.
  const {material:streetMat,reflection,puddleAt}=wetAsphalt();


  const islandGround = new THREE.Box3(
    new THREE.Vector3(-islandHalf, -5, -islandHalf),
    new THREE.Vector3(islandHalf, 0, islandHalf)
  );
  islandGround.noGrapple = true;
  colliders.push(islandGround);
  const sidewalkMat = brickPaving();
  const soilMat=dirtPaving();
  const updateWater = buildGothamHarbor(scene, islandHalf, waterLevel, sidewalkMat, solidBounds);
  const { updateVessels, updateVesselViews, boatBounds, bridgeRoutes, mainlandEdge, mainlandOuter } = buildHarborTraffic(scene, { districts, islandHalf, waterLevel, colliders, envMap, asphalt:streetMat, paving:sidewalkMat });
  const streetTiles=addStreetTiles(districts,streetMat,[
    {minX:-islandHalf,maxX:islandHalf,minZ:-islandHalf,maxZ:islandHalf},
    {minX:-mainlandOuter,maxX:-mainlandEdge,minZ:-mainlandOuter,maxZ:mainlandOuter},
    {minX:mainlandEdge,maxX:mainlandOuter,minZ:-mainlandOuter,maxZ:mainlandOuter},
    {minX:-mainlandEdge,maxX:mainlandEdge,minZ:-mainlandOuter,maxZ:-mainlandEdge},
    {minX:-mainlandEdge,maxX:mainlandEdge,minZ:mainlandEdge,maxZ:mainlandOuter}
  ],blockSpacing);
  const {update:updateCivic,fleet} = buildCivic(scene, colliders, bridgeRoutes, [islandHalf, mainlandEdge, mainlandOuter],benches,districts);
  const updateHarbor = (dt,rider) => {
    updateCivic(dt);
    updateWater(dt);
    updateVessels(dt,rider);
    beaconTime += dt;
    beaconMaterials.forEach((mat, i) => {
      const pulse = (beaconTime + i * 0.75) % 1.5 < 0.16 ? 2.2 : 0.18;
      mat.color.setRGB(pulse, pulse * 0.035, pulse * 0.018);
    });
  };

  const decoPalettes = [
    { stone: '#152945', edge: '#495f85' },
    { stone: '#30203f', edge: '#6c577e' },
    { stone: '#282c34', edge: '#5b616b' },
    { stone: '#0d1017', edge: '#34394b' }
  ];
  const decoMaterials = decoPalettes.map((palette, i) => {
    const textures = createDecoFacadeTextures(7682 + i * 179, palette);
    const material = new THREE.MeshStandardMaterial({
      ...textures, bumpScale: 0.14, roughness: 0.87, metalness: 0.95,
      envMap, envMapIntensity: 1.55, emissive: 0xffffff, emissiveIntensity: 0.9
    });
    material.userData.facade = true;
    scaleInstancedFacadeUV(material);
    return material;
  });
  const gothicStoneMat = decoMaterials[0];
  const charcoalTowerMat = decoMaterials[2]; // shared dark facade for the Wayne landmark

  const roofDeckMat = new THREE.MeshStandardMaterial({
    color: 0x14161f,
    roughness: 0.95,
    metalness: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });

  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x414a58,
    roughness: 0.8,
    metalness: 0.15,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2
  });


  const curbMat=stonePaving();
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
    const rows = Math.max(1, Math.round(h / 4.4)) / 8;
    const colsW = Math.max(1, Math.round(w / 3.4)) / 8;
    const colsD = Math.max(1, Math.round(d / 3.4)) / 8;
    for (let i = 0; i < uv.count; i++) {
      const face = Math.floor(i / 4);                // BoxGeometry order: +x, -x, +y, -y, +z, -z
      uv.setXY(i, uv.getX(i) * (face < 2 ? colsD : colsW), uv.getY(i) * rows);
    }
  }

  // One set of shared meshes for the entire regular skyline. Even the outer
  // districts have real setbacks, stone pilasters, roof decks and parapets.
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitSpire = new THREE.CylinderGeometry(0.025,0.5,1,8,1,false,Math.PI/8);
  const architecture = new Map();
  const archPosition = new THREE.Vector3(), archScale = new THREE.Vector3();
  const archRotation = new THREE.Quaternion();
  const stoneRibMat = new THREE.MeshStandardMaterial({
    color: 0x353e49, roughness: 0.84, metalness: 0.08, envMap, envMapIntensity: 0.45
  });
  const copingMat = new THREE.MeshStandardMaterial({ color: 0x3c434e, roughness: 0.86 });
  const darkPortalMat = new THREE.MeshStandardMaterial({ color: 0x13171e, roughness: 0.91 });
  const lobbyGlassMat = new THREE.MeshStandardMaterial({
    color: 0xb27a42, emissive: 0xffb05c, emissiveIntensity: 1.15,
    roughness: 0.11, metalness: 0.48, envMap,envMapIntensity:1.4
  });
  const crownGlowMat = new THREE.MeshStandardMaterial({
    color: 0x8c643c, emissive: 0xc8883f, emissiveIntensity: 0.65, roughness: 0.5
  });
  const sideMaterials = mat => [mat, mat, roofDeckMat, roofDeckMat, mat, mat];
  const facadeMaterials = decoMaterials.map(sideMaterials);
  // The distant district reuses the same diffuse, roughness and emissive
  // textures. Skip sub-pixel bump evaluation on its distant masonry.
  const distantFacadeMaterials = decoMaterials.map(mat => {
    const copy = mat.clone();
    copy.bumpMap = null;
    scaleInstancedFacadeUV(copy);
    return sideMaterials(copy);
  });

  function archBatch(name, geometry, material, castShadow, receiveShadow = true) {
    const batch = { geometry, material, castShadow, receiveShadow, matrices: [] };
    architecture.set(name, batch);
  }
  for (let i = 0; i < facadeMaterials.length; i++) {
    archBatch('tower' + i, unitBox, facadeMaterials[i], true);
    archBatch('towerFar' + i, unitBox, distantFacadeMaterials[i], true);
  }
  archBatch('sidewalk', unitBox, sidewalkMat, false);
  archBatch('rib', unitBox, stoneRibMat, true);
  archBatch('cornice', unitBox, trimMat, true);
  archBatch('parapet', unitBox, copingMat, true);
  archBatch('deck', unitBox, roofDeckMat, false);
  archBatch('bronze', unitBox, goldAccentMat, false);
  archBatch('portal', unitBox, darkPortalMat, false);
  archBatch('lobby', unitBox, lobbyGlassMat, false);
  archBatch('crownGlow', unitBox, crownGlowMat, false);
  archBatch('spire', unitSpire, new THREE.MeshStandardMaterial({color:0x87919f,metalness:0.63,roughness:0.35,envMap}), true);

  // Match the taper of the octagonal stone spires, including each
  // flared base tier. Retain a usable perch at the narrow tip.
  function taper(x,z,y,height,width,slices){
    for(let i=0;i<slices;i++){
      const span=width*(1-.95*i/slices);
      solidBounds(x,z,span,span,y+height*i/slices,y+height*(i+1)/slices,true);
    }
  }
  function archBox(kind, x, y, z, w, h, d) {
    if(kind==='spire')taper(x,z,y-h/2,h,w,h>5?10:3);
    architecture.get(kind).matrices.push(new THREE.Matrix4().compose(
      archPosition.set(x, y, z), archRotation, archScale.set(w, h, d)
    ));
  }
  function solidBounds(cx, cz, w, d, y0, y1, noGrapple = false) {
    const bounds = new THREE.Box3(
      new THREE.Vector3(cx - w / 2, y0, cz - d / 2),
      new THREE.Vector3(cx + w / 2, y1, cz + d / 2)
    );
    bounds.noGrapple = noGrapple;
    colliders.push(bounds);
  }

  function flushArchitecture() {
    for (const [name, batch] of architecture) {
      const range = name.startsWith('tower') || name === 'spire' ? 2500
        : name === 'crownGlow' ? 1500 : name === 'rib' || name === 'cornice' ? 650 : 445;
      districts.add(batch.geometry, batch.material, batch.matrices, range, batch.castShadow, batch.receiveShadow);
    }
  }

  function addPilasters(cx, cz, w, d, y0, h, detailed) {
    for (const axis of ['x', 'z']) {
      const length = axis === 'x' ? w : d;
      const normalOffset = axis === 'x' ? d / 2 : w / 2;
      const count = detailed ? Math.max(3, Math.min(7, Math.floor(length / 5) + 1)) : 2;
      for (const side of [-1, 1]) {
        for (let i = 0; i < count; i++) {
          const along = -length * 0.425 + i * length * 0.85 / (count - 1);
          const x = axis === 'x' ? cx + along : cx + side * (normalOffset + 0.17);
          const z = axis === 'x' ? cz + side * (normalOffset + 0.17) : cz + along;
          const ribW = axis === 'x' ? 0.50 : 0.71;
          const ribD = axis === 'x' ? 0.71 : 0.50;
          archBox('rib', x, y0 + h / 2, z, ribW, h - 0.22, ribD);
          if (detailed) {
            archBox('cornice', x, y0 + 0.58, z, ribW + 0.25, 0.85, ribD + 0.25);
            archBox('cornice', x, y0 + h - 0.50, z, ribW + 0.2, 0.68, ribD + 0.2);
          }
        }
      }
    }
  }

  function addParapets(cx, cz, w, d, roofY, detailed, top, station = false) {
    const height = top && detailed ? 0.88 : 0.44;
    const thickness = 0.47;
    const centerY = roofY + height / 2;
    const add = (x, z, pw, pd) => {
      archBox('parapet', x, centerY, z, pw, height, pd);
      if (detailed) archBox('cornice', x, roofY + height + 0.055, z, pw + 0.10, 0.11, pd + 0.1);
      const lip=detailed ? .1 : 0;
      solidBounds(x,z,pw+lip,pd+lip,roofY,roofY+height+(detailed ? .11 : 0),true);
    };
    add(cx, cz - d / 2 + thickness / 2, w, thickness);
    if (station) {
      const segment = (w-7)/2;
      for (const side of [-1,1]) add(cx+side*(3.5+segment/2),cz+d/2-thickness/2,segment,thickness);
    } else add(cx, cz + d / 2 - thickness / 2, w, thickness);
    add(cx - w / 2 + thickness / 2, cz, thickness, d - thickness * 2);
    add(cx + w / 2 - thickness / 2, cz, thickness, d - thickness * 2);
  }

  function addDecoTier(cx, cz, w, d, y0, h, style, detailed, top, retail=false) {
    archBox((detailed ? 'tower' : 'towerFar') + style, cx, y0 + h / 2, cz, w, h, d);
    // A continuous lintel carries the ribs above street-level shop signs.
    const clearance=retail?4.78:0;
    addPilasters(cx,cz,w,d,y0+clearance,h-clearance,detailed);
    if(retail)archBox('cornice',cx,y0+clearance,cz,w+1,.28,d+1);
    const topY = y0 + h;
    archBox('cornice', cx, topY - 0.50, cz, w + 0.52, 0.48, d + 0.52);
    archBox('deck', cx, topY + 0.11, cz, w - 0.15, 0.22, d - 0.15);
    const roofY = topY + 0.22;
    solidBounds(cx, cz, w, d, y0, roofY);
    // The facade envelope includes its raised stone ribs, while the exact
    // roof slab remains the walkable top.
    solidBounds(cx,cz,w+1.05,d+1.05,y0,roofY-0.62,true);
    addParapets(cx, cz, w, d, roofY, detailed, top);
    return roofY;
  }

  // A deep dark portal behind proud stone jambs and warm panes gives the
  // effect of a recessed lobby without cutting an entire hole in the tower.
  function addLobby(cx, cz, w, d, groundY, detailed) {
    const faces = detailed ? ['north', 'south', 'east', 'west'] : ['north', 'south'];
    for (const face of faces) {
      const front = face === 'north' || face === 'south';
      const sign = face === 'north' || face === 'east' ? 1 : -1;
      const half = front ? d / 2 : w / 2;
      function piece(kind, along, out, y, width, height, depth) {
        const x = front ? cx + along : cx + sign * (half + out);
        const z = front ? cz + sign * (half + out) : cz + along;
        const pw=front?width:depth,pd=front?depth:width;
        archBox(kind,x,groundY+y,z,pw,height,pd);
        if(kind==='rib' || kind==='cornice')solidBounds(x,z,pw,pd,groundY+y-height/2,groundY+y+height/2,true);
      }
      piece('portal', 0, 0.09, 2.65, 5.8, 5.3, 0.18);
      piece('lobby', -1.1, 0.21, 2.25, 1.78, 3.8, 0.16);
      piece('lobby', 1.1, 0.21, 2.25, 1.78, 3.8, 0.16);
      piece('bronze', 0, 0.31, 2.3, 0.18, 4.0, 0.18);
      piece('lobby', 0, 0.21, 4.47, 4.15, 0.52, 0.16);
      for (const side of [-1, 1]) {
        piece('rib', side * 2.68, 0.42, 2.65, 0.66, 5.3, 0.86);
        piece('bronze', side * 2.31, 0.54, 2.75, 0.11, 4.8, 0.13);
      }
      piece('cornice', 0, 0.58, 5.2, 6.05, 0.5, 1.12);
      piece('crownGlow', 0, 0.88, 4.92, 4.55, 0.10, 0.13);
      piece('cornice', 0, 0.53, 0.10, 5.4, 0.20, 0.9);
    }
  }

  function addDecoTower(cx, cz, random, detailed) {
    const type = random();
    const tall = type > 0.69;
    const low = type < 0.19;
    const tierCount = tall ? 4 : 3;
    const totalHeight = low ? 62 + random() * 46
      : tall ? 222 + random() * 115 : 135 + random() * 87;
    const profile = Math.abs((cx/blockSpacing)*13 + (cz/blockSpacing)*7) % 5;
    let shares = tall ? [0.36, 0.27, 0.21, 0.16] : [0.44, 0.33, 0.23];
    if (profile===1) shares = tall ? [0.22,0.43,0.19,0.16] : [0.22,0.43,0.35];
    if (profile===2) shares = tall ? [0.62,0.14,0.08,0.16] : [0.62,0.14,0.24];
    let w = (tall ? 27 : 30) + random() * 6;
    let d = (tall ? 25 : 28) + random() * 8;
    if (profile===3) w*=0.71;
    if (profile===4) d*=0.72;
    const baseW = w, baseD = d;
    const style = Math.floor(random() * decoMaterials.length);
    const retail=low&&(detailed||Math.abs(Math.round(cx/blockSpacing)*11+Math.round(cz/blockSpacing)*7)%13===0);
    const groundY = 0.42;
    let y = groundY;

    for (let tier = 0; tier < tierCount; tier++) {
      const h = Math.round(totalHeight * shares[tier]);
      const top = tier === tierCount - 1;
      y = addDecoTier(cx, cz, w, d, y, h, style, detailed, top, retail&&tier===0);
      if (!top) {
        // Stepped profile keeps an actual usable deck at every setback.
        w = Math.max(8, w * ((profile===1?0.89:0.75) + random() * 0.08));
        d = Math.max(8, d * ((profile===2?0.91:0.75) + random() * 0.08));
      }
    }

    // Keep a few brownstone-style retail streets; tall towers have lit lobbies.
    if (retail) {
      shopBlocks.push({ cx, cz, w: baseW, d: baseD, y0: groundY, h: totalHeight * shares[0] });
      billboards.push({ cx, cz, w, d, topY: y });
    } else {
      addLobby(cx, cz, baseW, baseD, groundY, detailed);
    }

    const padRadius=Math.min(w,d)/2-1.0;
    const hasPad=!tall&&padRadius>=6.0&&Math.abs(Math.round(cx/blockSpacing)*17+Math.round(cz/blockSpacing)*31)%7===0;
    if(hasPad){
      const size=padRadius*2;
      archBox('deck',cx,y+.06,cz,size,.12,size);
      solidBounds(cx,cz,size,size,y,y+.12);
      for(const side of [-1,1]){
        archBox('crownGlow',cx+side*padRadius*.80,y+.14,cz,.12,.035,size*.79);
        archBox('crownGlow',cx,y+.14,cz+side*padRadius*.80,size*.79,.035,.12);
        archBox('crownGlow',cx+side*1.3,y+.15,cz,.36,.04,3.9);
        for(const z of [-1,1])archBox('crownGlow',cx+side*padRadius*.86,y+.22,cz+z*padRadius*.86,.25,.19,.25);
      }
      archBox('crownGlow',cx,y+.15,cz,2.65,.04,.37);
      const pad=new THREE.Vector3(cx,y+.12,cz);pad.radius=padRadius;helipads.push(pad);roofPerches.push(pad.clone());
    }

    // Capped rooftop lantern and a tapered spire mark the highest towers.
    // Grounding bounds match the solid crown so rooftop landings stay valid.
    if (tall) {
      const crownW = w * 0.65, crownD = d * 0.65;
      const crownH = 5.5 + random() * 4.5;
      archBox((detailed ? 'tower' : 'towerFar') + style, cx, y + crownH / 2, cz, crownW, crownH, crownD);
      solidBounds(cx, cz, crownW, crownD, y, y + crownH);
      y += crownH;
      archBox('crownGlow', cx, y + 0.25, cz, crownW + 0.22, 0.5, crownD + 0.22);
      archBox('cornice', cx, y + 0.65, cz, crownW + 0.32, 0.3, crownD + 0.32);
      const spireH = 15 + random() * 20, diameter = Math.min(crownW, crownD) * 0.52;
      for(let i=0;i<3;i++){
        const w=diameter*(1.32-i*0.17);
        archBox('spire',cx,y+0.8+spireH*(0.045+i*0.08),cz,w,spireH*0.09,w);
      }
      archBox('spire', cx, y + 0.8 + spireH / 2, cz, diameter, spireH, diameter);
      solidBounds(cx,cz,crownW+.32,crownD+.32,y,y+.8,true);
      inst(random() > 0.5 ? 'beacon' : 'beaconAlt', cx, y + spireH + 1.01, cz, 0.52, 0.52, 0.52);
      if (detailed) roofPerches.push(new THREE.Vector3(cx, y + 1.27 + spireH, cz));
      if (w > 11 && d > 11 && random() > 0.60) {
        addWaterTower(cx - w * 0.35, cz + d * 0.35, y - crownH, 0.72);
      }
    } else if (!hasPad&&(detailed || random() > 0.48)) {
      decorateRoof(cx, cz, w, d, y, true);
    }

    if (detailed && !tall&&!hasPad) {
      // Leave the center clear for traversal; the small perch sits near an edge.
      addRooftopGargoyle(cx, cz + d * 0.33, y);
    }
  }

  // Zero-Z-fighting solid building tier with separated roof cap & cornice trim
  function addSolidBox(cx, cz, w, d, y0, h, mat, addRoofCap = false, isTop = false, station = false) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const facade = mat.userData && mat.userData.facade;
    if (facade) scaleFacadeUV(geo, w, d, h);
    const material = facade ? [mat, mat, roofDeckMat, roofDeckMat, mat, mat] : mat;   // dark roof, not a window texture
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(cx, y0 + h / 2, cz);
    mesh.castShadow = facade;
    mesh.receiveShadow = true;
    scene.add(mesh);

    let topY = y0 + h;

    if (addRoofCap) {
      // Cornice collar sits strictly below topY so it never shares the top face
      const collarH = 0.55;
      const collar = new THREE.Mesh(new THREE.BoxGeometry(w + 0.65, collarH, d + 0.65), trimMat);
      collar.position.set(cx, topY - collarH / 2 - 0.05, cz);
      collar.castShadow = true; collar.receiveShadow = true;
      scene.add(collar);

      // Dedicated solid roof deck slab sitting cleanly ON TOP of the tower
      const deckH = 0.22;
      const deck = new THREE.Mesh(new THREE.BoxGeometry(w - 0.15, deckH, d - 0.15), roofDeckMat);
      deck.position.set(cx, topY + deckH / 2, cz);
      deck.receiveShadow = true;
      scene.add(deck);

      topY += deckH;
      if (facade) {
        addPilasters(cx, cz, w, d, y0, h, true);
        addParapets(cx, cz, w, d, topY, true, isTop, station);
      }
      if (isTop) decorateRoof(cx, cz, w, d, topY, true);
    }

    if(facade)solidBounds(cx,cz,w+1.05,d+1.05,y0,topY-0.62,true);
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
    solidBounds(cx,cz,2.2,2.2,roofY,roofY+1.4,true);

    const wing = new THREE.Mesh(new THREE.ConeGeometry(0.9, 1.8, 4), gargoyleMat);
    wing.position.set(cx, roofY + 1.8, cz);
    wing.rotation.x = 0.4;
    scene.add(wing);

    const wingBounds=new THREE.Box3().setFromObject(wing);
    wingBounds.noGrapple=true;colliders.push(wingBounds);
    roofPerches.push(new THREE.Vector3(cx,wingBounds.max.y,cz));
  }

  function addJusticeHall(cx, cz) {
    addSolidBox(cx, cz, 42, 42, 0, 0.42, sidewalkMat, false);
    const stone = new THREE.MeshStandardMaterial({ color: 0x534f4b, roughness: 0.76, metalness: 0.08 });
    const roof = new THREE.MeshStandardMaterial({ color: 0x424958, roughness: 0.42, metalness: 0.52, envMap, envMapIntensity: 0.8 });
    const steps = [
      [31, 0.35, 24, cx, 0.6, cz - 9], [27, 0.35, 20, cx, 0.95, cz - 9], [23, 0.35, 16, cx, 1.3, cz - 9]
    ];
    steps.forEach(([w,h,d,x,y,z])=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),stone);m.position.set(x,y,z);scene.add(m);solidBounds(x,z,w,d,y-h/2,y+h/2,true);});
    const main = new THREE.Mesh(new THREE.BoxGeometry(32, 20, 23), stone);
    main.position.set(cx, 11.5, cz + 1.5); scene.add(main);
    // Rusticated courses, recessed bays and bronze tracery wrap the hall.
    for(const sign of [-1,1]){
      for(const y of [2.1,8.7,15.2,20.6,21.45]){
        archBox('cornice',cx+sign*16.1,y,cz+1.5,.5,.36,23.6);
        archBox('cornice',cx,y,cz+1.5+sign*11.6,32.4,.36,.5);
      }
      for(let k=-3;k<=3;k++){
        const z=cz+1.5+k*3.15;
        archBox('rib',cx+sign*16.14,11.3,z+1.5,.36,17.9,.36);
        for(const y of [5.5,12,17.9]){
          const h=y>15?3.25:4.65;
          archBox('portal',cx+sign*16.04,y,z,.13,h+.4,2.2);
          archBox((k+sign+Math.round(y))%3?'crownGlow':'portal',cx+sign*16.13,y,z,.09,h,1.78);
          archBox('bronze',cx+sign*16.21,y,z,.1,h,.095);
          archBox('rib',cx+sign*16.21,y+.64,z,.15,.14,1.87);
          archBox('cornice',cx+sign*16.2,y-h*.5-.2,z,.46,.18,2.45);
        }
      }
    }
    for(let k=-4;k<=4;k++){
      const x=cx+k*3.38;
      archBox('rib',x+1.6,11.3,cz+13.15,.33,17.9,.4);
      for(const y of [5.5,12,17.9]){
        archBox('portal',x,y,cz+13.06,2.4,4,.15);
        archBox((k+Math.round(y))%4?'crownGlow':'portal',x,y,cz+13.16,1.89,3.65,.08);
        archBox('bronze',x,y,cz+13.25,.11,3.7,.14);
        archBox('rib',x,y+.68,cz+13.25,2,.13,.15);
      }
    }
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
    solidBounds(cx,cz+1.5,32,23,1.5,21.5);
    for(let i=0;i<8;i++)solidBounds(cx-13+i*3.72,cz-11.8,1.5,1.5,1.45,17.5,true);
    solidBounds(cx,cz-11,34,4,16.6,18.4,true);
    solidBounds(cx,cz-12.1,31,2.3,18.35,25.35,true);
    solidBounds(cx,cz+2,25,25,20.9,26.7,true);
    for(let i=0;i<6;i++){
      const angle=i*Math.PI/12,radius=8.4*Math.cos(angle);
      solidBounds(cx,cz+2,radius*2,radius*2,26.4,26.4+8.4*Math.sin((i+1)*Math.PI/12),true);
    }
    solidBounds(cx,cz+2,4.4,4.4,32.4,35.6,true);
    solidBounds(cx,cz+2,2.2,1.4,35.8,38.9,true);
    roofPerches.push(new THREE.Vector3(cx, 38.5, cz + 2));
  }

  function addWayneTower(cx, cz) {
    addSolidBox(cx, cz, 42, 42, 0, 0.42, sidewalkMat, false);
    const tiers = [[34, 54], [27, 65], [20, 67], [13, 54]];
    let y = 0.42;
    tiers.forEach(([width, height], i) => {
      if (i === 0) addLobby(cx, cz, width, width, y, true);
      y = addSolidBox(cx, cz, width, width, y, height, charcoalTowerMat, true, i === tiers.length - 1);
    });
    const spireMat = new THREE.MeshStandardMaterial({ color: 0x8998aa, roughness: 0.23, metalness: 0.82, envMap, envMapIntensity: 1.8 });
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.45, 28, 8), spireMat); mast.position.set(cx,y+14,cz);scene.add(mast);solidBounds(cx,cz,0.9,0.9,y,y+28,true);
    inst('beaconAlt', cx, y + 28.4, cz, 1.0, 1.0, 1.0);
    roofPerches.push(new THREE.Vector3(cx, y + 5, cz));
  }

  let parkSports;
  function addRobinsonPark(cx, cz) {
    const turf=document.createElement('canvas');
    turf.width=turf.height=256;
    const turfCtx=turf.getContext('2d'),turfRand=createSeededRandom(3802);
    turfCtx.fillStyle='#2b3824';turfCtx.fillRect(0,0,256,256);
    for(let i=0;i<9000;i++){
      const x=turfRand()*256,y=turfRand()*256;
      const color=['#405332','#566342','#202b19','#66734a','#334529'][Math.floor(turfRand()*5)];
      turfCtx.strokeStyle=color;turfCtx.globalAlpha=0.45+turfRand()*0.5;turfCtx.lineWidth=0.6+turfRand();
      turfCtx.beginPath();turfCtx.moveTo(x,y);turfCtx.lineTo(x+(turfRand()-0.5)*3,y-1-turfRand()*4);turfCtx.stroke();
    }
    const turfMap=new THREE.CanvasTexture(turf);turfMap.encoding=THREE.sRGBEncoding;
    turfMap.wrapS=turfMap.wrapT=THREE.RepeatWrapping;turfMap.repeat.set(22,22);turfMap.anisotropy=8;
    const grass=new THREE.MeshStandardMaterial({map:turfMap,color:0x9a9a85,roughness:1,
      normalMap:soilMat.normalMap,normalScale:new THREE.Vector2(.20,.20),roughnessMap:soilMat.roughnessMap});
    const parkLampMat = new THREE.MeshStandardMaterial({ color: 0x303944, roughness: 0.42, metalness: 0.7 });
    const lawn = new THREE.Mesh(new THREE.BoxGeometry(100, 0.18, 100), grass); lawn.position.set(cx, 0.09, cz); scene.add(lawn);
    colliders.push(new THREE.Box3(new THREE.Vector3(cx - 50, 0, cz - 50), new THREE.Vector3(cx + 50, 0.18, cz + 50)));
    const pathMat=sidewalkMat;
    const path1 = new THREE.Mesh(new THREE.BoxGeometry(8, 0.12, 100), pathMat); path1.position.set(cx,0.2,cz);scene.add(path1);solidBounds(cx,cz,8,100,0.14,0.26,true);
    const path2 = new THREE.Mesh(new THREE.BoxGeometry(100, 0.12, 8), pathMat); path2.position.set(cx,0.2,cz);scene.add(path2);solidBounds(cx,cz,100,8,0.14,0.26,true);
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(13, 13, 0.25, 32), new THREE.MeshStandardMaterial({ color: 0x8b8479, roughness: 0.85 })); ring.position.set(cx, 0.3, cz); scene.add(ring);
    const water = new THREE.Mesh(new THREE.CylinderGeometry(9.5, 9.5, 0.22, 32), new THREE.MeshStandardMaterial({ color: 0x154c60, roughness: 0.16, metalness: 0.56, envMap, envMapIntensity: 1.35 })); water.position.set(cx, 0.43, cz); scene.add(water);
    const fountain = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2, 2.2, 10), new THREE.MeshStandardMaterial({ color: 0x8e958f, roughness: 0.6 })); fountain.position.set(cx, 1.5, cz); scene.add(fountain);
    const parkRand=createSeededRandom(7819);
    function parkPath(x,z){
      const a=Math.abs(x-cx),b=Math.abs(z-cz);
      return a<5.5 || b<5.5 || Math.abs(Math.max(a,b)-25)<3.5 || Math.abs(Math.max(a,b)-42)<3.5;
    }
    for(const radius of [25,42])for(const side of [-1,1]){
      for(const axis of ['x','z']){
        const path=new THREE.Mesh(new THREE.BoxGeometry(axis==='x'?5:radius*2+5,0.085,axis==='x'?radius*2+5:5),sidewalkMat);
        path.position.set(cx+(axis==='x'?side*radius:0),0.224,cz+(axis==='z'?side*radius:0));
        path.receiveShadow=true;scene.add(path);
        solidBounds(path.position.x,path.position.z,axis==='x'?5:radius*2+5,axis==='x'?radius*2+5:5,0.18,0.267,true);
      }
    }
    const benchPoints=[];
    for(let side=0;side<4;side++){
      const angle=Math.PI/4+side*Math.PI/2;
      const x=cx+Math.sin(angle)*13,z=cz+Math.cos(angle)*13;
      benches.add(x,z,angle+Math.PI,0.18,true);benchPoints.push({x,z});
    }
    for(const radius of [25,42])for(let side=0;side<4;side++)for(const along of [-13,13]){
      const angle=side*Math.PI/2,x=cx+Math.sin(angle)*(radius-3.5)+Math.cos(angle)*along;
      const z=cz+Math.cos(angle)*(radius-3.5)-Math.sin(angle)*along;
      if(!sportsFootprint(x-cx,z-cz,1.5)){benches.add(x,z,angle,0.18);benchPoints.push({x,z});}
    }
    const nearBench=(x,z)=>benchPoints.some(p=>Math.hypot(p.x-x,p.z-z)<2.6);
    const trunkGeo=new THREE.CylinderGeometry(0.22,0.43,1,9);
    const branchGeo=new THREE.CylinderGeometry(0.08,0.23,1,7);
    const crownGeo=new THREE.SphereGeometry(1,16,12);
    const points=crownGeo.attributes.position;
    for(let i=0;i<points.count;i++){
      const x=points.getX(i),y=points.getY(i),z=points.getZ(i);
      const jitter=1+0.095*Math.sin(x*7+y*9+z*11)+0.035*Math.cos(x*21-z*19);
      points.setXYZ(i,x*jitter,y*jitter,z*jitter);
    }
    crownGeo.computeVertexNormals();
    const bark=document.createElement('canvas');
    bark.width=128;bark.height=256;
    const barkCtx=bark.getContext('2d');
    barkCtx.fillStyle='#4d3727';barkCtx.fillRect(0,0,128,256);
    for(let i=0;i<150;i++){
      const x=parkRand()*128,w=0.4+parkRand()*3;
      barkCtx.fillStyle=i%3===0?'#846047':'#291e18';
      barkCtx.globalAlpha=0.3+parkRand()*0.5;
      barkCtx.fillRect(x,parkRand()*256,w,20+parkRand()*220);
    }
    const barkMap=new THREE.CanvasTexture(bark);barkMap.encoding=THREE.sRGBEncoding;
    barkMap.wrapS=barkMap.wrapT=THREE.RepeatWrapping;barkMap.repeat.set(3,2);
    const leaf=document.createElement('canvas');leaf.width=leaf.height=256;
    const leafCtx=leaf.getContext('2d');
    leafCtx.fillStyle='#aaaaaa';leafCtx.fillRect(0,0,256,256);
    for(let i=0;i<4600;i++){
      const x=parkRand()*256,y=parkRand()*256,gray=60+Math.floor(parkRand()*130);
      leafCtx.fillStyle='rgb('+gray+','+gray+','+gray+')';
      leafCtx.beginPath();leafCtx.ellipse(x,y,0.9+parkRand()*2.4,0.4+parkRand()*1.1,parkRand()*Math.PI,0,Math.PI*2);leafCtx.fill();
    }
    const leafMap=new THREE.CanvasTexture(leaf);leafMap.encoding=THREE.sRGBEncoding;
    leafMap.wrapS=leafMap.wrapT=THREE.RepeatWrapping;leafMap.repeat.set(3,2);leafMap.anisotropy=4;
    const trunkMat=new THREE.MeshStandardMaterial({map:barkMap,roughness:0.98});
    const leafMat=new THREE.MeshStandardMaterial({map:leafMap,color:0xffffff,roughness:0.96});
    const trunkMesh=new THREE.InstancedMesh(trunkGeo,trunkMat,70);
    const branchMesh=new THREE.InstancedMesh(branchGeo,trunkMat,550);
    const crowns=new THREE.InstancedMesh(crownGeo,leafMat,1100);
    let trunkCount=0,branchCount=0,crownCount=0;
    const treeQuat=new THREE.Quaternion(),treeScale=new THREE.Vector3(),treeMatrix=new THREE.Matrix4();
    const branchAxis=new THREE.Vector3(0,1,0),delta=new THREE.Vector3(),treeColor=new THREE.Color();
    const planted=[];
    const foliage=[0x38532b,0x485a30,0x3c6339,0x2b4b31,0x73623a];
    for(let attempt=0;attempt<260 && trunkCount<44;attempt++){
      const x=cx+(parkRand()-0.5)*92,z=cz+(parkRand()-0.5)*92;
      if(parkPath(x,z)||nearBench(x,z)||inPlayArea(x-cx,z-cz,1)||sportsFootprint(x-cx,z-cz,1.8)||Math.hypot(x-cx,z-cz)<16||planted.some(p=>Math.hypot(x-p.x,z-p.z)<4.9))continue;
      planted.push({x,z});
      const h=4.8+parkRand()*3.3,scale=0.85+parkRand()*0.35;
      treeQuat.identity();
      treeMatrix.compose(new THREE.Vector3(x,0.18+h/2,z),treeQuat,treeScale.set(scale,h,scale));
      trunkMesh.setMatrixAt(trunkCount++,treeMatrix);
      solidBounds(x,z,0.68*scale,0.68*scale,0.18,h+0.3,true);
      for(let j=0;j<7;j++){
        const a=j*2.399+parkRand()*0.8;
        const from=new THREE.Vector3(x,0.18+h*(0.48+parkRand()*0.28),z);
        const reach=1.05+parkRand()*1.5;
        const to=new THREE.Vector3(x+Math.cos(a)*reach,h+0.9+parkRand()*1.1,z+Math.sin(a)*reach);
        delta.subVectors(to,from);
        treeQuat.setFromUnitVectors(branchAxis,delta.clone().normalize());
        treeMatrix.compose(from.clone().lerp(to,0.5),treeQuat,treeScale.set(scale,delta.length(),scale));
        branchMesh.setMatrixAt(branchCount++,treeMatrix);
        const branchBounds=new THREE.Box3().setFromPoints([from,to]).expandByScalar(0.15);
        branchBounds.noGrapple=true;colliders.push(branchBounds);
        const r=1.25+parkRand()*0.95;
        treeQuat.setFromAxisAngle(branchAxis,parkRand()*Math.PI*2);
        treeMatrix.compose(to,treeQuat,treeScale.set(r,r*(0.75+parkRand()*0.38),r*0.94));
        crowns.setMatrixAt(crownCount,treeMatrix);
        crowns.setColorAt(crownCount++,treeColor.setHex(foliage[Math.floor(parkRand()*foliage.length)]));
        solidBounds(to.x,to.z,r*1.45,r*1.45,to.y-r*0.7,to.y+r*0.7,true);
      }
      treeQuat.identity();treeMatrix.compose(new THREE.Vector3(x,h+1.8,z),treeQuat,treeScale.set(2.1,1.9,1.9));
      crowns.setMatrixAt(crownCount,treeMatrix);crowns.setColorAt(crownCount++,treeColor.setHex(foliage[1]));
      solidBounds(x,z,2.8,2.8,h+0.3,h+3.3,true);
    }
    addTreeSoil(districts,soilMat,planted);
    for(const [mesh,count] of [[trunkMesh,trunkCount],[branchMesh,branchCount],[crowns,crownCount]]){
      mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
      mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);
    }
    // A solid basin lip and fountain core keep players out of the water.
    const rim=new THREE.Mesh(new THREE.TorusGeometry(9.75,0.36,8,48),new THREE.MeshStandardMaterial({color:0x777d81,roughness:0.7}));
    rim.rotation.x=Math.PI/2;rim.position.set(cx,0.66,cz);scene.add(rim);
    for(let i=0;i<32;i++){
      const a=i*Math.PI/16;
      solidBounds(cx+Math.cos(a)*9.75,cz+Math.sin(a)*9.75,2.0,2.0,0.25,1.02,true);
    }
    solidBounds(cx,cz,3.1,3.1,0.4,2.65,true);
    const parkLampPosts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.12, 0.16, 4.5, 8), parkLampMat, 12);
    const parkLampGlobes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.45, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd99a }), 12);
    let lampCount=0;
    for (let i = 0; i < 12; i++) {
      const a = (i + 0.5) * Math.PI / 6, x = cx + Math.cos(a) * 37, z = cz + Math.sin(a) * 37;
      if(sportsFootprint(x-cx,z-cz,1))continue;
      solidBounds(x,z,0.34,0.34,0.18,4.7,true);
      parkLamps.push({x,y:4.85,z,angle:Math.atan2(cx-x,cz-z),ground:.18});
      treeQuat.identity();
      parkLampPosts.setMatrixAt(lampCount, new THREE.Matrix4().compose(new THREE.Vector3(x, 2.45, z), treeQuat, treeScale.set(1, 1, 1)));
      parkLampGlobes.setMatrixAt(lampCount++, new THREE.Matrix4().compose(new THREE.Vector3(x, 4.85, z), treeQuat, treeScale.set(1, 1, 1)));
    }
    parkLampPosts.count=parkLampGlobes.count=lampCount;
    parkLampPosts.instanceMatrix.needsUpdate = true; parkLampGlobes.instanceMatrix.needsUpdate = true; scene.add(parkLampPosts, parkLampGlobes);
    const bushGeo=crownGeo;
    const bushMat=leafMat;
    const bushMesh = new THREE.InstancedMesh(bushGeo, bushMat, 84);
    const bushMatrix = new THREE.Matrix4(), bushPos = new THREE.Vector3(), bushScale = new THREE.Vector3(), bushQuat = new THREE.Quaternion();
    const bushColor = new THREE.Color();
    const bushColors=[0x28452a,0x385330,0x456138,0x4a5c32];
    let bushCount = 0;
    for (let i = 0; i < 84; i++) {
      const angle = parkRand() * Math.PI * 2, radius = 15 + parkRand() * 30;
      const x = cx + Math.cos(angle) * radius, z = cz + Math.sin(angle) * radius, size = 0.5 + parkRand() * 0.8;
      if(parkPath(x,z)||nearBench(x,z)||inPlayArea(x-cx,z-cz,1)||sportsFootprint(x-cx,z-cz,1.8)||planted.some(p=>Math.hypot(x-p.x,z-p.z)<1.5))continue;
      bushPos.set(x, 0.18 + 0.72 * size, z); bushScale.set(size * (0.9 + parkRand() * 0.5), size * 0.8, size); bushQuat.setFromAxisAngle(new THREE.Vector3(0, 1, 0), parkRand() * Math.PI);
      bushMatrix.compose(bushPos, bushQuat, bushScale); bushMesh.setMatrixAt(bushCount, bushMatrix); bushMesh.setColorAt(bushCount++, bushColor.setHex(bushColors[Math.floor(parkRand() * bushColors.length)]));
      solidBounds(x,z,size*1.3,size*1.3,0.18,0.18+size*1.35,true);
    }
    bushMesh.count = bushCount;
    bushMesh.instanceMatrix.needsUpdate = true; if (bushMesh.instanceColor) bushMesh.instanceColor.needsUpdate = true; scene.add(bushMesh);
    // r128 culls an InstancedMesh using its geometry's local sphere.
    // These geometries belong only to the park. Use one conservative bound
    // covering every instance, including both users of the canopy geometry.
    const parkBatches=[trunkMesh,branchMesh,crowns,bushMesh,parkLampPosts,parkLampGlobes];
    const parkBounds=new THREE.Box3(),instanceBounds=new THREE.Box3();
    for(const batch of parkBatches){
      batch.geometry.computeBoundingBox();
      for(let i=0;i<batch.count;i++){
        batch.getMatrixAt(i,treeMatrix);
        parkBounds.union(instanceBounds.copy(batch.geometry.boundingBox).applyMatrix4(treeMatrix));
      }
    }
    const parkSphere=parkBounds.getBoundingSphere(new THREE.Sphere());
    for(const batch of parkBatches){
      batch.geometry.boundingSphere=parkSphere;
      batch.frustumCulled=true;
    }
    parkSports=buildParkSports(scene,cx,cz,colliders);
    const plaque = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.6, 8), new THREE.MeshStandardMaterial({ color: 0x26333a, metalness: 0.6, roughness: 0.42 })); plaque.position.set(cx + 45, 1.6, cz + 10); scene.add(plaque);
    solidBounds(cx+45,cz+10,0.12,8,0.3,2.9,true);
    const signCanvas = document.createElement('canvas'); signCanvas.width = 512; signCanvas.height = 128;
    const signCtx = signCanvas.getContext('2d'); signCtx.fillStyle = '#101b1a'; signCtx.fillRect(0, 0, 512, 128); signCtx.fillStyle = '#d4bb79'; signCtx.font = 'bold 42px Arial'; signCtx.textAlign = 'center'; signCtx.fillText('ROBINSON PARK', 256, 78);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(signCanvas), side: THREE.DoubleSide })); sign.position.set(cx + 44.92, 2.25, cz + 10); sign.rotation.y = Math.PI / 2; scene.add(sign);
  }

  function addCreatorBalloon() {
    const airship = new THREE.Group();
    // Place it beyond the central rooftops and near the default view line.
    airship.position.set(29, 227, -154);
    for(let i=-6;i<6;i++){
      const fraction=Math.min(Math.abs(i),Math.abs(i+1))/6;
      const scale=Math.sqrt(1-fraction*fraction);
      solidBounds(29,-154,72*scale+1,50*scale+1,227+i*4,231+i*4,true);
    }
    solidBounds(29,-154,7.5,6,194.35,197.65,true);
    for(const dx of [-3,3])for(const dz of [-2.25,2.25])
      solidBounds(29+dx,-154+dz,.12,.12,196.25,203.75,true);
    const envelope = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshStandardMaterial({ color: 0x982d3c, roughness: 0.38, metalness: 0.28, emissive: 0x26080e, emissiveIntensity: 0.32 })
    );
    envelope.scale.set(36, 24, 25);
    airship.add(envelope);

    // Print the lettering on a curved texture band so it follows
    // the envelope instead of floating as a separate sign in front of it.
    const signCanvas = document.createElement('canvas'); signCanvas.width = 3072; signCanvas.height = 512;
    const ctx = signCanvas.getContext('2d');
    const signTexture = new THREE.CanvasTexture(signCanvas);
    signTexture.encoding = THREE.sRGBEncoding;
    signTexture.wrapS = THREE.RepeatWrapping;
    signTexture.repeat.set(2, 1);
    function paintCredit() {
      ctx.fillStyle='#190e28';
      ctx.fillRect(0,0,3072,512);
      ctx.fillStyle='#ffb341';
      for(const y of [18,488]) ctx.fillRect(0,y,3072,7);
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.shadowColor='#ff572e';
      ctx.shadowBlur=18;
      ctx.fillStyle='#ffd783';
      ctx.font='800 110px Cinzel, Georgia, serif';
      ctx.fillText('✦   M A D E   B Y   ✦',1536,117);
      ctx.fillStyle='#fff4c6';
      ctx.font='900 215px "Barlow Condensed", Impact, sans-serif';
      ctx.fillText('SRIDHAR RAJASEKAR',1536,310,1910);
      ctx.shadowBlur=0;
      signTexture.needsUpdate=true;
    }
    paintCredit();
    document.fonts.ready.then(paintCredit);
    const signMat = new THREE.MeshBasicMaterial({ map: signTexture, toneMapped: false, depthWrite: true, polygonOffset: true, polygonOffsetFactor: -1 });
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
        bandUvs.push(1 - i / bandSegments, row / bandRows);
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
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36,6,4),beaconMaterials[0],96);
    for(let i=0;i<96;i++) {
      const a=i*Math.PI/24;
      bulbs.setMatrixAt(i,new THREE.Matrix4().makeTranslation(33.6*Math.cos(a),i<48?10:-10,23.4*Math.sin(a)));
    }
    airship.add(bulbs);
    scene.add(airship);
  }

  // Central Wayne / Gotham Clock Tower (Tall landmark)
  let ctY = addSolidBox(0, 0, 28, 28, 0, 75, gothicStoneMat, true);
  ctY = addSolidBox(0, 0, 22, 22, ctY, 62, charcoalTowerMat, true);
  ctY = addSolidBox(0, 0, 15, 15, ctY, 48, gothicStoneMat, true, true, true);
  addRooftopGargoyle(5, 6.0, ctY);
  addLobby(0, 0, 28, 28, 0, true);

  // A wide Gotham: a detailed core (-5..5) and a simpler outer ring.
  const shopBlocks = []; // lower retail blocks keep their shopfronts
  const billboards = [];
  function buildLandmark({x,z,kind,name}) {
    const tier=(dx,dz,w,d,y,h,style)=>addDecoTier(x+dx,z+dz,w,d,y,h,style,true,true);
    const base=kind==='docks'?16:kind==='cathedral'?38:64;
    const roof=tier(0,0,36,34,0.42,base,kind==='clock'?0:2);
    addLobby(x,z,36,34,0.42,true);
    function pin(dx,dz,y,h,w) {
      archBox('spire',x+dx,y+h/2,z+dz,w,h,w);
      inst('beacon',x+dx,y+h,z+dz,0.65,0.65,0.65);
      roofPerches.push(new THREE.Vector3(x+dx,y+h+.325,z+dz));
    }
    if(kind==='clock') {
      const neck=tier(0,0,24,24,roof,166,0);
      const crown=tier(0,0,19,19,neck,24,3);
      pin(0,0,crown,48,14);
      const face=document.createElement('canvas');
      face.width=face.height=512;
      const c=face.getContext('2d');
      c.translate(256,256);
      c.fillStyle='#ffda88';
      c.beginPath(); c.arc(0,0,256,0,Math.PI*2); c.fill();
      c.fillStyle='#151326';
      for(let n=0;n<60;n++) {
        c.fillRect(-4,-241,8,n%5?14:41);
        c.rotate(Math.PI/30);
      }
      c.rotate(-Math.PI/3); c.fillRect(-9,-133,18,146);
      c.rotate(Math.PI/2); c.fillRect(-6,-182,12,195);
      const dial=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(face)});
      const circle=new THREE.CircleGeometry(8.1,48);
      for(let i=0;i<4;i++) {
        const angle=i*Math.PI/2;
        const clock=new THREE.Mesh(circle,dial);
        clock.position.set(x+Math.sin(angle)*10.6,neck+12,z+Math.cos(angle)*10.6);
        clock.rotation.y=angle;
        scene.add(clock);
        solidBounds(clock.position.x,clock.position.z,i%2?.1:16.2,i%2?16.2:.1,neck+3.9,neck+20.1,true);
      }
    } else if(kind==='observatory') {
      const drum=tier(0,0,30,30,roof,36,1);
      const dome=new THREE.Mesh(new THREE.SphereGeometry(14,32,16,0,Math.PI*2,0,Math.PI/2),copperMat);
      dome.position.set(x,drum,z);
      scene.add(dome);
      for(let i=0;i<7;i++) {
        const radius=14*Math.cos(i*Math.PI/14);
        solidBounds(x,z,radius*2,radius*2,drum,drum+14*Math.sin((i+1)*Math.PI/14));
      }
      const telescope=new THREE.Mesh(new THREE.CylinderGeometry(1.65,2,17,16),trimMat);
      telescope.position.set(x,drum+13,z+10);
      telescope.rotation.x=0.88;
      const rim=new THREE.Mesh(new THREE.CylinderGeometry(2,2,1.2,24),goldAccentMat);
      rim.position.y=8.5;
      const lens=new THREE.Mesh(new THREE.CircleGeometry(1.62,24),
        new THREE.MeshBasicMaterial({color:0x489add}));
      lens.rotation.x=-Math.PI/2;
      lens.position.y=9.12;
      telescope.add(rim,lens);
      telescope.rotation.z=-0.38;
      scene.add(telescope);
      solidMember(colliders,telescope.localToWorld(new THREE.Vector3(0,-8.5,0)),
        telescope.localToWorld(new THREE.Vector3(0,9.12,0)),4);
      roofPerches.push(new THREE.Vector3(x,drum+14,z));
    } else if(kind==='cathedral') {
      for(const side of [-1,1]) {
        const belfry=tier(side*11,9,10,11,roof,45,3);
        pin(side*11,9,belfry,39,10);
        for(const dz of [-12,-5,2]) pin(side*15,dz,roof,16,3);
      }
      const vault=tier(0,-5,18,19,roof,18,1);
      pin(0,-5,vault,32,11);
      const glass=document.createElement('canvas');
      glass.width=glass.height=512;
      const c=glass.getContext('2d');
      c.translate(256,256);
      c.fillStyle='#171626';
      c.fillRect(-256,-256,512,512);
      c.strokeStyle='#efbb67';
      c.lineWidth=6;
      for (const radius of [246,232,158,50]) {
        c.beginPath();
        c.arc(0,0,radius,0,Math.PI*2);
        c.stroke();
      }
      for(let i=0;i<16;i++) {
        c.fillStyle=i%2?'#795de6':'#267dd2';
        c.beginPath();
        c.ellipse(141,0,85,22,0,0,Math.PI*2);
        c.fill();
        c.stroke();
        c.rotate(Math.PI/8);
      }
      c.fillStyle='#ffb032';
      c.beginPath(); c.arc(0,0,39,0,Math.PI*2); c.fill();
      const rose=new THREE.Mesh(new THREE.CircleGeometry(7.3,48),
        new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(glass)}));
      rose.position.set(x,roof+9,z+5.2);
      scene.add(rose);
      solidBounds(x,z+5.2,14.6,.1,roof+1.7,roof+16.3,true);
    } else {
      // Riveted gantries, counterweights, cables and suspended cargo hooks.
      for(const side of [-1,1]) {
        const dx=side*10;
        for(const leg of [-1,1]) {
          archBox('bronze',x+dx+leg*2,roof+17,z,1.3,34,3);
          solidBounds(x+dx+leg*2,z,1.3,3,roof,roof+34);
        }
        for(let h=2;h<34;h+=4){
          archBox('rib',x+dx,roof+h,z,4,0.52,1.3);
          solidBounds(x+dx,z,4,1.3,roof+h-.26,roof+h+.26,true);
        }
        archBox('bronze',x+dx,roof+34,z+6,4,2,32);
        solidBounds(x+dx,z+6,4,32,roof+33,roof+35);
        archBox('towerFar3',x+dx,roof+37,z-6,5,4,6);
        solidBounds(x+dx,z-6,5,6,roof+35,roof+39,true);
        solidBounds(x+dx,z+20,.16,.16,roof+18.5,roof+33.5,true);
        solidBounds(x+dx,z+20,1.5,1.5,roof+17.25,roof+18.75,true);
        archBox('rib',x+dx,roof+26,z+20,0.16,15,0.16);
        archBox('bronze',x+dx,roof+18,z+20,1.5,1.5,1.5);
        inst('beacon',x+dx,roof+35.5,z+21,0.7,0.7,0.7);
      }
    }
    const board=document.createElement('canvas');
    board.width=1024; board.height=112;
    const ctx=board.getContext('2d');
    ctx.fillStyle='#101525'; ctx.fillRect(0,0,1024,112);
    ctx.textAlign='center'; ctx.fillStyle='#ffdb8b';
    ctx.font='bold 66px Georgia, serif';
    ctx.fillText(name,512,79,970);
    const plaque=new THREE.Mesh(new THREE.PlaneGeometry(22,2.4),
      new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(board)}));
    plaque.position.set(x,8,z+18);
    scene.add(plaque);
    solidBounds(x,z+18,22,.12,6.8,9.2,true);
  }

  function buildBlock(gx, gz, random, detailed) {
    const cx = gx * blockSpacing, cz = gz * blockSpacing;
    archBox('sidewalk', cx, 0.21, cz, 42, 0.42, 42);
    solidBounds(cx, cz, 42, 42, 0, 0.42, true);

    {
      [
        [42, 0.22, cx, cz - 20.9], [42, 0.22, cx, cz + 20.9],
        [0.22, 41.58, cx - 20.9, cz], [0.22, 41.58, cx + 20.9, cz]
      ].forEach(([w, d, x, z]) => curbInstances.push({ w, h: 0.12, d, x, y: 0.48, z }));
    }
    const site=districtSites.find(item=>item.x===cx && item.z===cz);
    if (site) buildLandmark(site);
    else if (!landmarks.some(item=>item.x===cx && item.z===cz)) addDecoTower(cx, cz, random, detailed);
  }

  // Preserve the special downtown landmarks, park, and existing street grid.
  for (let gx = -5; gx <= 5; gx++) {
    for (let gz = -5; gz <= 5; gz++) {
      if (gx === 0 && gz === 0) continue;
      if (gx === 0 && gz === -1) { addJusticeHall(0, -blockSpacing); continue; }
      if (gx === 1 && gz === 0) { addWayneTower(blockSpacing, 0); continue; }
      if (gx >= 3 && gx <= 4 && gz >= 3 && gz <= 4) continue;
      buildBlock(gx, gz, rand, true);
    }
  }
  const distantRandom = createSeededRandom(555);
  for (let gx = -outerGridRadius; gx <= outerGridRadius; gx++) {
    for (let gz = -outerGridRadius; gz <= outerGridRadius; gz++) {
      if (Math.max(Math.abs(gx), Math.abs(gz)) > 5) buildBlock(gx, gz, distantRandom, false);
    }
  }
  // Align the mainland grid with the four existing bridge approaches.
  const coast = Math.floor((mainlandOuter - 21) / blockSpacing);
  const inland = Math.ceil((mainlandEdge + 21) / blockSpacing);
  const terminalX = inland * blockSpacing;
  let terminalY = 0.42;
  for (let x = -coast; x <= coast; x++) for (let z = -coast; z <= coast; z++) {
    if (Math.max(Math.abs(x), Math.abs(z)) < inland) continue;
    if ((Math.abs(x)===inland && z===0) || (Math.abs(z)===inland && x===0)) {
      const cx=x*blockSpacing,cz=z*blockSpacing;
      let roof=0.42;
      addSolidBox(cx,cz,42,42,0,roof,sidewalkMat);
      for(const [w,h] of [[34,55],[26,42],[20,31]])
        roof=addSolidBox(cx,cz,w,w,roof,h,gothicStoneMat,true,false,w===20);
      terminalY=roof;
      addLobby(cx,cz,34,34,0.42,true);
    } else buildBlock(x, z, distantRandom, false);
  }
  flushArchitecture();
  addRobinsonPark(blockSpacing * 3.5, blockSpacing * 3.5);
  benches.build(districts);
  addCreatorBalloon();

  const curbGeo = new THREE.BoxGeometry(1, 1, 1);
  const curbMatrices=curbInstances.map(c => {
    _sidewalkPos.set(c.x, c.y, c.z); _sidewalkQuat.identity(); _sidewalkScale.set(c.w, c.h, c.d);
    solidBounds(c.x,c.z,c.w,c.d,c.y-c.h/2,c.y+c.h/2,true);
    return new THREE.Matrix4().compose(_sidewalkPos, _sidewalkQuat, _sidewalkScale);
  });
  districts.add(curbGeo,curbMat,curbMatrices,520,false,true);

  const roadRepairs=addStreetRepairs(districts,streetMat,{blockSpacing,outerGridRadius,inland,coast});
  scene.userData.streetInstances={tiles:streetTiles,repairPatches:roadRepairs};

  const batmobile=createBatmobile(scene,envMap);
  const jokermobile=personalCars(scene,batmobile);
  const street = buildStreetLife(scene, { stations:landmarks,parkSports,puddleAt, fleet, batmobile, jokermobile, districts, blocks: shopBlocks, billboards, blockSpacing, envMap, colliders, bridgeRoutes, parkLamps, outerGridRadius, inland, coast,waterfront:[islandHalf,mainlandEdge],benchSeats:benches.seats });
  buildRoofProps();

  // Traffic (moving cars on every street) comes from streetLife.js
  const cars = street.cars;

  return {
    trafficReady:street.trafficReady,sky, moonLight, reflection, puddleAt, fleet, batmobile, jokermobile, ranRed: street.ranRed, pedestrianSpeedLimit:street.pedestrianSpeedLimit, pedestrianBlocked:street.pedestrianBlocked, responderMayProceed:street.responderMayProceed, sabotageSignals:street.sabotageSignals, updateDistricts: (camera,shadowRefresh)=>{districts.update(camera,shadowCell,shadowRefresh);updateVesselViews(camera);}, bridgeRoutes, blockSpacing, outerGridRadius, inland, coast, takeCar: street.takeCar, leaveCar: street.leaveCar, preserveCar: street.preserveCar, terminalX, terminalY, colliders, roofPerches, helipads, cars,
    sportsBounds:()=>parkSports?.movingBounds||[], updatePedestrians: street.updatePedestrians, updateTraffic: street.updateTraffic, civilians:street.civilians, dogs:street.dogs, hitCivilian:street.hitCivilian, reportPanic:street.reportPanic, queueWitnessCall:street.queueWitnessCall, captureWitnessFootage:street.captureWitnessFootage, drainWitnessCalls:street.drainWitnessCalls, holdMedicalVictim:street.holdMedicalVictim, takeMedicalVictim:street.takeMedicalVictim, witnessPosition:street.witnessPosition, interviewWitness:street.interviewWitness, releaseWitness:street.releaseWitness, resetCivilians:street.resetCivilians,
    updateHarbor, updateLighting, boatBounds, islandHalf, mainlandEdge, mainlandOuter, waterLevel, spawnY: ctY + 2
  };
}
