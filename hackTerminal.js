import {playHackSound} from './gameAudio.js';
import {PUZZLE_KEYS,puzzleView,puzzleProgress} from './missionPuzzles.js?v=45';
import {inTimingWindow,timingWindow} from './missionObjectives.js?v=46';

const modes={circuit:'CIRCUIT ROUTER',dial:'LOCK CALIBRATION',order:'ACCESS DECODER',balance:'LOAD BALANCER',code:'CIPHER DECRYPTION',timing:'SIGNAL OVERRIDE',clue:'SECURITY SCAN'};
const setText=(node,text)=>{if(node.textContent!==text)node.textContent=text;};
function element(tag,style,text){
  const node=document.createElement(tag);node.className=style;if(text!==undefined)node.textContent=text;return node;
}
function row(label,text){
  const node=element('div','hack-data-row');node.append(element('span','hack-row-label',label),element('strong','hack-row-value',text));return node;
}
function slots(values,count){
  const node=element('div','hack-slots');
  for(let i=0;i<count;i++)node.append(element('span',values[i]===undefined?'hack-slot':'hack-slot filled',values[i]??'·'));
  return node;
}
function keyCard(key,value,goal,detail,matched,hinted,disabled=false){
  const node=element('div','hack-key');node.dataset.key=key;
  node.classList.toggle('matched',Boolean(matched));node.classList.toggle('hinted',Boolean(hinted));node.classList.toggle('disabled',disabled);
  node.append(element('kbd','hack-key-label',key),element('strong','hack-key-value',value));
  if(goal!==undefined)node.append(element('span','hack-key-goal',goal));
  if(detail)node.append(element('small','hack-key-detail',detail));
  return node;
}
function renderPuzzle(board,puzzle,hint){
  const keys=element('div','hack-keys');
  const focused=hint?puzzle.hint:null;
  if(puzzle.kind==='circuit'){
    for(let i=0;i<4;i++){
      const current=Boolean(puzzle.live&(1<<i)),goal=Boolean(puzzle.goal&(1<<i));
      const affected=[(i+3)%4,i,(i+1)%4].map(n=>PUZZLE_KEYS[n]).join(' · ');
      const card=keyCard(PUZZLE_KEYS[i],current?'ON':'OFF',`TARGET ${goal?'ON':'OFF'}`,`Flips ${affected}`,current===goal,focused===PUZZLE_KEYS[i]);
      card.classList.toggle('powered',current);keys.append(card);
    }
    board.append(keys);return;
  }
  if(puzzle.kind==='dial'){
    for(let i=0;i<4;i++){
      const active=i<puzzle.size;
      keys.append(keyCard(PUZZLE_KEYS[i],active?puzzle.live[i]:'—',active?`TARGET ${puzzle.goal[i]}`:'UNUSED',active?' +1 / press':'',active&&puzzle.live[i]===puzzle.goal[i],focused===PUZZLE_KEYS[i],!active));
    }
    board.append(keys);return;
  }
  for(let i=0;i<4;i++)keys.append(keyCard(PUZZLE_KEYS[i],puzzle.values[i],puzzle.kind==='balance'?'LOAD':'VALUE',null,false,focused===PUZZLE_KEYS[i]));
  const count=puzzle.kind==='order'?puzzle.solution.length:puzzle.size;
  board.append(keys,row(puzzle.kind==='balance'?'CURRENT / TARGET': 'ENTERED',puzzle.kind==='balance'?`${puzzle.live} / ${puzzle.goal}`:`${puzzle.entered.length} / ${count}`),slots(puzzle.entered.map(i=>PUZZLE_KEYS[i]),count));
}

