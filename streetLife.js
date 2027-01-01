import {stationBays,reservesBay} from './stationParking.js';
import {merge} from './mergeGeometry.js';
import {gaitState,stepGait,impactPose} from './npcMotion.js?v=112';
import {createCrimeFootage} from './crimeFootage.js';
import {createWitnessCalls} from './witnessCalls.js?v=100';
import {createCrowdPanic} from './crowdPanic.js?v=107';
import {sportsFootprint} from './parkSports.js?v=103';
import {playAreas,createDogModels} from './parkActivities.js';
import {lampLayout} from './vehicleLampLayout.js';
import {streetSolids,pedestrianSpace} from './streetCollision.js?v=105';
import {crowdDetail} from './crowdDetail.js?v=93';
import {createTireSpray} from './tireSpray.js?v=87';
import {fixtures,lampMist} from './streetDetail.js?v=108';
import {roadClosures,directedLane} from './trafficControl.js?v=109';
import {fleetViews} from './fleetModels.js?v=107';
import {createCurbParking} from './curbParking.js?v=110';
import {createTransitStops} from './transitStops.js';
import {createParkingPeople} from './parkingPeople.js?v=112';
import {trafficPaints,paintForTrafficId} from './trafficPaint.js?v=106';
import {updateBrakeLights,resetVehicleLights} from './vehicleLights.js';
import {createPedestrianTraffic,createRoadPedestrians} from './pedestrianTraffic.js?v=109';
import {createTrafficPass} from './trafficPass.js?v=90';
import {createTrafficTurns,intersectionSpeed,turnaroundSpeed} from './trafficTurns.js?v=127';
import { junctions, signalMounts, trafficGrid } from './junctions.js?v=109';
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
  build(scene, districts) {
    if (districts && !this.col.length) {
      districts.add(this.geo,this.mat,this.m,385,false,false);
      return;
    }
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
  g.shadowColor = color; g.shadowBlur = 5; g.fillStyle = color;
  g.fillText(text,256,68,476);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  return t;
}

// Lit shelves behind the glass. The same texture is tinted per shop.
function displayGlass(){
  const c=document.createElement('canvas');c.width=384;c.height=256;
  const g=c.getContext('2d'),rand=seeded(137);
  const light=g.createLinearGradient(0,0,0,256);
  light.addColorStop(0,'#3d4149');light.addColorStop(.18,'#f4eadd');light.addColorStop(1,'#57545c');
  g.fillStyle=light;g.fillRect(0,0,384,256);
  for(let i=0;i<3;i++){
    const y=128+i*49;
    g.fillStyle='#262a31';g.fillRect(8,y,368,6);
    for(let x=12;x<356;x+=17){
      const h=11+rand()*25;
      g.fillStyle=rand()>.4?'#141620aa':'#52494988';g.fillRect(x,y-h,9+rand()*6,h);
    }
  }
  g.fillStyle='#fff';
  for(let i=0;i<3;i++)g.fillRect(28+i*122,34,75,5);
  const map=new THREE.CanvasTexture(c);map.encoding=THREE.sRGBEncoding;
  return new THREE.MeshBasicMaterial({map});
}

