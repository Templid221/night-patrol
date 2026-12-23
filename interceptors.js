import {normalized} from './fleetModels.js?v=35';

// Five aircraft, each assigned to a district. Only the nearest district's
// pilot may engage. The rest continue their normal patrols.
const patrolCenters=[
  [0,0], [1450,0], [0,1450], [-1450,0], [0,-1450]
];
const ATTACK_RANGE=100;
const FIRE_INTERVAL=12;
const WARNING_TIME=2.3;

export function interceptors(scene,nearby){
  const units=[],target=new THREE.Vector3(),next=new THREE.Vector3(),aim=new THREE.Vector3();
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
      units.push({mesh,hub,materials,signs,light,x,z,phase:i*1.7,warning:0,themed:null});
    }
  }).catch(console.error);

  let elapsed=0,fireAt=0,engaged=null;
  function blocked(p){
    return nearby(p,8).some(b=>!b.bridgeDeck && b.max.y>p.y-1 && b.min.y<p.y+5 &&
      p.x>b.min.x-6 && p.x<b.max.x+6 && p.z>b.min.z-6 && p.z<b.max.z+6);
  }
  function update(dt,player,{active=false,joker=true,threat=0,protected:protectedPlayer=false}={},clear,shoot,warn){
    elapsed+=dt;
    let local=null,distance=Infinity;
    for(const unit of units){
      const d=(player.x-unit.x)**2+(player.z-unit.z)**2;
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
      const engaging=active && threat>0 && u===local;
      mesh.visible=true;hub.rotation.y=(hub.rotation.y+dt*33)%(2*Math.PI);
      if(engaging){
        const x=Math.round((player.x-29)/58)*58+29;
        const z=Math.round((player.z-29)/58)*58+29;
        // Keep above either open avenue. A roof or a closed alley gives cover.
        target.set(Math.abs(x-player.x)<Math.abs(z-player.z)?x:player.x,
          Math.min(460,player.y+58),Math.abs(x-player.x)<Math.abs(z-player.z)?player.z:z);
      }else{
        const angle=u.phase+elapsed*0.075;
        target.set(u.x+Math.cos(angle)*230,410+10*Math.sin(angle*2),u.z+Math.sin(angle)*230);
      }
      mesh.rotation.y=Math.atan2(target.x-p.x,target.z-p.z);
      next.copy(target).sub(p).clampLength(0,dt*(engaging?34:25)).add(p);
      if(!blocked(next))p.copy(next);
      else if(p.y<463){next.copy(p);next.y+=dt*24;if(!blocked(next))p.copy(next);}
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
  }
  return {units,update,reset(){
    fireAt=elapsed+5;engaged=null;
    for(const u of units){u.warning=0;u.light.visible=false;u.mesh.position.set(u.x+170,410,u.z);}
  }};
}
