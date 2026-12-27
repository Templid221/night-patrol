// Measure lighting anchors in vehicle-local space, against the actual body.
const layouts=new WeakMap();
export function lampLayout(model){
  if(layouts.has(model))return layouts.get(model);
  model.updateMatrixWorld(true);
  const inverse=new THREE.Matrix4().copy(model.matrixWorld).invert();
  const meshes=[],bounds=new THREE.Box3(),point=new THREE.Vector3();
  model.traverse(mesh=>{
    if(!mesh.isMesh)return;
    const matrix=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    const g=mesh.geometry,vertices=g.attributes.position;
    if(!vertices)return;
    const b=new THREE.Box3();
    for(let i=0;i<(g.index?.count??vertices.count);i++) {
      point.fromBufferAttribute(vertices,g.index?g.index.getX(i):i).applyMatrix4(matrix);
      b.expandByPoint(point);
    }
    bounds.union(b);
    meshes.push(mesh);
  });
  if(bounds.isEmpty())return null;
  const width=bounds.max.z-bounds.min.z,length=bounds.max.x-bounds.min.x,height=bounds.max.y-bounds.min.y;
  const lamps={head:[],tail:[],reverse:[],signalFront:[],signalRear:[],width,length,height};
  const ray=new THREE.Raycaster(),worldDirection=new THREE.Vector3(),origin=new THREE.Vector3();
  function anchor(end,side,kind){
    const y=bounds.min.y+height*(kind==='head'?.35:.43);
    const z=(bounds.min.z+bounds.max.z)/2+side*width*(kind==='reverse'?.19:.34);
    origin.set(end>0?bounds.max.x+.5:bounds.min.x-.5,y,z).applyMatrix4(model.matrixWorld);
    worldDirection.set(-end,0,0).transformDirection(model.matrixWorld);
    ray.set(origin,worldDirection);
    const hits=ray.intersectObjects(meshes,false);
    const p=hits.length?hits[0].point.clone().applyMatrix4(inverse):new THREE.Vector3(end>0?bounds.max.x:bounds.min.x,y,z);
    p.x+=end*.012;
    return p;
  }
  for(const side of [-1,1]){
    lamps.head.push(anchor(1,side,'head'));
    lamps.tail.push(anchor(-1,side,'tail'));
    lamps.reverse.push(anchor(-1,side,'reverse'));
    lamps.signalFront.push(anchor(1,side,'signal'));
    lamps.signalRear.push(anchor(-1,side,'signal'));
  }
  layouts.set(model,lamps);return lamps;
}

// Split the Diablo's existing lamp lenses by front/rear and left/right.
// Each pooled view gets its own emissive materials for independent switches.
export function prepareDiabloLamps(root){
  root.updateMatrixWorld(true);
  const inverse=new THREE.Matrix4().copy(root.matrixWorld).invert();
  const lenses=[];
  root.traverse(mesh=>{
    if(mesh.isMesh&&/^(Light_glass|orange_glass|red_glass)$/.test(mesh.material.name))lenses.push(mesh);
  });
  for(const mesh of lenses){
    const g=mesh.geometry,v=g.attributes.position,transform=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    const buckets=new Map(),p=new THREE.Vector3(),q=new THREE.Vector3();
    for(let i=0;i<(g.index?.count??v.count);i+=3){
      const indices=[0,1,2].map(k=>g.index?g.index.getX(i+k):i+k);
      p.set(0,0,0);
      for(const index of indices)p.add(q.fromBufferAttribute(v,index));
      p.multiplyScalar(1/3).applyMatrix4(transform);
      const kind=mesh.material.name==='orange_glass'?'signal':mesh.material.name==='red_glass'?'tail':p.x>0?'head':'reverse';
      const id=kind+':'+(p.z<0?-1:1);
      if(!buckets.has(id))buckets.set(id,[]);
      buckets.get(id).push(...indices);
    }
    for(const [id,indices] of buckets){
      const geometry=new THREE.BufferGeometry();
      for(const [name,attr] of Object.entries(g.attributes))geometry.setAttribute(name,attr);
      geometry.setIndex(indices);
      const material=mesh.material.clone();
      const lens=new THREE.Mesh(geometry,material);
      lens.position.copy(mesh.position);lens.quaternion.copy(mesh.quaternion);lens.scale.copy(mesh.scale);
      lens.userData.lampKind=id;mesh.parent.add(lens);
    }
    mesh.parent.remove(mesh);
  }
}
export function updateDiabloLamps(view,car,signal,blink){
  if(!view.lampMaterials){
    view.lampMaterials=[];
    view.traverse(mesh=>{
      if(!mesh.userData.lampKind)return;
      mesh.material=mesh.material.clone();
      view.lampMaterials.push(mesh);
    });
  }
  for(const mesh of view.lampMaterials){
    const [kind,side]=mesh.userData.lampKind.split(':');
    const intensity=kind==='head'?(car.headlights===false?0:2.4):
      kind==='tail'?(car.brakeLights?2.5:car.headlights===false?0:.55):
      kind==='reverse'?(car.reverseLights?2:0):signal===Number(side)&&blink?2.4:0;
    mesh.material.emissive?.setHex(kind==='tail'?0xff1427:kind==='signal'?0xff9a14:0xffefd0);
    mesh.material.emissiveIntensity=intensity;
  }
}
