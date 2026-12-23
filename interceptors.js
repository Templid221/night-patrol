import {createAircraftEffects} from './aircraftEffects.js';
import {normalized} from './fleetModels.js?v=35';

// Five aircraft, each assigned to a district. Only the nearest district's
// pilot may engage. The rest continue their normal patrols.
const patrolCenters=[
  [0,0], [1450,0], [0,1450], [-1450,0], [0,-1450]
];
const ATTACK_RANGE=100;
const FIRE_INTERVAL=12;
const WARNING_TIME=2.3;

export function interceptors(scene,nearby,waterLevel=-1.8,onCrash){
  const units=[],target=new THREE.Vector3(),next=new THREE.Vector3(),aim=new THREE.Vector3();
  const effects=createAircraftEffects(scene);
  const airSphere=new THREE.Sphere(new THREE.Vector3(),4.3);
  const intersection=new THREE.Vector3();
  const pink=0xff459d, policeColor=0x397cff;
  const loader=new THREE.GLTFLoader();
  loader.loadAsync('police_helicopter_1_unity3d.glb').then(({scene:source})=>{
    const prototype=normalized(source,0,10);
    // Reuse all mesh geometry. A shared pink texture tint and insignia
    // distinguish the gang's stolen helicopters in Batman's missions.
    const paint=new Map();
    const emblem=document.createElement('canvas');emblem.width=256;emblem.height=96;
    const ctx=emblem.getContext('2d');
    ctx.fillStyle='#45142f';ctx.fillRect(0,0,256,96);
    ctx.fillStyle='#ff76c4';ctx.font='900 44px Arial';ctx.textAlign='center';
    ctx.fillText('HA HA!',128,61);
    const signMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(emblem),side:THREE.DoubleSide});
    const signGeo=new THREE.PlaneGeometry(2.2,0.85);
    const beaconGeo=new THREE.BoxGeometry(0.3,0.16,0.3);
    const warningMat=new THREE.MeshBasicMaterial({color:0xffa34b});
    for(let i=0;i<patrolCenters.length;i++){
      const mesh=prototype.clone(),rotor=mesh.getObjectByName('rotor');
      const hub=new THREE.Group();mesh.add(hub);
      mesh.updateMatrixWorld(true);
      new THREE.Box3().setFromObject(rotor).getCenter(hub.position);
      mesh.updateMatrixWorld(true);hub.attach(rotor);
      const materials=[];
      mesh.traverse(o=>{
        if(!o.isMesh || Array.isArray(o.material))return;
        const original=o.material;
        if(!paint.has(original)){
          const themed=original.clone();
          themed.color.setHex(pink);themed.emissive.setHex(0x3d0620);themed.emissiveIntensity=0.35;
          paint.set(original,themed);
        }
        materials.push({mesh:o,original,themed:paint.get(original)});
      });
      const signs=new THREE.Group();
      for(const side of [-1,1]){
        const sign=new THREE.Mesh(signGeo,signMat);
        sign.position.set(side*1.35,1.75,0.25);sign.rotation.y=side*Math.PI/2;
        signs.add(sign);
      }
      mesh.add(signs);
      const light=new THREE.Mesh(beaconGeo,warningMat);
      light.position.set(0,3.1,0);mesh.add(light);light.visible=false;
      const [x,z]=patrolCenters[i];
      mesh.position.set(x+170,410,z);scene.add(mesh);
      units.push({mesh,hub,materials,signs,light,x,z,phase:i*1.7,warning:0,themed:null,
        health:4,state:'patrol',velocity:new THREE.Vector3(),trailTime:0,recoverAt:0});
    }
  }).catch(console.error);

  let elapsed=0,fireAt=0,engaged=null;
  function blocked(p){
    return nearby(p,8).some(b=>!b.bridgeDeck && b.max.y>p.y-1 && b.min.y<p.y+5 &&
      p.x>b.min.x-6 && p.x<b.max.x+6 && p.z>b.min.z-6 && p.z<b.max.z+6);
  }
  function isTarget(unit){return unit.state==='patrol' && unit.mesh.visible;}
  function targetAt(ray,muzzle,range,clear){
    let best=null;
    for(const unit of units){
      if(!isTarget(unit))continue;
      airSphere.center.copy(unit.mesh.position);airSphere.center.y+=1.45;
      if(!ray.intersectSphere(airSphere,intersection))continue;
      const distance=intersection.distanceTo(ray.origin);
      if(distance>=range || distance> (best?.distance??Infinity) || !clear(muzzle,intersection))continue;
      best={unit,point:intersection.clone(),distance};
    }
    return best;
  }
  function nearbyTarget(position,radius,clear){
    return units.find(u=>isTarget(u) && u.mesh.position.distanceToSquared(position)<(radius+2.8)**2 &&
      clear(position,u.mesh.position.clone().add(new THREE.Vector3(0,1.5,0))));
  }
  function damage(unit,amount,position){
    if(!isTarget(unit))return null;
    effects.hit(position);
    unit.health=Math.max(0,unit.health-amount);
    if(unit.health===0){
      unit.state='falling';unit.warning=0;unit.light.visible=false;
      unit.velocity.multiplyScalar(.65);unit.velocity.y=Math.min(-5,unit.velocity.y);
      effects.trail(unit.mesh.position);
    }
    return {health:unit.health,down:unit.state==='falling'};
  }
  function restore(u){
    u.state='patrol';u.health=4;u.warning=0;u.trailTime=0;u.velocity.set(0,0,0);
    u.mesh.position.set(u.x+170,410,u.z);u.mesh.rotation.set(0,0,0);u.mesh.visible=true;
    u.light.visible=false;
  }
  function crash(u,position,surface,wet){
    u.state='wreck';u.recoverAt=elapsed+65;u.wreckUntil=elapsed+13;u.wet=wet;
    u.mesh.position.copy(position);
    u.mesh.rotation.x=.24;u.mesh.rotation.z=(u.phase%2?1:-1)*.6;
    if(Number.isFinite(surface))u.mesh.position.y=surface+.2;
    else u.mesh.visible=false;
    u.velocity.set(0,0,0);effects.explode(u.mesh.position,wet);
    onCrash?.(u.mesh.position,wet);
  }
  function updateCrash(u,dt){
    const p=u.mesh.position;
    if(u.state==='wreck'){
      if(elapsed>=u.recoverAt){restore(u);return;}
      if(elapsed>=u.wreckUntil){u.mesh.visible=false;return;}
      if(!u.mesh.visible)return;
      if(u.wet)p.y-=dt*.45;
      else if((u.trailTime+=dt)>.12){u.trailTime=0;effects.trail(p);}
      return;
    }
    u.velocity.y-=18*dt;
    const steps=Math.max(1,Math.ceil(u.velocity.length()*dt/1.5)),step=dt/steps;
    u.mesh.rotation.y+=dt*1.8;u.mesh.rotation.z=Math.sin(elapsed*3+u.phase)*.7;
    u.mesh.rotation.x=.5+Math.sin(elapsed*2)*.23;u.hub.rotation.y+=dt*8;
    for(let i=0;i<steps;i++){
      next.copy(p).addScaledVector(u.velocity,step);
      let surface=-Infinity,wall=false;
      for(const b of nearby(next,5)){
        if(b.bridgeDeck){
          const y=b.surfaceY(next.x,next.z);
          if(y!==null && y<=p.y+.3 && next.y<=y)surface=Math.max(surface,y);
          continue;
        }
        if(next.x<b.min.x-1.2 || next.x>b.max.x+1.2 || next.z<b.min.z-1.2 || next.z>b.max.z+1.2)continue;
        if(b.max.y<=p.y+.3 && next.y<=b.max.y)surface=Math.max(surface,b.max.y);
        else if(next.y<b.max.y && next.y+2>b.min.y)wall=true;
      }
      if(Number.isFinite(surface)){crash(u,next,surface,false);return;}
      if(next.y<=waterLevel){crash(u,next,waterLevel,true);return;}
      if(wall){crash(u,next,-Infinity,false);return;}
      p.copy(next);
    }
    if((u.trailTime+=dt)>.055){u.trailTime=0;effects.trail(p);}
  }
  function update(dt,player,{active=false,joker=true,threat=0,protected:protectedPlayer=false,trackPosition=player}={},clear,shoot,warn){
    elapsed+=dt;
    let local=null,distance=Infinity;
    for(const unit of units){
      const d=(trackPosition.x-unit.x)**2+(trackPosition.z-unit.z)**2;
      if(d<distance){distance=d;local=unit;}
      if(unit.themed!==!joker){
        unit.themed=!joker;unit.color=joker?policeColor:pink;
        for(const part of unit.materials)part.mesh.material=joker?part.original:part.themed;
        unit.signs.visible=!joker;
      }
    }
    if(local!==engaged){if(engaged)engaged.warning=0;engaged=local;}
    for(const u of units){
      const {mesh,hub}=u,p=mesh.position;
      if(u.state!=='patrol'){updateCrash(u,dt);continue;}
      const engaging=active && threat>0 && u===local;
      mesh.visible=true;hub.rotation.y=(hub.rotation.y+dt*33)%(2*Math.PI);
      if(engaging){
        const x=Math.round((trackPosition.x-29)/58)*58+29;
        const z=Math.round((trackPosition.z-29)/58)*58+29;
        // Keep above either open avenue. A roof or a closed alley gives cover.
        target.set(Math.abs(x-trackPosition.x)<Math.abs(z-trackPosition.z)?x:trackPosition.x,
          Math.min(460,trackPosition.y+58),Math.abs(x-trackPosition.x)<Math.abs(z-trackPosition.z)?trackPosition.z:z);
      }else{
        const angle=u.phase+elapsed*0.075;
        target.set(u.x+Math.cos(angle)*230,410+10*Math.sin(angle*2),u.z+Math.sin(angle)*230);
      }
      mesh.rotation.y=Math.atan2(target.x-p.x,target.z-p.z);
      next.copy(target).sub(p).clampLength(0,dt*(engaging?34:25)).add(p);
      u.velocity.set(0,0,0);
      if(!blocked(next)){
        if(dt>0)u.velocity.subVectors(next,p).divideScalar(dt);
        p.copy(next);
      }else if(p.y<463){next.copy(p);next.y+=dt*24;if(!blocked(next))p.copy(next);}
      if(u.health<=2 && (u.trailTime+=dt)>.18){u.trailTime=0;effects.trail(p);}
      aim.copy(player);aim.y+=1.15;
      const inRange=engaging && !protectedPlayer && p.distanceToSquared(aim)<=ATTACK_RANGE**2 &&
        elapsed>=fireAt && clear(p,aim);
      if(!inRange){u.warning=0;u.light.visible=false;continue;}
      if(u.warning===0)warn?.(joker?'GCPD helicopter aiming · take cover':'Joker helicopter aiming · take cover');
      u.warning+=dt;u.light.visible=Math.floor(elapsed*6)%2===0;
      if(u.warning>=WARNING_TIME){
        fireAt=elapsed+FIRE_INTERVAL;u.warning=0;u.light.visible=false;
        shoot(p,aim,joker?'Police helicopter hit':'Joker helicopter hit');
      }
    }
    effects.update(dt);
  }
  return {units,update,damage,isTarget,targetAt,nearbyTarget,reset(){
    fireAt=elapsed+5;engaged=null;effects.reset();
    for(const u of units)restore(u);
  }};
}
