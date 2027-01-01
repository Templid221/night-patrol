// Sweep the falling segment so fast drops hit the first surface they cross.
// Ordinary ground and mainland asphalt are both at y=0.
export function surfaceHit(from,to,boxes,hit){
  if(to.y>=from.y)return false;
  let first=Infinity;
  for(const box of boxes){
    if(box.max.y<to.y || box.min.y>from.y)continue;
    let y=box.bridgeDeck?box.surfaceY(to.x,to.z):box.max.y;
    if(y===null || y>from.y || y<to.y)continue;
    const t=(from.y-y)/(from.y-to.y);
    if(t>=first)continue;
    const x=from.x+(to.x-from.x)*t,z=from.z+(to.z-from.z)*t;
    if(x<box.min.x || x>box.max.x || z<box.min.z || z>box.max.z)continue;
    if(box.bridgeDeck){
      y=box.surfaceY(x,z);
      if(y===null)continue;
    }
    first=t;
    hit.set(x,y,z);
  }
  return first!==Infinity;
}

export const maxImpacts=64;
export const splashCapacity=20*maxImpacts;

export function createFabricImpacts(scene,puddleAt){
  // One batch for all rings. The short-lived splash beads share the
  // original fabric point buffer, but never generate secondary impacts.
  const geo=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      varying vec2 patchUV;
      varying float age;
      void main(){
        patchUV=uv*2.-1.;
        age=instanceMatrix[1][1];
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 patchUV;
      varying float age;
      void main(){
        float d=length(patchUV);
        float front=.08+.84*age*(1.55-.55*age);
        float width=max(.026,fwidth(d));
        float rim=1.-smoothstep(0.,width,abs(d-front));
        float echo=1.-smoothstep(0.,width,abs(d-front*.67));
        float trough=1.-smoothstep(0.,width,abs(d-front+width));
        float shine=rim+.48*echo;
        gl_FragColor=vec4(mix(vec3(.025,.08,.14),vec3(.67,.87,1.),min(1.,shine)),
          (.68*shine+.32*trough)*(1.-age)*(1.-smoothstep(.94,1.,d)));
      }`
  });
  material.extensions.derivatives=true;
  const rings=new THREE.InstancedMesh(geo,material,maxImpacts);
  rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  rings.name='Fabric ripples';
  rings.visible=false;rings.frustumCulled=false;rings.renderOrder=6;
  scene.add(rings);
  const matrix=new THREE.Matrix4();
  const pool=Array.from({length:maxImpacts},()=>({point:new THREE.Vector3(),age:1,duration:0}));
  let cursor=0,remaining=0;
  function reset(){
    remaining=0;rings.visible=false;
    for(const h of pool)h.age=1;
  }
  function add(point,speed,step=0){
    const h=pool[cursor];
    cursor=(cursor+1)%maxImpacts;
    h.point.copy(point);
    h.age=0;
    h.seed=Math.random()*Math.PI*2;
    h.step=step;
    h.force=Math.min(1,speed/6);
    h.water=point.y===0?puddleAt(point.x,point.z):0;
    h.duration=h.water>=.43 ? .65+.12*step : .22;
    remaining=Math.max(remaining,h.duration);
  }
  function draw(dt,positions,motion,count){
    if(!remaining)return count;
    remaining=0;
    let n=0;
    for(const h of pool){
      const t=h.age;
      if(t>=h.duration)continue;
      h.age+=dt;
      remaining=Math.max(remaining,h.duration-t);
      const {x,y,z}=h.point;
      if(h.water>=.43){
        const size=.52+.38*h.water+.7*h.step;
        // The plane has no local height, so Y scale carries normalized age.
        matrix.makeScale(size,t/h.duration,size).setPosition(x,y+.017,z);
        rings.setMatrixAt(n++,matrix);
      }
      const duration=.22+.15*h.step;
      if(t>=duration)continue;
      const beads=4+Math.round(8*h.step);
      for(let i=0;i<beads;i++){
        const a=h.seed+i*2.4;
        const radius=t*(.35+.38*h.force+.09*(i%4)+.75*h.step);
        const height=t*(.86+.48*h.force+.14*(i%3)+.93*h.step-7.5*t);
        if(height<=0)continue;
        const dx=Math.cos(a),dz=Math.sin(a);
        positions.setXYZ(count,x+radius*dx,y+height+.012,z+radius*dz);
        motion.setXYZW(count++,dx,height/t-7.5*t,dz,.88*(1-t/duration));
      }
    }
    rings.count=n;rings.visible=n>0;
    if(n)rings.instanceMatrix.needsUpdate=true;
    return count;
  }
  return {reset,add,draw,get active(){return remaining>0;}};
}
