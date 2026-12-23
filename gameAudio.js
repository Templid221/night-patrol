import {vehicleProfile} from './vehicleProfiles.js';

// A single master output controls all synthesized game audio.
let context,master,worldGain,musicGain,musicSource,musicLoad;
let volume=.65,musicVolume=.45,suspended=false,menuMusic=true;
export function audioOutput(){
  if(!context){
    const AudioContext=window.AudioContext || window.webkitAudioContext;
    if(!AudioContext)return null;
    context=new AudioContext();
    master=context.createGain();
    master.gain.value=volume;master.connect(context.destination);
    worldGain=context.createGain();worldGain.gain.value=suspended?0:1;worldGain.connect(master);
    musicGain=context.createGain();musicGain.gain.value=0;musicGain.connect(master);
  }
  return {context,master,world:worldGain};
}
export function unlockAudio(){
  const audio=audioOutput();
  if(audio?.context.state==='suspended')audio.context.resume().then(updateMusic).catch(()=>{});
  if(audio && !musicLoad){
    musicLoad=fetch('assets/audio/night-patrol-menu.wav').then(r=>{
      if(!r.ok)throw Error('Menu audio unavailable');
      return r.arrayBuffer();
    }).then(bytes=>context.decodeAudioData(bytes)).then(buffer=>{
      musicSource=context.createBufferSource();
      musicSource.buffer=buffer;musicSource.loop=true;
      musicSource.connect(musicGain);musicSource.start();
      updateMusic();
    }).catch(console.warn);
  }
}
function applyVolume(){
  if(master)master.gain.setTargetAtTime(volume,context.currentTime,0.035);
}
export function setVolume(value){volume=Math.max(0,Math.min(1,value));applyVolume();}
export function pauseAudio(value){
  suspended=value;
  if(worldGain)worldGain.gain.setTargetAtTime(value?0:1,context.currentTime,.08);
}
function updateMusic(){
  if(musicGain)musicGain.gain.setTargetAtTime(menuMusic?musicVolume*.55:0,context.currentTime,.35);
}
export function setMenuMusic(value){menuMusic=value;updateMusic();}
export function setMusicVolume(value){musicVolume=Math.max(0,Math.min(1,value));updateMusic();}

