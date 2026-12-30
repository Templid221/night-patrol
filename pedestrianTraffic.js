import {frameGrid} from './frameGrid.js';
// Keep vehicle checks local to each pedestrian instead of comparing every
// pedestrian with every car in the city.
export function createPedestrianTraffic(){
  const size=24,grid=frameGrid(),cells=grid.cells;
  const cell=(x,z)=>Math.floor(x/size)*10000+Math.floor(z/size);
  function refresh(cars,controlled,drivenSpeed,time){
    grid.clear();
    for(const car of cars){
      if(car.aircraftProxy||car.isAircraftWreck||car.towedBy||car.mesh.visible===false)continue;
      const speed=car===controlled?drivenSpeed:car.pedestrianSpeed||0;
      const horn=car===controlled?car.hornTimer>0:car.hornTick>0&&time-car.hornTick<1.1;
      if(Math.abs(speed)<.5&&!horn)continue;
      const p=car.mesh.position,yaw=car.mesh.rotation.y,sign=speed<0?-1:1;
      const entry={car,p,speed:Math.abs(speed),horn,yielding:car!==controlled&&car.yieldingPedestrians,fx:Math.cos(yaw)*sign,fz:-Math.sin(yaw)*sign};
      const key=cell(p.x,p.z);
      grid.add(key,entry);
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
        const {car,p,speed,horn,yielding,fx,fz}=entry;
        if(Math.abs(p.y-y)>1.6)continue;
        const dx=x-p.x,dz=z-p.z,distance=dx*dx+dz*dz;
        const ahead=dx*fx+dz*fz,side=Math.abs(dx*fz-dz*fx);
        const reach=car.halfW+Math.min(19,Math.max(horn?8:1.5,speed*1.3));
        const danger=(horn||speed>=.5&&!yielding)&&ahead>=-car.halfW*.4&&ahead<=reach&&side<car.halfD+1.05;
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

// The latest pedestrian poses are indexed once per frame for the vehicles.
// A crossing occupies the whole crosswalk until its walkers reach the curb.
export function createRoadPedestrians(){
  const grid=frameGrid(),cells=grid.cells,size=32;
  const walkers=frameGrid(),crossings=frameGrid(),fineSize=8;
  const player={position:null,radius:.75};
  const key=(x,z)=>Math.floor(x/size)*10000+Math.floor(z/size);
  let maxRadius=.4;
  function clear(){grid.clear();walkers.clear();crossings.clear();maxRadius=.4;}
  function setPlayer(position,radius=.75){player.position=position;player.radius=radius;}
  function add(person){
    const p=person.position,id=key(p.x,p.z);
    grid.add(id,person);maxRadius=Math.max(maxRadius,person.radius??.4);
    // Crossers have a special right-of-way rule spanning the entire road.
    // Other pedestrians need only be tested inside the forward corridor.
    if(person.crossingAxis)crossings.add(id,person);
    else walkers.add(Math.floor(p.x/fineSize)*10000+Math.floor(p.z/fineSize),person);
  }

  function gapTo(car,person,fx,fz){
    const p=car.mesh.position,q=person.position;
    if(!q||Math.abs(q.y-p.y)>1.6)return Infinity;
    const dx=q.x-p.x,dz=q.z-p.z;
    let forward=dx*fx+dz*fz,lateral=Math.abs(dx*fz-dz*fx);
    // A pedestrian crossing from the opposite lane still has right of way.
    const axis=car.turnPlan?.progress!=null||car.roadLeg?.turn?null:person.crossingAxis;
    if(axis==='x'&&Math.abs(fz)>.85&&Math.abs(p.x-person.crossingCenter)<8.6){
      forward=dz*fz;lateral=0;
    }else if(axis==='z'&&Math.abs(fx)>.85&&Math.abs(p.z-person.crossingCenter)<8.6){
      forward=dx*fx;lateral=0;
    }
    const margin=person.radius==null?.65:person.radius+.2;
    if(forward<0||forward>35||lateral>=car.halfD+margin)return Infinity;
    // Leave room for a low-speed lane change if the player stays in the road.
    const buffer=person===player?4:axis?1.4:.9;
    return Math.max(0,forward-car.halfW-(person.radius??.4)-buffer);
  }
  function playerClearance(car,yaw=car.mesh.rotation.y){
    return gapTo(car,player,Math.cos(yaw),-Math.sin(yaw));
  }
  function clearance(car,yaw=car.mesh.rotation.y){
    const p=car.mesh.position,fx=Math.cos(yaw),fz=-Math.sin(yaw);
    let gap=gapTo(car,player,fx,fz);
    const cx=Math.floor(p.x/size),cz=Math.floor(p.z/size);
    const coarseKey=cx*10000+cz;
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const people=crossings.cells.get(coarseKey+i*10000+j);
      if(people)for(const person of people)gap=Math.min(gap,gapTo(car,person,fx,fz));
    }
    const margin=car.halfD+Math.max(.65,maxRadius+.2);
    const minX=Math.max((cx-1)*size,p.x+Math.min(0,fx*35)-Math.abs(fz)*margin);
    const maxX=Math.min((cx+2)*size-1e-8,p.x+Math.max(0,fx*35)+Math.abs(fz)*margin);
    const minZ=Math.max((cz-1)*size,p.z+Math.min(0,fz*35)-Math.abs(fx)*margin);
    const maxZ=Math.min((cz+2)*size-1e-8,p.z+Math.max(0,fz*35)+Math.abs(fx)*margin);
    const x1=Math.floor(maxX/fineSize),z0=Math.floor(minZ/fineSize),z1=Math.floor(maxZ/fineSize);
    for(let i=Math.floor(minX/fineSize);i<=x1;i++)for(let j=z0;j<=z1;j++){
      const people=walkers.cells.get(i*10000+j);
      if(people)for(const person of people)gap=Math.min(gap,gapTo(car,person,fx,fz));
    }
    return gap;
  }
  function safeSpeed(gap,dt){
    // A comfortable braking distance, with a hard stop before the crossing.
    return Math.min(Math.sqrt(2*5.5*gap),gap/Math.max(dt,.001));
  }
  function blocked(car,position=car.mesh.position,yaw=car.mesh.rotation.y,previous=car.mesh.position,margin=0){
    const fx=Math.cos(yaw),fz=-Math.sin(yaw);
    let hit=false;
    function test(person){
      if(hit)return;
      const p=person.position;
      if(!p||Math.abs(p.y-position.y)>1.6)return;
      const dx=p.x-position.x,dz=p.z-position.z;
      const radius=(person.radius??.4)+margin;
      if(Math.abs(dx*fx+dz*fz)>=car.halfW+radius||Math.abs(dx*fz-dz*fx)>=car.halfD+radius)return;
      // If someone stepped against a stationary vehicle, let it move away.
      const ox=p.x-previous.x,oz=p.z-previous.z;
      const c=Math.cos(car.mesh.rotation.y),s=Math.sin(car.mesh.rotation.y);
      const alreadyInside=Math.abs(ox*c-oz*s)<car.halfW+radius&&Math.abs(ox*s+oz*c)<car.halfD+radius;
      if(!alreadyInside||dx*dx+dz*dz<=ox*ox+oz*oz+.00001)hit=true;
    }
    test(player);
    // A sweep sample only overlaps cells touched by the expanded vehicle.
    // Keep the wider braking query above for people entering crosswalks.
    const radius=maxRadius+margin;
    const rx=Math.abs(fx)*(car.halfW+radius)+Math.abs(fz)*(car.halfD+radius);
    const rz=Math.abs(fz)*(car.halfW+radius)+Math.abs(fx)*(car.halfD+radius);
    const x1=Math.floor((position.x+rx)/size),z1=Math.floor((position.z+rz)/size);
    const z0=Math.floor((position.z-rz)/size);
    for(let i=Math.floor((position.x-rx)/size);!hit&&i<=x1;i++)
      for(let j=z0;!hit&&j<=z1;j++){
        const people=cells.get(i*10000+j);
        if(people)for(const person of people)test(person);
      }
    return hit;
  }
  return {clear,add,setPlayer,playerClearance,clearance,safeSpeed,blocked,get player(){return player;}};
}
