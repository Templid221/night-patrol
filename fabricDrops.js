import {createFabricImpacts,surfaceHit,splashCapacity} from './fabricImpacts.js?v=126';
// Bind-space tips of the scalloped cape, from the center out.
const tips=[[0,.637,-1.353],[.262,.610,-1.339],[.521,.607,-1.340],[.768,.613,-1.346]];
const {smoothstep,lerp}=THREE.MathUtils;
const random=Math.random;

// Sample only the emitting tip. The cape bends in the vertex shader before
// skinning, so follow the same wind, stride, wet weight and flight offsets.
function capeTip(b,p){
  const i=Math.floor(random()*7)-3;
  const [width,y,z]=tips[Math.abs(i)],x=width*Math.sign(i);
  const w=b.wind.value,r=b.capeRun.value,a=b.capeAir.value,wet=b.soak.value;
  const hem=smoothstep(1.82-y,0,1.52),span=smoothstep(width,0,.78);
  const trail=Math.min(1,(-z-.29)/1.06);
  const phase=w.x-5*hem+2.4*x;
  const gust=(Math.sin(phase)+.38*Math.sin(phase*2.3+x*4))*(1-.42*wet);
  const ripple=r.x*Math.sin(r.z-4.2*hem+1.5*x);
  const folds=r.x*Math.sin(11*x+1.4*ripple-2*hem);
  const flutter=a.x*Math.sin(a.w-6*trail+3.5*x);
  const billow=.22*a.y+.085*flutter+.26*a.z*x;
  const weight=hem*(1-.38*wet);
  const dx=.085*Math.sin(phase*.6)+x*w.y*.42+r.y*hem+.085*ripple-.28*r.x*x;
  const dy=.115+.38*w.y+(.085+.095*w.y)*gust+.22*r.y*hem*x+.09*ripple+.065*folds-r.x*(.08*gust+.16*span)+billow;
  const dz=.1+.42*w.y+.11*gust+.09*r.x+.04*folds+.055*ripple-.06*r.x*gust+.19*a.x+.06*flutter;
  p.set(x+weight*dx,y+weight*dy,z-weight*dz);
  if(w.z>0){
    p.x=lerp(p.x,x*(2.5+1.35*trail),w.z);
    p.y=lerp(p.y,1.7-2.6*trail+span*trail*1.36+(y-.66)*.36+.24*trail**5*Math.abs(Math.sin(x*18))+.08*trail*flutter,w.z);
    p.z=lerp(p.z,-.33-.48*trail+.24*span+.09*gust*trail+trail*(wet*(.13+.09*span)-(.42+span)*billow),w.z);
  }
  p.x+=lerp(hem*hem,trail,w.z)*(a.z+.055*flutter);
  // Lower cape vertices are weighted to the pelvis and chest.
  const hip=Math.hypot(x,y-.92,z)+.035,chest=Math.hypot(x,y-1.2,z)+.035;
  scratch.copy(p).sub(bChest).applyMatrix4(b.chest.matrixWorld);
  p.sub(bHip).applyMatrix4(b.hips.matrixWorld).lerp(scratch,hip**3/(hip**3+chest**3));
}
const scratch=new THREE.Vector3(),bHip=new THREE.Vector3(0,1,0),bChest=new THREE.Vector3(0,1.2,0);

