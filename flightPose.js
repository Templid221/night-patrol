// Shared flight targets. Each rig supplies its own shoulder roll for its bind pose.
export function flightPose(pose, time) {
  const flutter = Math.sin(time * 3.2);
  const balance = Math.sin(time * 2.2);
  pose.rightHip = 0.24 + 0.06 * flutter;
  pose.leftHip = 0.15 - 0.06 * flutter;
  pose.rightKnee = 0.20 - 0.04 * flutter;
  pose.leftKnee = 0.33 + 0.04 * flutter;
  pose.rightArm = -0.32 + 0.08 * balance;
  pose.leftArm = -0.32 - 0.08 * balance;
  pose.elbow = -0.18;
  pose.bank = 0.07 * balance;
  return pose;
}
