import {test} from 'node:test';
import assert from 'node:assert/strict';
import {surfaceHit} from '../fabricImpacts.js';

const point=(x,y,z)=>({x,y,z});
const road={min:point(-10,-5,-10),max:point(10,0,10)};
const curb={min:point(.4,0,-1),max:point(.7,.5,1)};
function impact(a,b,boxes){
  let result=null;
  surfaceHit(a,b,boxes,{set(x,y,z){result=point(x,y,z);}});
  return result;
}

test('fast drops strike the curb before the road in either collider order',()=>{
  for(const boxes of [[road,curb],[curb,road]]){
    assert.deepEqual(impact(point(0,1,0),point(2,-1,0),boxes),point(.5,.5,0));
  }
});
test('drops clear the curb edge and ignore surfaces above them',()=>{
  assert.deepEqual(impact(point(0,1,2),point(2,-1,2),[road,curb]),point(1,0,2));
  assert.equal(impact(point(.5,.1,0),point(.5,.01,0),[curb,road]),null);
  assert.equal(impact(point(1,0,0),point(1,1,0),[road]),null);
});
test('bridge impact uses deck height and ignores gaps',()=>{
  const deck={...road,max:point(10,6,10),bridgeDeck:true,surfaceY:x=>x>0?4:null};
  assert.deepEqual(impact(point(1,5,0),point(1,3,0),[deck]),point(1,4,0));
  assert.equal(impact(point(-1,5,0),point(-1,3,0),[deck]),null);
});
