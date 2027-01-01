import {flightPose} from './flightPose.js';

export function createVigilanteRig(scene) {
  const root = new THREE.Group();
  scene.add(root);

  const proceduralGroup = new THREE.Group();
  root.add(proceduralGroup);

  const undersuitMat = new THREE.MeshPhysicalMaterial({
    color: 0x161c28,
    roughness: 0.82,
    metalness: 0.18
  });

  const armorMat = new THREE.MeshPhysicalMaterial({
    color: 0x263042,
    roughness: 0.36,
    metalness: 0.25,
    clearcoat: 0.72,
    clearcoatRoughness: 0.22
  });

  const cowlMat = new THREE.MeshPhysicalMaterial({
    color: 0x090c14,
    roughness: 0.38,
    metalness: 0.32,
    clearcoat: 0.5
  });

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2c14e,
    emissive: 0x5c3d00,
    emissiveIntensity: 0.5,
    roughness: 0.25,
    metalness: 0.82
  });

  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xe8f9ff });

  const capeMat = new THREE.MeshStandardMaterial({
    color: 0x070a11,
    roughness: 0.78,
    metalness: 0.15,
    side: THREE.DoubleSide
  });

  const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.21, 0.24, 14), undersuitMat);
  pelvis.scale.set(1.18, 1, 0.78);
  pelvis.position.y = 0.86;
  proceduralGroup.add(pelvis);

  const belt = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.11, 16), goldMat);
  belt.scale.set(1.18, 1, 0.82);
  belt.position.y = 0.96;
  proceduralGroup.add(belt);

  const buckle = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.08), goldMat);
  buckle.position.set(0, 0.96, 0.21);
  proceduralGroup.add(buckle);

  for (let p = -2; p <= 2; p++) {
    if (p === 0) continue;
    const angle = p * 0.42;
    const pouch = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.11, 0.07), armorMat);
    pouch.position.set(Math.sin(angle) * 0.29, 0.95, Math.cos(angle) * 0.21);
    pouch.rotation.y = angle;
    proceduralGroup.add(pouch);
  }

  const abdomen = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.23, 0.34, 14), undersuitMat);
  abdomen.scale.set(1.15, 1, 0.75);
  abdomen.position.y = 1.13;
  proceduralGroup.add(abdomen);

  for (let row = 0; row < 3; row++) {
    const abPlate = new THREE.Mesh(
      new THREE.BoxGeometry(0.32 - row * 0.02, 0.08, 0.06),
      armorMat
    );
    abPlate.position.set(0, 1.24 - row * 0.095, 0.185);
    proceduralGroup.add(abPlate);
  }

  const upperTorso = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.28, 0.42, 16), armorMat);
  upperTorso.scale.set(1.22, 1, 0.78);
  upperTorso.position.y = 1.46;
  proceduralGroup.add(upperTorso);

  const pecL = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.12), armorMat);
  pecL.position.set(-0.14, 1.5, 0.21);
  pecL.rotation.set(-0.08, 0.14, 0.05);
  proceduralGroup.add(pecL);

  const pecR = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.22, 0.12), armorMat);
  pecR.position.set(0.14, 1.5, 0.21);
  pecR.rotation.set(-0.08, -0.14, -0.05);
  proceduralGroup.add(pecR);

  const batShape = new THREE.Shape();
  batShape.moveTo(-0.22, 0.04);
  batShape.lineTo(-0.34, 0.14);
  batShape.lineTo(-0.31, 0.0);
  batShape.lineTo(-0.16, 0.06);
  batShape.lineTo(-0.07, -0.02);
  batShape.lineTo(0, 0.05);
  batShape.lineTo(0.07, -0.02);
  batShape.lineTo(0.16, 0.06);
  batShape.lineTo(0.31, 0.0);
  batShape.lineTo(0.34, 0.14);
  batShape.lineTo(0.22, 0.04);
  batShape.lineTo(0.11, 0.1);
  batShape.lineTo(0, 0.02);
  batShape.lineTo(-0.11, 0.1);
  batShape.closePath();

  const emblem = new THREE.Mesh(
    new THREE.ExtrudeGeometry(batShape, { depth: 0.025, bevelEnabled: false }),
    goldMat
  );
  emblem.position.set(0, 1.48, 0.265);
  proceduralGroup.add(emblem);

  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 0.16, 12), cowlMat);
  neck.position.y = 1.71;
  proceduralGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.88, 0.01);
  proceduralGroup.add(headGroup);

  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.19, 18, 16), cowlMat);
  cranium.scale.set(0.92, 1.14, 1.04);
  headGroup.add(cranium);

  const brow = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.055, 0.14), cowlMat);
  brow.position.set(0, 0.04, 0.13);
  brow.rotation.x = 0.16;
  headGroup.add(brow);

  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.024, 0.02), eyeMat);
  eyeL.position.set(-0.068, 0.015, 0.185);
  eyeL.rotation.z = -0.18;
  headGroup.add(eyeL);

  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.024, 0.02), eyeMat);
  eyeR.position.set(0.068, 0.015, 0.185);
  eyeR.rotation.z = 0.18;
  headGroup.add(eyeR);

  const jaw = new THREE.Mesh(
    new THREE.BoxGeometry(0.21, 0.11, 0.16),
    new THREE.MeshStandardMaterial({ color: 0xc99c82, roughness: 0.65 })
  );
  jaw.position.set(0, -0.11, 0.09);
  headGroup.add(jaw);

  const earGeo = new THREE.ConeGeometry(0.042, 0.28, 5);
  const earL = new THREE.Mesh(earGeo, cowlMat);
  earL.position.set(-0.125, 0.26, -0.02);
  earL.rotation.set(-0.08, 0, 0.06);
  headGroup.add(earL);

  const earR = new THREE.Mesh(earGeo, cowlMat);
  earR.position.set(0.125, 0.26, -0.02);
  earR.rotation.set(-0.08, 0, -0.06);
  headGroup.add(earR);

  function buildArm(side) {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * 0.45, 1.58, 0);
    proceduralGroup.add(shoulder);

    const pauldron = new THREE.Mesh(new THREE.SphereGeometry(0.15, 14, 12), armorMat);
    pauldron.scale.set(1.05, 1.15, 0.95);
    shoulder.add(pauldron);

    const bicep = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.092, 0.34, 12), undersuitMat);
    bicep.position.y = -0.19;
    shoulder.add(bicep);

    const elbow = new THREE.Group();
    elbow.position.y = -0.37;
    shoulder.add(elbow);

    const gauntlet = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.075, 0.34, 12), cowlMat);
    gauntlet.position.y = -0.17;
    elbow.add(gauntlet);

    for (let f = 0; f < 3; f++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.075, 0.065), armorMat);
      fin.position.set(side * 0.085, -0.09 - f * 0.09, -0.04);
      fin.rotation.z = side * -0.25;
      elbow.add(fin);
    }

    const fist = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.11, 0.11), cowlMat);
    fist.position.y = -0.37;
    elbow.add(fist);

    return { shoulder, elbow };
  }

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  function buildLeg(side) {
    const hip = new THREE.Group();
    hip.position.set(side * 0.17, 0.82, 0);
    proceduralGroup.add(hip);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.135, 0.11, 0.42, 12), undersuitMat);
    thigh.position.y = -0.21;
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.y = -0.42;
    hip.add(knee);

    const kneePad = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.11, 0.08), armorMat);
    kneePad.position.set(0, 0, 0.09);
    knee.add(kneePad);

    const boot = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.088, 0.42, 12), cowlMat);
    boot.position.y = -0.21;
    knee.add(boot);

    const foot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.09, 0.26), cowlMat);
    foot.position.set(0, -0.41, 0.06);
    knee.add(foot);

    return { hip, knee };
  }

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  const capePivot = new THREE.Group();
  capePivot.position.set(0, 1.63, -0.18);
  proceduralGroup.add(capePivot);

  const capePanels = [];
  const panelCount = 5;
  for (let i = 0; i < panelCount; i++) {
    const t = (i - (panelCount - 1) / 2) / ((panelCount - 1) / 2);
    const panelGroup = new THREE.Group();
    panelGroup.position.set(t * 0.24, 0, 0);
    panelGroup.rotation.y = t * 0.18;

    const panelGeo = new THREE.PlaneGeometry(0.36, 1.48, 4, 12);
    panelGeo.translate(0, -0.74, 0);
    const panelMesh = new THREE.Mesh(panelGeo, capeMat);
    panelGroup.add(panelMesh);

    capePivot.add(panelGroup);
    const base = panelGeo.attributes.position.array.slice();
    capePanels.push({ group: panelGroup, mesh: panelMesh, base, spreadFactor: t, velocity: 0 });
  }

  const rig = {
    root,
    proceduralGroup,
    gltfModel: null,
    mixer: null,
    actions: {},
    activeAction: null,
    head:headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    capePivot,
    capePanels
  };

  return rig;
}

