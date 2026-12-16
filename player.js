export function createVigilanteRig(scene) {
  const root = new THREE.Group();
  scene.add(root);

  const suitMat = new THREE.MeshStandardMaterial({
    color: 0x0d121d,
    roughness: 0.48,
    metalness: 0.35
  });
  const armorMat = new THREE.MeshStandardMaterial({
    color: 0x2a3447,
    roughness: 0.34,
    metalness: 0.72
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xf2c14e,
    emissive: 0x5c3d00,
    emissiveIntensity: 0.55,
    roughness: 0.28,
    metalness: 0.65
  });
  const capeMat = new THREE.MeshStandardMaterial({
    color: 0x070a12,
    roughness: 0.85,
    metalness: 0.1,
    side: THREE.DoubleSide
  });

  // Torso & armor plating
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.82, 0.38), suitMat);
  torso.position.y = 1.25;
  root.add(torso);

  const chestPlate = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.42, 0.42), armorMat);
  chestPlate.position.set(0, 1.42, 0.02);
  root.add(chestPlate);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.14, 0.41), goldMat);
  belt.position.y = 0.86;
  root.add(belt);

  // Head & cowl ears
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.86, 0);
  root.add(headGroup);

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.36), suitMat);
  headGroup.add(head);

  const earGeo = new THREE.ConeGeometry(0.06, 0.28, 4);
  const earL = new THREE.Mesh(earGeo, suitMat);
  earL.position.set(-0.11, 0.31, -0.02);
  earL.rotation.z = 0.14;
  headGroup.add(earL);

  const earR = new THREE.Mesh(earGeo, suitMat);
  earR.position.set(0.11, 0.31, -0.02);
  earR.rotation.z = -0.14;
  headGroup.add(earR);

  // Articulated arms
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.46, 1.56, 0);
  const leftArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.72, 0.2), suitMat);
  leftArmMesh.position.y = -0.32;
  leftArm.add(leftArmMesh);
  root.add(leftArm);

  const rightArm = new THREE.Group();
  rightArm.position.set(0.46, 1.56, 0);
  const rightArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.72, 0.2), suitMat);
  rightArmMesh.position.y = -0.32;
  rightArm.add(rightArmMesh);
  root.add(rightArm);

  // Articulated legs
  const leftLeg = new THREE.Group();
  leftLeg.position.set(-0.18, 0.82, 0);
  const leftLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.82, 0.24), suitMat);
  leftLegMesh.position.y = -0.41;
  leftLeg.add(leftLegMesh);
  root.add(leftLeg);

  const rightLeg = new THREE.Group();
  rightLeg.position.set(0.18, 0.82, 0);
  const rightLegMesh = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.82, 0.24), suitMat);
  rightLegMesh.position.y = -0.41;
  rightLeg.add(rightLegMesh);
  root.add(rightLeg);

  // Cape
  const cape = new THREE.Mesh(new THREE.PlaneGeometry(1.15, 1.35, 4, 4), capeMat);
  cape.position.set(0, 1.05, -0.24);
  cape.rotation.x = 0.22;
  root.add(cape);

  return {
    root,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    cape
  };
}

export function animateVigilante(rig, { speed, grounded, gliding, time }) {
  if (gliding) {
    rig.leftArm.rotation.x = -1.25;
    rig.rightArm.rotation.x = -1.25;
    rig.leftArm.rotation.z = -0.45;
    rig.rightArm.rotation.z = 0.45;
    rig.leftLeg.rotation.x = 0.2;
    rig.rightLeg.rotation.x = 0.1;
    rig.cape.rotation.x = 1.15 + Math.sin(time * 14) * 0.08;
    return;
  }

  if (!grounded) {
    rig.leftArm.rotation.x = -0.5;
    rig.rightArm.rotation.x = 0.4;
    rig.leftArm.rotation.z = 0;
    rig.rightArm.rotation.z = 0;
    rig.leftLeg.rotation.x = -0.35;
    rig.rightLeg.rotation.x = 0.35;
    rig.cape.rotation.x = 0.65;
    return;
  }

  const stride = Math.min(speed / 12, 1.4);
  const swing = Math.sin(time * 11) * 0.75 * stride;
  rig.leftLeg.rotation.x = swing;
  rig.rightLeg.rotation.x = -swing;
  rig.leftArm.rotation.x = -swing * 0.85;
  rig.rightArm.rotation.x = swing * 0.85;
  rig.leftArm.rotation.z = 0;
  rig.rightArm.rotation.z = 0;
  rig.cape.rotation.x = 0.22 + stride * 0.45 + Math.sin(time * 9) * 0.05;
}