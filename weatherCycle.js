import {audioOutput} from './gameAudio.js';

const range=(min,max)=>min+Math.random()*(max-min);
const {smoothstep,lerp}=THREE.MathUtils;

// A shuffled forecast visits every condition before drawing another set.
// Clouds lead the rain on arrival and linger after the last drops.
const clear={cloud:0,rain:0},drizzle={cloud:.72,rain:.28},storm={cloud:1,rain:1};
function forecast(){
  let bag=[];
  function draw(previous){
    if(!bag.length)bag=[clear,drizzle,storm];
    let index=Math.floor(Math.random()*bag.length);
    if(bag[index]===previous)index=(index+1)%bag.length;
    return bag.splice(index,1)[0];
  }
  const duration=state=>state===clear?range(90,145):range(55,105);
  let from=draw(),to=from,hold=duration(from),fade=0,age=0;
  const state={...from,wet:Math.sqrt(from.rain)};
  return dt=>{
    if(hold>0)hold-=dt;
    else{
      if(!fade){
        to=draw(from);fade=range(24,42);age=0;
      }
      age+=dt;
      const arriving=to.rain>from.rain,t=age/fade;
      state.cloud=lerp(from.cloud,to.cloud,arriving?smoothstep(t,0,.8):smoothstep(t,.2,1));
      state.rain=lerp(from.rain,to.rain,arriving?smoothstep(t,.2,1):smoothstep(t,0,.8));
      if(age>=fade){from=to;hold=duration(from);fade=0;}
    }
    const target=Math.sqrt(state.rain);
    state.wet+=THREE.MathUtils.clamp(target-state.wet,-dt/85,dt*(.012+.04*state.rain));
    return state;
  };
}

// Reuse one ribbon mesh. Shorter, thinner branches split from the main channel.
function lightning(scene){
  const steps=78,branchSteps=10,spacing=6;
  const segments=steps+Math.ceil(steps/spacing)*branchSteps;
  const data=new Float32Array(segments*18),geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(data,3));
  const bolt=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    color:0xd9edff,side:THREE.DoubleSide,fog:false,transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,toneMapped:false
  }));
  bolt.visible=false;bolt.frustumCulled=false;scene.add(bolt);
  let cursor=0;
  function channel(x,y,steps,drift,width){
    for(let i=0;i<steps;i++){
      const u=x+drift+range(-8,8),v=y-range(6,12);
      data.set([x-width,y,0,x+width,y,0,u-width,v,0,u-width,v,0,x+width,y,0,u+width,v,0],cursor);
      cursor+=18;
      if(width>.4&&i%spacing===3)channel(x,y,branchSteps,Math.random()<.5?-7:7,.24);
      x=u;y=v;
    }
  }
  const heading=new THREE.Vector3();
  let age=1,wait=range(4,10),echo=0,delay=0,pan=0,distance=0;
  return (dt,camera,rain,audio)=>{
    age+=dt;
    if(delay>0){
      delay-=dt;
      if(delay<=0)audio?.thunder(distance,pan);
    }
    if(rain>.76&&(wait-=dt)<=0){
      camera.getWorldDirection(heading);
      const offset=range(-1.12,1.12),angle=Math.atan2(heading.x,heading.z)+offset;
      distance=range(360,980);
      bolt.position.set(camera.position.x+distance*Math.sin(angle),0,camera.position.z+distance*Math.cos(angle));
      bolt.rotation.y=angle;
      cursor=0;
      channel(0,Math.max(480,camera.position.y+240),steps,range(-1.6,1.6),.58);
      geometry.setDrawRange(0,cursor/3);geometry.attributes.position.needsUpdate=true;
      age=0;wait=range(8,21);echo=Math.random()<.55?range(.22,.36):0;
      pan=-Math.sin(offset);delay=distance/343;
    }
    if(age>1)return 0;
    const afterglow=echo && age>=echo ? .52*Math.exp(-(age-echo)*12) : 0;
    const flash=(Math.exp(-age*9)+afterglow)*(1-distance/1600);
    bolt.visible=flash>.045;
    bolt.material.opacity=Math.min(1,flash*2.8);
    return flash;
  };
}

// Filtered rain hiss, a sharp crack, then overlapping low rolls. All voices
// run through the game's world bus for pause and master volume control.
function weatherAudio(){
  const output=audioOutput();
  if(!output)return;
  const {context:ctx,world}=output;
  const noise=ctx.createBuffer(1,ctx.sampleRate*4,ctx.sampleRate),samples=noise.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=range(-1,1);
  function voice(type,hz,out){
    const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),gain=ctx.createGain();
    source.buffer=noise;source.loop=true;filter.type=type;filter.frequency.value=hz;
    gain.gain.value=0;source.connect(filter).connect(gain).connect(out);
    source.start(ctx.currentTime,range(0,3));
    return {source,gain:gain.gain};
  }
  const hiss=voice('bandpass',3200,world),wind=voice('lowpass',370,world);
  let level=0;
  return {
    rain(value){
      if(value===level)return;
      level=value;
      hiss.gain.setTargetAtTime(.065*value,ctx.currentTime,.32);
      wind.gain.setTargetAtTime(.19*value*value,ctx.currentTime,.5);
    },
    thunder(distance,pan){
      const near=1-distance/1250,t=ctx.currentTime;
      const direction=ctx.createStereoPanner();direction.pan.value=pan*.65;direction.connect(world);
      for(let i=0;i<5;i++){
        const start=t+i*range(.27,.48),end=start+(i?range(2.2,4.1):.65);
        const {source,gain}=voice('lowpass',i?range(95,205):450+near*1750,direction);
        gain.setValueAtTime(0,start);
        gain.linearRampToValueAtTime((i ? .83/i : .42)*(.45+near),start+(i ? .22 : .012));
        gain.exponentialRampToValueAtTime(.0001,end);
        source.stop(end);
      }
    }
  };
}

export function createWeather(scene,{sky,moonLight,reflection}){
  const advance=forecast(),strike=lightning(scene);
  const fogColor=scene.fog.color.clone(),litFog=new THREE.Color(0x7186a3);
  const clouds={value:0},glow={value:0};
  sky.material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{clouds,glow});
    shader.fragmentShader='uniform float clouds,glow;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float horizon=pow(1.-abs(vUv.y*2.-1.),6.);
      vec3 clearSky=mix(vec3(.001,.003,.009),vec3(.012,.025,.057),horizon);
      diffuseColor.rgb=mix(clearSky,diffuseColor.rgb,clouds);
      diffuseColor.rgb+=glow*vec3(.17,.23,.34)*(.45+diffuseColor.b*18.);
    `);
  };
  let audio;
  return (dt,camera,active)=>{
    const {rain,wet,cloud}=advance(dt);
    if(active&&!audio)audio=weatherAudio();
    audio?.rain(active?rain:0);
    const flash=strike(dt,camera,rain,active?audio:null);
    clouds.value=cloud;glow.value=flash;
    sky.children[0].material.opacity=1-smoothstep(cloud,.12,.94);
    scene.fog.density=.00046+.00032*cloud+.00036*rain;
    scene.fog.color.copy(fogColor).lerp(litFog,flash*.6);
    moonLight.intensity=1.87-.53*cloud+flash*4;
    scene.userData.rainIntensity=reflection.rainRate.value=rain;
    reflection.wetness.value=wet;
  };
}
