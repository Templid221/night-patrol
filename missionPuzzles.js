// The terminal keys avoid the movement and zipline bindings.
export const PUZZLE_KEYS=[7,8,9,0];

function shuffle(values){
  for(let i=values.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));[values[i],values[j]]=[values[j],values[i]];
  }
  return values;
}
const randomInt=(min,max)=>min+Math.floor(Math.random()*(max-min+1));
const toggle=(mask,index)=>mask^((1<<index)|(1<<((index+1)%4))|(1<<((index+3)%4)));

export function createPuzzle(kind,round){
  const level=Math.max(1,Math.min(3,round));
  const puzzle={kind,level,entered:[],hint:null};
  if(kind==='circuit'){
    puzzle.live=0;
    puzzle.goal=shuffle([0,1,2,3]).slice(0,level).reduce(toggle,0);
  }else if(kind==='dial'){
    puzzle.size=level+1;puzzle.mod=level+2;
    puzzle.live=Array(puzzle.size).fill(0);
    puzzle.goal=Array.from({length:puzzle.size},()=>randomInt(1,puzzle.mod-1));
  }else if(kind==='order'){
    puzzle.values=shuffle(Array.from({length:12},(_,i)=>i+1)).slice(0,4);
    const sorted=[0,1,2,3].sort((a,b)=>puzzle.values[a]-puzzle.values[b]);
    puzzle.solution=level===3?[sorted[0],sorted[3],sorted[1],sorted[2]]:sorted.slice(0,level+2);
  }else if(kind==='balance'){
    puzzle.values=shuffle([2,3,4,5,6,7,8,9]).slice(0,4);
    puzzle.size=level+1;
    puzzle.goal=Array.from({length:puzzle.size},()=>puzzle.values[randomInt(0,3)]).reduce((a,b)=>a+b,0);
    puzzle.live=0;
  }
  return puzzle;
}

// Returns a valid next choice for the current state, or null when a
// partially entered load cannot reach its target with the remaining presses.
function balanceHint(puzzle){
  function route(total,remaining){
    if(!remaining)return total===0?[]:null;
    for(let i=0;i<4;i++){
      const rest=route(total-puzzle.values[i],remaining-1);
      if(rest)return [i,...rest];
    }
    return null;
  }
  return route(puzzle.goal-puzzle.live,puzzle.size-puzzle.entered.length)?.[0]??null;
}
export function puzzleHint(puzzle){
  let index=null;
  if(puzzle.kind==='circuit'){
    for(let mask=1;mask<16;mask++){
      let value=puzzle.live;
      for(let i=0;i<4;i++)if(mask&(1<<i))value=toggle(value,i);
      if(value===puzzle.goal){index=[0,1,2,3].find(i=>mask&(1<<i));break;}
    }
  }else if(puzzle.kind==='dial')index=puzzle.live.findIndex((value,i)=>value!==puzzle.goal[i]);
  else if(puzzle.kind==='order')index=puzzle.solution[puzzle.entered.length];
  else index=balanceHint(puzzle);
  return PUZZLE_KEYS[index]??null;
}

export function enterPuzzle(puzzle,key){
  const index=PUZZLE_KEYS.indexOf(key);
  if(index<0)return 'ignored';
  puzzle.hint=null;
  if(puzzle.kind==='circuit'){
    puzzle.live=toggle(puzzle.live,index);
    return puzzle.live===puzzle.goal?'solved':'progress';
  }
  if(puzzle.kind==='dial'){
    if(index>=puzzle.size)return 'ignored';
    puzzle.live[index]=(puzzle.live[index]+1)%puzzle.mod;
    return puzzle.live.every((value,i)=>value===puzzle.goal[i])?'solved':'progress';
  }
  if(puzzle.kind==='order'){
    if(index!==puzzle.solution[puzzle.entered.length]){puzzle.entered=[];return 'wrong';}
    puzzle.entered.push(index);
    return puzzle.entered.length===puzzle.solution.length?'solved':'progress';
  }
  puzzle.entered.push(index);puzzle.live+=puzzle.values[index];
  if(puzzle.entered.length===puzzle.size){
    if(puzzle.live===puzzle.goal)return 'solved';
    puzzle.entered=[];puzzle.live=0;return 'wrong';
  }
  if(balanceHint(puzzle)===null){puzzle.entered=[];puzzle.live=0;return 'wrong';}
  return 'progress';
}

export function puzzleProgress(puzzle){
  if(puzzle.kind==='circuit')return [0,1,2,3].filter(i=>!((puzzle.live^puzzle.goal)&(1<<i))).length/4;
  if(puzzle.kind==='dial')return puzzle.live.filter((value,i)=>value===puzzle.goal[i]).length/puzzle.size;
  return puzzle.entered.length/(puzzle.kind==='order'?puzzle.solution.length:puzzle.size);
}

export function puzzleView(puzzle){
  const slots=[0,1,2,3];
  if(puzzle.kind==='circuit')return {
    labels:['GOAL','LIVE'],goal:slots.map(i=>({text:puzzle.goal&(1<<i)?'ON':'OFF',lit:Boolean(puzzle.goal&(1<<i))})),
    live:slots.map(i=>({text:String(PUZZLE_KEYS[i]),lit:Boolean(puzzle.live&(1<<i))})),
    instruction:'Match the lamps. Each key flips its lamp and the two adjacent lamps.'};
  if(puzzle.kind==='dial')return {
    labels:['GOAL','LIVE'],goal:slots.map(i=>({text:String(puzzle.goal[i]??'—')})),
    live:slots.map(i=>({text:i<puzzle.size?`${PUZZLE_KEYS[i]} · ${puzzle.live[i]}`:'—',lit:i<puzzle.size&&puzzle.live[i]===puzzle.goal[i]})),
    instruction:`Set each lock to its goal. Keys increase the value, wrapping from ${puzzle.mod-1} to 0.`};
  const order=puzzle.kind==='order';
  return {labels:['KEYS','INPUT'],goal:slots.map(i=>({text:`${PUZZLE_KEYS[i]} · ${puzzle.values[i]}`})),
    live:slots.map(i=>({text:puzzle.entered[i]===undefined?'—':String(PUZZLE_KEYS[puzzle.entered[i]]),lit:puzzle.entered[i]!==undefined})),
    instruction:order?(puzzle.level===3?'Enter lowest, highest, second-lowest, second-highest value.':'Enter the '+puzzle.solution.length+' lowest values in ascending order.'):
      `Reach load ${puzzle.goal} in exactly ${puzzle.size} presses. Repeats allowed. Current load ${puzzle.live}.`};
}
