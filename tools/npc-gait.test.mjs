import {test} from 'node:test';
import assert from 'node:assert/strict';
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
globalThis.THREE={MathUtils:{clamp,smoothstep(x,a,b){const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t);}}};
const {gaitState,stepGait}=await import('../npcMotion.js');

function measure(role,speed,height=1,width=1){
  const state=gaitState(0),dt=1/60;
  let count=0,locked=0,maxSoleError=0;
  for(let i=0;i<360;i++){
    stepGait(state,dt,0,0,i*dt*speed,0,role,height,width);
    if(i<60)continue;
    for(const foot of state.feet){
      assert.ok(Number.isFinite(foot.knee)&&Number.isFinite(foot.thigh));
      count++;
      if(!foot.lock)continue;
      locked++;
      const pivot=(foot.pitch<0?-.095:.19)*width;
      const sole=-.094*height;
      const y=(.095+foot.lift)*height+sole*Math.cos(foot.pitch)-pivot*Math.sin(foot.pitch);
      maxSoleError=Math.max(maxSoleError,Math.abs(y-.001*height));
    }
  }
  return {ratio:locked/count,maxSoleError};
}

test('pedestrian roles retain a longer supported walk and a shorter run',()=>{
  for(const role of ['adult','child','elder','police','medic','fire','criminal']){
    const height=role==='child'?.65:1;
    const width=role==='child'?.72:1;
    const walk=measure(role,1.3*height,height,width);
    const run=measure(role,5.9*height,height,width);
    assert.ok(walk.ratio>.47&&walk.ratio<.64,role+' walking contact');
    assert.ok(run.ratio>.24&&run.ratio<walk.ratio,role+' sprint contact');
    assert.ok(walk.maxSoleError<.025,role+' planted sole');
  }
});

test('both feet settle on the ground after a stop and turn',()=>{
  const g=gaitState(12);
  for(let i=0;i<90;i++)stepGait(g,1/60,0,0,i*.025,0,'adult');
  for(let i=0;i<90;i++)stepGait(g,1/60,0,0,2.225,Math.PI/2,'adult');
  assert.ok(g.feet.every(f=>f.lock&&Math.abs(f.lift)<.02));
  for(const f of g.feet){
    assert.ok(Math.abs(f.zLocal)<.035);
    assert.ok(Math.abs(f.poseYaw-Math.PI/2)<.02);
  }
});

test('invisible walkers keep distance phase and ground anchors until visible',()=>{
  const a=gaitState(4),b=gaitState(4);
  for(let i=0;i<150;i++){
    const args=[1/60,i*.02,0,0,Math.PI/2,'adult',1,1,0,0,.108];
    stepGait(a,...args,true);
    stepGait(b,...args,i===149);
  }
  assert.deepEqual(a,b);
  for(let i=0;i<2;i++){
    assert.equal(a.feet[i].lock,b.feet[i].lock);
    assert.equal(a.feet[i].x,b.feet[i].x);
    assert.equal(a.feet[i].z,b.feet[i].z);
    assert.ok(Number.isFinite(b.feet[i].knee));
  }
});

test('a walking pedestrian absorbs a curb step without resetting gait phase',()=>{
  const g=gaitState(3);
  for(let i=0;i<90;i++)stepGait(g,1/60,0,0,i*.025,0,'adult');
  const previousPhase=g.phase;
  stepGait(g,1/60,0,.42,2.25,0,'adult');
  assert.notEqual(g.phase,previousPhase);
  assert.ok(g.stepOffset<-.08);
  for(let i=1;i<90;i++)stepGait(g,1/60,0,.42,2.25+i*.025,0,'adult');
  assert.ok(Math.abs(g.stepOffset)<.005);
  for(const f of g.feet)assert.ok(Number.isFinite(f.knee));
});
