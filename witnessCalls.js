// One call per nearby incident, even when several witnesses see the same
// event. Reports keep the original position while the suspect moves away.
export function createWitnessCalls(){
  const calls=[],byCaller=new Map(),ready=[];
  let serial=0;
  function queue(position,details,witnesses,time){
    const existing=calls.find(call=>time-call.started<12&&Math.abs(call.position.y-position.y)<3&&
      (details.victim?call.victim?.key===details.victim.key||!call.victim&&call.position.distanceToSquared(position)<14**2:call.position.distanceToSquared(position)<14**2));
    if(existing){
      if(details.victim){
        const needsUpgrade=!existing.victim||details.fatal&&!existing.fatal;
        existing.victim=details.victim;
        existing.position.copy(position);
        existing.fatal=existing.fatal||details.fatal;
        if(existing.sent&&needsUpgrade)ready.push({...existing});
      }
      return existing;
    }
    const witness=witnesses.find(person=>!byCaller.has(person.key));
    if(!witness)return null;
    const call={id:++serial,position:position.clone(),caller:witness.key,started:time,
      reason:details.reason||'Crime reported',victim:details.victim||null,fatal:Boolean(details.fatal),
      age:0,sent:false,ended:false,role:witness.role,callerId:witness.id,groupType:witness.groupType,waitingPosition:witness.position.clone()};
    calls.push(call);byCaller.set(witness.key,call);
    return call;
  }
  function tick(dt,time,isAvailable){
    for(const call of calls){
      if(call.ended)continue;
      if(!isAvailable(call.caller)){
        byCaller.delete(call.caller);call.ended=true;continue;
      }
      // The initial second is a retreat and reaching for the phone. The
      // dispatch receives the location after the caller speaks to them.
      call.age+=dt;
      if(!call.sent&&call.age>=3.1){call.sent=true;ready.push({...call});}
      if(call.age>=145){byCaller.delete(call.caller);call.ended=true;}
    }
    for(let i=calls.length-1;i>=0;i--)if(calls[i].ended&&time-calls[i].started>18)calls.splice(i,1);
  }
  function release(key){const call=byCaller.get(key);if(call){call.ended=true;byCaller.delete(key);}}
  function interview(key,officer){const call=byCaller.get(key);if(call)call.interviewer=officer.clone();}
  function drain(){return ready.splice(0,ready.length);}
  function clear(){calls.length=ready.length=0;byCaller.clear();}
  return {queue,tick,drain,clear,release,interview,forCaller:key=>byCaller.get(key),get waiting(){return byCaller.values();},calls};
}
