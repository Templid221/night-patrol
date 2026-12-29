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
  if(audio&&!impactNoise)impactNoise=noiseBuffer(.85);
  if(audio){loadHackSounds();loadCrimeSounds();loadFlightSounds();loadTurnSignal();}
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

// Below half a km/h the speedometer reads zero.
function engineMotion(speed){
  const pace=Math.min(1,Math.max(0,(Math.abs(speed)*3.6-.5)/64.5));
  return pace*(2-pace);
}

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
  let rpm=800,previous=null,audible=false;
  return {
    update(car,speed,load,gain,dt){
      const t=ctx.currentTime;
      const volume=car?gain*engineMotion(speed):0;
      if(volume>0){
        level.gain.cancelScheduledValues(t);
        level.gain.setTargetAtTime(volume,t,.065);
        audible=true;
      }else if(audible){
        level.gain.setTargetAtTime(0,t,.018);
        level.gain.setValueAtTime(0,t+.075);
        audible=false;
      }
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
      const throttle=Number(keys.has('KeyW'))-Number(keys.has('KeyS'));
      const drivingLoad=throttle*driving.speed>0?1:0;
      const ownVolume=current?.model==='Batmobile' ? .022 : .044;
      voices[0].update(current,driving.speed,drivingLoad,ownVolume*(.72+.28*drivingLoad),step);
      const nearest=[];
      if(active)for(const car of cars){
        if(car===current || !car.moving || !engineMotion(car.actualSpeed||0) || !car.mesh.visible)continue;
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
// Area gains crossfade as the player moves through Gotham. Bird density
// and traffic events vary independently, so parks stay quiet at night.
const ambienceProfiles={
  'Clocktower District':{traffic:1,crowd:1,wind:.7,birds:.14,horns:1,industrial:0},
  'Old Gotham':{traffic:.83,crowd:.78,wind:.75,birds:.3,horns:.7,industrial:0},
  'Northpoint':{traffic:.72,crowd:.7,wind:.85,birds:.5,horns:.6,industrial:0},
  'The Narrows':{traffic:.67,crowd:.6,wind:.75,birds:.42,horns:.55,industrial:0},
  'Diamond District':{traffic:.9,crowd:.9,wind:.8,birds:.25,horns:.85,industrial:0},
  'Robinson Park':{traffic:.18,crowd:.65,wind:.55,birds:1,horns:.1,industrial:0},
  'East End':{traffic:1,crowd:.84,wind:.85,birds:.25,horns:1,industrial:.13},
  'West Coventry':{traffic:.56,crowd:.6,wind:.7,birds:.68,horns:.45,industrial:0},
  'Bristol Heights':{traffic:.37,crowd:.46,wind:.7,birds:.92,horns:.25,industrial:0},
  'South Docks':{traffic:.58,crowd:.38,wind:.8,birds:.65,horns:.45,industrial:1,gulls:true},
  'Tricorner River':{traffic:.33,crowd:.1,wind:.85,birds:.45,horns:.15,industrial:.1,gulls:true},
  'Blackgate Ocean':{traffic:.05,crowd:.02,wind:.85,birds:.35,horns:0,industrial:0,gulls:true}
};
export function cityAmbienceProfile(area){
  return ambienceProfiles[area]||(area?.includes('Bridge')||area?.includes('Viaduct')?
    ambienceProfiles['Tricorner River']:ambienceProfiles['Old Gotham']);
}

// The city soundscape is synthesized locally from traffic wash, wind,
// muffled crowd noise and occasional distant horns and sirens.
export function createCityAudio(){
  let layers,noise,elapsed=0,nextEvent=3,stepClock=0,birdClock=3,lastArea=null;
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
  function bird(strength,gull){
    // Short pitch sweeps with soft attacks and decay resemble sparrows
    // inland and the lower, raspier calls of gulls by the water.
    const t=context.currentTime,pan=typeof context.createStereoPanner==='function'?context.createStereoPanner():null;
    if(pan){pan.pan.value=(Math.random()-.5)*1.45;pan.connect(worldGain);}
    const count=gull?2:2+Math.floor(Math.random()*3);
    for(let i=0;i<count;i++){
      const start=t+i*(gull?.34:.14)+Math.random()*.035;
      const duration=gull?.27:.095+Math.random()*.075;
      const pitch=gull?740+Math.random()*260:2200+Math.random()*1150;
      const voice=context.createOscillator(),gain=context.createGain();
      voice.type='sine';
      voice.frequency.setValueAtTime(pitch*.78,start);
      voice.frequency.exponentialRampToValueAtTime(pitch*1.2,start+duration*.32);
      voice.frequency.exponentialRampToValueAtTime(pitch*.87,start+duration);
      gain.gain.setValueAtTime(.0001,start);
      gain.gain.exponentialRampToValueAtTime(Math.max(.0002,strength*(.65+Math.random()*.35)),start+duration*.22);
      gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
      voice.connect(gain).connect(pan||worldGain);voice.start(start);voice.stop(start+duration+.02);
      if(pan && i===count-1)voice.onended=()=>pan.disconnect();
    }
  }
  function footstep(strength){
    const t=context.currentTime,source=context.createBufferSource(),filter=context.createBiquadFilter(),gain=context.createGain();
    source.buffer=noise;filter.type='lowpass';filter.frequency.value=800;
    gain.gain.setValueAtTime(.035*strength,t);gain.gain.exponentialRampToValueAtTime(.001,t+.11);
    source.connect(filter).connect(gain).connect(worldGain);source.start(t,Math.random()*2);source.stop(t+.12);
  }
  return {update(dt,position,traffic,crowd,walking,active,waterProximity=0,area){
    if(!context)return;
    if(!layers){
      noise=noiseBuffer(3);
      layers=[layer('lowpass',470),layer('bandpass',850,.6),layer('bandpass',320,.4),layer('lowpass',180),layer('lowpass',92,.5)];
    }
    elapsed+=dt;stepClock-=dt;nextEvent-=dt;
    const profile=cityAmbienceProfile(area);
    if(area!==lastArea){birdClock=Math.min(birdClock,2.5+Math.random()*2);lastArea=area;}
    if(active)birdClock-=dt;
    if(elapsed>=.14){
      elapsed=0;
      let nearbyCars=0,trafficMotion=0,people=0;
      if(active){
        for(const car of traffic){
          if(!car.moving || car.mesh.position.distanceToSquared(position)>=75**2)continue;
          const motion=engineMotion(car.actualSpeed||0);
          if(motion>0){nearbyCars++;trafficMotion+=motion;}
        }
        for(const person of crowd)if(person.position.distanceToSquared(position)<28**2)people++;
      }
      const height=Math.max(0,position.y),street=Math.max(.1,1-height/65);
      const crowdLevel=Math.min(1,people/12),trafficLevel=Math.min(1,trafficMotion/12);
      const nearWater=Math.max(0,Math.min(1,Number(waterProximity)||0));
      const levels=active?[
        .047*street*trafficLevel*profile.traffic,
        .024*street*crowdLevel*profile.crowd,
        (.008+.013*Math.min(1,height/120))*profile.wind,
        .010*nearWater*Math.max(.08,1-height/45),
        .019*street*profile.industrial
      ]:[0,0,0,0,0];
      layers.forEach((gain,i)=>gain.setTargetAtTime(levels[i],context.currentTime,.65));
      if(active && nextEvent<=0){
        nextEvent=5+Math.random()*10;
        if(nearbyCars>2 && height<40 && Math.random()<profile.horns)tone(Math.random()<.66?'horn':'siren',(.009+trafficLevel*.006)*profile.horns);
      }
    }
    if(active && birdClock<=0){
      birdClock=(4+Math.random()*6)/Math.max(.12,profile.birds);
      if(position.y<55 && profile.birds>0.1){
        const distanceFactor=1-Math.min(1,Math.max(0,position.y)/70);
        bird((.004+.007*profile.birds)*distanceFactor,Boolean(profile.gulls));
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

// The seven isolated Sound-generated cues share one small decoded audio
// buffer and the same master/pause routing as the rest of the city audio.
let hackBuffer,hackLoad;
const hackCues={connect:[0,.65],key:[.68,.36],error:[1.07,.55],success:[1.65,.61],
  hint:[2.29,1.06],scan:[3.38,.23],disconnect:[3.64,.69]};
function loadHackSounds(){
  if(!context||hackLoad)return;
  hackLoad=fetch('assets/audio/hacking-cues.wav').then(response=>{
    if(!response.ok)throw Error('Hacking effects unavailable');
    return response.arrayBuffer();
  }).then(bytes=>context.decodeAudioData(bytes)).then(buffer=>{hackBuffer=buffer;}).catch(console.warn);
}
export function playHackSound(event,joker=false){
  if(!context||context.state!=='running'||suspended)return;
  const cue=hackCues[event];
  if(!hackBuffer){loadHackSounds();return;}
  if(!cue)return;
  const source=context.createBufferSource(),gain=context.createGain();
  source.buffer=hackBuffer;source.playbackRate.value=joker?1.10:1;
  gain.gain.value=event==='scan' ? .16 : .24;
  source.connect(gain).connect(worldGain);
  source.onended=()=>{source.disconnect();gain.disconnect();};
  source.start(context.currentTime,cue[0],cue[1]);
}

// Generated action samples and sirens are decoded once, and all cues use
// the existing volume/pause buses. The sample table is in buffer seconds.
let crimeBuffer,sirenBuffer,crimeLoad;
const crimeCues={"gun":[0.0,1.35],"sniper":[1.38,1.89],"metal":[3.3,0.47],"doom":[3.8,1.44],"fall":[5.27,1.0],"crash":[6.3,1.4],"cuff":[7.73,1.5],"rescue":[9.26,0.44],"pickup":[9.73,1.11],"drop":[10.87,0.91],"valve":[11.81,1.69],"switch":[13.53,1.1],"punch":[14.66,0.67],"complete":[15.36,2.0],"smoke":[17.39,1.2]};
const sirenLoops={police:[0,6],fire:[6.03,12.03],air:[12.06,18.06]};
function loadCrimeSounds(){
  if(!context||crimeLoad)return;
  const decode=path=>fetch(path).then(response=>{
    if(!response.ok)throw Error('Action audio unavailable');return response.arrayBuffer();
  }).then(bytes=>context.decodeAudioData(bytes));
  crimeLoad=Promise.all([decode('assets/audio/crime-cues.wav').then(b=>{crimeBuffer=b;}),
    decode('assets/audio/emergency-sirens.wav').then(b=>{sirenBuffer=b;})]).catch(console.warn);
}
export function playCrimeSound(event,strength=1){
  if(!context||context.state!=='running'||suspended)return;
  if(!crimeBuffer){loadCrimeSounds();return;}
  const cue=crimeCues[event];if(!cue||strength<=0)return;
  const source=context.createBufferSource(),gain=context.createGain();
  source.buffer=crimeBuffer;gain.gain.value=Math.min(1,strength)*(event==='doom' ? .38 : event==='crash' ? .4 : .23);
  source.connect(gain).connect(worldGain);source.onended=()=>{source.disconnect();gain.disconnect();};
  source.start(context.currentTime,cue[0],cue[1]);
}
export function createSirenAudio(){
  let voices=null,elapsed=0;const levels={police:0,fire:0,air:0};
  function init(){
    if(!sirenBuffer)return false;
    voices={};for(const [type,[start,end]] of Object.entries(sirenLoops)){
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=sirenBuffer;source.loop=true;source.loopStart=start;source.loopEnd=end;gain.gain.value=0;
      source.connect(gain).connect(worldGain);source.start(context.currentTime,start);voices[type]=gain.gain;
    }
    return true;
  }
  function update(dt,player,fleet,aircraft,driven,active){
    if(!context||context.state!=='running')return;
    if(!voices&&!init())return;
    elapsed+=dt;if(elapsed<.09&&active)return;elapsed=0;
    levels.police=levels.fire=levels.air=0;
    if(active){
      for(const car of fleet){
        if(!car.siren||!car.mesh.visible||car.emergency==='wreck')continue;
        const type=car.emergency==='police'?'police':'fire';
        const distance=car===driven?0:car.mesh.position.distanceTo(player);
        levels[type]=Math.max(levels[type],Math.max(0,1-distance/155)**2);
      }
      if(driven?.siren){const type=driven.emergency==='police'?'police':'fire';levels[type]=1;}
      for(const unit of aircraft)if(unit.engaged&&!unit.friendly&&unit.state==='patrol')levels.air=Math.max(levels.air,Math.max(0,1-unit.mesh.position.distanceTo(player)/170)**2);
    }
    for(const type of Object.keys(voices))voices[type].setTargetAtTime(levels[type]*(type==='air' ? .09 : .19),context.currentTime,.18);
  }
  return {update};
}

// Recorded rotor and aircraft/action cues share the game's world audio bus.
let flightBuffer,flightLoad;
const flightCues={"takeoff":[7.13,2.38],"touchdown":[9.54,3.1],"gun":[12.67,0.91],"flip":[13.61,1.24],"landJump":[14.88,1.02],"warning":[15.93,1.05],"grapple":[17.04, 0.31],"latch":[17.38, 0.63],"collision":[18.04, 0.64],"pickup":[18.71, 3.0]};
const rotorLoop=[0,7.1];
function loadFlightSounds(){
  if(!context||flightLoad)return;
  flightLoad=fetch('assets/audio/helicopter-flight.wav?v=52').then(response=>{
    if(!response.ok)throw Error('Flight audio unavailable');return response.arrayBuffer();
  }).then(bytes=>context.decodeAudioData(bytes)).then(buffer=>{flightBuffer=buffer;}).catch(console.warn);
}
export function playFlightSound(event,strength=1){
  if(!context||context.state!=='running'||suspended)return;
  if(!flightBuffer){loadFlightSounds();return;}
  const cue=flightCues[event];if(!cue)return;
  const source=context.createBufferSource(),gain=context.createGain();source.buffer=flightBuffer;
  gain.gain.value=Math.min(1,strength)*(event==='gun' ? .3 : event==='flip' ? .23 : .27);
  source.connect(gain).connect(worldGain);source.onended=()=>{source.disconnect();gain.disconnect();};
  source.start(context.currentTime,cue[0],cue[1]);
}
export function createHelicopterAudio(){
  let source,gain,elapsed=0,audible=false;
  function update(dt,player,aircraft,pilot,active){
    if(!context||context.state!=='running'||!flightBuffer)return;
    if(!source){source=context.createBufferSource();gain=context.createGain();source.buffer=flightBuffer;source.loop=true;source.loopStart=rotorLoop[0];source.loopEnd=rotorLoop[1];gain.gain.value=0;source.connect(gain).connect(worldGain);source.start(context.currentTime,rotorLoop[0]);}
    elapsed+=dt;if(active&&elapsed<.09)return;elapsed=0;
    let volume=0,rotorRate=0;
    if(active)for(const unit of aircraft){
      if(!unit.mesh.visible||unit.state==='wreck')continue;
      const rpm=unit.rotorSpeed??(unit.state==='falling'?9:34);
      if(rpm<=0)continue;
      const distance=unit===pilot?0:unit.mesh.position.distanceTo(player);
      const proximity=Math.max(0,1-distance/200)**2;
      if(proximity===0)continue;
      const spool=Math.min(1,rpm/34);
      const speed=unit.velocity?.length()||0;
      const motion=THREE.MathUtils.smoothstep(speed,1,24);
      const loudness=proximity*spool**1.5*(unit===pilot?.13:.19)*(.42+.58*motion);
      if(loudness>volume){volume=loudness;rotorRate=spool;}
    }
    const now=context.currentTime;
    source.playbackRate.setTargetAtTime(.56+.44*rotorRate,now,.18);
    if(volume>0||audible){
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(volume,now,volume>0 ? .17 : .035);
      if(volume===0)gain.gain.setValueAtTime(0,now+.14);
      audible=volume>0;
    }
  }
  return {update};
}


// A short recorded dashboard relay click, synchronized to the player's lamps.
let signalBuffer,signalLoad;
function loadTurnSignal(){
  if(!context||signalLoad)return;
  signalLoad=fetch('assets/audio/turn-signal.wav').then(response=>{
    if(!response.ok)throw Error('Turn signal audio unavailable');
    return response.arrayBuffer();
  }).then(bytes=>context.decodeAudioData(bytes)).then(buffer=>{signalBuffer=buffer;}).catch(console.warn);
}
export function createTurnSignalAudio(){
  let previousCar=null,previousSignal=0,previousTick=-1;
  return {update(car){
    const signal=car?.turnSignal||0,tick=car?.signalBlinkTick;
    if(signal&&signalBuffer&&context?.state==='running'&&!suspended&&
      (car!==previousCar||signal!==previousSignal||tick!==previousTick)){
      const source=context.createBufferSource(),gain=context.createGain();
      source.buffer=signalBuffer;gain.gain.value=.22;
      source.playbackRate.value=tick%2?.94:1;
      source.connect(gain).connect(worldGain);
      source.onended=()=>{source.disconnect();gain.disconnect();};
      source.start();
    }
    previousCar=car;previousSignal=signal;previousTick=tick;
  }};
}

// A dual-tone automotive horn with a rounded attack and quick mechanical release.
// Distant traffic is attenuated and panned using the camera's horizontal right axis.
export function createHornAudio(){
  const heard=new WeakMap();
  let lastPlayer=-Infinity,lastTraffic=-Infinity;
  function honk(car,volume,pan=0,distant=false){
    if(!context||context.state!=='running'||suspended)return false;
    const now=context.currentTime,duration=distant?.25+Math.random()*.19:.40;
    const pitch=/truck|bus|ambulance|tow/i.test(car.model||'')?.76:1;
    const level=context.createGain(),filter=context.createBiquadFilter(),stereo=context.createStereoPanner();
    filter.type='lowpass';filter.frequency.value=distant?1200:2200;filter.Q.value=.6;
    filter.connect(level).connect(stereo).connect(worldGain);stereo.pan.value=pan;
    level.gain.setValueAtTime(0,now);
    level.gain.linearRampToValueAtTime(volume,now+.027);
    level.gain.setValueAtTime(volume*.88,now+duration-.055);
    level.gain.exponentialRampToValueAtTime(.0001,now+duration);
    [410,510].forEach((frequency,i)=>{
      const osc=context.createOscillator(),mix=context.createGain();
      osc.type='sawtooth';osc.frequency.value=frequency*pitch;mix.gain.value=i?.44:.56;
      osc.connect(mix).connect(filter);osc.start(now);osc.stop(now+duration+.02);
      osc.onended=()=>{osc.disconnect();mix.disconnect();if(i===1){filter.disconnect();level.disconnect();stereo.disconnect();}};
    });
    return true;
  }
  return {
    player(car){
      const now=context?.currentTime??0;
      if(now-lastPlayer<.45)return;
      lastPlayer=now;honk(car,.14);
    },
    update(cars,player,controlled,camera,enabled){
      let nearest=null,distance=75,targeted=false;
      for(const car of cars){
        if(!car.hornTick||heard.get(car)===car.hornTick)continue;
        heard.set(car,car.hornTick);
        if(!enabled||car===controlled)continue;
        const d=car.mesh.position.distanceTo(player);
        const targeting=controlled?car.hornTarget===controlled:car.hornTarget==='player-on-foot';
        if(d<75&&(!nearest||targeting&&!targeted||Boolean(targeting)===targeted&&d<distance)){
          nearest=car;distance=d;targeted=Boolean(targeting);
        }
      }
      if(!nearest||!context||context.currentTime-lastTraffic<.65)return;
      const p=nearest.mesh.position,right=camera.matrixWorld.elements;
      const pan=Math.max(-1,Math.min(1,((p.x-player.x)*right[0]+(p.z-player.z)*right[2])/Math.max(distance,1)));
      if(honk(nearest,(targeted?.17:.095)*(1-distance/75)**2,pan,true))lastTraffic=context.currentTime;
    }
  };
}
