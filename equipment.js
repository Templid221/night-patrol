import {depotGrid} from './stationParking.js';
import {normalized} from './fleetModels.js?v=107';

export function equipment(world){
  const {scene,camera,hand,blockSpacing:step}=world;
  const depots=[],gun=new THREE.Group(),rifle=new THREE.Group();
  scene.add(gun);gun.add(rifle);gun.visible=false;
  new THREE.GLTFLoader().loadAsync('low-poly_g34_gen6.glb').then(({scene:src})=>{
    const sidearm=normalized(src,-Math.PI/2,0.105);
    sidearm.position.set(0,-0.105,0.12);gun.add(sidearm);
  }).catch(console.error);
  const metal=new THREE.MeshStandardMaterial({color:0x242936,metalness:0.68,roughness:0.34});
  function cylinder(parent,r,l,y,z){
    const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,l,12),metal);
    m.rotation.x=Math.PI/2;m.position.set(0,y,z);parent.add(m);
  }
  cylinder(gun,0.086,0.15,0.105,0.16);
  cylinder(gun,0.036,0.24,0.16,0.36);
  cylinder(rifle,0.037,0.74,0.16,0.82);
  cylinder(rifle,0.064,0.33,0.27,0.2);
  cylinder(rifle,0.081,0.16,0.16,1.18);
  // One service bay per district, beside the avenue. Mark the same
  // coordinates on the radar and use an accessible curbside trigger.
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=128;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#142535';ctx.fillRect(0,0,512,128);
  ctx.textAlign='center';ctx.fillStyle='#81fcdf';ctx.font='900 52px sans-serif';
  ctx.fillText('GOTHAM AUTO',256,59);ctx.font='bold 32px sans-serif';
  ctx.fillText('REPAIRS   /   AMMO',256,108);
  const sign=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),side:THREE.DoubleSide});
  const wall=new THREE.BoxGeometry(4,2.4,0.6),face=new THREE.PlaneGeometry(4,1);
  for(const [gx,gz] of depotGrid){
    const pos=new THREE.Vector3(gx*step,0.42,gz*step+19);
    const kiosk=new THREE.Mesh(wall,metal),panel=new THREE.Mesh(face,sign);
    kiosk.position.copy(pos);kiosk.position.y+=1.2;
    panel.position.set(0,0.55,0.31);kiosk.add(panel);
    scene.add(kiosk);depots.push(pos);
    world.installBox(new THREE.Box3().setFromObject(kiosk));
  }
  let mode=0,ammo=4,rounds=6,reload=0;
  function reset(){mode=reload=0;rounds=6;ammo=4;gun.visible=false;}
  function update(dt,active){
    if(reload>0 && (reload-=dt)<=0)rounds=6;
    gun.visible=active && mode!==0;
    if(!gun.visible)return;
    rifle.visible=mode===2;
    gun.position.copy(hand());
    gun.lookAt(camera.getWorldDirection(new THREE.Vector3()).add(gun.position));
    if(reload>0)gun.rotateX(Math.sin(reload*Math.PI/1.25)*0.9);
  }
  return {gun,depots,reset,update,
    cycle(joker){mode=(mode+1)%(joker?3:2);},
    get mode(){return mode;},
    get label(){return mode===2?'SNIPER · '+ammo+'/4 · Y at AUTO':mode===1?'REVOLVER · '+(reload>0?'Reloading':rounds+'/6'):'MELEE';},
    refill(){ammo=4;},
    fire(){
      if(mode===2){if(!ammo)return false;ammo--;}
      else {if(reload>0)return false;if(--rounds===0)reload=1.25;}
      return true;
    }
  };
}
