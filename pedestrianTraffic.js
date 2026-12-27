// Keep vehicle checks local to each pedestrian instead of comparing every
// pedestrian with every car in the city.
export function createPedestrianTraffic(){
  const size=24,cells=new Map();
  const cell=(x,z)=>Math.floor(x/size)*10000+Math.floor(z/size);
  function refresh(cars,controlled,drivenSpeed,time){
    cells.clear();
    for(const car of cars){
      if(car.aircraftProxy||car.isAircraftWreck||car.towedBy||car.mesh.visible===false)continue;
      const speed=car===controlled?drivenSpeed:car.pedestrianSpeed||0;
      const horn=car===controlled?car.hornTimer>0:car.hornTick>0&&time-car.hornTick<1.1;
      if(Math.abs(speed)<.5&&!horn)continue;
      const p=car.mesh.position,yaw=car.mesh.rotation.y,sign=speed<0?-1:1;
      const entry={car,p,speed:Math.abs(speed),horn,fx:Math.cos(yaw)*sign,fz:-Math.sin(yaw)*sign};
      const key=cell(p.x,p.z);
      if(!cells.has(key))cells.set(key,[]);
      cells.get(key).push(entry);
    }
  }

  // A moving vehicle is dangerous only within its swept travel corridor.
  // A horn also attracts attention outside that corridor.
  function threat(x,y,z,dangerOnly=false){
    const key=cell(x,z);
    let best=null,nearest=Infinity;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const list=cells.get(key+i*10000+j);
      if(!list)continue;
      for(const entry of list){
        const {car,p,speed,horn,fx,fz}=entry;
        if(Math.abs(p.y-y)>1.6)continue;
        const dx=x-p.x,dz=z-p.z,distance=dx*dx+dz*dz;
        const ahead=dx*fx+dz*fz,side=Math.abs(dx*fz-dz*fx);
        const reach=car.halfW+Math.min(19,Math.max(horn?8:1.5,speed*1.3));
        const danger=(speed>=.5||horn)&&ahead>=-car.halfW*.4&&ahead<=reach&&side<car.halfD+1.05;
        const alert=horn&&distance<18**2;
        if((danger||!dangerOnly&&alert)&&distance<nearest){
          nearest=distance;best=entry;
        }
      }
    }
    return best;
  }
  return {refresh,threat};
}
