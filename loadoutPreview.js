import {arm} from './armIK.js';
import {playCrimeSound,playFlightSound} from './gameAudio.js';

// Preview-only props. Nothing here fires a gameplay ability or touches cooldowns.
export function createLoadoutPreview(scene){
  const stage=new THREE.Group();
  stage.name='Loadout demonstration';
  stage.visible=false;
  scene.add(stage);
  const group=()=>{const g=new THREE.Group();stage.add(g);return g;};
  const steel=new THREE.MeshStandardMaterial({color:0x596677,roughness:.35,metalness:.58});
  const rubber=new THREE.MeshStandardMaterial({color:0x171b26,roughness:.72});
  const glow=new THREE.MeshBasicMaterial({color:0x78edff});
  const ivory=new THREE.MeshBasicMaterial({color:0xffedca});
  const box=new THREE.BoxGeometry(),ball=new THREE.SphereGeometry(1,16,12);
  function part(parent,mat,x,y,z,w,h,d,geometry=box){
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.scale.set(w,h,d);mesh.position.set(x,y,z);parent.add(mesh);
    return mesh;
  }
  const launcher=group(),hook=group(),rope=group(),card=group(),pellet=group();
  part(launcher,rubber,0,0,0,.11,.29,.13).rotation.x=-.23;
  part(launcher,steel,0,.14,.09,.19,.18,.53);
  part(launcher,rubber,0,.14,.32,.22,.21,.14);
  part(launcher,glow,0,.14,.4,.18,.17,.03);
  part(launcher,glow,0,.235,.08,.055,.018,.28);
  const drum=new THREE.CylinderGeometry(1,1,1,20);
  for(const side of [-1,1]){
    part(launcher,rubber,side*.108,.13,.02,.116,.048,.116,drum).rotation.z=Math.PI/2;
    part(launcher,steel,side*.135,.13,.02,.085,.022,.085,drum).rotation.z=Math.PI/2;
    part(launcher,glow,side*.15,.13,.02,.045,.012,.045,drum).rotation.z=Math.PI/2;
  }
  part(hook,steel,0,0,.09,.06,.06,.23);
  for(const s of [-1,1]){
    part(launcher,glow,s*.098,.14,.06,.015,.045,.22);
    part(hook,steel,s*.07,0,.12,.04,.05,.21).rotation.y=-s*.76;
  }
  part(rope,glow,0,0,.5,.018,.018,1);
  part(card,ivory,0,0,0,.21,.31,.014);
  part(card,rubber,0,0,0,.18,.28,.018);
  part(card,glow,0,0,0,.1,.1,.022).rotation.z=Math.PI/4;
  for(const s of [-1,1])part(card,glow,s*.06,s*.106,0,.023,.023,.022);
  part(pellet,steel,0,0,0,.14,.14,.14,ball);
  part(pellet,glow,0,0,0,.146,.05,.146,ball);
  part(pellet,rubber,0,.13,0,.09,.07,.09);
  const gloves=[group(),group()];
  for(const glove of gloves){
    part(glove,rubber,0,0,0,.19,.18,.19,ball);
    for(let i=-1;i<=1;i++){
      part(glove,steel,i*.1,.04,.13,.095,.17,.11);
      part(glove,glow,i*.1,.06,.19,.055,.095,.015);
    }
    part(glove,glow,0,-.135,0,.29,.038,.23);
  }
  const arcs=group();
  const lines=Array.from({length:3},()=>{
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(new Float32Array(16*3),3));
    const line=new THREE.Line(geo,glow);
    line.frustumCulled=false;arcs.add(line);
    return geo.attributes.position;
  });
  const haze=group();
  const canvas=document.createElement('canvas');canvas.width=canvas.height=96;
  const ctx=canvas.getContext('2d'),gradient=ctx.createRadialGradient(48,48,0,48,48,48);
  gradient.addColorStop(0,'#fff');gradient.addColorStop(.46,'#ffffff99');gradient.addColorStop(1,'#ffffff00');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,96,96);
  const cloud=new THREE.SpriteMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false});
  for(let i=0;i<22;i++)haze.add(new THREE.Sprite(cloud));

  const smooth=THREE.MathUtils.smoothstep;
  const target=new THREE.Vector3(),right=new THREE.Vector3(),left=new THREE.Vector3();
  const release=new THREE.Vector3();
  const wrists=[new THREE.Vector3(.27,-.23,.07),new THREE.Vector3(-.27,-.23,.07)];
  const fallbackWrist=new THREE.Vector3(0,-.37,0);
  const saved=[],wind=new THREE.Vector3();
  let count=0,cape=null,action='',age=0,reduced=false;
  function save(joint){
    const entry=saved[count++]??={rotation:new THREE.Quaternion()};
    entry.joint=joint;entry.rotation.copy(joint.quaternion);
  }
  // Restore the base pose before the next animation tick, including on interruption.
  function restore(){
    while(count){
      const {joint,rotation}=saved[--count];
      joint.quaternion.copy(rotation);
    }
    if(cape){cape.copy(wind);cape=null;}
  }
  function stop(){
    restore();stage.visible=false;action='';
  }
  function start(name){
    stop();
    action=name;age=0;
    reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  function reach(upper,elbow,wrist,side,x,y,z,weight,out,joker){
    save(upper);save(elbow);
    target.set(side*x,y,z).multiplyScalar(elbow.position.length()+wrist.length()).add(upper.position);
    arm(upper,elbow,wrist,target,side,weight);
    elbow.updateWorldMatrix(true,false);
    // Joker's hand joint sits at the cuff. Extend the grip to the palm.
    out.copy(wrist);
    if(joker)out.multiplyScalar(1.28);
    stage.worldToLocal(elbow.localToWorld(out));
  }
  function update(dt,joker,root,bat,j,fallback){
    if(joker&&!j)return;
    const previous=age;
    age+=dt;
    if(age>=2.65){stop();return;}
    const t=reduced?1.12:age;
    const character=action==='character',shock=action==='shock';
    const weight=smooth(t,0,.27)*(1-smooth(t,2.1,2.62));
    const lift=smooth(t,.28,.85)*(1-smooth(t,1.78,2.12));
    const snap=smooth(t,.83,1.03)*(1-smooth(t,1.26,1.68));
    const show=t>.25&&(t<2.16||action==='smoke');
    const b=joker?null:bat;
    const head=joker?j.head:b?.head??fallback.head;
    const chest=joker?j.chest:b?.chest;
    stage.visible=true;
    for(const prop of stage.children)prop.visible=false;
    stage.position.copy(root.position);
    stage.rotation.y=root.rotation.y;
    stage.updateWorldMatrix(true,false);
    glow.color.setHex(joker?0xff51bc:0x65eeff);
    save(root);
    root.rotation.y+=character?weight*(joker?-.38:.38)*(1-2*lift):-.32*lift;
    if(chest){
      save(chest);
      chest.rotation.y+=character?.32*weight-.56*lift:-.14*lift;
      chest.rotation.x+=character&&joker?.38*snap:.1*snap;
    }
    if(head){
      save(head);
      head.rotation.y+=character?-.23*weight:.36*lift;
      head.rotation.x+=character?(joker?-.22:.18)*lift:.24*weight-.3*lift;
    }
    // Hand targets are relative to each shoulder, in units of arm reach.
    let x=.04,y=-.83,z=.19,lx=.09,ly=-.87,lz=.18;
    if(character&&!joker){
      // Cross the bracers, then sweep the cape open.
      x=lx=-.57+1.37*lift;y=ly=-.28-.02*lift;z=.58-.41*lift;lz=z-.13;
      if(b){cape=b.wind.value;wind.copy(cape);cape.y=lift;cape.z=.42*lift;}
    }else if(character){
      x=.03*lift;y+=.58*lift;z+=.42*lift;
      lx=.16*lift;ly+=.26*lift;lz+=.12*lift;
    }else if(shock){
      x=lx=-.24*lift+.31*snap;y=ly=-.82+(joker?.55:.71)*lift;z=lz=.17+.39*lift+.08*snap;
    }else if(action==='grapple'){
      x=(joker?.36:.14)*lift;y+=(joker?.79:.9)*lift+.08*snap;z+=.45*lift;
      lx=-.23*lift;ly+=.49*lift;lz+=.38*lift;
    }else{
      x=.08*lift;y+=.54*lift+.12*snap;z+=.4*lift;
    }
    reach(joker?j.rightArm:b?.uaP??fallback.rightArm.shoulder,
      joker?j.rightElbow:b?.faP??fallback.rightArm.elbow,
      joker?j.rightHand.position:b?wrists[0]:fallbackWrist,1,x,y,z,weight,right,joker);
    reach(joker?j.leftArm:b?.uaN??fallback.leftArm.shoulder,
      joker?j.leftElbow:b?.faN??fallback.leftArm.elbow,
      joker?j.leftHand.position:b?wrists[1]:fallbackWrist,-1,lx,ly,lz,weight,left,joker);
    if(!show)return;
    const cue=previous<.94&&age>=.94;
    const scale=smooth(t,.25,.37)*(1-smooth(t,2.02,2.16));
    if(character){
      if(cue)playCrimeSound(joker?'switch':'metal',.42);
      if(!joker)return;
      card.visible=true;card.scale.setScalar(scale);
      card.position.copy(right);card.position.y+=.18+.49*snap;
      card.rotation.set(0,0,-.28+.3*lift+Math.PI*2*smooth(t,.83,1.35));
    }else if(action==='grapple'){
      if(cue)playFlightSound('grapple',.6);
      launcher.visible=hook.visible=rope.visible=true;
      launcher.position.copy(right);launcher.scale.setScalar(.83*scale);
      launcher.rotation.set(-.2-.32*lift,1.18*lift,0,'YXZ');
      rope.quaternion.copy(launcher.quaternion);hook.quaternion.copy(launcher.quaternion);
      rope.position.set(0,.14,.42).multiplyScalar(.83*scale).applyQuaternion(launcher.quaternion).add(right);
      const length=.83*smooth(t,.94,1.14)*(1-smooth(t,1.4,1.74));
      rope.scale.z=length;hook.scale.setScalar(scale);
      hook.position.set(0,0,length).applyQuaternion(launcher.quaternion).add(rope.position);
    }else if(shock){
      if(cue)playCrimeSound('metal',.55);
      for(const [i,glove] of gloves.entries()){
        glove.visible=true;glove.position.copy(i?left:right);glove.scale.setScalar(.8*scale);
      }
      arcs.visible=t>.79&&t<1.76;
      lines.forEach((points,i)=>{
        for(let n=0;n<points.count;n++){
          const f=n/(points.count-1);
          target.lerpVectors(left,right,f);
          const jitter=Math.sin(f*Math.PI)*(.09+.07*i);
          points.setXYZ(n,target.x,target.y+jitter*Math.sin(n*31+i*7+Math.floor(t*28)),target.z+.15);
        }
        points.needsUpdate=true;
      });
    }else{
      const drop=THREE.MathUtils.clamp((t-1.06)/.56,0,1);
      pellet.visible=drop<1;pellet.scale.setScalar(.72*scale);
      if(drop===0||previous<1.06)release.copy(right);
      pellet.position.copy(release);pellet.position.x+=.46*drop;
      pellet.position.y+=.13+drop*(1.45-(release.y+3.04)*drop);
      if(previous<1.62&&age>=1.62)playCrimeSound('smoke',.55);
      const bloom=smooth(t,1.58,2.16);
      haze.visible=bloom>0;
      cloud.color.setHex(joker?0x643555:0x41546a);
      cloud.opacity=.38*(1-smooth(age,1.92,2.6));
      haze.children.forEach((p,i)=>{
        const r=bloom*(.35+.15*(i%7));
        p.position.set(release.x+.46+Math.cos(i*2.4)*r,-1.4+bloom*(.28+.32*(i%5)),release.z+Math.sin(i*2.4)*r);
        p.scale.setScalar(.32+bloom*.95);
      });
    }
  }
  return {stage,start,update,restore,stop,get active(){return !!action;}};
}
