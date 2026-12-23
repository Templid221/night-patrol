import {vehicleProfile} from './vehicleProfiles.js';

// A single master output controls all synthesized game audio.
let context, master, volume=0.65, suspended=false;
export function audioOutput(){
  if(!context){
    const AudioContext=window.AudioContext || window.webkitAudioContext;
    if(!AudioContext)return null;
    context=new AudioContext();
    master=context.createGain();
    master.gain.value=suspended?0:volume;
    master.connect(context.destination);
  }
  return {context,master};
}
export function unlockAudio(){
  const audio=audioOutput();
  if(audio?.context.state==='suspended')audio.context.resume().catch(()=>{});
}
function applyVolume(){
  if(master)master.gain.setTargetAtTime(suspended?0:volume,context.currentTime,0.035);
}
export function setVolume(value){volume=Math.max(0,Math.min(1,value));applyVolume();}
export function pauseAudio(value){suspended=value;applyVolume();}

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
      if(!voices)voices=Array.from({length:3},()=>engineVoice({context,master}));
      elapsed+=dt;
      if(elapsed<0.055)return;
      const step=elapsed;elapsed=0;
      const current=active?driving.car:null;
      voices[0].update(current,driving.speed,keys.has('KeyW')?1:0,0.15,step);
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
          entry?0.055*(1-Math.sqrt(entry.distance)/32):0,step);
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
  gain.gain.setValueAtTime(.24*(1-distance/300),t);
  gain.gain.exponentialRampToValueAtTime(.001,t+.8);
  source.connect(filter).connect(gain).connect(master);
  source.start(t);
}
