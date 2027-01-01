import {shadeFabric} from './wetFabric.js';
// batmanRig.js
// batman.glb is a single static mesh. This gives it a skeleton at load time, with smooth "skin weights"
// worked out from each vertex's distance to the arm, leg, torso and head bones, so the limbs can move
// and the skin and cape bend with them instead of tearing.
// Coordinates are in the model's own units (about 2.24 tall, feet at y = 0, front is +z).

const SEGMENTS = [
  { b: 0, a: [0, 0.92, 0], c: [0, 1.2, 0] },              // hips
  { b: 1, a: [0, 1.2, 0], c: [0, 1.72, 0] },              // chest
  { b: 2, a: [0, 1.78, 0.02], c: [0, 2.2, 0.02] },        // head
  { b: 3, a: [0.42, 1.75, 0], c: [0.68, 1.5, 0.08] },     // upper arm  (+x)
  { b: 4, a: [-0.42, 1.75, 0], c: [-0.68, 1.5, 0.08] },   // upper arm  (-x)
  { b: 5, a: [0.68, 1.5, 0.08], c: [0.95, 1.27, 0.15] },  // forearm    (+x)
  { b: 6, a: [-0.68, 1.5, 0.08], c: [-0.95, 1.27, 0.15] },// forearm    (-x)
  { b: 7, a: [0.14, 0.98, 0], c: [0.14, 0.52, 0.03] },    // thigh      (+x)
  { b: 8, a: [-0.14, 0.98, 0], c: [-0.14, 0.52, 0.03] },  // thigh      (-x)
  { b: 9, a: [0.14, 0.52, 0.03], c: [0.14, 0, 0.05] },    // shin       (+x)
  { b: 10, a: [-0.14, 0.52, 0.03], c: [-0.14, 0, 0.05] }  // shin       (-x)
];
const ARM_BONES = [3, 4, 5, 6], LEG_BONES = [7, 8, 9, 10];

function distToSegment(px, py, pz, a, c) {
  const abx = c[0] - a[0], aby = c[1] - a[1], abz = c[2] - a[2];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * abx + (py - a[1]) * aby + (pz - a[2]) * abz) / (abx * abx + aby * aby + abz * abz)));
  return Math.hypot(px - (a[0] + abx * t), py - (a[1] + aby * t), pz - (a[2] + abz * t));
}

export function computeSkinData(pos) {
  const n = pos.length / 3;
  const skinIndex = new Uint16Array(n * 4), skinWeight = new Float32Array(n * 4);
  for (let v = 0; v < n; v++) {
    const x = pos[v * 3], y = pos[v * 3 + 1], z = pos[v * 3 + 2];
    const isCape = z < -0.28;                                   // the cape sheet hangs behind the body
    // Blend the boot into its shin at the ankle, keeping each sole rigid.
    if (!isCape && y < .19) {
      const side = x < 0 ? 1 : 0;
      skinIndex[v*4] = 11 + side;
      skinIndex[v*4+1] = 9 + side;
      skinWeight[v*4+1] = THREE.MathUtils.smoothstep(y,.085,.19);
      skinWeight[v*4] = 1 - skinWeight[v*4+1];
      continue;
    }
    const ws = SEGMENTS.map((s) => {
      const d = distToSegment(x, y, z, s.a, s.c);
      let w = 1 / Math.pow(d + 0.035, 3);
      if (isCape) {
        if (LEG_BONES.includes(s.b) || s.b === 2) w = 0;        // the cape never follows the legs or head
        else if (ARM_BONES.includes(s.b)) w *= Math.pow(Math.max(0, 1 - d / 0.4), 2);   // only the part near an arm follows it
      }
      return { b: s.b, w };
    }).sort((p, q) => q.w - p.w).slice(0, 4);
    const total = ws.reduce((sum, e) => sum + e.w, 0) || 1;
    ws.forEach((e, k) => { skinIndex[v * 4 + k] = e.b; skinWeight[v * 4 + k] = e.w / total; });
  }
  return { skinIndex, skinWeight };
}

