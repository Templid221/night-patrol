// Signed velocity and braking input drive the same light state on every car.
export function updateBrakeLights(car,dt,speed,previousSpeed,braking=false,holding=false){
  const deceleration=(Math.abs(previousSpeed)-Math.abs(speed))/Math.max(dt,.001);
  car.brakeLightHold=Math.max(0,(car.brakeLightHold||0)-dt);
  if(braking||deceleration>1.5)car.brakeLightHold=.25;
  car.brakeLights=holding||car.brakeLightHold>0;
  car.reverseLights=speed<-.12;
}

export function resetVehicleLights(car){
  car.turnSignal=0;car.brakeLights=false;car.reverseLights=false;car.brakeLightHold=0;
}
