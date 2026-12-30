// Distance, facing and support height come from the final collision-resolved
// position. The same solver feeds instance matrices and articulated meshes.
const {clamp,smoothstep}=THREE.MathUtils, tau=2*Math.PI;
const styles={
  adult:[1.44,.11,.10],child:[1.35,.17,.15],elder:[1.09,.065,.068],
  police:[1.54,.105,.082],medic:[1.32,.085,.072],fire:[1.24,.09,.06],
  criminal:[1.62,.135,.14]
};
export function gaitState(seed=0){
  return {phase:((seed*.618)%1+1)%1,weight:0,lean:0,bank:0,turn:0,drop:0,
    feet:[{side:-1},{side:1}],speed:0};
}

// Exact critically damped pose tracking, retaining velocity across changes
// of target (stop, turn, crouch, recovery).
const springDecay=new Float64Array(36);
let springDelta=-1;
function spring(g,key,velocity,target,rate,dt){
  if(springDelta!==dt){springDelta=dt;springDecay.fill(0);}
  const d=g[key]-target,v=g[velocity]||0,k=v+rate*d;
  const f=springDecay[rate]||(springDecay[rate]=Math.exp(-rate*dt));
  g[key]=target+(d+k*dt)*f;
  g[velocity]=(v-rate*k*dt)*f;
}

export function stepGait(g,dt,x,y,z,yaw,role,height=1,width=1,bend=0,air=0,spacing=.108,pose=true){
  dt=clamp(dt,.001,.1);
  const dx=x-(g.x??x),dz=z-(g.z??z),distance=Math.hypot(dx,dz);
  const reset=g.x===undefined || distance>Math.max(.75,dt*13) || Math.abs(y-g.y)>.45;
  const speed=reset?0:distance/dt/height;
  const delta=reset?0:Math.atan2(Math.sin(yaw-g.yaw),Math.cos(yaw-g.yaw));
  const c=Math.cos(yaw),s=Math.sin(yaw);
  const [length,clearance,twist]=styles[role]||styles.adult;
  const run=smoothstep(speed,1.9,5.6),stride=length+run*1.04;
  if(!reset && !air)g.phase=(g.phase+distance/(height*stride))%1;
  spring(g,'weight','drive',smoothstep(speed,.04,.84),31,dt);
  spring(g,'turn','spin',clamp(delta/dt,-4,4),15,dt);
  spring(g,'lean','pitch',.036*g.weight+.15*run+clamp((speed-g.speed)/dt*.004,-.1,.13)+bend*.28,17,dt);
  spring(g,'bank','roll',-.048*g.turn,14,dt);
  spring(g,'drop','sink',bend,32,dt);
  g.speed=speed;g.x=x;g.y=y;g.z=z;g.yaw=yaw;
  const phase=g.phase*tau;
  g.twist=-Math.sin(phase-.18)*g.weight*twist;
  g.bob=-.034*g.weight+(.022+.018*run)*Math.cos(phase*2)*g.weight-g.drop;
  const forward=distance? (dx*s+dz*c)/distance:1;
  const lateral=distance? (dx*c-dz*s)/distance:0;
  for(const f of g.feet){
    const side=f.side,stance=Math.min(.54,.59/stride);
    const t=(g.phase+(side<0?.5:0)+stance*.5)%1;
    const swing=clamp((t-stance)/(1-stance),0,1);
    const lift=Math.sin(Math.PI*swing)*g.weight;
    const reach=stride*stance*.5;
    const track=(t<stance?stride*(stance*.5-t):reach*(2*smoothstep(swing,0,1)-1))*g.weight*height;
    const lateralStep=clamp(lateral*track,-.105*width,.105*width);
    const hip=side*spacing*width;
    let right=hip+lateralStep,front=forward*track;
    const px=x+c*right+s*front,pz=z-s*right+c*front;
    const contact=!air && (t<stance||speed<.06);
    if(!contact||reset||Math.abs(y-f.y)>.15||Math.cos(yaw-f.yaw)<.86||
       (f.x-px)**2+(f.z-pz)**2>.105*height*height)f.lock=false;
    if(contact&&!f.lock){f.x=px;f.y=y;f.z=pz;f.yaw=yaw;f.lock=true;}
    if(f.lock){
      right=(f.x-x)*c-(f.z-z)*s;
      front=(f.x-x)*s+(f.z-z)*c;
    }
    // Ease out of a planted stride instead of snapping to a neutral stance.
    if(speed<.06 && !air && f.lock && front*front+(right-hip)**2>.006){
      const blend=1-Math.exp(-13*dt);
      f.x+=(x+c*hip-f.x)*blend;f.z+=(z-s*hip-f.z)*blend;
    }
    // Contacts and springs above carry state. The knee solve below only
    // produces this frame's visible pose and can be skipped off camera.
    if(!pose)continue;
    f.xLocal=right/width;f.zLocal=front/width;
    f.lift=lift*(clearance+.16*run)+air*.12+(f.lock?(f.y-y)/height:0);
    f.pitch=lift*(1-swing)*.65;
    f.arm=side*Math.sin(phase-.34)*g.weight*(forward<0?-1:1);
    f.wrist=side*Math.sin(phase-.76)*g.weight*(forward<0?-1:1);
    // Equal-length two-link solve with the knee bending forward.
    // Pelvis leads the chest in the opposite direction.
    f.hipZ=g.twist*hip/width;
    const down=.731+g.bob-f.lift,along=(front-f.hipZ*width)/height;
    const span=Math.max(.01,Math.hypot(down,along,(right-hip)/height));
    const flex=Math.sqrt(Math.max(0,.38**2-span*span*.25));
    f.kneeZ=f.hipZ+(along*.5+flex*down/span)*height/width;
    f.kneeY=.826+g.bob-down*.5+flex*along/span;
    f.thigh=-Math.atan2((f.kneeZ-f.hipZ)*width/height,.826+g.bob-f.kneeY);
    f.knee=-f.thigh-Math.atan2((front-f.kneeZ*width)/height,f.kneeY-.095-f.lift);
    f.roll=Math.atan2(right-hip,Math.max(.2,down*height));
  }
  return g;
}

