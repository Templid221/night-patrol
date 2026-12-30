// Only ground-level structures and the bridge spans can touch street traffic.
// Index once after the city has installed its last props, including kiosks.
const cell=(x,z,size)=>Math.floor(x/size)*10000+Math.floor(z/size);
export function streetSolids(boxes,temporary=()=>[]){
  const grid=new Map(),size=8;
  let indexed=0;
  const vehicleQueries=new WeakMap();
  function refresh(){
    while(indexed<boxes.length){
      const b=boxes[indexed++];
      if(b.bridgeDeck||b.max.y<=.55||b.min.y>13)continue;
      for(let i=Math.floor(b.min.x/size);i<=Math.floor(b.max.x/size);i++)
        for(let j=Math.floor(b.min.z/size);j<=Math.floor(b.max.z/size);j++){
          const id=i*10000+j;
          if(!grid.has(id))grid.set(id,[]);
          grid.get(id).push(b);
        }
    }
  }
  function blocked(x,y,z,length,width,height,yaw,includeTemporary=true){
    const c=Math.cos(yaw),s=Math.sin(yaw),a=Math.abs(c),b=Math.abs(s);
    const rx=a*length+b*width,rz=b*length+a*width;
    const maxI=Math.floor((x+rx)/size),minJ=Math.floor((z-rz)/size),maxJ=Math.floor((z+rz)/size);
    for(let i=Math.floor((x-rx)/size);i<=maxI;i++){
      for(let j=minJ;j<=maxJ;j++){
        const list=grid.get(i*10000+j);
        if(!list)continue;
        for(const {min,max} of list){
          if(x+rx<=min.x||x-rx>=max.x||z+rz<=min.z||z-rz>=max.z||
             y+height<=min.y||y>=max.y)continue;
          if(yaw===0)return true;
          // Complete the separating-axis test on the vehicle's own axes.
          const hw=(max.x-min.x)/2,hd=(max.z-min.z)/2;
          const dx=x-min.x-hw,dz=z-min.z-hd;
          if(Math.abs(dx*c-dz*s)<length+hw*a+hd*b&&
             Math.abs(dx*s+dz*c)<width+hw*b+hd*a)return true;
        }
      }
    }
    if(includeTemporary)for(const box of temporary()){
      if(x+rx>box.min.x&&x-rx<box.max.x&&z+rz>box.min.z&&z-rz<box.max.z&&y+height>box.min.y&&y<box.max.y)return true;
    }
    return false;
  }
  function vehicle(car,p,yaw){
    // The static geometry does not move. Waiting traffic often repeats
    // exactly the same sweep sample on consecutive simulation ticks.
    let query=vehicleQueries.get(car);
    if(query&&query.revision===indexed&&query.x===p.x&&query.y===p.y&&query.z===p.z&&
      query.yaw===yaw&&query.w===car.halfW&&query.d===car.halfD&&query.h===car.height)return query.hit;
    const hit=blocked(p.x,p.y,p.z,car.halfW+.06,car.halfD+.06,car.height,yaw,false);
    if(!query){query={};vehicleQueries.set(car,query);}
    query.revision=indexed;query.x=p.x;query.y=p.y;query.z=p.z;query.yaw=yaw;
    query.w=car.halfW;query.d=car.halfD;query.h=car.height;query.hit=hit;
    return hit;
  }
  return {refresh,blocked,vehicle};
}

