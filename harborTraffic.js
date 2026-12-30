import {merge} from './mergeGeometry.js';
// All crossings follow the city's half-block avenue coordinates.
import {solidMember} from './collisionShapes.js';
export const BRIDGE_DECK_WIDTH=22;
export const BRIDGE_LAYOUT = [
  { axis:'x',sign:1,offset:-377,name:'Eastgate Bridge' },
  { axis:'x',sign:-1,offset:377,name:'Gargoyle Bridge' },
  { axis:'z',sign:1,offset:-435,name:'Mariner Bridge' },
  { axis:'z',sign:-1,offset:435,name:'Bristol Viaduct' },
  { axis: 'z', sign: -1, offset: -145, name: 'Raven Gate Bridge' },
  { axis: 'z', sign: -1, offset: -609, name: 'Candlewick Bridge' },
  { axis: 'z', sign: 1, offset: 145, name: 'Blackwater Bridge' },
  { axis: 'z', sign: 1, offset: 609, name: 'Ferryman Bridge' },
  { axis: 'x', sign: -1, offset: -87, name: 'Ironveil Bridge' },
  { axis: 'x', sign: -1, offset: -551, name: 'Coventry Crown Bridge' },
  { axis: 'x', sign: 1, offset: 87, name: 'Duskwatch Bridge' },
  { axis: 'x', sign: 1, offset: 551, name: 'Nightfall Bridge' }
];

// Split shore paving and coping at the bridge mouths.
export function shoreSegments(axis,sign,min,max) {
  const gaps=BRIDGE_LAYOUT.filter(b=>b.axis===axis && b.sign===sign)
    .map(b=>b.offset).sort((a,b)=>a-b);
  const segments=[];
  let start=min;
  const halfWidth=BRIDGE_DECK_WIDTH/2;
  for(const offset of gaps) {
    if(offset+halfWidth<=min || offset-halfWidth>=max)continue;
    const end=Math.min(max,offset-halfWidth);
    if(end>start)segments.push([start,end]);
    start=Math.max(start,offset+halfWidth);
  }
  if(start<max)segments.push([start,max]);
  return segments;
}

