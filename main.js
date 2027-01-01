import {createWetFootsteps} from './wetFootsteps.js';
import {createFabricDrops} from './fabricDrops.js?v=126';
import {wetnessAfter} from './wetFabric.js';
import {animateActors} from './npcMotion.js?v=112';
import {createWeather} from './weatherCycle.js?v=108';
import {nightWeather} from './nightWeather.js?v=117';
import {applyVehicleDamage,glassTextures} from './vehicleDamage.js?v=117';
import {createHeadlights} from './headlights.js?v=117';
import {createHornAudio,createTurnSignalAudio,createEngineAudio,createCityAudio,createSirenAudio,createHelicopterAudio,playFlightSound,unlockAudio,setVolume,pauseAudio,setMenuMusic,setMusicVolume,playVehicleCrash,playTireSkid} from './gameAudio.js';
import {createImpactEffects} from './aircraftEffects.js';
import {createHackingDevice} from './hackingDevice.js?v=114';
import {createLoadoutPreview} from './loadoutPreview.js?v=117';
import {createPlayerHelicopter} from './playerHelicopter.js?v=89';
import {createCallPhone} from './callPhone.js?v=50';
import {poseMissionAction} from './missionActions.js?v=85';
import {equipment} from './equipment.js?v=110';
import {createAirPatrol} from './airPatrol.js';
import {aimThroughThrow,releaseTime,latchTime} from './grapplePose.js';
import {createIntro} from './intro.js?v=113';
import {createCrimeSystem} from './crimeSystem.js?v=129';
import { createDriving } from './driving.js?v=127';
import { createMinimap } from './minimap.js?v=68';
import { indexBounds } from './spatial.js?v=108';
import { buildZipline, createRush } from './transit.js?v=89';
import { buildGothamCity, landmarks } from './city.js?v=129';
import { createVigilanteRig, animateVigilante, combatPose } from './player.js?v=118';
import { createLocomotion } from './locomotion.js?v=126';
import { buildRiggedBatman } from './batmanRig.js?v=123';
import { buildJokerRig, poseJoker } from './jokerRig.js?v=123';

import {flightPose} from './flightPose.js';

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.85, 3400);

// Only the final full-screen grading quad touches the canvas. Scene depth
// and edge smoothing live in nightWeather's offscreen and post passes.
const renderer = new THREE.WebGLRenderer({ antialias: false, depth: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// The city geometry is static. Refresh the local moonlight map only when
// its snapped coverage area moves, rather than rendering it every frame.
renderer.shadowMap.autoUpdate = false;
document.body.appendChild(renderer.domElement);

const {
  trafficReady,sky, moonLight, reflection, puddleAt, fleet, batmobile, jokermobile, ranRed, pedestrianSpeedLimit, pedestrianBlocked, responderMayProceed, sabotageSignals, updateDistricts, bridgeRoutes, blockSpacing, outerGridRadius, inland, coast, takeCar, leaveCar, preserveCar, terminalX, terminalY, colliders, roofPerches, helipads, cars,
  updateTraffic, updatePedestrians, civilians,dogs,sportsBounds,hitCivilian,reportPanic,queueWitnessCall,captureWitnessFootage,drainWitnessCalls,holdMedicalVictim,takeMedicalVictim,witnessPosition,interviewWitness,releaseWitness,resetCivilians,updateHarbor, updateLighting,boatBounds, islandHalf,
  mainlandEdge, mainlandOuter, waterLevel, spawnY
} = buildGothamCity(scene);
const updateWeather=createWeather(scene,{sky,moonLight,reflection});
const renderNight=nightWeather(scene,renderer,reflection);
const headlights=createHeadlights(scene,{bridgeRoutes,blockSpacing,islandHalf,mainlandEdge,mainlandOuter});
const turnSignalAudio=createTurnSignalAudio();
const hornAudio=createHornAudio();
const rig = createVigilanteRig(scene);
const hackingDevice=createHackingDevice(scene);
const callPhone=createCallPhone(scene);
scene.add(camera);
const rush = createRush(camera);
const up = new THREE.Vector3(0,1,0);
const zipline = buildZipline(scene, colliders, spawnY-2, terminalX, terminalY);
const gear=equipment({scene,camera,blockSpacing,hand:()=>handPosition(),installBox:b=>{
  b.noGrapple=true;colliders.push(b);
}});
const nearby = indexBounds(colliders);
const grappleBounds=indexBounds(colliders.filter(b=>!b.noGrapple));
const airPatrol=createAirPatrol(scene,batmobile,nearby);
const roadEffects=createImpactEffects(scene);
const driving = createDriving({cars,takeCar,leaveCar,nearby,bridgeRoutes,blockSpacing,islandHalf,mainlandEdge,mainlandOuter,civilians,dogs,
  onCrash:(car,pos,strength,velocity,other)=>{roadEffects.roadImpact(pos,strength);playVehicleCrash(strength);impactShake=Math.max(impactShake,strength);crime.reportAccident(pos,other,car,false,velocity>=12 && Boolean(other));},
  onSkid:(car,strength)=>{
    const yaw=car.mesh.rotation.y,p=car.mesh.position.clone();
    p.x-=Math.cos(yaw)*car.halfW*.6;p.z+=Math.sin(yaw)*car.halfW*.6;p.y+=.12;
    roadEffects.skid(p,strength);playTireSkid(strength);
  }
});
function speedLimit(pos) {
  const radius=Math.max(Math.abs(pos.x),Math.abs(pos.z));
  return radius>islandHalf && radius<mainlandEdge ? 80 : 50;
}
const recoveryToast=document.getElementById('recoveryToast');
let recoveryToastTime=0;
const crime=createCrimeSystem({scene,camera,nearby,driving,onVehicleRepaired(car){
  recoveryToast.textContent='Gotham Auto repaired your '+car.model+' · Pickup marked on the map';
  recoveryToastTime=8;
},onServiceComplete(message){
  recoveryToast.textContent=message;recoveryToastTime=8;
},fleet,cars,ranRed,pedestrianSpeedLimit,pedestrianBlocked,responderMayProceed,sabotageSignals,speedLimit,gear,hit:()=>impactShake=0.45,
  bridgeRoutes,blockSpacing,outerGridRadius,inland,coast,stations:landmarks,civilians,hitCivilian,reportPanic,queueWitnessCall,captureWitnessFootage,drainWitnessCalls,holdMedicalVictim,takeMedicalVictim,witnessPosition,interviewWitness,releaseWitness,airPatrol,waterLevel,islandHalf,mainlandEdge,mainlandOuter,preserveCar,
  protectedTraversal:()=>playerHeli.riding || grappleActive || zipline.riding || (!grounded && !driving.car && playerVel.y<-5),
  playerPosition:()=>playerPos,interacting:()=>keys.has('KeyX')&&!crime.onAccidentDuty,canInteract:()=>grounded&&!driving.car&&!playerHeli.riding&&!grappleActive&&!zipline.riding,heading:()=>facing,
  playerAircraft:()=>playerHeli.phase==='piloting'&&playerHeli.unit?.state==='patrol'?playerHeli.unit:null,hand:handPosition});
const playerHeli=createPlayerHelicopter(scene,{nearby,pads:helipads,fleet,cars,aircraft:()=>crime.aircraft,waterLevel,islandHalf,mainlandEdge,mainlandOuter,step:blockSpacing,onImpact:()=>crime.crashPilot(),onCollision:(unit,other,speed)=>{
  const strength=THREE.MathUtils.clamp(speed/27,.25,2.8);
  roadEffects.roadImpact(unit.mesh.position,strength);
  playFlightSound('collision',Math.min(1,strength));
  impactShake=Math.max(impactShake,strength);
  crime.collideAircraft(unit,other,Math.max(1,Math.round(speed/16)));
}});
let heliNotice=0;
function handPosition(){
    if(selectedCharacter==='joker' && jokerRig) return jokerRig.bones.rightHand.getWorldPosition(jokerRig.muzzle);
    if(useGLB && batRig) return batRig.faP.localToWorld(new THREE.Vector3(0.27,-0.23,0.07));
    return rig.rightArm.elbow.localToWorld(new THREE.Vector3(0,-0.37,0));
}
const controlHints = document.getElementById('controlHints');
const walkingControls = controlHints.textContent;
const helicopterControls='W/S Fly · A/D Turn · Z Rise · X Descend · Space Hover · Shift Boost · Left click Fire cannon · G Exit / bail out · M Map · K Controls';
const engineAudio=createEngineAudio();
const cityAudio=createCityAudio();
const sirenAudio=createSirenAudio();
const helicopterAudio=createHelicopterAudio();
document.addEventListener('pointerdown',unlockAudio,{once:true});
document.addEventListener('click',unlockAudio,{once:true});
document.addEventListener('keydown',unlockAudio,{once:true});
const drivingControls = 'B Favorite · WASD Drive · ←/→ Signals · L Lights · Space Brake · Shift Boost · G Exit · C Police repair · N Trade at AUTO · M Map · K Controls · Esc Settings';
const minimap = createMinimap({islandHalf,mainlandEdge,mainlandOuter,blockSpacing,outerGridRadius,inland,coast,bridgeRoutes,ziplineRoutes:zipline.routes,batmobile,jokermobile,depots:gear.depots,helipads});

// ---- Batman GLB model: one static mesh (no skeleton), so the whole body is animated as a single piece ----
const fabricDrops=createFabricDrops(scene,puddleAt);
const footsteps=createWetFootsteps(scene,puddleAt,fabricDrops.impact);
const visual = new THREE.Group();               // pivots at the hips so leaning looks natural
visual.rotation.order = 'YXZ';
scene.add(visual);
visual.visible = false;
let batModel = null;
let batRig = null;                               // bones, once the model has been given a skeleton
let useGLB = false;
let selectedCharacter = 'batman';
let preferBatmanGLB = true;
let jokerModel = null;
let jokerLoadState = 'unloaded';
let jokerRig = null;
let gadgetPose = null;
let gadgetPoseStart = 0;
let shockSlamPending = false;
let facing = Math.PI;                           // the model's front is +z; start facing away from the camera
const HERO_SCALE = 1.5;                         // make the hero bigger or smaller here
const MODEL_HEIGHT = 1.95 * HERO_SCALE;
let batMotion,jokerMotion;
const HIP = 1.0 * HERO_SCALE;                   // height of the hip pivot above the feet
const CAM_DIST = 6.2;                           // fixed, so a bigger hero also looks bigger on screen
rig.root.scale.setScalar(HERO_SCALE);           // the built-in character grows too

function setModelMode(glb) {
  preferBatmanGLB = glb;
  syncCharacterVisibility();
}

function syncCharacterVisibility() {
  const isBatman = selectedCharacter === 'batman';
  useGLB = isBatman ? preferBatmanGLB && Boolean(batModel) : Boolean(jokerModel);
  rig.root.visible = !driving.car && !playerHeli.riding && isBatman && !useGLB;
  visual.visible = !driving.car && !playerHeli.riding && useGLB;
  if (batModel) batModel.visible = isBatman && useGLB;
  if (jokerModel) jokerModel.visible = !isBatman && useGLB;
}

async function loadJoker() {
  if (jokerLoadState === 'loading' || jokerLoadState === 'ready') return;
  jokerLoadState = 'loading';
  updateLoadoutUI();

  for(let attempt=0;attempt<2;attempt++){
    try {
      const response=await fetch('./joker.glb',{
        cache:attempt?'reload':'default',signal:AbortSignal.timeout(20000)
      });
      if(!response.ok)throw Error('Joker asset HTTP '+response.status);
      const bytes=await response.arrayBuffer();
      const gltf=await new Promise((resolve,reject)=>
        new THREE.GLTFLoader().parse(bytes,'./',resolve,reject));
      gltf.scene.updateMatrixWorld(true);
      let source = null;
      gltf.scene.traverse(object => {
        if (object.isMesh && !source) source = object;
      });
      if (!source) throw new Error('Joker GLB contains no mesh.');

      // This downloaded asset has no bones or animation clips.
      const nextRig=buildJokerRig(source);
      const model = nextRig.mesh;
      const bounds = new THREE.Box3().setFromObject(model);
      const height = bounds.max.y - bounds.min.y;
      if (!Number.isFinite(height) || height <= 0) throw new Error('Invalid Joker mesh bounds.');

      const scale = MODEL_HEIGHT / height;
      const center = bounds.getCenter(new THREE.Vector3());
      const wrapper = new THREE.Group();
      wrapper.add(model);
      wrapper.scale.setScalar(scale);
      wrapper.position.set(-center.x * scale, -bounds.min.y * scale - HIP, -center.z * scale);
      const motion=createLocomotion(nextRig.bones,wrapper,HIP);
      for(const mat of Array.isArray(model.material)?model.material:[model.material]){
        for(const key of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap']){
          if(mat[key])renderer.initTexture(mat[key]);
        }
      }
      visual.add(wrapper);
      jokerRig=nextRig;
      jokerMotion=motion;
      jokerModel = wrapper;
      jokerLoadState = 'ready';
      syncCharacterVisibility();
      updateLoadoutUI();
    } catch (error) {
      console.warn('Could not load Joker:',error);
      if(!attempt)continue;
      jokerLoadState='error';
      syncCharacterVisibility();
      updateLoadoutUI();
    }
    return;
  }
}

function diving(){
  return deployed && !grounded && flipAge<0 && !grappleActive && !zipline.riding &&
    !shockSlamPending && !driving.car && !playerHeli.riding && playerVel.y<-5;
}
function animateJoker(dt, speed) {
  if (!jokerRig) return;
  const age = clock.elapsedTime - gadgetPoseStart;
  const activeGadget = shockSlamPending ? 'slam'
    : gadgetPose && age < (gadgetPose === 'shock' ? 0.6 : 0.45) ? gadgetPose : null;

  poseJoker(jokerRig, {
    dt, time: clock.elapsedTime, phase: stridePhase, speed, deployed, grounded,
    gliding:gliding||diving(), grappling: grappleActive || zipline.riding, throwAge:grappleActive?grappleAge:null, verticalSpeed: playerVel.y, land: landKick,
    gadget: activeGadget, gadgetAge: age, target: zipline.riding ? direction.copy(playerPos).addScaledVector(up,3.5) : grappleTarget
  });
}

new THREE.GLTFLoader().load(
  'batman.glb',
  (gltf) => {
    try {                                         // give the static mesh a skeleton so the arms and legs can move
      let src = null;
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse((o) => { if (o.isMesh && !src) src = o; });
      const geo = src.geometry.clone();
      geo.applyMatrix4(src.matrixWorld);          // bake the file's Z-up rotation into the vertices
      const rigged = buildRiggedBatman(geo, src.material);
      batModel = rigged.mesh;
      batRig = rigged.bones;
    } catch (err) {
      console.warn('Could not rig the model; using it as one solid piece.', err);
      batModel = gltf.scene;
    }
    const box = new THREE.Box3().setFromObject(batModel);
    const s = MODEL_HEIGHT / (box.max.y - box.min.y);
    batModel.scale.setScalar(s);
    batModel.position.y = -box.min.y * s - HIP;   // feet sit one hip-height below the pivot
    batModel.traverse((o) => {
      if (o.isMesh && o.material) {
        o.material.side = THREE.DoubleSide;       // the cape is a single sheet
        o.material.envMapIntensity = 0.7;
      }
    });
    visual.add(batModel);
    if(batRig)batMotion=createLocomotion(batRig,batModel,HIP);
    syncCharacterVisibility();
    updateLoadoutUI();
  },
  undefined,
  (err) => console.warn('batman.glb could not load, using the built-in character instead.', err)
);

let smLean = 0;
let stridePhase = 0;
let landKick = 0;
let prevGrounded = true;
let maxFall = 0;
let impactShake = 0;
let previousGroundedForImpact = true;
let shockBolts = [];

function spawnLandingDust() {
  const group = new THREE.Group(); const mat = new THREE.MeshBasicMaterial({ color: 0x9ca5af, transparent: true, opacity: 0.42, depthWrite: false });
  for (let i = 0; i < 12; i++) { const p = new THREE.Mesh(new THREE.SphereGeometry(0.18 + (i % 3) * 0.04, 7, 5), mat); const a = i * Math.PI * 2 / 12; p.position.set(Math.cos(a) * 0.5, 0.08, Math.sin(a) * 0.5); group.add(p); }
  group.position.copy(playerPos); scene.add(group); const start = clock.elapsedTime;
  const tick = () => { const age = clock.elapsedTime - start; group.scale.set(1 + age * 2.6, 0.5 + age * 1.4, 1 + age * 2.6); group.position.y += 0.006; mat.opacity = Math.max(0, 0.42 * (1 - age / 0.8)); if (age < 0.8) requestAnimationFrame(tick); else scene.remove(group); }; requestAnimationFrame(tick);
}

function updateLandingPose(dt) {
  landKick = Math.max(0, landKick - dt * 4.5);
  if(!deployed || driving.car || playerHeli.riding || zipline.riding){
    prevGrounded=true;maxFall=0;return;
  }
  if(!grounded)maxFall=Math.min(maxFall,playerVel.y);
  else if(!prevGrounded){
    if(maxFall < -8){
      landKick=Math.max(landKick,THREE.MathUtils.smoothstep(-maxFall,6,23));
      impactShake=Math.max(impactShake,Math.min(0.7,-maxFall*0.025));
      if(playerPos.y>.01 || puddleAt(playerPos.x,playerPos.z)<.43)spawnLandingDust();
    }
    maxFall=0;
  }
  prevGrounded=grounded;
}

function animateModel(dt, speed, walkingPose) {
  const t = clock.elapsedTime;
  const walking = deployed && grounded;
  stridePhase += dt * (walking ? Math.min(speed*1.88, 8.3+4.5*THREE.MathUtils.smoothstep(speed,9,15)) : speed*0.9);

  const run = deployed && grounded ? Math.min(1, speed / (walking?5:10)) : 0;
  const sprint = THREE.MathUtils.smoothstep(speed,10,15);
  let lean = Math.sin(t * 1.6) * 0.03 + run * ((walking?0.055:0.16) + 0.18 * sprint);
  let stretch = 1 + Math.sin(t * 1.6) * 0.006;
  if (!deployed) { lean = 0; }
  else if (grappleActive) {
    lean = 0.32 - 0.48 * THREE.MathUtils.clamp(playerVel.y / 76, 0, 1);
    stretch = 1.04;
  }
  else if (gliding || diving()) { lean = 1.29 + Math.sin(t*2.7)*0.042; }          // dive-glide with the cape spread
  else if (shockSlamPending && selectedCharacter === 'joker') { lean = 0.58; stretch = 1.04; }
  else if (!grounded) { lean = playerVel.y > 0 ? 0.12 : -0.08; stretch = playerVel.y > 0 ? 1.05 : 1.0; }
  stretch -= landKick * 0.14;                                           // squash on a hard landing

  if(walkingPose){lean=0;stretch=1;}
  smLean += (lean - smLean) * (1 - Math.exp(-14 * dt));
  const bob = walkingPose?0:(1-Math.cos(stridePhase*2)) * (0.02+0.014*sprint)*run;
  const sway = walkingPose?0:(selectedCharacter === 'batman' ? batRig : jokerRig) ? 0.4 : 1;                // the limbs do the work once the model is rigged
  const airBank=(gliding||diving())?Math.sin(t*2.2)*.045:0;
  visual.rotation.set(smLean, (deployed ? facing : yaw) + Math.sin(stridePhase) * 0.1 * run * sway, Math.sin(stridePhase) * 0.07 * run * sway+airBank);
  visual.scale.set(1 / Math.sqrt(stretch), stretch, 1 / Math.sqrt(stretch));
  visual.position.set(playerPos.x, playerPos.y + HIP + bob - (walkingPose?0:landKick * 0.12), playerPos.z);
  if (selectedCharacter === 'joker') animateJoker(dt, speed);
  else if (batRig) animateBones(dt, speed, run, sprint, t);
}

// Arms and legs. Positive x rotation swings a hanging limb backward; negative swings it forward.
const batFlight={};
function animateBones(dt, speed, run, sprint, t, cinematic=false) {
  const R = batRig, k = 1 - Math.exp(-16 * dt);
  const wind = R.wind.value;
  const flying=!cinematic&&(gliding||diving());
  const airSpeed=Math.hypot(speed,playerVel.y);
  wind.y += ((grappleActive || zipline.riding ? 1 : Math.min(1,(flying?airSpeed:speed)/19)) - wind.y) * (1-Math.exp(-5*dt));
  wind.x += dt * (3.6 + 5*wind.y)*(1-.32*R.soak.value);
  wind.z=THREE.MathUtils.damp(wind.z,flying?(gliding?1:.74):0,7,dt);
  const s = Math.sin(stridePhase), c = Math.cos(stridePhase);
  let thP = 0, thN = 0, knP = 0, knN = 0, swP = 0, swN = 0, elP = -0.15, elN = -0.15, adduct = 0.66 + Math.sin(t * 1.6) * 0.02;
  if (!deployed && !cinematic) { adduct = 0.7; }
  else if (grappleActive || zipline.riding) {                      // one arm thrown up toward the anchor, legs tucked
    swP = -2.4; elP = -0.3; swN = -0.6; adduct = 0.1; thP = -0.3; knP = 0.9; thN = 0.2; knN = 0.5;
  } else if (flying) {
    const pose=flightPose(batFlight,t);
    adduct=-0.54+pose.bank;
    swP=pose.rightArm;swN=pose.leftArm;elP=elN=pose.elbow;
    thP=pose.rightHip;thN=pose.leftHip;knP=pose.rightKnee;knN=pose.leftKnee;
  } else if (!grounded && !cinematic) {
    adduct = 0.25; swP = swN = -0.9; elP = elN = -0.4;
    if (playerVel.y > 0) { thP = -0.9; knP = 1.2; thN = 0.2; knN = 0.5; }   // rising: one knee driven up
    else { thP = -0.4; knP = 0.6; thN = 0.3; knN = 0.3; }                  // falling: legs reaching for the ground
  } else if (speed > 0.5) {                                   // run cycle: opposite arm and leg swing together
    const hipSwing=(0.39+0.39*sprint)*run;
    const kneeFlex=(0.6+0.62*sprint)*run;
    const armSwing=(0.32+0.39*sprint)*run;
    thP=-s*hipSwing;
    thN=s*hipSwing;
    knP=0.055+Math.max(0,c)*kneeFlex;
    knN=0.055+Math.max(0,-c)*kneeFlex;
    swP=s*armSwing;
    swN=-s*armSwing;
    elP=-0.25-0.48*sprint-0.12*Math.max(0,-s);
    elN=-0.25-0.48*sprint-0.12*Math.max(0,s);
    adduct=0.63;
  }
  if (deployed && landKick > 0) { thP = thN = -0.7 * landKick; knP = knN = 1.3 * landKick; }  // crouch on landing
  const ease = (o, axis, v) => { o.rotation[axis] += (v - o.rotation[axis]) * k; };
  ease(R.hips,'y',s*run*0.07);
  const windup = grappleActive ? Math.sin(Math.PI*Math.min(1,grappleAge/0.44)) : 0;
  ease(R.chest,'y',-s*run*0.16 + windup*0.55);
  swN -= windup*0.85;
  ease(R.head,'y',s*run*0.08);
  ease(R.head,'x',-wind.z*0.68);ease(R.head,'z',0);
  ease(R.chest,'z',wind.z*0.075*Math.sin(t*2.2));
  ease(R.chest,'x',landKick*.28+wind.z*.08);
  ease(R.thP, 'x', thP); ease(R.thN, 'x', thN); ease(R.shP, 'x', knP); ease(R.shN, 'x', knN);
  if (!grappleActive && !zipline.riding) {
    ease(R.uaP,'y',0);
    ease(R.uaP,'x',swP);
    ease(R.uaP,'z',-adduct);
    ease(R.faP,'x',elP);
  }
  ease(R.uaN,'x',swN);ease(R.uaN,'y',0);
  ease(R.faN,'x',elN);ease(R.faN,'y',0);ease(R.faN,'z',0);
  ease(R.faP,'y',0);ease(R.faP,'z',0);
  ease(R.uaN,'z',adduct);
}

const cableGeo = new THREE.CylinderGeometry(0.065, 0.065, 1, 8);
cableGeo.rotateX(Math.PI / 2);
const cableMat = new THREE.MeshStandardMaterial({ color: 0x7294b3, emissive: 0x248eb2, emissiveIntensity: 0.9, metalness: 0.82, roughness: 0.22 });
const grappleCable = new THREE.Mesh(cableGeo, cableMat);
grappleCable.visible = false;
scene.add(grappleCable);

const anchorMarker = new THREE.Group();
const reticleMat = new THREE.MeshBasicMaterial({ color: 0xffbd62, transparent: true, opacity: 0.92, depthWrite: false });
for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.035, 0.035), reticleMat); bracket.position.set(sx * 0.26, sy * 0.26, 0); anchorMarker.add(bracket);
  const vertical = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.34, 0.035), reticleMat); vertical.position.set(sx * 0.26, sy * 0.26, 0); anchorMarker.add(vertical);
}
const elevation = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.8, 0.025), reticleMat); elevation.position.y = 0.65; anchorMarker.add(elevation);
anchorMarker.visible = false;
scene.add(anchorMarker);

