// Short witness clips keep only the observations a phone could see. No live
// suspect position is recorded through buildings or outside camera range.
export function createCrimeFootage(){
  const cases=new Map(),earlyRecorders=new Map();
  function register(call,witnesses,time){
    if(!call)return null;
    let entry=cases.get(call.id);
    if(!entry){
      entry={id:call.id,focus:call.position.clone(),started:time,clips:[]};
      cases.set(call.id,entry);
    }
    call.footage=entry;
    const candidates=witnesses.filter(p=>p.key!==call.caller&&!earlyRecorders.has(p.key)&&
      !p.key.startsWith('bench:')&&!p.key.startsWith('bus-wait:')&&!p.key.startsWith('cross:'));
    for(const p of candidates.slice(0,Math.max(0,2-entry.clips.length))){
      const clip={key:p.key,frames:[],last:-Infinity};
      entry.clips.push(clip);
      earlyRecorders.set(p.key,{entry,clip,until:time+5.2,focus:entry.focus});
    }
    return entry;
  }
  function refresh(time){
    for(const [key,r] of earlyRecorders)if(r.until<=time)earlyRecorders.delete(key);
    for(const [id,entry] of cases)if(time-entry.started>240)cases.delete(id);
  }
  function recorder(key){return earlyRecorders.get(key);}
  function clipFor(caseId,key){
    const entry=cases.get(caseId);if(!entry)return null;
    let clip=entry.clips.find(c=>c.key===key);
    if(!clip&&entry.clips.length<8){clip={key,frames:[],last:-Infinity};entry.clips.push(clip);}
    return clip?{entry,clip}:null;
  }
  function capture(time,suspect,people,canSee,initial=false){
    if(!suspect)return;
    for(const person of people){
      // Initial witnesses start filming immediately, later witnesses only
      // contribute when their recording animation is actually active.
      const early=earlyRecorders.get(person.key);
      const recording=early||person.activity?.kind==='recordCrime'&&clipFor(person.activity.caseId,person.key);
      if(!recording||person.role==='child')continue;
      const {entry,clip}=recording;
      if(time-clip.last<.35||clip.frames.length>=55)continue;
      const eye=person.position?person.position.clone():new THREE.Vector3(person.x,person.y,person.z);
      eye.y+=1.4;
      const aim=entry.focus.clone().add(new THREE.Vector3(0,.9,0)).sub(eye);
      const subject=suspect.clone().add(new THREE.Vector3(0,1.0,0));
      const direction=subject.clone().sub(eye),distance=direction.length();
      let seen=distance<42&&distance>1&&Math.abs(subject.y-eye.y)<12;
      if(seen){
        if(aim.lengthSq()<.01)aim.set(Math.sin(person.yaw||0),0,Math.cos(person.yaw||0));
        seen=direction.clone().normalize().dot(aim.normalize())>.50&&canSee(eye,subject);
      }
      // A clip can be evidence of a crime even if it cannot identify the suspect.
      if(!seen&&clip.frames.length&&time-clip.last<.7)continue;
      clip.last=time;
      clip.frames.push({time,eye,focus:entry.focus.clone(),suspect:seen?suspect.clone():null});
    }
  }
  function clear(){cases.clear();earlyRecorders.clear();}
  return {register,refresh,recorder,capture,clear};
}

// Find the latest visible observation and infer an escape heading only
// from two recorded positions. Exclude shots with no identifiable subject.
export function reviewFootage(footage){
  const seen=footage?.clips.flatMap(clip=>clip.frames.filter(f=>f.suspect))||[];
  seen.sort((a,b)=>a.time-b.time);
  const latest=seen.at(-1);
  if(!latest)return null;
  const previous=[...seen].reverse().find(f=>latest.time-f.time>=.28&&latest.time-f.time<=5&&f.suspect.distanceToSquared(latest.suspect)>.8**2);
  const heading=previous?latest.suspect.clone().sub(previous.suspect):new THREE.Vector3();
  heading.y=0;
  if(heading.lengthSq()>.01)heading.normalize();
  return {position:latest.suspect.clone(),heading,time:latest.time,frames:seen.length};
}
