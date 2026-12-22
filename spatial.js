// Three r128 has no per-instance culling. Keep contiguous cell ranges on
// the CPU and repack the visible prefix only when the view changes cells.
export function createDistricts(scene) {
  const cells = new Map(), batches = [];
  const frustum = new THREE.Frustum(), projection = new THREE.Matrix4();
  const size = 116;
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
    batches.push({ mesh, spans, range });
    matrices.length = 0;
  }
  function update(camera) {
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    for (const cell of cells.values()) {
      const p = cell.sphere.center;
      cell.distance = Math.hypot(p.x - camera.position.x, p.z - camera.position.z);
      cell.visible = cell.distance < 400 || frustum.intersectsSphere(cell.sphere);
    }
    for (const { mesh, spans, range } of batches) {
      let changed = false;
      for (const span of spans) {
        const active = span.cell.visible && span.cell.distance < range;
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
  const found = new Set();
  return (p, radius) => {
    found.clear();
    for (let x = cell(p.x-radius); x <= cell(p.x+radius); x++)
      for (let z = cell(p.z-radius); z <= cell(p.z+radius); z++) {
        const list = cells.get(1000 * x + z);
        if (list) for (const b of list) found.add(b);
      }
    return Array.from(found);
  };
}
