import {shadeFabric} from './wetFabric.js';
import {flightPose} from './flightPose.js';
import {aimThroughThrow,releaseTime} from './grapplePose.js';
// The downloaded Joker is a single textured mesh in an A-pose, facing +Z.
// Joint locations below are fitted to this asset's original units and pose.
const JOINTS = [
  ['pelvis', -1, 0, -0.045, -0.015],
  ['chest', 0, 0, 0.34, -0.035],
  ['head', 1, 0, 0.69, -0.015],
  ['rightArm', 1, 0.225, 0.595, -0.035],
  ['rightElbow', 3, 0.285, 0.245, -0.025],
  ['rightHand', 4, 0.325, -0.025, -0.015],
  ['leftArm', 1, -0.225, 0.595, -0.035],
  ['leftElbow', 6, -0.285, 0.245, -0.025],
  ['leftHand', 7, -0.325, -0.025, -0.015],
  ['rightThigh', 0, 0.135, -0.14, -0.015],
  ['rightShin', 9, 0.16, -0.52, -0.025],
  ['rightFoot', 10, 0.172, -0.85, -0.065],
  ['leftThigh', 0, -0.135, -0.14, -0.015],
  ['leftShin', 12, -0.16, -0.52, -0.025],
  ['leftFoot', 13, -0.172, -0.85, -0.065],
  // Anchor the two sides of the jacket just above the waist.
  ['rightHem', 0, .115, .16, -.065],
  ['leftHem', 0, -.115, .16, -.065]
];

function skinData(position) {
  const indices = new Uint16Array(position.count * 4);
  const weights = new Float32Array(position.count * 4);
  const smooth = THREE.MathUtils.smoothstep;

  // Keep the strongest four weights in-place. Avoid allocating and
  // sorting nine arrays for every vertex on the main thread.
  const best=new Float64Array(4);
  let offset;
  function add(index,value){
    if(value<=best[3])return;
    let i=3;
    while(i>0&&value>best[i-1]){
      best[i]=best[i-1];indices[offset+i]=indices[offset+i-1];i--;
    }
    best[i]=value;indices[offset+i]=index;
  }
  for (let v = 0; v < position.count; v++) {
    const x = position.getX(v), y = position.getY(v);
    const side = x >= 0;
    const ax = Math.abs(x);
    // The coat is attached to the torso. Blend the narrow shoulder seam, then
    // isolate each sleeve and hand from the coat below the shoulder.
    const sleeveEdge = y > 0.4 ? THREE.MathUtils.lerp(0.245, 0.17, smooth(y, 0.4, 0.61)) : 0.247;
    const arm = smooth(ax, sleeveEdge - 0.022, sleeveEdge + 0.03)
      * smooth(y, -0.27, -0.18) * (1 - smooth(y, 0.63, 0.72));
    // The jacket, trousers and gloves share a mesh. Fade across the rear
    // seam, exclude the hands, and leave the knees and waist pinned.
    const z=position.getZ(v);
    const panel=Math.max(1-smooth(z,-.13,-.035),smooth(ax,.16,.23)*(1-smooth(z,.02,.11)));
    const hem=panel*smooth(y,-.215,-.145)*(1-smooth(y,-.12,.16))*(1-arm);
    const leg = (1 - smooth(y, -0.24, -0.095)) * (1 - arm - hem);
    const body = Math.max(0, 1 - arm - hem - leg);
    const head = smooth(y, 0.635, 0.735);
    const chest = smooth(y, -0.02, 0.35);
    const elbow = 1 - smooth(y, 0.18, 0.31);
    const wrist = 1 - smooth(y, -0.075, 0.035);
    const knee = 1 - smooth(y, -0.59, -0.46);
    const ankle = 1 - smooth(y, -0.90, -0.81);
    const armIndex = side ? 3 : 6;
    const legIndex = side ? 9 : 12;
    offset=v*4;
    best.fill(0);
    add(0,body*(1-head)*(1-chest));
    add(1,body*(1-head)*chest);
    add(2,body*head);
    add(armIndex,arm*(1-elbow));
    add(armIndex+1,arm*elbow*(1-wrist));
    add(armIndex+2,arm*elbow*wrist);
    add(legIndex,leg*(1-knee));
    add(legIndex+1,leg*knee*(1-ankle));
    add(legIndex+2,leg*knee*ankle);
    if(hem>0){
      const right=smooth(x,-.075,.075);
      add(15,hem*right);
      add(16,hem*(1-right));
    }
    const total=best[0]+best[1]+best[2]+best[3];
    for(let i=0;i<4;i++)weights[offset+i]=best[i]/total;
  }
  return { indices, weights };
}

