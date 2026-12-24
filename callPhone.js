// A pocket-to-ear phone pose, using the same two-bone reach calculation for
// both skinned characters and the built-in fallback.
export function createCallPhone(scene){
  const model=new THREE.Group();model.visible=false;scene.add(model);
  const dark=new THREE.MeshStandardMaterial({color:0x111722,metalness:.65,roughness:.32});
  const screen=new THREE.MeshBasicMaterial({color:0x70e5f2});
  const part=(w,h,d,x,y,z,mat)=>{const m=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);m.position.set(x,y,z);model.add(m);};
  part(.16,.30,.035,0,0,0,dark);part(.142,.253,.008,0,.007,.022,screen);part(.085,.012,.012,0,.132,.026,dark);
  let age=-1,called=false;
  const target=new THREE.Vector3(),pocket=new THREE.Vector3(),ear=new THREE.Vector3(),axis=new THREE.Vector3(),pole=new THREE.Vector3(),joint=new THREE.Vector3(),rest=new THREE.Vector3(),direction=new THREE.Vector3(),offset=new THREE.Vector3();
  const upperQ=new THREE.Quaternion(),lowerQ=new THREE.Quaternion(),inverse=new THREE.Quaternion(),orientation=new THREE.Quaternion(),phoneTurn=new THREE.Quaternion();
  const phoneAxis=new THREE.Vector3(0,1,0);
  const batWrist=new THREE.Vector3(.27,-.23,.07),fallbackWrist=new THREE.Vector3(0,-.37,0);
  const smooth=THREE.MathUtils.smoothstep;
  function start(){if(age>=0)return false;age=0;called=false;return true;}
  function cancel(){age=-1;model.visible=false;}
  function update(dt,{joker,batRig,jokerRig,fallback,interrupted,onCall}){
    if(age<0)return false;
    age+=dt;if(!called&&age>=.9){called=true;onCall();}
    if(age>1.85||interrupted){cancel();return false;}
    const b=joker?jokerRig?.bones:null;
    const arm=b?b.rightArm:batRig?batRig.uaP:fallback.rightArm.shoulder;
    const elbow=b?b.rightElbow:batRig?batRig.faP:fallback.rightArm.elbow;
    const wrist=b?b.rightHand.position:batRig?batWrist:fallbackWrist;
    const head=b?b.head:batRig?batRig.head:fallback.head;
    const a=elbow.position.length(),c=wrist.length(),length=a+c;
    const lift=smooth(age,.24,.71)*(1-smooth(age,1.25,1.8)),weight=smooth(age,0,.25)*(1-smooth(age,1.55,1.85));
    pocket.copy(arm.position).add(offset.set(length*.08,-length*.83,length*.16));
    ear.copy(arm.position).add(offset.set(-arm.position.x*.48,length*.20,length*.06));
    target.copy(pocket).lerp(ear,lift);
    axis.copy(target).sub(arm.position);const distance=THREE.MathUtils.clamp(axis.length(),Math.abs(a-c)+.005,a+c-.005);axis.normalize();
    const along=(a*a-c*c+distance*distance)/(2*distance);pole.set(1,-.15,.4).addScaledVector(axis,-pole.dot(axis)).normalize();
    joint.copy(arm.position).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
    upperQ.setFromUnitVectors(rest.copy(elbow.position).normalize(),direction.copy(joint).sub(arm.position).normalize());
    direction.copy(arm.position).addScaledVector(axis,distance).sub(joint).normalize().applyQuaternion(inverse.copy(upperQ).invert());
    lowerQ.setFromUnitVectors(rest.copy(wrist).normalize(),direction);
    arm.quaternion.slerp(upperQ,weight);elbow.quaternion.slerp(lowerQ,weight);
    if(head)head.rotation.z=THREE.MathUtils.lerp(head.rotation.z,-.08,lift);
    model.visible=age>.23&&age<1.65;
    if(model.visible){elbow.localToWorld(model.position.copy(wrist));arm.parent.getWorldQuaternion(orientation);model.position.add(offset.set(-.025,.055,.018).applyQuaternion(orientation));model.quaternion.copy(orientation).multiply(phoneTurn.setFromAxisAngle(phoneAxis,-Math.PI/2*lift));screen.color.setHex(joker?0xff83c8:0x70e5f2);}
    return true;
  }
  return {start,cancel,update,get active(){return age>=0;},get model(){return model;}};
}