const playerPos = new THREE.Vector3(0, spawnY, 10);      // starts on top of the clock tower
const playerVel = new THREE.Vector3(0, 0, 0);
const PLAYER_RADIUS = 0.45 * HERO_SCALE;
const PLAYER_HEIGHT = 1.9 * HERO_SCALE;
const STEP_HEIGHT = 0.54;      // ledges and curbs lower than this are stepped onto instead of blocking
let grounded = false;
const jumpPrep=.12,apexHold=.09;
let jumpTimer=0,apexTimer=0;
function prepareJump(dt,onFoot){
  if(!onFoot || shockSlamPending || gliding){jumpTimer=apexTimer=0;return;}
  if(grounded)apexTimer=0;
  if(!jumpTimer)return;
  jumpTimer=Math.max(0,jumpTimer-dt);
  // Launch early at a ledge so the anticipation never eats a running jump.
  if(jumpTimer && grounded)return;
  jumpTimer=0;
  playerVel.y=11.5*crime.movementFactor;
  const batman=selectedCharacter==='batman';
  flipStyle=batman?Math.floor(Math.random()*3)-1:0;
  flipAge=0;
  flipDuration=THREE.MathUtils.clamp(playerVel.y*2/26*(batman?.94:.78),.36,batman?.86:.72)+apexHold;
  flipLanding=true;
  apexTimer=apexHold;
  playFlightSound('flip');
  grounded=false;
}
let flipAge=-1,flipDuration=.7,flipLanding=false,flipStyle=0;
let vehicleLookYaw=0;
let gliding = false;
let yaw = 0;
let pitch = 0.12;
let smoothedCamDist = CAM_DIST;
const viewRay=new THREE.Ray(),viewHit=new THREE.Vector3();
function clearViewDistance(origin,unitDirection,distance,boxes){
  viewRay.set(origin,unitDirection);
  for(const box of boxes){
    if(viewRay.intersectBox(box,viewHit))
      distance=Math.min(distance,Math.max(.05,origin.distanceTo(viewHit)-.18));
  }
  return distance;
}
let shoulderOffset = 0;
let flightView = 0;
let hackView = 0,missionPoseBlend=0;

