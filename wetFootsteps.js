// Track the water carried by each boot separately. A step on dry paving
// transfers some of it to the print, and the remainder evaporates over time.
export function createWetFootsteps(scene,puddleAt,impact){
  const capacity=48,lifetime=8;
  const geo=new THREE.PlaneGeometry(.25,.49).rotateX(-Math.PI/2);
  const opacity=new THREE.InstancedBufferAttribute(new Float32Array(capacity),1);
  opacity.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('strength',opacity);
  const mat=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute float strength;
      varying float wet;
      varying vec2 sole;
      void main(){
        wet=abs(strength);
        sole=(uv*2.-1.)*vec2(sign(strength),-1.);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying float wet;
      varying vec2 sole;
      void main(){
        vec2 p=sole;
        // Mirrored arch, rounded toe, separate heel and chevron tread.
        p.x+=.13*p.y;
        float toe=length(vec2(p.x/.85,(p.y-.36)/.62));
        float heel=length(vec2(p.x/.69,(p.y+.64)/.32));
        float edge=min(toe,heel);
        float tread=smoothstep(.05,.18,abs(fract(5.*p.y+.36*abs(p.x))-.5));
        float rim=smoothstep(.70,.98,edge);
        vec3 color=mix(vec3(.008,.018,.035),vec3(.28,.49,.68),rim*.65+.13*tread);
        gl_FragColor=vec4(color,wet*(.52+.42*tread)*(1.-smoothstep(.86,1.,edge)));
      }`
  });
  const prints=new THREE.InstancedMesh(geo,mat,capacity);
  prints.name='Wet footprints';
  prints.frustumCulled=false;prints.visible=false;prints.renderOrder=5;
  prints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(prints);
  const tracks=Array.from({length:capacity},()=>({matrix:new THREE.Matrix4(),age:lifetime}));
  const soles=[0,0],point=new THREE.Vector3(),rotation=new THREE.Euler();
  let cursor=0;
  function step(side,x,y,z,yaw,slope,speed,landing){
    const foot=side>0?1:0;
    const water=Math.abs(y)<.001?puddleAt(x,z):0;
    if(water>=.43){
      soles[foot]=Math.min(1,.6+water*.5);
      const force=landing ? 1.35+landing*.65 : .55+Math.min(1,speed/15)*.65;
      impact(point.set(x,0,z),speed,force);
    }
    if(soles[foot]<.075)return;
    const track=tracks[cursor];
    cursor=(cursor+1)%capacity;
    track.matrix.makeRotationFromEuler(rotation.set(slope,yaw,0,'YXZ')).setPosition(x,y+.013,z);
    track.strength=side*soles[foot];
    track.age=0;
    soles[foot]*=.73;
  }
  function update(dt,active){
    for(let i=0;i<2;i++)soles[i]=active?Math.max(0,soles[i]-dt*.04):0;
    let count=0;
    for(const track of tracks){
      if(!active)track.age=lifetime;
      if(track.age>=lifetime)continue;
      track.age+=dt;
      prints.setMatrixAt(count,track.matrix);
      opacity.setX(count++,track.strength*(1-THREE.MathUtils.smoothstep(track.age,.4,lifetime)));
    }
    prints.visible=count>0;
    prints.count=count;
    if(count)opacity.needsUpdate=prints.instanceMatrix.needsUpdate=true;
  }
  return {step,update};
}