// Two harmonics and a resonant exhaust filter per voice. The fundamental is
// the four-stroke firing frequency, so V12, V8 and diesel motors differ.
function engineVoice(audio){
  const {context:ctx,master:output}=audio;
  const bass=ctx.createOscillator(),pulse=ctx.createOscillator();
  const bassGain=ctx.createGain(),pulseGain=ctx.createGain();
  const filter=ctx.createBiquadFilter(),level=ctx.createGain();
  bass.type='triangle';pulse.type='sawtooth';filter.type='lowpass';
  bass.connect(bassGain).connect(filter);
  pulse.connect(pulseGain).connect(filter);
  filter.connect(level).connect(output);
  level.gain.value=0;
  bass.start();pulse.start();
  let rpm=800,previous=null;
  return {
    update(car,speed,load,gain,dt){
      const t=ctx.currentTime;
      level.gain.setTargetAtTime(car?gain:0,t,0.12);
      if(!car){previous=null;return;}
      const profile=vehicleProfile(car.model);
      if(car!==previous){rpm=profile.idle;previous=car;}
      const kmh=Math.abs(speed)*3.6;
      const gearRatio=Math.min(profile.gears-0.001,kmh/(profile.topSpeed/profile.gears));
      const gear=Math.floor(gearRatio);
      const rpmFraction=gear===0?0.89*gearRatio:0.32+0.62*(gearRatio-gear);
      const target=profile.idle+(profile.redline-profile.idle)*Math.min(1,rpmFraction+0.07*load);
      rpm+=(target-rpm)*(1-Math.exp(-dt*7));
      const firing=rpm*profile.cylinders/120;
      bass.frequency.setTargetAtTime(Math.max(28,firing/2),t,0.045);
      pulse.frequency.setTargetAtTime(Math.max(40,firing),t,0.045);
      bassGain.gain.setTargetAtTime(0.56-profile.tone*0.18,t,0.07);
      pulseGain.gain.setTargetAtTime(0.16+profile.tone*0.42,t,0.07);
      filter.frequency.setTargetAtTime(140+profile.tone*1100+rpm*0.13+load*650,t,0.07);
      filter.Q.setTargetAtTime(0.65+profile.tone*0.45,t,0.07);
    }
  };
}
export function createEngineAudio(){
  let voices,elapsed=0;
  return {
    update(dt,driving,cars,position,keys,active){
      if(!context)return;
      if(!voices)voices=Array.from({length:3},()=>engineVoice({context,master:worldGain}));
      elapsed+=dt;
      if(elapsed<0.055)return;
      const step=elapsed;elapsed=0;
      const current=active?driving.car:null;
      const drivingLoad=keys.has('KeyW')?1:0;
      const ownVolume=current?.model==='Batmobile' ? .022 : .044;
      voices[0].update(current,driving.speed,drivingLoad,ownVolume*(.72+.28*drivingLoad),step);
      const nearest=[];
      if(active)for(const car of cars){
        if(car===current || !car.moving || !car.mesh.visible)continue;
        const distance=car.mesh.position.distanceToSquared(position);
        if(distance>32**2)continue;
        nearest.push({car,distance});
      }
      nearest.sort((a,b)=>a.distance-b.distance);
      for(let i=0;i<2;i++){
        const entry=nearest[i];
        voices[i+1].update(entry?.car,entry?.car.actualSpeed||0,0.3,
          entry?0.014*(1-Math.sqrt(entry.distance)/32):0,step);
      }
    }
  };
}

// Short, filtered impact noise shares the existing master volume and pause
// settings. Reuse one noise buffer for helicopter crashes.
let impactNoise;
export function playAircraftCrash(distance,water){
  if(!context || context.state!=='running' || distance>300)return;
  if(!impactNoise){
    impactNoise=context.createBuffer(1,Math.ceil(context.sampleRate*0.85),context.sampleRate);
    const samples=impactNoise.getChannelData(0);
    for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
  }
  const source=context.createBufferSource(),filter=context.createBiquadFilter();
  const gain=context.createGain(),t=context.currentTime;
  source.buffer=impactNoise;filter.type='lowpass';
  filter.frequency.setValueAtTime(water?1000:1700,t);
  filter.frequency.exponentialRampToValueAtTime(water?310:90,t+.7);
  gain.gain.setValueAtTime(.14*(1-distance/300),t);
  gain.gain.exponentialRampToValueAtTime(.001,t+.8);
  source.connect(filter).connect(gain).connect(worldGain);
  source.start(t);
}