// Angular motors soften on impact. A unilateral floor constraint absorbs
// energy at contact and the upright drive restores balance after a stagger.
export function impactPose(g,dt,hit,down){
  if(hit&&!g.hit){g.velocity=down?3.6:4.7;g.kick=-5;}
  g.hit=hit;
  g.angle??=0;
  g.velocity??=0;
  g.kick??=0;
  g.lag??=0;
  const steps=Math.max(1,Math.ceil(dt*120)),h=dt/steps;
  for(let i=0;i<steps;i++){
    const torque=down?12*Math.sin(g.angle+.24)-2*g.velocity:-148*g.angle-16*g.velocity;
    g.velocity+=torque*h;g.angle+=g.velocity*h;
    if(g.angle>1.47){g.angle=1.47;g.velocity=-Math.abs(g.velocity)*.14;}
    g.kick+=(-65*g.lag-9*g.kick-2*g.velocity)*h;
    g.lag=clamp(g.lag+g.kick*h,-.65,.45);
  }
  return g;
}

export function makeLeg(part,root,side,pants,sole,spacing=.13){
  const leg=new THREE.Group(),knee=new THREE.Group(),foot=new THREE.Group();
  leg.position.set(side*spacing,.826,0);root.add(leg);
  part(leg,pants,0,-.19,0,.19,.40,.21);
  knee.name='knee';knee.position.y=-.38;leg.add(knee);
  part(knee,pants,0,-.19,0,.17,.39,.19);
  foot.name='ankle';foot.position.y=-.38;knee.add(foot);
  part(foot,sole,0,0,.048,.2,.16,.30);
  return leg;
}

// Procedural responders share materials and shapes. Submit their animated
// world transforms in instance batches while keeping the original rig and
// every visibility switch available to the gameplay systems.
const actorBatches=new WeakMap(),actorCapacity=128;
function actorBatchMap(scene){
  let batches=actorBatches.get(scene);
  if(!batches){batches=new Map();actorBatches.set(scene,batches);}
  return batches;
}
function compatibleActorMesh(mesh){
  return mesh.isMesh&&!mesh.isInstancedMesh&&!mesh.isSkinnedMesh&&!Array.isArray(mesh.material)&&
    !mesh.material.transparent&&!mesh.geometry.morphAttributes.position;
}
function getActorBatch(batches,mesh,mask){
  const key=mesh.geometry.id+':'+mesh.material.id+':'+Number(mesh.castShadow)+':'+Number(mesh.receiveShadow)+':'+mask;
  let batch=batches.get(key);
  if(!batch){batch={meshes:[],used:0};batches.set(key,batch);}
  return batch;
}
function addActorBatchMesh(scene,batch,mesh,mask){
  const target=new THREE.InstancedMesh(mesh.geometry,mesh.material,actorCapacity);
  target.name='Animated responders';target.frustumCulled=false;target.matrixAutoUpdate=false;
  target.layers.mask=mask;target.castShadow=mesh.castShadow;target.receiveShadow=mesh.receiveShadow;
  target.instanceMatrix.setUsage(THREE.DynamicDrawUsage);target.count=0;target.visible=false;
  scene.add(target);batch.meshes.push(target);return target;
}
function batchActors(scene,team){
  if(!scene.isScene)return;
  const batches=actorBatchMap(scene);
  for(const batch of batches.values())batch.used=0;
  for(const {actor} of team){
    const root=actor.root;
    if(!root.parent||!root.visible)continue;
    let visible=true;
    for(let parent=root.parent;parent;parent=parent.parent)if(!parent.visible){visible=false;break;}
    if(!visible)continue;
    root.updateWorldMatrix(true,true);
    root.userData.preparedForNight=true;
    root.traverseVisible(mesh=>{
      if(!mesh.isMesh)return;
      if(!compatibleActorMesh(mesh)||mesh.matrixWorld.determinant()<=0){
        if(mesh.userData.actorRenderMask!==undefined)mesh.layers.mask=mesh.userData.actorRenderMask;
        return;
      }
      const mask=mesh.userData.actorRenderMask??mesh.layers.mask;
      if(!(mask&1))return;
      const batch=getActorBatch(batches,mesh,mask);
      const slot=batch.used%actorCapacity,index=Math.floor(batch.used/actorCapacity);
      const target=batch.meshes[index]||addActorBatchMesh(scene,batch,mesh,mask);
      mesh.userData.actorRenderMask=mask;mesh.layers.set(30);
      target.setMatrixAt(slot,mesh.matrixWorld);batch.used++;
    });
  }
  for(const batch of batches.values())for(let i=0;i<batch.meshes.length;i++){
    const mesh=batch.meshes[i],count=Math.max(0,Math.min(mesh.instanceMatrix.count,batch.used-i*mesh.instanceMatrix.count));
    mesh.count=count;mesh.visible=count>0;
    if(count){mesh.instanceMatrix.updateRange.count=count*16;mesh.instanceMatrix.needsUpdate=true;}
  }
}

