// Two-bone reach in shoulder-parent space. Scratch values are shared across poses.
const shoulder=new THREE.Vector3(),axis=new THREE.Vector3(),pole=new THREE.Vector3(),upperDirection=new THREE.Vector3(),lowerDirection=new THREE.Vector3();
const elbowPoint=new THREE.Vector3(),rest=new THREE.Vector3();
const upperQ=new THREE.Quaternion(),lowerQ=new THREE.Quaternion(),inverse=new THREE.Quaternion();
export function arm(upper,elbow,wrist,target,side,weight){
  if(!weight)return;
  shoulder.copy(upper.position);axis.copy(target).sub(shoulder);
  const a=elbow.position.length(),b=wrist.length();
  const distance=THREE.MathUtils.clamp(axis.length(),Math.abs(a-b)+.005,a+b-.005);axis.normalize();
  const along=(a*a-b*b+distance*distance)/(2*distance);
  pole.set(side,-1,.12).addScaledVector(axis,-pole.dot(axis)).normalize();
  elbowPoint.copy(shoulder).addScaledVector(axis,along).addScaledVector(pole,Math.sqrt(Math.max(0,a*a-along*along)));
  upperDirection.copy(elbowPoint).sub(shoulder).normalize();
  rest.copy(elbow.position).normalize();upperQ.setFromUnitVectors(rest,upperDirection);
  lowerDirection.copy(shoulder).addScaledVector(axis,distance).sub(elbowPoint).normalize();
  inverse.copy(upperQ).invert();lowerDirection.applyQuaternion(inverse);
  rest.copy(wrist).normalize();lowerQ.setFromUnitVectors(rest,lowerDirection);
  upper.quaternion.slerp(upperQ,weight);elbow.quaternion.slerp(lowerQ,weight);
}