let selectedGear = null;
let deployed = false;
let paused=false,lockWasActive=false,lastPause=0;
const settings={volume:65,music:45,sensitivity:100,quality:'auto',shake:true};
try{
  const saved=JSON.parse(localStorage.getItem('night-patrol.settings')||'{}');
  if(Number.isFinite(saved.volume))settings.volume=THREE.MathUtils.clamp(saved.volume,0,100);
  if(Number.isFinite(saved.music))settings.music=THREE.MathUtils.clamp(saved.music,0,100);
  if(Number.isFinite(saved.sensitivity))settings.sensitivity=THREE.MathUtils.clamp(saved.sensitivity,50,200);
  if(['auto','high','performance'].includes(saved.quality))settings.quality=saved.quality;
  if(typeof saved.shake==='boolean')settings.shake=saved.shake;
}catch{}
const pauseMenu=document.getElementById('pauseMenu');
const controlsMenu=document.getElementById('controlsMenu');
let controlsSource=null;
const nativeRatio=Math.min(window.devicePixelRatio,1.5);
let renderRatio=nativeRatio,frameMean=1/60,qualityTime=0;
function setQuality(){
  renderRatio=settings.quality==='performance'?Math.min(nativeRatio,1):nativeRatio;
  renderer.setPixelRatio(renderRatio);
  renderer.setSize(window.innerWidth,window.innerHeight);
}
function persistSettings(){
  try{localStorage.setItem('night-patrol.settings',JSON.stringify(settings));}catch{}
}
function bindRange(id,label,key){
  const input=document.getElementById(id),output=document.getElementById(label);
  input.value=settings[key];output.value=settings[key]+'%';
  input.addEventListener('input',()=>{
    settings[key]=Number(input.value);output.value=input.value+'%';
    if(key==='volume')setVolume(settings.volume/100);
    if(key==='music')setMusicVolume(settings.music/100);
    persistSettings();
  });
}
bindRange('masterVolume','volumeValue','volume');
bindRange('musicVolume','musicValue','music');
bindRange('lookSensitivity','sensitivityValue','sensitivity');
const quality=document.getElementById('graphicsQuality');
quality.value=settings.quality;
quality.addEventListener('change',()=>{settings.quality=quality.value;setQuality();persistSettings();renderNight(camera,clock.elapsedTime,settings.quality);});
const shake=document.getElementById('cameraShake');
shake.checked=settings.shake;
shake.addEventListener('change',()=>{settings.shake=shake.checked;persistSettings();});
setVolume(settings.volume/100);setMusicVolume(settings.music/100);setQuality();

function openPause(){
  if(!deployed || paused || !gameOver.hidden)return;
  paused=true;lastPause=performance.now();keys.clear();pauseAudio(true);setMenuMusic(true);
  pauseMenu.hidden=false;
  if(document.pointerLockElement)document.exitPointerLock();
  document.getElementById('resumeGame').focus();
}
function resumePause(){
  if(!paused)return;
  paused=false;pauseMenu.hidden=true;keys.clear();pauseAudio(false);setMenuMusic(false);unlockAudio();
  renderer.domElement.requestPointerLock?.();
}
function openControls(source){
  if(controlsMenu.open)return;
  controlsSource=source;
  if(source==='game')openPause();
  controlsMenu.showModal();
  document.getElementById('closeControls').focus();
}
function closeControls(){
  if(!controlsMenu.open)return;
  controlsMenu.close();
  if(controlsSource==='game')resumePause();
  else document.getElementById(controlsSource==='pause'?'pauseControls':'loadoutControls').focus();
  controlsSource=null;
}
document.getElementById('loadoutControls').addEventListener('click',()=>openControls('loadout'));
document.getElementById('pauseControls').addEventListener('click',()=>openControls('pause'));
document.getElementById('closeControls').addEventListener('click',closeControls);
controlsMenu.addEventListener('cancel',e=>{e.preventDefault();closeControls();});
document.getElementById('resumeGame').addEventListener('click',resumePause);
document.getElementById('pauseGear').addEventListener('click',()=>{
  paused=false;pauseMenu.hidden=true;pauseAudio(false);openMenu();
});
document.addEventListener('pointerlockchange',()=>{
  const locked=document.pointerLockElement===renderer.domElement;
  if(lockWasActive && !locked && deployed && !paused && gameOver.hidden)openPause();
  lockWasActive=locked;
});
window.addEventListener('blur',()=>keys.clear());
let hasDeployed = false;
let grappleActive = false;
const grappleTarget = new THREE.Vector3();
let shockCooldown = 0;
let smokeCooldown=0,grappleCooldown=0,fallAge=0;
let activeSmokeCloud = null;

const keys = new Set();

const hud = document.getElementById('hud');
const stateReadout = document.getElementById('stateReadout');
const gadgetReadout = document.getElementById('gadgetReadout');
const reticle = document.getElementById('reticle');
const grappleBadge = document.getElementById('grappleBadge');
const loadoutOverlay = document.getElementById('loadoutOverlay');
const gameOver=document.getElementById('gameOver');
const retryRun=document.getElementById('retryRun');
const returnToGear=document.getElementById('returnToGear');
const selectionStatus = document.getElementById('selectionStatus');
const deployBtn = document.getElementById('deployBtn');
const cards = Array.from(document.querySelectorAll('.card[data-gear]'));
const characterCards = Array.from(document.querySelectorAll('.character-card'));
const jokerAvailability = document.getElementById('jokerAvailability');
const characterNotice = document.getElementById('characterNotice');
const previewName = document.getElementById('previewName');
const previewStatus = document.getElementById('previewStatus');

const showcase=createLoadoutPreview(scene);
const gearNames = {
  grapple: 'Grapple Launcher [E]',
  shock: 'Shock Gauntlets [F]',
  smoke: 'Smoke Pellet [Q]'
};

function characterReady() {
  return selectedCharacter === 'batman' || jokerLoadState === 'ready';
}

function updateLoadoutUI() {
  cards.forEach(card => {
    const selected = card.dataset.gear === selectedGear;
    card.classList.toggle('selected', selected);
    card.setAttribute('aria-pressed', String(selected));
  });
  characterCards.forEach(card => {
    const selected = card.dataset.character === selectedCharacter;
    card.classList.toggle('selected', selected);
    card.setAttribute('aria-pressed', String(selected));
  });

  const isJoker = selectedCharacter === 'joker';
  const characterName = isJoker ? 'Joker' : 'Batman';
  const ready = characterReady();
  jokerAvailability.textContent = {
    unloaded: 'Outlaw',
    loading: 'Loading model…',
    ready: 'Outlaw',
    error: 'Click to retry'
  }[jokerLoadState];
  previewName.textContent = characterName;
  loadoutOverlay.dataset.role=selectedCharacter;
  previewStatus.textContent = ready ? (isJoker?'The Clown Prince of Crime':'The Dark Knight') : jokerLoadState === 'loading' ? 'Loading model' : 'Model unavailable';
  characterNotice.hidden = !isJoker || ready;
  characterNotice.textContent = jokerLoadState === 'loading'
    ? 'Preparing Joker…'
    : 'Couldn’t load Joker. Select his card to retry.';
  deployBtn.disabled = !selectedGear || !ready;
  selectionStatus.textContent = !ready
    ? (jokerLoadState==='loading'?'Loading Joker…':'Select Joker to retry.')
    : selectedGear ? characterName + ' · ' + gearNames[selectedGear] : 'Select a gadget to deploy.';
  gadgetReadout.textContent = selectedGear
    ? characterName + ' · ' + gearNames[selectedGear]
    : characterName + ' · No primary gadget active';
}

cards.forEach(card => {
  card.addEventListener('click', () => {
    selectedGear = card.dataset.gear;
    showcase.start(selectedGear);
    updateLoadoutUI();
  });
});

characterCards.forEach(card => {
  card.addEventListener('click', () => {
    if((driving.car||playerHeli.riding) && card.dataset.character!==selectedCharacter) {
      selectionStatus.textContent='Land and exit your vehicle with G before switching characters.';
      return;
    }
    if(card.dataset.character!==selectedCharacter){playerHeli.reset();callPhone.cancel();}
    selectedCharacter = card.dataset.character;
    syncCharacterVisibility();
    if (selectedCharacter === 'joker') loadJoker();
    showcase.start('character');
    updateLoadoutUI();
  });
});

function openMenu() {
  deployed = false;hackingDevice.hide();callPhone.cancel();sirenAudio.update(1,playerPos,fleet,crime.aircraft,null,false);setMenuMusic(true);
  engineAudio.update(1,driving,cars,playerPos,keys,false);
  keys.clear();
  grappleActive = false;
  grappleCable.visible = false;
  anchorMarker.visible = false;
  loadoutOverlay.classList.remove('hidden');
  reticle.classList.add('hidden');
  hud.classList.add('menu-open');
  if (document.pointerLockElement) {
    document.exitPointerLock();
  }
}

const modeOverlay=document.getElementById('modeOverlay');
let selectedMode='patrol';
const curtain=document.getElementById('curtain');
let switching=false;
async function dissolve(swap){
  if(switching)return;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches){swap();return;}
  switching=true;
  curtain.style.pointerEvents='auto';
  const fade=(from,to,duration)=>curtain.animate([{opacity:from},{opacity:to}],
    {duration,easing:'ease-in-out',fill:'forwards'});
  const out=fade(0,1,340);
  try{
    await out.finished;
    swap();
    // Give the new city camera a frame under full cover before revealing it.
    await new Promise(requestAnimationFrame);
    const reveal=fade(1,0,520);
    await reveal.finished;
    reveal.cancel();
  }finally{
    out.cancel();
    curtain.style.pointerEvents='';
    switching=false;
  }
}
function openModeSelection(){
  showcase.stop();
  loadoutOverlay.classList.add('hidden');
  modeOverlay.hidden=false;
  modeOverlay.querySelector(`[data-mode="${selectedMode}"]`).focus();
}
document.getElementById('changeMode').addEventListener('click',()=>dissolve(openModeSelection));
for(const button of modeOverlay.querySelectorAll('[data-mode]')){
  button.addEventListener('click',()=>dissolve(()=>{
    if(button.dataset.mode!==selectedMode){
      selectedMode=button.dataset.mode;
      crime.setFreeRoam(selectedMode==='roam');
      if(hasDeployed)restartRun(true);
    }
    modeOverlay.hidden=true;
    openMenu();
    document.getElementById('modeName').textContent=button.querySelector('strong').textContent;
    loadoutOverlay.querySelector('.character-card.selected').focus();
  }));
}
function closeMenuAndLock() {
  if(!modeOverlay.hidden)return;
  if(!gameOver.hidden)return;
  if (!selectedGear || !characterReady()) return;
  showcase.stop();
  loadoutOverlay.classList.add('hidden');
  reticle.classList.toggle('hidden', Boolean(driving.car));
  hud.classList.remove('menu-open');
  deployed = true;
  unlockAudio();pauseAudio(false);setMenuMusic(false);
  hasDeployed = true;
  renderer.domElement.requestPointerLock?.();
}

function showFailure(failure){
  if(!gameOver.hidden)return;
  deployed=false;hackingDevice.hide();callPhone.cancel();playerHeli.reset();syncCharacterVisibility();sirenAudio.update(1,playerPos,fleet,crime.aircraft,null,false);setMenuMusic(true);
  keys.clear();
  grappleActive=false;
  grappleCable.visible=hook.visible=anchorMarker.visible=false;
  gliding=false;
  zipline.stop();
  loadoutOverlay.classList.add('hidden');
  reticle.classList.add('hidden');
  hud.classList.add('menu-open');
  const won=failure.kind==='win';
  if(!won && driving.car){
    const car=driving.car;
    playerPos.x+=Math.sin(car.mesh.rotation.y)*(car.halfD+1);
    playerPos.z+=Math.cos(car.mesh.rotation.y)*(car.halfD+1);
    driving.reset();syncCharacterVisibility();
  }
  gameOver.classList.toggle('lost',!won);
  document.getElementById('failureTitle').textContent=won?'You Win':failure.role==='joker'?'You failed':'Patrol failed';
  document.getElementById('failureReason').textContent=failure.reason;
  document.getElementById('failureProgress').textContent='ROUND '+failure.round+' · '+failure.progress+'/'+failure.quota+' OBJECTIVES COMPLETED';
  retryRun.textContent=won?'PLAY AGAIN':'RETRY HEIST';
  gameOver.hidden=false;
  if(document.pointerLockElement)document.exitPointerLock();
  retryRun.focus();
}
function restartRun(toMenu){
  hackingDevice.hide();callPhone.cancel();playerHeli.reset();hackView=missionPoseBlend=0;driving.reset();
  zipline.stop();
  playerPos.set(0,spawnY,10);
  playerVel.set(0,0,0);
  grounded=gliding=grappleActive=shockSlamPending=false;flipAge=-1;flipLanding=false;
  rig.proceduralGroup.rotation.set(0,0,0);rig.proceduralGroup.position.set(0,0,0);
  jumpTimer=apexTimer=0;
  batMotion?.reset();jokerMotion?.reset();
  fallAge=shockCooldown=smokeCooldown=grappleCooldown=0;rig.root.rotation.x=0;
  maxFall=landKick=smLean=flightView=0;prevGrounded=true;
  yaw=vehicleLookYaw=0;pitch=0.12;facing=Math.PI;smoothedCamDist=CAM_DIST;
  keys.clear();
  syncCharacterVisibility();
  resetCivilians();
  recoveryToastTime=0;
  crime.reset(selectedCharacter);
  gameOver.hidden=true;
  if(toMenu)openMenu();
  else closeMenuAndLock();
}
retryRun.addEventListener('click',()=>restartRun(false));
returnToGear.addEventListener('click',()=>restartRun(true));

deployBtn.addEventListener('click', closeMenuAndLock);

