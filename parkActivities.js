// Clear lawn areas shared by the park generator and pedestrian activity routes.
export const playAreas=[
  {x:-16,z:-33,kind:'tag'}, {x:16,z:33,kind:'tag'},
  {x:-33,z:16,kind:'ball'}, {x:33,z:-16,kind:'ball'}
];
export function inPlayArea(x,z,padding=0){
  return playAreas.some(p=>Math.hypot(x-p.x,z-p.z)<5.5+padding);
}

export function createDogModels({pool,worldPart,worldSegment,upload}){
  const material=new THREE.MeshStandardMaterial({color:0xffffff,roughness:.86});
  const oval=pool(new THREE.SphereGeometry(1,10,8),material,2400,true);
  const leg=pool(new THREE.CylinderGeometry(.045,.055,1,7),material,2200,true);
  const collar=pool(new THREE.TorusGeometry(.14,.025,6,12),material,180,true);
  const leash=pool(new THREE.CylinderGeometry(.009,.009,1,6),new THREE.MeshStandardMaterial({color:0x3a2e28}),540);
  const up=new THREE.Vector3(0,1,0);
  const colors=[0xa7723b,0x47332a,0xe2c8a2,0x33343a,0x906147,0xc2bcb2];
  function draw(dog,ownerHand,id,time){
    const size=.72+(id%5)*.10,coat=colors[id%colors.length],dark=id%3===0?0x59402d:0x28221e;
    const phase=dog.phase*.67,walk=dog.still?0:1;
    const yaw=dog.yaw,c=Math.cos(yaw),s=Math.sin(yaw);
    const point=(x,y,z)=>new THREE.Vector3(dog.x+size*(c*x+s*z),dog.y+size*y,dog.z+size*(-s*x+c*z));
    const yawRotation=new THREE.Quaternion().setFromAxisAngle(up,yaw);
    function shape(x,y,z,w,h,d,color,rotation=yawRotation){
      worldPart(oval,point(x,y,z),rotation,new THREE.Vector3(w*size,h*size,d*size),color);
    }
    const bob=walk*.025*Math.cos(phase*2);
    // Idle dogs occasionally lower their head to sniff and perk up again.
    const sniff=dog.still?Math.pow(Math.max(0,Math.sin(time*.9+id)),2):0;
    const headBob=walk*.026*Math.sin(phase)-.18*sniff;
    // Rib cage, pelvis, shoulders and tapered neck give a dog silhouette.
    shape(0,.52+bob,0,.17,.195,.37,coat);
    shape(0,.49+bob,-.28,.145,.17,.18,coat);
    shape(0,.55+bob,.25,.19,.19,.16,coat);
    shape(0,.67+bob,.32,.13,.18,.16,coat);
    shape(0,.77+headBob,.43,.145,.135,.18,coat);
    shape(0,.725+headBob,.59,.095,.085,.13,id%2?dark:0xd5bc95);
    shape(0,.752+headBob,.695,.052,.046,.045,0x171619);
    for(const side of [-1,1]){
      shape(side*.116,.80+headBob,.51,.026,.026,.018,0x191719);
      // Some breeds have upright ears, others have floppy ears.
      const floppy=id%2===0,ear=yawRotation.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),side*(floppy?.32:.16)));
      shape(side*.137,floppy?.725+headBob:.876+headBob,.36,.059,floppy?.135:.107,.065,dark,ear);
      for(const front of [-1,1]){
        const cycle=phase+(side===front?0:Math.PI);
        const stride=Math.sin(cycle)*.17*walk,lift=Math.max(0,Math.sin(cycle+Math.PI/2))*.11*walk;
        const hip=point(side*.112,.46+bob,front*.25);
        const knee=point(side*.12,.22+lift*.5,front*.25+stride*.5-.035*front);
        const paw=point(side*.12,.06+lift,front*.25+stride);
        worldSegment(leg,hip,knee,size,1,coat);
        worldSegment(leg,knee,paw,size*.76,1,dark);
        shape(side*.12,.045+lift,front*.25+stride+.024,.062,.045,.09,dark);
      }
    }
    const tailBase=point(0,.56+bob,-.37),wag=Math.sin(time*(dog.still?4:6)+id)*.13;
    const tailMid=point(wag,.68,-.53),tailEnd=point(wag*1.65,.76,-.66);
    worldSegment(leg,tailBase,tailMid,size*.78,1,coat);
    worldSegment(leg,tailMid,tailEnd,size*.48,1,coat);
    // Torus lies across the neck, with a leash ring above the collar.
    worldPart(collar,point(0,.66+bob,.32),yawRotation,new THREE.Vector3(size,size,size),0xa82a27);
    const ring=point(0,.81+bob,.32),mid=ownerHand.clone().lerp(ring,.5);
    mid.y=Math.max(dog.y+.20,mid.y-.12);
    worldSegment(leash,ownerHand,mid,1,1);
    worldSegment(leash,mid,ring,1,1);
  }
  return {begin(){oval.count=leg.count=collar.count=leash.count=0;},draw,end(){for(const b of [oval,leg,collar,leash])upload(b);},get count(){return collar.count;}};
}
