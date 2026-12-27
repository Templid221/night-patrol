import {solidMember} from './collisionShapes.js';
// Four avenue-aligned cables share a hub on the central clock tower.
export function buildZipline(scene,colliders,startY,endX,endY) {
  const rail=new THREE.MeshStandardMaterial({color:0x384657,metalness:0.68,roughness:0.38});
  const amber=new THREE.MeshBasicMaterial({color:0xffae3d});
  const ice=new THREE.MeshBasicMaterial({color:0x78eaff});
  const box=new THREE.BoxGeometry();
  const hub=new THREE.Vector3(0,startY,29);
  const junction=new THREE.Vector3(29,startY,29);
  const routes=[
    {name:'East End',start:hub,end:new THREE.Vector3(endX,endY,29)},
    {name:'Bristol Heights',start:junction,end:new THREE.Vector3(29,endY,-endX)},
    {name:'West Coventry',start:hub,end:new THREE.Vector3(-endX,endY,29)},
    {name:'South Docks',start:junction,end:new THREE.Vector3(29,endY,endX)}
  ];
  function part(parent,mat,x,y,z,w,h,d,register=true){
    const mesh=new THREE.Mesh(box,mat);
    mesh.position.set(x,y,z);mesh.scale.set(w,h,d);parent.add(mesh);
    if(parent===scene && register){
      const bounds=new THREE.Box3().setFromObject(mesh);
      bounds.noGrapple=true;colliders.push(bounds);
    }
    return mesh;
  }
  function deck(x,y,z,w,d){
    part(scene,rail,x,y-0.35,z,w,0.7,d,false);
    colliders.push(new THREE.Box3(new THREE.Vector3(x-w/2,y-0.7,z-d/2),new THREE.Vector3(x+w/2,y,z+d/2)));
  }
  // The old departure platform stays accessible from the starting rooftop,
  // and a short walkway links it to the north and south boarding junction.
  deck(0,startY,18.5,7,29);
  deck(14.5,startY,29,36,7);
  for(const x of [-3.25,3.25])part(scene,amber,x,startY+0.03,14.5,0.15,0.06,21);
  function gate(position,axisX){
    // Set posts back to the corners so intersecting routes and the
    // clock tower approach have unobstructed boarding lanes.
    const shift=position===hub||position===junction?3.5:0;
    const px=position.x+(axisX?shift:0),pz=position.z+(axisX?0:shift);
    for(const side of [-1,1]){
      part(scene,rail,px+(axisX?0:side*3.5),position.y+2.1,pz+(axisX?side*3.5:0),0.38,4.2,0.38);
      part(scene,ice,px+(axisX?0:side*3.5),position.y+2.6,pz+(axisX?side*3.5:0),0.41,1.9,0.41);
    }
    part(scene,rail,px,position.y+4.2,pz,axisX?0.48:7.4,0.36,axisX?7.4:0.48);
    part(scene,amber,px,position.y+4.45,pz,axisX?0.5:7.4,0.15,axisX?7.4:0.5);
  }
  gate(hub,true);gate(junction,false);
  function sign(position,name,axisX){
    const canvas=document.createElement('canvas');canvas.width=512;canvas.height=96;
    const ctx=canvas.getContext('2d');ctx.fillStyle='#14202c';ctx.fillRect(0,0,512,96);
    ctx.fillStyle='#8de9ff';ctx.textAlign='center';ctx.font='bold 45px Arial';
    ctx.fillText(name.toUpperCase(),256,65,490);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(8,1.5),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),side:THREE.DoubleSide}));
    mesh.position.copy(position);mesh.position.y+=5.5;
    if(axisX)mesh.rotation.y=Math.PI/2;
    scene.add(mesh);
    const bounds=new THREE.Box3().setFromObject(mesh).expandByScalar(.04);
    bounds.noGrapple=true;colliders.push(bounds);
  }
  sign(hub,'ZIPLINE HUB',true);
  const riders=[];
  function sample(route,out,t,lane=0){
    out.copy(route.start).lerp(route.end,t);
    // Hold a level cable over each platform before the smooth descent.
    const distance=t*route.length;
    const u=THREE.MathUtils.clamp((distance-route.startFlat)/(route.length-route.startFlat-8),0,1);
    const smooth=u*u*(3-2*u);
    out.y=THREE.MathUtils.lerp(route.start.y,route.end.y,smooth)-46*Math.sin(Math.PI*u)**2;
    out.x+=route.normalX*lane;out.z+=route.normalZ*lane;
    return out;
  }
  for(const [index,route] of routes.entries()){
    const dx=route.end.x-route.start.x,dz=route.end.z-route.start.z;
    route.length=Math.hypot(dx,dz);
    route.startFlat=index===0?38:8;
    route.heading=Math.atan2(dx,dz);
    route.normalX=-dz/route.length;route.normalZ=dx/route.length;
    const axisX=Math.abs(dx)>Math.abs(dz);
    deck(axisX?route.end.x:18.5,endY,axisX?18.5:route.end.z,axisX?7:29,axisX?29:7);
    gate(route.end,axisX);sign(route.end,route.name,axisX);
    for(const lane of [-2,0,2]){
      const path=[];
      for(let i=0;i<=96;i++){
        const p=sample(route,new THREE.Vector3(),i/96,lane);p.y+=4;path.push(p);
        if(!lane && i%4===2)part(scene,ice,p.x,p.y,p.z,axisX?1.6:0.18,0.18,axisX?0.18:1.6);
      }
      const curve=new THREE.CatmullRomCurve3(path);
      const centers=curve.getSpacedPoints(96);
      for(let i=1;i<centers.length;i++)solidMember(colliders,centers[i-1],centers[i],.11);
      scene.add(new THREE.Mesh(new THREE.TubeGeometry(curve,96,0.055,5,false),rail));
    }
    for(const direction of [-1,1])for(let i=0;i<4;i++){
      const rider=new THREE.Group();
      const coat=new THREE.MeshStandardMaterial({color:[0x973d25,0x345c83,0xbd842e,0x46766a][(i+index)%4]});
      part(rider,rail,0,3.47,0,0.08,1,0.08);
      part(rider,amber,0,4,0,0.52,0.22,0.24);
      part(rider,rail,0,3,0,0.13,0.1,0.8);
      part(rider,coat,-0.15,2.1,0,0.38,0.68,0.53).rotation.z=0.2;
      part(rider,rail,-0.22,2.6,0,0.31,0.34,0.32);
      for(const side of [-1,1]){
        part(rider,coat,-0.07,2.66,side*0.3,0.13,0.77,0.13).rotation.z=-0.22;
        part(rider,rail,0.08,1.46,side*0.15,0.17,0.85,0.18).rotation.z=0.48;
      }
      rider.rotation.y=route.heading-Math.PI/2+(direction<0?Math.PI:0);
      scene.add(rider);riders.push({rider,route,direction,phase:(i+(direction>0?0:0.5))/4});
    }
  }
  let elapsed=0,ride=null;
  function nearby(pos){
    if(Math.abs(pos.y-startY)<4 && ((Math.abs(pos.x)<4&&pos.z>=4&&pos.z<=34) ||
      (pos.x>=-4&&pos.x<=33&&pos.z>=25&&pos.z<=34)))return 0;
    for(const [i,r] of routes.entries()){
      const axisX=Math.abs(r.end.x)>Math.abs(r.end.z);
      if(Math.abs(pos.y-endY)<4 && (axisX?Math.abs(pos.x-r.end.x)<4&&pos.z>=4&&pos.z<=34:
        Math.abs(pos.z-r.end.z)<4&&pos.x>=4&&pos.x<=34))return i+1;
    }
    return -1;
  }
  function board(pos,choice=0){
    const station=nearby(pos);
    if(ride||station<0)return null;
    const route=routes[station===0?choice:station-1];
    if(!route)return null;
    const returning=station!==0;
    ride={route,returning,age:0,start:pos.clone()};
    return {heading:route.heading+(returning?Math.PI:0),destination:returning?'Central Hub':route.name};
  }
  const handle=part(scene,amber,0,0,0,0.13,1,0.13,false);handle.visible=false;
  function update(dt,pos,active){
    elapsed+=dt;
    for(const {rider,route,direction,phase} of riders){
      const t=(phase+elapsed*38/route.length)%1;
      sample(route,rider.position,direction>0?t:1-t,2*direction);
      rider.visible=rider.position.distanceToSquared(pos)<430**2;
      rider.rotation.x=0.08*Math.sin(elapsed*3+phase*10);
    }
    if(!ride||!active)return;
    ride.age+=dt;
    const t=THREE.MathUtils.clamp((ride.age-0.65)*89/ride.route.length,0,1);
    sample(ride.route,pos,ride.returning?1-t:t);
    if(!ride.returning && ride.route.start===junction && ride.start.z<25){
      if(ride.age<.3)pos.copy(ride.start).lerp(hub,THREE.MathUtils.smoothstep(ride.age,0,.3));
      else pos.lerp(hub,1-THREE.MathUtils.smoothstep(ride.age,.3,.65));
    }else pos.lerp(ride.start,1-THREE.MathUtils.smoothstep(ride.age,0,.65));
    handle.visible=ride.age>=0.65;handle.position.copy(pos);handle.position.y+=3.52;
    if(t===1)stop();
  }
  function stop(){ride=null;handle.visible=false;}
  return {routes,board,nearby,update,stop,get riding(){return !!ride;},
    get destination(){return ride?(ride.returning?'Central Hub':ride.route.name):'';}};
}

