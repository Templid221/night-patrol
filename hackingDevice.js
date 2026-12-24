// A single reusable handheld terminal, shared by both character rigs.
export function createHackingDevice(scene){
  const model=new THREE.Group();model.name='Handheld hacking terminal';model.visible=false;scene.add(model);
  const casing=new THREE.MeshStandardMaterial({color:0x1b2933,metalness:.65,roughness:.34});
  const trim=new THREE.MeshStandardMaterial({color:0x39576b,metalness:.75,roughness:.3});
  const glow=new THREE.MeshBasicMaterial({color:0x70e5f2});
  const rubber=new THREE.MeshStandardMaterial({color:0x10161d,roughness:.8});
  function box(w,h,d,x,y,z,material){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);model.add(mesh);return mesh;
  }
  box(.45,.075,.62,0,0,0,casing);
  box(.425,.032,.59,0,.045,0,trim);
  box(.36,.018,.34,0,.065,-.095,rubber);
  for(const side of [-1,1]){
    box(.047,.092,.55,side*.218,0,0,rubber);
    box(.018,.023,.23,side*.205,.052,-.105,glow);
    box(.06,.085,.09,side*.204,0,.27,trim);
  }
  const screenCanvas=document.createElement('canvas');screenCanvas.width=256;screenCanvas.height=192;
  const ctx=screenCanvas.getContext('2d'),texture=new THREE.CanvasTexture(screenCanvas);
  texture.encoding=THREE.sRGBEncoding;texture.magFilter=THREE.LinearFilter;
  const screen=new THREE.Mesh(new THREE.PlaneGeometry(.33,.30),new THREE.MeshBasicMaterial({map:texture}));
  screen.rotation.x=-Math.PI/2;screen.position.set(0,.077,-.095);model.add(screen);
  const buttons=[];
  for(let i=0;i<8;i++)buttons.push(box(.065,.022,.066,(i%4-1.5)*.079,.071,.13+Math.floor(i/4)*.085,trim));
  box(.28,.012,.022,0,.069,.28,glow);
  const status=new THREE.Mesh(new THREE.SphereGeometry(.021,8,6),glow);status.position.set(.17,.071,-.265);model.add(status);
  const electronic=new THREE.Group();electronic.position.set(0,.10,-.095);model.add(electronic);
  // Thin luminous holographic rails make the small physical display visible
  // from a third-person camera without adding any scene lights.
  const railGeo=new THREE.BoxGeometry(.32,.009,.009);
  const railMat=new THREE.MeshBasicMaterial({color:0x70e5f2,transparent:true,opacity:.56,depthWrite:false});
  for(let i=0;i<3;i++){
    const rail=new THREE.Mesh(railGeo,railMat);rail.position.set(0,.06+i*.065,-.10+i*.035);electronic.add(rail);
  }

  const origin=new THREE.Vector3(),rightTarget=new THREE.Vector3(),leftTarget=new THREE.Vector3();
  const shoulder=new THREE.Vector3(),axis=new THREE.Vector3(),pole=new THREE.Vector3(),upperDirection=new THREE.Vector3(),lowerDirection=new THREE.Vector3();
  const elbowPoint=new THREE.Vector3(),rest=new THREE.Vector3(),mid=new THREE.Vector3(),pocket=new THREE.Vector3(),hold=new THREE.Vector3();
  const upperQ=new THREE.Quaternion(),lowerQ=new THREE.Quaternion(),inverse=new THREE.Quaternion(),orientation=new THREE.Quaternion();
  const wristOffset=new THREE.Vector3(),deviceOffset=new THREE.Vector3();
  const screenTilt=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-.31);
  const smooth=THREE.MathUtils.smoothstep;
  let phase=0,tapAge=1,lastTap=-1,screenClock=0,theme=null,screenStep=0;
  const batWrist=new THREE.Vector3(.27,-.23,.07),batLeftWrist=new THREE.Vector3(-.27,-.23,.07),builtWrist=new THREE.Vector3(0,-.37,0);

  function arm(upper,elbow,wrist,target,side,weight){
    if(!weight)return;
    shoulder.copy(upper.position);axis.copy(target).sub(shoulder);
    const a=elbow.position.length(),b=wrist.length();
    const distance=THREE.MathUtils.clamp(axis.length(),Math.abs(a-b)+.005,a+b-.005);axis.normalize();
    const along=(a*a-b*b+distance*distance)/(2*distance);
    pole.set(side,-1,.12).addScaledVector(axis,-pole.dot(axis)).normalize();
    elbowPoint.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    upperDirection.copy(elbowPoint).sub(shoulder).normalize();
    rest.copy(elbow.position).normalize();upperQ.setFromUnitVectors(rest,upperDirection);
    lowerDirection.copy(shoulder).addScaledVector(axis,distance).sub(elbowPoint).normalize();
    inverse.copy(upperQ).invert();lowerDirection.applyQuaternion(inverse);
    rest.copy(wrist).normalize();lowerQ.setFromUnitVectors(rest,lowerDirection);
    upper.quaternion.slerp(upperQ,weight);elbow.quaternion.slerp(lowerQ,weight);
  }
  function drawScreen(joker,progress){
    const color=joker?'#ff83c8':'#70e5f2';ctx.fillStyle='#07131e';ctx.fillRect(0,0,256,192);
    ctx.fillStyle=color;ctx.font='bold 18px monospace';ctx.fillText(joker?'HA// RELAY':'BATCOM LINK',12,26);
    ctx.globalAlpha=.35;for(let y=38;y<180;y+=12)ctx.fillRect(10,y,236,1);ctx.globalAlpha=1;
    ctx.font='12px monospace';ctx.fillText('SECURE CHANNEL',12,54);
    for(let i=0;i<6;i++){ctx.fillStyle=i===screenStep%6?color:'#375666';ctx.fillRect(14,69+i*13,40+(i*31+screenStep*17)%120,5);}
    ctx.strokeStyle=color;ctx.strokeRect(12,157,232,20);ctx.fillStyle=color;ctx.fillRect(16,161,224*Math.max(.08,progress),12);
    texture.needsUpdate=true;
  }
  function hide(){phase=0;model.visible=false;lastTap=-1;}
  function update(dt,{active,interrupted,joker,batRig,jokerRig,fallback,tap,progress=0}){
    if(interrupted){hide();return;}
    if(active)phase=Math.min(1,phase+dt/.57);else phase=Math.max(0,phase-dt/.38);
    if(phase<=0){model.visible=false;lastTap=tap;return;}
    if(tap!==lastTap){if(lastTap>=0)tapAge=0;lastTap=tap;}
    tapAge+=dt;
    let leftUpper,leftElbow,leftWrist,rightUpper,rightElbow,rightWrist,head;
    if(joker&&jokerRig){
      const b=jokerRig.bones;leftUpper=b.leftArm;leftElbow=b.leftElbow;leftWrist=b.leftHand.position;
      rightUpper=b.rightArm;rightElbow=b.rightElbow;rightWrist=b.rightHand.position;head=b.head;
    }else if(batRig){
      leftUpper=batRig.uaN;leftElbow=batRig.faN;leftWrist=batLeftWrist;
      rightUpper=batRig.uaP;rightElbow=batRig.faP;rightWrist=batWrist;head=batRig.head;
    }else if(!joker){
      leftUpper=fallback.leftArm.shoulder;leftElbow=fallback.leftArm.elbow;leftWrist=builtWrist;
      rightUpper=fallback.rightArm.shoulder;rightElbow=fallback.rightArm.elbow;rightWrist=builtWrist;head=fallback.head;
    }else{hide();return;}
    const span=leftUpper.position.distanceTo(rightUpper.position),length=leftElbow.position.length()+leftWrist.length();
    mid.copy(leftUpper.position).add(rightUpper.position).multiplyScalar(.5);
    pocket.copy(leftUpper.position).add(origin.set(-span*.13,-length*.79,length*.18));
    hold.copy(mid).add(origin.set(-span*.32,-length*.32,length*.71));
    const lift=smooth(phase,.28,1),weight=smooth(phase,0,.27);
    leftTarget.copy(pocket).lerp(hold,lift);
    const press=Math.sin(Math.PI*THREE.MathUtils.clamp(tapAge/.22,0,1));
    rightTarget.copy(hold).add(origin.set(span*.39,length*(.17-.15*press),length*(.10+.04*press)));
    if(head)head.rotation.x=THREE.MathUtils.lerp(head.rotation.x,.28,lift*.8);
    arm(leftUpper,leftElbow,leftWrist,leftTarget,-1,weight);
    arm(rightUpper,rightElbow,rightWrist,rightTarget,1,lift);
    model.visible=phase>.29;
    if(!model.visible)return;
    leftElbow.localToWorld(wristOffset.copy(leftWrist));
    leftUpper.parent.getWorldQuaternion(orientation);
    deviceOffset.set(.11,.055,.09).applyQuaternion(orientation);
    model.position.copy(wristOffset).add(deviceOffset);
    model.quaternion.copy(orientation).multiply(screenTilt);
    if(theme!==joker){
      theme=joker;const color=joker?0xff83c8:0x70e5f2;
      glow.color.setHex(color);railMat.color.setHex(color);
      casing.color.setHex(joker?0x30213b:0x1b2933);trim.color.setHex(joker?0x72506b:0x39576b);
      screenClock=1;
    }
    screenClock+=dt;
    if(screenClock>.19||tapAge<=dt){screenClock=0;screenStep++;drawScreen(joker,progress);}
    electronic.visible=lift>.7;electronic.scale.y=.5+.5*lift;railMat.opacity=.40+.15*Math.sin(screenStep*.7);
    for(let i=0;i<buttons.length;i++)buttons[i].position.y=.071-(i===tap%buttons.length ? .014*press : 0);
  }
  return {model,update,hide,get visible(){return model.visible;},get pose(){return phase;}};
}