// Keep each walker's last accepted position reserved until their turn.
// This prevents two pedestrians from exchanging places in a single tick.
export function pedestrianSpace(solids,traffic,spacing){
  const people=new Map(),cells=new Map(),radius=.34;
  let frame=0,dt=0,clock=0;
  function begin(delta){frame++;dt=delta;clock+=delta;}
  function remove(p){
    const bucket=cells.get(p.cell);
    bucket.delete(p);
    if(!bucket.size)cells.delete(p.cell);
  }
  function end(){
    for(const [key,p] of people)if(clock-p.seen>1.5){remove(p);people.delete(key);}
  }
  function clear(){people.clear();cells.clear();}
  function forget(key){const p=people.get(key);if(p){remove(p);people.delete(key);}}
  function free(p,x,y,z,seat,ride,options){
    const r=options?.radius??radius,height=options?.height??1.82;
    if(!seat&&solids.blocked(x,y,z,r,r,height,0))return false;
    if(traffic.containsPedestrian(x,y,z,r+.06,ride))return false;
    const id=cell(x,z,2);
    for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){
      const bucket=cells.get(id+i*10000+j);
      if(bucket)for(const q of bucket){
        if(q!==p&&Math.abs(y-q.y)<Math.max(height,q.height??1.82)&&(x-q.x)**2+(z-q.z)**2<(r+(q.radius??radius)+.06)**2)return false;
      }
    }
    return true;
  }
  const angles=[0,.65,1.12,-.65,-1.12];
  function place(key,x,y,z,yaw,seat=false,ride=null,options=null){
    let p=people.get(key);
    const bridge=key.startsWith('bridge:'),cross=key.startsWith('cross:');
    const block=key.startsWith('block:');
    if(!p){
      // At the visibility boundary, choose a clear point along the path.
      let offset=0;
      for(const shift of [0,.8,-.8,1.6,-1.6]){
        if(options?.maxSpawnOffset!==undefined&&Math.abs(shift)>options.maxSpawnOffset)return null;
        const px=x+Math.sin(yaw)*shift,pz=z+Math.cos(yaw)*shift;
        if(bridge&&shift)return null;
        if(free(null,px,y,pz,seat,ride,options)){offset=shift;break;}
        if(seat||cross||ride||shift===-1.6)return null;
      }
      p={x:x+Math.sin(yaw)*offset,y,z:z+Math.cos(yaw)*offset,side:1,yaw,phase:0,still:true,detour:0,radius:options?.radius??radius,height:options?.height??1.82};
      people.set(key,p);
    }else{
      const dx=x-p.x,dz=z-p.z,dist=Math.hypot(dx,dz);
      const step=Math.min(dist,dt*(options?.speed??(cross||ride?5.4:2.35)),.28);
      p.still=true;
      p.detour=Math.max(0,p.detour-dt);
      if(step>.00001){
        const ux=dx/dist,uz=dz/dist;
        const choices=p.detour>0?[.65,1.12,0]:angles;
        for(const angle of choices){
          if(angle&&bridge)break;
          const c=Math.cos(angle),s=Math.sin(angle)*p.side;
          const px=p.x+step*(ux*c+uz*s),pz=p.z+step*(uz*c-ux*s);
          // Keep sidewalk detours inside the curb, including at corners.
          if((block||options?.block)&&(Math.abs(px-Math.round(x/spacing)*spacing)>20.55||Math.abs(pz-Math.round(z/spacing)*spacing)>20.55))continue;
          if(cross&&!options?.flee&&Math.abs((Math.abs(Math.cos(yaw))>.5?px-x:pz-z))>1.15)continue;
          if(!free(p,px,y,pz,seat,ride,options))continue;
          if(angle){if(angle<0)p.side*=-1;p.detour=.45;}
          yaw=Math.atan2(px-p.x,pz-p.z);
          p.phase+=Math.hypot(px-p.x,pz-p.z)*9;
          p.x=px;p.z=pz;p.still=false;
          break;
        }
      }
      if(!p.still||seat||ride)p.y=y;
    }
    const id=cell(p.x,p.z,2);
    if(p.cell!==id){
      if(p.cell!==undefined)remove(p);
      if(!cells.has(id))cells.set(id,new Set());
      cells.get(id).add(p);p.cell=id;
    }
    if(!p.still||seat){
      const delta=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw));
      p.yaw+=delta*Math.min(1,dt*12);
    }
    p.frame=frame;p.seen=clock;
    return p;
  }
  return {begin,place,end,clear,forget,get:key=>people.get(key)};
}