// Mainland connections and moving marine traffic around the existing Gotham island.
export function buildHarborTraffic(scene, { islandHalf, waterLevel, colliders, envMap, asphalt, paving, districts }) {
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
    solidMember(colliders,a,b,diameter);
  }

  // Each mainland strip has a single solid top surface. This avoids the
  // overlapping asphalt and foundation planes that flickered at a distance.
  const thickness = mainlandOuter - mainlandEdge;
  for (const sign of [-1, 1]) {
    const center = sign * (mainlandEdge + thickness / 2);
    // The foundation is below the modular asphalt. Preserve the original
    // collision surface at road height and avoid coplanar top faces.
    box(center,-3.53,0,thickness,6.94,mainlandOuter*2,stone,false);
    box(0,-3.53,center,mainlandEdge*2,6.94,thickness,stone,false);
    for(const [x,z,w,d] of [[center,0,thickness,mainlandOuter*2],[0,center,mainlandEdge*2,thickness]]){
      const bounds=new THREE.Box3(new THREE.Vector3(x-w/2,-7,z-d/2),new THREE.Vector3(x+w/2,0,z+d/2));
      bounds.noGrapple=true;colliders.push(bounds);
    }
  }

  // Leave the avenue lanes clear beside both mainland waterfronts.
  for(const side of [-1,1]) {
    for(const [radius,width,normal] of [[mainlandOuter,11,-side],[mainlandEdge,10,side]]) {
      const center=side*radius+normal*width/2;
      const span=2*(radius+(normal===side?width:0));
      const inner=radius===mainlandEdge;
      for(const axis of ['x','z']) {
        const halfSpan=span/2-(axis==='z'?width:0);
        const segments=inner?shoreSegments(axis,side,-halfSpan,halfSpan):[[-halfSpan,halfSpan]];
        for(const [lo,hi] of segments) {
          const mid=(lo+hi)/2,length=hi-lo;
          box(axis==='x'?center:mid,0.04,axis==='x'?mid:center,
            axis==='x'?width:length,0.08,axis==='x'?length:width,paving,true);
        }
      }
    }
  }

  const bridgeRoutes = [];
  const deckWidth=BRIDGE_DECK_WIDTH,roadWidth=16,deckHeight=8.5;
  // Meet the quay rails without extending into the cross street.
  const start=-.65,end=channelWidth+.65;
  const deckLength=end-start;
  const deckY=along=>{
    if(along<=start || along>=end)return 0;
    const t=(along-start)/deckLength;
    return deckHeight*Math.sin(Math.PI*t)**2;
  };

  // Generate continuous curved strips with separate longitudinal faces. Shared
  // vertices along each face produce smooth normals, including the crest.
  function deckStrip(acrossMin,acrossMax,bottom,top,intervals,solid=true) {
    const positions=[],indices=[],uvs=[];
    const profile=[[acrossMin,top],[acrossMax,top],[acrossMax,bottom],[acrossMin,bottom]];
    for(const [from,to] of intervals) {
      const count=Math.max(1,Math.ceil((to-from)/1.5));
      for(let face=0;face<(solid?4:1);face++) {
        const a=profile[face],b=profile[(face+1)%4];
        const base=positions.length/3;
        for(let i=0;i<=count;i++) {
          const along=THREE.MathUtils.lerp(from,to,i/count);
          const y=deckY(along);
          for(const [across,offset] of [a,b]) {
            positions.push(along,y+offset,across);
            uvs.push((along-start)/deckLength,(across+deckWidth/2)/deckWidth);
          }
          if(i<count) {
            const n=base+i*2;
            indices.push(n,n+1,n+2,n+1,n+3,n+2);
          }
        }
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uvs,2));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    return geometry;
  }
  const fullSpan=[[start,end]];
  const dashes=[];
  for(let along=start+3;along+2<end;along+=8)dashes.push([along,along+2.8]);
  const deckParts=[
    [deckStrip(-11,11,-0.94,0,fullSpan),asphalt],
    [deckStrip(-11,-8,0,0.15,fullSpan),paving],
    [deckStrip(8,11,0,0.15,fullSpan),paving],
    [deckStrip(-10.88,-10.72,0.15,1.3,fullSpan),steel],
    [deckStrip(10.72,10.88,0.15,1.3,fullSpan),steel],
    [deckStrip(-0.06,0.06,0.014,0.014,dashes,false),paint],
    [deckStrip(-6.86,-6.74,0.012,0.012,fullSpan,false),white],
    [deckStrip(6.74,6.86,0.012,0.012,fullSpan,false),white]
  ];

  function buildBridge(bridge) {
    const { axis, sign, offset } = bridge;
    const segmentCount = Math.ceil(deckLength / 3);
    const segmentLength = deckLength / segmentCount;
    const world = (along, across, y) => axis === 'x'
      ? new THREE.Vector3(sign * (islandHalf + along), y, offset + across)
      : new THREE.Vector3(offset + across, y, sign * (islandHalf + along));
    const lamps=[];
    bridgeRoutes.push({
      axis, sign, offset, name:bridge.name, islandHalf,
      minAlong: -241, maxAlong: channelWidth + 253,
      roadHeight: deckY, start, end, width:deckWidth, roadWidth, sidewalkHeight:0.15,lamps
    });
    const group=new THREE.Group();
    group.position.copy(world(0,0,0));
    group.rotation.y=axis==='x'?(sign===1?0:Math.PI):(sign===1?-Math.PI/2:Math.PI/2);
    for(const [geometry,material] of deckParts) {
      const mesh=new THREE.Mesh(geometry,material);
      mesh.receiveShadow=true;
      group.add(mesh);
    }
    scene.add(group);
    const surfaceY=(x,z)=>{
      const along=sign*(axis==='x'?x:z)-islandHalf;
      const across=Math.abs((axis==='x'?z:x)-offset);
      if(along<start || along>end || across>deckWidth/2)return null;
      return deckY(along)+(across>=8?0.15:0);
    };
    function bridgeBox(along, across, y, length, width, height, mat, solid = true, noGrapple = true) {
      const p = world(along, across, y);
      box(p.x, p.y, p.z, axis === 'x' ? length : width, height,
        axis === 'x' ? width : length, mat, solid, noGrapple);
    }

    // The boxes are spatial-index entries for the deck and rails. Walking
    // contacts sample the analytic curve, so feet never climb box steps.
    for(let i=0;i<segmentCount;i++) {
      const lo=start+i*segmentLength,hi=lo+segmentLength;
      const along=(lo+hi)/2;
      const low=Math.min(deckY(lo),deckY(hi));
      const high=Math.max(deckY(lo),deckY(hi),deckY(along));
      const p=world(along,0,0);
      const hx=axis==='x'?segmentLength/2:deckWidth/2;
      const hz=axis==='x'?deckWidth/2:segmentLength/2;
      const bounds=new THREE.Box3(
        new THREE.Vector3(p.x-hx,low-0.94,p.z-hz),
        new THREE.Vector3(p.x+hx,high+0.15,p.z+hz)
      );
      bounds.bridgeDeck=true;
      bounds.noGrapple=true;
      bounds.surfaceY=surfaceY;
      bounds.undersideY=(x,z)=>deckY(sign*(axis==='x'?x:z)-islandHalf)-.94;
      colliders.push(bounds);
      for(const edge of [-1,1]) {
        const rail=world(along,edge*10.8,0);
        const railX=axis==='x'?segmentLength/2:0.08;
        const railZ=axis==='x'?0.08:segmentLength/2;
        const railBounds=new THREE.Box3(
          new THREE.Vector3(rail.x-railX,low-.94,rail.z-railZ),
          new THREE.Vector3(rail.x+railX,high+1.3,rail.z+railZ)
        );
        railBounds.noGrapple=true;
        colliders.push(railBounds);
      }
      if(i%6===0) {
        for(const edge of [-1,1]) {
          const y=deckY(along);
          bridgeBox(along,edge*10.45,y+2.1,0.14,0.14,4.2,steel,true);
          bridgeBox(along,edge*10.05,y+4.1,0.8,0.45,0.22,warm);
          const p=world(along,edge*10.05,y+4.06);
          const angle=axis==='x'?(edge>0?Math.PI:0):(edge>0?-Math.PI/2:Math.PI/2);
          const slope=Math.atan(deckY(along+.5)-deckY(along-.5));
          lamps.push({x:p.x,y:p.y,z:p.z,angle,ground:y,roll:sign*edge*(axis==='x'?-1:1)*slope});
        }
      }
    }

    // High suspension towers stand outside the two shipping lanes. Crossbeams
    // and catenary cables give each bridge a recognizable harbor silhouette.
    const towerLocations = [65, channelWidth - 65];
    const towerTop = 39;
    for (const along of towerLocations) {
      for (const edge of [-1, 1]) {
        bridgeBox(along, edge * 13.2, 15.8, 4.6, 4.6, 47, concrete, true, false);
        bridgeBox(along, edge * 13.2, 38.9, 5.5, 5.5, 1.5, steel);
        bridgeBox(along, edge * 13.2, 40.0, 0.55, 0.55, 0.55, red);
        bridgeBox(along, edge * 13.2, waterLevel + 0.65, 5.6, 5.6, 1.3, stone);
      }
      bridgeBox(along, 0, 32, 2.3, 29, 2.6, steel);
      bridgeBox(along, 0, 37, 2.1, 29, 1.8, steel);
    }

    function cableY(along) {
      const [first, second] = towerLocations;
      if (along < first) return THREE.MathUtils.lerp(4.5, towerTop, (along - start) / (first - start));
      if (along > second) return THREE.MathUtils.lerp(towerTop, 4.5, (along - second) / (end - second));
      const t = (along - first) / (second - first);
      return 15 + (towerTop - 15) * Math.pow(2 * t - 1, 2);
    }
    for (const edge of [-1, 1]) {
      // Carry the hangers onto the outer deck girder. Anchor each end
      // in a capped stone pier, tying the promenade rail into the bridge.
      const across = edge * 10.86;
      for(const endPoint of [start,end]){
        bridgeBox(endPoint,across,2.16,1.85,1.28,4.68,concrete);
        bridgeBox(endPoint,across,4.52,2.05,1.47,.35,steel);
        bridgeBox(endPoint,across,4.78,1.46,1.04,.18,warm);
      }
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
          if (i < count && i % 2 === 0 && next.y > deckY(along) + 1.1) {
            const base=deckY(along);
            bridgeBox(along,across,base+.36,.58,.52,1.72,steel);
            bridgeBox(along,across,next.y,.55,.55,.64,steel);
            rod(world(along, across, base + 1.1), next, 0.14, steel);
          }
          previous = next;
        }
      }
    }

  }
  BRIDGE_LAYOUT.forEach(buildBridge);

  // Bridge spans have no distance cutoff. Cull only outside both views.
  for(const [mat,matrices] of boxBatches)districts.add(unitBox,mat,matrices,Infinity,false,false);
  for(const [mat,matrices] of rodBatches)districts.add(unitRod,mat,matrices,Infinity,false,false);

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
    // Keep the whole vessel animated, but draw repeated windows, containers
    // and navigation lights once per material across each rigid hull.
    for(const mat of [warm,white,boatLight,...containerColors]){
      const parts=model.children.filter(child=>child.material===mat);
      if(parts.length<2)continue;
      const geometry=merge(parts.map(part=>{
        part.updateMatrix();
        return {geo:part.geometry,m:part.matrix};
      }));
      model.remove(...parts);model.add(new THREE.Mesh(geometry,mat));
    }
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
      const hull = new THREE.Group();
      const wake = new THREE.Mesh(wakeGeometry, wakeMaterial);
      wake.rotation.x = -Math.PI / 2;
      wake.position.set(0, 0.025, -length * 0.52 - length);
      wake.scale.set(width * 2.6, length * 2, 1);
      root.add(wake, hull);
      root.position.y = waterLevel;
      scene.add(root);
      boats.push({ root, hull, type, lane, total, length,width, distance: (i + 0.35) * total / boatCount, phase: rand() * Math.PI * 2 });
    }
  }

  // The wake stays an individually sorted transparent object. Hulls are
  // opaque, so all visible boats of each type can share their draw calls.
  const vesselBatches=prototypes.map((prototype,type)=>{
    const count=boats.filter(boat=>boat.type===type).length;
    return prototype.children.map(part=>{
      part.updateMatrix();
      const mesh=new THREE.InstancedMesh(part.geometry,part.material,count);
      mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;mesh.count=0;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(mesh);
      return {mesh,matrix:part.matrix.clone()};
    });
  });
  const vesselFrustum=new THREE.Frustum(),vesselProjection=new THREE.Matrix4();
  const vesselSphere=new THREE.Sphere(new THREE.Vector3(),1),vesselMatrix=new THREE.Matrix4();
  function updateVesselViews(camera){
    vesselFrustum.setFromProjectionMatrix(vesselProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const parts of vesselBatches)for(const {mesh} of parts)mesh.count=0;
    for(const boat of boats){
      const {root,hull,length,type}=boat;
      vesselSphere.center.copy(root.position);vesselSphere.radius=length+5;
      let visible=vesselFrustum.intersectsSphere(vesselSphere);
      if(!visible){vesselSphere.center.y*=-1;visible=vesselFrustum.intersectsSphere(vesselSphere);}
      if(!visible)continue;
      root.updateMatrixWorld(true);
      for(const {mesh,matrix} of vesselBatches[type]){
        vesselMatrix.multiplyMatrices(hull.matrixWorld,matrix);
        mesh.setMatrixAt(mesh.count++,vesselMatrix);
      }
    }
    for(const parts of vesselBatches)for(const {mesh} of parts){
      mesh.visible=mesh.count>0;
      if(mesh.count){mesh.instanceMatrix.updateRange.count=mesh.count*16;mesh.instanceMatrix.needsUpdate=true;}
    }
  }

  let time = 0;
  const point = { x: 0, z: 0, dx: 0, dz: 0 };
  const local=new THREE.Vector3();
  function updateVessels(dt,rider) {
    time += dt;
    for (const boat of boats) {
      const { lane, root, hull, phase } = boat;
      const aboard=rider && Math.abs(rider.x-root.position.x)<26 && Math.abs(rider.z-root.position.z)<26 &&
        boatBounds(rider).some(b=>b.vessel===root && Math.abs(b.max.y-rider.y)<0.08 &&
          rider.x>=b.min.x && rider.x<=b.max.x && rider.z>=b.min.z && rider.z<=b.max.z);
      if(aboard){
        root.updateMatrixWorld(true);
        root.worldToLocal(local.copy(rider));local.y-=hull.position.y;
      }
      boat.distance = (boat.distance + lane.direction * lane.speed * dt + boat.total) % boat.total;
      routePosition(lane.radius, corner, boat.distance, point);
      root.position.set(point.x, waterLevel, point.z);
      root.rotation.y = Math.atan2(point.dx * lane.direction, point.dz * lane.direction);

      hull.position.y = Math.sin(time * 1.35 + phase) * 0.13;
      if(aboard){
        root.updateMatrixWorld(true);
        local.y+=hull.position.y;
        root.localToWorld(rider.copy(local));
      }
      hull.rotation.z = Math.sin(time * 0.88 + phase) * 0.022;
      hull.rotation.x = Math.cos(time * 1.1 + phase) * 0.014;
    }
  }
  function boatBounds(pos){
    const boxes=[];
    for(const boat of boats){
      const {root,length,width}=boat,p=root.position;
      if(Math.abs(p.x-pos.x)>28||Math.abs(p.z-pos.z)>28||Math.abs(p.y-pos.y)>10)continue;
      const c=Math.abs(Math.cos(root.rotation.y)),s=Math.abs(Math.sin(root.rotation.y));
      const decks=[[width,length,-0.48,1.07,0]];
      if(boat.type===0)decks.push([width*0.82,length*0.67,1.07,3.175,-0.65]);
      else if(boat.type===1)decks.push([width*0.74,length*0.23,1.07,3.65,-length*0.29],
        [.7,.7,3.65,5,-length*.35],
        [width*0.7,length*0.465,1.07,2.275,length*0.11]);
      else decks.push([width*0.71,length*0.33,1.07,2.475,-length*0.06],[.12,.12,2.475,3.55,-length*.12]);
      for(const [w,l,bottom,top,offset] of decks){
        const hx=(w*c+l*s)/2,hz=(w*s+l*c)/2;
        const x=p.x+Math.sin(root.rotation.y)*offset,z=p.z+Math.cos(root.rotation.y)*offset;
        const y=p.y+boat.hull.position.y;
        const box=new THREE.Box3(new THREE.Vector3(x-hx,y+bottom,z-hz),new THREE.Vector3(x+hx,y+top,z+hz));
        box.noGrapple=true;box.vessel=root;boxes.push(box);
      }
    }
    return boxes;
  }
  updateVessels(0);
  return { updateVessels, updateVesselViews, boatBounds,bridgeRoutes, mainlandEdge, mainlandOuter };
}