function noiseBuffer(duration){
  const buffer=context.createBuffer(1,Math.ceil(context.sampleRate*duration),context.sampleRate);
  const values=buffer.getChannelData(0);
  for(let i=0;i<values.length;i++)values[i]=Math.random()*2-1;
  return buffer;
}
// The city soundscape is synthesized locally from traffic wash, wind,
// muffled crowd noise and occasional distant horns and sirens.
export function createCityAudio(){
  let layers,noise,elapsed=0,nextEvent=3,stepClock=0;
  function layer(type,frequency,q=.7){
    const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    source.buffer=noise;source.loop=true;filter.type=type;filter.frequency.value=frequency;filter.Q.value=q;
    gain.gain.value=0;source.connect(filter).connect(gain).connect(worldGain);
    source.start(0,Math.random()*noise.duration);
    return gain.gain;
  }
  function tone(kind,strength){
    const t=context.currentTime,osc=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain();
    osc.type=kind==='horn'?'triangle':'sine';
    filter.type='lowpass';filter.frequency.value=1300;
    const duration=kind==='horn'?.48:2.3;
    osc.frequency.setValueAtTime(kind==='horn'?390:520,t);
    if(kind==='siren'){
      for(let i=1;i<=5;i++)osc.frequency.linearRampToValueAtTime(i%2?800:480,t+i*.4);
    }else osc.frequency.linearRampToValueAtTime(365,t+duration);
    gain.gain.setValueAtTime(.001,t);
    gain.gain.linearRampToValueAtTime(strength,t+.08);
    gain.gain.exponentialRampToValueAtTime(.001,t+duration);
    osc.connect(filter).connect(gain).connect(worldGain);osc.start(t);osc.stop(t+duration+.01);
  }
  function footstep(strength){
    const t=context.currentTime,source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    source.buffer=noise;filter.type='lowpass';filter.frequency.value=800;
    gain.gain.setValueAtTime(.035*strength,t);gain.gain.exponentialRampToValueAtTime(.001,t+.11);
    source.connect(filter).connect(gain).connect(worldGain);source.start(t,Math.random()*2);source.stop(t+.12);
  }
  return {update(dt,position,traffic,crowd,walking,active,nearWater){
    if(!context)return;
    if(!layers){
      noise=noiseBuffer(3);
      layers=[layer('lowpass',470),layer('bandpass',850,.6),layer('bandpass',320,.4),layer('lowpass',180)];
    }
    elapsed+=dt;stepClock-=dt;nextEvent-=dt;
    if(elapsed>=.14){
      elapsed=0;
      let nearbyCars=0,people=0;
      if(active){
        for(const car of traffic)if(car.moving && car.mesh.position.distanceToSquared(position)<75**2)nearbyCars++;
        for(const person of crowd)if(person.position.distanceToSquared(position)<28**2)people++;
      }
      const height=Math.max(0,position.y),street=Math.max(.1,1-height/65);
      const crowdLevel=Math.min(1,people/12),trafficLevel=Math.min(1,nearbyCars/12);
      const levels=active?[.055*street*(.35+.65*trafficLevel),.029*street*crowdLevel,
        .022+.035*Math.min(1,height/120),nearWater ? .045 : 0]:[0,0,0,0];
      layers.forEach((gain,i)=>gain.setTargetAtTime(levels[i],context.currentTime,.25));
      if(active && nextEvent<=0){
        nextEvent=5+Math.random()*10;
        if(nearbyCars>2 && height<40)tone(Math.random()<.66?'horn':'siren',.012+trafficLevel*.008);
      }
    }
    if(active && walking>1 && stepClock<=0){
      stepClock=Math.max(.22,.55-walking*.022);footstep(Math.min(1,.4+walking*.05));
    }
  }};
}
export function playVehicleCrash(strength){
  if(!context || context.state!=='running')return;
  if(!impactNoise)impactNoise=noiseBuffer(.85);
  const t=context.currentTime,source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
  source.buffer=impactNoise;filter.type='lowpass';
  filter.frequency.setValueAtTime(1800+strength*1000,t);
  filter.frequency.exponentialRampToValueAtTime(170,t+.3);
  gain.gain.setValueAtTime(.05+.11*strength,t);
  gain.gain.exponentialRampToValueAtTime(.001,t+.39);
  source.connect(filter).connect(gain).connect(worldGain);source.start(t);source.stop(t+.42);
}

let nextSkidSound=0;
export function playTireSkid(strength){
  if(!context || context.state!=='running' || context.currentTime<nextSkidSound)return;
  if(!impactNoise)impactNoise=noiseBuffer(.85);
  const t=context.currentTime;nextSkidSound=t+.26;
  const source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
  source.buffer=impactNoise;filter.type='bandpass';filter.frequency.value=2200;filter.Q.value=2;
  gain.gain.setValueAtTime(.035*strength,t);gain.gain.exponentialRampToValueAtTime(.001,t+.24);
  source.connect(filter).connect(gain).connect(worldGain);source.start(t);source.stop(t+.26);
}