// One camera-space draw. Streaks accelerate outwards, keeping the reticle clear.
export function createRush(camera) {
  const points=[];
  for(let i=0;i<160;i++) {
    const angle=Math.random()*Math.PI*2, phase=Math.random();
    // A tapered pair of triangles stays visible on high-density displays.
    for(const edge of [-1,1,2,-1,2,-2]) points.push(angle,phase,edge);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
  const uniforms={time:{value:0},power:{value:0}};
  const streaks=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
    side:THREE.DoubleSide,
    uniforms, transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending,
    vertexShader:`
      uniform float time;
      varying float light;
      void main(){
        float t=fract(position.y+time*(1.4+position.y));
        float end=abs(position.z)-1.0;
        float angle=position.x+sign(position.z)*mix(0.00015,0.003,end);
        float r=0.26+(1.12+end*0.64)*t*t;
        light=sin(t*3.14159)*(0.04+end*0.76);
        gl_Position=vec4(vec2(cos(angle),sin(angle))*r,0.,1.);
      }`,
    fragmentShader:`
      uniform float power;
      varying float light;
      void main(){gl_FragColor=vec4(0.55,0.81,1.,light*power);}`
  }));
  streaks.frustumCulled=false;
  streaks.renderOrder=1000;
  camera.add(streaks);
  return (dt,target)=>{
    uniforms.time.value+=dt;
    const p=uniforms.power;
    p.value+=(target-p.value)*(1-Math.exp(-dt*9));
    if (p.value<0.001) p.value=0;
    streaks.visible=p.value>0;
    const fov=68+19*p.value;
    if (camera.fov!==fov) { camera.fov=fov; camera.updateProjectionMatrix(); }
  };
}