// This is a non-modal HUD. It never takes input focus or pauses the scene.
export function createHackTerminal(){
  const root=document.getElementById('hackTerminal');
  const brand=document.getElementById('hackBrand'),title=document.getElementById('hackTitle'),mode=document.getElementById('hackMode');
  const roundLabel=document.getElementById('hackRound'),clock=document.getElementById('hackTime'),instruction=document.getElementById('hackInstruction');
  const board=document.getElementById('hackBoard'),timing=document.getElementById('hackTiming');
  const zone=document.getElementById('hackTimingZone'),cursor=document.getElementById('hackTimingCursor');
  const progressLabel=document.getElementById('hackProgressLabel'),fill=document.getElementById('hackProgressFill');
  const status=document.getElementById('hackFeedback'),hintLabel=document.getElementById('hackHint'),threat=document.getElementById('hackThreat');
  let previousTask=null,signature='',lastWounds=0,notice=null,until=0,lastKey=null;
  let tap=0,progressValue=0,jokerTheme=false,scanStep=0;
  const now=()=>performance.now();
  function hide(silent=false){
    if(root.hidden&&previousTask===null)return;
    if(!silent&&!root.hidden)playHackSound('disconnect',jokerTheme);
    progressValue=0;scanStep=0;
    root.hidden=true;previousTask=null;signature='';notice=null;until=0;lastKey=null;delete root.dataset.tone;
  }
  function feedback(tone,text,key=null,sound=null){
    if(root.hidden)return;
    if(sound){tap++;playHackSound(sound,jokerTheme);}
    notice={tone,text};until=now()+(tone==='solved'?750:1150);lastKey=key;signature='';
    // Restart the brief animation for consecutive key presses of the same kind.
    root.classList.remove('hack-react');root.dataset.tone=tone;
    void root.offsetWidth;root.classList.add('hack-react');
  }
  function update({task,plan,mission,near,joker,wounds,blocked,wanted,heat}){
    const active=task&&(task.clue||['puzzle','code','timing'].includes(task.kind));
    const timestamp=now();
    if(!root.hidden&&notice?.tone==='solved'&&timestamp<until&&task!==previousTask){
      setText(status,notice.text);fill.style.width='100%';setText(progressLabel,'ACCESS GRANTED');progressValue=1;return;
    }
    if(!active||!near){hide();return;}
    if(previousTask!==task||root.hidden){
      const connecting=root.hidden;
      root.hidden=false;signature='';previousTask=task;lastWounds=wounds;notice=null;until=0;lastKey=null;scanStep=0;
      jokerTheme=joker;if(connecting)playHackSound('connect',joker);
      delete root.dataset.tone;
    }
    if(wounds>lastWounds)feedback('error','UNDER ATTACK · MOVE TO COVER');
    lastWounds=wounds;
    if(notice&&timestamp>=until){notice=null;lastKey=null;delete root.dataset.tone;signature='';}
    const kind=task.clue?'clue':task.kind==='puzzle'?plan.puzzle.kind:task.kind;
    root.classList.toggle('joker-terminal',joker);
    setText(brand,joker?'JOKER // PRIVATE RELAY':'BATCOM // TERMINAL LINK');
    setText(roundLabel,`ROUND ${plan.round} · STEP ${plan.index+1}/${plan.steps.length}`);setText(mode,modes[kind]);setText(title,task.title);
    setText(clock,`${Math.ceil(mission.remaining)}s`);clock.classList.toggle('urgent',mission.remaining<20);
    const showHint=plan.hint>0;
    let progress=0,description='',progressText='',keyHint='';
    if(task.kind==='puzzle'){
      const p=plan.puzzle;
      description=puzzleView(p).instruction;progress=puzzleProgress(p);progressText=`MATCH ${Math.round(progress*100)}%`;
      if(p.kind==='order')progressText=`SEQUENCE ${p.entered.length}/${p.solution.length}`;
      if(p.kind==='balance')progressText=`INPUT ${p.entered.length}/${p.size}`;
      keyHint=showHint&&p.hint!==null?`HINT · PRESS ${p.hint}`:`Y · HINT −${2+plan.round}s`;
    }else if(kind==='code'||kind==='clue'){
      description=kind==='clue'?'Hold X to acquire the security clue. Remember the sequence and the decoding rule.':`${plan.codeRule}. Use 7, 8, 9 or 0 to enter each digit.`;
      progress=kind==='clue'?Math.min(1,plan.progress/task.seconds):plan.input/plan.code.length;
      if(kind==='clue'){const scan=Math.floor(progress*4);if(scan>scanStep){tap++;playHackSound('scan',joker);}scanStep=scan;}
      progressText=kind==='clue'?'SCANNING SECURITY RECORD':`CIPHER ${plan.input}/${plan.code.length}`;
      keyHint=kind==='clue'?'X · HOLD TO SCAN':`Y · REVIEW CLUE −${2+plan.round}s`;
    }else{
      description='Wait until the moving marker enters the green band, then press X. Repeat for every override.';
      progress=plan.successes/task.cycles;progressText=`OVERRIDES ${plan.successes}/${task.cycles}`;keyHint='X · EXECUTE IN GREEN';
    }
    progressValue=progress;
    setText(instruction,description);setText(progressLabel,progressText);fill.style.width=`${progress*100}%`;
    setText(hintLabel,keyHint);setText(threat,blocked?'GUARDS BLOCKING ACCESS':wanted||heat?'PURSUIT ACTIVE':'EXPOSED · STAY ALERT');
    threat.classList.toggle('danger',Boolean(blocked||wanted||heat||wounds>0&&notice?.tone==='error'));
    const timingReady=kind==='timing'&&inTimingWindow(plan);
    root.classList.toggle('timing-ready',timingReady);
    setText(status,blocked?'USE SMOKE OR NEUTRALIZE GUARDS':timingReady?'GREEN · EXECUTE NOW':notice?.text||(kind==='timing'?'WAIT FOR THE GREEN BAND':'LINK ESTABLISHED · INPUT READY'));
    const key=JSON.stringify([kind,plan.index,kind==='clue'||showHint,kind==='code'?plan.input:0,plan.puzzle?.live,plan.puzzle?.entered,plan.puzzle?.hint,lastKey]);
    if(key!==signature){
      signature=key;board.replaceChildren();
      if(task.kind==='puzzle')renderPuzzle(board,plan.puzzle,showHint);
      else if(kind==='code'||kind==='clue'){
        board.append(row('DECODING RULE',plan.codeRule),row('SOURCE CLUE',kind==='clue'||showHint?plan.codeClue.join('  ·  '):'ENCRYPTED  /  Y TO RESCAN'));
        if(kind==='code'){
          const keys=element('div','hack-keys');for(const digit of PUZZLE_KEYS)keys.append(keyCard(digit,digit,'ENTER',null,false,false));
          board.append(keys,slots(plan.code.slice(0,plan.input),plan.code.length));
        }
      }
      if(lastKey!==null){const pressed=board.querySelector(`[data-key="${lastKey}"]`);pressed?.classList.add('key-pressed');}
    }
    timing.hidden=kind!=='timing';
    if(kind==='timing'){
      const [start,end]=timingWindow(plan);
      zone.style.left=`${start/2.2*100}%`;zone.style.width=`${(end-start)/2.2*100}%`;
      cursor.style.left=`${plan.phase%2.2/2.2*100}%`;
      timing.classList.toggle('ready',timingReady);
    }
  }
  return {update,feedback,hide,get active(){return !root.hidden;},get tap(){return tap;},get progress(){return progressValue;}};
}
