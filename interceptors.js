import {createImpactEffects} from './aircraftEffects.js';
import {normalized} from './fleetModels.js?v=106';

// One helicopter per district. The same five models are themed for the active role.
const patrolCenters=[
  [0,0], [1450,0], [0,1450], [-1450,0], [0,-1450]
];
const ATTACK_RANGE=115;
const WARNING_TIME=2;
const avenue=value=>Math.round((value-29)/58)*58+29;

export function interceptors(scene,nearby,waterLevel=-1.8,onCrash,groundAt=()=>null){
  const units=[],target=new THREE.Vector3(),next=new THREE.Vector3(),aim=new THREE.Vector3();
  const effects=createImpactEffects(scene);
  const airSphere=new THREE.Sphere(new THREE.Vector3(),4.3);
  const intersection=new THREE.Vector3();
  const pink=0xff459d, policeColor=0x397cff;
  const loader=new THREE.GLTFLoader();
  loader.loadAsync('police_helicopter_1_unity3d.glb').then(({scene:source})=>{
    const prototype=normalized(source,0,10);
    // Reuse all mesh geometry. A shared pink texture tint and insignia
    // distinguish the gang's stolen helicopters in Batman's missions.
    const paint=new Map(),blackPaint=new Map();
    const emblem=document.createElement('canvas');emblem.width=256;emblem.height=96;
    const ctx=emblem.getContext('2d');
    ctx.fillStyle='#45142f';ctx.fillRect(0,0,256,96);
    ctx.fillStyle='#ff76c4';ctx.font='900 44px Arial';ctx.textAlign='center';
    ctx.fillText('HA HA!',128,61);
    const signMat=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(emblem),side:THREE.DoubleSide});
    const signGeo=new THREE.PlaneGeometry(2.2,0.85);
    const beaconGeo=new THREE.BoxGeometry(0.3,0.16,0.3);
    const warningMat=new THREE.MeshBasicMaterial({color:0xffa34b});
    const beamGeo=new THREE.ConeGeometry(8,80,16,1,true);
    const policeBeam=new THREE.MeshBasicMaterial({color:0x81c7ff,transparent:true,opacity:.055,
      depthWrite:false,side:THREE.DoubleSide,blending:THREE.AdditiveBlending});
    const jokerBeam=policeBeam.clone();jokerBeam.color.setHex(0xff6eb9);
    const navGeo=new THREE.SphereGeometry(.22,7,5);
    const blueNav=new THREE.MeshBasicMaterial({color:0x5faaff});
    const pinkNav=new THREE.MeshBasicMaterial({color:0xff49af});
    const redNav=new THREE.MeshBasicMaterial({color:0xff454e});
    for(let i=0;i<patrolCenters.length+2;i++){
      const friendly=i>=patrolCenters.length;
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
          const black=original.clone();black.color.setHex(0x242932);black.emissive.setHex(0x0a1824);black.emissiveIntensity=.22;blackPaint.set(original,black);
        }
        materials.push({mesh:o,original,themed:paint.get(original),black:blackPaint.get(original)});
      });
      const signs=new THREE.Group();
      for(const side of [-1,1]){
        const sign=new THREE.Mesh(signGeo,signMat);
        sign.position.set(side*1.35,1.75,0.25);sign.rotation.y=side*Math.PI/2;
        signs.add(sign);
      }
      mesh.add(signs);
      const beam=new THREE.Mesh(beamGeo,policeBeam);beam.visible=false;beam.position.y=-40;mesh.add(beam);
      const nav=[new THREE.Mesh(navGeo,blueNav),new THREE.Mesh(navGeo,redNav)];
      nav[0].position.set(1.35,1.1,0);nav[1].position.set(-1.35,1.1,0);mesh.add(...nav);
      const light=new THREE.Mesh(beaconGeo,warningMat);
      light.position.set(0,3.1,0);mesh.add(light);light.visible=false;
      const [x,z]=patrolCenters[friendly?i-patrolCenters.length:i],slot=i%2;
      mesh.position.set(avenue(x)+116,125+slot*25,avenue(z)+slot*116);scene.add(mesh);
      units.push({mesh,hub,materials,signs,light,beam,nav,policeBeam,jokerBeam,blueNav,pinkNav,x,z,slot,id:i,phase:i*1.7,warning:0,themed:null,
        engaged:false,shotAt:0,friendly,
        health:4,state:'patrol',velocity:new THREE.Vector3(),trailTime:0,recoverAt:0});
    }
  }).catch(console.error);

  let elapsed=0,fireAt=0,selectionAt=0,lastThreat=0,supportAt=0;
  const response=new Set();
  function blocked(p){
    return nearby(p,8).some(b=>!b.bridgeDeck && b.max.y>p.y-1 && b.min.y<p.y+5 &&
      p.x>b.min.x-6 && p.x<b.max.x+6 && p.z>b.min.z-6 && p.z<b.max.z+6);
  }
  function isTarget(unit){return !unit.friendly&&unit.state==='patrol' && unit.mesh.visible;}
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
  function damage(unit,amount,position,allowPilot=false){
    if(!isTarget(unit)&&!(allowPilot&&unit.friendly&&unit.mesh.visible&&unit.state==='patrol'))return null;
    effects.hit(position);
    unit.health=Math.max(0,unit.health-amount);
    if(unit.health===0){
      unit.state='falling';unit.warning=0;unit.light.visible=false;unit.beam.visible=false;
      unit.velocity.multiplyScalar(.65);unit.velocity.y=Math.min(-5,unit.velocity.y);
      effects.trail(unit.mesh.position);
    }
    return {health:unit.health,down:unit.state==='falling'};
  }
  function restore(u){
    u.state='patrol';u.health=4;u.maxHealth=4;u.playerControl=false;u.warning=0;u.trailTime=0;u.velocity.set(0,0,0);
    u.mesh.position.set(avenue(u.x)+116,125+u.slot*25,avenue(u.z)+u.slot*116);u.mesh.rotation.set(0,0,0);u.mesh.visible=true;u.engaged=false;u.recoveryActive=false;u.shotAt=elapsed+2;
    u.light.visible=false;u.beam.visible=false;
  }
  function crash(u,position,surface,wet){
    u.state='wreck';u.recoverAt=elapsed+65;u.wreckUntil=elapsed+13;u.wet=wet;
    u.mesh.position.copy(position);
    u.mesh.rotation.x=.24;u.mesh.rotation.z=(u.phase%2?1:-1)*.6;
    if(Number.isFinite(surface))u.mesh.position.y=surface+.2;
    else u.mesh.visible=false;
    u.velocity.set(0,0,0);effects.explode(u.mesh.position,wet);
    u.recoveryActive=Boolean(onCrash?.(u.mesh.position.clone(),wet,u,surface));
    u.clearWreck=()=>{
      if(u.state!=='wreck')return;
      u.recoveryActive=false;u.mesh.visible=false;u.wreckUntil=elapsed;u.recoverAt=elapsed+65;
    };
  }
  function updateCrash(u,dt){
    const p=u.mesh.position;
    if(u.state==='wreck'){
      if(u.recoveryActive){
        if(!u.wet&&u.mesh.visible&&(u.trailTime+=dt)>.3){u.trailTime=0;effects.trail(p);}
        return;
      }
      if(elapsed>=u.recoverAt){restore(u);return;}
      if(elapsed>=u.wreckUntil){u.mesh.visible=false;return;}
      if(!u.mesh.visible)return;
      if(u.wet)p.y-=dt*.45;
      else if((u.trailTime+=dt)>.12){u.trailTime=0;effects.trail(p);}
      return;
    }
    u.rotorSpeed=8;u.velocity.y-=18*dt;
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
      const ground=groundAt(next.x,next.z);if(ground!==null&&next.y<=ground&&ground<=p.y+.3)surface=Math.max(surface,ground);
      if(Number.isFinite(surface)){crash(u,next,surface,false);return;}
      if(next.y<=waterLevel){crash(u,next,waterLevel,true);return;}
      if(wall){crash(u,next,-Infinity,false);return;}
      p.copy(next);
    }
    if((u.trailTime+=dt)>.055){u.trailTime=0;effects.trail(p);}
  }
  function safeArrival(u,track,ordinal){
    // Reinforcements enter along open avenues close enough to be seen from
    // the ground. Pick a clear intersection before lowering an aircraft.
    const x=avenue(track.x),z=avenue(track.z),alongX=Math.abs(track.z-z)<Math.abs(track.x-x);
    const range=116+58*Math.floor(ordinal/2),side=ordinal%2?1:-1;
    const choices=alongX?[[x+range*side,z],[x,z+range*side]]:[[x,z+range*side],[x+range*side,z]];
    for(const [px,pz] of choices){
      next.set(px,Math.min(452,Math.max(68,track.y+59+ordinal*8)),pz);
      for(let attempt=0;attempt<16;attempt++){
        if(!blocked(next)){u.mesh.position.copy(next);return;}
        next.y+=8;if(next.y>465)break;
      }
    }
    u.mesh.position.set(x,Math.min(465,Math.max(110,track.y+92)),z);
  }
  function patrolTarget(u){
    const x=avenue(u.x)+u.slot*58,z=avenue(u.z),r=116;
    const t=(u.phase*55+elapsed*23)%(8*r),side=Math.floor(t/(2*r)),d=t%(2*r)-r;
    target.set(x+[d,r,-d,-r][side],125+u.slot*25,z+[-r,d,r,-d][side]);
  }
  function update(dt,player,{active=false,joker=true,hostiles=true,threat=0,protected:protectedPlayer=false,trackPosition=player,support=false,onSupport=null}={},clear,shoot,warn){
    elapsed+=dt;
    const level=active?threat:0;
    if(elapsed>=selectionAt || level!==lastThreat){
      selectionAt=elapsed+2;lastThreat=level;
      response.clear();
      if(level){
        const available=units.filter(u=>!u.friendly&&u.state==='patrol');
        available.sort((a,b)=>a.mesh.position.distanceToSquared(trackPosition)-b.mesh.position.distanceToSquared(trackPosition));
        const count=Math.min(4,level>=4?4:level>=2?3:2);
        for(const unit of available.slice(0,count))response.add(unit);
      }
    }
    let ordinal=0;
    for(const u of units){
      if(!hostiles&&!u.friendly){u.mesh.visible=u.beam.visible=false;u.engaged=false;continue;}
      const themed=u.friendly?joker:!joker;
      if(u.themed!==themed){
        u.themed=themed;u.color=u.friendly&&!joker?0x242932:themed?pink:policeColor;
        for(const part of u.materials)part.mesh.material=themed?part.themed:u.friendly?part.black:part.original;
        u.signs.visible=themed;u.beam.material=themed?u.jokerBeam:u.policeBeam;u.nav[0].material=themed?u.pinkNav:u.blueNav;
      }
      const {mesh,hub}=u,p=mesh.position;
      if(u.playerControl&&u.state==='patrol'){u.engaged=false;u.beam.visible=false;if(u.health<=3&&(u.trailTime+=dt)>.12){u.trailTime=0;effects.trail(p);}continue;}
      if(u.state!=='patrol'){u.engaged=false;u.beam.visible=false;updateCrash(u,dt);continue;}
      const aiding=u.friendly&&active&&(level>0||support)&&(u.id===patrolCenters.length||level>=3);
      const engaging=!u.friendly&&level>0&&response.has(u);
      const slot=aiding?u.id-patrolCenters.length:engaging?ordinal++:0;
      if(aiding&&!u.engaged&&p.distanceToSquared(player)>215**2)safeArrival(u,player,slot+2);

      if(engaging && !u.engaged){
        if(p.distanceToSquared(trackPosition)>215**2)safeArrival(u,trackPosition,slot);
        u.shotAt=elapsed+2.5;u.warning=0;
      }
      u.engaged=engaging||aiding;
      u.beam.visible=engaging;
      if(engaging){
        const length=THREE.MathUtils.clamp(p.y-trackPosition.y,18,115);
        u.beam.position.y=-length/2;u.beam.scale.set(1,length/80,1);
      }
      u.nav[0].visible=Math.floor(elapsed*4+u.id)%2===0;u.nav[1].visible=!u.nav[0].visible;
      mesh.visible=true;u.rotorSpeed=33;hub.rotation.y=(hub.rotation.y+dt*33)%(2*Math.PI);
      if(engaging){
        const x=avenue(trackPosition.x),z=avenue(trackPosition.z);
        const side=slot%2?1:-1,offset=(30+Math.floor(slot/2)*25)*side;
        const alongX=Math.abs(z-trackPosition.z)<Math.abs(x-trackPosition.x);
        target.set(alongX?trackPosition.x+offset:x,
          Math.min(460,Math.max(55,trackPosition.y+50+slot*8)),alongX?z:trackPosition.z+offset);
      }else if(aiding){const x=avenue(player.x),z=avenue(player.z);target.set(x+(slot?58:-58),Math.min(455,Math.max(70,player.y+65+slot*12)),z+(slot?-58:58));}
      else patrolTarget(u);
      mesh.rotation.y=Math.atan2(target.x-p.x,target.z-p.z);
      next.copy(target).sub(p).clampLength(0,dt*(engaging||aiding?50:25)).add(p);
      u.velocity.set(0,0,0);
      if(!blocked(next)){
        if(dt>0)u.velocity.subVectors(next,p).divideScalar(dt);
        p.copy(next);
      }else if(p.y<463){next.copy(p);next.y+=dt*33;if(!blocked(next))p.copy(next);}
      if(u.health<=2 && (u.trailTime+=dt)>.18){u.trailTime=0;effects.trail(p);}
      if(u.friendly){
        u.light.visible=false;
        if(aiding&&elapsed>=supportAt&&p.distanceToSquared(player)<145**2){
          const threatUnit=units.find(e=>!e.friendly&&e.engaged&&e.state==='patrol'&&e.mesh.position.distanceToSquared(p)<155**2&&clear(p,e.mesh.position));
          if(threatUnit){
            threatUnit.warning=0;threatUnit.shotAt=Math.max(threatUnit.shotAt,elapsed+6);
            const result=damage(threatUnit,1,threatUnit.mesh.position);fireAt=Math.max(fireAt,elapsed+3);onSupport?.(p,threatUnit.mesh.position,true,result?.down);supportAt=elapsed+5;
          }else supportAt=elapsed+(onSupport?.(p,null,false)?5:.65);
        }
        continue;
      }
      aim.copy(player);aim.y+=1.15;
      const inRange=engaging && !protectedPlayer && p.distanceToSquared(aim)<=ATTACK_RANGE**2 &&
        elapsed>=fireAt && elapsed>=u.shotAt && clear(p,aim);
      if(!inRange){u.warning=0;u.light.visible=false;continue;}
      if(u.warning===0)warn?.(joker?'GCPD helicopter aiming · take cover':'Joker helicopter aiming · take cover');
      u.warning+=dt;u.light.visible=Math.floor(elapsed*6)%2===0;
      if(u.warning>=WARNING_TIME){
        // More visible aircraft, but shared fire spacing prevents stacked
        // hits. Individual pilots must also reload between attacks.
        fireAt=elapsed+(level>=4?6.5:8.5);u.shotAt=elapsed+13;
        u.warning=0;u.light.visible=false;
        shoot(p,aim,joker?'Police helicopter hit':'Joker helicopter hit');
      }
    }
    effects.update(dt);
  }
  return {units,update,damage,isTarget,targetAt,nearbyTarget,setHostiles(visible){
    for(const unit of units)if(!unit.friendly)unit.mesh.visible=visible;
  },reset(){
    fireAt=elapsed+5;supportAt=elapsed+2;selectionAt=0;lastThreat=0;response.clear();effects.reset();
    for(const u of units)restore(u);
  }};
}
