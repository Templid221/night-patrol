// Each incident has a different sequence of tasks. Combat is one option
// in a plan alongside timed access, rescue, transport and evacuation.
export const batTypes=[
  {type:'Store robbery',plan:'robbery',prop:'evidence',count:3,hp:2},
  {type:'Smuggler interception',plan:'cargo',prop:'cargo',count:3,hp:2},
  {type:'Bridge sabotage',plan:'defuse',prop:'charge',count:2,hp:2},
  {type:'Hostage rescue',plan:'hostage',prop:'barrier',count:3,hp:2,hostage:true},
  {type:'Building fire rescue',plan:'fire',prop:'grid',fire:true,hostage:true},
  {type:'Gang blockade',plan:'blockade',prop:'barrier',count:4,hp:3},
  {type:'Evidence theft',plan:'evidence',prop:'evidence',count:2,hp:2},
  {type:'Bridge ambush',plan:'hostage',prop:'barrier',count:3,hp:2,hostage:true},
  {type:'Electrical fire',plan:'fire',prop:'grid',fire:true,hostage:true}
];
export const jokerTypes=[
  {type:'Vault heist',plan:'vault',prop:'vault'},
  {type:'Cargo theft',plan:'cargoTheft',prop:'cargo'},
  {type:'Bridge sabotage',plan:'plant',prop:'charge',fire:true},
  {type:'Grid sabotage',plan:'grid',prop:'grid',fire:true},
  {type:'Evidence swap',plan:'swap',prop:'evidence'},
  {type:'Traffic control takeover',plan:'traffic',prop:'grid'},
  {type:'Armored cash raid',plan:'armored',prop:'vault'},
  {type:'Bridge blockade',plan:'blockRoad',prop:'barrier'},
  {type:'Supply depot sabotage',plan:'plant',prop:'cargo',fire:true}
];

const point=(mission,offset,nearby)=>{
  const p=mission.pos.clone();
  const axis=mission.bridge?.axis||'x';
  function candidate(amount){
    const v=p.clone();v[axis]+=amount;
    if(mission.bridge){
      const b=mission.bridge,along=b.sign*v[axis]-b.islandHalf;
      if(along<b.start+2||along>b.end-2)return null;
      v.y=b.roadHeight(along)+b.sidewalkHeight;
    }
    const blocked=nearby(v,3).some(b=>!b.bridgeDeck&&b.max.y>v.y+.6&&b.min.y<v.y+2 &&
      v.x+.45>b.min.x&&v.x-.45<b.max.x&&v.z+.45>b.min.z&&v.z-.45<b.max.z);
    return blocked?null:v;
  }
  return candidate(offset)||candidate(-offset)||candidate(offset*.65)||candidate(-offset*.65)||p;
};
function codeSequence(){
  return Array.from({length:3},()=>7+Math.floor(Math.random()*3));
}