export function buildJokerRig(source) {
  source.updateMatrixWorld(true);
  const geometry = source.geometry.clone();
  geometry.applyMatrix4(source.matrixWorld);
  const { indices, weights } = skinData(geometry.attributes.position);
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(indices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(weights, 4));

  const bones = {soak:{value:0}};
  const list = JOINTS.map(([name]) => {
    const bone = new THREE.Bone();
    bone.name = name;
    bones[name] = bone;
    return bone;
  });
  JOINTS.forEach(([, parent, x, y, z], i) => {
    list[i].position.set(x, y, z);
    if (parent >= 0) {
      const [, , px, py, pz] = JOINTS[parent];
      list[i].position.sub(new THREE.Vector3(px, py, pz));
      list[parent].add(list[i]);
    }
  });

  const cloneMaterial = material => {
    const copy = material.clone();
    copy.skinning = true;
    copy.onBeforeCompile = shader => shadeFabric(shader, bones.soak, true);
    return copy;
  };
  const material = Array.isArray(source.material)
    ? source.material.map(cloneMaterial)
    : cloneMaterial(source.material);
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.add(list[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(list));
  mesh.frustumCulled = false;
  return { mesh, bones, aim: new THREE.Quaternion(), aimDirection: new THREE.Vector3(), throwScratch:new THREE.Vector3(), restArm:bones.rightElbow.position.clone().normalize(), muzzle: new THREE.Vector3() };
}

function poseBone(bone, x, y, z, blend) {
  bone.rotation.x += (x - bone.rotation.x) * blend;
  bone.rotation.y += (y - bone.rotation.y) * blend;
  bone.rotation.z += (z - bone.rotation.z) * blend;
}

const jokerFlight={};
export function poseJoker(rig, state) {
  const { dt, time, phase, speed, deployed, grounded, gliding, grappling, verticalSpeed, land, gadget, gadgetAge, target, throwAge=null } = state;
  const b = rig.bones;
  const blend = 1 - Math.exp(-15 * dt);
  const run = Math.min(1, speed / 5);
  const sprint = THREE.MathUtils.smoothstep(speed, 10, 15);
  const swing = Math.sin(phase);
  const step = Math.cos(phase);

  let thigh = [0, 0], knee = [0, 0], foot = [0, 0];
  let arm = [0.05, 0.05], elbow = [-0.12, -0.12], armZ = [0, 0];
  let chestX = 0, chestY = 0, headX = 0, bank = 0;
  let pelvisY = -0.045;

  if (deployed && grappling) {
    thigh = [-0.45, 0.22]; knee = [0.85, 0.42];
    arm = [-1.5, -0.55]; elbow = [0, -0.45];
    chestX = 0.08;
    if(throwAge!==null && throwAge<releaseTime){
      const windup=Math.sin(Math.PI*Math.min(1,throwAge/releaseTime));
      chestY=windup*0.52;
      arm[1]-=windup*0.85;
      elbow[0]=-0.38*(1-THREE.MathUtils.smoothstep(throwAge,0.25,releaseTime));
    }
  } else if (deployed && gadget === 'slam') {
    thigh = [-0.13, -0.13]; knee = [0.32, 0.32];
    arm = [-0.4, -0.4]; elbow = [-0.15, -0.15];
    chestX = 0.23;
  } else if (deployed && gliding) {
    const pose=flightPose(jokerFlight,time);
    thigh = [pose.rightHip,pose.leftHip]; knee = [pose.rightKnee,pose.leftKnee];
    arm = [pose.rightArm,pose.leftArm]; elbow = [pose.elbow,pose.elbow];
    armZ = [1.32+pose.bank,-1.32+pose.bank];
    chestX = 0.08;bank=pose.bank;
  } else if (deployed && !grounded) {
    thigh = verticalSpeed > 0 ? [-0.78, 0.25] : [-0.35, 0.2];
    knee = [0.95, 0.32];
    arm = [-0.62, 0.3]; elbow = [-0.5, -0.65];
  } else if (deployed && speed > 0.4) {
    const drive=run*(0.39+0.39*sprint);
    const armDrive=run*(0.32+0.39*sprint);
    thigh = [-swing * drive, swing * drive];
    knee = [0.055+Math.max(0,step)*run*(0.6+0.62*sprint),0.055+Math.max(0,-step)*run*(0.6+0.62*sprint)];
    foot = [-Math.max(0, -step) * 0.25, -Math.max(0, step) * 0.25];
    arm = [swing*armDrive,-swing*armDrive];
    elbow = [-0.25-0.48*sprint-0.12*Math.max(0,-swing),-0.25-0.48*sprint-0.12*Math.max(0,swing)];
    chestY = swing * 0.08 * run;
    chestX = run * 0.08;
  }

  if (deployed && gadget === 'shock') {
    const strength = Math.sin(Math.PI * THREE.MathUtils.clamp(gadgetAge / 0.6, 0, 1));
    thigh = [-0.5 * strength, -0.5 * strength];
    knee = [0.9 * strength, 0.9 * strength];
    arm = [-0.28 - strength * 0.55, -0.28 - strength * 0.55];
    elbow = [-0.15, -0.15];
    chestX += strength * 0.3;
    pelvisY -= strength * 0.09;
  } else if (deployed && gadget === 'smoke' && !grappling) {
    const windup = Math.exp(-Math.pow((gadgetAge - 0.1) / 0.11, 2));
    const flick = Math.exp(-Math.pow((gadgetAge - 0.25) / 0.13, 2));
    arm[0] = -0.8 * windup - 0.35 * flick;
    elbow[0] = -1.1 * windup - 0.15 * flick;
    chestX += flick * 0.12;
  }
  if (deployed && land > 0) {
    thigh = [-0.75 * land, -0.75 * land];
    knee = [1.3 * land, 1.3 * land];
    pelvisY -= land * 0.14;
    chestX += land * 0.35;
    headX -= land * 0.15;
  }

  b.pelvis.position.y += (pelvisY - b.pelvis.position.y) * blend;
  poseBone(b.pelvis, 0, -chestY * 0.6, 0, blend);
  poseBone(b.chest, chestX + Math.sin(time * 1.6) * 0.012, chestY, bank, blend);
  poseBone(b.head, headX, Math.sin(time * 1.1) * (1 - run) * 0.05, 0, blend);
  for (const [i, side] of ['right', 'left'].entries()) {
    poseBone(b[side + 'Thigh'], thigh[i], 0, 0, blend);
    poseBone(b[side + 'Shin'], knee[i], 0, 0, blend);
    poseBone(b[side + 'Foot'], foot[i], 0, 0, blend);
    if (i !== 0 || !grappling) poseBone(b[side + 'Arm'], arm[i], 0, armZ[i], blend);
    poseBone(b[side + 'Elbow'], elbow[i], 0, 0, blend);
    poseBone(b[side + 'Hand'], 0, 0, 0, blend);
  }

  if (deployed && grappling) {
    // Convert the rooftop anchor into the shoulder parent's coordinate system
    // before aiming, accounting for the character's current facing and lean.
    b.rightArm.parent.updateWorldMatrix(true, false);
    rig.aimDirection.copy(target);
    b.rightArm.parent.worldToLocal(rig.aimDirection);
    rig.aimDirection.sub(b.rightArm.position).normalize();
    aimThroughThrow(rig.aimDirection,throwAge,rig.throwScratch);
    rig.aim.setFromUnitVectors(rig.restArm,rig.aimDirection);
    b.rightArm.quaternion.slerp(rig.aim,1-Math.exp(-36*dt));
  }
  b.rightHand.getWorldPosition(rig.muzzle);
}
