import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createResponderRoutes} from '../responderRoute.js';
import {createTowRoad} from '../towRoad.js';
import {directedLane} from '../trafficControl.js';
import {createRoadPedestrians} from '../pedestrianTraffic.js';

const nodes=[];
for(let x=-145;x<=145;x+=58)for(let z=-145;z<=145;z+=58)nodes.push({x,z,links:[]});
for(const node of nodes)node.links=nodes.filter(n=>Math.abs(n.x-node.x)+Math.abs(n.z-node.z)===58);
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const nearest=p=>nodes.reduce((a,b)=>distance(a,p)<distance(b,p)?a:b);

function nextHop(start,target,avoid,previous){
  if(start===target)return start;
  const distances=new Map([[target,0]]),queue=[target];
  for(let i=0;i<queue.length;i++){
    const node=queue[i];
    for(const link of node.links){
      if(distances.has(link)||node===avoid?.to&&link===avoid.from)continue;
      distances.set(link,distances.get(node)+1);queue.push(link);
    }
  }
  return start.links.filter(n=>n!==previous&&!(start===avoid?.from&&n===avoid.to))
    .sort((a,b)=>distances.get(a)-distances.get(b))[0]||start;
}

test('responders reach junctions and mid-block incidents from every heading',()=>{
  const routes=createResponderRoutes({nearest,nextHop});
  const starts=[[0,32.2,0],[0,25.8,Math.PI],[25.8,0,-Math.PI/2],[32.2,0,Math.PI/2]];
  const targets=[{x:87,z:87},{x:-87,z:87},{x:87,z:-87},{x:-87,z:-87},
    {x:31,z:73},{x:-27,z:-63},{x:64,z:27},{x:-30,z:98}];
  for(const [x,z,yaw] of starts)for(const target of targets){
    const unit={mesh:{position:{x,z},rotation:{y:yaw}},siren:true};
    let count=0;
    while(distance(unit.mesh.position,target)>12&&count++<5000){
      const plan=routes.next(unit,target);
      assert.ok(plan,'an incident beyond response range must have an approach');
      const p=unit.mesh.position,dx=plan.point.x-p.x,dz=plan.point.z-p.z;
      const fraction=Math.min(1,.3/Math.max(.001,Math.hypot(dx,dz)));
      p.x+=dx*fraction;p.z+=dz*fraction;
      unit.mesh.rotation.y=Math.atan2(-dz,dx);
      routes.accepted(unit,plan);
    }
    assert.ok(count<5000,'route must arrive rather than circle');
  }
});

test('a vehicle released on the wrong side is directed into its proper lane',()=>{
  const routes=createResponderRoutes({nearest,nextHop});
  const unit={mesh:{position:{x:0,z:25.8},rotation:{y:0}},siren:true};
  const plan=routes.next(unit,{x:87,z:29});
  assert.equal(plan.align,true);
  assert.equal(plan.axis,'x');
  assert.ok(plan.point.z>29);
});

test('tow alignment rejects a hitch facing across the road or behind the wreck',()=>{
  const road=createTowRoad({bridgeRoutes:[],blockSpacing:58,islandHalf:1000,mainlandEdge:1300,mainlandOuter:2200});
  const tow={halfW:3.2,halfD:1.2,mesh:{position:{x:-27.2,z:-55}}};
  const car={halfW:2.4,halfD:1.05,mesh:{position:{x:-27.2,z:-63}}};
  assert.equal(road.hitchYaw(tow,car),null);
  tow.mesh.position.z=-69;
  assert.equal(road.hitchYaw(tow,car),Math.PI/2);
});

test('opposite directions cannot enter the same narrowed accident lane',()=>{
  const zone={min:{x:-3,z:29},max:{x:3,z:35},age:0};
  const route={axis:'x',offset:29};
  const car=(x,yaw)=>({bridgeRoute:route,mesh:{position:{x,z:29},rotation:{y:yaw}},halfW:2,halfD:1,actualSpeed:2});
  const east=car(-10,0),west=car(10,Math.PI),order={};
  const zones=new Set([zone]);
  assert.ok(directedLane(zones,east,order,false,1)<0);
  assert.equal(order.stopGap,Infinity);
  directedLane(zones,west,order,false,1);
  assert.ok(Number.isFinite(order.stopGap));
  east.mesh.position.x=20;
  directedLane(zones,west,order,false,10);
  assert.equal(order.stopGap,Infinity);
});

test('a towed car articulates around a junction instead of rotating rigidly',()=>{
  const road=createTowRoad({bridgeRoutes:[],blockSpacing:58,islandHalf:1000,mainlandEdge:1300,mainlandOuter:2200});
  const tow={halfW:3.2,halfD:1.2,mesh:{position:{x:29,z:29}}};
  const car={halfW:2.4,halfD:1.05,mesh:{position:{x:29,z:35}},towedBy:tow};
  tow.towing=car;
  const pose=road.trailerPose(tow,29,29,0,car);
  assert.ok(pose.yaw>0&&pose.yaw<Math.PI/2);
  assert.ok(road.fits(tow,29,29,0));
});

test('turning cars yield to people in their actual travel corridor',()=>{
  const pedestrians=createRoadPedestrians();
  const car={mesh:{position:{x:0,y:0,z:0},rotation:{y:0}},halfW:2.3,halfD:1.05,turnPlan:{progress:.5}};
  pedestrians.add({position:{x:4,y:0,z:7},radius:.34,crossingAxis:'z',crossingCenter:0});
  assert.equal(pedestrians.clearance(car),Infinity);
  pedestrians.add({position:{x:4,y:0,z:0},radius:.34,crossingAxis:'z',crossingCenter:0});
  assert.ok(pedestrians.clearance(car)<2);
});