const creditsModal = document.getElementById('creditsModal');
document.getElementById('creditsBtn').addEventListener('click', () => creditsModal.classList.remove('hidden'));
document.getElementById('closeCreditsBtn').addEventListener('click', () => creditsModal.classList.add('hidden'));

renderer.domElement.addEventListener('click', () => {
  if (deployed && !paused && document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock?.();
  }
});

renderer.domElement.addEventListener('contextmenu',e=>e.preventDefault());
renderer.domElement.addEventListener('mousedown',e=>{
  if(!deployed||paused)return;
  if(playerHeli.riding){if(e.button===0){keys.add('MouseFire');playerHeli.fire(crime.attackAircraft);}return;}
  if(driving.car||zipline.riding||grappleActive||shockSlamPending)return;
  if (e.button!==0 && e.button!==2) return;
  if(e.button===0 && gear.mode && (gliding || (selectedCharacter==='joker' && diving())))return;
  facing=yaw+hackView*.94+Math.PI;
  crime.attack(e.button===2);
});

window.addEventListener('mouseup',e=>{if(e.button===0)keys.delete('MouseFire');});
window.addEventListener('mousemove', (e) => {
  if (!deployed || paused || document.pointerLockElement !== renderer.domElement) return;
  const sensitivity = 0.0022*settings.sensitivity/100;
  if(driving.car||playerHeli.riding)vehicleLookYaw-=e.movementX*sensitivity;
  else yaw-=e.movementX*sensitivity;
  pitch = THREE.MathUtils.clamp(pitch + e.movementY * sensitivity, -1.25, 1.25);
});

window.addEventListener('keydown', (e) => {
  if(switching){e.preventDefault();return;}
  if(intro.active){
    if(e.code==='Escape')intro.finish();
    return;
  }
  if(!gameOver.hidden)return;
  if(controlsMenu.open){
    if(e.code==='KeyK'||e.code==='Escape'){e.preventDefault();if(!e.repeat)closeControls();}
    return;
  }
  if(e.code==='KeyK'&&!e.repeat){
    e.preventDefault();openControls(paused?'pause':deployed?'game':'loadout');return;
  }
  if(e.code==='Escape'){
    if(!creditsModal.classList.contains('hidden'))creditsModal.classList.add('hidden');
    else if(paused){if(performance.now()-lastPause>300)resumePause();}
    else if(deployed)openPause();
    return;
  }
  if(paused||!modeOverlay.hidden)return;
  if (e.code === 'Tab' && deployed) {
    e.preventDefault();
    openMenu();
    deployBtn.focus();
    return;
  }
  // Preserve the in-game Tab shortcut. The initial menu supports native Tab navigation.
  if (e.code === 'Tab' && hasDeployed && selectedGear && characterReady() && !e.shiftKey) {
    e.preventDefault();
    closeMenuAndLock();
    return;
  }
  if(!deployed){
    if(!creditsModal.classList.contains('hidden')||e.repeat||e.metaKey||e.ctrlKey||e.altKey)return;
    const gearKey={KeyE:'grapple',KeyF:'shock',KeyQ:'smoke'}[e.code];
    if(gearKey){
      e.preventDefault();
      const button=cards.find(card=>card.dataset.gear===gearKey);
      button.focus({preventScroll:true});
      button.click();
    }
    if(e.code==='KeyV'&&batModel&&selectedCharacter==='batman')setModelMode(!useGLB);
    return;
  }
  keys.add(e.code);
  if (e.code === 'KeyV' && batModel && selectedCharacter === 'batman') setModelMode(!useGLB);     // switch between the Batman model and the built-in character

  if (e.code === 'KeyB' && !e.repeat) { minimap.favorite(playerPos); return; }
  if (e.code === 'KeyM' && !e.repeat) { minimap.toggle(); return; }
  if(e.code==='KeyT'&&!e.repeat&&!driving.car&&!playerHeli.riding&&grounded&&!zipline.riding&&!grappleActive){callPhone.start();return;}
  if(playerHeli.riding){
    if(e.code==='KeyG'&&!e.repeat&&playerHeli.exit(playerPos)){yaw+=vehicleLookYaw;vehicleLookYaw=0;grounded=!playerHeli.bailed;playerVel.set(0,playerHeli.bailed?4:0,0);gliding=playerHeli.bailed;keys.delete('MouseFire');syncCharacterVisibility();reticle.classList.remove('hidden');}
    if(e.code==='Space')e.preventDefault();return;
  }
  if (e.code === 'KeyG' && !e.repeat) {
    if(!driving.car&&grounded&&playerHeli.board(playerPos)){playerVel.set(0,0,0);grounded=gliding=false;flipAge=-1;flipLanding=false;syncCharacterVisibility();reticle.classList.remove('hidden');yaw=playerHeli.yaw+Math.PI;vehicleLookYaw=0;pitch=.24;return;}
    if (driving.car) {
      if (driving.leave(playerPos)) {
        yaw+=vehicleLookYaw;vehicleLookYaw=0;
        grounded = false;
        playerVel.set(0,0,0);
        maxFall = 0;
        syncCharacterVisibility();
        reticle.classList.remove('hidden');
      }
    } else if (!zipline.riding && !grappleActive && !shockSlamPending && grounded && driving.enter(playerPos,selectedCharacter)) {
      vehicleLookYaw=0;
      playerVel.set(0,0,0);
      gliding = false;
      syncCharacterVisibility();
      reticle.classList.add('hidden');
      yaw = driving.car.mesh.rotation.y - Math.PI/2;
      pitch = 0.29;
    }
    return;
  }
  if(e.code==='KeyY' && !e.repeat){crime.assist();return;}
  if (driving.car) {
    if(e.code==='KeyQ'&&!e.repeat){driving.car.hornTimer=2.5;hornAudio.player(driving.car);return;}
    if(e.code==='KeyL'&&!e.repeat){driving.toggleHeadlights();return;}
    if(e.code==='ArrowLeft'||e.code==='ArrowRight'){
      e.preventDefault();if(!e.repeat)driving.toggleSignal(e.code==='ArrowLeft'?-1:1);return;
    }
    if(e.code==='KeyJ'&&!e.repeat&&selectedCharacter==='batman'&&driving.car.emergency==='police'){crime.accidentDuty();return;}
    if(e.code==='KeyP'&&!e.repeat&&selectedCharacter==='batman'&&driving.car.emergency==='police'){crime.trafficStop();return;}
    if(e.code==='KeyX'&&!e.repeat&&selectedCharacter==='batman'){crime.serviceInteract();return;}
    if(e.code==='KeyN' && !e.repeat)crime.buy();
    if(e.code==='KeyC' && !e.repeat)driving.call();
    if (e.code==='KeyH' && !e.repeat && selectedCharacter==='batman') crime.toggle();
    if (e.code === 'Space') e.preventDefault();
    return;
  }
  if (zipline.riding) {
    if (e.code === 'Space') { zipline.stop(); playerVel.y = 2; }
    return;
  }
  if(crime.onAccidentDuty&&['KeyX','KeyJ'].includes(e.code)){
    if(!e.repeat){if(e.code==='KeyJ')crime.accidentDuty();else crime.serviceInteract();}
    return;
  }
  if(e.code==='KeyX' && !e.repeat){crime.interact();return;}
  if(['Digit7','Digit8','Digit9','Digit0'].includes(e.code) && !e.repeat){crime.codeInput(Number(e.code.slice(-1)));return;}
  if(e.code==='KeyJ' && !e.repeat)gear.cycle(selectedCharacter==='joker');
  const ziplineKey=['Digit1','Digit2','Digit3','Digit4'].indexOf(e.code);
  if((e.code==='KeyR'||ziplineKey>=0) && !e.repeat && !grappleActive && !shockSlamPending){
    const ride=zipline.board(playerPos,ziplineKey>=0?ziplineKey:0);
    if(ride){
      playerVel.set(0,0,0);
      gliding=grounded=false;
      facing=ride.heading;
      yaw=-facing;
      pitch=0.14;
    }
    return;
  }
  if (e.code === 'Space') {
    if (grappleActive) return;
    if (grounded) {
      if(!jumpTimer && !e.repeat)jumpTimer=jumpPrep;
    } else if (!gliding && flipAge<0 && playerVel.y < 2) {
      if(!shockSlamPending && crime.wounds<4)gliding=true;
    }
  } else if (e.code === 'KeyE') {
    triggerGrapple();
  } else if (e.code === 'KeyF' && shockCooldown <= 0 && crime.wounds<3) {
    triggerShock();
  } else if (e.code === 'KeyQ' && smokeCooldown <= 0) {
    triggerSmoke();
  }
});

window.addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') {
    gliding = false;
  }
});

// Rooftop antennas, water tanks and statues are physical objects. Pick
// a nearby clear landing point when a nominal perch is inside one of them.
function clearGrappleLanding(dest,origin){
  const boxes=nearby(dest,8);
  const clear=p=>!boxes.some(b=>!b.bridgeDeck && p.y<b.max.y-STEP_HEIGHT &&
    p.y+PLAYER_HEIGHT>b.min.y && p.x+PLAYER_RADIUS>b.min.x && p.x-PLAYER_RADIUS<b.max.x &&
    p.z+PLAYER_RADIUS>b.min.z && p.z-PLAYER_RADIUS<b.max.z);
  if(clear(dest))return dest;
  const angle=Math.atan2(origin.z-dest.z,origin.x-dest.x);
  for(const radius of [1.4,2.1,3,4.2]){
    for(const offset of [0,Math.PI/4,-Math.PI/4,Math.PI/2,-Math.PI/2,Math.PI]){
      const candidate=dest.clone();
      candidate.x+=Math.cos(angle+offset)*radius;
      candidate.z+=Math.sin(angle+offset)*radius;
      if(clear(candidate))return candidate;
    }
  }
  return null;
}

function findGrappleDestination() {
  const origin = camera.position;
  const dir = new THREE.Vector3();
  camera.getWorldDirection(dir);

  // Check if aiming near a rooftop gargoyle perch first
  const toPerch = new THREE.Vector3();
  for (let p = 0; p < roofPerches.length; p++) {
    const perch = roofPerches[p];
    toPerch.subVectors(perch, origin);
    const dist = toPerch.length();
    if (dist > 3 && dist < 170) {
      toPerch.normalize();
      if (dir.dot(toPerch) > 0.965) {
        const destination=clearGrappleLanding(perch.clone().add(new THREE.Vector3(0,0.8,0)),origin);
        if(destination)return destination;
      }
    }
  }

  const ray = new THREE.Ray(origin, dir);
  const hit = new THREE.Vector3();
  let distance = 170, destination = null;
  for (const box of grappleBounds(origin, distance)) {
    if (box.noGrapple || !ray.intersectBox(box, hit)) continue;
    const d = hit.distanceTo(origin);
    if (d < 2 || d > distance) continue;
    distance = d;
    destination = new THREE.Vector3(
      THREE.MathUtils.clamp(hit.x, box.min.x+1.5, box.max.x-1.5), box.max.y+1.1,
      THREE.MathUtils.clamp(hit.z, box.min.z+1.5, box.max.z-1.5));
  }
  return destination?clearGrappleLanding(destination,origin):null;
}

function triggerGrapple() {
  if (shockSlamPending || grappleActive || crime.wounds>=4 || grappleCooldown>0) return;
  const dest = findGrappleDestination();
  if (!dest) return;
  grappleCooldown=selectedGear==='grapple'?0:3.5;
  const pink=selectedCharacter==='joker';
  cableMat.color.setHex(pink?0xff319d:0x07090b);
  cableMat.emissive.setHex(pink?0xd90062:0x010102);
  steel.color.copy(cableMat.color);reticleMat.color.setHex(pink?0xff3699:0x202632);
  grappleAge = 0;
  grappleTarget.copy(dest);
  grappleActive = true;
  grounded = false;
  gliding = false;
  anchorMarker.position.copy(grappleTarget);
  anchorMarker.position.y += 0.15;
  anchorMarker.visible = true;
}

function triggerShock() {
  shockCooldown=selectedGear==='shock'?2:4;
  gadgetPose = 'shock';
  gadgetPoseStart = clock.elapsedTime;
  if (!grounded) {
    shockSlamPending = true;
    gliding = false;
    grappleActive = false;
    grappleCable.visible = false;
    anchorMarker.visible = false;
    playerVel.y = -24;
    return;
  }
  emitShockImpact();
}

function emitShockImpact() {
  crime.shock();
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.72, 1.0, 64),
    new THREE.MeshBasicMaterial({ color: selectedCharacter==='joker'?0xff309c:0x55edff, side: THREE.DoubleSide, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(playerPos.x, playerPos.y + 0.2, playerPos.z);
  scene.add(ring);
  const sparks = new THREE.Group(); sparks.position.copy(playerPos); sparks.position.y += 0.18; scene.add(sparks);
  const boltMat = new THREE.LineBasicMaterial({ color: selectedCharacter==='joker'?0xff309c:0x8ffaff, transparent: true, opacity: 0.95 });
  for (let b = 0; b < 12; b++) { const a = b * Math.PI / 6, pts = []; for (let j = 0; j <= 6; j++) { const r = 0.5 + j * 0.58; const jitter = j === 0 || j === 6 ? 0 : (Math.random() - 0.5) * 0.45; pts.push(new THREE.Vector3(Math.cos(a + jitter) * r, 0.08 + Math.random() * 0.12, Math.sin(a + jitter) * r)); } sparks.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), boltMat)); }
  for (let i = 0; i < 24; i++) { const spark = new THREE.Mesh(new THREE.SphereGeometry(0.045, 5, 4), new THREE.MeshBasicMaterial({ color: selectedCharacter==='joker'?0xff309c:0xa9ffff })); const a = Math.random() * Math.PI * 2; spark.position.set(Math.cos(a) * (0.4 + Math.random() * 1.1), 0.1 + Math.random() * 0.8, Math.sin(a) * (0.4 + Math.random() * 1.1)); sparks.add(spark); }

  const born = clock.elapsedTime;
  const flash = new THREE.PointLight(0x42dfff, 4.5, 28, 1.6);
  flash.position.copy(playerPos).y += 1.4; scene.add(flash);
  const tick = () => { const age = clock.elapsedTime - born; ring.scale.setScalar(1 + age * 13); sparks.scale.setScalar(1 + age * 7); sparks.rotation.y += 0.035; ring.material.opacity = Math.max(0, 0.95 - age * 1.5); flash.intensity = Math.max(0, 4.5 - age * 10); if (age > 0.65) { scene.remove(ring); scene.remove(flash); scene.remove(sparks); return; } requestAnimationFrame(tick); }; requestAnimationFrame(tick);
}

