// Run from the project root with puppeteer-core and three@0.128.0 installed.
import fs from 'node:fs';
import {createRequire} from 'node:module';
import {resolve,dirname} from 'node:path';
const require=createRequire(import.meta.url);
const puppeteer=require('puppeteer-core');
const three=resolve(dirname(require.resolve('three')),'..');
const width=Number(process.env.WIDTH||1280),height=Math.round(width*9/16);
const scenes=(process.env.SCENES||'roof,street,park,drive').split(',');
const storm=process.env.WEATHER==='storm';
if(scenes.slice(0,-1).some(name=>['flight','drive','chase','car-chase'].includes(name)))
  throw Error('Run drive, chase, car-chase or flight as the final scene or in separate runs');
const browser=await puppeteer.launch({channel:'chrome',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist'],
  defaultViewport:{width,height,deviceScaleFactor:1}});
try{
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  page.on('console',msg=>{if(msg.type()==='error'&&/WebGLProgram|Shader Error|VALIDATE_STATUS/i.test(msg.text()))errors.push(msg.text());});
  await page.evaluateOnNewDocument(()=>{
    let seed=103;
    Math.random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  });
  await page.setRequestInterception(true);
  page.on('request',req=>{
    if(req.url().startsWith('blob:'))return req.continue();
    const url=new URL(req.url());
    let f=url.pathname.slice(1)||'index.html';
    if(url.host!=='localhost:8765'){
      if(!f.endsWith('three.min.js')&&!f.endsWith('GLTFLoader.js'))return req.abort();
      f=resolve(three,f.endsWith('three.min.js')?'build/three.min.js':'examples/js/loaders/GLTFLoader.js');
    }
    if(f.includes('..')||!fs.existsSync(f))return req.abort();
    let body=fs.readFileSync(f);
    // Hold the opening forecast constant even when object allocation changes
    // Three's UUID random-number consumption.
    if(f==='weatherCycle.js')body=body.toString().replace('let from=draw(),to=from,hold=duration(from)',
      'let from='+(storm?'storm':'drizzle')+',to=from,hold=Infinity');
    // Only the benchmark page exposes these setup hooks. Dispatch, AI,
    // aircraft physics and rendering run through the normal game loop.
    if(f==='crimeSystem.js')body=body.toString().replace('return {update,attack,','return {raise,cops:dispatch.cops,update,attack,');
    if(f==='main.js'){
      let code=body.toString().replace('function animate() {','function animate(timestamp) {\n  const marks=[performance.now()];');
      for(const line of ['updateSimulation(dt);','updatePedestrians(dt,playerPos);','animateActors(scene,dt);','if (updateLighting(playerPos)) renderer.shadowMap.needsUpdate = true;']){
        const call=line.startsWith('updatePedestrians')?code.match(/updatePedestrians\(dt,playerPos[^;]*;/)?.[0]:line;
        if(!call||!code.includes(call))throw Error(line);
        code=code.replace(call,call+'marks.push(performance.now());');
      }
      if(scenes.includes('menu'))code=code.replace('jokerModel = wrapper;',
        'jokerModel = wrapper;model.onAfterRender=()=>{window.jokerDrawTime=performance.now();};');
      // Three r128 only uploads a skinned pose once per renderer frame.
      // Advance its counter in the intro and menu too when autoReset is off.
      code=code.replaceAll('renderNight(camera,clock.elapsedTime,settings.quality','renderer.info.reset();renderNight(camera,clock.elapsedTime,settings.quality');
      const at=code.lastIndexOf('renderNight(camera,clock.elapsedTime,settings.quality);');
      body=code.slice(0,at)+code.slice(at).replace('settings.quality);',
        'settings.quality);marks.push(performance.now());window.sample?.(timestamp,marks,renderer.info.render);')+
        '\nrenderer.info.autoReset=false;window.game={crime,playerHeli,renderer,settings,keys,playerPos,playerVel,scene,civilians,driving,jokermobile,start(x,y,z){keys.clear();playerVel.setScalar(0);playerPos.set(x,y,z);yaw=0;pitch=.12;facing=Math.PI;}}';
    }
    return req.respond({body,contentType:f.endsWith('.js')?'text/javascript':f.endsWith('.css')?'text/css':f.endsWith('.html')?'text/html':'application/octet-stream'});
  });
  await page.goto('http://localhost:8765/',{timeout:90000});
  await page.waitForFunction(()=>window.game,{timeout:60000});
  await page.click('#skipOpening');
  await page.waitForFunction(()=>!document.querySelector('#modeOverlay').hidden&&!document.querySelector('#curtain').style.pointerEvents);
  await page.click('[data-mode=patrol]');
  await page.waitForFunction(()=>!document.querySelector('#loadoutOverlay').classList.contains('hidden')&&!document.querySelector('#curtain').style.pointerEvents);
  if(scenes.includes('menu')){
    const result=await page.evaluate(async duration=>{
      game.settings.quality='high';
      await game.jokermobile.ready;
      // Test the visible and projected light anchors against the actual mesh.
      const {mesh,lampLayout}=game.jokermobile;
      if(!lampLayout)throw Error('Jokermobile failed to load');
      mesh.updateWorldMatrix(true,true);
      const ray=new THREE.Raycaster();
      let maxGap=0;
      for(const kind of ['head','tail','signalFront','signalRear','reverse']){
        for(const socket of lampLayout[kind]){
          const sign=Math.sign(socket.x);
          const start=socket.clone();start.x+=sign*.25;
          ray.set(mesh.localToWorld(start),new THREE.Vector3(-sign,0,0).transformDirection(mesh.matrixWorld));
          const hit=ray.intersectObject(mesh,true)[0];
          if(!hit)throw Error('Floating lamp: '+kind);
          maxGap=Math.max(maxGap,Math.abs(hit.distance-.25));
        }
      }
      if(maxGap>.04)throw Error('Lamp gap '+maxGap);
      const frames=[],steps=['joker','grapple','shock','smoke','batman','joker'];
      let start,last,next=0;
      await new Promise(resolve=>{
        function tick(now){
          start??=now;
          if(last)frames.push(now-last);
          last=now;
          if(next<steps.length&&now-start>=next*duration/steps.length){
            const item=steps[next++];
            document.querySelector('[data-character="'+item+'"],[data-gear="'+item+'"]').click();
          }
          if(now-start<duration)requestAnimationFrame(tick);else resolve();
        }
        requestAnimationFrame(tick);
      });
      if(document.getElementById('deployBtn').disabled||!window.jokerDrawTime||
        performance.now()-window.jokerDrawTime>250)throw Error('Joker is not rendering');
      return {name:'menu',maxGap,frames:frames.length,fps:+(frames.length*1000/(last-start)).toFixed(2),
        maxMs:Math.max(...frames),over20ms:frames.filter(ms=>ms>20).length};
    },Number(process.env.DURATION||12000));
    console.log(JSON.stringify(result));
    scenes.splice(scenes.indexOf('menu'),1);
    if(process.env.TARGET_FPS&&result.fps<Number(process.env.TARGET_FPS))throw Error('Low menu FPS');
    if(process.env.MAX_SLOW_FRAMES!==undefined&&result.over20ms>Number(process.env.MAX_SLOW_FRAMES))throw Error('Slow menu frames');
  }
  await page.click('[data-character=joker]');
  await page.click('[data-gear=grapple]');
  await page.waitForSelector('#deployBtn:not([disabled])');
  await page.click('#deployBtn');
  console.log(await browser.version(),await page.evaluate(()=>{
    const gl=game.renderer.getContext(),ext=gl.getExtension('WEBGL_debug_renderer_info');
    game.settings.quality='high';
    return [ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),gl.drawingBufferWidth,gl.drawingBufferHeight];
  }));
  const client=await page.createCDPSession();
  const thresholdFailures=[];
  const starts={roof:[],street:[29,.48,23],park:[181,.48,231],chase:[29,.48,23],drive:[],'car-chase':[],flight:[]};
  await new Promise(r=>setTimeout(r,4000));
  for(const name of scenes){
    const pos=starts[name];
    if(!pos)throw Error('Unknown scene '+name);
    if(name==='flight'){
      await page.evaluate(()=>{
        const {playerHeli:h,playerPos:p}=game;
        if(!h.call(p))throw Error('No helicopter available');
        h.unit.mesh.position.copy(h.landing);
        h.unit.mesh.rotation.y=0;
        p.copy(h.landing);
      });
      await page.waitForFunction(()=>game.playerHeli.phase==='landed',{timeout:10000});
      await page.keyboard.press('g');
      await page.evaluate(()=>{
        const h=game.playerHeli;
        if(!h.riding)throw Error('Could not board');
        h.unit.mesh.position.set(0,350,-220);
      });
    }
    if(name==='drive'||name==='car-chase'){
      for(const [dx,dz] of [[0,2.8],[0,-2.8],[3.3,0],[-3.3,0]]){
        if(await page.evaluate(()=>game.driving.car===game.jokermobile))break;
        if(await page.evaluate(()=>Boolean(game.driving.car)))await page.keyboard.press('g');
        await page.evaluate(([dx,dz])=>{const p=game.jokermobile.mesh.position;game.start(p.x+dx,p.y+.5,p.z+dz)},[dx,dz]);
        await new Promise(r=>setTimeout(r,900));
        await page.keyboard.press('g');
      }
      if(!await page.evaluate(()=>game.driving.car===game.jokermobile))throw Error('Could not enter vehicle');
    }
    if(pos.length)await page.evaluate(p=>game.start(...p),pos);
    if(name==='chase'||name==='car-chase')await page.evaluate(()=>game.crime.raise('Benchmark pursuit',4));
    if(name!=='roof')await new Promise(r=>setTimeout(r,1800));
    if(process.env.PROFILE===name){
      await client.send('Profiler.enable');
      await client.send('Profiler.start');
    }
    const result=await page.evaluate(({name,duration})=>new Promise((done,reject)=>{
      const {keys,playerPos,civilians}=game;
      const timeout=setTimeout(()=>reject(Error('Gameplay stopped')),duration+10000);
      if(name!=='roof')keys.add('KeyW');
      let start,last,stopped=0,recoverUntil=0,turnUntil=0,turnSide=0;
      let movingMs=0,movingFrames=0,travel=0,previousX=playerPos.x,previousZ=playerPos.z;
      const drivingScene=name==='drive'||name==='car-chase';
      const rows=[],spikes=[];
      window.sample=(now,marks,info)=>{
        if(!now)return;
        start??=now;
        if(last){
          const elapsed=now-last;
          rows.push([elapsed,...marks.slice(1).map((v,i)=>v-marks[i]),info.calls,info.triangles]);
          if(drivingScene){
            const distance=Math.hypot(playerPos.x-previousX,playerPos.z-previousZ);
            travel+=distance;
            if(distance>.5*elapsed/1000){movingMs+=elapsed;movingFrames++;}
            // Use the same driving controls to back out of traffic queues
            // rather than spending most of the sample stationary.
            if(now<recoverUntil){keys.delete('KeyW');keys.add('KeyS');}
            else if(now<turnUntil){
              keys.delete('KeyS');keys.add('KeyW');keys.add(turnSide?'KeyA':'KeyD');
            }else{
              keys.delete('KeyS');keys.delete('KeyA');keys.delete('KeyD');keys.add('KeyW');
              stopped=distance<.5*elapsed/1000?stopped+elapsed:0;
              if(stopped>900){stopped=0;recoverUntil=now+850;turnUntil=recoverUntil+650;turnSide=1-turnSide;}
            }
          }
        }
        previousX=playerPos.x;previousZ=playerPos.z;
        if(marks.at(-1)-marks[0]>20)spikes.push({frame:rows.length,ms:rows.at(-1)?.slice(1,6).map(n=>+n.toFixed(1)),
          programs:game.renderer.info.programs.length,x:Math.round(playerPos.x),damage:game.driving.car?.damage});
        last=now;
        if(now-start<duration)return;
        clearTimeout(timeout);window.sample=null;keys.clear();
        const avg=i=>+(rows.reduce((s,r)=>s+r[i],0)/rows.length).toFixed(2);
        const frames=rows.map(r=>r[0]).sort((a,b)=>a-b);
        const pct=q=>+frames[Math.floor(q*frames.length)].toFixed(2);
        const worst=rows.reduce((a,b)=>a[0]>b[0]?a:b);
        const slowest=rows.reduce((a,b)=>Math.max(a,b.slice(1,6).reduce((s,t)=>s+t)),0);
        const cops=game.crime.cops.filter(c=>c.siren&&c.mesh.visible).length;
        const batchedCars=game.scene.children.filter(o=>o.name==='Traffic instances'&&o.visible).reduce((sum,o)=>sum+(o.children[0]?.count||0),0);
        if((name==='chase'||name==='car-chase')&&(!game.crime.heat||!cops))return reject(Error('No active pursuit'));
        if(name==='flight'&&(!game.playerHeli.riding||game.playerHeli.speed<10))return reject(Error('Flight interrupted'));
        done({name,cops,batchedCars,travel:+travel.toFixed(1),movingSeconds:+(movingMs/1000).toFixed(1),movingFps:movingMs?+(1000*movingFrames/movingMs).toFixed(2):null,heat:game.crime.heat,airspeed:game.playerHeli.speed,spikes:spikes.slice(0,6),maxMs:+worst[0].toFixed(2),maxCpu:+slowest.toFixed(2),damage:game.driving.car?.damage,damageWorkerUpdates:game.driving.car?.mesh.userData.damageWorkerUpdates||0,frames:rows.length,fps:+(1000*rows.length/(now-start)).toFixed(2),p50:pct(.5),p95:pct(.95),p99:pct(.99),
          over20ms:frames.filter(v=>v>20).length,ms:['simulation','crowd','crime','other','render'].map((_,i)=>avg(i+1)),
          calls:avg(6),triangles:avg(7),rain:game.scene.userData.rainIntensity,people:civilians.length,end:playerPos.toArray().map(Math.round)});
      };
    }),{name,duration:Number(process.env.DURATION||5000)});
    if(result.rain!==(storm?1:.28))throw Error('Forecast setup failed');
    console.log(JSON.stringify(result));
    if(process.env.TARGET_FPS&&result.fps<Number(process.env.TARGET_FPS))thresholdFailures.push(name+' averaged '+result.fps+' FPS');
    if(process.env.MAX_SLOW_FRAMES!==undefined&&result.over20ms>Number(process.env.MAX_SLOW_FRAMES))
      thresholdFailures.push(name+' had '+result.over20ms+' frames longer than 20 ms');
    if(process.env.PROFILE===name){
      const {profile}=await client.send('Profiler.stop');
      const hits=new Map();
      for(const n of profile.nodes){
        const f=n.callFrame,k=f.functionName+' '+f.url.split('/').at(-1)+':'+(f.lineNumber+1);
        hits.set(k,(hits.get(k)||0)+n.hitCount);
      }
      console.log([...hits].sort((a,b)=>b[1]-a[1]).slice(0,26));
    }
  }
  if(errors.length||thresholdFailures.length)throw Error([...errors,...thresholdFailures].join('\n'));
}finally{await browser.close()}