const fallbackFlight={};
export function animateVigilante(rig, { speed, grounded, gliding, land=0, verticalSpeed=0, grappleActive = false, grappleThrowElapsed = 1, time, dt = 0.016 }) {
  if (rig.gltfModel) {
    if (rig.mixer) {
      rig.mixer.update(dt);
    }
    // Subtle dynamic lean when running, jumping, or gliding
    if (gliding) {
      rig.gltfModel.rotation.x = THREE.MathUtils.lerp(rig.gltfModel.rotation.x, 0.42, 0.15);
    } else if (!grounded) {
      rig.gltfModel.rotation.x = THREE.MathUtils.lerp(rig.gltfModel.rotation.x, 0.14, 0.15);
    } else {
      const lean = Math.min(speed / 16, 1) * 0.12;
      rig.gltfModel.rotation.x = THREE.MathUtils.lerp(rig.gltfModel.rotation.x, lean, 0.15);
    }
    return;
  }

  rig.head.rotation.x=THREE.MathUtils.damp(rig.head.rotation.x,0,14,dt);rig.head.rotation.z=THREE.MathUtils.damp(rig.head.rotation.z,0,14,dt);
  for(const arm of [rig.leftArm,rig.rightArm]){
    arm.shoulder.rotation.y=0;arm.elbow.rotation.y=0;arm.elbow.rotation.z=0;
  }
  const smooth=(current,target)=>THREE.MathUtils.damp(current,target,15,dt);
  // Clear the somersault pivot before posing the next frame.
  rig.proceduralGroup.rotation.x=rig.proceduralGroup.rotation.z=0;
  rig.proceduralGroup.position.set(0,-land*.15,0);
  rig.root.rotation.x=smooth(rig.root.rotation.x,gliding?1.29:land*.24);
  if(!grappleActive)rig.proceduralGroup.rotation.y=smooth(rig.proceduralGroup.rotation.y,0);
  if (gliding) {
    const pose=flightPose(fallbackFlight,time);
    const right=rig.rightArm,left=rig.leftArm;
    right.shoulder.rotation.x=smooth(right.shoulder.rotation.x,pose.rightArm);
    left.shoulder.rotation.x=smooth(left.shoulder.rotation.x,pose.leftArm);
    right.shoulder.rotation.z=smooth(right.shoulder.rotation.z,1.32+pose.bank);
    left.shoulder.rotation.z=smooth(left.shoulder.rotation.z,-1.32+pose.bank);
    right.elbow.rotation.x=smooth(right.elbow.rotation.x,pose.elbow);
    left.elbow.rotation.x=smooth(left.elbow.rotation.x,pose.elbow);
    rig.rightLeg.hip.rotation.x=smooth(rig.rightLeg.hip.rotation.x,pose.rightHip);
    rig.leftLeg.hip.rotation.x=smooth(rig.leftLeg.hip.rotation.x,pose.leftHip);
    rig.rightLeg.knee.rotation.x=smooth(rig.rightLeg.knee.rotation.x,pose.rightKnee);
    rig.leftLeg.knee.rotation.x=smooth(rig.leftLeg.knee.rotation.x,pose.leftKnee);
    const airSpeed=Math.hypot(speed,verticalSpeed);
    rig.capePivot.rotation.x=smooth(rig.capePivot.rotation.x,.42+Math.sin(time*14)*.06);
    for (const p of rig.capePanels) { p.group.rotation.z = THREE.MathUtils.damp(p.group.rotation.z, p.spreadFactor * 0.72, 7, dt); deformCape(p, time, airSpeed, true, dt); }
    return;
  }

  if (grappleActive) {
    const k = 1 - Math.exp(-dt * 9);
    const rise = THREE.MathUtils.smoothstep(grappleThrowElapsed, 0.12, 0.34);
    const pocket = 1 - THREE.MathUtils.smoothstep(grappleThrowElapsed, 0, 0.18);
    const release = THREE.MathUtils.smoothstep(grappleThrowElapsed, 0.34, 0.46);
    const recoil = Math.exp(-Math.pow((grappleThrowElapsed - 0.45) / 0.1, 2));
    const settle = (current, target) => THREE.MathUtils.lerp(current, target, k);
    // Reach to the utility belt, draw the launcher up, then cast the arm forward.
    rig.rightArm.shoulder.rotation.x = settle(rig.rightArm.shoulder.rotation.x, THREE.MathUtils.lerp(-0.95, -0.62, rise) - 0.18 * recoil);
    rig.rightArm.shoulder.rotation.y = settle(rig.rightArm.shoulder.rotation.y, THREE.MathUtils.lerp(-0.18, 0.08, pocket));
    rig.rightArm.shoulder.rotation.z = settle(rig.rightArm.shoulder.rotation.z, THREE.MathUtils.lerp(-2.48, -0.72, pocket));
    rig.rightArm.elbow.rotation.x = settle(rig.rightArm.elbow.rotation.x, -0.96 + 0.78 * release);
    rig.leftArm.shoulder.rotation.x = settle(rig.leftArm.shoulder.rotation.x, -0.22);
    rig.leftArm.shoulder.rotation.y = settle(rig.leftArm.shoulder.rotation.y, 0.12);
    rig.leftArm.shoulder.rotation.z = settle(rig.leftArm.shoulder.rotation.z, 1.28);
    rig.leftArm.elbow.rotation.x = settle(rig.leftArm.elbow.rotation.x, -0.1);
    rig.leftLeg.hip.rotation.x = settle(rig.leftLeg.hip.rotation.x, -0.3);
    rig.rightLeg.hip.rotation.x = settle(rig.rightLeg.hip.rotation.x, 0.22);
    rig.leftLeg.knee.rotation.x = settle(rig.leftLeg.knee.rotation.x, 0.72);
    rig.rightLeg.knee.rotation.x = settle(rig.rightLeg.knee.rotation.x, 0.5);
    rig.proceduralGroup.rotation.y = settle(rig.proceduralGroup.rotation.y, -0.16 * pocket + 0.06 * rise);
    rig.capePivot.rotation.x = settle(rig.capePivot.rotation.x, 0.62 + Math.sin(time * 13) * 0.08);
    for (const p of rig.capePanels) { p.group.rotation.z = settle(p.group.rotation.z, p.spreadFactor * 0.16); deformCape(p, time, speed, false, dt); }
    return;
  }

  for (const p of rig.capePanels) {
    p.group.rotation.z = THREE.MathUtils.damp(p.group.rotation.z, p.spreadFactor * 0.08, 5, dt); deformCape(p, time, speed, false, dt);
  }

  if (!grounded) {
    rig.leftArm.shoulder.rotation.set(-0.55, 0, -0.22);
    rig.rightArm.shoulder.rotation.set(0.45, 0, 0.22);
    rig.leftArm.elbow.rotation.x = -0.5;
    rig.rightArm.elbow.rotation.x = -0.65;

    rig.leftLeg.hip.rotation.x = -0.45;
    rig.rightLeg.hip.rotation.x = 0.35;
    rig.leftLeg.knee.rotation.x = 0.65;
    rig.rightLeg.knee.rotation.x = 0.2;

    rig.capePivot.rotation.x = 0.72 + Math.sin(time * 12) * 0.08;
    return;
  }

  const stride = Math.min(speed / 12, 1.45);
  rig.walkPhase=(rig.walkPhase??0)+dt*Math.min(speed*1.88,12.8);
  const phase = rig.walkPhase;
  const swing = Math.sin(phase) * 0.78 * stride;

  rig.leftLeg.hip.rotation.x = smooth(rig.leftLeg.hip.rotation.x,swing-land*.7);
  rig.rightLeg.hip.rotation.x = smooth(rig.rightLeg.hip.rotation.x,-swing-land*.7);
  rig.leftLeg.knee.rotation.x = smooth(rig.leftLeg.knee.rotation.x,Math.max(0,-swing*.95)+land*1.3);
  rig.rightLeg.knee.rotation.x = smooth(rig.rightLeg.knee.rotation.x,Math.max(0,swing*.95)+land*1.3);

  rig.leftArm.shoulder.rotation.x=smooth(rig.leftArm.shoulder.rotation.x,-swing*.85-land*.25);
  rig.rightArm.shoulder.rotation.x=smooth(rig.rightArm.shoulder.rotation.x,swing*.85-land*.25);
  rig.leftArm.shoulder.rotation.z=smooth(rig.leftArm.shoulder.rotation.z,-.1);
  rig.rightArm.shoulder.rotation.z=smooth(rig.rightArm.shoulder.rotation.z,.1);
  rig.leftArm.elbow.rotation.x = -0.35 - Math.max(0, swing * 0.4);
  rig.rightArm.elbow.rotation.x = -0.35 - Math.max(0, -swing * 0.4);

  const sprint=THREE.MathUtils.smoothstep(speed,4.5,13)*(1-land);
  if(sprint>0){
    for(const side of [-1,1]){
      const arm=side>0?rig.rightArm:rig.leftArm;
      const drive=-side*Math.sin(phase-.76);
      arm.shoulder.rotation.x=THREE.MathUtils.lerp(arm.shoulder.rotation.x,.15-.86*drive,sprint);
      arm.shoulder.rotation.z=side*(.1-.08*sprint*drive);
      arm.elbow.rotation.x=THREE.MathUtils.lerp(arm.elbow.rotation.x,-1.53-.22*drive,sprint);
      arm.elbow.rotation.z=-side*(.24+.2*drive)*sprint;
    }
  }
  rig.capePivot.rotation.x=smooth(rig.capePivot.rotation.x,.18+stride*.42+Math.sin(time*9)*.04);
}