function triggerSmoke() {
  crime.smoke();
  smokeCooldown=selectedGear==='smoke'?4:8;
  gadgetPose = 'smoke';
  gadgetPoseStart = clock.elapsedTime;
  const cloud=new THREE.Group();
  if(activeSmokeCloud)scene.remove(activeSmokeCloud);
  const smokeCanvas=document.createElement('canvas');
  smokeCanvas.width=smokeCanvas.height=128;
  const ctx=smokeCanvas.getContext('2d'),gradient=ctx.createRadialGradient(64,64,5,64,64,62);
  gradient.addColorStop(0,'rgba(223,231,238,0.96)');
  gradient.addColorStop(0.36,'rgba(178,190,204,0.66)');
  gradient.addColorStop(0.76,'rgba(104,115,139,0.29)');
  gradient.addColorStop(1,'rgba(60,72,92,0)');
  ctx.fillStyle=gradient;ctx.fillRect(0,0,128,128);
  const texture=new THREE.CanvasTexture(smokeCanvas);
  for(let i=0;i<24;i++){
    const material=new THREE.SpriteMaterial({map:texture,color:i%3===0?0xa6adb9:0x68758d,transparent:true,opacity:0.85,depthWrite:false});
    const puff=new THREE.Sprite(material);
    const radius=i<5?0.5:1.2+(i%5)*0.48;
    puff.position.set(Math.sin(i*2.4)*radius,(i%5)*0.52,Math.cos(i*2.4)*radius);
    puff.scale.set(3.2+(i%3)*0.55,3.5+(i%4)*0.45,1);
    cloud.add(puff);
  }
  cloud.position.copy(playerPos);cloud.position.y+=0.65;
  scene.add(cloud);activeSmokeCloud=cloud;
  const born=clock.elapsedTime;
  function animateSmoke(){
    const age=clock.elapsedTime-born;
    cloud.scale.setScalar(0.72+0.75*THREE.MathUtils.smoothstep(age,0,0.55));
    cloud.position.y+=0.004;
    cloud.children.forEach((p,i)=>{
      p.material.opacity=0.85*(1-THREE.MathUtils.smoothstep(age,2.25,3));
      p.position.x+=Math.sin(age*1.5+i)*0.004;
    });
    if(age<3)requestAnimationFrame(animateSmoke);
    else{
      scene.remove(cloud);if(activeSmokeCloud===cloud)activeSmokeCloud=null;
      for(const puff of cloud.children)puff.material.dispose();
      texture.dispose();
    }
  }
  requestAnimationFrame(animateSmoke);

}

function getDynamicColliders() {
  const dynamicBoxes=nearby(playerPos,16).filter(b=>b.max.y>=playerPos.y-16 && b.min.y<=playerPos.y+17);
  for (let c = 0; c < cars.length; c++) {
    const car = cars[c];
    if (car === driving.car || (playerHeli.riding&&car.mesh===playerHeli.unit.mesh)) continue;
    const { x: cx, y: cy, z: cz } = car.mesh.position;
    if (Math.abs(cx-playerPos.x)>14 || Math.abs(cz-playerPos.z)>14) continue;
    const yaw = car.mesh.rotation.y;
    const cos = Math.abs(Math.cos(yaw)), sin = Math.abs(Math.sin(yaw));
    const hw = car.halfW * cos + car.halfD * sin;
    const hd = car.halfW * sin + car.halfD * cos;
    const tilt = Math.abs(Math.sin(car.mesh.rotation.z)) * car.halfW;
    const bounds = new THREE.Box3(
      new THREE.Vector3(cx - hw, cy - tilt, cz - hd),
      new THREE.Vector3(cx + hw, cy + car.height + tilt, cz + hd)
    );
    bounds.noGrapple = true;
    dynamicBoxes.push(bounds);
  }
  function dynamicPerson(p,halfW=0.31,height=1.72){
    if(Math.abs(p.x-playerPos.x)>9 || Math.abs(p.z-playerPos.z)>9 || Math.abs(p.y-playerPos.y)>4)return;
    const b=new THREE.Box3(new THREE.Vector3(p.x-halfW,p.y,p.z-halfW),new THREE.Vector3(p.x+halfW,p.y+height,p.z+halfW));
    b.noGrapple=true;dynamicBoxes.push(b);
  }
  for(const sample of civilians)dynamicPerson(sample.position,sample.radius??.34,sample.height??1.82);
  for(const dog of dogs)dynamicPerson(dog.position,dog.radius,dog.height);
  for(const p of crime.actorPositions)dynamicPerson(p,0.36,2);

  if(crime.objectiveSolid)dynamicBoxes.push(crime.objectiveSolid);
  for(const b of crime.crimeSceneBounds)if(b.distanceToPoint(playerPos)<16)dynamicBoxes.push(b);
  dynamicBoxes.push(...boatBounds(playerPos));
  for(const b of sportsBounds())if(b.distanceToPoint(playerPos)<16)dynamicBoxes.push(b);
  for(const u of crime.airUnits){
    if(!u.mesh.visible||(playerHeli.riding&&u===playerHeli.unit))continue;
    const p=u.mesh.position;
    if(Math.abs(p.x-playerPos.x)<12&&Math.abs(p.z-playerPos.z)<12&&Math.abs(p.y-playerPos.y)<8)
      dynamicBoxes.push(new THREE.Box3(new THREE.Vector3(p.x-4,p.y-1.3,p.z-4),new THREE.Vector3(p.x+4,p.y+2.4,p.z+4)));
  }
  return dynamicBoxes;
}

function resolveCollisions(pos, vel, activeColliders,stepDt=lastDt) {
  const wasGrounded=grounded;
  // Only a grounded walker can step up. A rising grapple must hit the
  // side of narrow objects even when its feet are near the upper edge.
  const step=wasGrounded && vel.y<=0 ? STEP_HEIGHT : 0;
  grounded = false;

  pos.x += vel.x * stepDt;
  for (let i = 0; i < activeColliders.length; i++) {
    const b = activeColliders[i];
    if(b.bridgeDeck)continue;
    if (
      pos.y + PLAYER_HEIGHT > b.min.y &&
      pos.y < b.max.y - step &&
      pos.z + PLAYER_RADIUS > b.min.z &&
      pos.z - PLAYER_RADIUS < b.max.z
    ) {
      if (vel.x > 0 && pos.x + PLAYER_RADIUS > b.min.x && pos.x - PLAYER_RADIUS < b.min.x) {
        pos.x = b.min.x - PLAYER_RADIUS;
        vel.x = 0;
      } else if (vel.x < 0 && pos.x - PLAYER_RADIUS < b.max.x && pos.x + PLAYER_RADIUS > b.max.x) {
        pos.x = b.max.x + PLAYER_RADIUS;
        vel.x = 0;
      }
    }
  }

  pos.z += vel.z * stepDt;
  for (let i = 0; i < activeColliders.length; i++) {
    const b = activeColliders[i];
    if(b.bridgeDeck)continue;
    if (
      pos.y + PLAYER_HEIGHT > b.min.y &&
      pos.y < b.max.y - step &&
      pos.x + PLAYER_RADIUS > b.min.x &&
      pos.x - PLAYER_RADIUS < b.max.x
    ) {
      if (vel.z > 0 && pos.z + PLAYER_RADIUS > b.min.z && pos.z - PLAYER_RADIUS < b.min.z) {
        pos.z = b.min.z - PLAYER_RADIUS;
        vel.z = 0;
      } else if (vel.z < 0 && pos.z - PLAYER_RADIUS < b.max.z && pos.z + PLAYER_RADIUS > b.max.z) {
        pos.z = b.max.z + PLAYER_RADIUS;
        vel.z = 0;
      }
    }
  }

  const previousY = pos.y;
  pos.y += vel.y * stepDt;
  let bridgeFloor=null,bridgeCeiling=null;
  for (let i = 0; i < activeColliders.length; i++) {
    const b = activeColliders[i];
    if(b.bridgeDeck){
      const floor=b.surfaceY(pos.x,pos.z);
      if(floor!==null){
        bridgeFloor=floor;
        bridgeCeiling=b.undersideY(pos.x,pos.z);
      }
      continue;
    }
    if (
      pos.x + PLAYER_RADIUS > b.min.x &&
      pos.x - PLAYER_RADIUS < b.max.x &&
      pos.z + PLAYER_RADIUS > b.min.z &&
      pos.z - PLAYER_RADIUS < b.max.z
    ) {
      if (vel.y <= 0 && pos.y <= b.max.y && previousY >= b.max.y - step) {
        pos.y = b.max.y;
        vel.y = 0;
        grounded = true;
        gliding = false;
      } else if (vel.y > 0 && pos.y + PLAYER_HEIGHT >= b.min.y && pos.y < b.min.y) {
        pos.y = b.min.y - PLAYER_HEIGHT;
        vel.y = 0;
      }
    }
  }
  if(bridgeFloor!==null) {
    const closeToDeck=previousY>=bridgeFloor-STEP_HEIGHT;
    const descendingRamp=wasGrounded && !grounded && previousY-bridgeFloor<=STEP_HEIGHT;
    if(vel.y<=0 && closeToDeck && (pos.y<=bridgeFloor || descendingRamp)) {
      pos.y=bridgeFloor;
      vel.y=0;
      grounded=true;
      gliding=false;
    } else if(!closeToDeck && pos.y+PLAYER_HEIGHT>bridgeCeiling && pos.y<bridgeFloor) {
      // The underside slopes down towards shore, even for level flight.
      pos.y=bridgeCeiling-PLAYER_HEIGHT;
      vel.y=Math.min(0,vel.y);
    }
  }

  for(let iteration=0;iteration<2;iteration++){
    for(const b of activeColliders){
      if(b.bridgeDeck || pos.y>=b.max.y-1e-6 || pos.y+PLAYER_HEIGHT<=b.min.y ||
        pos.x+PLAYER_RADIUS<=b.min.x || pos.x-PLAYER_RADIUS>=b.max.x ||
        pos.z+PLAYER_RADIUS<=b.min.z || pos.z-PLAYER_RADIUS>=b.max.z)continue;
      const choices=[
        ['x',b.min.x-PLAYER_RADIUS-pos.x],['x',b.max.x+PLAYER_RADIUS-pos.x],
        ['z',b.min.z-PLAYER_RADIUS-pos.z],['z',b.max.z+PLAYER_RADIUS-pos.z]
      ];
      choices.sort((a,b)=>Math.abs(a[1])-Math.abs(b[1]));
      const [axis,offset]=choices[0];
      pos[axis]+=offset;vel[axis]=0;
    }
  }

}

const cableStart = new THREE.Vector3(), direction = new THREE.Vector3();
const armAxis = new THREE.Vector3(0.53,-0.48,0.15).normalize();
const aimRotation = new THREE.Quaternion();
const throwAim = new THREE.Vector3();
const hook = new THREE.Group();
const steel = new THREE.MeshStandardMaterial({color:0x536476,metalness:0.72,roughness:0.26});
hook.add(new THREE.Mesh(new THREE.BoxGeometry(0.12,0.12,0.42),steel));
const claw = new THREE.BoxGeometry(0.05,0.05,0.23);
for (let i=0;i<3;i++) {
  const tine=new THREE.Mesh(claw,reticleMat);
  const angle=i*2*Math.PI/3;
  tine.position.set(Math.cos(angle)*0.11,Math.sin(angle)*0.11,0.09);
  tine.rotation.set(0,-0.82,angle,'ZYX');
  hook.add(tine);
}
hook.visible = false;
scene.add(hook);
let grappleAge = 0;
function pullGrapple(dt) {
  const previousAge=grappleAge;
  grappleAge+=dt;
  if(previousAge<releaseTime&&grappleAge>=releaseTime)playFlightSound('grapple');
  if(previousAge<latchTime&&grappleAge>=latchTime)playFlightSound('latch');
  direction.subVectors(grappleTarget,playerPos);
  const distance = direction.length();
  if (distance < 0.5 || grappleAge > 5) {
    grappleActive = anchorMarker.visible = false;
    playerVel.set(0,distance < 1.1 ? 3 : 0,0);
    return;
  }
  // Extend the hook first, then reel in. Limit travel at the roof lip.
  // Accelerate vertically first on steep pulls so the last metre clears the coping.
  if (direction.y > 0) direction.y += Math.min(3, Math.hypot(direction.x,direction.z)*0.35);
  const speed=76*crime.movementFactor*THREE.MathUtils.smoothstep(grappleAge,latchTime,latchTime+0.30);
  playerVel.copy(direction).multiplyScalar(Math.min(speed/direction.length(),1/dt));
}

