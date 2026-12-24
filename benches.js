// Slatted hardwood and cast-iron benches share instanced geometry batches.
export function createBenches(scene,colliders) {
  const wood=new THREE.MeshStandardMaterial({color:0x75452b,roughness:0.7,metalness:0.05});
  const iron=new THREE.MeshStandardMaterial({color:0x303842,roughness:0.44,metalness:0.72});
  const box=new THREE.BoxGeometry(), rod=new THREE.CylinderGeometry(0.5,0.5,1,10);
  const batches=new Map(),seats=[];
  const transform=new THREE.Object3D();
  function add(x,z,yaw,y=0,waterfront=false) {
    const c=Math.cos(yaw),s=Math.sin(yaw);
    function part(geo,mat,lx,ly,lz,w,h,d,tilt=0){
      const key=geo.id+':'+mat.id;
      if(!batches.has(key))batches.set(key,{geometry:geo,material:mat,matrices:[]});
      transform.position.set(x+lx*c+lz*s,y+ly,z-lx*s+lz*c);
      transform.rotation.set(tilt,yaw,0,'YXZ');
      transform.scale.set(w,h,d);transform.updateMatrix();
      batches.get(key).matrices.push(transform.matrix.clone());
    }
    for(let i=0;i<5;i++)part(box,wood,0,0.54,-0.27+i*0.12,2.9,0.085,0.105);
    for(let i=0;i<5;i++)part(box,wood,0,0.72+i*0.12,-0.32-i*0.025,2.9,0.09,0.09,-0.08);
    for(const side of [-1,1]){
      const lx=side*1.15;
      for(const lz of [-0.25,0.25])part(rod,iron,lx,0.25,lz,0.14,0.5,0.14);
      part(box,iron,lx,0.09,0,0.18,0.12,0.68);
      part(rod,iron,lx,0.86,-0.36,0.12,0.7,0.12,-0.16);
      part(box,iron,lx,0.74,0.05,0.12,0.1,0.62);
      part(rod,iron,lx,0.64,0.26,0.11,0.27,0.11);
      part(box,iron,lx,0.78,0.05,0.15,0.075,0.57);
    }
    const hx=Math.abs(c)*1.5+Math.abs(s)*0.42,hz=Math.abs(s)*1.5+Math.abs(c)*0.42;
    const bounds=new THREE.Box3(new THREE.Vector3(x-hx,y,z-hz),new THREE.Vector3(x+hx,y+1.25,z+hz));
    bounds.noGrapple=true;colliders.push(bounds);
    for(const lx of [-0.62,0.62])seats.push({x:x+lx*c+0.07*s,z:z-lx*s+0.07*c,y:y+0.59,yaw,refreshment:waterfront?(lx<0?1:2):0});
  }
  function build(){
    for(const {geometry,material,matrices} of batches.values()){
      const mesh=new THREE.InstancedMesh(geometry,material,matrices.length);
      matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
      mesh.instanceMatrix.needsUpdate=true;mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;scene.add(mesh);
    }
  }
  return {add,build,seats};
}
