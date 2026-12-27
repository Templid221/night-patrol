// A fixed ring of ballistic droplets and softer mist. Positions are in world
// space, so emitted spray settles independently of subsequent steering.
export function createTireSpray(scene,puddleAt){
  const capacity=3072,positions=new Float32Array(capacity*3),motion=new Float32Array(capacity*4);
  const shape=new Float32Array(capacity*2),geometry=new THREE.BufferGeometry();
  const attributes=[['position',positions,3],['motion',motion,4],['shape',shape,2]];
  for(const [name,data,size] of attributes)
    geometry.setAttribute(name,new THREE.BufferAttribute(data,size).setUsage(THREE.DynamicDrawUsage));
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{clock:{value:0}},
    vertexShader:`
      attribute vec4 motion;
      attribute vec2 shape;
      uniform float clock;
      varying float opacity;
      void main(){
        float t=clock-motion.w;
        vec3 p=position+motion.xyz*t;
        p.y-=5.8*t*t;
        vec4 view=modelViewMatrix*vec4(p,1.);
        float life=1.-t/max(.01,shape.y);
        float mist=step(.08,shape.x);
        opacity=life*mix(.84,.24,mist);
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp(shape.x*(1.+mist*t*3.)*620./max(1.,-view.z),1.,64.);
        if(t<0.||life<=0.||p.y<position.y-.04||shape.y==0.)gl_Position=vec4(2.,2.,2.,1.);
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        vec2 q=gl_PointCoord*2.-1.;
        float a=max(0.,1.-dot(q,q));
        gl_FragColor=vec4(.73,.86,1.,opacity*a*a);
      }`
  });
  const spray=new THREE.Points(geometry,material);
  spray.name='Tire spray';spray.frustumCulled=false;spray.visible=false;scene.add(spray);
  const history=new WeakMap();
  let next=0,expiry=0,frame=0;
  function update(dt,time,cars,observer,controlled){
    material.uniforms.clock.value=time;frame++;
    let dirty=false;
    for(const car of cars){
      if(car.isAircraftWreck||car.aircraftProxy||car.mesh.position.distanceToSquared(observer)>76**2)continue;
      const p=car.mesh.position;
      let last=history.get(car);
      if(!last){last={x:p.x,z:p.z,frame:0};history.set(car,last);}
      if(last.frame===frame)continue;
      const dx=p.x-last.x,dz=p.z-last.z,continuous=last.frame===frame-1;
      last.x=p.x;last.z=p.z;last.frame=frame;
      if(!continuous||dt<=0||p.y<-.25||p.y>10)continue;
      const yaw=car.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw);
      const velocity=(dx*c-dz*s)/dt,speed=Math.abs(velocity);
      if(speed<2||speed>135)continue;
      const strength=Math.min(1,speed/22),travel=Math.abs(velocity)*dt;
      for(const axle of [-1,1])for(const side of [-1,1]){
        const along=axle*car.halfW*.65,across=side*car.halfD*.84;
        const x=p.x+c*along+s*across,z=p.z-s*along+c*across;
        const water=puddleAt(x,z);
        if(water<.43)continue;
        const amount=Math.min(10,travel*(water-.35)*(car===controlled?20:14));
        const count=Math.floor(amount+Math.random());
        for(let n=0;n<count;n++){
          const i=next;next=(next+1)%capacity;dirty=true;
          const trail=Math.random(),mist=Math.random()<.32;
          positions[3*i]=x-dx*trail;positions[3*i+1]=p.y+.07;positions[3*i+2]=z-dz*trail;
          const out=side*(1+Math.random()*4)*strength,back=-Math.sign(velocity)*strength*(1+Math.random()*4);
          motion[4*i]=s*out+c*back;motion[4*i+1]=(.75+Math.random()*3.8)*Math.sqrt(strength)*water;
          motion[4*i+2]=c*out-s*back;motion[4*i+3]=time;
          shape[2*i]=mist?.21+Math.random()*.32:.028+Math.random()*.041;
          shape[2*i+1]=.26+strength*.46;
        }
      }
    }
    if(dirty){
      for(const [name] of attributes)geometry.attributes[name].needsUpdate=true;
      expiry=time+.75;
    }
    spray.visible=time<expiry;
  }
  return update;
}