function updateCableVisual(dt) {
  hook.visible = grappleCable.visible = grappleActive;
  if (!grappleActive && !zipline.riding) return;
  const target = zipline.riding ? direction.copy(playerPos).addScaledVector(up,3.5) : grappleTarget;
  if (useGLB && selectedCharacter === 'batman' && batRig) {
    const {chest,uaP,faP} = batRig;
    chest.updateWorldMatrix(true,false);
    const aim = chest.worldToLocal(cableStart.copy(target)).sub(uaP.position).normalize();
    aimThroughThrow(aim,grappleActive?grappleAge:null,throwAim);
    aimRotation.setFromUnitVectors(armAxis,aim);
    uaP.quaternion.slerp(aimRotation, 1-Math.exp(-36*dt));
    faP.rotation.x *= Math.exp(-32*dt);
    faP.updateWorldMatrix(true,false);
    faP.localToWorld(cableStart.set(0.27,-0.23,0.07));
  } else if (useGLB && selectedCharacter === 'joker') jokerRig.bones.rightHand.getWorldPosition(cableStart);
  else {
    rig.rightArm.elbow.updateWorldMatrix(true,false);
    rig.rightArm.elbow.localToWorld(cableStart.set(0,-0.37,0));
  }
  if (!grappleActive) return;
  const flight=THREE.MathUtils.smoothstep(grappleAge,releaseTime,latchTime);
  hook.visible=grappleAge>=0.11;
  grappleCable.visible = flight>0;
  hook.position.copy(cableStart).lerp(grappleTarget,flight);
  hook.position.y += Math.sin(Math.PI*flight)*Math.min(3,cableStart.distanceTo(grappleTarget)*0.08);
  hook.lookAt(cableStart);
  hook.rotateZ(flight*Math.PI*2);
  grappleCable.position.copy(cableStart).lerp(hook.position,0.5);
  grappleCable.scale.z = Math.max(0.001,cableStart.distanceTo(hook.position));
  grappleCable.lookAt(hook.position);
}

function updateShowcase(dt){
  if(showcase.active && !deployed && characterReady() && !driving.car && !playerHeli.riding){
    showcase.update(dt,selectedCharacter==='joker',useGLB?visual:rig.root,
      useGLB?batRig:null,jokerRig?.bones,rig);
  }
}

function updateSimulation(dt) {
  showcase.restore();
  updateHarbor(dt,deployed && grounded && !driving.car && !zipline.riding?playerPos:null);
  const riding=zipline.riding;
  const beforeRide=riding?playerPos.clone():null;
  zipline.update(dt,playerPos,deployed);
  if(beforeRide){
    const distance=beforeRide.distanceTo(playerPos);
    const obstacles=nearby(playerPos,distance+PLAYER_RADIUS);
    const steps=Math.max(1,Math.ceil(distance/.28));
    const sample=new THREE.Vector3();
    for(let i=1;i<=steps;i++){
      sample.lerpVectors(beforeRide,playerPos,i/steps);
      if(!obstacles.some(b=>!b.bridgeDeck && b.max.y>sample.y+1e-5 && b.min.y<sample.y+PLAYER_HEIGHT &&
        sample.x+PLAYER_RADIUS>b.min.x&&sample.x-PLAYER_RADIUS<b.max.x&&sample.z+PLAYER_RADIUS>b.min.z&&sample.z-PLAYER_RADIUS<b.max.z))continue;
      zipline.stop();playerPos.copy(beforeRide);playerVel.set(0,-1,0);break;
    }
  }
  if(deployed){
    const wasFlying=playerHeli.riding;
    playerHeli.update(dt,keys,playerPos);
    if(wasFlying&&!playerHeli.riding){yaw+=vehicleLookYaw;vehicleLookYaw=0;keys.delete('MouseFire');syncCharacterVisibility();}
    if(keys.has('MouseFire'))playerHeli.fire(crime.attackAircraft);
  }
  if(playerHeli.riding){grounded=false;playerVel.set(0,0,0);}
  if (driving.car && deployed) driving.update(dt,keys,playerPos,crime.movementFactor);
  const onFoot=deployed&&!driving.car&&!playerHeli.riding&&!zipline.riding&&!grappleActive;
  prepareJump(dt,onFoot);
  updateTraffic(dt,playerPos,selectedMode==='roam',driving.car?driving.speed:0,onFoot,PLAYER_RADIUS);
  if (grappleActive) pullGrapple(dt);
  const activeColliders = getDynamicColliders();

  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));

  if (deployed && !riding && !driving.car && !playerHeli.riding) {
    let moveF = 0;
    let moveR = 0;
    if (keys.has('KeyW')) moveF += 1;
    if (keys.has('KeyS')) moveF -= 1;
    if (keys.has('KeyD')) moveR += 1;
    if (keys.has('KeyA')) moveR -= 1;

    const wish = new THREE.Vector3()
      .addScaledVector(forward, moveF)
      .addScaledVector(right, moveR);
    if (wish.lengthSq() > 0) wish.normalize();

    const speed=(keys.has('ShiftLeft') || keys.has('ShiftRight')?15.5:grounded?4.5:10.5)*crime.movementFactor;
    if (!grappleActive) {
      const accel = grounded ? 14 : gliding ? 6.5 : 8.5;
      playerVel.x = THREE.MathUtils.lerp(playerVel.x, wish.x * speed, Math.min(1, accel * dt));
      playerVel.z = THREE.MathUtils.lerp(playerVel.z, wish.z * speed, Math.min(1, accel * dt));

      if (!grounded) {
        if (gliding) {
          playerVel.y = Math.max(playerVel.y - 4.5 * dt, -2.6);
          playerVel.x += forward.x * 5.0 * dt;
          playerVel.z += forward.z * 5.0 * dt;
        } else {
          let gravityTime=dt;
          if(apexTimer>0 && playerVel.y<=26*dt && playerVel.y>=0){
            const held=Math.min(apexTimer,dt-playerVel.y/26);
            gravityTime-=held;
            apexTimer-=held;
          }
          playerVel.y-=26*gravityTime;
          if(Math.abs(playerVel.y)<1e-6)playerVel.y=0;
        }
      }
    }
  }

  if (deployed && !riding && !driving.car && !playerHeli.riding) {
    const steps=Math.max(1,Math.ceil(playerVel.length()*dt/0.28));
    for(let i=0;i<steps;i++)resolveCollisions(playerPos,playerVel,activeColliders,dt/steps);
    if(grappleActive && grappleAge>latchTime+0.45 && playerVel.length()<0.8 &&
      playerPos.distanceTo(grappleTarget)>5){
      grappleActive=false;anchorMarker.visible=false;
    }
    // If a jump or glide ends in the harbor, return to the nearest clear quay.
    // The water is decorative and cannot be used as a walking surface.
    const outsideIsland = Math.max(Math.abs(playerPos.x), Math.abs(playerPos.z)) > islandHalf;
    if (outsideIsland && playerPos.y <= waterLevel) {
      const edge = Math.max(Math.abs(playerPos.x), Math.abs(playerPos.z));
      const safeEdge = edge > mainlandOuter ? mainlandOuter-5
        : edge > (islandHalf+mainlandEdge)/2 ? mainlandEdge+5 : islandHalf-5;
      playerPos.multiplyScalar(safeEdge/edge);
      playerPos.y = 0.2;
      playerVel.set(0, 0, 0);
      grounded = false;
      gliding = false;
      grappleActive = false;
      shockSlamPending = false;
      grappleCable.visible = false;
      anchorMarker.visible = false;
      maxFall = 0;
      landKick = 0;
    }
  }
  if (deployed && shockSlamPending && grounded) {
    shockSlamPending = false;
    gadgetPose = 'shock';
    gadgetPoseStart = clock.elapsedTime;
    impactShake = Math.max(impactShake, 0.45);
    emitShockImpact();
  }


  const horizSpeed = Math.hypot(playerVel.x, playerVel.z);
  if (grappleActive) { const aim = Math.atan2(grappleTarget.x - playerPos.x, grappleTarget.z - playerPos.z); let ad = Math.atan2(Math.sin(aim - facing), Math.cos(aim - facing)); facing += ad * Math.min(1, dt * 9); }
  if(gear.mode && !crime.onAccidentDuty && deployed && !grappleActive && !driving.car && !zipline.riding){
    const diff=yaw+Math.PI-facing;
    facing+=Math.atan2(Math.sin(diff),Math.cos(diff))*(1-Math.exp(-18*dt));
  }else if (horizSpeed > 0.6) {                      // the model's front is +z, so turn it toward the direction of travel
    const target = Math.atan2(playerVel.x, playerVel.z);
    let diff = target - facing;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    facing += diff * Math.min(1, 14 * dt);
  }
  const missionAction=deployed&&!playerHeli.riding?crime.activity:null;
  if(missionAction?.point&&grounded&&horizSpeed<1.2&&!grappleActive&&!driving.car&&missionAction.point.distanceToSquared(playerPos)>.05){
    const turn=Math.atan2(missionAction.point.x-playerPos.x,missionAction.point.z-playerPos.z)-facing;
    facing+=Math.atan2(Math.sin(turn),Math.cos(turn))*Math.min(1,dt*10);
  }
  rig.root.position.copy(playerPos);
  rig.root.rotation.y = deployed ? facing : yaw;
  updateLandingPose(dt);
  const garmentRig=selectedCharacter==='joker'?jokerRig?.bones:batRig;
  const fabric=garmentRig?.soak;
  if(fabric && deployed){
    let rain=scene.userData.rainIntensity;
    if(driving.car || playerHeli.riding)rain=0;
    else if(rain>0){
      const {x,y,z}=playerPos;
      for(const box of activeColliders){
        if(box.min.y>y+PLAYER_HEIGHT && x>=box.min.x && x<=box.max.x && z>=box.min.z && z<=box.max.z){
          rain=0;
          break;
        }
      }
    }
    fabric.value=wetnessAfter(fabric.value,rain,dt);
  }
  const motion=selectedCharacter==='joker'?jokerMotion:batMotion;
  const lost=!gameOver.hidden && crime.failed?.kind!=='win';
  const walkingPose=!!motion && useGLB && onFoot && grounded && !shockSlamPending &&
    !(gadgetPose && clock.elapsedTime-gadgetPoseStart<(gadgetPose==='shock'?.6:.45));
  motion?.restore();
  if(!useGLB || driving.car || playerHeli.riding || (!deployed&&!lost))motion?.reset();
  if(playerHeli.riding){const desiredYaw=playerHeli.yaw+Math.PI;yaw+=Math.atan2(Math.sin(desiredYaw-yaw),Math.cos(desiredYaw-yaw))*(1-Math.exp(-dt*7));}
  else if (driving.car) {
    const desiredYaw = driving.car.mesh.rotation.y - Math.PI/2;
    yaw += Math.atan2(Math.sin(desiredYaw-yaw), Math.cos(desiredYaw-yaw)) * (1-Math.exp(-dt*9));
  } else if (useGLB) {
    animateModel(dt, deployed ? horizSpeed : 0,walkingPose);
  } else if (selectedCharacter === 'batman') {
    animateVigilante(rig, { speed: deployed ? horizSpeed : 0, grounded: !deployed || grounded, gliding: deployed && (gliding||diving()), land:landKick, verticalSpeed:playerVel.y, grappleActive, grappleThrowElapsed: grappleAge, time: clock.elapsedTime, dt });
  }

  // Spin about the hips rather than the feet, with a tucked midair pose
  // and a smooth extension before touchdown. Normal glide/grapple poses win.
  if(flipAge>=0){
    if(!deployed||grounded||grappleActive||zipline.riding||playerHeli.riding||gliding||shockSlamPending||driving.car)flipAge=-1;
    else{flipAge+=dt;if(flipAge>=flipDuration)flipAge=-1;}
  }
  if(flipLanding&&grounded){playFlightSound('landJump');flipLanding=false;landKick=Math.max(landKick,.42);}
  if(grappleActive||playerHeli.riding||driving.car)flipLanding=false;
  if(flipAge>=0){
    // The flip pauses with vertical motion at the apex.
    const progress=THREE.MathUtils.clamp((flipAge-(apexHold-apexTimer))/(flipDuration-apexHold),0,1),tuck=Math.sin(Math.PI*progress),angle=2*Math.PI*THREE.MathUtils.smoothstep(progress,0,1);
    poseFlip(angle,tuck,flipStyle,playerPos.y);
  }
  if(lost){
    fallAge+=dt;
    const k=THREE.MathUtils.smoothstep(fallAge,0,0.86);
    visual.rotation.y=facing;
    visual.rotation.x=k*1.49;
    visual.position.y=playerPos.y+HIP*(1-0.78*k);
    rig.root.rotation.x=k*1.49;
  }
  if(useGLB && motion && !driving.car && !playerHeli.riding && (deployed || lost)){
    const state=lost?'down':walkingPose?'ground':grappleActive||zipline.riding?'cable':
      gliding||diving()?'flight':grounded?'gadget':'air';
    motion.update(dt,{pos:playerPos,yaw:facing,ground:walkingPose,verticalSpeed:playerVel.y,
      rain:scene.userData.rainIntensity,
      anticipation:jumpTimer?THREE.MathUtils.smoothstep(1-jumpTimer/jumpPrep,0,.86):0,
      land:landKick,wounds:crime.wounds,down:lost,state,colliders:activeColliders,onStep:footsteps.step});
  }
  const arm=selectedCharacter==='joker'?jokerRig?.bones.rightArm:useGLB?batRig?.uaP:rig.rightArm.shoulder;
  const gadgetBusy=gadgetPose&&clock.elapsedTime-gadgetPoseStart<(gadgetPose==='shock'?.6:.45);
  const phonePosed=callPhone.update(dt,{joker:selectedCharacter==='joker',batRig:useGLB?batRig:null,jokerRig,fallback:rig,interrupted:!deployed||(!grounded&&Math.abs(playerVel.y)>3)||Boolean(driving.car)||playerHeli.riding||grappleActive||crime.action>0||gadgetBusy,onCall:()=>{if(!playerHeli.call(playerPos))heliNotice=performance.now()+3500;}});
  const terminal=crime.hacking;
  hackingDevice.update(dt,{active:terminal.active,interrupted:!deployed||!grounded||phonePosed||playerHeli.riding||(selectedCharacter==='batman'&&useGLB&&!batRig)||Boolean(driving.car)||grappleActive||zipline.riding||shockSlamPending||gadgetBusy||crime.action>0||Boolean(missionAction&&missionAction.kind!=='carry'),
    joker:selectedCharacter==='joker',batRig:useGLB?batRig:null,jokerRig,fallback:rig,tap:terminal.tap,progress:terminal.progress});
  missionPoseBlend=THREE.MathUtils.damp(missionPoseBlend,missionAction?1:0,12,dt);
  const missionPosed=Boolean(missionAction&&!phonePosed&&!playerHeli.riding&&!hackingDevice.pose&&!crime.action&&!gadgetBusy&&!grappleActive&&!zipline.riding&&!driving.car&&
    poseMissionAction(missionAction,{blend:missionPoseBlend,joker:selectedCharacter==='joker',batRig:useGLB?batRig:null,jokerRig,fallback:rig,visual,grounded,speed:horizSpeed}));
  if (!grappleActive && !zipline.riding) combatPose(arm,crime.action);
  footsteps.update(dt,deployed);
  fabricDrops.update(dt,deployed && useGLB && !driving.car && !playerHeli.riding && !zipline.riding ? garmentRig : null,
    playerVel,grounded,flipAge>=0 && playerVel.y>0,grappleActive && grappleAge>=latchTime,activeColliders);
  updateCableVisual(dt);
  rush(dt,grappleActive ? Math.min(1,playerVel.length()/66) : zipline.riding ? 0.32 : diving()?Math.min(1,-playerVel.y/44):0);
  const armed=deployed && !phonePosed && !playerHeli.riding && !driving.car && !zipline.riding && !grappleActive && !gliding && !(selectedCharacter==='joker' && diving()) && !shockSlamPending && !crime.action && !hackingDevice.pose && !missionPosed;
  if(armed && gear.mode && arm){
    arm.rotation.x=-1.47+pitch;
    arm.rotation.z=0;
  }
  gear.update(dt,armed);
  if(armed && gear.mode===2){camera.fov=32;camera.updateProjectionMatrix();}
  const pivot = new THREE.Vector3(playerPos.x, playerPos.y + (playerHeli.riding ? 2.5 : driving.car ? 1.4 : deployed ? 1.85 * HERO_SCALE : MODEL_HEIGHT * 0.53), playerPos.z);
  // Slide beside the firing shoulder, keeping the gauntlet clear of the cape.
  const interactionView=Math.max(phonePosed ? .7 : 0,hackingDevice.pose,missionPosed&&!crime.onAccidentDuty?(missionAction.kind==='carry' ? .40 : .78):0);
  hackView=THREE.MathUtils.damp(hackView,interactionView*(1-Math.min(1,horizSpeed/3)),8,dt);
  shoulderOffset += ((grappleActive ? -1.65 : (hackingDevice.pose||missionPosed||phonePosed) ? (phonePosed?-.60:.60)*hackView : armed && gear.mode ? 1.25 : 0) - shoulderOffset) * (1-Math.exp(-dt*14));
  if(shoulderOffset){
    const side=right.clone().multiplyScalar(Math.sign(shoulderOffset));
    pivot.addScaledVector(side,clearViewDistance(pivot,side,Math.abs(shoulderOffset),activeColliders));
  }
  // Leave the left side of the live city view open for loadout cards.
  const preview = !deployed && gameOver.hidden && window.innerWidth > 650;
  // Shift the subject by a fraction of the viewport, independent of aspect ratio.
  const previewOffset = preview ? -camera.getFilmWidth() * Math.tan(camera.fov*Math.PI/360) * camera.aspect * .52 : 0;
  if (camera.filmOffset !== previewOffset) {
    camera.filmOffset = previewOffset;
    camera.updateProjectionMatrix();
  }
  const cameraDistance = playerHeli.riding ? 14 : driving.car ? 10.5 : preview ? 4.25 : gliding ? 8.8 : CAM_DIST-.75*hackView;
  flightView=THREE.MathUtils.damp(flightView,gliding?1:diving() ? .6 : 0,6,dt);
  const viewPitch=THREE.MathUtils.clamp(pitch+flightView*0.35+hackView*.14,-1.25,1.25);
  const viewYaw=yaw+(driving.car||playerHeli.riding?vehicleLookYaw:0)+hackView*.94*(phonePosed?-1:1);
  const camOffset = new THREE.Vector3(
    Math.sin(viewYaw) * Math.cos(viewPitch),
    Math.sin(viewPitch),
    Math.cos(viewYaw) * Math.cos(viewPitch)
  ).multiplyScalar(cameraDistance);

  // Sweep the whole camera boom so a thin rail cannot fall between
  // point samples. Retract immediately, ease back out once clear.
  const probeDir = camOffset.normalize();
  const targetDist=clearViewDistance(pivot,probeDir,cameraDistance,activeColliders);
  smoothedCamDist=Math.min(targetDist,THREE.MathUtils.lerp(smoothedCamDist,targetDist,Math.min(1,14*dt)));
  impactShake = Math.max(0, impactShake - dt * 1.9);
  camera.position.copy(pivot).addScaledVector(probeDir, smoothedCamDist);
  if (settings.shake && impactShake > 0) { camera.position.x += (Math.random() - 0.5) * impactShake; camera.position.y += (Math.random() - 0.5) * impactShake * 0.7; }
  camera.lookAt(pivot);
  updateShowcase(dt);

  const canGrapple = grappleCooldown<=0 && crime.wounds<4 && deployed && !driving.car && !playerHeli.riding && !zipline.riding && !grappleActive && Boolean(findGrappleDestination());
  grappleBadge.classList.toggle('active', canGrapple);

  if (!driving.car) stateReadout.classList.remove('speeding');
  let status;
  if (!deployed) {
    status = 'LOADOUT STANDBY';
  } else if(playerHeli.riding){
    status=playerHeli.status;
    const pad=playerHeli.markedPad;
    if(playerHeli.landingAssist)status+=' · LANDING ASSIST ACTIVE';
    else if(playerHeli.assistAvailable)status+=' · X ENGAGE LANDING ASSIST';
    else if(pad)status+=' · HELIPAD '+Math.round(pad.distanceTo(playerPos))+' M';
  }
  else if (driving.car) {
    const speed = Math.round(Math.abs(driving.speed)*3.6);
    const limit = speedLimit(playerPos);
    if(driving.impact)impactShake=driving.impact;
    status = driving.car.model + '  ·  ' + speed + ' KM/H  ·  LIMIT ' + limit + ' KM/H · '+(100-(driving.car.damage||0))+'%';
    if(driving.car.turnSignal)status+=' · '+(driving.car.turnSignal<0?'◀ LEFT SIGNAL':'RIGHT SIGNAL ▶');
    if(driving.car.reverseLights)status+=' · REVERSE';
    status+=driving.car.headlights===false?' · LIGHTS OFF':' · LIGHTS ON';
    if(crime.serviceTask)status+=' · '+crime.serviceTask.text;
    if(driving.repair>0)status+=' · GCPD SERVICE '+Math.ceil(driving.repair)+'s';
    else if(driving.car.onFire)status+=' · FIRE · G EXIT';
    else if(driving.car.towWaiting)status+=' · TOW HERE · G EXIT';
    else if(driving.car.recoveryPending)status+=' · ROAD SERVICE EN ROUTE';
    else if(driving.car.damage)status+=' · Repair shop marked';
    stateReadout.classList.toggle('speeding', speed > limit);
  } else if (zipline.riding) {
    status = 'ZIPLINE TO '+zipline.destination.toUpperCase()+' · SPACE TO DROP';
  } else if(playerHeli.phase!=='idle'){status=playerHeli.status+(playerHeli.landing?' · '+Math.round(playerHeli.landing.distanceTo(playerPos))+' M':'');}
  else if(callPhone.active){status='CALLING AIR SUPPORT';}
  else if(performance.now()<heliNotice){status='NO SAFE PICKUP · MOVE TO A HELIPAD OR OPEN STREET';}
  else if (!grappleActive && zipline.nearby(playerPos) >= 0) {
    status=zipline.nearby(playerPos)===0?'ZIPLINE HUB · 1 EAST · 2 BRISTOL · 3 COVENTRY · 4 DOCKS':'R · RETURN TO CENTRAL HUB';
  } else if (grappleActive) {
    status = 'GRAPPLING TO ROOFTOP';
  } else if (gliding) {
    status = 'CAPE GLIDE';
  } else if (!grounded) {
    status = diving()?'FREEFALL':'AIRBORNE';
  } else if (driving.closest(playerPos)) {
    const car=driving.closest(playerPos);
    status=car.owner && car.owner!==selectedCharacter?'RESTRICTED · '+car.owner.toUpperCase()+' ONLY':car.emergency && selectedCharacter==='joker'
      ? 'RESTRICTED VEHICLE · BATMAN ONLY' : 'G · ENTER '+driving.closest(playerPos).model.toUpperCase();
  } else {
    status = selectedMode==='roam'?'GOTHAM FREE ROAM':'PATROL ACTIVE';
  }
  if(!driving.car&&crime.onAccidentDuty&&crime.serviceTask)status=crime.serviceTask.text;
  if (stateReadout.textContent !== status) stateReadout.textContent = status;
  if(deployed){
    let readout=gearNames[selectedGear];
    if(!driving.car){
      if(grappleCooldown>0)readout+=' · E '+Math.ceil(grappleCooldown)+'s';
      if(shockCooldown>0)readout+=' · F '+Math.ceil(shockCooldown)+'s';
      if(smokeCooldown>0)readout+=' · Q '+Math.ceil(smokeCooldown)+'s';
    }
    if(gadgetReadout.textContent!==readout)gadgetReadout.textContent=readout;
  }
  let hints = playerHeli.riding ? helicopterControls : driving.car ? drivingControls : walkingControls;
  if(!driving.car&&crime.onAccidentDuty)hints+=' · X Work scene · J Hand off to GCPD';
  else if(!driving.car&&!playerHeli.riding)hints+=' · X Interact · T Call helicopter · Y Analyze · J Weapon'+(selectedCharacter==='joker'?' · Y Refill · G Steal':'');
  if (driving.car?.emergency) hints+=' · H Siren '+(driving.car.siren?'ON':'OFF');
  if(!crime.onAccidentDuty&&crime.serviceTask)hints+=' · X Service action';
  if(driving.car?.emergency==='police')hints+=' · J Accident / hand off · P Traffic stop / cancel';
  if (controlHints.textContent !== hints) controlHints.textContent = hints;
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

