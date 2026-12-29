// Three r128 has no per-instance culling. Keep contiguous cell ranges on
// the CPU and repack the visible prefix only when the view changes cells.
export function createDistricts(scene) {
  const cells = new Map(), batches = [];
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const size = 116;
  const previousView=new THREE.Matrix4();
  let viewValid=false;
  function add(geometry, material, matrices, range, cast, receive) {
    if (!matrices.length) return;
    const mesh = new THREE.InstancedMesh(geometry, material, matrices.length);
    mesh.frustumCulled = false;
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(mesh);
    const groups = new Map();
    for (const matrix of matrices) {
      const x = Math.round(matrix.elements[12] / size), z = Math.round(matrix.elements[14] / size);
      const key = x * 1000 + z;
      if (!cells.has(key)) cells.set(key, {
        sphere: new THREE.Sphere(new THREE.Vector3(x * size, 190, z * size), 225)
      });
      const cell = cells.get(key);
      if (!groups.has(cell)) groups.set(cell, []);
      groups.get(cell).push(matrix);
    }
    const spans = [];
    for (const [cell, list] of groups) {
      const data = new Float32Array(list.length * 16);
      list.forEach((m, i) => m.toArray(data, i * 16));
      spans.push({ cell, data, active: false });
    }
    batches.push({ mesh, spans, rangeSq:range*range });
    viewValid=false;
    matrices.length = 0;
  }
  function update(camera) {
    camera.updateMatrixWorld();
    projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    if(viewValid&&previousView.equals(projection))return;
    previousView.copy(projection);viewValid=true;
    frustum.setFromProjectionMatrix(projection);
    for (const cell of cells.values()) {
      const p = cell.sphere.center;
      cell.distanceSq=(p.x-camera.position.x)**2+(p.z-camera.position.z)**2;
      cell.visible = cell.distanceSq < 400**2 || frustum.intersectsSphere(cell.sphere);
    }
    for (const { mesh, spans, rangeSq } of batches) {
      let changed = false;
      for (const span of spans) {
        const active = span.cell.visible && span.cell.distanceSq < rangeSq;
        if (active !== span.active) changed = true;
        span.active = active;
      }
      if (!changed && mesh.instanceMatrix.version) continue;
      const attr = mesh.instanceMatrix;
      let offset = 0;
      for (const span of spans) if (span.active) {
        attr.array.set(span.data, offset);
        offset += span.data.length;
      }
      mesh.visible = offset > 0;
      mesh.count = offset / 16;
      if (offset) {
        attr.updateRange.count = offset;
        attr.needsUpdate = true;
      }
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
  return (p,radius)=>{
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
}
