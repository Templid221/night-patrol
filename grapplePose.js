// Both rigs share the same pocket draw, backswing, snap and launch timing.
export const releaseTime=0.43;
export const latchTime=0.61;
const pocket=new THREE.Vector3(-0.08,-0.73,0.14).normalize();
const backswing=new THREE.Vector3(0.53,0.16,-0.42).normalize();
const overhead=new THREE.Vector3(0.29,0.66,0.18).normalize();

export function aimThroughThrow(aim,age,scratch) {
  if(age===null || age>=releaseTime)return;
  const step=THREE.MathUtils.smoothstep;
  scratch.copy(pocket)
    .lerp(backswing,step(age,0.12,0.26))
    .lerp(overhead,step(age,0.26,0.34))
    .lerp(aim,step(age,0.34,releaseTime));
  aim.copy(scratch).normalize();
}
