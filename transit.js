// The avenue at z=29 is clear all the way to the east terminal.
export function buildZipline(scene, colliders, startY, endX, endY) {
  const stations = [new THREE.Vector3(0,startY,29), new THREE.Vector3(endX,endY,29)];
  const rail = new THREE.MeshStandardMaterial({color:0x384657,metalness:0.68,roughness:0.38});
  const amber = new THREE.MeshBasicMaterial({color:0xffae3d});
  const ice = new THREE.MeshBasicMaterial({color:0x78eaff});
  const box = new THREE.BoxGeometry();
  function part(parent, mat, x,y,z,w,h,d) {
    const mesh = new THREE.Mesh(box,mat);
    mesh.position.set(x,y,z);
    mesh.scale.set(w,h,d);
    parent.add(mesh);
    return mesh;
  }
  for (const {x,y} of stations) {
    part(scene,rail,x,y-0.35,18.5,7,0.7,29);
    colliders.push(new THREE.Box3(new THREE.Vector3(x-3.5,y-0.7,4),new THREE.Vector3(x+3.5,y,33)));
    for (const side of [-1,1]) {
      part(scene,amber,x+side*3.35,y+0.03,18.5,0.15,0.06,29);
      part(scene,rail,x,y+2.1,29+side*3.5,0.38,4.2,0.38);
      part(scene,ice,x,y+2.6,29+side*3.5,0.41,1.9,0.41);
    }
    part(scene,rail,x,y+4.2,29,0.48,0.36,7.4);
    part(scene,amber,x,y+4.45,29,0.5,0.15,7.4);
  }
  function sample(out,t,lane=0) {
    return out.set(t*endX,THREE.MathUtils.lerp(startY,endY,t)-46*Math.sin(Math.PI*t),29+lane);
  }
  for (const lane of [-2,0,2]) {
    const path = [];
    for (let i=0;i<=96;i++) {
      const p = sample(new THREE.Vector3(),i/96,lane);
      p.y += 4;
      path.push(p);
      if (!lane && i%4===2) part(scene,ice,p.x,p.y,p.z,1.6,0.18,0.18);
    }
    scene.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),96,0.055,5,false),rail));
  }
  const riders = [];
  for (const direction of [-1,1]) for (let i=0;i<8;i++) {
    const rider = new THREE.Group();
    const coat = new THREE.MeshStandardMaterial({color:[0x973d25,0x345c83,0xbd842e,0x46766a][i%4]});
    part(rider,rail,0,3.47,0,0.08,1,0.08);
    part(rider,amber,0,4,0,0.52,0.22,0.24);
    part(rider,rail,0,3,0,0.13,0.1,0.8);
    part(rider,coat,-0.15,2.1,0,0.38,0.68,0.53).rotation.z=0.2;
    part(rider,rail,-0.22,2.6,0,0.31,0.34,0.32);
    for (const s of [-1,1]) {
      part(rider,coat,-0.07,2.66,s*0.3,0.13,0.77,0.13).rotation.z=-0.22;
      part(rider,rail,0.08,1.46,s*0.15,0.17,0.85,0.18).rotation.z=0.48;
    }
    rider.rotation.y=direction<0?Math.PI:0;
    scene.add(rider);
    riders.push({rider,direction,phase:(i+(direction>0?0:0.5))/8});
  }
  let elapsed=0, ride=null;
  function nearby(pos) {
    return stations.findIndex(p => Math.abs(pos.x-p.x)<4 && Math.abs(pos.y-p.y)<4 && pos.z>=4 && pos.z<=34);
  }
  function board(pos) {
    const from = nearby(pos);
    if (ride || from<0) return 0;
    ride={from, age:0, start:pos.clone()};
    return from ? -1 : 1;
  }
  const handle = part(scene,amber,0,0,0,0.13,1,0.13);
  handle.visible=false;
  function update(dt,pos,active) {
    elapsed+=dt;
    for (const {rider,direction,phase} of riders) {
      const t=(phase+elapsed*38/endX)%1;
      sample(rider.position,direction>0?t:1-t,2*direction);
      rider.visible=Math.abs(rider.position.x-pos.x)<430 && Math.abs(pos.z-29)<430;
      rider.rotation.x=0.08*Math.sin(elapsed*3+phase*10);
    }
    if (!ride || !active) return;
    ride.age+=dt;
    const t=THREE.MathUtils.clamp((ride.age-0.65)*89/endX,0,1);
    sample(pos,ride.from?1-t:t);
    pos.lerp(ride.start,1-THREE.MathUtils.smoothstep(ride.age,0,0.65));
    handle.visible=ride.age>=0.65;
    handle.position.copy(pos);
    handle.position.y+=3.52;
    if (t===1) stop();
  }
  function stop(){ ride=null; handle.visible=false; }
  return {board, nearby, update, stop, get riding(){return !!ride;}};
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
