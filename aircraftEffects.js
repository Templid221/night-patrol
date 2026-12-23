// Shared particle buffers for all five helicopters. No per-frame geometry
// allocation, and expired particles are recycled in place.
export function createImpactEffects(scene){
  function pool(capacity,color,additive){
    const positions=new Float32Array(capacity*3);
    const scales=new Float32Array(capacity),opacity=new Float32Array(capacity);
    const particles=Array.from({length:capacity},()=>({
      position:new THREE.Vector3(),velocity:new THREE.Vector3(),age:0,life:0,size:0
    }));
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('pointScale',new THREE.BufferAttribute(scales,1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('opacity',new THREE.BufferAttribute(opacity,1).setUsage(THREE.DynamicDrawUsage));
    const material=new THREE.ShaderMaterial({
      uniforms:{tint:{value:new THREE.Color(color)}},
      vertexShader:`
        attribute float pointScale;
        attribute float opacity;
        varying float alpha;
        void main(){
          vec4 mv=modelViewMatrix*vec4(position,1.);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(pointScale*650./max(1.,-mv.z),1.,100.);
          alpha=opacity;
        }
      `,
      fragmentShader:`
        uniform vec3 tint;
        varying float alpha;
        void main(){
          float radius=length(gl_PointCoord-.5)*2.;
          float edge=1.-smoothstep(.1,1.,radius);
          if(alpha*edge<.01)discard;
          gl_FragColor=vec4(tint,alpha*edge);
        }
      `,
      transparent:true,depthWrite:false,
      blending:additive?THREE.AdditiveBlending:THREE.NormalBlending
    });
    const points=new THREE.Points(geometry,material);
    points.frustumCulled=false;points.visible=false;scene.add(points);
    let cursor=0;
    return {
      emit(position,count,life,size,speed,upward){
        for(let i=0;i<count;i++){
          const p=particles[cursor++%capacity],angle=Math.random()*Math.PI*2;
          p.position.copy(position);
          p.position.x+=(Math.random()-.5)*.8;p.position.z+=(Math.random()-.5)*.8;
          p.velocity.set(Math.cos(angle)*Math.random()*speed,upward+Math.random()*speed*.65,
            Math.sin(angle)*Math.random()*speed);
          p.age=0;p.life=life*(.7+Math.random()*.55);p.size=size*(.7+Math.random()*.5);
        }
      },
      update(dt){
        let active=0;
        particles.forEach((p,i)=>{
          p.age+=dt;
          if(p.age>=p.life){opacity[i]=0;return;}
          active++;
          p.velocity.y+=dt*(additive?-8:1.3);
          p.velocity.multiplyScalar(Math.exp(-dt*(additive ? 0.45 : 0.7)));
          p.position.addScaledVector(p.velocity,dt);
          p.position.toArray(positions,i*3);
          const progress=p.age/p.life;
          scales[i]=p.size*(additive?1:1+progress*2.5);
          opacity[i]=(1-progress)*(additive?0.95:0.54);
        });
        points.visible=active>0;
        if(active)for(const attribute of Object.values(geometry.attributes))attribute.needsUpdate=true;
      },
      reset(){particles.forEach(p=>p.life=0);points.visible=false;}
    };
  }
  const smoke=pool(150,0x53545b,false),heavySmoke=pool(96,0x292a30,false),fire=pool(96,0xff6322,true),sparks=pool(112,0xffd17a,true);
  return {
    hit(pos){sparks.emit(pos,10,.4,.23,10,0);},
    roadImpact(pos,strength){
      smoke.emit(pos,6+Math.round(strength*18),1.8,1.1+strength,3+strength*4,1.5);
      sparks.emit(pos,12+Math.round(strength*42),.75,.24+strength*.1,8+strength*18,2);
    },
    skid(pos,strength){smoke.emit(pos,2,1.1,.8+strength*.5,2,.6);},
    engineSmoke(pos,strength){
      const heavy=strength>=.63;
      (heavy?heavySmoke:smoke).emit(pos,heavy?3:1,heavy?4.2:2.6,
        .55+strength*1.7,heavy?1.6:.9,heavy?2.2:1.1);
    },
    vehicleFire(pos,intensity){
      fire.emit(pos,Math.max(2,Math.round(6*intensity)),.78,.65+intensity*1.15,1.6,3.2*intensity);
      heavySmoke.emit(pos,2,4.1,1.4+intensity,1.3,2.1);
      sparks.emit(pos,1,.8,.2,3,2);
    },
    trail(pos){smoke.emit(pos,2,3.6,2.3,1.6,1);fire.emit(pos,2,.65,.9,2,.2);},
    explode(pos,water){
      if(water){smoke.emit(pos,24,1.9,2.3,7,5);return;}
      smoke.emit(pos,32,5,3.2,8,4);
      fire.emit(pos,42,1.1,2.9,16,5);
      sparks.emit(pos,65,1.8,.42,26,10);
      fire.emit(pos,8,.25,6,3,0);
    },
    update(dt){
      smoke.update(dt);heavySmoke.update(dt);fire.update(dt);sparks.update(dt);

    },
    reset(){smoke.reset();heavySmoke.reset();fire.reset();sparks.reset();}
  };
}