export function createMissionPlan(mission,definition,nearby){
  const at=n=>point(mission,n,nearby);
  const step=(kind,title,offset=0,options={})=>({kind,title,point:at(offset),...options});
  const hold=(title,offset,seconds,prop,options={})=>step('hold',title,offset,{seconds,prop,...options});
  const fight=()=>step('fight','Neutralize the suspects',0,{prop:definition.prop});
  const clue=(title,offset)=>hold(title,offset,1.6,'grid',{clue:true});
  const code=(title,offset,prop='grid')=>step('code',title,offset,{prop,seconds:1});
  const timing=(title,offset,prop='grid')=>step('timing',title,offset,{prop,cycles:2});
  const carry=(title,offset,prop='cargo')=>hold(title,offset,1.4,prop,{carry:true});
  const drop=(title,offset,vehicle=false)=>step(vehicle?'driveDrop':'deliver',title,offset,{prop:null});
  const safe=(title,offset)=>step('evacuate',title,offset,{prop:null});
  let steps;
  switch(definition.plan){
    case 'robbery':
      steps=[fight(),carry('Recover the stolen property',0,'evidence'),drop('Return evidence to the police handoff',38)];break;
    case 'cargo':
      steps=[hold('Inspect the smuggler manifest',-13,2,'cargo',{guardSafe:true}),fight(),
        timing('Disable the shipment tracker',0,'grid'),drop('Secure the seized shipment',32)];break;
    case 'defuse':
      steps=[clue('Read the control panel sequence',-22),code('Disarm the first device',0,'charge'),
        timing('Isolate the second device',22,'charge'),drop('Confirm the bridge is clear',42)];break;
    case 'hostage':
      steps=[hold('Open the escape route — smoke or stun guards',-12,2,'grid',{guardSafe:true}),
        hold('Free the hostage',0,2.3,'barrier',{guardSafe:true,rescue:true}),
        step('escort','Escort the hostage to safety',38,{prop:null})];break;
    case 'fire':
      steps=[hold('Isolate the building power',-15,2.2,'grid'),hold('Reach and assist the trapped civilian',0,2.5,null,{rescue:true}),
        step('escort','Escort the civilian out of danger',33,{prop:null}),hold('Activate the emergency water valve',43,3,'grid',{extinguish:true})];break;
    case 'blockade':
      steps=[fight(),timing('Release the barrier mechanism',0,'barrier'),hold('Secure the road for police',18,1.5,'grid')];break;
    case 'evidence':
      steps=[hold('Locate the missing evidence locker',-15,1.5,'grid',{guardSafe:true}),fight(),
        clue('Read the evidence locker ID',0),code('Unlock the evidence locker',12,'vault'),carry('Recover evidence',12,'evidence'),drop('Deliver to police',40)];break;
    case 'vault':
      steps=[clue('Scout the security terminal',-18),code('Open the vault',0,'vault'),
        carry('Collect the cash',0,'vault'),drop('Deliver the loot to the stash',44)];break;
    case 'cargoTheft':
      steps=[timing('Bypass the cargo seal',0,'cargo'),carry('Grab the cargo',0,'cargo'),
        drop('Bring a getaway vehicle and stop at the drop-off',54,true)];break;
    case 'plant':
      steps=[hold('Place the first fictional device',-16,2.2,'charge'),timing('Synchronize the second device',18,'charge'),
        safe('Get to the safe distance before activation',43)];break;
    case 'grid':
      steps=[clue('Read the grid terminal code',-18),code('Access the control cabinet',0),
        timing('Complete the remote override',25),safe('Leave the affected area',46)];break;
    case 'swap':
      steps=[hold('Bypass the scanner — smoke if police are near',-14,2,'grid',{stealth:true}),
        timing('Swap the evidence during the green window',0,'evidence'),carry('Take the stolen evidence',0,'evidence'),drop('Reach the hidden stash',40)];break;
    case 'traffic':
      steps=[timing('Override the first traffic controller',-20),timing('Override the second controller',20),
        hold('Upload the fictional route program',0,2.4,'grid'),safe('Leave the intersection',43)];break;
    case 'armored':
      steps=[clue('Find the shipment access code',-15),code('Unlock the cash container',0,'vault'),
        carry('Load the cash',0,'cargo'),drop('Use a getaway vehicle for delivery',59,true)];break;
    case 'blockRoad':
      steps=[hold('Collect the barrier controls',-13,1.8,'grid'),timing('Set the first barrier',0,'barrier'),
        timing('Set the second barrier',20,'barrier'),safe('Leave the bridge approach',46)];break;
    default:steps=[fight(),hold('Secure the scene',0,2,'evidence')];
  }
  // Every mission must contain a genuine keyboard challenge. For missions
  // without a vault code, insert a solvable circuit before the handoff.
  if(!steps.some(task=>task.kind==='code')){
    let index=steps.findIndex(task=>task.carry||task.rescue||task.kind==='evacuate'||task.kind==='deliver'||task.kind==='driveDrop');
    if(index<0)index=Math.max(1,steps.length-1);
    const next=steps[index];
    steps.splice(index,0,{kind:'puzzle',title:'Match the security circuit',point:next.point.clone(),
      prop:'grid',guardSafe:Boolean(next.guardSafe),stealth:Boolean(next.stealth)});
  }
  const circuitGoal=makeCircuitGoal();
  return {steps,index:0,progress:0,phase:0,input:0,successes:0,code:codeSequence(),hint:0,carrying:false,
    puzzleSolved:false,circuit:0,circuitGoal,circuitHint:null,
    rescued:false,penalty:0,activated:false};
}

export const currentTask=plan=>plan?.steps[plan.index];
export const taskProgress=plan=>{
  const task=currentTask(plan);if(!task)return 1;
  if(task.kind==='hold')return Math.min(1,plan.progress/task.seconds);
  if(task.kind==='code')return plan.input/plan.code.length;
  if(task.kind==='timing')return plan.successes/task.cycles;
  if(task.kind==='puzzle')return 1-[0,1,2,3].filter(i=>((plan.circuit^plan.circuitGoal)&(1<<i))!==0).length/4;
  return 0;
};
export function nextTask(plan){
  plan.index++;plan.progress=plan.phase=plan.input=plan.successes=0;plan.hint=2.7;plan.circuitHint=null;
}
export function inTimingWindow(plan){const p=plan.phase%2.2;return p>=.82 && p<=1.42;}

// Four lamps. A switch toggles itself and its immediate neighbors. The
// matrix is invertible; a goal constructed from two or three distinct
// switches always has a valid, nontrivial solution.
export const CIRCUIT_KEYS=[7,8,9,0];
export function toggleCircuit(mask,index){
  const flip=(1<<index)|(1<<((index+1)%4))|(1<<((index+3)%4));
  return mask^flip;
}
function makeCircuitGoal(){
  const order=[0,1,2,3];
  for(let i=3;i>0;i--){const j=Math.floor(Math.random()*(i+1));[order[i],order[j]]=[order[j],order[i]];}
  return order.slice(0,Math.random()<.5?2:3).reduce(toggleCircuit,0);
}
export function circuitHint(plan){
  for(let mask=1;mask<16;mask++){
    let value=plan.circuit;
    for(let i=0;i<4;i++)if(mask&(1<<i))value=toggleCircuit(value,i);
    if(value===plan.circuitGoal)return CIRCUIT_KEYS.find((_,i)=>mask&(1<<i));
  }
  return null;
}
