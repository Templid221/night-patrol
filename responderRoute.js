// Prefer a turn around the block to continuing indefinitely away from a
// destination when the immediately shorter edge would be a U-turn.
export function chooseNextRoadLink(start,distances,avoid,previous){
  let best=start,bestScore=Infinity;
  for(const link of start.links){
    if(link===previous||start===avoid?.from&&link===avoid.to)continue;
    const distance=distances.get(link)??Infinity;
    const straightAway=previous&&((previous.x===start.x&&link.x===start.x)||(previous.z===start.z&&link.z===start.z))&&distance>=(distances.get(start)??Infinity);
    const score=distance+(straightAway ? .25 : 0);
    if(score<bestScore){best=link;bestScore=score;}
  }
  return best;
}

// Directed road legs keep responders on the same right-hand lane convention
// as civilian traffic. Turning paths remain within the intersection.
export function createResponderRoutes({nearest,nextHop}){
  const axisOf=(a,b)=>a.x===b.x?'z':'x';
  const crossOf=axis=>axis==='x'?'z':'x';
  const laneOf=(axis,sign)=>axis==='x'?sign:-sign;
  const forward=(axis,sign)=>axis==='x'?[sign,0]:[0,sign];
  const lanePoint=(node,axis,sign,offset,along=0)=>{
    const cross=crossOf(axis),point={x:node.x,z:node.z};
    point[axis]+=along*sign;point[cross]+=laneOf(axis,sign)*offset;
    return point;
  };
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
  function initial(unit,destination){
    const p=unit.mesh.position,yaw=unit.mesh.rotation.y,origin=nearest(p);
    const nearby=new Set([origin,...origin.links,...origin.links.flatMap(node=>node.links)]);
    let best=null,score=Infinity;
    for(const from of nearby)for(const to of from.links){
      const axis=axisOf(from,to),cross=crossOf(axis),sign=Math.sign(to[axis]-from[axis]);
      const along=(p[axis]-from[axis])*sign,length=Math.abs(to[axis]-from[axis]);
      if(along < -10||along>length+3)continue;
      const [dx,dz]=forward(axis,sign),alignment=dx*Math.cos(yaw)-dz*Math.sin(yaw);
      const lateral=Math.abs(p[cross]-from[cross]-laneOf(axis,sign)*3.2);
      const candidate=lateral+Math.max(0,-along)+(1-alignment)*14;
      if(candidate<score){score=candidate;best={from,to,axis,sign};}
    }
    if(best)return best;
    const to=nextHop(origin,destination,null);
    if(to===origin)return null;
    const axis=axisOf(origin,to),sign=Math.sign(to[axis]-origin[axis]);
    return {from:origin,to,axis,sign};
  }
  function next(unit,target){
    const p=unit.mesh.position,offset=unit.siren?1.8:3.2;
    const arrival=target.arrival;
    let destination=unit.routeDestination;
    if(!destination||Math.hypot(target.x-destination.x,target.z-destination.z)>15){
      destination=unit.routeDestination={x:target.x,z:target.z,node:nearest(arrival?.entry||target)};
    }
    destination=destination.node;
    let leg=unit.roadLeg;
    if(!leg||unit.goal!==leg.to||!leg.turn&&(p[leg.axis]-leg.to[leg.axis])*leg.sign>3){
      leg=initial(unit,destination);unit.roadLeg=leg;
      if(!leg)return null;
      unit.goal=leg.to;
    }
    const {from,to,axis,sign}=leg,cross=crossOf(axis);
    const right=laneOf(axis,sign),lateral=(p[cross]-to[cross])*right;
    if(!leg.turn&&lateral<-.1&&Math.abs(lateral)<9){
      const point={x:p.x,z:p.z};point[cross]=to[cross]+right*offset;
      return {point,axis,sign,offset,leg,align:true};
    }
    // A target on this road can be reached directly from the appropriate
    // lane, including on the middle of a bridge.
    const targetAlong=(target[axis]-from[axis])*sign;
    const span=(to[axis]-from[axis])*sign;
    const onLeg=(!arrival||arrival.axis===axis&&arrival.sign===sign)&&Math.abs(target[cross]-to[cross])<12&&targetAlong>=0&&targetAlong<=span&&
      (target[axis]-p[axis])*sign>=-.05;
    if(onLeg&&!leg.turn){
      const stop=lanePoint(to,axis,sign,arrival?.offset??offset,targetAlong-span);
      if(distance(p,stop)<.4)return null;
      return {point:stop,axis,sign,offset,leg,final:true};
    }
    if(!leg.turn){
      const radius=unit.towing?Math.min(15,10+unit.towing.halfW):9;
      const approach=lanePoint(to,axis,sign,offset,-radius);
      if((approach[axis]-p[axis])*sign>.35)return {point:approach,axis,sign,offset,leg};
      let exit=nextHop(to,destination,unit.avoid,from);
      if(arrival&&to===destination){
        exit=to.links.find(link=>axisOf(to,link)===arrival.axis&&Math.sign(link[arrival.axis]-to[arrival.axis])===arrival.sign)||exit;
      }
      if(exit===to){
        // The destination can be halfway along the next road (an accident,
        // bus-sized wreck, or building entrance), not at a graph node.
        // Choose the linked street whose projection actually reaches it.
        let best=Infinity;
        for(const link of to.links){
          if(unit.avoid?.from===to&&unit.avoid.to===link)continue;
          const linkAxis=axisOf(to,link),linkCross=crossOf(linkAxis);
          const heading=Math.sign(link[linkAxis]-to[linkAxis]);
          const along=(target[linkAxis]-to[linkAxis])*heading;
          if(along<.5||along>Math.abs(link[linkAxis]-to[linkAxis])+5)continue;
          const error=Math.abs(target[linkCross]-to[linkCross])+(link===from?4:0);
          if(error<best){best=error;exit=link;}
        }
        if(exit===to){
          const stop=lanePoint(to,axis,sign,offset);
          return distance(p,stop)>.4?{point:stop,axis,sign,offset,leg,final:true}:null;
        }
      }
      if(exit===from&&to.links.length>1){
        const alternatives=to.links.filter(link=>link!==from&&!(unit.avoid?.from===to&&unit.avoid.to===link));
        exit=alternatives.find(link=>axisOf(to,link)!==axis)||alternatives[0]||exit;
      }
      const nextAxis=axisOf(to,exit),nextSign=Math.sign(exit[nextAxis]-to[nextAxis]);
      const end=lanePoint(to,nextAxis,nextSign,offset,radius);
      const control=axis===nextAxis?{x:to.x,z:to.z}:{x:approach.x,z:approach.z};
      if(axis===nextAxis){control[cross]=approach[cross];}
      else {control[axis]=end[axis];control[cross]=approach[cross];}
      // Preserve the actual starting pose after yielding or manual driving.
      leg.turn={start:{x:p.x,z:p.z},control,end,exit,nextAxis,nextSign,t:0,side:axis===nextAxis?0:(axis==='x'?1:-1)*sign*nextSign};
    }
    const turn=leg.turn;
    const t=Math.min(1,turn.t+.055),u=1-t;
    return {point:{x:u*u*turn.start.x+2*u*t*turn.control.x+t*t*turn.end.x,
      z:u*u*turn.start.z+2*u*t*turn.control.z+t*t*turn.end.z},axis,sign,offset,leg,turn,t};
  }
  function accepted(unit,plan){
    if(!plan.turn||distance(unit.mesh.position,plan.point)>.12)return;
    const turn=plan.turn;turn.t=plan.t;
    if(turn.t<1)return;
    unit.roadLeg={from:plan.leg.to,to:turn.exit,axis:turn.nextAxis,sign:turn.nextSign};
    unit.goal=turn.exit;
  }
  return {next,accepted};
}