const clock = new THREE.Clock();
const introRole=Math.random()<0.5?'batman':'joker';
selectedCharacter=introRole;
loadJoker();
syncCharacterVisibility();
hud.style.visibility='hidden';
// Share the same hip pivot and tuck with gameplay jumps.
function poseFlip(angle,tuck,style,baseY){
  const j=selectedCharacter==='joker'?jokerRig?.bones:null,b=selectedCharacter==='batman'&&useGLB?batRig:null;
  const roll=style*angle,front=style?0:angle;
  if(useGLB){visual.rotation.x=front;visual.rotation.z=roll;visual.position.y=baseY+HIP+.14*tuck;}
  else{rig.root.rotation.x=0;rig.proceduralGroup.rotation.set(front,0,roll);rig.proceduralGroup.position.set(Math.sin(roll),1-Math.cos(angle),-Math.sin(front));}
  const legs=j?[j.rightThigh,j.leftThigh,j.rightShin,j.leftShin]:b?[b.thP,b.thN,b.shP,b.shN]:[rig.rightLeg.hip,rig.leftLeg.hip,rig.rightLeg.knee,rig.leftLeg.knee];
  const arms=j?[j.rightArm,j.leftArm,j.rightElbow,j.leftElbow]:b?[b.uaP,b.uaN,b.faP,b.faN]:[rig.rightArm.shoulder,rig.leftArm.shoulder,rig.rightArm.elbow,rig.leftArm.elbow];
  for(let i=0;i<2;i++){
    legs[i].rotation.x=THREE.MathUtils.lerp(legs[i].rotation.x,-1.62,tuck);
    legs[i+2].rotation.x=THREE.MathUtils.lerp(legs[i+2].rotation.x,1.98,tuck);
    arms[i].rotation.x=THREE.MathUtils.lerp(arms[i].rotation.x,-.78,tuck);
    arms[i].rotation.z=THREE.MathUtils.lerp(arms[i].rotation.z,(i===0?-1:1)*(b ? .78 : .28),tuck);
    arms[i+2].rotation.x=THREE.MathUtils.lerp(arms[i+2].rotation.x,-1.38,tuck);
  }
  const head=j?j.head:b?b.head:rig.head;if(head)head.rotation.x=THREE.MathUtils.lerp(head.rotation.x,.3,tuck);
}
function poseIntroHero(position,heading,speed,action,t,dt){
  stridePhase+=dt*Math.min(speed*1.88,8.3+4.5*THREE.MathUtils.smoothstep(speed,9,15));
  visual.position.copy(position).addScaledVector(up,HIP);
  visual.rotation.set(speed*.016,heading,0);
  visual.scale.setScalar(1);
  rig.root.position.copy(position);
  rig.root.rotation.y=heading;
  const j=selectedCharacter==='joker'?jokerRig?.bones:null;
  const b=selectedCharacter==='batman'&&useGLB?batRig:null;
  if(j){
    poseJoker(jokerRig,{dt,time:t,phase:stridePhase,speed,deployed:true,grounded:true,
      gliding:false,grappling:false,verticalSpeed:0,land:0,gadget:null,gadgetAge:0});
  }else if(b)animateBones(dt,speed,Math.min(1,speed/5),speed>5?1:0,t,true);
  else animateVigilante(rig,{speed,grounded:true,gliding:false,time:t,dt});
  if(!action)return;
  const {flight,bend,strike,laugh}=action;
  if(flight>0&&flight<1){
    const angle=2*Math.PI*THREE.MathUtils.smoothstep(flight,.02,.98);
    poseFlip(angle,Math.sin(Math.PI*flight),j?-1:0,position.y);
  }else if(!useGLB){
    rig.proceduralGroup.rotation.set(0,0,0);
    rig.proceduralGroup.position.set(0,0,0);
  }
  if(!j&&!b)return;
  const mix=(joint,x,w)=>joint.rotation.x=THREE.MathUtils.lerp(joint.rotation.x,x,w);
  if(bend){
    visual.position.y-=.42*bend;
    visual.rotation.x+=.48*bend;
    mix(j?.rightThigh??b.thP,-1.1,bend);
    mix(j?.leftThigh??b.thN,-.55,bend);
    mix(j?.rightShin??b.shP,1.42,bend);
    mix(j?.leftShin??b.shN,1.24,bend);
  }
  mix(j?.rightArm??b.uaP,j?-1.35:-.65,strike);
  mix(j?.rightElbow??b.faP,-.32,strike);
  if(j){
    mix(j.head,-.24+Math.sin(t*13)*.07,laugh);
    mix(j.chest,-.12+Math.sin(t*13)*.06,laugh);
    mix(j.rightArm,-.8,laugh);
    mix(j.rightElbow,-1.2,laugh);
    return j.rightHand.getWorldPosition(new THREE.Vector3());
  }
}
const introCar=introRole==='joker'?jokermobile:batmobile;
const intro=createIntro(scene,camera,introRole,introCar,poseIntroHero,dissolve,playFlightSound,()=>{
  rig.proceduralGroup.rotation.set(0,0,0);
  rig.proceduralGroup.position.set(0,0,0);
  selectedCharacter='batman';
  syncCharacterVisibility();
  playerPos.set(0,spawnY,10);
  visual.scale.setScalar(1);
  camera.fov=68;
  camera.updateProjectionMatrix();
  hud.style.visibility='';
  keys.clear();
  openModeSelection();
  updateLoadoutUI();
  // The intro's point light has now been removed. Compile the real gameplay
  // lighting variants and upload shared atlases before driving into traffic.
  trafficReady.then(views=>{
    if(deployed)return;
    const textures=new Set(glassTextures());
    for(const view of views)view.traverse(node=>{
      if(!node.isMesh)return;
      for(const mat of Array.isArray(node.material)?node.material:[node.material]){
        for(const key of ['map','normalMap','roughnessMap','metalnessMap','emissiveMap','aoMap']){
          if(mat[key])textures.add(mat[key]);
        }
      }
    });
    for(const texture of textures)renderer.initTexture(texture);
    renderer.compile(scene,camera);
  });
});

