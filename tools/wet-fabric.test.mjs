import {test} from 'node:test';
import assert from 'node:assert/strict';
import {wetnessAfter} from '../wetFabric.js';

test('rain accumulates over time and drizzle only partially soaks cloth',()=>{
  assert.equal(wetnessAfter(0,1,8),.5);
  assert.equal(wetnessAfter(0,1,60),1);
  assert.equal(wetnessAfter(0,.25,90),.5);
  assert.equal(wetnessAfter(1,.25,90),.5);
});

test('drying is gradual, frame-rate independent and reversible',()=>{
  for(const fps of [30,60,120]){
    let wet=1;
    for(let i=0;i<30*fps;i++)wet=wetnessAfter(wet,0,1/fps);
    assert.ok(Math.abs(wet-.6)<1e-10);
    assert.ok(wetnessAfter(wet,1,1)>wet);
    assert.equal(wetnessAfter(wet,0,50),0);
  }
});
