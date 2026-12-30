// Three r128 has no per-instance culling. Keep contiguous cell ranges on
// the CPU and repack the visible prefix only when the view changes cells.
export function createDistricts(scene) {
  const cells = new Map(), batches = [], bounds = new THREE.Box3();
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const size = 116;
  const previousView=new THREE.Matrix4();
  let viewValid=false;
  function add(geometry, material, matrices, range, cast, receive, colors=null) {
    if (!matrices.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.frustumCulled = false;
    mesh.matrixAutoUpdate = false;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.userData.districtPass='main';
    scene.add(mesh);
    // Each view receives only its own visible instances. Materials, vertex
    // data and source transforms remain shared across the two passes.
    const reflective=!material.userData?.noPlanarReflection&&!material.transparent&&!material.isShaderMaterial&&!material.bumpMap?.isDataTexture&&
      (material.map||material.emissive?.getHex()||material.isMeshBasicMaterial||cast);
    let mirror=null;
    if(reflective){
      mirror=new THREE.InstancedMesh(geometry,material,matrices.length);
      mirror.frustumCulled=false;mirror.matrixAutoUpdate=false;mirror.receiveShadow=receive;
      mirror.layers.set(2);mirror.userData.districtPass='reflection';
      mirror.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mirror.count=0;scene.add(mirror);
    }
    const groups = new Map();
    for (const [index,matrix] of matrices.entries()) {
      const x = Math.round(matrix.elements[12] / size), z = Math.round(matrix.elements[14] / size);
      const key = x * 1000 + z;
      if (!cells.has(key)) cells.set(key, {
        sphere: new THREE.Sphere(new THREE.Vector3(x * size, 190, z * size), 225)
      });
      const cell = cells.get(key);
      if (!groups.has(cell)) groups.set(cell, []);
      groups.get(cell).push({matrix,index});
    }
    const spans = [];
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    for (const [cell, list] of groups) {
      const data = new Float32Array(list.length * 16);
      list.forEach(({matrix}, i) => matrix.toArray(data, i * 16));
      const tint=colors?new Float32Array(list.length*3):null;
      if(tint)list.forEach(({index},i)=>colors[index].toArray(tint,i*3));
      // Nearby cells used to submit even the streets behind the camera.
      // Retain shadow casters in the moonlight volume. Share conservative bounds
      // across low street fixtures and separately across taller structures.
      const box=new THREE.Box3();
      for(const {matrix} of list)box.union(bounds.copy(geometry.boundingBox).applyMatrix4(matrix));
      const category=range===Infinity?'permanent':cast?'caster':box.max.y<32?'street':'high';
      const region=cell[category]??={box:new THREE.Box3(),visible:true};
      region.box.union(box.expandByScalar(2));
      spans.push({ cell, data, tint, region, active: false, reflected: false });
    }
    if(colors){
      mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(matrices.length*3),3).setUsage(THREE.DynamicDrawUsage);
      if(mirror)mirror.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(matrices.length*3),3).setUsage(THREE.DynamicDrawUsage);
    }
    batches.push({ mesh, mirror, spans, rangeSq:range*range });
    viewValid=false;
    matrices.length = 0;
  }
  function updateRegion(region){
    if(!region)return;
    const box=region.box;
    region.visible=frustum.intersectsBox(box);
    // The wet street pass reflects the viewing volume about world Y=0.
    bounds.copy(box);
    bounds.min.y=-box.max.y;bounds.max.y=-box.min.y;
    region.reflected=frustum.intersectsBox(bounds);
  }
  const previousShadow=new THREE.Vector3();
  let previousRefresh;
  function update(camera,shadowCenter,shadowRefresh=true) {
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(viewValid&&previousRefresh===shadowRefresh&&previousView.equals(projection)&&(!shadowCenter||previousShadow.equals(shadowCenter)))return;
    previousRefresh=shadowRefresh;
    if(shadowCenter)previousShadow.copy(shadowCenter);
    previousView.copy(projection);viewValid=true;
    frustum.setFromProjectionMatrix(projection);
    for (const cell of cells.values()) {
      const p = cell.sphere.center;
      cell.distanceSq=(p.x-camera.position.x)**2+(p.z-camera.position.z)**2;
      cell.visible = cell.distanceSq < 400**2 || frustum.intersectsSphere(cell.sphere);
      updateRegion(cell.permanent);
      // The 224 m square moon shadow volume extends less than 400 m
      // from its snapped target, including the far corners. Retain every
      // potential caster there even when the camera faces away.
      if(cell.permanent)cell.casts=!shadowCenter||cell.permanent.box.distanceToPoint(shadowCenter)<400;
      if(cell.visible){
        updateRegion(cell.street);updateRegion(cell.high);updateRegion(cell.caster);
        if(cell.caster)cell.caster.casts=!shadowCenter||cell.caster.box.distanceToPoint(shadowCenter)<400;
      }
    }
    for (const { mesh, mirror, spans, rangeSq } of batches) {
      let changed=false,reflectionChanged=false;
      for(const span of spans){
        const inRange=rangeSq===Infinity||span.cell.visible&&span.cell.distanceSq<rangeSq;
        const shadow=shadowRefresh&&mesh.castShadow&&(rangeSq===Infinity?span.cell.casts:span.region.casts);
        const active=inRange&&(span.region.visible||shadow);
        const reflected=Boolean(mirror&&inRange&&span.region.reflected);
        if(active!==span.active){changed=true;span.active=active;}
        if(reflected!==span.reflected){reflectionChanged=true;span.reflected=reflected;}
      }
      if(changed||!mesh.instanceMatrix.version)repack(mesh,spans,'active');
      if(mirror&&(reflectionChanged||!mirror.instanceMatrix.version))repack(mirror,spans,'reflected');
    }
  }
  function repack(mesh,spans,property){
    const attr=mesh.instanceMatrix;
    let offset=0;
    for(const span of spans)if(span[property]){
      attr.array.set(span.data,offset);
      if(span.tint)mesh.instanceColor.array.set(span.tint,offset/16*3);
      offset+=span.data.length;
    }
    mesh.visible=offset>0;mesh.count=offset/16;
    if(offset){
      attr.updateRange.count=offset;attr.needsUpdate=true;
      if(mesh.instanceColor){mesh.instanceColor.updateRange.count=offset/16*3;mesh.instanceColor.needsUpdate=true;}
    }
  }
  return { add, update };
}