export function buildRiggedBatman(geometry, material) {
  const { skinIndex, skinWeight } = computeSkinData(geometry.attributes.position.array);
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  const bone = (name, x, y, z, parent) => { const b = new THREE.Bone(); b.name = name; b.position.set(x, y, z); if (parent) parent.add(b); return b; };
  const hips = bone('hips', 0, 1.0, 0);
  const chest = bone('chest', 0, 0.2, 0, hips);
  const head = bone('head', 0, 0.58, 0.02, chest);
  const uaP = bone('upperArm+', 0.42, 0.55, 0, chest), uaN = bone('upperArm-', -0.42, 0.55, 0, chest);
  const faP = bone('forearm+', 0.26, -0.25, 0.08, uaP), faN = bone('forearm-', -0.26, -0.25, 0.08, uaN);
  const thP = bone('thigh+', 0.14, -0.02, 0, hips), thN = bone('thigh-', -0.14, -0.02, 0, hips);
  const shP = bone('shin+', 0, -0.46, 0.03, thP), shN = bone('shin-', 0, -0.46, 0.03, thN);
  const ftP = bone('foot+', 0, -.39, .02, shP), ftN = bone('foot-', 0, -.39, .02, shN);
  const list = [hips, chest, head, uaP, uaN, faP, faN, thP, thN, shP, shN, ftP, ftN];
  const mat = material.clone();
  mat.skinning = true;
  mat.side = THREE.DoubleSide;
  // Pin the shoulder seam and propagate two wind waves down the existing cape.
  // Evaluate in bind space before skinning, without uploading vertex buffers.
  const wind = { value: new THREE.Vector3() };
  const capeRun = { value: new THREE.Vector3() };
  const capeAir = { value: new THREE.Vector4(0,0,0,0) };
  const soak = {value:0};
  mat.onBeforeCompile = shader => {
    shadeFabric(shader, soak, false);
    shader.uniforms.capeWind = wind;
    shader.uniforms.capeRun = capeRun;
    shader.uniforms.capeAir = capeAir;
    shader.vertexShader = 'uniform vec3 capeWind; uniform vec3 capeRun; uniform vec4 capeAir;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float hem = smoothstep(0.22, 0.48, -position.z) * smoothstep(0.0,1.52,1.82-position.y);
      float wing = capeWind.z * smoothstep(0.28,0.53,-position.z);
      float span = smoothstep(0.0,0.78,abs(position.x));
      float phase = capeWind.x - 5.0 * hem + 2.4 * position.x;
      float gust = (sin(phase) + 0.38*sin(phase*2.3+position.x*4.0))*(1.0-0.42*soak);
      float lift = capeWind.y;
      transformed.y += hem * (0.115 + 0.38*lift + (0.085+0.095*lift)*gust);
      transformed.z -= hem * (0.10 + 0.42*lift + 0.11*gust);
      transformed.x += hem * (0.085*sin(phase*0.6)+position.x*lift*0.42);
      // Delay the stride wave towards the tips. Let the outside edge
      // rise as the heavier lower part swings wide around a corner.
      float flow = capeRun.x;
      float sweep = capeRun.y * hem;
      float ripple = flow * sin(capeRun.z - 4.2*hem + 1.5*position.x);
      // Gather the fabric behind the shoulders into moving folds.
      float folds = flow * sin(11.0*position.x + 1.4*ripple - 2.0*hem);
      transformed.x += hem * (sweep + 0.085*ripple - 0.28*flow*position.x);
      transformed.y += hem * (0.22*sweep*position.x + 0.09*ripple + 0.065*folds - flow*(0.08*gust + 0.16*span));
      transformed.z -= hem * (0.09*flow + 0.04*folds + 0.055*ripple - 0.06*flow*gust);
      // Unfurl the original scalloped hem and sweep the tips forward.
      float trail = clamp((-position.z-0.29)/1.06,0.0,1.0);
      vec3 glide = vec3(
        position.x*(2.5+1.35*trail),
        1.7-2.6*trail+span*trail*1.36+(position.y-0.66)*0.36
          +0.24*pow(trail,5.0)*abs(sin(position.x*18.0)),
        -0.33-0.48*trail+0.24*span+0.09*gust*trail
      );
      // Keep the shoulders anchored. As the body pitches forward, lift
      // acts along local -Z and the spread tips flex more than the center.
      float flutter = capeAir.x*sin(capeAir.w-6.0*trail+3.5*position.x);
      float billow = 0.22*capeAir.y+0.085*flutter+capeAir.z*position.x*0.26;
      transformed.y += hem*billow;
      transformed.z -= hem*(0.19*capeAir.x+0.06*flutter);
      glide.z -= trail*(0.42+span)*billow;
      glide.y += trail*0.08*flutter;
      // Weight pulls the loose folds down, but keep the glide span intact.
      transformed=mix(transformed,position,0.38*soak);
      glide.z += trail*soak*(0.13+0.09*span);
      transformed=mix(transformed,glide,wing);
      transformed.x += mix(hem*hem,trail,wing)*(capeAir.z+0.055*flutter);
    `);
  };
  const mesh = new THREE.SkinnedMesh(geometry, mat);
  mesh.add(hips);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.frustumCulled = false;
  return { mesh, bones: { soak, wind, capeRun, capeAir, hips, chest, head, uaP, uaN, faP, faN, thP, thN, shP, shN, ftP, ftN } };
}