export function createFabricDrops(scene,puddleAt){
  const impacts=createFabricImpacts(scene,puddleAt);
  const from=new THREE.Vector3(),hit=new THREE.Vector3();
  const capacity=128,geo=new THREE.BufferGeometry();
  function buffer(name,n){
    const attr=new THREE.BufferAttribute(new Float32Array((capacity+splashCapacity)*n),n);
    geo.setAttribute(name,attr.setUsage(THREE.DynamicDrawUsage));
    return attr;
  }
  const positions=buffer('position',3),motion=buffer('motion',4);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    vertexShader:`
      attribute vec4 motion;
      varying vec2 axis;
      varying float opacity;
      void main(){
        vec4 view=modelViewMatrix*vec4(position,1.);
        vec2 speed=(mat3(viewMatrix)*motion.xyz).xy;
        axis=length(speed)>.001?normalize(speed):vec2(0.,1.);
        opacity=motion.w;
        gl_Position=projectionMatrix*view;
        gl_PointSize=clamp((32.+min(32.,length(speed)))/max(.5,-view.z),4.,15.);
      }`,
    fragmentShader:`
      varying vec2 axis;
      varying float opacity;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        p.y=-p.y;
        float d=length(vec2(dot(p,axis),2.5*dot(p,vec2(-axis.y,axis.x))));
        gl_FragColor=vec4(mix(vec3(.96,1.,1.),vec3(.38,.72,1.),min(1.,d)),
          opacity*(1.-smoothstep(.18,1.,d)));
      }`
  });
  const drops=new THREE.Points(geo,material);
  drops.name='Fabric droplets';
  drops.visible=false;drops.frustumCulled=false;drops.renderOrder=7;
  scene.add(drops);
  const pool=Array.from({length:capacity},()=>({p:new THREE.Vector3(),v:new THREE.Vector3()}));
  let count=0,credit=0,previous=null,action='';
  function update(dt,b,velocity,grounded,jumping,pulling,boxes){
    if(b!==previous){
      impacts.reset();count=credit=0;action='';previous=b;drops.visible=false;
    }
    if(!b)return;
    const wet=smoothstep(b.soak.value,.35,.94);
    const next=pulling?'pull':jumping?'jump':grounded&&Math.hypot(velocity.x,velocity.z)>8?'run':'';
    const burst=next!==action?(next==='pull'?32:next==='jump'?26:next==='run'?12:0):0;
    action=next;
    const rate=next==='pull'?172:next==='jump'?56:next==='run'?72:13;
    credit=wet?Math.min(capacity,credit+wet*(burst+rate*dt)):0;
    if(!count && !impacts.active && credit<1)return;
    for(let i=count-1;i>=0;i--){
      const d=pool[i];
      d.v.multiplyScalar(Math.exp(-dt*2.6));
      d.v.y-=13*dt;
      from.copy(d.p);
      d.p.addScaledVector(d.v,dt);
      d.life-=dt;
      const landed=surfaceHit(from,d.p,boxes,hit);
      if(landed)impacts.add(hit,-d.v.y);
      if(d.life<=0 || landed){
        pool[i]=pool[--count];pool[count]=d;
      }
    }
    if(credit>=1){
      if(b.pelvis){
        b.leftHem.updateWorldMatrix(true,false);
        b.rightHem.updateWorldMatrix(true,false);
      }else b.chest.updateWorldMatrix(true,false);
      const amount=Math.floor(credit);
      credit-=amount;
      for(let i=0;i<amount && count<capacity;i++){
        const d=pool[count++];
        if(b.pelvis){
          const side=random()<.5?-1:1;
          d.p.set(side*(random()*.18-.09),-.33,-.085).applyMatrix4((side<0?b.leftHem:b.rightHem).matrixWorld);
        }else capeTip(b,d.p);
        const spread=pulling?10:next?4.8:.24;
        d.v.copy(velocity).multiplyScalar(pulling ? .79+random()*.2 : next ? .55+random()*.37 : .18);
        d.v.x+=(random()-.5)*spread;
        d.v.z+=(random()-.5)*spread;
        d.v.y+=next?random()*3-1:-.35;
        d.life=next ? .24+random()*.25 : .65;
      }
    }
    for(let i=0;i<count;i++){
      const {p,v,life}=pool[i];
      positions.setXYZ(i,p.x,p.y,p.z);
      motion.setXYZW(i,v.x,v.y,v.z,Math.min(.92,life*6));
    }
    const total=impacts.draw(dt,positions,motion,count);
    geo.setDrawRange(0,total);
    if(total){
      positions.updateRange.count=total*3;
      motion.updateRange.count=total*4;
      positions.needsUpdate=motion.needsUpdate=true;
    }
    drops.visible=total>0;
  }
  return {update,impact:impacts.add};
}