function deformCape(panel, time, speed, glide, dt) {
  const a = panel.mesh.geometry.attributes.position, base = panel.base;
  const wind = Math.min(speed / 18, 1.4), flare = glide ? 0.42 : 0.08 + wind * 0.2;
  for (let i = 0; i < a.count; i++) {
    const x = base[i * 3], y = base[i * 3 + 1], row = THREE.MathUtils.clamp(-y / 1.48, 0, 1);
    const wave = Math.sin(time * (4.2 + wind) + row * 5 + panel.spreadFactor * 3) * (0.035 + wind * 0.06);
    a.array[i * 3] = x + panel.spreadFactor * flare * row + wave * row;
    a.array[i * 3 + 1] = y + row * row * (0.08 + wave);
    a.array[i * 3 + 2] = base[i * 3 + 2] - row * (0.08 + wind * 0.2) + Math.sin(time * 5 + row * 4) * row * 0.035;
  }
  a.needsUpdate = true; panel.mesh.geometry.computeVertexNormals();
}

// Layer the short strike over locomotion for both imported rigs and the fallback.
export function combatPose(arm, progress) {
  if (!arm || progress<=0) return;
  const weight=Math.sin(progress*Math.PI);
  arm.rotation.x=THREE.MathUtils.lerp(arm.rotation.x,-1.7,weight);
  arm.rotation.y=THREE.MathUtils.lerp(arm.rotation.y,-1.15,weight);
}