// Static boxes can span multiple blocks, including entire ground slabs.
export function indexBounds(boxes) {
  const cells = new Map();
  const cell = n => Math.floor(n / 58);
  for (const b of boxes) {
    for (let x = cell(b.min.x); x <= cell(b.max.x); x++)
      for (let z = cell(b.min.z); z <= cell(b.max.z); z++) {
        const key = 1000 * x + z;
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(b);
      }
  }
  // The static index never changes. Most queries repeat the same few cell
  // rectangles while the camera, collision body and AI move within a block.
  // Bound retained references and preserve the original iteration order.
  const cache=new Array(16);
  let next=0;
  const query=(p,radius)=>{
    const x0=cell(p.x-radius),x1=cell(p.x+radius);
    const z0=cell(p.z-radius),z1=cell(p.z+radius);
    if(x0===x1&&z0===z1)return cells.get(x0*1000+z0)?.slice()||[];
    for(const hit of cache){
      if(hit&&hit.x0===x0&&hit.x1===x1&&hit.z0===z0&&hit.z1===z1)return hit.boxes.slice();
    }
    const found=new Set();
    for(let x=x0;x<=x1;x++)for(let z=z0;z<=z1;z++){
      const list=cells.get(x*1000+z);
      if(list)for(const box of list)found.add(box);
    }
    const result=Array.from(found);
    if(result.length<=4096){
      cache[next]={x0,x1,z0,z1,boxes:result};
      next=(next+1)%cache.length;
      return result.slice();
    }
    return result;
  };
  // Visit only cells crossed by a line of sight. Static bounds are inserted
  // into every cell they touch, including objects exactly on an edge.
  query.someAlongSegment=(a,b,predicate)=>{
    const dx=b.x-a.x,dz=b.z-a.z;
    let x=cell(a.x),z=cell(a.z);
    const endX=cell(b.x),endZ=cell(b.z),stepX=Math.sign(dx),stepZ=Math.sign(dz);
    const deltaX=dx?58/Math.abs(dx):Infinity,deltaZ=dz?58/Math.abs(dz):Infinity;
    let boundaryX=dx?((x+(stepX>0?1:0))*58-a.x)/dx:Infinity;
    let boundaryZ=dz?((z+(stepZ>0?1:0))*58-a.z)/dz:Infinity;
    const tested=new Set();
    while(true){
      const list=cells.get(x*1000+z);
      if(list)for(const box of list){
        if(tested.has(box))continue;
        tested.add(box);
        if(predicate(box))return true;
      }
      if(x===endX&&z===endZ)return false;
      if(x!==endX&&(z===endZ||boundaryX<=boundaryZ)){x+=stepX;boundaryX+=deltaX;}
      else{z+=stepZ;boundaryZ+=deltaZ;}
    }
  };
  return query;
}