const teams=new WeakMap();
export function registerActor(scene,actor,role){
  const {root,legs,arms}=actor;
  let torso=root.getObjectByName('npcTorso');
  if(!torso){
    torso=new THREE.Group();torso.name='npcTorso';torso.position.y=.826;
    for(const child of [...root.children]){
      if(arms.includes(child)||legs.includes(child))continue;
      child.position.y-=.826;torso.add(child);
    }
    root.add(torso);
  }
  if(!teams.has(scene))teams.set(scene,new Set());
  const shoulders=arms.map(arm=>{
    // Cloned escorts can be captured mid-stride.
    arm.userData.rest??=arm.position.toArray();
    return new THREE.Vector3().fromArray(arm.userData.rest);
  });
  const joints=legs.map(leg=>({knee:leg.getObjectByName('knee'),foot:leg.getObjectByName('ankle')}));
  teams.get(scene).add({actor,role,torso,shoulders,joints});
  if(scene.isScene){
    const batches=actorBatchMap(scene);
    root.traverse(mesh=>{
      if(!compatibleActorMesh(mesh))return;
      const mask=mesh.userData.actorRenderMask??mesh.layers.mask;
      if(!(mask&1))return;
      const batch=getActorBatch(batches,mesh,mask);
      if(!batch.meshes.length)addActorBatchMesh(scene,batch,mesh,mask);
    });
  }
  return actor;
}

export function animateActors(scene,dt){
  const team=teams.get(scene);
  if(!team)return;
  for(const unit of team){
    const {actor:a,role,torso,shoulders}=unit,{root,legs,arms}=a;
    if(!root.parent){
      root.traverse(mesh=>{if(mesh.userData.actorRenderMask!==undefined)mesh.layers.mask=mesh.userData.actorRenderMask;});
      team.delete(unit);continue;
    }
    if(!root.visible){unit.g=null;continue;}
    const p=root.position,g=unit.g??=gaitState(root.id);
    const down=Boolean(a.down&&!a.restrained),kneel=a.kneel||down&&root.scale.y<.9;
    const bend=kneel?.31:a.brace||0;
    stepGait(g,dt,p.x,p.y,p.z,root.rotation.y,role,1,1,bend,0,Math.abs(legs[0].position.x));
    impactPose(g,dt,!!a.stagger||down,down&&!a.cuffed&&!a.kneel);
    const tilt=g.lean+(a.reach||0)-(kneel?.06:down?.28:1)*g.angle;
    torso.position.y=.826+g.bob;
    torso.rotation.set(tilt,g.twist-g.turn*.035,g.bank,'YXZ');
    for(let i=0;i<2;i++){
      const f=g.feet[i],leg=legs[i],{knee,foot}=unit.joints[i],arm=arms[i];
      leg.position.y=torso.position.y;leg.position.z=f.hipZ;
      leg.rotation.set(f.thigh+g.lag*.26,0,f.roll,'ZXY');
      knee.rotation.x=f.knee-g.lag*.55;
      foot.rotation.set(f.pitch-leg.rotation.x-knee.rotation.x,f.lock?f.yaw-g.yaw:0,-f.roll);
      const rest=shoulders[i],dy=rest.y-.826;
      arm.position.set(rest.x-g.bank*dy,rest.y+g.bob+rest.x*g.bank,rest.z+tilt*dy-g.twist*rest.x);
      if(a.swing && !down && !kneel && i!==a.busyArm){
        f.swing??=arm.rotation.x;
        spring(f,'swing','swingSpeed',-.16-f.arm*.53,35,dt);
        arm.rotation.x=f.swing+g.lag;
      }else{
        f.swing=arm.rotation.x;f.swingSpeed=0;
        if(down&&!kneel)arm.rotation.x=-.4+g.lag*(1+i*.45);
      }
    }
  }
  batchActors(scene,team);
}
