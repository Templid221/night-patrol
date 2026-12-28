// Shared silhouettes and close-up fittings for the instanced crowds.
export function crowdDetail({pool,stamp,upload,merge,at}){
  const sphere=new THREE.SphereGeometry(1,8,6);
  const rod=new THREE.CylinderGeometry(1,1,1,8);
  const part=(geo,c,x,y,z,w,h,d,tilt=0,roll=0)=>({geo,c,m:at(x,y,z,tilt,0,roll).scale(new THREE.Vector3(w,h,d))});
  const oval=(...args)=>part(sphere,...args);
  const turned=(profile,depth)=>new THREE.LatheGeometry(profile.map(([y,r])=>new THREE.Vector2(r,y)),12).scale(1,1,depth);
  const coat=turned([[-.34,.01],[-.335,.204],[-.22,.19],[-.08,.169],[.16,.214],[.25,.23],[.31,.13],[.34,.09]],.73);
  const head=turned([[-.172,.03],[-.145,.081],[-.067,.118],[.027,.133],[.112,.108],[.16,.05],[.168,.005]],1.04);
  const pieces=[oval(0x793e39,0,-.093,.113,.035,.006,.006)];
  for(const side of [-1,1]){
    pieces.push(oval(0xe7dfd2,side*.051,.012,.124,.025,.011,.007),
      oval(0x17171c,side*.051,.012,.131,.009,.009,.004),
      oval(0x352627,side*.052,.041,.121,.032,.007,.008),
      oval(0x39313a,side*.093,-.357,.129,.034,.105,.018,0,-side*.35));
  }
  for(let i=0;i<3;i++)pieces.push(oval(0xc1a779,0,-.405-.08*i,.142,.012,.012,.009));
  const skinParts=[oval(0xffffff,0,-.037,.135,.023,.041,.027),
    oval(0xffffff,0,-.136,.072,.066,.036,.036),
    oval(0xffffff,0,-.177,0,.083,.105,.081)];
  for(const side of [-1,1])skinParts.push(oval(0xffffff,side*.129,-.018,0,.025,.047,.028));
  const cloth=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.78});
  const features=pool(merge(pieces),cloth,400);
  const anatomy=pool(merge(skinParts),cloth,400,true);
  const bun=pool(sphere.clone().scale(.095,.093,.094),new THREE.MeshStandardMaterial({roughness:.88}),400,true);
  const fringe=pool(sphere.clone().scale(.147,.152,.092),bun.material,400,true);
  const styles=[0x231915,0x392323,0x785342,0x1c1a21,0x918780,0xbd884e];
  const colors=[0x273858,0x951e38,0x224e51,0x392950,0xb87219,0x141929,0x394967,0x713557];
  // Each gore bows between the ribs and scallops along the rim. The origin
  // is the grip so the pole follows the hand when it sways.
  const panels=[];
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    const panel=new THREE.SphereGeometry(.68,4,5,a,Math.PI/4,0,Math.PI/2);
    const p=panel.attributes.position;
    for(let j=0;j<p.count;j++){
      const bulge=Math.sin(Math.PI*(j%5)/4);
      p.setY(j,.735+p.getY(j)*.46+.035*bulge*(1-p.getY(j)/.68));
    }
    panel.computeVertexNormals();
    panels.push(part(panel,i%2?0xffffff:0xc6cbd6,0,0,0,1,1,1));
  }
  const canopy=pool(merge(panels),new THREE.MeshStandardMaterial({vertexColors:true,
    side:THREE.DoubleSide,roughness:.32,metalness:.08}),1500,true);
  const frame=[part(rod,0x9cabbc,0,.53,0,.011,1.12,.011),
    part(rod,0x35251f,0,-.048,0,.027,.205,.027),
    oval(0x191c23,0,1.08,0,.026,.047,.026)];
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    const rib=part(rod,0x252836,0,.855,.34,.007,.72,.007,-1.23);
    rib.m.premultiply(new THREE.Matrix4().makeRotationY(a));
    frame.push(rib);
  }
  const hardware=pool(merge(frame),new THREE.MeshStandardMaterial({vertexColors:true,metalness:.48}),450);
  const spectacleParts=[];
  for(const side of [-1,1]){
    const frame=new THREE.TorusGeometry(.043,.006,5,12);
    spectacleParts.push(part(frame,0x343536,side*.05,.015,.139,1,.73,1));
    spectacleParts.push(part(rod,0x343536,side*.094,.015,.078,.005,.12,.005,Math.PI/2));
  }
  spectacleParts.push(part(rod,0x343536,0,.015,.14,.005,.03,.005,0,Math.PI/2));
  const spectacles=pool(merge(spectacleParts),cloth,160);
  const talkingMouth=pool(sphere.clone().scale(.026,.012,.006),new THREE.MeshStandardMaterial({color:0x3b2221,roughness:.9}),180);
  const batches=[features,anatomy,bun,fringe,canopy,hardware,spectacles,talkingMouth];
  let eye;
  function begin(observer){eye=observer;for(const b of batches)b.count=0;}
  function face(x,y,z,yaw,id,skin,elder=false,speakingTime){
    if((eye.x-x)**2+(eye.z-z)**2+(eye.y-y)**2>44**2)return;
    stamp(anatomy,x,y,z,yaw,skin);stamp(features,x,y,z,yaw);
    const dx=Math.sin(yaw),dz=Math.cos(yaw),hairColor=elder?0xb6b3ae:styles[id%styles.length];
    if(elder&&id%3!==0)stamp(spectacles,x,y,z,yaw);
    if(speakingTime!==undefined){
      const opening=.45+.55*Math.abs(Math.sin(speakingTime*8+id*.71));
      stamp(talkingMouth,x+dx*.123,y-.093,z+dz*.123,yaw,undefined,0,opening);
    }
    if(id%3===0)stamp(fringe,x-.086*dx,y-.016,z-.086*dz,yaw,hairColor);
    if(id%5===1)stamp(bun,x-.14*dx,y+.073,z-.14*dz,yaw,hairColor);
  }
  function umbrella(x,y,z,yaw,id,time){
    const pitch=-.22+.029*Math.sin(time*1.8+id),roll=.2+.032*Math.cos(time*1.3+id);
    stamp(canopy,x,y,z,yaw,colors[(id*5+3)%colors.length],pitch,1,roll);
    if((eye.x-x)**2+(eye.z-z)**2+(eye.y-y)**2<75**2)stamp(hardware,x,y,z,yaw,undefined,pitch,1,roll);
  }
  return {coat,head,styles,begin,face,umbrella,end(){for(const b of batches)upload(b);}};
}
