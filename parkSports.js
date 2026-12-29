import {merge} from './mergeGeometry.js';
// The facilities occupy two of the existing lawn quadrants, between the
// inner and outer paths. Keep their footprints clear during park generation.
export const playground={x:-16,z:-33,w:13,d:12};
export const basketballCourt={x:34,z:-20,w:12,d:26};
export function sportsFootprint(x,z,padding=0){
  return [playground,basketballCourt].some(a=>Math.abs(x-a.x)<a.w/2+padding&&Math.abs(z-a.z)<a.d/2+padding);
}
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const smooth=x=>{x=clamp(x);return x*x*(3-2*x);};

export function buildParkSports(scene,cx,cz,colliders){
  const group=new THREE.Group();group.name='Robinson Park recreation';group.position.set(cx,0,cz);scene.add(group);
  const box=new THREE.BoxGeometry(),cylinder=new THREE.CylinderGeometry(1,1,1,12);
  const mat=(color,roughness=.65,metalness=.08)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const steel=mat(0x263c48,.36,.65),yellow=mat(0xe5b447,.4),red=mat(0x923c39,.48),rubber=mat(0x464b55,.92),silver=mat(0xa9b5be,.24,.7);
  const tmp=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  function part(parent,geometry,material,x,y,z,sx,sy,sz){
    const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);m.scale.set(sx,sy,sz);parent.add(m);m.castShadow=m.receiveShadow=true;return m;
  }
  function solid(mesh){
    group.updateMatrixWorld(true);
    const b=new THREE.Box3().setFromObject(mesh);b.noGrapple=true;colliders.push(b);
  }
  function block(parent,material,x,y,z,w,h,d,collide=false){
    const m=part(parent,box,material,x,y,z,w,h,d);if(collide)solid(m);return m;
  }
  function bar(parent,material,a,b,r=.045,collide=false){
    tmp.subVectors(b,a);
    const m=part(parent,cylinder,material,(a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2,r,tmp.length(),r);
    m.quaternion.setFromUnitVectors(up,tmp.normalize());
    if(collide)solid(m);return m;
  }
  const V=(x,y,z)=>new THREE.Vector3(x,y,z);
  const play=new THREE.Group();play.position.set(playground.x,0,playground.z);group.add(play);
  block(play,rubber,0,.205,0,playground.w,.05,playground.d,true);
  const swings=[];
  for(const x of [-5,-.4]){
    for(const z of [-1.75,1.75])bar(play,steel,V(x,.23,z),V(x,3.35,0),.095,true);
  }
  bar(play,yellow,V(-5.25,3.35,0),V(-.15,3.35,0),.105,true);
  for(const x of [-3.85,-1.55]){
    const pivot=new THREE.Group();pivot.position.set(x,3.25,0);play.add(pivot);
    for(const side of [-1,1]){
      bar(pivot,silver,V(side*.32,0,0),V(side*.32,-2.56,0),.017);
      for(let k=0;k<14;k++){
        const link=new THREE.Mesh(new THREE.TorusGeometry(.035,.009,5,8),silver);
        link.position.set(side*.32,-.15-k*.17,0);link.rotation.y=k%2?Math.PI/2:0;pivot.add(link);
      }
    }
    block(pivot,red,0,-2.59,0,.77,.09,.34);
    swings.push(pivot);
  }
  // Slide ladder, elevated platform, rails and smooth sloping chute.
  const slideX=2.8,top=2.26,slideStart=0.25,slideEnd=3.45;
  for(const x of [-.7,.7]){
    for(const z of [-.75,.65])bar(play,steel,V(slideX+x,.23,z),V(slideX+x,top+.87,z),.075,true);
    bar(play,yellow,V(slideX+x,top+.78,-.75),V(slideX+x,top+.78,.65),.045,true);
    bar(play,steel,V(slideX+x,.23,-2.2),V(slideX+x,top,-.75),.045,true);
  }
  block(play,red,slideX,top-.075,-.1,1.55,.15,1.65,true);
  for(let i=0;i<7;i++){
    const t=(i+1)/8;
    block(play,yellow,slideX,.23+(top-.23)*t,-2.2+1.45*t,1.45,.08,.25,true);
  }
  function slidePoint(t){return V(slideX,top-(top-.36)*smooth(t),slideStart+(slideEnd-slideStart)*t);}
  const positions=[],indices=[];
  for(let i=0;i<=24;i++){
    const p=slidePoint(i/24);
    positions.push(p.x-.49,p.y,p.z,p.x+.49,p.y,p.z);
    if(i<24){const n=i*2;indices.push(n,n+2,n+1,n+1,n+2,n+3);}
    if(i>0){
      const prev=slidePoint((i-1)/24);
      for(const side of [-1,1])bar(play,red,V(prev.x+side*.5,prev.y+.11,prev.z),V(p.x+side*.5,p.y+.11,p.z),.075);
      const b=new THREE.Box3(V(cx+playground.x+p.x-.55,p.y-.10,cz+playground.z+prev.z),V(cx+playground.x+p.x+.55,prev.y+.19,cz+playground.z+p.z));
      b.noGrapple=true;colliders.push(b);
    }
  }
  const chute=new THREE.BufferGeometry();chute.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));chute.setIndex(indices);chute.computeVertexNormals();
  const slideMesh=new THREE.Mesh(chute,new THREE.MeshStandardMaterial({color:0xc6d4d7,metalness:.65,roughness:.25,side:THREE.DoubleSide}));slideMesh.castShadow=true;slideMesh.receiveShadow=true;play.add(slideMesh);
  const court=new THREE.Group();court.position.set(basketballCourt.x,0,basketballCourt.z);group.add(court);
  // Canvas gives authentic court markings, key, arcs and worn surfacing.
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=1024;
  const ctx=canvas.getContext('2d'),scaleX=512/12,scaleZ=1024/26;
  ctx.fillStyle='#334d46';ctx.fillRect(0,0,512,1024);
  ctx.save();ctx.translate(256,512);ctx.scale(scaleX,scaleZ);
  ctx.fillStyle='#8a4d37';for(const side of [-1,1])ctx.fillRect(-2.35,side<0?-12.5:6.6,4.7,5.9);
  ctx.strokeStyle='#e9dbb9';ctx.lineWidth=.075;ctx.strokeRect(-5.75,-12.5,11.5,25);ctx.beginPath();ctx.moveTo(-5.75,0);ctx.lineTo(5.75,0);ctx.stroke();
  ctx.beginPath();ctx.arc(0,0,1.8,0,Math.PI*2);ctx.stroke();
  for(const sign of [-1,1]){
    ctx.strokeRect(-2.35,sign<0?-12.5:6.6,4.7,5.9);
    ctx.beginPath();ctx.arc(0,sign*6.6,1.8,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(0,sign*11,5.15,sign<0?0:Math.PI,sign<0?Math.PI:Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(0,sign*11,1.05,sign<0?0:Math.PI,sign<0?Math.PI:Math.PI*2);ctx.stroke();
  }
  ctx.restore();
  let random=327;function rand(){random=(Math.imul(random,1664525)+1013904223)>>>0;return random/4294967296;}
  for(let i=0;i<9000;i++){ctx.fillStyle=rand()<.5?'rgba(0,0,0,.08)':'rgba(255,255,255,.055)';ctx.fillRect(rand()*512,rand()*1024,1+rand()*3,1+rand()*3);}
  const tex=new THREE.CanvasTexture(canvas);tex.encoding=THREE.sRGBEncoding;tex.anisotropy=8;
  block(court,mat(0x354d47),0,.206,0,12,.05,26,true);
  const surface=new THREE.Mesh(new THREE.PlaneGeometry(12,26),new THREE.MeshStandardMaterial({map:tex,roughness:.84}));surface.rotation.x=-Math.PI/2;surface.position.y=.233;surface.receiveShadow=true;court.add(surface);
  const rimY=3.28,rimZ=10.55;
  for(const sign of [-1,1]){
    bar(court,steel,V(0,.23,sign*12.65),V(0,3.95,sign*12.65),.13,true);
    bar(court,steel,V(0,3.95,sign*12.65),V(0,3.73,sign*11.05),.09,true);
    block(court,mat(0xcbd8dc,.35),0,3.82,sign*11.05,1.84,1.05,.075,true);
    const boardZ=sign*(11.05-.048);
    for(const x of [-.30,.30])block(court,red,x,3.65,boardZ,.045,.46,.018);
    for(const y of [3.42,3.88])block(court,red,0,y,boardZ,.6,.045,.018);
    const rim=new THREE.Mesh(new THREE.TorusGeometry(.235,.022,8,32),new THREE.MeshStandardMaterial({color:0xe04922,roughness:.45,metalness:.35}));
    rim.rotation.x=Math.PI/2;rim.position.set(0,rimY,sign*rimZ);court.add(rim);
    const netMaterial=mat(0xe8e3cb,.95);
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6,b=a+Math.PI/6;
      bar(court,netMaterial,V(.235*Math.cos(a),rimY,sign*rimZ+.235*Math.sin(a)),V(.13*Math.cos(b),rimY-.44,sign*rimZ+.13*Math.sin(b)),.008);
      bar(court,netMaterial,V(.235*Math.cos(b),rimY,sign*rimZ+.235*Math.sin(b)),V(.13*Math.cos(a),rimY-.44,sign*rimZ+.13*Math.sin(a)),.008);
    }
  }
  // Net threads and chain links are rigid relative to their own parents.
  // Combine opaque siblings only. Moving seats retain their individual pivots.
  for(const parent of [court,play,...swings]){
    const groups=new Map();
    for(const mesh of parent.children){
      if(!mesh.isMesh||mesh.material.map||mesh.material.transparent)continue;
      if(!groups.has(mesh.material))groups.set(mesh.material,[]);
      groups.get(mesh.material).push(mesh);
    }
    for(const [material,parts] of groups){
      if(parts.length<2)continue;
      const first=parts[0];
      const geometry=merge(parts.map(mesh=>{
        mesh.updateMatrix();
        return {geo:mesh.geometry,m:mesh.matrix};
      }));
      const joined=new THREE.Mesh(geometry,material);
      joined.castShadow=first.castShadow;joined.receiveShadow=first.receiveShadow;
      parent.remove(...parts);parent.add(joined);
    }
  }
  // Regulation-size basketball, pebbled leather and black recessed channels.
  const ballCanvas=document.createElement('canvas');ballCanvas.width=1024;ballCanvas.height=512;
  const bc=ballCanvas.getContext('2d');bc.fillStyle='#bd5727';bc.fillRect(0,0,1024,512);
  for(let i=0;i<40000;i++){bc.fillStyle=rand()<.5?'rgba(69,26,10,.25)':'rgba(255,185,95,.20)';bc.beginPath();bc.arc(rand()*1024,rand()*512,.7+rand()*1.4,0,Math.PI*2);bc.fill();}
  bc.strokeStyle='#251810';bc.lineWidth=7;
  for(const x of [0,512,1024]){bc.beginPath();bc.moveTo(x,0);bc.lineTo(x,512);bc.stroke();}
  bc.beginPath();bc.moveTo(0,256);bc.lineTo(1024,256);bc.stroke();
  for(const side of [-1,1]){bc.beginPath();for(let i=0;i<=128;i++){const x=i*8,y=256+side*170*Math.sin(i*Math.PI/128*2);if(i===0)bc.moveTo(x,y);else bc.lineTo(x,y);}bc.stroke();}
  const ballMap=new THREE.CanvasTexture(ballCanvas);ballMap.encoding=THREE.sRGBEncoding;ballMap.anisotropy=8;
  const ball=new THREE.Mesh(new THREE.SphereGeometry(.119,32,20),new THREE.MeshStandardMaterial({map:ballMap,bumpMap:ballMap,bumpScale:.012,roughness:.82}));ball.castShadow=true;court.add(ball);
  const movingBounds=[];
  const world=(parent,p)=>V(cx+parent.position.x+p.x,p.y,cz+parent.position.z+p.z);
  function sample(time){
    const actors=[];movingBounds.length=0;
    for(const [i,pivot] of swings.entries()){
      const angle=.52*Math.sin(time*1.9+i*1.8);pivot.rotation.x=angle;
      const seat=V(pivot.position.x,3.25-2.59*Math.cos(angle),-2.59*Math.sin(angle));
      const hands=[-1,1].map(side=>world(play,V(seat.x+side*.32,3.25-2.03*Math.cos(angle),-2.03*Math.sin(angle))));
      const seatWorld=world(play,seat);
      actors.push({key:'swing:'+i,role:'child',kind:'swing',position:seatWorld,yaw:0,hands,angle});
      const bounds=new THREE.Box3(seatWorld.clone().add(V(-.4,-.12,-.21)),seatWorld.clone().add(V(.4,.12,.21)));
      bounds.noGrapple=true;movingBounds.push(bounds);
      for(const side of [-1,1]){
        const top=world(play,V(pivot.position.x+side*.32,3.25,0)),bottom=seatWorld.clone().add(V(side*.32,0,0));
        // Short boxes follow each moving chain instead of blocking open air.
        for(let j=0;j<6;j++){
          const b=new THREE.Box3().setFromPoints([top.clone().lerp(bottom,j/6),top.clone().lerp(bottom,(j+1)/6)]).expandByScalar(.025);
          b.noGrapple=true;movingBounds.push(b);
        }
      }
    }
    // Climb, sit, slide with gravity, then walk around the equipment to repeat.
    const cycle=time%12;
    let slidePos,yaw=0,kind;
    if(cycle<3.1){const u=cycle/3.1;slidePos=V(slideX,.23+(top-.23)*u,-2.2+1.45*u);kind='climb';}
    else if(cycle<4.25){const u=smooth((cycle-3.1)/1.15);slidePos=V(slideX,top,-.75+u);kind='slideReady';}
    else if(cycle<6.25){const t=clamp((cycle-4.25)/2),u=t*t*(3-2*t);slidePos=slidePoint(u);kind='slide';}
    else{const u=(cycle-6.25)/5.75;const route=[V(slideX,.23,3.45),V(slideX+1.9,.23,3.45),V(slideX+1.9,.23,-2.2),V(slideX,.23,-2.2)];let d=u*(1.9+5.65+1.9),i=d<1.9?0:d<7.55?1:2;d-=i===0?0:i===1?1.9:7.55;slidePos=route[i].clone().lerp(route[i+1],d/(i===1?5.65:1.9));yaw=Math.atan2(route[i+1].x-route[i].x,route[i+1].z-route[i].z);kind='walk';}
    actors.push({key:'slide',role:'child',kind,position:world(play,slidePos),yaw,phase:time*8});
    // Two alternating shooters, a defender and a rebounder. The ball stays
    // continuous across possessions, including the pass to the next shooter.
    const duration=11,turn=Math.floor(time/duration),t=time%duration,side=turn%2?1:-1;
    const move=smooth(t/3),retreat=smooth((t-5.2)/4.5);
    const shootPosition=V(side*3.2,.233,-.5-5.5*move+5.5*retreat);
    const other=V(-side*3.2,.233,-.5),defender=V(side*.95,.233,-3.6-1.2*Math.sin(Math.PI*clamp(t/4))),rebounder=V(.8,.233,-8.75);
    const jump=t>3.25&&t<4.15?Math.sin(Math.PI*clamp((t-3.25-(Math.min(.10,Math.max(0,t-3.65))))/.8))*.36:0;
    for(const [i,p] of [shootPosition,other,defender,rebounder].entries()){
      const key=i===0?'hooper:'+side:i===1?'hooper:'+(-side):'court:'+i;
      const face=V(0,p.y,-rimZ).sub(p),yaw=Math.atan2(face.x,face.z);
      actors.push({key,role:'adult',kind:'basketball',position:world(court,p),yaw,phase:i===0&&t<3||i===0&&t>5.2?time*8:0,
        jersey:i===2?0xe8d8b9:i===3?0x193e67:(i===0?side:-side)===-1?0xbb6935:0x294d76,
        action:i===0?t<3.1?'dribble':t<4.15?'shoot':'idle':i===3&&t>5.4&&t<7.7?'catch':i===1&&t>8?'catch':'idle',jump:i===0?jump:0,shooter:i===0,t});
    }
    const release=V(side*3.2,2.27,-6.35),hoop=V(0,rimY,-rimZ),floor=.233+.119;
    if(t<3.65){
      const q=(t*1.65)%1,bounce=Math.abs(q*2-1);
      ball.position.set(shootPosition.x+side*.33,floor+(1.12-floor)*(2*bounce-bounce*bounce),shootPosition.z-.44);
      if(t>=3.1){
        const u=smooth((t-3.1)/.55);
        ball.position.lerp(release,u);
      }
    }else if(t<4.95){
      const u=(t-3.65)/1.3;
      ball.position.copy(release).lerp(hoop,u);ball.position.y+=.5*9.81*1.3*1.3*u*(1-u);
    }else if(t<5.6){
      const q=t-4.95;ball.position.copy(hoop);ball.position.y=Math.max(floor,rimY-3.1*q-4.9*q*q);
    }else if(t<6.8){
      const u=(t-5.6)/1.2;
      const bounce=u<.63?Math.abs(Math.sin(u*Math.PI/.63))*.7:0;
      const pickup=smooth((u-.63)/.37);
      ball.position.set(.8*u,floor+bounce+(1.15-floor)*pickup,-rimZ+(rimZ-9.07)*u);
    }else if(t<7.35){
      ball.position.set(.8,1.15,-9.07);
    }else if(t<8.7){
      const u=(t-7.35)/1.35;
      ball.position.set(.8+(-side*3.2-.8)*u,1.15+.8*Math.sin(Math.PI*u),-9.07+8.13*u);
    }else{
      const u=smooth((t-8.7)/2.3);
      ball.position.set(-side*3.2-side*.33*u,1.15+(1.12-1.15)*u,-.94);
    }
    ball.rotation.set(time*5,time*2.2,time*1.1);
    return actors;
  }
  return {sample,ball,swings,movingBounds};
}
