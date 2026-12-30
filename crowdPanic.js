// Local panic is attached to a person's persistent identity, not their
// timed stroll. A second incident extends the response without teleporting.
export function createCrowdPanic({solids,traffic,bridges,waterfront}){
  const states=new Map(),alarms=[];
  const radius=34,runTime=9;
  const landTurns=[0,.52,-.52,1.05,-1.05,Math.PI/2,-Math.PI/2,2.2,-2.2,Math.PI];
  const bridgeTurns=[0,Math.PI],samples=[.28,.65,1.05,1.55,2.4];
  let searches=0;
  function alarm(position,time){
    alarms.push({x:position.x,y:position.y,z:position.z,until:time+5});
    if(alarms.length>8)alarms.shift();
  }
  function refresh(time){
    searches=0;
    for(let i=alarms.length-1;i>=0;i--)if(alarms[i].until<=time)alarms.splice(i,1);
    for(const [key,state] of states)if(state.until<=time)states.delete(key);
  }
  function clear(){states.clear();alarms.length=0;}
  function stateFor(key,p,time,person){
    let state=states.get(key);
    if(state)return state;
    const incident=alarms.find(a=>Math.abs(a.y-p.y)<3&&Math.hypot(a.x-p.x,a.z-p.z)<radius);
    if(!incident)return null;
    state={source:incident,until:time+runTime,role:person?.role||'adult',id:person?.id||0,
      groupType:person?.groupType||'solo',position:{x:p.x,y:p.y,z:p.z,yaw:p.yaw||0}};
    states.set(key,state);return state;
  }
  // Keep fleeing pedestrians on the same bridge sidewalk or land bank.
  // In other areas they can use open sidewalks, passages and park paths.
  function onLand(x,z){
    const r=Math.max(Math.abs(x),Math.abs(z));
    return waterfront.length<2||r<waterfront[0]-.3||r>waterfront[1]+.3;
  }
  function destination(key,position,state,time){
    // Route searches test dozens of collision samples. Keep the selected
    // short waypoint until the next search; the walker still checks the
    // actual movement against pedestrians, traffic and props each frame.
    const plan=state.plan;
    if(plan&&time<plan.until&&(position.x-plan.goal.x)**2+(position.z-plan.goal.z)**2>.16){
      return plan.goal;
    }
    // A crash may alert a whole sidewalk at once. Spread full route
    // searches across frames; keep collision-checked movement live.
    if(searches>=6){
      if(plan)return plan.goal;
      const goal=search(key,position,state,1);
      state.plan={goal,until:time+.025+(Math.abs(state.id)%5)*.012};
      return goal;
    }
    searches++;
    const goal=search(key,position,state);
    state.plan={goal,until:time+.12+(Math.abs(state.id)%7)*.012};
    return goal;
  }
  function search(key,position,state,maxTurns=Infinity){
    const {x,y,z}=position;
    const bridge=bridges.find(b=>{
      const long=b.sign*((b.axis==='x'?x:z)-b.sign*b.islandHalf);
      const cross=(b.axis==='x'?z:x)-b.offset;
      return long>=b.start&&long<=b.end&&Math.abs(cross)>=b.roadWidth/2&&Math.abs(cross)<b.width/2;
    });
    let dx=x-state.source.x,dz=z-state.source.z;
    if(Math.hypot(dx,dz)<.05){dx=Math.sin(position.yaw||0);dz=Math.cos(position.yaw||0);}
    const heading=Math.atan2(dx,dz);
    const previous=state.heading??heading;
    let best=null,score=-Infinity;
    const turns=bridge?bridgeTurns:landTurns;
    const baseDistance=Math.hypot(x-state.source.x,z-state.source.z);
    const block=key.startsWith('block:')?key.split(':'):null;
    const bx=block?Number(block[1]):0,bz=block?Number(block[2]):0;
    for(let i=0;i<Math.min(turns.length,maxTurns);i++){
      const turn=turns[i];
      let a=heading+turn;
      if(bridge){
        const axis=bridge.axis==='x'?Math.PI/2:0;
        a=axis+((Math.cos(heading-axis)>=0)!==(turn!==0)?0:Math.PI);
      }
      const sx=Math.sin(a),sz=Math.cos(a),nx=x+sx*2.4,nz=z+sz*2.4;
      // Test each short step, so a narrow pole or fence cannot be skipped.
      let clearDistance=0;
      for(const distance of samples){
        const px=x+sx*distance,pz=z+sz*distance;
        if(!bridge&&!onLand(px,pz))break;
        if(bridge){
          const along=bridge.sign*((bridge.axis==='x'?px:pz)-bridge.sign*bridge.islandHalf);
          if(along<bridge.start||along>bridge.end)break;
        }
        if(block&&(Math.abs(px-bx)>20.5||Math.abs(pz-bz)>20.5))break;
        if(solids.blocked(px,y,pz,.34,.34,1.7,0)||traffic.containsPedestrian(px,y,pz,.4))break;
        clearDistance=distance;
      }
      if(clearDistance<.28)continue;
      const increase=Math.hypot(nx-state.source.x,nz-state.source.z)-baseDistance;
      const candidate=clearDistance*1.1+increase+Math.cos(a-previous)*1.15;
      if(candidate>score){score=candidate;best={x:x+sx*clearDistance,z:z+sz*clearDistance,y,yaw:a};}
    }
    if(best){state.heading=best.yaw;return best;}
    return {x,y,z,yaw:previous};
  }
  return {alarm,refresh,clear,stateFor,destination,states};
}