export function buildStreetLife(scene, { stations,parkSports,puddleAt, fleet, batmobile, jokermobile, districts, blocks, billboards, blockSpacing, envMap, colliders, bridgeRoutes = [], parkLamps=[], outerGridRadius, inland, coast,waterfront=[],benchSeats=[] }) {
  const rand = seeded(2024);
  const pick = (arr) => arr[Math.floor(rand() * arr.length)];
  const box = new THREE.BoxGeometry(1, 1, 1), plane = new THREE.PlaneGeometry(1, 1), cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 8);
  const std = (color, rough = 0.8, metal = 0.1) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  const bright = () => new THREE.MeshBasicMaterial({ color: 0xffffff });          // colour comes from each instance

  const details=fixtures(merge,at,box);
  const casting=new THREE.MeshStandardMaterial({vertexColors:true,metalness:.52,roughness:.47});
  const frontage=new Batch(details.frontage,casting);
  const stairs=new Batch(details.stairs,casting),rails=new Batch(details.rails,casting);
  // ---------------- Shop fronts ----------------
  const recess = new Batch(box, std(0x1b1512, 0.9));
  const glass = new Batch(box, displayGlass());
  const door = new Batch(box, std(0x2a1b12, 0.85));
  const awning = new Batch(box, std(0xffffff, 0.85));
  const blade = new Batch(box, bright());
  const fascia=LABELS.map(([text,color])=>{
    const map=signTexture(text,color);
    return new Batch(plane,new THREE.MeshStandardMaterial({map,emissive:0xffffff,
      emissiveMap:map,emissiveIntensity:1.42,roughness:.35}));
  });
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
        let [x,z]=place(b,ry,u,n);
        frontage.add(x,y0,z,1,1,1,ry);
        [x,z]=place(b,ry,u,n+.12);
        recess.add(x, y0 + 1.85, z, 5.3, 3.7, 0.3, ry);
        [x, z] = place(b, ry, u + 0.7, n + 0.3);
        glass.add(x, y0 + 1.65, z, 3.2, 2.2, 0.06, ry, 0, 0, pick(GLASS));
        [x, z] = place(b, ry, u - 1.8, n + 0.3);
        door.add(x, y0 + 1.25, z, 1.0, 2.5, 0.1, ry);
        [x, z] = place(b, ry, u, n + 0.8);
        awning.add(x, y0 + 3.0, z, 5.2, 0.1, 1.5, ry, 0.3, 0, pick(AWN));
        [x, z] = place(b, ry, u, n + 0.32);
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
          rails.add(x,y+.5,z,1,1,1,ry);
          solid(x,y+.05,z,Math.abs(Math.cos(ry))*3.1+.09,.9,Math.abs(Math.sin(ry))*3.1+.09);
          [x, z] = place(b, ry, u + dirn * 0.2, n + 0.55);
          stairs.add(x,y+1.8,z,1,1.4,1,ry+(dirn<0?Math.PI:0));
          solid(x,y,z,Math.abs(Math.cos(ry))*2+.8,3.6,Math.abs(Math.sin(ry))*2+.8);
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
  const pole = new Batch(details.pole, std(0x20242e, 0.5, 0.6));
  const lampHead = new Batch(box, new THREE.MeshPhysicalMaterial({ color: 0x252a32, emissive: 0xff8b2a, emissiveIntensity: 0.17, roughness: 0.34, metalness: 0.6 }));
  const lampArm = new Batch(cyl, std(0x252a32, 0.38, 0.72));
  const lampLens = new Batch(box, new THREE.MeshBasicMaterial({ color: 0xffdda3 }));
  const hydrant = new Batch(details.hydrant,casting);
  const bin = new Batch(cyl, std(0x3a404c, 0.7, 0.4));
  const inPark = (x,z) => (x === 3 || x === 4) && (z === 3 || z === 4);
  const grid = [];
  for (let gx = -5; gx <= 5; gx++) for (let gz = -5; gz <= 5; gz++) if ((gx || gz) && !inPark(gx,gz)) grid.push({ cx: gx * blockSpacing, cz: gz * blockSpacing });

  for (const { cx, cz } of grid) {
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

  // Register the large physical street fittings before the city builds its
  // spatial collision index. Decorative light strips stay non-solid.
  function solid(x,y,z,w,h,d){
    const b=new THREE.Box3(new THREE.Vector3(x-w/2,y,z-d/2),new THREE.Vector3(x+w/2,y+h,z+d/2));
    b.noGrapple=true;colliders.push(b);
  }
  for(const batch of [pole,hydrant,bin,backing,metal,awning,blade,lampArm,lampHead,lampLens]){
    for(const matrix of batch.m){
      const b=new THREE.Box3(new THREE.Vector3(-0.5,-0.5,-0.5),new THREE.Vector3(0.5,0.5,0.5)).applyMatrix4(matrix);
      b.noGrapple=true;colliders.push(b);
    }
  }
  for(let i=-coast;i<=coast;i++)for(let j=-coast;j<=coast;j++){
    const r=Math.max(Math.abs(i),Math.abs(j));
    if(r<=5 || (r>outerGridRadius && r<inland))continue;
    for(const side of [-1,1]){
      solid(i*blockSpacing+side*20,0.42,j*blockSpacing+side*15,0.22,5.8,0.22);
      solid(i*blockSpacing+side*20.45,6.11,j*blockSpacing+side*15,1.25,.22,.55);
    }
  }
  const mount=signalMounts(bridgeRoutes,blockSpacing);
  for(let i=-coast-1;i<=coast;i++)for(let j=-coast-1;j<=coast;j++){
    const r=Math.max(Math.abs(i+0.5),Math.abs(j+0.5));
    if(r>outerGridRadius+0.5&&r<inland-0.5)continue;
    if(i===3&&j===3)continue;
    // Match the four rotated mast arms, signals and crosswalk signs.
    for(let k=0;k<4;k++){
      const {c,s,px,pz,arm,ax,az,hx,hz}=mount((i+.5)*blockSpacing,(j+.5)*blockSpacing,k);
      solid(px,0,pz,.22,6.3,.22);
      solid(px,2.35,pz,c ? .57 : .37,.8,c ? .37 : .57);
      solid(ax,6.125,az,c ? arm : .15,.15,c ? .15 : arm);
      solid(hx+.15*s,4.59,hz+.15*c,c ? .59 : .73,1.6,c ? .73 : .59);
    }
  }

  // Reuse one set of buffers around the observer. Routes and pedestrians
  // use absolute simulation time so they continue past the visible radius.
  function pool(geometry, material, capacity, tinted = false) {
    const mesh = new THREE.InstancedMesh(geometry, material, capacity);
    mesh.count = 0;
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (tinted) {
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 3), 3);
      mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
    }
    scene.add(mesh);
    return mesh;
  }
  function upload(mesh) {
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) return;
    for (const attr of [mesh.instanceMatrix, mesh.instanceColor]) if (attr) {
      attr.updateRange.count = mesh.count * attr.itemSize;
      attr.needsUpdate = true;
    }
  }
  const drains=pool(details.drain,casting,256),covers=pool(details.cover,casting,128);
  const mist=lampMist(pool);
  function illuminate(x,y,z,angle,ground=0,roll=0){
    stamp(mist.beams,x,y,z,angle);
    stamp(mist.glow,x+Math.sin(angle)*3.3,ground+.052,z+Math.cos(angle)*3.3,angle,undefined,0,1,roll);
  }
  const roadParts = [];
  for (const side of [-1, 1]) {
    for (let u = -15; u <= 15; u += 7.5)
      roadParts.push({ geo: box, m: at(u, 0.025, side * 0.2).scale(new THREE.Vector3(3.2, 0.03, 0.14)), c: 0x94701e });
    for (let i = -4; i <= 4; i++)
      roadParts.push({ geo: box, m: at(side * 19.5, 0.025, i * 1.6).scale(new THREE.Vector3(3, 0.03, 0.7)), c: 0x909399 });
  }
  const markingMaterial=new THREE.MeshLambertMaterial({
    vertexColors:true,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3
  });
  markingMaterial.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec2 paintPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      paintPosition=(modelMatrix*instanceMatrix*vec4(position,1.)).xz;
    `);
    shader.fragmentShader='varying vec2 paintPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`
      #include <color_fragment>
      vec2 chip=floor(paintPosition*36.);
      float grain=fract(sin(dot(chip,vec2(127.1,311.7)))*43758.5453);
      float footprint=max(length(dFdx(paintPosition)),length(dFdy(paintPosition)));
      float detail=1.-smoothstep(.015,.10,footprint);
      float wear=(.74+.25*grain)*mix(.46,1.,smoothstep(.065,.11,grain));
      diffuseColor.rgb*=mix(.86,wear,detail);
    `);
  };
  markingMaterial.customProgramCacheKey=()=> 'worn-lane-paint';
  markingMaterial.extensions={derivatives:true};
  const markings=pool(merge(roadParts),markingMaterial,1024);
  const streetLights = pool(merge([
    { geo: details.pole, m: at(0, 2.9, 0).scale(new THREE.Vector3(0.18, 5.8, 0.18)), c: 0x343941 },
    { geo: box, m: at(0, 5.8, 0.25).scale(new THREE.Vector3(0.13, 0.14, 0.76)), c: 0x393e44 },
    { geo: box, m: at(0, 5.8, 0.65).scale(new THREE.Vector3(0.55, 0.22, 0.88)), c: 0x30353c }
  ]), new THREE.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.65}),1024);
  const streetLightLenses=pool(new THREE.BoxGeometry(.42,.035,.66),new THREE.MeshBasicMaterial({color:0xffdca1}),1024);
  // The observer's block changes less often than the camera. Preserve the
  // full block data so a turn can reveal instances without rebuilding roads.
  let roadsChanged=true;
  function roadBatch(mesh){
    const target=mesh.instanceMatrix.array,source=new Float32Array(target.length);
    const active=new Uint8Array(target.length/16);
    mesh.geometry.computeBoundingSphere();
    const matrix=new THREE.Matrix4(),bounds=[];
    let dirty=false,count=0;
    return {
      capture(){
        count=mesh.count;dirty=true;roadsChanged=true;
        source.set(target.subarray(0,count*16));
        for(let i=0;i<count;i++){
          mesh.getMatrixAt(i,matrix);
          const bound=bounds[i]??=new THREE.Sphere();
          bound.copy(mesh.geometry.boundingSphere).applyMatrix4(matrix);
        }
      },
      refresh(camera){
        for(let i=0;i<count;i++){
          const {center:p,radius}=bounds[i];
          const show=!camera||inView(p.x,p.y-1,p.z,radius+(active[i]?3:1));
          if(show!==Boolean(active[i])){dirty=true;active[i]=Number(show);}
        }
        if(!dirty)return;
        let offset=0;
        for(let i=0;i<count;i++)if(active[i]){
          for(let j=i*16;j<i*16+16;j++)target[offset++]=source[j];
        }
        mesh.count=offset/16;upload(mesh);dirty=false;
      }
    };
  }
  const roadBatches=[markings,streetLights,streetLightLenses,drains,covers,mist.beams,mist.glow].map(roadBatch);
  const routes = [];
  const park = blockSpacing * 3.5;
  const flat = () => 0;
  // Join the two land grids only on actual bridges. Split the two
  // avenues through Robinson Park into separate turnaround circuits.
  for (const axis of ['x','z']) for (let i = -coast - 1; i <= coast; i++) {
    const offset = (i + 0.5) * blockSpacing;
    const bridge = bridgeRoutes.find(b => b.axis === axis && b.offset === offset);
    const edge = (coast + 0.5) * blockSpacing;
    const quay = (outerGridRadius + 0.5) * blockSpacing;
    const shore = (inland - 0.5) * blockSpacing;
    const spans = [];
    if (Math.abs(offset) >= shore) spans.push([-edge, edge]);
    else {
      let lo = -quay, hi = quay;
      if (bridge?.sign === -1) lo = -edge;
      else spans.push([-edge, -shore]);
      if (bridge?.sign === 1) hi = edge;
      else spans.push([shore, edge]);
      if (offset === park) spans.push([lo, park - blockSpacing], [park + blockSpacing, hi]);
      else if (Math.abs(offset) <= quay) spans.push([lo, hi]);
    }
    for (const [min, max] of spans) {
      const roadHeight = bridge ? u => bridge.roadHeight(u * bridge.sign - bridge.islandHalf) : flat;
      const speed = 10 + rand() * 5;
      // Turn in the last block before the perpendicular waterfront avenue.
      // This leaves the corner clear for cars travelling across it.
      const turnaround=18;
      const cycle = 2 * ((max - min - turnaround*2) / speed + Math.PI * 3.2 / turnaroundSpeed);
      routes.push({ axis, offset, minAlong: min + turnaround, maxAlong: max - turnaround,
        roadHeight, islandHalf: 0, sign: 1, speed, cycle, phase: rand(),
        count: Math.ceil(2 * (max - min) / 90) });
    }
  }

  // Extend avenues to terminal junctions only where a perpendicular street
  // exists. The old turnaround remains available at genuine dead ends.
  const roadsByAxis=new Map();
  for(const route of routes){
    const key=route.axis+':'+route.offset;
    if(!roadsByAxis.has(key))roadsByAxis.set(key,[]);
    roadsByAxis.get(key).push(route);
  }
  for(const route of routes){
    const otherAxis=route.axis==='x'?'z':'x';
    for(const sign of [-1,1]){
      const field=sign<0?'minAlong':'maxAlong',junction=route[field]+sign*18;
      const crossing=(roadsByAxis.get(otherAxis+':'+junction)||[]).some(other=>
        route.offset>=other.minAlong-18&&route.offset<=other.maxAlong+18);
      if(crossing)route[field]+=sign*14;
    }
    route.cycle=2*((route.maxAlong-route.minAlong)/route.speed+Math.PI*3.2/turnaroundSpeed);
  }

  // ---------------- Cars ----------------
  const carBody = merge([
    { geo: box, m: at(0, 0.56, 0).scale(new THREE.Vector3(4.6, 0.54, 1.92)) },
    { geo: box, m: at(-0.25, 1.12, 0).scale(new THREE.Vector3(2.15, 0.5, 1.6)) },
    { geo: box, m: at(1.52, 0.85, 0, 0, 0, -0.13).scale(new THREE.Vector3(1.42, 0.16, 1.8)) },
    { geo: box, m: at(-2.05, 0.37, 0).scale(new THREE.Vector3(0.32, 0.16, 1.5)) },
    { geo: box, m: at(-1.35, 0.84, 0).scale(new THREE.Vector3(0.12, 0.08, 1.5)) }
  ]);
  const carDark = merge([
    { geo: box, m: at(-0.2, 1.32, 0).scale(new THREE.Vector3(2.0, 0.42, 1.76)) },
    ...[[1.4, 0.95], [1.4, -0.95], [-1.4, 0.95], [-1.4, -0.95]].map(([x, z]) => ({ geo: new THREE.CylinderGeometry(0.38, 0.38, 0.3, 12), m: at(x, 0.38, z, Math.PI / 2, 0, 0) }))
  ]);
  const carLights = merge([
    ...[0.65, -0.65].map((z) => ({ geo: box, m: at(-2.32, 0.72, z).scale(new THREE.Vector3(0.1, 0.2, 0.4)), c: 0xff2a2a }))
  ]);
  const PAINTS=trafficPaints;
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x0a0d14, roughness: 0.3, metalness: 0.6 });
  const lightMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  // Bridge traffic uses the same cars, lights, and collider dimensions as
  // ordinary city traffic. The route sampler supplies straight lanes and
  // the fallback turnaround at genuinely disconnected road ends.
  const closures=roadClosures(scene),order={stopGap:Infinity,emergencyCorridor:false};
  const laneRadius = 3.2;
  const cruiseFactors=[.94,1.01,1.03,.92,.83,.76,.64,.66,1.07,1.12,1.17];
  const arcLength = Math.PI * laneRadius;
  function updateBridgeCar(car, dt) {
    const route = car.bridgeRoute, straight = route.maxAlong - route.minAlong;
    const straightTime = straight / car.speed;
    const turnTime = arcLength / turnaroundSpeed;
    const cycleTime = 2 * (straightTime + turnTime);
    car.routeTime = (car.routeTime + dt) % cycleTime;
    // Every vehicle has the same time profile, so they slow down for the
    // turnarounds and retain their spacing even as they change speed.
    let t = car.routeTime, d;
    if (t < straightTime) d = t * car.speed;
    else if ((t -= straightTime) < turnTime) d = straight + t * turnaroundSpeed;
    else if ((t -= turnTime) < straightTime) d = straight + arcLength + t * car.speed;
    else d = straight * 2 + arcLength + (t - straightTime) * turnaroundSpeed;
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

  const isParkingLand=(x,z)=>{
    const bx=Math.round(x/blockSpacing),bz=Math.round(z/blockSpacing),r=Math.max(Math.abs(bx),Math.abs(bz));
    return (r<=outerGridRadius||r>=inland&&r<=coast)&&!inPark(bx,bz);
  };
  const emergencyBays=stationBays(stations,blockSpacing);
  const reserved=(x,z)=>reservesBay(emergencyBays,x,z);
  const busStops=createTransitStops(routes,blockSpacing,(x,z)=>isParkingLand(x,z)&&!emergencyBays.some(b=>Math.round(b.x/blockSpacing)*blockSpacing===x&&Math.round(b.z/blockSpacing)*blockSpacing===z));
  const stopPosts=new Batch(box,std(0x303743,.52,.6));
  const stationMarkings=new Batch(box,new THREE.MeshStandardMaterial({color:0x9a7735,roughness:.9,polygonOffset:true,polygonOffsetFactor:-2}));
  for(const bay of new Map(emergencyBays.map(b=>[b.x+':'+b.z,b])).values()){
    const horizontal=bay.axis==='x';
    for(const end of [-4.5,4.5])stationMarkings.add(bay.x+(horizontal?end:0),.028,bay.z+(horizontal?0:end),horizontal?.11:2.9,.02,horizontal?2.9:.11);
    stationMarkings.add(bay.x+(horizontal?0:-Math.sign(bay.x-bay.center)*1.45),.028,bay.z+(horizontal?-Math.sign(bay.z-bay.center)*1.45:0),horizontal?9:.11,.02,horizontal?.11:9);
  }
  stationMarkings.build(scene,districts);
  const stopSigns=new Batch(plane,new THREE.MeshBasicMaterial({map:signTexture('BUS STOP','#7fdcff')}));
  const stopBays=new Batch(box,new THREE.MeshStandardMaterial({color:0xc7a047,roughness:.8,polygonOffset:true,polygonOffsetFactor:-2}));
  for(const stop of busStops.stops.values()){
    solid(stop.x,.425,stop.z,.085,2.55,.085);
    solid(stop.x,2.63,stop.z,1.42*Math.abs(Math.cos(stop.heading))+.12,.5,1.42*Math.abs(Math.sin(stop.heading))+.12);
    stopPosts.add(stop.x,1.70,stop.z,.085,2.55,.085);
    for(const side of [-1,1])stopSigns.add(stop.x+side*.055*Math.sin(stop.heading),2.88,
      stop.z+side*.055*Math.cos(stop.heading),1.42,.5,1,stop.heading+(side<0?Math.PI:0));
    const along=stop.block,across=stop.route.offset+stop.side*7.65;
    stopBays.add(stop.axis==='x'?along:across,.026,stop.axis==='z'?along:across,
      stop.axis==='x'?15:.14,.024,stop.axis==='z'?15:.14);
  }
  [stopPosts,stopSigns,stopBays].forEach(batch=>batch.build(scene,districts));

  // parked cars along the kerbs (solid, but the grapple ignores them)
  const parked = [];
  const claimed = new Set();
  const freeCars = [];
  const views=fleetViews(scene);
  const spray=createTireSpray(scene,puddleAt);
  function vehicle(parkedOnly=false){
    const car={mesh:new THREE.Object3D(),halfW:2.4,halfD:1.05,height:1.55,travel:0};
    views.assign(car,parkedOnly);
    if(parkedOnly)car.headlights=false;
    return car;
  }
  for (const { cx, cz } of grid) {
    for (const [ry, sx, sz] of [[0, 0, 1], [0, 0, -1], [Math.PI / 2, 1, 0], [Math.PI / 2, -1, 0]]) {
      for (let u = -15; u <= 15; u += 6) {
        if (rand() > 0.22) continue;
        rand(); // Preserve the seeded distribution of parked cars.
        if (sz===1 && ((cx===-116 && cz===58) || (cx===116 && cz===-116))) continue;
        const x = cx + (sx ? sx * 22.4 : u), z = cz + (sz ? sz * 22.4 : u);
        // Local +X is the nose. Face along the adjacent right-hand lane.
        const rot = sx ? -sx*Math.PI/2 : sz>0?Math.PI:0;
        const car = vehicle(true);
        car.mesh.position.set(x, 0, z);
        car.mesh.rotation.y = rot;
        car.paint = pick(PAINTS);
        if(!reserved(x,z)&&!busStops.reserved(x,z,rot))parked.push(car);

      }
    }
  }

  const parkingRandom = seeded(1842);
  for (let x = -coast; x <= coast; x++) for (let z = -coast; z <= coast; z++) {
    const r = Math.max(Math.abs(x), Math.abs(z));
    if (r <= 5 || (r > outerGridRadius && r < inland)) continue;
    if (parkingRandom() < 0.4) continue;
    const car = vehicle(true);
    car.mesh.position.set(x * blockSpacing + (parkingRandom() - 0.5) * 20, 0, z * blockSpacing + 22.4);
    parkingRandom();
    car.mesh.rotation.y = Math.PI;
    car.paint = PAINTS[Math.floor(parkingRandom() * PAINTS.length)];
    if(!reserved(car.mesh.position.x,car.mesh.position.z)&&!busStops.reserved(car.mesh.position.x,car.mesh.position.z,car.mesh.rotation.y))parked.push(car);
  }

  [frontage,stairs,rails,recess, glass, door, awning, blade, ...fascia, metal, backing, pole, lampArm, lampHead, lampLens, hydrant, bin].forEach((b) => b.build(scene,districts));

  const body = pool(carBody, new THREE.MeshPhysicalMaterial({
    roughness: 0.22, metalness: 0.62, clearcoat: 1, clearcoatRoughness: 0.05, envMap
  }), 2048, true);
  const distantCars = pool(merge([
    {geo:box,m:at(0,0.62,0).scale(new THREE.Vector3(4.6,0.83,1.94))},
    {geo:box,m:at(-0.25,1.22,0).scale(new THREE.Vector3(2.12,0.54,1.7))}
  ]),std(0xffffff,0.3,0.5),2048,true);
  const wheels = pool(carDark, darkMat, 2048);
  const lights = pool(carLights, lightMat, 2048);
  const indicators=pool(new THREE.BoxGeometry(.15,.12,.24),new THREE.MeshBasicMaterial({color:0xffa01e}),2048);
  const headlamps=pool(new THREE.BoxGeometry(.13,.16,.38),new THREE.MeshBasicMaterial({color:0xffffff}),4096,true);
  const rearLamps=pool(new THREE.BoxGeometry(.13,.15,.38),new THREE.MeshBasicMaterial({color:0xffffff}),4096,true);
  const taxiCanvas=document.createElement('canvas');taxiCanvas.width=128;taxiCanvas.height=48;
  const taxiCtx=taxiCanvas.getContext('2d');taxiCtx.fillStyle='#ffd65a';taxiCtx.fillRect(0,0,128,48);
  taxiCtx.fillStyle='#281b12';taxiCtx.font='bold 32px Arial';taxiCtx.textAlign='center';taxiCtx.textBaseline='middle';taxiCtx.fillText('TAXI',64,25);
  const taxiTexture=new THREE.CanvasTexture(taxiCanvas);taxiTexture.encoding=THREE.sRGBEncoding;
  const taxiSigns=pool(new THREE.BoxGeometry(.34,.19,.60),new THREE.MeshStandardMaterial({map:taxiTexture,emissive:0xffbb39,emissiveIntensity:.35}),1024);
  const reverseLamps=pool(new THREE.BoxGeometry(.13,.11,.20),new THREE.MeshBasicMaterial({color:0xe9f5ff}),4096);
  const cars = [], nearbyBlocks = [], blockRoutes=new Map();
  let time = 0, lastX, lastZ;
  let personScale=1,personWidth=1,personOriginX=0,personOriginY=0,personOriginZ=0,personLift=0;
  let lastStampYaw=NaN,lastStampCos=1,lastStampSin=0;
  function stamp(mesh, x, y, z, yaw, color, tilt = 0, heightScale = 1, roll = 0) {
    if(mesh.count>=mesh.instanceMatrix.count)return;
    // Write the scaled YXZ basis straight to the instance buffer. Most
    // accessories have no roll or tilt, so only evaluate those when needed.
    const a=tilt?Math.cos(tilt):1,b=tilt?Math.sin(tilt):0;
    if(yaw!==lastStampYaw){lastStampYaw=yaw;lastStampCos=Math.cos(yaw);lastStampSin=Math.sin(yaw);}
    const c=lastStampCos,d=lastStampSin;
    const e=roll?Math.cos(roll):1,f=roll?Math.sin(roll):0;
    const w=personWidth,h=personScale*heightScale;
    const i=mesh.count++,m=mesh.instanceMatrix.array,k=i*16;
    m[k]=(c*e+d*f*b)*w; m[k+1]=a*f*w; m[k+2]=(c*f*b-d*e)*w; m[k+3]=0;
    m[k+4]=(d*e*b-c*f)*h; m[k+5]=a*e*h; m[k+6]=(d*f+c*e*b)*h; m[k+7]=0;
    m[k+8]=a*d*w; m[k+9]=-b*w; m[k+10]=a*c*w; m[k+11]=0;
    m[k+12]=personOriginX+(x-personOriginX)*w;
    m[k+13]=personOriginY+(y-personOriginY)*personScale+personLift;
    m[k+14]=personOriginZ+(z-personOriginZ)*w;
    m[k+15]=1;
    if(color!==undefined)mesh.setColorAt(i,_c.set(color));
  }
  function refreshBlocks(x,z) {
    if (x === lastX && z === lastZ) return;
    lastX = x; lastZ = z;
    drains.count=covers.count=mist.beams.count=mist.glow.count=0;
    nearbyBlocks.length = markings.count = streetLights.count = streetLightLenses.count = 0;
    for (let i = x-10; i <= x+10; i++) for (let j = z-10; j <= z+10; j++) {
      const r = Math.max(Math.abs(i), Math.abs(j));
      if (r > coast || (r > outerGridRadius && r < inland)) continue;
      const cx = i * blockSpacing, cz = j * blockSpacing;
      const garden = inPark(i,j);
      if (!garden) {
        if(Math.abs(i-x)<=3&&Math.abs(j-z)<=3){
          const close=Math.abs(i-x)<=2&&Math.abs(j-z)<=2;
          for(const sign of [-1,1]){
            if(close){
              stamp(drains,cx+sign*21.45,.001,cz+sign*13,Math.PI/2);
              stamp(drains,cx-sign*13,.001,cz+sign*21.45,0);
            }
            if(r>5)illuminate(cx+sign*20.65,6.1,cz+sign*15,sign*Math.PI/2);
            else if(i||j)for(const u of [-9,9]){
              illuminate(cx+sign*19.05,5.92,cz+u,sign*Math.PI/2);
              illuminate(cx+u,5.92,cz+sign*19.05,sign>0?0:Math.PI);
            }
          }
          stamp(covers,cx+6,.001,cz+27.45,0);
          stamp(covers,cx+30.55,.001,cz-6,Math.PI/2);
        }
        const key=i*10000+j;
        let block=blockRoutes.get(key);
        if(!block){
          const phase=((i*71+j*131)%151+151)%151;
          const groups=Array.from({length:3},(_,group)=>{
            const householdId=i*17+j*31+group,party=household(householdId);
            const members=party.roles.map((role,member)=>({
              role,id:Math.abs(householdId*13+member),key:'block:'+cx+':'+cz+':'+group+':'+member,
              spacing:partySpacing(party,member)
            }));
            return {party,members,phase,offset:group*50.4};
          });
          block={cx,cz,groups};blockRoutes.set(key,block);
        }
        nearbyBlocks.push(block);
        if(r>5)for(const side of [-1,1]){
          const yaw=side*Math.PI/2;
          stamp(streetLights,cx+side*20,.42,cz+side*15,yaw);
          stamp(streetLightLenses,cx+side*20.65,6.10,cz+side*15,yaw);
        }
      }
      // Each block owns its south and east stripes. Fill the remaining
      // north/west boundaries at the coast and on both sides of the river.
      if (!(garden && cz+29 === park)) stamp(markings,cx,0,cz+29,0);
      if (!(garden && cx+29 === park)) stamp(markings,cx+29,0,cz,Math.PI/2);
      if (j === -coast || (j === inland && Math.abs(i)<inland) || (j === -outerGridRadius && Math.abs(i)<=outerGridRadius))
        stamp(markings,cx,0,cz-29,0);
      if (i === -coast || (i === inland && Math.abs(j)<inland) || (i === -outerGridRadius && Math.abs(j)<=outerGridRadius))
        stamp(markings,cx-29,0,cz,Math.PI/2);
    }
    const viewX=x*blockSpacing,viewZ=z*blockSpacing;
    for(const bridge of bridgeRoutes)for(const lamp of bridge.lamps||[]){
      if((lamp.x-viewX)**2+(lamp.z-viewZ)**2<200**2)illuminate(lamp.x,lamp.y,lamp.z,lamp.angle,lamp.ground,lamp.roll);
    }
    for(const lamp of parkLamps)if((lamp.x-viewX)**2+(lamp.z-viewZ)**2<200**2)illuminate(lamp.x,lamp.y,lamp.z,lamp.angle,lamp.ground,lamp.roll);
    for(const batch of roadBatches)batch.capture();
  }
  let controlled = null;
  const active = new Map();
  const routePopulation=new Map();
  const lastTrafficObserver=new THREE.Vector3(Infinity,0,Infinity);
  const solids=streetSolids(colliders,()=>scene.userData.crimeSceneBarriers||[]);
  const traffic=trafficGrid(solids.vehicle);
  const walkers=pedestrianSpace(solids,traffic,blockSpacing);
  const panic=createCrowdPanic({solids,traffic,bridges:bridgeRoutes,waterfront});
  // Reserve the fleet first so curbside spawns cannot overlap a station
  // vehicle, a larger parked model, or a solid street fixture.
  solids.refresh();
  for(const car of [batmobile,jokermobile,...fleet])traffic.reserve(car);
  for(let i=parked.length-1;i>=0;i--){
    if(traffic.blocked(parked[i]))parked.splice(i,1);
    else traffic.reserve(parked[i]);
  }
  traffic.clear();
  const pedestrianTraffic=createPedestrianTraffic();
  const roadPedestrians=createRoadPedestrians();
  const sweptPoint=new THREE.Vector3();
  function movementBlocked(car,from,oldYaw,p=car.mesh.position,yaw=car.mesh.rotation.y,margin=.35){
    if(yaw===oldYaw&&from.distanceToSquared(p)<=.32*.32){
      return traffic.blockedAt(car,p,yaw,margin,null,from,oldYaw)||roadPedestrians.blocked(car,p,yaw,from);
    }
    const delta=Math.atan2(Math.sin(yaw-oldYaw),Math.cos(yaw-oldYaw));
    // Include the swing of long bus noses and tails when turning.
    const steps=Math.max(1,Math.ceil((from.distanceTo(p)+Math.abs(delta)*Math.hypot(car.halfW,car.halfD))/.32));
    for(let i=1;i<=steps;i++){
      sweptPoint.lerpVectors(from,p,i/steps);
      const angle=oldYaw+delta*i/steps;
      if(traffic.blockedAt(car,sweptPoint,angle,margin,null,from,oldYaw)||roadPedestrians.blocked(car,sweptPoint,angle,from))return true;
    }
    return false;
  }
  let playerRoadSpeed=0;
  const signals = junctions(scene,blockSpacing,(x,z)=>{
    const r=Math.max(Math.abs(x),Math.abs(z))/blockSpacing;
    if (r>coast+0.5 || (r>outerGridRadius+0.5 && r<inland-0.5)) return false;
    return !(x===park && z===park);
  },mount);
  const turns=createTrafficTurns(routes,blockSpacing,signals,laneRadius,solids.vehicle);
  const pathBlocked=(car,p,yaw,margin)=>movementBlocked(car,car.mesh.position,car.mesh.rotation.y,p,yaw,margin);
  const trafficPass=createTrafficPass({traffic,roadPedestrians,signals,spacing:blockSpacing,laneRadius,pathBlocked});
  const curbParking=createCurbParking({traffic,roadPedestrians,spacing:blockSpacing,laneRadius,land:isParkingLand,busStops,pathBlocked,reserved});
  const parkingPeople=createParkingPeople(scene);
  let nextParkingAttempt=0,nextTransitAttempt=0;
  function takeCar(source) {
    if(source.parking)curbParking.release(source);
    source.resumeDriving=false;source.returningToStation=false;source.stationParked=false;source.stationBay=null;source.stationParkingSignal=0;source.roadLeg=null;source.goal=null;source.returnTarget=null;source.routeDestination=null;
    if (source.emergency) { controlled=source; source.claimed=true; source.siren=false;source.parkedForResponse=false;source.recoveryPass=null; return source; }
    if(source.owner){controlled=source;return source;}
    const existing = freeCars.includes(source);
    if (existing) { controlled = source; return source; }
    if (source.id !== undefined) claimed.add(source.id);
    else parked.splice(parked.indexOf(source), 1);
    const car = vehicle();
    car.mesh.position.copy(source.mesh.position);
    car.mesh.rotation.copy(source.mesh.rotation);
    car.paint = source.paint;car.taxi=source.taxi;car.taxiPassenger=false;
    car.replace=()=>views.replace(car);
    views.setVariant(car,source.variant);car.travel=source.travel;
    car.damage=source.damage||0;car.damageZones=source.damageZones?{...source.damageZones}:null;
    freeCars.push(car);
    controlled = car;
    return car;
  }
  function preserveCar(car){
    if(car.owner || car.emergency || parked.includes(car) || freeCars.includes(car))return;
    if(car.id!==undefined){claimed.add(car.id);active.delete(car.id);turns.clear(car);}
    if(car.parking)curbParking.release(car);
    car.bridgeRoute=null;car.trafficPass=null;car.moving=false;car.actualSpeed=car.pedestrianSpeed=0;resetVehicleLights(car);
    car.replace=()=>views.replace(car);freeCars.push(car);
  }
  function leaveCar() {
    if(controlled){
      controlled.claimed=false;controlled.siren=false;
      controlled.goal=controlled.curb=controlled.roadLeg=controlled.recoveryPass=controlled.avoid=controlled.returnTarget=controlled.routeDestination=null;
      controlled.serviceBusy=false;controlled.parkedForResponse=false;
      controlled.resumeDriving=true;controlled.hornTimer=0;controlled.pedestrianSpeed=0;
    }
    controlled=null;
  }

  const carMatrix=new THREE.Matrix4(),carScale=new THREE.Vector3();
  const lampMatrix=new THREE.Matrix4(),lampPosition=new THREE.Vector3(),fleetMotion=new WeakMap();
  const headOn=new THREE.Color(0xfff3d4).multiplyScalar(1.5);
  const tailColor=new THREE.Color(0x701222),brakeColor=new THREE.Color(0xff1427).multiplyScalar(1.6);
  function lamp(batch,car,x,y,z,color){
    if(batch.count>=batch.instanceMatrix.count)return;
    lampPosition.set(x,y,z).applyQuaternion(car.mesh.quaternion).add(car.mesh.position);
    lampMatrix.setPosition(lampPosition);
    if(color)batch.setColorAt(batch.count,color);
    batch.setMatrixAt(batch.count++,lampMatrix);
  }
  function vehicleSignal(car){
    return car===controlled?car.turnSignal:car.parking?curbParking.signal(car):car.trafficPass?trafficPass.signal(car.trafficPass):car.turnPlan&&(!car.pulledOver||car.turnPlan.progress!=null)?car.turnPlan.side:car.stationParkingSignal||car.roadLeg?.turn?.side||0;
  }
  function drawVehicleLights(car,native=false){
    if(car.aircraftProxy||car.isAircraftWreck)return;
    lampMatrix.makeRotationFromQuaternion(car.mesh.quaternion);
    if(car.taxi)lamp(taxiSigns,car,-.20,car.height+.095,0);
    const signal=vehicleSignal(car),blink=Math.floor(time*3)%2===0;
    if(car===controlled)car.signalBlinkTick=Math.floor(time*3);
    if(native&&car.variant===10)return;
    const layout=car.lampLayout,height=car.height*.42;
    const put=(batch,kind,i,color)=>{
      const front=kind==='head'||kind==='signalFront';
      const p=layout?.[kind]?.[i];
      lamp(batch,car,p?.x??(front?car.halfW:-car.halfW),p?.y??height,p?.z??((i?1:-1)*car.halfD*(kind==='reverse'?.32:.68)),color);
    };
    for(let i=0;i<2;i++){
      if(car.headlights!==false)put(headlamps,'head',i,headOn);
      put(rearLamps,'tail',i,car.brakeLights?brakeColor:tailColor);
      if(car.reverseLights)put(reverseLamps,'reverse',i);
      if(signal===(i?1:-1)&&blink){put(indicators,'signalFront',i);put(indicators,'signalRear',i);}
    }
  }
  function sampleFleetLights(car,dt){
    const p=car.mesh.position,yaw=car.mesh.rotation.y;
    let sample=fleetMotion.get(car);
    if(!sample){
      sample={x:p.x,z:p.z,speed:0};fleetMotion.set(car,sample);
    }
    if(car===controlled){sample.x=p.x;sample.z=p.z;sample.speed=0;return;}
    const dx=p.x-sample.x,dz=p.z-sample.z,distance=Math.hypot(dx,dz);
    // Dispatch staging can relocate a vehicle; relocation isn't reverse gear.
    const speed=distance>12?0:(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(dt,.001);
    const holding=car.siren&&distance<.025&&!car.parkedForResponse;
    if(car.towedBy||car.recoveryPending)resetVehicleLights(car);
    else updateBrakeLights(car,dt,speed,distance>12?0:sample.speed,false,holding);
    sample.x=p.x;sample.z=p.z;sample.speed=speed;
    car.pedestrianSpeed=speed;
  }
  function drawCar(car, observer) {
    const detailed=views.draw(car,observer,controlled,vehicleSignal(car),Math.floor(time*3)%2===0);
    drawVehicleLights(car,detailed);
    if(detailed)return;
    const slot=lights.count++;
    const shell = car.mesh.position.distanceToSquared(observer) < 155**2 ? body : distantCars;
    car.mesh.updateMatrix();
    carScale.set(car.halfW/2.4,car.height/1.55,car.halfD/1.05);
    carMatrix.copy(car.mesh.matrix).scale(carScale);
    shell.setMatrixAt(shell.count, carMatrix);
    shell.setColorAt(shell.count++, _c.set(car.paint).convertSRGBToLinear());
    if (shell === body) wheels.setMatrixAt(wheels.count++, carMatrix);
    lights.setMatrixAt(slot, carMatrix);
  }

  const priorityLanes=[],playerGoal=new THREE.Vector3();
  function collectPriorityLanes(observer,drivenSpeed=0){
    priorityLanes.length=0;
    for(const unit of fleet){
      if(!unit.siren||!unit.mesh.visible||unit.recoveryPending&&unit!==controlled||unit.mesh.position.distanceToSquared(observer)>455**2)continue;
      const playerControlled=unit===controlled&&(['police','fire','medical','tow'].includes(unit.emergency));
      if(unit.claimed&&!playerControlled)continue;
      const p=unit.mesh.position;
      let goal=unit.goal;
      if(playerControlled){
        const yaw=unit.mesh.rotation.y,sign=drivenSpeed<-.2?-1:1;
        const dx=Math.cos(yaw)*sign,dz=-Math.sin(yaw)*sign;
        playerGoal.copy(p);
        const axis=Math.abs(dx)>=Math.abs(dz)?'x':'z';
        playerGoal[axis]+=Math.sign(axis==='x'?dx:dz)*58;
        goal=playerGoal;
        signals.responderMayProceed(unit,goal,time);
      }
      if(!goal||unit.parkedForResponse)continue;
      const dx=goal.x-p.x,dz=goal.z-p.z;
      const axis=Math.abs(dx)>=Math.abs(dz)?'x':'z',cross=axis==='x'?'z':'x';
      const length=Math.abs(goal[axis]-p[axis]);
      if(length<1)continue;
      const direction=Math.sign(goal[axis]-p[axis]);
      const towed=unit.towing;
      const tail=towed?Math.max(5,(p[axis]-towed.mesh.position[axis])*direction+towed.halfW):5;
      const offset=Math.round((p[cross]-blockSpacing/2)/blockSpacing)*blockSpacing+blockSpacing/2;
      priorityLanes.push({axis,cross,offset,start:p[axis]-direction*tail,end:p[axis]+direction*Math.min(58,length)});
    }
  }
  function yieldToResponder(car){
    const route=car.bridgeRoute,p=car.mesh.position;
    for(const lane of priorityLanes){
      const min=Math.min(lane.start,lane.end),max=Math.max(lane.start,lane.end);
      if(route.axis===lane.axis){
        if(p[lane.axis]>=min&&p[lane.axis]<=max&&Math.abs(p[lane.cross]-lane.offset)<7)return 'pullAside';
        continue;
      }
      if(p[lane.axis]<min-5||p[lane.axis]>max+5)continue;
      const direction=Math.sign(route.axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y));
      const distance=(lane.offset-p[route.axis])*direction;
      if(distance>=15&&distance<=23)return 'hold';
    }
    return null;
  }
  // A horn asks nearby cars in the same direction to make room. The existing
  // yielding path still checks the traffic lights and occupied road space.
  function yieldToHorn(car){
    if(!controlled?.hornTimer||car.pulledOver||car.accidentHold>0)return null;
    const p=car.mesh.position,q=controlled.mesh.position,yaw=controlled.mesh.rotation.y;
    const dx=p.x-q.x,dz=p.z-q.z;
    const ahead=dx*Math.cos(yaw)-dz*Math.sin(yaw);
    const across=dx*Math.sin(yaw)+dz*Math.cos(yaw);
    if(Math.abs(p.y-q.y)>1.7||ahead<1||ahead>22||Math.abs(across)>2.7||
      Math.cos(car.mesh.rotation.y-yaw)<.92)return null;
    return 'pullAside';
  }
  function movingLeaderSpeed(car,leader){
    if(!leader)return 0;
    const other=leader.car;
    if(other.trafficPass||other.parking||other.turnPlan?.progress!=null||other.towedBy||other.pulledOver||other.siren||
      other.yieldingPedestrians||other.accidentHold>0)return 0;
    if(Math.cos(car.mesh.rotation.y-other.mesh.rotation.y)<.97)return 0;
    const speed=other===controlled?playerRoadSpeed:(other.pedestrianSpeed||other.actualSpeed||0);
    return Math.max(0,speed);
  }
  function stationaryObstruction(car,approach,leader){
    if(!leader)return null;
    const other=leader.car;
    // Let cars finish an existing turn, pass, emergency manoeuvre, or
    // protected pedestrian stop. Those are temporary traffic movements.
    if(other.trafficPass||other.parking&&['arrive','depart','mergeWait'].includes(other.parking.phase)||other.turnPlan?.progress!=null||other.towedBy)return null;
    const speed=other===controlled?Math.abs(playerRoadSpeed):Math.abs(other.pedestrianSpeed||other.actualSpeed||0);
    if(speed>1.25)return null;
    const disabled=other.accidentHold>0||other.recoveryPending||other.parkedForResponse||other.damage>=95;
    if(!disabled&&other!==controlled){
      if(other.yieldingPedestrians)return null;
      if(other.bridgeRoute){
        const light=signals.approach(other);
        if(light&&light.distance>=12&&light.distance<27&&!signals.greenFor(light,time))return null;
      }
      if(other.siren&&!other.parkedForResponse)return null;
    }
    // Keep queues at traffic lights intact, including queues behind the player.
    if(!disabled&&approach&&approach.distance-leader.forward>=12&&
      approach.distance-leader.forward<20&&!signals.greenFor(approach,time))return null;
    return leader;
  }
  function updateJamHorn(car,dt,approach,obstruction){
    if(car.vehicleBlocker!==obstruction?.car){
      car.vehicleBlocker=obstruction?.car;
      car.vehicleWait=0;car.vehicleHornCount=0;
    }
    if(car.actualSpeed>1.2||car.pulledOver||car.accidentHold>0||car.playerStop||car.towedBy){
      car.jamWait=car.vehicleWait=0;
      return;
    }
    if(obstruction&&obstruction.gap<7){
      car.vehicleWait=(car.vehicleWait||0)+dt;
      const isPlayer=obstruction.car===controlled;
      const delay=(isPlayer?1.6:2.8)+(car.id%3)*.3;
      if(car.vehicleWait>=delay&&time>=(car.nextVehicleHorn||0)){
        car.hornTick=time;car.hornTarget=isPlayer?controlled:null;
        car.vehicleHornCount=(car.vehicleHornCount||0)+1;car.lastVehicleHorn=time;
        car.nextVehicleHorn=time+3+(car.id%4)*.5;car.nextHorn=time+6;
      }
      return;
    }
    car.vehicleWait=car.vehicleHornCount=0;
    car.jamWait=(car.jamWait||0)+dt;
    // Stagger impatient drivers and avoid honking simply because a signal is red.
    if(car.jamWait<3+(car.id%5)*.6||time<(car.nextHorn||0))return;
    car.nextHorn=time+1;
    if(approach&&approach.distance>=12&&approach.distance<27&&!signals.greenFor(approach,time))return;
    const axis=car.bridgeRoute.axis,cross=axis==='x'?'z':'x',p=car.mesh.position;
    const heading=axis==='x'?Math.cos(car.mesh.rotation.y):-Math.sin(car.mesh.rotation.y);
    if(Math.abs(heading)<.9)return;
    if(!traffic.laneBlocked(axis,p[axis]+Math.sign(heading)*(car.halfW+4),p[cross],car))return;
    car.hornTick=time;car.hornTarget=null;
    car.nextHorn=time+9+(car.id%7)*1.2;
  }
  function updatePedestrianHorn(car,dt,gap,speed,waitingForSignal=false,playerBlocking=false){
    if(gap>9||speed>1.2||waitingForSignal||car.siren||car.accidentHold>0||car.pulledOver){
      if(!playerBlocking||gap>9)car.footHornCount=0;
      car.pedestrianWait=0;
      return false;
    }
    if(car.pedestrianWaitForPlayer!==playerBlocking){
      car.pedestrianWaitForPlayer=playerBlocking;car.pedestrianWait=0;car.footHornCount=0;
    }
    car.pedestrianWait=(car.pedestrianWait||0)+dt;
    const delay=(playerBlocking?1.8:3.8)+((car.id||0)%5)*.45;
    if(car.pedestrianWait>=delay&&time>=(car.nextPedestrianHorn||0)){
      car.hornTick=time;car.hornTarget=playerBlocking?'player-on-foot':null;
      if(playerBlocking){
        car.footHornCount=(car.footHornCount||0)+1;
        car.lastFootHorn=time;
      }
      car.nextPedestrianHorn=time+(playerBlocking?2.8:6)+((car.id||0)%4)*.55;
      car.nextHorn=time+6;
    }
    return true;
  }
  function pedestrianSpeedLimit(unit,goal,dt){
    const p=unit.mesh.position;
    const yaw=Math.atan2(p.z-goal.z,goal.x-p.x);
    const gap=roadPedestrians.clearance(unit,yaw);
    const limit=roadPedestrians.safeSpeed(gap,dt);
    unit.yieldingPedestrians=Number.isFinite(gap);
    updatePedestrianHorn(unit,dt,gap,Math.min(Math.abs(unit.pedestrianSpeed||0),limit),false,roadPedestrians.playerClearance(unit,yaw)<=Math.min(9,gap+1));
    return limit;
  }
  const oldTrafficPosition=new THREE.Vector3();
  let spawnCredit=0,spawnCursor=0;
  const spawnProbe={mesh:new THREE.Object3D()};
  function updateTraffic(dt, observer,freeRoam=false,drivenSpeed=0,onFoot=false,playerRadius=.75) {
    time+=dt;
    mist.time.value=time;
    mist.humidity.value=.25+.75*(scene.userData.rainIntensity||0);
    solids.refresh();
    // The player participates in road avoidance only, never in civilian combat targets.
    roadPedestrians.setPlayer(onFoot&&!controlled?observer:null,playerRadius);
    playerRoadSpeed=drivenSpeed;
    if(controlled?.hornTimer)controlled.hornTimer=Math.max(0,controlled.hornTimer-dt);
    collectPriorityLanes(observer,drivenSpeed);
    refreshBlocks(Math.round(observer.x/blockSpacing), Math.round(observer.z/blockSpacing));
    cars.length=0;
    signals.advancePriority(time);
    traffic.clear();
    for(const {kit} of closures){
      if(kit.officer.root.visible)traffic.reserve(kit.guard);
      for(const cone of kit.cones)if(cone.placed)traffic.reserve(cone);
    }
    for (const list of [parked,freeCars]) for (const car of list) {
      if (car !== controlled && car.mesh.position.distanceToSquared(observer)>390**2) continue;
      traffic.reserve(car);
      views.updateBounds(car);cars.push(car);
    }
    traffic.reserve(batmobile);traffic.reserve(jokermobile);
    for (const car of fleet) if(car.mesh.visible!==false) traffic.reserve(car);
    for (const [id,car] of active) {
      if(car.impounded)claimed.add(id);
      if (claimed.has(id) || car.mesh.position.distanceToSquared(observer)>400**2){
        if(car.parking)curbParking.release(car);
        active.delete(id);
      }
      else traffic.reserve(car);
    }
    turns.prune(active,time);
    for (const car of active.values()) {
      const oldTime=car.routeTime,previousSpeed=car.actualSpeed||0;
      oldTrafficPosition.copy(car.mesh.position);
      car.speedViolation=Math.max(0,(car.speedViolation||0)-dt);
      car.redViolation=Math.max(0,(car.redViolation||0)-dt);
      car.citationCooldown=Math.max(0,(car.citationCooldown||0)-dt);
      const oldYaw=car.mesh.rotation.y,oldPitch=car.mesh.rotation.z;
      const oldBypass=car.bypassOffset||0;
      car.motionFactor=car.motionFactor??1;
      traffic.remove(car);
      if(car.parking&&(car.accidentHold>0||car.recoveryPending||car.playerStop||car.pulledOver||car.onFire)){
        curbParking.release(car);car.nextParking=time+35;
      }
      const fleeing=car.playerStop==='flee';
      const turning=car.turnPlan?.progress!=null;
      const request=car.yieldFor;
      if(request&&(!request.siren||!request.mesh.visible||request.parkedForResponse||request.mesh.position.distanceToSquared(car.mesh.position)>30**2))car.yieldFor=null;
      const responding=!turning&&!fleeing?(car.yieldFor?'pullAside':priorityLanes.length?yieldToResponder(car):null):null;
      const currentApproach=signals.approach(car);
      const inJunction=currentApproach&&Math.abs(currentApproach.distance)<12;
      const yielding=!turning&&!fleeing&&!inJunction?responding||yieldToHorn(car):null;
      const laneOrder=!turning&&!car.trafficPass&&!car.parking?directedLane(closures,car,order,Boolean(responding),time):null;
      const directed=laneOrder!==null,held=directed&&Number.isFinite(order.stopGap);
      if(!turning){
        if(directed||car.pulledOver||yielding||car.trafficPass||car.parking)turns.clear(car,Boolean(yielding));
        else if(!car.accidentHold)turns.plan(car);
      }
      const approach=signals.approach(car);
      const playerGap=roadPedestrians.playerClearance(car);
      const leader=!turning&&!car.trafficPass&&!car.parking?traffic.leadingVehicle(car):null;
      if(!directed&&!car.parking&&!turning&&!yielding&&!fleeing&&!car.accidentHold&&previousSpeed>((car.variant===6||car.taxi)? .7:2)&&
        time>=(car.variant===6||car.taxi?nextTransitAttempt:nextParkingAttempt)&&time>=(car.nextParking||0)&&time>=(car.nextParkingCheck||0)&&
        (!leader||leader.gap>6)&&car.mesh.position.distanceToSquared(observer)<((car.variant===6||car.taxi)?235:115)**2){
        car.nextParkingCheck=time+(car.variant===6?.16:car.taxi?.4:2+(Math.abs(car.id)%4)*.2);
        if(curbParking.plan(car,observer)){if(car.variant===6||car.taxi)nextTransitAttempt=time+1.2;else nextParkingAttempt=time+3;turns.clear(car,true);}
      }
      const obstruction=stationaryObstruction(car,approach,leader);
      const leadingSpeed=movingLeaderSpeed(car,leader);
      const radius=Math.max(Math.abs(car.mesh.position.x),Math.abs(car.mesh.position.z));
      const limit=radius>waterfront[0]&&radius<waterfront[1]?80:50;
      const overtaking=!directed&&leader&&leadingSpeed>1.25&&leadingSpeed+2.7<Math.min(limit/3.6,car.speed+1.5)&&
        leader.gap>3.5&&leader.gap<15&&!car.trafficPass&&!car.parking&&!car.turnPlan&&!yielding&&!fleeing&&!car.pulledOver&&!car.accidentHold&&
        !car.playerStop&&playerGap>10&&!car.yieldingPedestrians;
      if(!overtaking||car.slowerLeader!==leader?.car){
        car.slowerLeader=overtaking?leader.car:null;car.followWait=0;
      }else car.followWait=(car.followWait||0)+dt;
      if(overtaking&&car.followWait>.65&&time>=(car.nextPassCheck||0)){
        car.nextPassCheck=time+1.1;
        car.trafficPass=trafficPass.movingPlan(car,leader,leadingSpeed,limit/3.6);
        if(car.trafficPass)turns.clear(car,true);
      }
      const canPass=!directed&&!car.trafficPass&&!car.parking&&previousSpeed<.7&&!yielding&&!turning&&!fleeing&&
        !car.pulledOver&&!car.accidentHold&&time>=(car.nextPassCheck||0);
      if(canPass){
        const footReady=car.footHornCount>=2&&time-car.lastFootHorn>=.7&&playerGap<2;
        const vehicleReady=obstruction&&obstruction.car===car.vehicleBlocker&&car.vehicleHornCount>=2&&time-car.lastVehicleHorn>=.7;
        if(footReady||vehicleReady){
          car.nextPassCheck=time+.65;
          car.trafficPass=trafficPass.plan(car,footReady?null:obstruction);
          if(car.trafficPass)turns.clear(car,true);
        }
      }
      const crossingGap=roadPedestrians.clearance(car);
      const crossingSpeed=roadPedestrians.safeSpeed(crossingGap,dt);
      // Brake far enough from a stationary vehicle to leave room for the
      // steering phase of the lane change after two warnings.
      const obstructionSpeed=obstruction?roadPedestrians.safeSpeed(Math.max(0,obstruction.gap-4.2),dt):Infinity;
      const followingSpeed=leader&&leadingSpeed>1.25?
        leadingSpeed+roadPedestrians.safeSpeed(Math.max(0,leader.gap-(3.5+leadingSpeed*.35)),dt):Infinity;
      const policeLimit=held?Math.min(5.5,roadPedestrians.safeSpeed(order.stopGap,dt)):directed?5.5:Infinity;
      const mergeSpeed=curbParking.mergeSpeed(car,dt,roadPedestrians.safeSpeed);
      const travelSpeed=Math.min(policeLimit,crossingSpeed,obstructionSpeed,followingSpeed,mergeSpeed);
      car.yieldingPedestrians=Number.isFinite(crossingGap);
      const blocked=()=>movementBlocked(car,oldTrafficPosition,oldYaw);
      let ignoreRed=false;
      if(car.variant!==6&&!directed&&!car.turnPlan&&(fleeing||!car.playerStop)&&signals.canDisobey(car,time)){
        const crossing=approach.axis+':'+approach.crossing+':'+approach.direction;
        if(car.lastSignal!==crossing){car.lastSignal=crossing;car.ignoreSignal=Math.random()<.07;}
        ignoreRed=fleeing||car.ignoreSignal;
      }else if(!approach||Math.abs(approach.distance)>22)car.lastSignal=null;
      if(car.accidentHold>0){car.accidentHold=Math.max(0,car.accidentHold-dt);}
      else if(car.parking){
        curbParking.update(car,dt,time);
      }else if(car.trafficPass){
        trafficPass.advance(car,dt);
      }else if(travelSpeed<=.01){
        // Hold the current route and turn reservation until the obstruction clears.
      }else if(turning){
        const progress=car.turnPlan.progress;
        const cruise=intersectionSpeed(car);
        const turnSpeed=Math.min(cruise,travelSpeed,previousSpeed+8*dt);
        const complete=turns.advance(car,dt*turnSpeed/cruise);
        if(blocked()){
          car.turnPlan.progress=progress;
          car.mesh.position.copy(oldTrafficPosition);car.mesh.rotation.set(0,oldYaw,oldPitch,'YXZ');
          car.turnBlockedFor=(car.turnBlockedFor||0)+dt;
          if(car.turnBlockedFor>1.3)turns.recover(car,dt,pathBlocked);
        }else{
          car.turnBlockedFor=0;
          if(complete)turns.finish(car);
        }
      }
      else if(car.pulledOver){
        const route=car.bridgeRoute,axis=route.axis==='x'?'z':'x',p=car.mesh.position;
        const old=p[axis],offset=route.offset;
        if(car.playerStop==='pull'){
          const clearing=approach&&Math.abs(approach.distance)<12;
          if(!clearing)car.stopProgress=Math.min(2,(car.stopProgress||0)+dt);
          const factor=clearing?.8:Math.max(0,1-car.stopProgress/1.2);
          if(factor>0&&!signals.mustStop(car,time,traffic,dt))updateBridgeCar(car,dt*Math.min(factor,travelSpeed/car.speed));
          else updateBridgeCar(car,0);
          const straight=route.axis==='x'?Math.abs(Math.cos(car.mesh.rotation.y))>.9:Math.abs(Math.sin(car.mesh.rotation.y))>.9;
          if(straight&&!clearing){
            const base=p[axis];
            const sign=Math.sign(base-offset||old-offset||1);
            const desired=offset+sign*5.05;
            const next=THREE.MathUtils.damp(old,desired,3.6,dt);
            p[axis]=next;car.bypassOffset=next-base;
          }
          if(blocked()){
            car.routeTime=oldTime;updateBridgeCar(car,0);
            p.copy(oldTrafficPosition);car.mesh.rotation.y=oldYaw;car.bypassOffset=oldBypass;
          }
        }else{
          p[axis]=THREE.MathUtils.damp(old,offset+Math.sign(old-offset)*5.15,3,dt);
          if(blocked())p[axis]=old;
        }
      }else if(yielding!=='hold'){
        const signalStop=signals.mustStop(car,time,traffic,dt,ignoreRed);
        const red=turns.entryBlocked(car,approach,traffic,signalStop||!signals.greenFor(approach,time),dt,time)||signalStop;
        if(red&&yielding==='pullAside'){
          const across=car.bridgeRoute.axis==='x'?'z':'x',p=car.mesh.position;
          const center=p[across]-oldBypass;
          const next=THREE.MathUtils.damp(oldBypass,Math.sign(center-car.bridgeRoute.offset||1)*1.85,3.1,dt);
          p[across]=center+next;
          if(blocked())p[across]=center+oldBypass;
          else car.bypassOffset=next;
        }else if(!red){
          const route=car.bridgeRoute,axis=route.axis,across=axis==='x'?'z':'x';
          const hazard=!obstruction&&traffic.accidentAhead(car,axis,route.offset);
          // Ease into queues and accelerate away smoothly after the lane clears.
          const direction=axis==='x'?Math.cos(oldYaw):-Math.sin(oldYaw);
          const ahead=car.mesh.position[axis]+Math.sign(direction)*Math.max(9,(car.actualSpeed||0)*.8);
          const queued=leadingSpeed<=1.25&&Math.abs(direction)>.9&&traffic.laneBlocked(axis,ahead,car.mesh.position[across],car);
          const turnDistance=car.turnPlan?Math.abs(car.turnPlan.along-car.mesh.position[axis]):Infinity;
          const turnPace=turnDistance<24?intersectionSpeed(car)/car.speed:1;
          const pace=queued?.22:fleeing?Math.min(1.65,turnPace===1?1.65:turnPace):yielding==='pullAside'?.65:hazard?.48:turnPace;
          car.motionFactor=THREE.MathUtils.damp(car.motionFactor,pace,pace<car.motionFactor?5.5:2.4,dt);
          car.motionFactor=Math.min(car.motionFactor,travelSpeed/car.speed);
          updateBridgeCar(car,dt*car.motionFactor);
          const entered=turns.enter(car);
          if(entered){
            if(blocked()){
              car.turnPlan.progress=null;car.routeTime=oldTime;updateBridgeCar(car,0);
              car.mesh.position.copy(oldTrafficPosition);car.mesh.rotation.set(0,oldYaw,oldPitch,'YXZ');car.bypassOffset=oldBypass;
            }
          }else{
            const p=car.mesh.position,base=p[across],lane=base-route.offset;
            const straight=axis==='x'?Math.abs(Math.cos(car.mesh.rotation.y))>.9:Math.abs(Math.sin(car.mesh.rotation.y))>.9;
            const target=directed&&straight?laneOrder-lane:
              straight?Math.sign(lane||1)*(yielding==='pullAside'?1.85:hazard?1.35:0):0;
            const next=directed?oldBypass+THREE.MathUtils.clamp(target-oldBypass,-dt*3,dt*3):
              THREE.MathUtils.damp(oldBypass,target,3.1,dt);
            car.bypassOffset=next;p[across]=base+next;
            if(blocked()){
              // Keep moving in the prior lane when the merge is blocked.
              const sameSide=straight&&Math.sign(base+oldBypass-route.offset)===Math.sign(lane||1);
              const fallback=directed||sameSide?oldBypass:0;
              p[across]=base+fallback;car.bypassOffset=fallback;
              if(blocked()){
                car.routeTime=oldTime;updateBridgeCar(car,0);
                p.copy(oldTrafficPosition);car.mesh.rotation.set(0,oldYaw,oldPitch,'YXZ');car.bypassOffset=oldBypass;
              }
            }
          }
        }
      }
      // Drivers already stopped behind a wreck need room to steer out
      // before advancing. Keep signal, pedestrian and vehicle checks active.
      if(directed&&(!held||order.emergencyCorridor)&&!car.pulledOver&&!car.accidentHold&&car.mesh.position.equals(oldTrafficPosition)){
        const route=car.bridgeRoute,cross=route.axis==='x'?'z':'x',p=car.mesh.position;
        const shift=THREE.MathUtils.clamp(route.offset+laneOrder-p[cross],-dt*2.5,dt*2.5);
        p[cross]+=shift;
        if(blocked())p.copy(oldTrafficPosition);
        else car.bypassOffset=oldBypass+shift;
      }
      const travelled=car.mesh.position.distanceTo(oldTrafficPosition);
      car.moving=travelled>.001;
      if(!car.moving)car.motionFactor=THREE.MathUtils.damp(car.motionFactor,0,8,dt);
      car.travel+=travelled;
      car.actualSpeed=car.pedestrianSpeed=travelled/Math.max(dt,.001);
      const waitingForSignal=Boolean(approach&&approach.distance>=12&&approach.distance<27&&!signals.greenFor(approach,time)&&!ignoreRed);
      updateBrakeLights(car,dt,car.actualSpeed,previousSpeed,travelSpeed<previousSpeed,!car.moving||car.pulledOver);
      const playerBlocking=roadPedestrians.playerClearance(car,oldYaw)<=Math.min(9,crossingGap+1);
      if(car.parking?.kind==='private'&&!car.moving&&!["arrive","depart","mergeWait"].includes(car.parking.phase))car.brakeLights=false;
      if(!directed&&!car.parking&&!car.trafficPass&&!updatePedestrianHorn(car,dt,crossingGap,car.actualSpeed,waitingForSignal,playerBlocking))updateJamHorn(car,dt,approach,obstruction);
      if(!car.citationCooldown&&car.actualSpeed*3.6>limit+1)car.speedViolation=9;
      if(!car.citationCooldown&&car.moving&&signals.crossedRed(oldTrafficPosition,car.mesh.position,time))car.redViolation=18;
      traffic.reserve(car);
      views.updateBounds(car);cars.push(car);
    }
    // Limit each route to its intended free-flow population. Delayed cars
    // keep their IDs and slots, so new traffic cannot accumulate behind them.
    const relocated=observer.distanceToSquared(lastTrafficObserver)>150**2;
    lastTrafficObserver.copy(observer);
    // Spread the 180 ms road scan across simulation frames. Relocation
    // still fills the whole arrival area immediately.
    spawnCredit+=dt*routes.length/.18;
    const scans=relocated?routes.length:Math.min(routes.length,Math.floor(spawnCredit));
    if(scans){
      spawnCredit=relocated?0:spawnCredit-scans;
      routePopulation.clear();
      for(const car of active.values())
        routePopulation.set(car.bridgeRoute,(routePopulation.get(car.bridgeRoute)||0)+1);
      // Rebuild only traffic entering the visible area. Stable IDs keep
      // delayed vehicles from respawning on top of their own queues.
      const probe=spawnProbe;
      for(let scan=0;scan<scans;scan++){
        const index=(spawnCursor+scan)%routes.length,route=routes[index];
        const across=route.axis==='x'?observer.z:observer.x;
        const delta=across-route.offset;
        const radius=Math.sqrt(Math.max(0,390**2-delta**2-observer.y**2));
        if(radius<=0)continue;
        const along=route.axis==='x'?observer.x:observer.z;
        const visibleLength=Math.max(0,Math.min(route.maxAlong,along+radius)-Math.max(route.minAlong,along-radius));
        const capacity=Math.ceil(2*visibleLength/(freeRoam?136:106))+1;
        let population=routePopulation.get(route)||0;
        for (let i=0;i<route.count && population<capacity;i++) {
          const id=index*1000+i;
          if (claimed.has(id) || active.has(id)) continue;
          probe.bridgeRoute=route;
          const variant=(index*31+i)%11;
          probe.speed=route.speed*cruiseFactors[variant];
          const cycle=2*((route.maxAlong-route.minAlong)/probe.speed+Math.PI*laneRadius/turnaroundSpeed);
          probe.routeTime=time+(i+route.phase)*cycle/route.count;
          updateBridgeCar(probe,0);
          views.setVariant(probe,variant);
          const approach=signals.approach(probe);
          const distance=probe.mesh.position.distanceToSquared(observer);
          if (distance>390**2 || (!relocated && distance<310**2) || (priorityLanes.length&&yieldToResponder(probe)) ||
            traffic.occupied(probe.mesh.position.x,probe.mesh.position.z,probe.mesh.position.y,7,probe) || traffic.blocked(probe) || roadPedestrians.blocked(probe) ||
            (approach && Math.abs(approach.distance)<18)) continue;
          const car=vehicle();
          views.setVariant(car,variant);
          car.id=id;
          car.bridgeRoute=route;
          car.speed=probe.speed;
          car.taxi=variant<=3&&((Math.imul(id,31)>>>0)%5===0);
          car.paint=car.taxi?0xf4bd27:paintForTrafficId(id);
          car.routeTime=probe.routeTime;
          updateBridgeCar(car,0);
          active.set(id,car);
          population++;
          traffic.reserve(car);
          views.updateBounds(car);cars.push(car);
        }
      }
      spawnCursor=(spawnCursor+scans)%routes.length;
    }
    trafficRenderCount=cars.length;
    const visibleFleet=fleet.filter(car=>car.mesh.visible!==false);
    cars.push(...visibleFleet,batmobile,jokermobile);
    for(const car of [...visibleFleet,batmobile,jokermobile,...freeCars]){
      if(!car.mesh.visible||car.aircraftProxy||car.isAircraftWreck||car.mesh.position.distanceToSquared(observer)>390**2)continue;
      if(!car.lampLayout&&car.mesh.children.length)car.lampLayout=lampLayout(car.mesh);
      sampleFleetLights(car,dt);
    }
    spray(dt,time,cars,observer,controlled);
  }

  // Simulation retains every car for collisions, dispatch and pedestrians.
  // The final camera is available here, so only submit visible traffic.
  let trafficRenderCount=0;
  function renderTraffic(observer,camera){
    views.begin();
    taxiSigns.count=headlamps.count=rearLamps.count=reverseLamps.count=indicators.count=lights.count=body.count=wheels.count=distantCars.count=0;
    for(let i=0;i<cars.length;i++){
      const car=cars[i],p=car.mesh.position;
      const visible=!camera||inView(p.x,p.y+car.height*.5-1,p.z,Math.hypot(car.halfW,car.halfD,car.height)+3);
      if(i<trafficRenderCount){
        if(visible||car===controlled||car.damage)drawCar(car,observer);
      }else if(visible&&car.mesh.visible&&!car.aircraftProxy&&!car.isAircraftWreck&&p.distanceToSquared(observer)<390**2){
        drawVehicleLights(car);
      }
    }
    views.end();
    for (const batch of [body,wheels,lights,distantCars,indicators,headlamps,rearLamps,reverseLamps,taxiSigns]) upload(batch);
  }

  // Dedicated sidewalk circuits keep people clear of moving vehicles.
  // Their spacing is fixed on each circuit, so no pairwise collision scan.
  const detail=crowdDetail({pool,stamp,upload,merge,at});
  const coats = [0x714934,0x324767,0x834141,0x356057,0x514456,0x38383c];
  const torsos = pool(detail.coat,std(0xffffff),1500,true);
  const heads = pool(detail.head,std(0xffffff),1500,true);
  const limbs = pool(new THREE.CylinderGeometry(.081,.061,.63,8),std(0xffffff),12000,true);
  const hair=pool(new THREE.SphereGeometry(0.157,8,5,0,Math.PI*2,0,1.55),std(0xffffff),1600,true);
  const shoes=pool(new THREE.SphereGeometry(1,8,5).scale(.078,.068,.143),std(0x181a21),3200);
  const shoulders=pool(new THREE.SphereGeometry(1,8,5).scale(0.296,0.12,0.157),std(0xffffff),1500,true);
  const collars=pool(new THREE.CylinderGeometry(0.115,0.14,0.12,8),std(0xffffff),1500,true);
  const hands=pool(new THREE.SphereGeometry(.066,7,5).scale(.88,1.23,.94),std(0xffffff),3200,true);
  const cones=pool(new THREE.CylinderGeometry(.076,.016,.21,8),std(0xc99b61),64);
  const scoops=pool(new THREE.SphereGeometry(.093,9,7),std(0xffffff),64,true);
  const cups=pool(new THREE.CylinderGeometry(.068,.052,.16,8),std(0xffffff),64,true);
  const straws=pool(new THREE.CylinderGeometry(.010,.010,.09,6),std(0xfff6d7),64);
  const bottles=pool(new THREE.CylinderGeometry(.054,.054,.19,9),std(0x80cae9),64);
  const bottleNecks=pool(new THREE.CylinderGeometry(.027,.054,.055,9),std(0xc8f4ff),64);
  const caneShaft=pool(new THREE.CylinderGeometry(.017,.024,1,8),std(0x4b3523),450);
  const caneGrip=pool(new THREE.SphereGeometry(1,8,5),std(0x2d2621),450);
  const caneTip=pool(new THREE.SphereGeometry(.035,6,5),std(0x151719),450);
  const socialWalks=[],socialPosePool=[],socialGroups=new Map(),handTransitions=new Map();
  function queuePerson(x,y,z,yaw,phase,id,key,seated,refreshment,role,groupType,look,state,reaction,dogWalker,activity){
    const index=socialWalks.length;
    const person=socialPosePool[index]??={};
    person.x=x;person.y=y;person.z=z;person.yaw=yaw;person.phase=phase;person.id=id;person.key=key;
    person.seated=seated;person.refreshment=refreshment;person.role=role;person.groupType=groupType;
    person.look=look;person.state=state;person.reaction=reaction;person.dogWalker=dogWalker;person.activity=activity;
    person.member=0;person.jump=0;person.dog=person.link=person.linkPose=person.conversation=null;
    socialWalks.push(person);return person;
  }
  const crowdAssignments=new Map();
  let lastCrowdPlan=-Infinity,lastCrowdZones=-1;
  function gatherCrimeWitnesses(observer){
    const zones=scene.userData.crimeSceneCrowds||[];
    if(!zones.length&&!crowdAssignments.size){lastCrowdZones=0;return;}
    if(zones.length===lastCrowdZones&&time-lastCrowdPlan<.12){
      for(const assignment of crowdAssignments.values())assignment.rendered=false;
      return;
    }
    lastCrowdZones=zones.length;lastCrowdPlan=time;
    const used=new Set(),next=new Map();
    for(const zone of zones){
      if(zone.focus.distanceToSquared(observer)>250**2)continue;
      const candidates=civilians.filter(p=>p.visible!==false&&p.role==='adult'&&p.groupType!=='family'&&
        !p.panic&&!witnessCalls.forCaller(p.key)&&!civilianState.get(p.key)?.medical&&
        /^(block:|park:path:|river:|bridge:)/.test(p.key)&&p.position.distanceToSquared(zone.focus)<40**2);
      for(const [index,spot] of zone.spots.entries()){
        const previous=[...crowdAssignments.values()].find(a=>a.zoneId===zone.id&&a.slot===index&&!used.has(a.key));
        let sample=previous&&candidates.find(p=>p.key===previous.key);
        if(previous?.sceneVisitor&&!civilianState.get(previous.key)?.medical&&(civilianState.get(previous.key)?.health??2)>0){
          previous.target=spot;previous.focus=zone.focus;previous.rendered=false;
          next.set(previous.key,previous);used.add(previous.key);continue;
        }
        if(!sample){
          sample=candidates.filter(p=>!used.has(p.key)&&!hasDog(p.key,p.role,p.groupType,p.id)&&
            p.position.distanceToSquared(spot)<28**2&&(
              !p.key.startsWith('block:')||Math.abs(spot.x-Number(p.key.split(':')[1]))<=20.5&&Math.abs(spot.z-Number(p.key.split(':')[2]))<=20.5))
            .sort((a,b)=>a.position.distanceToSquared(spot)-b.position.distanceToSquared(spot))[0];
        }
        if(sample){
          used.add(sample.key);
          next.set(sample.key,{key:sample.key,id:sample.id,role:sample.role,groupType:sample.groupType,zoneId:zone.id,slot:index,
            target:spot,focus:zone.focus,position:sample.position.clone(),record:((sample.id+index)%4!==0),rendered:false});
          continue;
        }
        // On a quiet block, additional nearby residents walk in along the
        // sidewalk. Keep their identities until the scene is cleared.
        if(index>=4)continue;
        const key='gather:'+zone.id+':'+index;
        if((civilianState.get(key)?.health??2)<=0||civilianState.get(key)?.medical)continue;
        const start=spot.clone(),road=zone.road;
        if(road){
          const sign=Math.sign(spot[road.axis]-zone.focus[road.axis])||1;
          start[road.axis]+=sign*(3.0+index*.7);
        }else{
          const direction=spot.clone().sub(zone.focus);direction.y=0;
          if(direction.lengthSq()>.01)start.addScaledVector(direction.normalize(),3.5);
        }
        if(solids.blocked(start.x,start.y,start.z,.34,.34,1.7,0)||traffic.containsPedestrian(start.x,start.y,start.z,.4))start.copy(spot);
        next.set(key,{key,id:Math.abs(zone.id*23+index+910),role:'adult',groupType:'solo',zoneId:zone.id,slot:index,
          target:spot,focus:zone.focus,position:start,record:index%4!==3,rendered:false,sceneVisitor:true});
      }
    }
    // Let extra residents walk away before their temporary route retires.
    for(const [key,a] of crowdAssignments){
      if(next.has(key)||!a.sceneVisitor)continue;
      if(!a.leaving){a.leaving=time+6;const direction=a.position.clone().sub(a.focus);direction.y=0;if(direction.lengthSq()<.01)direction.x=1;
        a.target=a.position.clone().addScaledVector(direction.normalize(),8);a.record=false;}
      if(time<a.leaving){a.rendered=false;next.set(key,a);}
    }
    crowdAssignments.clear();for(const [key,a] of next)crowdAssignments.set(key,a);
  }
  const witnessCalls=createWitnessCalls(),crimeFootage=createCrimeFootage();
  const witnessPhone=pool(new THREE.BoxGeometry(.065,.135,.021),std(0x161a25,.32),64);
  const witnessScreen=pool(new THREE.BoxGeometry(.052,.10,.023),new THREE.MeshBasicMaterial({color:0x91c7de}),64);
  const socialPose=new THREE.Object3D(),socialUp=new THREE.Vector3(0,1,0),socialDelta=new THREE.Vector3();
  function worldPart(batch,position,quaternion,scale,color){
    if(batch.count>=batch.instanceMatrix.count)return;
    socialPose.position.copy(position);socialPose.quaternion.copy(quaternion);socialPose.scale.copy(scale);socialPose.updateMatrix();
    if(color!==undefined)batch.setColorAt(batch.count,_c.set(color));
    batch.setMatrixAt(batch.count++,socialPose.matrix);
  }
  function worldSegment(batch,a,b,width,baseLength,color){
    socialDelta.subVectors(b,a);
    const length=socialDelta.length();
    if(length<.001)return;
    socialPose.quaternion.setFromUnitVectors(socialUp,socialDelta.normalize());
    worldPart(batch,a.clone().lerp(b,.5),socialPose.quaternion,new THREE.Vector3(width,length/baseLength,width),color);
  }
  function localPoint(person,side,height,forward=0){
    const {x,y,z,yaw,look}=person,c=Math.cos(yaw),s=Math.sin(yaw);
    return new THREE.Vector3(x+look.width*(c*side+s*forward),y+look.height*height+(person.jump||0),z+look.width*(-s*side+c*forward));
  }
  function linkedArm(person,side,hand,coat,skin,hy){
    const shoulder=localPoint(person,side*.24,hy-.24);
    const elbow=shoulder.clone().lerp(hand,.49);
    elbow.y-=.045;elbow.addScaledVector(new THREE.Vector3(Math.sin(person.yaw),0,Math.cos(person.yaw)),.07);
    worldSegment(limbs,shoulder,elbow,person.look.width,.63,coat);
    worldSegment(limbs,elbow,hand,person.look.width,.63,coat);
    worldPart(hands,hand,new THREE.Quaternion(),new THREE.Vector3(person.look.width,person.look.height,person.look.width),skin);
  }
  const dogModels=createDogModels({pool,worldPart,worldSegment,upload});
  const dogs=[],dogSamples=[];
  const playBall=pool(new THREE.SphereGeometry(.13,12,9),std(0xe9a338,.7),16);
  const playBallStripe=pool(new THREE.TorusGeometry(.126,.009,5,16),std(0x382a24),16);
  function hasDog(key,role,groupType,id){
    return role==='adult'&&groupType==='solo'&&id%2===0&&
      /^(block:|river:|park:path:)/.test(key);
  }
  function prepareDogs(camera){
    for(const person of socialWalks){
      if(!person.dogWalker)continue;
      const {x,y,z,yaw,key,id}=person,c=Math.cos(yaw),s=Math.sin(yaw);
      const sniff=.5+.5*Math.sin(time*.65+id),pace=person.phase?1:0;
      const dogKey='dog:'+key;
      const previous=walkers.get(dogKey);
      const distance=previous?Math.hypot(previous.x-x,previous.z-z):0;
      const side=distance>1.6?.85:1.12;
      const ahead=distance>1.9?.10:.58+.16*sniff*pace;
      const pet=walkers.place(dogKey,x-c*side+s*ahead,y,z+s*side+c*ahead,yaw,false,null,
        {radius:.51,height:.83,speed:2.85,block:key.startsWith('block:'),maxSpawnOffset:.8});
      if(!pet)continue;
      const hand=localPoint(person,-.29,.83,.16+.045*Math.sin(person.phase));
      person.dog={pet,hand};
      let sample=dogSamples[dogs.length];
      if(!sample){sample={position:new THREE.Vector3(),radius:.51,height:.85};dogSamples.push(sample);}
      sample.key=dogKey;sample.position.set(pet.x,pet.y,pet.z);sample.yaw=pet.yaw;sample.visible=true;
      dogs.push(sample);roadPedestrians.add(sample);
      if(!camera||inView(pet.x,pet.y,pet.z,3.5)||inView(x,y,z,3.5))dogModels.draw(pet,hand,id,time);
    }
  }
  function prepareSocialPoses(){
    for(const group of socialGroups.values()){
      group.sort((a,b)=>a.member-b.member);
      if(group.length<2)continue;
      const [first,second]=group;
      const sameDirection=Math.cos(first.yaw-second.yaw)>.65;
      const separation=Math.hypot(first.x-second.x,first.z-second.z);
      if(first.groupType==='friends'&&separation<2.1&&sameDirection){
        for(const [i,person] of group.entries()){
          const other=group[1-i];
          const target=Math.atan2(other.x-person.x,other.z-person.z);
          const angle=Math.atan2(Math.sin(target-person.yaw),Math.cos(target-person.yaw));
          const turn=Math.sin(time*1.1+group[0].id*.21);
          person.conversation={turn:Math.max(-.65,Math.min(.65,angle))*(.55+.35*Math.abs(turn)),speaking:i===Number(turn<0)};
        }
      }
      if(!['family','couple'].includes(first.groupType))continue;
      // One parent walks beside the child. The other follows closely.
      if(first.groupType==='family'&&(first.role!=='parent'||second.role!=='child'))continue;
      if(!sameDirection||separation>1.08||separation<.65||Math.abs(first.y-second.y)>.25)continue;
      const sideA=Math.sign(Math.cos(first.yaw)*(second.x-first.x)-Math.sin(first.yaw)*(second.z-first.z))||1;
      const sideB=Math.sign(Math.cos(second.yaw)*(first.x-second.x)-Math.sin(second.yaw)*(first.z-second.z))||-1;
      const a=localPoint(first,sideA*.28,.83),b=localPoint(second,sideB*.28,second.role==='child'?1.16:.83);
      const grip=a.clone().lerp(b,.5);
      grip.y=second.role==='child'?b.y:(a.y+b.y)/2;
      grip.y+=.018*Math.sin(time*4+first.id);
      const reach=(person,side)=>localPoint(person,side*.24,1.34).distanceTo(grip)<person.look.height*.66;
      if(!reach(first,sideA)||!reach(second,sideB))continue;
      first.link={side:sideA,grip};second.link={side:sideB,grip};
    }
    for(const person of socialWalks){
      let transition=handTransitions.get(person.key);
      if(person.link){
        if(!transition||transition.side!==person.link.side){
          transition={side:person.link.side,weight:0,grip:person.link.grip.clone(),seen:time};
          handTransitions.set(person.key,transition);
        }
        transition.grip.copy(person.link.grip);
        transition.weight=Math.min(1,transition.weight+pedestrianDt*5);
      }else if(transition){
        transition.weight=Math.max(0,transition.weight-pedestrianDt*7);
        if(transition.weight===0){handTransitions.delete(person.key);continue;}
      }
      if(transition){
        transition.seen=time;
        const shoulder=localPoint(person,transition.side*.24,1.34);
        if(shoulder.distanceTo(transition.grip)>person.look.height*.8){handTransitions.delete(person.key);continue;}
        person.linkPose=transition;
      }
    }
    for(const [key,transition] of handTransitions)if(time-transition.seen>1)handTransitions.delete(key);
  }
  const soloSpacing={back:0,lateral:0},groupSpacing=[{back:0,lateral:-.43},{back:0,lateral:.43},{back:1.2,lateral:-.43}];
  function partySpacing(party,member){return party.roles.length===1?soloSpacing:groupSpacing[member];}
  const flavors=[0xffe4ad,0xff9aaf,0xa8edbf,0xb98f6b,0xb8bbfb];
  const tones=[0x915940,0xe4b796,0xc48661,0x764634,0xefc2aa];
  const civilians=[],civilianState=new Map();
  const fallen=new Map(),gaits=new Map();
  const samplePool=[];
  function recordCivilian(key,x,y,z,yaw,id,crossingAxis,crossingCenter){
    let sample=samplePool[civilians.length];
    if(!sample){sample={key,position:new THREE.Vector3(),yaw,id};samplePool.push(sample);}
    sample.key=key;sample.position.set(x,y,z);sample.yaw=yaw;sample.id=id;sample.visible=true;
    sample.panic=false;sample.height=1.82;sample.radius=.34;sample.role='adult';sample.groupType='solo';sample.crossingAxis=crossingAxis;sample.crossingCenter=crossingCenter;
    civilians.push(sample);roadPedestrians.add(sample);
  }
  function drawFallen(entry){
    const {x,y,z,yaw,id}=entry;
    const coat=coats[id%coats.length],sx=Math.sin(yaw),sz=Math.cos(yaw);
    const {angle,lag}=impactPose(entry,pedestrianDt,true,true);
    const lift=.15+.66*Math.cos(angle),front=Math.sin(angle);
    const chest=angle+.14*lag;
    stamp(torsos,x+sx*.31*front,y+lift+.31*Math.cos(chest),z+sz*.31*front,yaw,coat,chest);
    stamp(heads,x+sx*.78*front,y+lift+.78*Math.cos(chest),z+sz*.78*front,yaw,tones[id%tones.length],chest);
    for(const side of [-1,1]){
      const leg=angle+lag*side*.24;
      stamp(limbs,x-sx*.32*front+sz*side*.13,y+lift-.31*Math.cos(leg),z-sz*.32*front-sx*side*.13,yaw,0x222633,leg,1.15);
      stamp(limbs,x+sx*.32*front+sz*side*.32,y+lift+.24*Math.cos(angle),z+sz*.32*front-sx*side*.32,yaw,coat,angle+lag*.46);
    }
  }
  function hitCivilian(sample){
    if(!sample?.key||sample.visible===false||(civilianState.get(sample.key)?.health??2)<=0)return 'ignored';
    const health=(civilianState.get(sample.key)?.health??2)-1;
    civilianState.set(sample.key,{health,until:time+25});
    if(health<=0){
      const {x,y,z}=sample.position;
      fallen.set(sample.key,{x,y,z,yaw:sample.yaw,id:sample.id,until:time+25});
      panic.states.delete(sample.key);panic.alarm(sample.position,time);
      return 'fatal';
    }
    return 'injured';
  }
  function holdMedicalVictim(victim){
    if(!victim?.key)return;
    const state=civilianState.get(victim.key);
    if(!state)return;
    state.medical=true;state.until=time+240;walkers.forget(victim.key);
    const p=victim.position;
    if(!fallen.has(victim.key))fallen.set(victim.key,{x:p.x,y:p.y,z:p.z,yaw:victim.yaw||0,id:victim.id||0,until:state.until});
    else fallen.get(victim.key).until=state.until;
  }
  function takeMedicalVictim(key){
    if(!key)return;
    fallen.delete(key);
    const state=civilianState.get(key);
    if(state){state.medical=true;state.until=time+240;}
  }
  const pedestrianReactions=new Map();
  let pedestrianDt=0;
  function resetCivilians(){gaits.clear();crimeFootage.clear();crowdAssignments.clear();lastCrowdPlan=-Infinity;lastCrowdZones=-1;witnessCalls.clear();panic.clear();handTransitions.clear();walkers.clear();civilianState.clear();fallen.clear();pedestrianReactions.clear();roadPedestrians.clear();}
  function reactOnSidewalk(x,y,z,yaw,phase,key,seated){
    const threat=pedestrianTraffic.threat(x,y,z);
    let reaction=pedestrianReactions.get(key);
    if(threat&&!reaction){reaction={offset:0,until:time+1.6};pedestrianReactions.set(key,reaction);}
    if(!reaction)return null;
    if(threat)reaction.until=time+1.6;
    const reacting=time<reaction.until;
    // Block sidewalks have an extra two metres between the walking loop
    // and the curb. Step toward the block on hearing a close horn.
    const block=key.startsWith('block:');
    if(block){
      const cx=Math.round(x/blockSpacing)*blockSpacing,cz=Math.round(z/blockSpacing)*blockSpacing;
      const dx=x-cx,dz=z-cz;
      reaction.offset=THREE.MathUtils.damp(reaction.offset,reacting?.65:0,reacting?9:4,pedestrianDt);
      if(Math.abs(dx)>Math.abs(dz))x-=Math.sign(dx)*reaction.offset;
      else z-=Math.sign(dz)*reaction.offset;
    }
    if(threat&&reacting){
      const p=threat.p;
      if(!seated)yaw=Math.atan2(p.x-x,p.z-z);
      if(block&&!seated)phase=time*9;
    }
    if(!reacting&&reaction.offset<.015)pedestrianReactions.delete(key);
    return {x,z,yaw,phase,reacting};
  }
  // Connect joints in a pedestrian's local vertical plane. Angles follow
  // the endpoints so fingers remain on the umbrella and feet meet the ground.
  function segment(x,y,z,yaw,c,s,side,top,front,bottom,end,color){
    const length=Math.hypot(top-bottom,front-end),f=(front+end)*.5;
    stamp(limbs,x+c*side+s*f,y+(top+bottom)*.5,z-s*side+c*f,yaw,color,
      Math.atan2(front-end,top-bottom),length/.63);
  }
  // Stable, evenly distributed household types. Members share the same route
  // and pace, with children and older adults following their companions.
  const householdTypes=[
    {kind:'family',roles:['parent','child','parent'],speed:1.15},
    {kind:'couple',roles:['adult','adult'],speed:1.38},
    {kind:'friends',roles:['adult','adult'],speed:1.38},
    {kind:'grandparents',roles:['elder','elder'],speed:.93},
    {kind:'solo',roles:['adult'],speed:1.38}
  ];
  function household(index){return householdTypes[((index%5)+5)%5];}
  const looks=Array.from({length:101},(_,index)=>{
    const seed=index/100;
    return {
      child:{height:.61+seed*.19,width:.72+seed*.09,elder:false},
      elder:{height:.87+seed*.11,width:.91+seed*.16,elder:true},
      seated:{height:.94+seed*.12,width:.87+seed*.23,elder:false},
      adult:{height:.85+seed*.28,width:.87+seed*.23,elder:false}
    };
  });
  function appearance(id,role,seated){
    const look=looks[Math.abs(Math.imul(id+7,2654435761))%101];
    return look[role==='child'||role==='elder'?role:seated?'seated':'adult'];
  }
  function walk(x,y,z,yaw,phase,id,key,seated=false,refreshment=0,crossingAxis=null,crossingCenter=0,role='adult',groupType='solo',activity=null) {
    const state=civilianState.get(key);
    if(state&&(state.health<=0||state.medical))return;
    const previous=walkers.get(key);
    const panicState=panic.stateFor(key,previous||{x,y,z,yaw},time,{role,id,groupType});
    if(!panicState&&seated&&previous&&Math.hypot(previous.x-x,previous.z-z)>.8){
      seated=false;refreshment=0;
      y=Math.max(0,y-.59);
    }
    if(panicState){
      const current=previous||panicState.position;
      if(seated&&!panicState.stood){
        // Step clear of the bench before running away.
        const ground=Math.max(0,current.y-.59);
        for(const offset of [.6,.85,1.1]){
          const px=current.x+Math.sin(current.yaw)*offset,pz=current.z+Math.cos(current.yaw)*offset;
          if(solids.blocked(px,ground,pz,.34,.34,1.7,0))continue;
          walkers.forget(key);
          panicState.position={x:px,y:ground,z:pz,yaw:current.yaw};
          panicState.stood=true;break;
        }
        if(panicState.stood){x=panicState.position.x;y=panicState.position.y;z=panicState.position.z;}
      }
      if(!seated||panicState.stood){
        const start=walkers.get(key)||panicState.position;
        const goal=panic.destination(key,start,panicState,time);
        ({x,y,z,yaw}=goal);seated=false;refreshment=0;activity={kind:'flee'};
      }
    }
    const call=witnessCalls.forCaller(key);
    const recorder=!call?crimeFootage.recorder(key):null;
    const gathering=!call&&!panicState?crowdAssignments.get(key):null;
    if(call&&call.age>=1.65&&previous&&!seated){
      x=previous.x;y=previous.y;z=previous.z;yaw=previous.yaw;
      activity={kind:call.age<6?'witnessPhone':call.interviewer?'witnessInterview':'witnessWait',callAge:call.age};
      refreshment=0;
    }
    if(gathering){
      if(gathering.sceneVisitor&&!walkers.get(key)){
        const start=gathering.position;
        walkers.place(key,start.x,start.y,start.z,0,false,null,{speed:2.2,maxSpawnOffset:.8});
      }
      x=gathering.target.x;y=gathering.target.y;z=gathering.target.z;
      yaw=Math.atan2(gathering.focus.x-x,gathering.focus.z-z);
      seated=false;refreshment=0;activity={kind:'gatherCrime'};
    }
    if(recorder&&previous&&!seated){
      x=previous.x;y=previous.y;z=previous.z;
      yaw=Math.atan2(recorder.focus.x-x,recorder.focus.z-z);
      activity={kind:'recordCrime',caseId:recorder.entry.id,focus:recorder.focus};
    }
    const reaction=(recorder||gathering||call||panicState||key.startsWith('cross:'))?null:reactOnSidewalk(x,y,z,yaw,phase,key,seated);
    if(reaction)({x,z,yaw,phase}=reaction);
    if(socialWalks.length>=Math.min(torsos.instanceMatrix.count,Math.floor(limbs.instanceMatrix.count/8)))return;
    const dogWalker=!seated&&hasDog(key,role,groupType,id);
    if(dogWalker){
      const owner=walkers.get(key),dog=walkers.get('dog:'+key);
      if(owner&&dog&&Math.hypot(owner.x-dog.x,owner.z-dog.z)>1.75){x=owner.x;z=owner.z;y=owner.y;}
    }
    const routeOptions=activity?.kind==='flee'?{speed:role==='elder'?2.5:role==='child'?3.5:dogWalker?3.2:4.6,flee:true}:activity?.kind==='tag'?{speed:3.1}:null;
    // A new emergency runner starts from his last accepted position.
    if(panicState&&!walkers.get(key)&&!seated){
      const start=panicState.position;
      walkers.place(key,start.x,start.y,start.z,start.yaw,false,null,routeOptions);
    }
    const accepted=walkers.place(key,x,y,z,yaw,seated,null,routeOptions);
    if(!accepted)return;
    ({x,y,z,yaw}=accepted);
    phase=accepted.still?0:accepted.phase;
    if(gathering){
      gathering.position.set(x,y,z);gathering.rendered=true;
      if(!gathering.leaving&&Math.hypot(x-gathering.target.x,z-gathering.target.z)<.62){
        phase=0;yaw=Math.atan2(gathering.focus.x-x,gathering.focus.z-z);
        activity={kind:gathering.leaving?'gatherCrime':gathering.record?'recordCrime':'watchCrime',focus:gathering.focus,caseId:gathering.zoneId};
      }
    }
    if(recorder&&activity?.kind==='recordCrime'){phase=0;yaw=Math.atan2(recorder.focus.x-x,recorder.focus.z-z);}
    if(crossingAxis&&!panicState){
      const along=(crossingAxis==='x'?x:z)-crossingCenter;
      if(Math.abs(along)>=8.35)crossingAxis=null;
      y=Math.abs(along)>8?.42:0;
    }
    if(panicState&&activity?.kind==='flee'){
      // Match the actual surface when a runner traverses a bridge or
      // steps down from a sidewalk. No floating feet on a curved deck.
      const bridge=bridgeRoutes.find(b=>{
        const along=b.sign*((b.axis==='x'?x:z)-b.sign*b.islandHalf);
        const across=Math.abs((b.axis==='x'?z:x)-b.offset);
        return along>=b.start&&along<=b.end&&across<b.width/2;
      });
      if(bridge){const along=bridge.sign*((bridge.axis==='x'?x:z)-bridge.sign*bridge.islandHalf);y=bridge.roadHeight(along)+bridge.sidewalkHeight;}
      else if(key.startsWith('cross:'))y=Math.abs(x-Math.round(x/blockSpacing)*blockSpacing)<20.8&&Math.abs(z-Math.round(z/blockSpacing)*blockSpacing)<20.8?.42:0;
      accepted.y=y;
    }
    if(panicState){
      panicState.position={x,y,z,yaw};panicState.rendered=time;
      if(activity?.kind==='flee')crossingAxis=null;
    }
    const look=appearance(id,role,seated);
    recordCivilian(key,x,y,z,yaw,id,crossingAxis,crossingCenter);
    const sample=civilians[civilians.length-1];
    sample.height=1.82*look.height;sample.radius=.34*look.width;sample.role=role;sample.groupType=groupType;sample.panic=activity?.kind==='flee';
    if(call){
      call.waitingPosition.set(x,y,z);call.rendered=time;
      if(call.interviewer)yaw=Math.atan2(call.interviewer.x-x,call.interviewer.z-z);
    }
    if(call&&call.age>=1.65){activity={kind:call.age<6?'witnessPhone':call.interviewer?'witnessInterview':'witnessWait',callAge:call.age};refreshment=0;}
    const person=queuePerson(x,y,z,yaw,phase,id,key,seated,refreshment,role,groupType,look,state,reaction,dogWalker,activity);
    if(!seated&&!panicState&&!call&&!recorder&&!gathering&&groupType!=='solo'){
      const groupKey=key.slice(0,key.lastIndexOf(':'));
      person.member=Number(key.slice(key.lastIndexOf(':')+1));
      if(!socialGroups.has(groupKey))socialGroups.set(groupKey,[]);
      socialGroups.get(groupKey).push(person);
    }
    return person;
  }
  function queueSportActor(actor,index){
    const {position:p,role,key,yaw,kind}=actor,id=820+index;
    if(civilianState.get('sports:'+key)?.health<=0||civilianState.get('sports:'+key)?.medical)return;
    const sportKey='sports:'+key;
    const panicState=panic.stateFor(sportKey,{x:p.x,y:p.y,z:p.z,yaw},time,{role,id,groupType:'solo'});
    const returning=walkers.get(sportKey);
    if(!panicState&&returning){
      const distance=Math.hypot(p.x-returning.x,p.z-returning.z);
      if(distance>.9||p.y>.82){
        walk(p.x,.233,p.z,yaw,0,id,sportKey,false,0,null,0,role,'solo');return;
      }
      walkers.forget(sportKey);
    }
    if(panicState&&(panicState.stood||p.y<=.82&&kind!=='climb'&&kind!=='slideReady')){
      if(!panicState.stood){
        panicState.position={x:p.x,y:.233,z:p.z,yaw};panicState.stood=true;
        if(kind==='swing')panicState.position.z+=.83;
      }
      const start=panicState.position;
      walk(start.x,start.y,start.z,start.yaw,0,id,sportKey,false,0,null,0,role,'solo');
      return;
    }
    const look=appearance(id,role,false);
    const seated=['swing','slide','slideReady'].includes(kind);
    recordCivilian('sports:'+key,p.x,p.y,p.z,yaw,id,null,0);
    const sample=civilians[civilians.length-1];sample.height=1.82*look.height;sample.radius=.34*look.width;sample.role=role;
    queuePerson(p.x,p.y,p.z,yaw,actor.phase||0,id,'sports:'+key,seated,0,role,'solo',look,null,null,false,actor);
  }
  // A world-space sphere includes raised hands, props and open umbrellas.
  // Reflecting its center across the street tests the planar camera too.
  const crowdFrustum=new THREE.Frustum(),viewProjection=new THREE.Matrix4();
  const roadView=new THREE.Matrix4();
  function inView(x,y,z,radius=3.5){
    // Test the regular and reflected sphere together. They share their
    // horizontal distance from each plane, and only differ in height.
    const planes=crowdFrustum.planes;
    let direct=true,mirror=true;
    for(let i=0;i<6;i++){
      const plane=planes[i],n=plane.normal;
      const horizontal=x*n.x+z*n.z+plane.constant+radius;
      const vertical=(y+1)*n.y;
      if(horizontal+vertical<0)direct=false;
      if(horizontal-vertical<0)mirror=false;
      if(!direct&&!mirror)return false;
    }
    return true;
  }
  function renderWalker(person,camera){
    let {x,y,z,yaw,phase,id,seated,refreshment,look,state,reaction}=person;
    if(state)phase*=0.55;
    const c=Math.cos(yaw),s=Math.sin(yaw),coat=person.activity?.jersey??coats[id%coats.length];
    const moving=!seated&&phase!==0;
    const fleeing=person.activity?.kind==='flee';
    const playing=person.activity?.kind==='tag'||fleeing;
    const skip=playing&&moving?Math.max(0,Math.sin(phase*.55))*(fleeing?.065:.085):0;
    person.jump=skip+(person.activity?.jump||0);
    const pose=!camera||inView(x,y,z);
    let gait=null;
    if(!seated && person.activity?.kind!=='climb'){
      gait=gaits.get(person.key);
      if(!gait){gait=gaitState(id);gaits.set(person.key,gait);}
      gait.seen=time;
      const shot=person.activity?.shooter?person.activity.t:-1;
      const bend=shot>3&&shot<3.32?.19*Math.sin(Math.PI*(shot-3)/.32):
        shot>4.15&&shot<4.54?.14*Math.sin(Math.PI*(shot-4.15)/.39):0;
      stepGait(gait,pedestrianDt,x,y,z,yaw,person.role,look.height,look.width,bend,Math.min(1,person.jump*3),undefined,pose);
      if(state||Math.abs(gait.angle)>.0001)impactPose(gait,pedestrianDt,!!state,false);
      phase=gait.phase*Math.PI*2;
    }
    // Keep gait phases, contacts, witness observations and collisions live
    // off screen. Only skip writing instance data for invisible people.
    if(!pose)return;
    personOriginX=x;personOriginY=y;personOriginZ=z;
    personScale=look.height;personWidth=look.width;personLift=person.jump;
    const bob=gait?.bob??0,twist=gait?.twist??0;
    const lean=(gait?.lean??0)-(gait?.angle??0),bank=gait?.bank??0;
    const chestYaw=yaw+twist-(gait?.turn??0)*.035;
    const upperX=x+.51*(s*lean-c*bank),upperZ=z+.51*(c*lean+s*bank);
    const skin=tones[id%tones.length],hy=seated?.86:1.58+bob;
    const headYaw=person.activity?.watchYaw??(yaw+(person.conversation?.turn??(reaction?.reacting?.35:.09*Math.sin(time*.95+id))));
    stamp(shoulders,upperX,y+hy-.235,upperZ,chestYaw,coat,lean,1,bank);
    stamp(collars,upperX,y+hy-.16,upperZ,chestYaw,id%3===0?0xcac3b7:0x272633,lean,1,bank);
    stamp(hair,upperX-Math.sin(headYaw)*.023,y+hy+.043,upperZ-Math.cos(headYaw)*.023,headYaw,look.elder?0xb6b3ae:detail.styles[id%detail.styles.length]);
    stamp(heads,upperX,y+hy,upperZ,headYaw,skin);
    detail.face(upperX,y+hy,upperZ,headYaw,id,skin,look.elder,(person.conversation?.speaking||person.activity?.kind==='witnessInterview'||person.activity?.kind==='witnessPhone'&&person.activity.callAge>2.35)?time:undefined);
    const usesCane=!seated&&look.elder&&id%3!==0;
    const caneSide=-1;
    const phoneCall=person.activity?.kind==='witnessPhone';
    const filming=person.activity?.kind==='recordCrime';
    const interview=person.activity?.kind==='witnessInterview';
    const umbrellaSide=person.linkPose?.side===1?-1:1;
    const sheltered=scene.userData.rainIntensity>0&&!playing&&!['ball','basketball','swing','slide','slideReady','climb'].includes(person.activity?.kind);
    if(sheltered){
      const gripY=hy-.35+.018*Math.sin(time*2+id),hx=x+umbrellaSide*.24*c+.27*s,hz=z-umbrellaSide*.24*s+.27*c;
      segment(x,y,z,yaw,c,s,umbrellaSide*.24,hy-.24,0,hy-.51,.1,coat);
      segment(x,y,z,yaw,c,s,umbrellaSide*.24,hy-.51,.1,gripY,.27,coat);
      stamp(hands,hx,y+gripY,hz,yaw,skin);
      detail.umbrella(hx,y+gripY,hz,yaw,id,time);
    }
    if(seated){
      stamp(torsos,x,y+0.38,z,yaw,coat);
      if(person.activity?.kind==='swing'||person.activity?.kind==='slide'||person.activity?.kind==='slideReady'){
        const swing=person.activity.kind==='swing',angle=person.activity.angle||0;
        for(const side of [-1,1]){
          const hip=localPoint(person,side*.13,.07,0);
          const knee=localPoint(person,side*.13,.04+(swing?Math.sin(angle)*.13:0),.41);
          const foot=localPoint(person,side*.13,swing?-.29+Math.sin(angle)*.16:.06,.71);
          worldSegment(limbs,hip,knee,look.width,.63,0x303441);
          worldSegment(limbs,knee,foot,look.width,.63,0x303441);
          worldPart(shoes,foot,new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw),new THREE.Vector3(look.width,look.height,look.width));
          const hand=swing?person.activity.hands[side>0?1:0]:localPoint(person,side*.35,.37,.32);
          linkedArm(person,side,hand,coat,skin,hy);
        }
        personScale=personWidth=1;personLift=0;
        return;
      }

      for(const side of [-1,1]){
        stamp(limbs,x+c*side*0.13+s*0.26,y+0.03,z-s*side*0.13+c*0.26,yaw,0x222633,Math.PI/2);
        stamp(limbs,x+c*side*0.13+s*0.5,y-0.23,z-s*side*0.13+c*0.5,yaw,0x222633,0);
        stamp(shoes,x+c*side*.13+s*.54,y-.49,z-s*side*.13+c*.54,yaw);
        if(side===umbrellaSide&&sheltered)continue;
        if(phoneCall&&side<0){
          const age=person.activity.callAge;
          const lift=THREE.MathUtils.smoothstep(age,1.65,2.35)*(1-THREE.MathUtils.smoothstep(age,5.35,6));
          const hand=localPoint(person,-.29,.19,.18).lerp(localPoint(person,-.15,hy-.025,.035),lift);
          linkedArm(person,side,hand,coat,skin,hy);
          const rotation=new THREE.Quaternion().setFromAxisAngle(socialUp,yaw-.22);
          worldPart(witnessPhone,hand,rotation,new THREE.Vector3(1,1,1));
          worldPart(witnessScreen,hand,rotation,new THREE.Vector3(1,1,1));
          continue;
        }
        if(side<0&&refreshment){
          // Stagger each lift, sip or bite so neighboring diners move independently.
          const cycle=(time+id*.73)%6.4;
          const lift=THREE.MathUtils.smoothstep(cycle,2.3,3.15)*(1-THREE.MathUtils.smoothstep(cycle,3.6,4.5));
          const elbowY=.34+.18*lift,elbowZ=.11+.11*lift;
          const handX=-.24+.13*lift,handY=.38+.31*lift,handZ=.40-.20*lift;
          const armTilt=Math.atan2(-elbowZ,.62-elbowY);
          const forearmTilt=Math.atan2(elbowZ-handZ,elbowY-handY);
          const forearmLength=Math.hypot(handY-elbowY,handZ-elbowZ,handX+.24);
          stamp(limbs,x-.24*c+elbowZ*.5*s,y+(.62+elbowY)*.5,z+.24*s+elbowZ*.5*c,yaw,coat,armTilt,.46);
          stamp(limbs,x+(handX-.24)*.5*c+(handZ+elbowZ)*.5*s,y+(handY+elbowY)*.5,
            z-(handX-.24)*.5*s+(handZ+elbowZ)*.5*c,yaw,coat,forearmTilt,forearmLength/.63);
          const hx=x+c*handX+s*handZ,hz=z-s*handX+c*handZ;
          stamp(hands,hx,y+handY,hz,yaw,skin);
          if(refreshment===1){
            stamp(cones,hx,y+handY+.07,hz,yaw);
            stamp(scoops,hx,y+handY+.18,hz,yaw,flavors[id%flavors.length]);
          }else{
            const smoothie=id%4===1;
            const tilt=-lift*(smoothie?.30:.85);
            const top=smoothie?.09:.12,reach=Math.sin(tilt)*top;
            stamp(smoothie?cups:bottles,hx,y+handY+.035,hz,yaw,smoothie?flavors[id%flavors.length]:undefined,tilt);
            stamp(smoothie?straws:bottleNecks,hx+s*reach,y+handY+.035+Math.cos(tilt)*top,hz+c*reach,yaw,undefined,tilt);
          }
        }else{
          const gesture=side===1&&!refreshment?Math.max(0,Math.sin(time*1.6+id))*.45:0;
          const arm=side*.24,handY=.14+gesture*.65;
          segment(x,y,z,yaw,c,s,arm,.62,0,.31,.08,coat);
          segment(x,y,z,yaw,c,s,arm,.31,.08,handY,.35,coat);
          stamp(hands,x+c*arm+s*.35,y+handY,z-s*arm+c*.35,yaw,skin);
        }
      }
      personScale=personWidth=1;personLift=0;
      return;
    }
    stamp(torsos,(x+upperX)*.5,y+hy-.48,(z+upperZ)*.5,chestYaw,coat,lean,1,bank);
    const pants=id%3===0?0x303846:0x202330;
    for(const side of [-1,1]){
      const f=gait?.feet[side>0?1:0];
      const stride=f?.arm??side*Math.sin(phase);
      const lift=f?.lift??Math.max(0,-side*Math.cos(phase))*.16;
      const foot=f?.zLocal??(-stride*.23),knee=f?.kneeZ??(foot*.52+.09),ankle=.095+lift;
      const hip=.108*side,fx=f?.xLocal??hip,kx=(hip+fx)*.5;
      const ky=f?.kneeY??(.466+.5*lift);
      segment(x,y,z,yaw,c,s,(hip+kx)*.5,.826+bob,f?.hipZ??0,ky,knee,pants);
      segment(x,y,z,yaw,c,s,(kx+fx)*.5,ky,knee,ankle,foot,pants);
      const shoeYaw=f?.poseYaw??yaw,pitch=f?.pitch??lift;
      const shoeFront=.047*Math.cos(pitch)-.026*Math.sin(pitch)*look.height/look.width;
      const shoeY=-.026*Math.cos(pitch)-.047*Math.sin(pitch)*look.width/look.height;
      stamp(shoes,x+c*fx+s*foot+shoeFront*Math.sin(shoeYaw),y+ankle+shoeY,z-s*fx+c*foot+shoeFront*Math.cos(shoeYaw),shoeYaw,undefined,pitch);
      if(side===umbrellaSide&&sheltered)continue;
      if(filming){
        const lift=.025*Math.sin(time*1.2+id),height=hy-.26+lift;
        if(side===-1||!sheltered){
          const hand=localPoint(person,side*.10,height,.39);
          linkedArm(person,side,hand,coat,skin,hy);
          if(side===-1){
            const device=localPoint(person,sheltered?-.10:0,height,.42);
            const rotation=new THREE.Quaternion().setFromAxisAngle(socialUp,yaw+Math.PI)
              .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/2+.035*Math.sin(time*1.6+id)));
            worldPart(witnessPhone,device,rotation,new THREE.Vector3(1,1,1));
            worldPart(witnessScreen,device,rotation,new THREE.Vector3(1,1,1));
          }
        }
        continue;
      }
      if(phoneCall&&side===-1){
        const age=person.activity.callAge;
        const lift=THREE.MathUtils.smoothstep(age,1.65,2.35)*(1-THREE.MathUtils.smoothstep(age,5.35,6));
        const pocket=localPoint(person,-.29,.77,.04),ear=localPoint(person,-.15,hy-.025,.035);
        const hand=pocket.lerp(ear,lift);
        linkedArm(person,side,hand,coat,skin,hy);
        const rotation=new THREE.Quaternion().setFromAxisAngle(socialUp,yaw-.22);
        worldPart(witnessPhone,hand,rotation,new THREE.Vector3(1,1,1));
        worldPart(witnessScreen,hand,rotation,new THREE.Vector3(1,1,1));
        continue;
      }
      if(person.activity?.kind==='climb'){
        const climb=Math.sin(phase+side*Math.PI*.5);
        const hand=localPoint(person,side*.32,hy-.1+climb*.18,.28);
        linkedArm(person,side,hand,coat,skin,hy);
        continue;
      }
      if(person.activity?.kind==='basketball'){
        const action=person.activity.action,t=person.activity.t;
        let hand;
        if(action==='shoot'){
          const raise=THREE.MathUtils.smoothstep(t,3.1,3.45),follow=1-THREE.MathUtils.smoothstep(t,3.8,4.15);
          hand=localPoint(person,side*.15,1.05+.92*raise*follow,.27+.15*raise);
        }else if(action==='dribble'&&side===1){
          const bounce=Math.abs(((t*1.65)%1)*2-1);
          hand=localPoint(person,side*.30,.72+.28*bounce,.35);
        }else if(action==='catch'){
          hand=localPoint(person,side*.22,1.12,.43);
        }else hand=localPoint(person,side*.27,hy-.62,.17+stride*.17);
        linkedArm(person,side,hand,coat,skin,hy);
        continue;
      }
      if(interview&&side===-1){
        const gesture=.5+.5*Math.sin(time*3.4+id);
        const hand=localPoint(person,-.32,.93+.22*gesture,.25+.1*gesture);
        linkedArm(person,side,hand,coat,skin,hy);
        continue;
      }
      if(person.dog&&side===-1){
        linkedArm(person,side,person.dog.hand,coat,skin,hy);
        continue;
      }
      if(person.activity?.kind==='ball'&&side===1){
        const cycle=(time*1.35+id*.13)%1;
        const hand=localPoint(person,side*.29,.92+.10*Math.sin(cycle*Math.PI*2),.31);
        linkedArm(person,side,hand,coat,skin,hy);
        // Rebound follows a parabolic arc between the ground and the hand.
        const height=Math.abs(2*cycle-1);
        const p=hand.clone();
        p.y=y+.13+(hand.y-y-.13)*(height*(2-height));
        const spin=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),time*2);
        worldPart(playBall,p,spin,new THREE.Vector3(1,1,1));
        worldPart(playBallStripe,p,spin,new THREE.Vector3(1,1,1));
        continue;
      }
      if(playing){
        const hand=localPoint(person,side*.26,hy-(fleeing?.43:.57)+.13*Math.sin(phase+side),.24+stride*(fleeing?.34:.26));
        linkedArm(person,side,hand,coat,skin,hy);
        continue;
      }
      if(person.linkPose?.side===side){
        const hand=localPoint(person,side*.24,hy-.81,stride*.224+.065).lerp(person.linkPose.grip,person.linkPose.weight);
        linkedArm(person,side,hand,coat,skin,hy);
        continue;
      }
      if(usesCane&&side===caneSide){
        const swing=moving?Math.sin(phase)*.17:0;
        const hand=localPoint(person,side*.31,.84,.16+swing*.45);
        const tip=localPoint(person,side*.38,0,.24+swing);
        tip.y+=moving?Math.max(0,Math.sin(phase))*0.07:0;
        linkedArm(person,side,hand,coat,skin,hy);
        worldSegment(caneShaft,tip,hand,1,1);
        const gripRotation=new THREE.Quaternion().setFromAxisAngle(socialUp,yaw);
        worldPart(caneGrip,hand,gripRotation,new THREE.Vector3(.025,.027,.075));
        worldPart(caneTip,tip,new THREE.Quaternion(),new THREE.Vector3(1,1,1));
        continue;
      }
      if(person.conversation?.speaking&&side===-1){
        const gesture=.5+.5*Math.sin(time*3.2+id);
        const hand=localPoint(person,side*(.32+gesture*.11),.92+gesture*.31,.27+gesture*.14);
        linkedArm(person,side,hand,coat,skin,hy);
        continue;
      }
      const arm=side*.24,wrist=(f?.wrist??stride)*.224+.065+(gait?.lag??0)*.28,elbow=stride*.12-.037;
      segment(x,y,z,yaw,c,s,arm,hy-.24,.51*lean-arm*twist,hy-.535,elbow,coat);
      segment(x,y,z,yaw,c,s,arm,hy-.535,elbow,hy-.81,wrist,coat);
      stamp(hands,x+c*arm+s*wrist,y+hy-.81,z-s*arm+c*wrist,yaw,skin);
    }
    personScale=personWidth=1;personLift=0;
  }
  const riverWalks=[];
  for(const [bank,radius] of waterfront.entries())for(const axis of ['x','z'])for(const side of [-1,1]){
    const depth=side*(radius+(bank?8:-4));
    const gaps=bridgeRoutes.filter(b=>b.axis===axis&&b.sign===side).sort((a,b)=>a.offset-b.offset);
    let start=-radius+12;
    for(const gap of [...gaps,{offset:radius,width:16}]){
      const end=gap.offset-gap.width/2-4;
      if(end-start>20)riverWalks.push({axis,depth,start,end,y:bank?.08:.05});
      start=gap.offset+gap.width/2+4;
    }
  }
  function riverPedestrians(observer){
    for(const [index,route] of riverWalks.entries()){
      const across=route.axis==='x'?observer.x:observer.z;
      const along=route.axis==='x'?observer.z:observer.x;
      if(Math.abs(across-route.depth)>180||along<route.start-180||along>route.end+180)continue;
      const length=route.end-route.start,loop=length*2,count=Math.ceil(loop/78);
      for(let i=0;i<count;i++){
        const party=household(index+i);
        for(let member=0;member<party.roles.length;member++){
        const spacing=partySpacing(party,member);
        const distance=((time*party.speed+i*loop/count+index*11-spacing.back)%loop+loop)%loop;
        const returning=distance>=length;
        const position=route.start+(returning?loop-distance:distance);
        if(Math.hypot(along-position,across-route.depth)>180)continue;
        const lane=route.depth+(returning?.62:-.62)+spacing.lateral;
        const heading=(route.axis==='x'?0:Math.PI/2)+(returning?Math.PI:0);
        walk(route.axis==='x'?lane:position,route.y,route.axis==='x'?position:lane,heading,time*5+i,(index+i)*13+member,'river:'+index+':'+i+':'+member,false,0,null,0,party.roles[member],party.kind);
        }
      }
    }
  }
  function bridgePedestrians(observer) {
    for(const [index,bridge] of bridgeRoutes.entries()){
      const midpoint=(bridge.start+bridge.end)/2;
      const center=bridge.sign*(bridge.islandHalf+midpoint);
      const x=bridge.axis==='x'?center:bridge.offset;
      const z=bridge.axis==='z'?center:bridge.offset;
      if(Math.hypot(observer.x-x,observer.z-z)>650)continue;
      const radius=0.6;
      const first=bridge.start+2,last=bridge.end-2;
      const straight=last-first,arc=Math.PI*radius,loop=2*(straight+arc);
      const middle=bridge.roadWidth/2+1.25;
      for(const side of [-1,1]){
        for(let i=0;i<8;i++){
          const party=household(index*8+i);
          for(let member=0;member<party.roles.length;member++){
          const spacing=partySpacing(party,member);
          let d=((time*party.speed+(i+index*.43+side*.18)*loop/8-spacing.back-(member===1?.56:0))%loop+loop)%loop;
          let along,across,da,dc;
          if(d<straight){
            along=first+d;across=middle-radius;da=1;dc=0;
          }else if((d-=straight)<arc){
            const a=d/radius;
            along=last+radius*Math.sin(a);across=middle-radius*Math.cos(a);
            da=Math.cos(a);dc=Math.sin(a);
          }else if((d-=arc)<straight){
            along=last-d;across=middle+radius;da=-1;dc=0;
          }else{
            const a=(d-straight)/radius;
            along=first-radius*Math.sin(a);across=middle+radius*Math.cos(a);
            da=-Math.cos(a);dc=-Math.sin(a);
          }
          const longitudinal=bridge.sign*(bridge.islandHalf+along);
          const lateral=bridge.offset+side*(across+spacing.lateral*.73);
          const px=bridge.axis==='x'?longitudinal:lateral;
          const pz=bridge.axis==='z'?longitudinal:lateral;
          if(Math.hypot(px-observer.x,pz-observer.z)>510)continue;
          const dx=bridge.axis==='x'?bridge.sign*da:side*dc;
          const dz=bridge.axis==='z'?bridge.sign*da:side*dc;
          walk(px,bridge.roadHeight(along)+bridge.sidewalkHeight,pz,Math.atan2(dx,dz),time*6+i,index*32+i+(side===1?16:0),'bridge:'+index+':'+side+':'+i+':'+member,false,0,null,0,party.roles[member],party.kind);
          }
        }
      }
    }
  }
  const crossingStates=new Map();
  function updatePedestrians(dt, observer, camera) {
    if(camera)crowdFrustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    renderTraffic(observer,camera);
    if(!camera||roadsChanged||!roadView.equals(viewProjection)){
      for(const batch of roadBatches)batch.refresh(camera);
      roadsChanged=!camera;
      if(camera)roadView.copy(viewProjection);
    }
    signals.refresh(observer,time,camera?inView:null);
    socialWalks.length=0;socialGroups.clear();dogs.length=0;dogModels.begin();playBall.count=playBallStripe.count=0;
    caneShaft.count=caneGrip.count=caneTip.count=0;
    crimeFootage.refresh(time);panic.refresh(time);walkers.begin(dt);
    witnessPhone.count=witnessScreen.count=0;
    witnessCalls.tick(dt,time,key=>{const state=civilianState.get(key);return !state||state.health>0&&!state.medical;});
    detail.begin(observer);
    pedestrianDt=dt;
    for(const [key,g] of gaits)if(time-g.seen>.45)gaits.delete(key);
    pedestrianTraffic.refresh(cars,controlled,playerRoadSpeed,time);
    if(pedestrianReactions.size>500)for(const [key,reaction] of pedestrianReactions){
      if(time>reaction.until+3)pedestrianReactions.delete(key);
    }
    shoulders.count=collars.count=hair.count=hands.count=shoes.count=torsos.count=heads.count=limbs.count=cones.count=scoops.count=cups.count=straws.count=bottles.count=bottleNecks.count=0;
    gatherCrimeWitnesses(observer);
    civilians.length=0;roadPedestrians.clear();
    for(const [key,state] of civilianState)if(state.until<=time)civilianState.delete(key);
    for(const [key,state] of fallen){
      if(state.until<=time){fallen.delete(key);continue;}
      if(Math.hypot(state.x-observer.x,state.z-observer.z)<245)drawFallen(state);
    }
    for(const {cx,cz,groups} of nearbyBlocks){
      if((cx-observer.x)**2+(cz-observer.z)**2>245**2)continue;
      for(const {party,members,phase,offset} of groups){
        const tick=time*party.speed+phase+offset;
        for(const {role,id,key,spacing} of members){
          const u=((tick-spacing.back)%151.2+151.2)%151.2,side=Math.floor(u/37.8),a=u%37.8-18.9;
          const lane=18.9+spacing.lateral;
          const dx=side===0?a:side===1?lane:side===2?-a:-lane;
          const dz=side===0?-lane:side===1?a:side===2?lane:-a;
          walk(cx+dx,cx||cz?.42:0,cz+dz,(1-side)*Math.PI/2,tick*5,id,key,false,0,null,0,role,party.kind);
        }
      }
    }
    // Every four-way and waterfront junction gets a protected pedestrian
    // crossing. Stagger the crossing side and alternate direction per cycle.
    const progress=signals.pedestrianProgress(time);
    const cycle=Math.floor(time/signals.period);
    const cycleTime=time%signals.period;
    const gx=Math.floor(observer.x/blockSpacing),gz=Math.floor(observer.z/blockSpacing);
    for(let i=gx-4;i<=gx+4;i++)for(let j=gz-4;j<=gz+4;j++){
      const x=(i+0.5)*blockSpacing,z=(j+0.5)*blockSpacing;
      if(!signals.valid(x,z) || Math.hypot(x-observer.x,z-observer.z)>230)continue;
      // On the waterfront, cross on the land side. The opposite
      // stripe would put the waiting queue beyond the quay railing.
      const quay=(outerGridRadius+.5)*blockSpacing;
      const edgeX=Math.abs(x)===quay&&Math.abs(z)<=quay;
      const edgeZ=Math.abs(z)===quay&&Math.abs(x)<=quay;
      if(edgeX&&edgeZ)continue;
      const axis=edgeX?'z':edgeZ?'x':(i+j)%2===0?'x':'z';
      const side=edgeX?-Math.sign(x):edgeZ?-Math.sign(z):-1;
      const across=side*9.7;
      const key=i+':'+j;
      let state=crossingStates.get(key);
      if(!state || state.cycle!==cycle){
        const directions=state?state.directions.map((direction,k)=>
          state.escape[k]?Math.sign(state.escape[k].target):state.allowed?-direction:direction):
          [cycle%2===0?1:-1,cycle%2===0?1:-1];
        state={cycle,allowed:null,directions,escape:[null,null]};
        crossingStates.set(key,state);
      }
      if(progress>=0 && state.allowed===null){
        // Stay on the curb if an emergency vehicle has not cleared the crossing.
        const midX=x+(axis==='x'?0:across);
        const midZ=z+(axis==='z'?0:across);
        state.allowed=!signals.priorityActive(x,z) && progress<.12 &&
          !traffic.crossingOccupied(midX+(axis==='z'?side*.4:0),midZ+(axis==='x'?side*.4:0),axis);
      }
      for(let k=0;k<2;k++){
        const passed=cycleTime>=signals.walkEnd;
        const crossingParty=household(i+j).kind;
        const delay=['family','couple','friends','grandparents'].includes(crossingParty)?0:.12*k;
        const u=state.allowed?(passed?1:Math.max(0,Math.min(1,(progress-delay)/.82))):0;
        const direction=state.directions[k];
        let along=direction*(10.1-20.2*u);
        let escape=state.escape[k];
        const lateral=across+side*k*.8;
        const px=x+(axis==='x'?along:lateral),pz=z+(axis==='z'?along:lateral);
        if(!escape&&u>0&&u<1){
          const danger=pedestrianTraffic.threat(px,Math.abs(along)>8?.42:0,pz,true);
          if(danger){
            // Run to whichever curb is on this side of the vehicle's lane.
            const center=danger.p[axis]-(axis==='x'?x:z);
            const target=Math.sign(along-center||along||direction)*10.1;
            escape=state.escape[k]={along,target};
          }
        }
        let heading=-direction,pace=u>0&&u<1?time*9:0;
        if(escape){
          const delta=escape.target-escape.along;
          escape.along+=Math.sign(delta)*Math.min(Math.abs(delta),dt*5.2);
          along=escape.along;heading=Math.sign(delta)||Math.sign(escape.target);
          pace=Math.abs(delta)>.03?time*15:0;
        }else{
          const alert=pedestrianTraffic.threat(px,Math.abs(along)>8?.42:0,pz);
          if(alert&&u===0)heading=Math.sign(alert.p[axis]-(axis==='x'?px:pz))||heading;
        }
        walk(x+(axis==='x'?along:lateral),Math.abs(along)>8?0.42:0,z+(axis==='z'?along:lateral),
          axis==='z'?(heading>0?0:Math.PI):(heading>0?Math.PI/2:-Math.PI/2),pace,k+Math.abs(i+j),'cross:'+i+':'+j+':'+k,false,0,
          axis,axis==='x'?x:z,household(i+j).kind==='family'?(k?'child':'parent'):household(i+j).kind==='grandparents'?'elder':'adult',household(i+j).kind);
      }
    }
    if(crossingStates.size>1000){
      for(const [key,state] of crossingStates)if(state.cycle<cycle-1)crossingStates.delete(key);
    }
    if (Math.hypot(observer.x-park,observer.z-park)<300) {
      if(parkSports){parkSports.ball.visible=true;parkSports.sample(time).forEach(queueSportActor);
        if([...panic.states.keys()].some(key=>key.startsWith('sports:hooper:')||key.startsWith('sports:court:'))||
          socialWalks.some(p=>p.key.startsWith('sports:hooper:')&&p.activity?.kind!=='basketball'))parkSports.ball.visible=false;
      }
      // Dedicated play patches are clear of trees and shrubs. Parents remain
      // within a few metres and turn their heads to follow the children's play.
      for(const [i,area] of playAreas.entries()){
        if(sportsFootprint(area.x,area.z,1))continue;
        const cx=park+area.x,cz=park+area.z;
        const parent=walk(cx-3.9,.18,cz-1.8,Math.PI/2,0,600+i,'play:parent:'+i,false,0,null,0,'parent','solo',{kind:'watch'});
        let child;
        if(area.kind==='tag'){
          for(let k=0;k<2;k++){
            const angle=time*.67+i*1.5+k*Math.PI,radius=2.5+.25*Math.sin(time*.7+i);
            const p=walk(cx+Math.cos(angle)*radius,.18,cz+Math.sin(angle)*radius,-angle, time*8,700+i*3+k,
              'play:tag:'+i+':'+k,false,0,null,0,'child','solo',{kind:'tag'});
            if(p)child=p;
          }
        }else{
          child=walk(cx,.18,cz,Math.PI/2,0,740+i,'play:ball:'+i,false,0,null,0,'child','solo',{kind:'ball'});
          walk(cx+1.8,.18,cz+.5,-Math.PI/2,0,750+i,'play:friend:'+i,false,0,null,0,'child','solo',{kind:'ball'});
        }
        if(parent&&child){parent.activity.watchYaw=Math.atan2(child.x-parent.x,child.z-parent.z);parent.yaw=parent.activity.watchYaw;}
      }
      for(const [i,offset] of [[-23,-33],[-8,-33],[27,-20]].entries()){
        const p=walk(park+offset[0],.18,park+offset[1],i===1?-Math.PI/2:Math.PI/2,0,815+i,'sports:watch:'+i,false,0,null,0,'parent','solo',{kind:'watch'});
        if(p)p.activity.watchYaw=p.yaw;
      }
      // Closed, continuous paths around the inner and outer lawns.
      for(let group=0;group<32;group++){
        const party=household(group),radius=group%2?25:42;
        const edge=radius*2,loop=edge*4;
        for(let member=0;member<party.roles.length;member++){
          const spacing=partySpacing(party,member);
          const u=((time*party.speed+group*loop/16-spacing.back)%loop+loop)%loop;
          const side=Math.floor(u/edge),a=u%edge-radius;
          const lane=radius+spacing.lateral;
          walk(park+[a,lane,-a,-lane][side],.27,park+[-lane,a,lane,-a][side],
            (1-side)*Math.PI/2,time*5,group*13+member,'park:path:'+group+':'+member,false,0,null,0,party.roles[member],party.kind);
        }
      }
    }
    for(const [i,seat] of benchSeats.entries()){
      if((!seat.refreshment&&i%3===2) || Math.hypot(seat.x-observer.x,seat.z-observer.z)>235)continue;
      walk(seat.x,seat.y,seat.z,seat.yaw,0,i,'bench:'+i,true,seat.refreshment,null,0,i%5===0?'elder':'adult',i%2?'couple':'friends');
    }
    riverPedestrians(observer);
    bridgePedestrians(observer);
    parkingPeople.begin();
    const serving=new Set();
    for(const car of curbParking.trips){
      const trip=car.parking;
      if(!trip)continue;
      if(trip.kind==='bus'&&trip.phase==='busStop')serving.add(trip.stop.id);
      const poses=trip.poses||(trip.pose?[trip.pose]:[]);
      for(const pose of poses){
        const key='parking:'+car.id+':'+trip.stopKey+':'+(pose.key||'passenger');
        if(civilianState.get(key)?.health<=0||civilianState.get(key)?.medical){
          if(trip.kind!=='bus')curbParking.passengerLost(car);
          continue;
        }
        if(Math.hypot(pose.x-observer.x,pose.z-observer.z)>150)continue;
        if(pose.seat<.65&&!traffic.containsPedestrian(pose.x,pose.y,pose.z,.4)){
          const alarm=panic.stateFor(key,walkers.get(key)||pose,time,{role:'adult',id:pose.id,groupType:'solo'});
          if(alarm){walk(pose.x,pose.y,pose.z,pose.yaw,0,pose.id,key);continue;}
        }
        const accepted=walkers.place(key,pose.x,pose.y,pose.z,pose.yaw,false,car);
        if(!accepted)continue;
        const adjusted={...pose,x:accepted.x,z:accepted.z,yaw:accepted.yaw};
        parkingPeople.draw(adjusted,time,detail,scene.userData.rainIntensity>0,dt,key);
        // Occupants and people occluded by a vehicle never become invisible targets.
        if(pose.seat<.65&&!traffic.containsPedestrian(adjusted.x,pose.y,adjusted.z,.4))
          recordCivilian(key,adjusted.x,pose.y,adjusted.z,adjusted.yaw,pose.id,null,0);
      }
    }
    for(const stop of busStops.nearby(observer.x,observer.z)){
      if(serving.has(stop.id))continue;
      for(let i=0;i<2;i++){
        const along=stop.block+stop.sign*(-.8-i*1.35),across=stop.route.offset+stop.side*9.15;
        walk(stop.axis==='x'?along:across,.42,stop.axis==='z'?along:across,
          stop.axis==='x'?(stop.side>0?Math.PI:0):(stop.side>0?-Math.PI/2:Math.PI/2),0,
          Math.abs(Math.round(stop.block+i*7))%60,'bus-wait:'+stop.id+':'+i);
      }
    }
    // A witness can leave its ordinary route, including its original
    // visibility cell or bus stop, while the incident is still active.
    for(const [key,state] of panic.states){
      if(state.rendered===time||!state.stood&&key.startsWith('sports:')||civilianState.get(key)?.health<=0)continue;
      const p=state.position;
      if(Math.hypot(p.x-observer.x,p.z-observer.z)>250)continue;
      walk(p.x,p.y,p.z,p.yaw,0,state.id,key,false,0,null,0,state.role,state.groupType);
    }
    for(const call of witnessCalls.waiting){
      if(call.rendered===time||call.ended||Math.hypot(call.waitingPosition.x-observer.x,call.waitingPosition.z-observer.z)>250)continue;
      const p=call.waitingPosition;
      walk(p.x,p.y,p.z,0,0,call.callerId||0,call.caller,false,0,null,0,call.role||'adult',call.groupType||'solo');
    }
    for(const assignment of crowdAssignments.values()){
      if(assignment.rendered||civilianState.get(assignment.key)?.health<=0||civilianState.get(assignment.key)?.medical)continue;
      const p=assignment.position;
      walk(p.x,p.y,p.z,0,0,assignment.id,assignment.key,false,0,null,0,assignment.role,assignment.groupType);
    }
    prepareSocialPoses();prepareDogs(camera);
    for(const person of socialWalks)renderWalker(person,camera);
    dogModels.end();upload(playBall);upload(playBallStripe);upload(witnessPhone);upload(witnessScreen);
    walkers.end();parkingPeople.end();detail.end();
    for (const mesh of [torsos,heads,limbs,hair,hands,shoes,shoulders,collars,cones,scoops,cups,straws,bottles,bottleNecks,caneShaft,caneGrip,caneTip]) upload(mesh);
  }
  const ranRed=(from,to)=>signals.crossedRed(from,to,time);
  return {trafficReady:views.ready,ranRed,pedestrianSpeedLimit,pedestrianBlocked:(unit,position,yaw)=>solids.vehicle(unit,position,yaw)||roadPedestrians.blocked(unit,position,yaw),responderMayProceed:(unit,goal)=>signals.responderMayProceed(unit,goal,time)&&turns.reserveResponder(unit,traffic,time),sabotageSignals:pos=>signals.sabotage(pos,time),cars,takeCar,leaveCar,preserveCar,updateTraffic,updatePedestrians,civilians,dogs,hitCivilian,reportPanic:position=>panic.alarm(position,time),
    queueWitnessCall:(position,details,witnesses)=>{
      const call=witnessCalls.queue(position,details,witnesses,time);
      if(call)crimeFootage.register(call,witnesses,time);
      return call;
    },
    captureWitnessFootage:(suspect,canSee,initial=false)=>crimeFootage.capture(time,suspect,initial?civilians:socialWalks,canSee,initial),
    drainWitnessCalls:()=>witnessCalls.drain(),holdMedicalVictim,takeMedicalVictim,
    witnessPosition:key=>{const call=witnessCalls.forCaller(key);return call?call.waitingPosition.clone():null;},
    interviewWitness:(key,position)=>witnessCalls.interview(key,position),releaseWitness:key=>witnessCalls.release(key),resetCivilians};
}