let lastDt = 0.016;
const helipadMarker=document.getElementById('helipadMarker');
const padProjection=new THREE.Vector3();
function updateHelipadMarker(){
  const pad=playerHeli.markedPad;
  helipadMarker.hidden=!deployed||!pad;
  if(helipadMarker.hidden)return;
  padProjection.copy(pad);padProjection.y+=2;padProjection.project(camera);
  const behind=padProjection.z>1;
  const side=behind?(padProjection.x>0?-1:1):padProjection.x;
  helipadMarker.style.left=THREE.MathUtils.clamp(50+side*50,12,88)+'%';
  helipadMarker.style.top=behind?'48%':THREE.MathUtils.clamp(50-padProjection.y*50,23,76)+'%';
  const distance=Math.round(pad.distanceTo(playerPos));
  const label=playerHeli.landingAssist?'H · LANDING ASSIST':'H · HELIPAD · '+distance+' M';
  if(helipadMarker.textContent!==label)helipadMarker.textContent=label;
}

const serviceMarker=document.getElementById('serviceMarker');
const serviceProjection=new THREE.Vector3();
function updateServiceMarker(){
  const task=crime.serviceTask;
  const point=task?.point;
  serviceMarker.hidden=!deployed||!point;
  if(serviceMarker.hidden)return;
  serviceProjection.copy(point);serviceProjection.y+=3;serviceProjection.project(camera);
  const behind=serviceProjection.z>1,side=behind?(serviceProjection.x>0?-1:1):serviceProjection.x;
  serviceMarker.style.left=THREE.MathUtils.clamp(50+side*50,12,88)+'%';
  serviceMarker.style.top=behind?'48%':THREE.MathUtils.clamp(50-serviceProjection.y*50,23,76)+'%';
  const label=task.label+' · '+Math.round(point.distanceTo(playerPos))+' M';
  if(serviceMarker.textContent!==label)serviceMarker.textContent=label;
}

const repairMarker=document.getElementById('repairMarker');
const repairProjection=new THREE.Vector3();
function updateRepairMarker(){
  if(!deployed || !driving.car?.damage || driving.car.recoveryPending){repairMarker.hidden=true;return null;}
  const radius=Math.max(Math.abs(playerPos.x),Math.abs(playerPos.z));
  const land=radius<=islandHalf?0:radius>=mainlandEdge?1:-1;
  let best=null,bestDistance=Infinity;
  for(const depot of gear.depots){
    const region=Math.max(Math.abs(depot.x),Math.abs(depot.z))<=islandHalf?0:1;
    const distance=depot.distanceToSquared(playerPos)+(land>=0&&land!==region?4000000:0);
    if(distance<bestDistance){bestDistance=distance;best=depot;}
  }
  if(!best){repairMarker.hidden=true;return null;}
  repairProjection.copy(best);repairProjection.y+=3;repairProjection.project(camera);
  const behind=repairProjection.z>1;
  const side=behind?(repairProjection.x>0?-1:1):repairProjection.x;
  repairMarker.style.left=THREE.MathUtils.clamp(50+side*50,12,88)+'%';
  repairMarker.style.top=THREE.MathUtils.clamp(50-repairProjection.y*50,23,76)+'%';
  if(behind)repairMarker.style.top='48%';
  const label=(behind?(side<0?'◀ ':'▶ '):'◆ ')+'NEAREST REPAIR SHOP · '+Math.round(best.distanceTo(playerPos))+' m';
  if(repairMarker.textContent!==label)repairMarker.textContent=label;
  repairMarker.hidden=false;
  return best;
}

// Before the first deployment the camera stays on the rooftop. Animate the
// live backdrop and the model without simulating the entire offscreen city.
const menuPivot=new THREE.Vector3();
const menuActors=[visual,rig.root,showcase.stage];
function renderSelection(dt){
  showcase.restore();
  updateHarbor(dt);
  if(updateLighting(playerPos))renderer.shadowMap.needsUpdate=true;
  rig.root.position.copy(playerPos);
  rig.root.rotation.y=yaw;
  if(useGLB)animateModel(dt,0,false);
  else if(selectedCharacter==='batman')animateVigilante(rig,{speed:0,grounded:true,time:clock.elapsedTime,dt});
  // Frame the skyline beside the character, away from the bright airship.
  const angle=-.58;
  (useGLB?visual:rig.root).rotation.y=angle;
  updateShowcase(dt);
  const compact=window.innerWidth<=650;
  const offset=compact?0:-camera.getFilmWidth()*Math.tan(camera.fov*Math.PI/360)*camera.aspect*.52;
  if(camera.filmOffset!==offset){
    camera.filmOffset=offset;
    camera.updateProjectionMatrix();
  }
  menuPivot.copy(playerPos).y+=MODEL_HEIGHT*.53;
  camera.position.copy(menuPivot);
  camera.position.y+=.5;
  const distance=compact?6.2:4.22;
  camera.position.x+=distance*Math.sin(angle);
  camera.position.z+=distance*Math.cos(angle);
  camera.lookAt(menuPivot);
  camera.updateMatrixWorld();
  updateDistricts(camera,renderer.shadowMap.needsUpdate);
  renderNight(camera,clock.elapsedTime,settings.quality,menuActors);
}

function animate() {
  requestAnimationFrame(animate);
  const elapsed=clock.getDelta();
  if(paused)return;
  const dt = Math.min(elapsed, 0.05);
  if(settings.quality==='auto' && deployed){
    frameMean+=(Math.min(elapsed,0.1)-frameMean)*0.05;
    qualityTime+=elapsed;
    if(qualityTime>=2){
      qualityTime=0;
      const next=frameMean>0.0195?Math.max(nativeRatio*0.72,renderRatio-0.10):
        frameMean<0.0172?Math.min(nativeRatio,renderRatio+0.05):renderRatio;
      if(Math.abs(next-renderRatio)>0.01){
        renderRatio=next;renderer.setPixelRatio(renderRatio);
        renderer.setSize(window.innerWidth,window.innerHeight);
      }
    }
  }
  lastDt = dt;
  updateWeather(dt,camera,deployed);

  grappleCooldown=Math.max(0,grappleCooldown-dt);
  if (shockCooldown > 0) shockCooldown = Math.max(0, shockCooldown - dt);
  if (smokeCooldown > 0) smokeCooldown = Math.max(0, smokeCooldown - dt);

  if(intro.active && intro.update(dt,introRole==='batman'?Boolean(batModel):jokerLoadState==='ready')){
    if(!intro.waiting){
      camera.updateMatrixWorld();
      if(updateLighting(camera.position))renderer.shadowMap.needsUpdate=true;
      updateHarbor(dt);
      updateDistricts(camera,renderer.shadowMap.needsUpdate);
      airPatrol.update(dt,camera.position,false);
      renderNight(camera,clock.elapsedTime,settings.quality);
    }
    return;
  }
  if(!hasDeployed&&!deployed){
    renderSelection(dt);
    return;
  }
  // Update personal meshes and their light sockets before traffic lights
  // are batched, so the cones and visible lenses agree on crash frames.
  applyVehicleDamage(jokermobile.mesh,jokermobile);
  airPatrol.update(dt,playerPos,crime.searchRadius>0);
  updateSimulation(dt);
  camera.updateMatrixWorld();
  updatePedestrians(dt,playerPos,camera);
  crime.update(dt,playerPos,selectedCharacter,deployed);
  animateActors(scene,dt);
  sirenAudio.update(dt,playerPos,fleet,crime.aircraft,driving.car,deployed);
  helicopterAudio.update(dt,playerPos,crime.aircraft,playerHeli.riding?playerHeli.unit:null,deployed);
  if(crime.wounds>=4){
    gliding=false;
    if(grappleActive){grappleActive=false;anchorMarker.visible=false;}
  }
  if(crime.failed && deployed)showFailure(crime.failed);
  engineAudio.update(dt,driving,cars,playerPos,keys,deployed);
  headlights.update(cars,deployed?driving.car:null,playerPos);
  turnSignalAudio.update(deployed?driving.car:null);
  hornAudio.update(cars,playerPos,driving.car,camera,deployed);
  const radius=Math.max(Math.abs(playerPos.x),Math.abs(playerPos.z));
  const shoreDistance=Math.min(Math.abs(radius-islandHalf),Math.abs(radius-mainlandEdge),Math.abs(radius-mainlandOuter));
  const parkCenter=blockSpacing*3.5;
  const fountainDistance=Math.hypot(playerPos.x-parkCenter,playerPos.z-parkCenter);
  const waterProximity=Math.max(0,1-shoreDistance/38,.45*(1-fountainDistance/15));
  cityAudio.update(dt,playerPos,cars,civilians,deployed && grounded && !driving.car?Math.hypot(playerVel.x,playerVel.z):0,
    deployed,waterProximity,minimap.region(playerPos));
  // Personal and service vehicles render directly, while civilian traffic
  // uses the same appearance system through its pooled detailed views.
  applyVehicleDamage(batmobile.mesh,batmobile);
  for(const car of fleet)if(!car.isAircraftWreck&&!car.aircraftProxy)applyVehicleDamage(car.mesh,car);
  let smoking=0;
  for(const car of cars){
    if(car.damage<18 || !car.damage || smoking>=8 ||
      car.mesh.position.distanceToSquared(playerPos)>105**2)continue;
    smoking++;
    car.smokeTimer=(car.smokeTimer||0)-dt;
    if(car.smokeTimer>0)continue;
    const strength=car.damage/100,yaw=car.mesh.rotation.y;
    const p=car.mesh.position.clone();
    const rear=car.model==='Lamborghini Diablo SV' || (car.damageZones?.rear||0)>(car.damageZones?.front||0);
    const offset=car.halfW*.65*(rear?-1:1);
    p.x+=Math.cos(yaw)*offset;p.z-=Math.sin(yaw)*offset;p.y+=car.height*.6;
    if(car.onFire){roadEffects.vehicleFire(p,car.fireIntensity||1);car.smokeTimer=.075;}
    else{roadEffects.engineSmoke(p,strength);car.smokeTimer=.7-.59*strength;}
  }
  roadEffects.update(dt);
  recoveryToastTime=Math.max(0,recoveryToastTime-dt);
  recoveryToast.hidden=!deployed||recoveryToastTime<=0;
  updateHelipadMarker();
  updateServiceMarker();
  const repairTarget=updateRepairMarker();
  minimap.update(dt, playerPos, playerHeli.riding ? Math.PI-playerHeli.yaw : driving.car ? Math.PI/2-driving.car.mesh.rotation.y : Math.PI-facing, deployed, Boolean(driving.car)||playerHeli.riding,crime,repairTarget,playerHeli);
  if (updateLighting(playerPos)) renderer.shadowMap.needsUpdate = true;
  updateDistricts(camera,renderer.shadowMap.needsUpdate);
  renderNight(camera,clock.elapsedTime,settings.quality);
}

// Compile the hook, marker and speed lines before the first launch.
renderer.compile(scene, camera);
updateLoadoutUI();
animate();
