// Approximate road-car performance, tuned in SI units for the city scale.
// Each profile describes top speed (km/h), 0–100 km/h (seconds),
// engine cylinder count, idle/redline RPM, sound colour and gear count.
const car = (topSpeed, zeroToHundred, cylinders, idle, redline, tone, gears) =>
  ({topSpeed, zeroToHundred, cylinders, idle, redline, tone, gears});

const profiles = {
  'Cubara': car(155, 13.5, 4, 780, 5800, 0.42, 5),
  'Liga': car(180, 10.8, 4, 800, 6400, 0.48, 5),
  'Sedan': car(195, 9.5, 4, 750, 6500, 0.44, 6),
  'Terra': car(175, 11.8, 6, 720, 5500, 0.36, 6),
  'Post Van': car(145, 16, 4, 760, 4100, 0.28, 5),
  'Road Service': car(130, 19, 6, 650, 3800, 0.24, 5),
  'City Bus': car(100, 28, 6, 600, 2500, 0.15, 6),
  'Garbage Truck': car(90, 34, 6, 580, 2300, 0.13, 6),
  'Mini JCW F56': car(245, 5.8, 4, 830, 6700, 0.66, 6),
  'Mercedes-Benz W211 E55': car(250, 4.7, 8, 680, 6100, 0.78, 5),
  'Lamborghini Diablo SV': car(320, 3.9, 12, 950, 7800, 0.94, 5),
  'Mercy Ambulance': car(155, 14, 6, 700, 4400, 0.38, 6),
  'Gotham Recovery': car(125, 20, 6, 650, 3500, 0.30, 5),
  'GCPD Cruiser': car(220, 7.0, 8, 700, 5800, 0.60, 6),
  'Engine 14': car(105, 26, 6, 600, 2800, 0.18, 6),
  'Batmobile': car(340, 3.2, 8, 750, 6800, 0.85, 6),
  'Jokermobile': car(295, 4.6, 8, 900, 7000, 0.88, 5)
};
export const vehicleProfile = model => profiles[model] || profiles.Sedan;

export function drivePerformance(profile, speed, throttle, brake, boost, dt, condition=1) {
  // Braking builds with road speed. Fast cars need significantly more
  // stopping distance, while a parking-speed tap comes to a gentle stop.
  const magnitude=Math.abs(speed);
  if (brake) return Math.sign(speed)*Math.max(0,magnitude-Math.min(20,8+magnitude*.18)*dt);
  if (!throttle) return Math.sign(speed)*Math.max(0, magnitude-(1.85+0.050*magnitude+0.0012*magnitude*magnitude)*dt);
  if (speed*throttle<0) return Math.sign(speed)*Math.max(0, magnitude-Math.min(17,6.5+magnitude*.16)*dt);

  const maxSpeed=profile.topSpeed/3.6 * condition;
  const limit=throttle<0 ? 11 : maxSpeed;
  const ratio=Math.min(1,Math.abs(speed)/Math.max(1,limit));
  const acceleration=27.78/profile.zeroToHundred * 1.95 * (1-0.90*ratio**2)
    * condition*(boost?1.28:1);
  return Math.sign(throttle)*Math.min(limit,Math.abs(speed)+acceleration*dt);
}
