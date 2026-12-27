// Use short vertical slices for sloping members. One box around a whole
// cable would make the open air beneath it impassable.
export function solidMember(colliders,a,b,diameter){
  const radius=diameter/2;
  const count=Math.max(1,Math.ceil(Math.min(Math.abs(a.y-b.y)/.45,Math.hypot(a.x-b.x,a.z-b.z)/.55)));
  const p=a.clone(),q=new THREE.Vector3();
  for(let i=1;i<=count;i++){
    q.lerpVectors(a,b,i/count);
    const box=new THREE.Box3().setFromPoints([p,q]).expandByScalar(radius);
    box.noGrapple=true;
    colliders.push(box);
    p.copy(q);
  }
}
