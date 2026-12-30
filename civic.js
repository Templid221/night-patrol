export const districtSites = [
  {name:'EAST END CLOCK', x:1392, z:116, kind:'clock'},
  {name:'BRISTOL OBSERVATORY', x:-116, z:-1392, kind:'observatory'},
  {name:'COVENTRY CATHEDRAL', x:-1392, z:-116, kind:'cathedral'},
  {name:'SOUTH SHIPYARD', x:116, z:1334, kind:'docks'}
];

export const landmarks = [
  {name:'POLICE HQ', x:-116,z:58, accent:0x16467d, title:'GOTHAM CITY POLICE'},
  {name:'FIRE STATION', x:116,z:-116, accent:0x9e2119, title:'ENGINE  14    •    LADDER  7'},
  {name:'MERCY HOSPITAL', x:-232,z:-232, accent:0x10736e, title:'✚   MERCY MEMORIAL'},
  {name:'CENTRAL LIBRARY', x:290,z:58, accent:0x664631, title:'GOTHAM PUBLIC LIBRARY'},
  {name:'GOTHAM CITY JAIL',x:-348,z:116,accent:0x394451,title:'GOTHAM CITY JAIL  •  DETENTION'}
];

export function buildCivic(scene, colliders, bridges, shores,benches,districts) {
  const box=new THREE.BoxGeometry(), round=new THREE.CylinderGeometry(0.5,0.5,1,12);
  const sphere=new THREE.SphereGeometry(0.5,10,8);
  const solid=new THREE.MeshStandardMaterial({roughness:0.63,metalness:0.18});
  const glow=new THREE.MeshBasicMaterial();
  let batches=new Map();
  const gestures=[], fleet=[],stationCrew=[];
  const dummy=new THREE.Object3D();
  const iron=0x202730, chrome=0x8797a0, gold=0xf5b63a, black=0x0c1119;
  let ox=0, oz=0, yaw=0;
  function origin(x,z,angle=0) { ox=x; oz=z; yaw=angle; }
  function part(color,x,y,z,w,h,d,geo=box,tilt=0,lit=false,turn=0) {
    const key=geo.id+':'+lit;
    if (!batches.has(key)) batches.set(key,{geo,lit,items:[]});
    const group=batches.get(key);
    dummy.position.set(ox+x*Math.cos(yaw)+z*Math.sin(yaw),y,oz+z*Math.cos(yaw)-x*Math.sin(yaw));
    dummy.rotation.set(tilt,yaw+turn,0,'YXZ');
    dummy.scale.set(w,h,d);
    dummy.updateMatrix();
    const item={matrix:dummy.matrix.clone(),color,group,index:group.items.length};
    group.items.push(item);
    return item;
  }
  function wall(x,z,w,d,y,h) {
    const b=new THREE.Box3(new THREE.Vector3(x-w/2,y,z-d/2),new THREE.Vector3(x+w/2,y+h,z+d/2));
    b.noGrapple=true;
    colliders.push(b);
  }
  function person(x,y,z,role,side) {
    wall(ox+x*Math.cos(yaw)+z*Math.sin(yaw),oz+z*Math.cos(yaw)-x*Math.sin(yaw),.68,.55,y,role==='guest'?1.65:1.98);
    const seated=role==='guest', fire=role==='fire';
    const coat=seated?(side>0?0x96553a:0x3f646f):fire?0x343330:0x162b48;
    const skin=side>0?0xc88660:0x875036;
    const hip=y+(seated?0.56:0.87);
    // Keep the station staff inside their existing collider while shifting
    // weight between feet and turning to follow a conversation.
    const parts=[];
    const remember=item=>{parts.push({item,rest:item.matrix.clone()});return item;};
    remember(part(coat,x,hip+0.32,z,0.5,0.74,0.34,round));
    part(black,x,hip+0.09,z,0.52,0.1,0.36,round);
    remember(part(skin,x,hip+0.86,z,0.33,0.42,0.34,sphere));
    remember(part(skin,x,hip+0.82,z+0.163,0.07,0.08,0.06,sphere));
    remember(part(seated?0x261c18:fire?gold:coat,x,hip+1,z,0.38,0.21,0.4,sphere));
    if (!seated) {
      remember(part(fire?gold:black,x,hip+0.96,z+0.05,0.43,0.045,0.5,round));
      part(gold,x+0.1,hip+0.49,z+0.165,0.085,0.105,0.03,round,Math.PI/2,true);
      part(black,x-0.14,hip+0.52,z+0.15,0.09,0.15,0.06);
      for (const s of [-1,1]) {
      remember(part(black,x+s*0.062,hip+0.89,z+0.156,0.032,0.025,0.025,sphere));
      if (!seated) {
        part(black,x+s*0.235,hip+0.1,z+0.085,0.09,0.14,0.12);
        part(fire?0xe9ed6b:gold,x+s*0.29,hip+0.49,z+0.04,0.17,0.05,0.17,round);
      }
    }
    stationCrew.push({parts,phase:ox+oz+side*2,side,fire});
    if (fire) for (const dy of [0.19,0.55]) part(0xedf871,x,hip+dy,z,0.515,0.065,0.36,round,0,true);
    }
    for (const s of [-1,1]) {
      const leg=x+s*0.12;
      part(coat,leg,hip-(seated?0:0.2),z+(seated?0.21:0),0.2,0.49,0.2,round,seated?Math.PI/2:0);
      const knee=seated?hip:hip-0.4;
      const foot=z+(seated?0.42:0);
      part(coat,leg,knee-0.2,foot,0.17,0.42,0.18,round);
      if (fire) part(0xe9ed6b,leg,knee-0.23,foot,0.19,0.06,0.2,round,0,true);
      part(black,leg,y+0.085,foot+0.05,0.2,0.17,0.31);
      const arm=x+s*0.29;
      part(coat,arm,hip+0.43,z+0.04,0.16,0.37,0.16,round,-0.22);
      const gesture=s===side;
      const sleeve=part(coat,arm,hip+0.25,z+0.22,0.14,0.32,0.14,round,-Math.PI/2);
      const hand=part(skin,arm,hip+0.25,z+0.4,0.14,0.16,0.14,sphere);
      if (gesture) gestures.push({sleeve,hand,y:hip+0.25,phase:ox+oz+side*2});
    }
  }
  // Rail runs are split at every bridge mouth.
  for (const radius of shores) for (const axis of ['x','z']) for (const sign of [-1,1]) {
    const inner=radius===shores[1], sea=radius===shores[2];
    const normal=inner?-sign:sign;
    const edge=sign*radius-normal*0.65;
    const angle=axis==='x'?normal*Math.PI/2:normal===1?0:Math.PI;
    const gaps=sea?[]:bridges.filter(b=>b.axis===axis && b.sign===sign).sort((a,b)=>a.offset-b.offset);
    let start=-radius;
    for (const gap of [...gaps,{offset:radius+9,width:18}]) {
      const end=gap.offset-gap.width/2, mid=(start+end)/2, span=end-start;
      const x=axis==='x'?edge:mid, z=axis==='x'?mid:edge;
      origin(x,z,angle);
      wall(x,z,axis==='x'?0.25:span,axis==='x'?span:0.25,0,1.5);
      for (const h of [0.48,0.88,1.35]) part(h>1?chrome:iron,0,h,0,span,0.085,0.09);
      const count=Math.ceil(span/3.8);
      for (let j=0;j<=count;j++) part(iron,j*span/count-span/2,0.7,0,0.115,1.4,0.115);
      start=gap.offset+gap.width/2;
    }
    const spacing=sea?116:92;
    const extent=Math.floor((radius-16)/spacing)*spacing;
    for (let along=-extent;along<=extent;along+=spacing) {
      if (gaps.some(g=>Math.abs(g.offset-along)<g.width/2+11)) continue;
      const depth=edge-normal*(inner?5:sea?3.6:2.25);
      const x=axis==='x'?depth:along,z=axis==='x'?along:depth;
      benches.add(x,z,angle,(inner||sea) ? .08 : .05,true);
    }
  }

  function sign(text,x,y,z,width,height,color) {
    const canvas=document.createElement('canvas');
    canvas.width=1024; canvas.height=144;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#'+color.toString(16).padStart(6,'0');
    ctx.fillRect(0,0,1024,144);
    ctx.fillStyle='#fff4dc'; ctx.font='bold 78px Arial';
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.fillText(text,512,76,980);
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas)}));
    mesh.position.set(ox+x,y,oz+z);
    scene.add(mesh);
    return mesh;
  }
  // Staggered masonry joints and weathering, tiled over each civic facade.
  function masonry(fire) {
    const tile=document.createElement('canvas');
    tile.width=512;
    tile.height=256;
    const ctx=tile.getContext('2d');
    ctx.fillStyle=fire?'#c2a496':'#786e60';
    ctx.fillRect(0,0,512,256);
    const rows=fire?16:6;
    const h=256/rows;
    for(let j=0;j<rows;j++) for(let i=-1;i<8;i++) {
      const x=i*64+(j%2)*32;
      const shade=Math.round(43+6*Math.sin(31*i+7*j));
      ctx.fillStyle=fire?'hsl(12, 45%, '+shade+'%)':'hsl(36, 13%, '+(shade+22)+'%)';
      ctx.fillRect(x,j*h,63,h-1);
      ctx.fillStyle='rgba(255,255,255,.15)';
      ctx.fillRect(x,j*h,63,1);
    }
    const map=new THREE.CanvasTexture(tile);
    map.wrapS=map.wrapT=THREE.RepeatWrapping;
    map.encoding=THREE.sRGBEncoding;
    map.repeat.set(fire?8:4,fire?7:5);
    return new THREE.MeshStandardMaterial({map,roughness:0.94});
  }
  const brick=masonry(true), limestone=masonry(false);
  const windshield=new THREE.BoxGeometry();
  const vertices=windshield.attributes.position;
  for (let i=0;i<vertices.count;i++) {
    if (vertices.getY(i)>0) {
      vertices.setX(i,vertices.getX(i)*0.85);
      vertices.setZ(i,vertices.getZ(i)*0.63);
    }
  }
  windshield.computeVertexNormals();
  function responseVehicle(x,fire) {
    const paint=fire?0xb61d13:0x152839, w=fire?2.65:2, d=fire?7.8:4.7;
    const front=13+d/2;
    // Assemble these same station models in vehicle space so every part follows the chassis.
    const scenery=batches;
    batches=new Map();
    const mesh=new THREE.Group();
    mesh.position.set(ox+x,0.42,oz+13);
    mesh.rotation.set(0,-Math.PI/2,0,'YXZ');
    const local=new THREE.Group();
    local.rotation.y=Math.PI/2;
    mesh.add(local);
    scene.add(mesh);
    const lights=[];
    part(paint,x,1.26,13,w,0.96,d);
    part(0xe9e9e6,x,1.39,13,w+0.04,0.29,d+0.03);
    part(0x233641,x,fire?2.58:1.96,fire?front-1.12:12.8,w-0.16,fire?1.25:0.65,fire?2.16:2.94,fire?box:windshield);
    part(paint,x,fire?3.25:2.31,fire?front-1.12:12.8,fire?w:1.65,0.14,fire?2.3:1.95);
    if (fire) {
      part(paint,x,2.52,front-0.02,0.085,1.38,0.09);
      for (const s of [-1,1]) {
        part(paint,x+s*1.26,2.52,front-0.02,0.13,1.38,0.12);
        part(black,x+s*0.62,2.12,front,0.86,0.055,0.08);
        part(chrome,x+s*1.14,3.46,front-1.27,0.16,0.16,0.78,round,Math.PI/2);
      }
    } else {
      part(black,x,1.2,front+0.12,1.56,0.09,0.09);
      for (const s of [-1,1]) {
        part(black,x+s*0.46,1.19,front+0.13,0.09,0.65,0.1);
        part(black,x+s*0.88,1.96,12.8,0.13,0.7,0.12);
        part(0xe2e4df,x+s*1.005,1.33,13,0.04,0.74,2.43);
        part(gold,x+s*1.04,1.38,13,0.35,0.055,0.35,round,Math.PI/2,false,Math.PI/2);
      }
    }
    part(chrome,x,0.94,front, w+0.08,0.22,0.2);
    for (let k=0;k<5;k++) part(chrome,x,1.1+k*0.085,front+0.04,w*0.49,0.04,0.07);
    for (const s of [-1,1]) {
      for (const axle of fire?[-2.65,-1.43,2.55]:[-1.45,1.45]) {
        for (const hub of [false,true]) {
          const r=(fire?1:0.76)*(hub?0.52:1);
          part(hub?chrome:black,x+s*(w/2-0.04+(hub?0.17:0)),0.42+(fire?0.5:0.38),13+axle,r,hub?0.04:0.33,r,round,Math.PI/2,false,Math.PI/2);
        }
      }
      part(0xffe7af,x+s*w*0.38,1.43,front+0.08,0.41,0.22,0.1,box,0,true);
      const lamp=new THREE.Mesh(box,new THREE.MeshBasicMaterial());
      lamp.position.set(s*0.4,fire?3:2.07,fire?front-14:0);
      lamp.scale.set(0.77,0.18,0.38);
      lights.push(lamp);
      local.add(lamp);
      part(black,x+s*w*0.54,fire?2.52:1.86,front-0.67,0.24,0.22,0.16);
    }
    if (fire) {
      part(paint,x,2.26,11.76,w,1.75,5.31);
      for (const s of [-1,1]) {
        part(chrome,x+s*0.49,3.38,12,0.09,0.14,6.3);
        for (let k=0;k<14;k++) part(chrome,x+s*1.34,1.64+k*0.095,11.8,0.035,0.07,4.78);
      }
      for (let k=0;k<17;k++) part(chrome,x,3.39,9+k*0.36,1,0.08,0.08);
    }
    const badge=sign(fire?'ENGINE 14':'POLICE',x,1.63,front+0.09,1.14,0.21,paint);
    badge.position.sub(mesh.position);
    local.add(badge);
    for (const group of batches.values()) {
      const parts=new THREE.InstancedMesh(group.geo,group.lit?glow:solid,group.items.length);
      group.items.forEach(({matrix,color},i)=>{
        matrix.elements[12]-=mesh.position.x;
        matrix.elements[13]-=mesh.position.y;
        matrix.elements[14]-=mesh.position.z;
        parts.setMatrixAt(i,matrix);
        parts.setColorAt(i,new THREE.Color(color));
      });
      local.add(parts);
    }
    batches=scenery;
    fleet.push({ mesh, lights, halfW:d/2, halfD:w/2, height:fire?3.2:2.2,
      emergency:fire?'fire':'police', model:fire?'Engine 14':'GCPD Cruiser',
      home:mesh.position.clone(), volunteer:x>0, siren:false });
  }
  for (const [i,site] of landmarks.entries()) {
    origin(site.x,site.z);
    const fire=i===1,jail=i===4;
    const levels=[5,3,7,4,4][i];
    const height=7+levels*3.6;
    const building=new THREE.Mesh(box,fire?brick:limestone);
    building.scale.set(34,height,26);
    building.position.set(ox,0.42+height/2,oz-5);
    building.castShadow=building.receiveShadow=true;
    scene.add(building);
    for (const side of [-1,1]) {
      part(iron,side*16.5,height/2,8.18,0.22,height,0.36);
      part(chrome,side*16.5,height+0.08,-5,1.6,0.68,26.8);
    }
    for(let j=-2;j<=3;j++) {
      part(fire?0x714237:0xada395,j*6-3,2.76,8.28,0.63,4.7,0.72);
      part(iron,j*6-3,0.84,8.3,0.87,0.84,0.88);
    }
    part(iron,0,5.24,8.65,34.6,0.22,1.44);
    part(chrome,0,6.87,8.35,34.5,0.25,1.06);
    for (const side of [-1,1]) {
      part(chrome,side*14,3.38,9,0.09,6,0.09);
      part(site.accent,side*14,5.45,9,1.23,1.67,0.1);
      part(gold,side*14,5.4,9.07,0.77,0.065,0.77,round,Math.PI/2,true);
    }
    const bounds=new THREE.Box3(new THREE.Vector3(ox-17,0.42,oz-18),new THREE.Vector3(ox+17,height+0.42,oz+8));
    colliders.push(bounds);
    wall(ox,oz+8.23,34,.48,.42,height);
    wall(ox,oz+8.65,34.6,1.44,5.13,.22);
    wall(ox,oz+8.35,34.5,1.06,6.745,.25);
    for(const side of [-1,1]){
      wall(ox+side*14,oz+9,.12,.12,.38,6);
      wall(ox+side*14,oz+9,1.23,.18,4.615,1.67);
      if(jail)wall(ox+side*8.55,oz+11,10,.17,.45,2.82);
    }
    for (let row=0;row<levels;row++) {
      const y=8.6+row*3.6;
      part(chrome,0,y+1.62,-5,34.6,0.25,26.6);
      for (let col=-5;col<=5;col++) for (const side of [-1,1]) {
        const z=-5+13.07*side;
        part(iron,col*3,y,z,2.04,2.62,0.15);
        if(jail)for(const bar of [-.62,0,.62])part(iron,col*3+bar,y,z+side*.19,.10,2.57,.13);
        for (const pane of [-1,1]) part((col+row)%3?0xe7b36c:0x243748,col*3+pane*0.46,y,z+side*0.09,0.83,2.37,0.05,box,0,true);
      }
      for (const side of [-1,1]) for (let j=-3;j<=3;j++) part((row+j)%3?0x293947:0xf2c082,side*17.04,y,-5+3*j,0.1,2.3,1.7);
    }
    for (let j=-2;j<=2;j++) {
      const x=j*6;
      part(iron,x,2.84,8.1,5.35,4.85,0.18);
      if (fire) {
        for (let k=0;k<13;k++) part(site.accent,x,0.63+k*0.36,8.23,5,0.33,0.08);
        for (let k=-2;k<=2;k++) part(0x1d2c38,x+k*0.94,3.32,8.32,0.82,0.68,0.09);
      } else for (const s of [-1,1]) {
        part(0x365566,x+s*1.24,2.75,8.24,2.35,4.37,0.12);
        part(chrome,x+s*0.2,2.1,8.4,0.075,1.22,0.1);
      }
      part(0xffdb91,x,5.09,8.65,3,0.11,0.57,box,0,true);
    }
    part(site.accent,0,6,8.21,34,1.5,0.49);
    sign(site.title,0,6,8.49,17,1.48,site.accent);
    if(jail){for(let j=-7;j<=7;j++)if(Math.abs(j)>1)part(iron,j*1.9,1.8,11,.12,2.7,.12);for(const side of [-1,1])part(iron,side*8.55,3.2,11,10,.14,.17);}
    if (i<2) {
      for (const side of [-1,1]) {
        responseVehicle(side*6,fire);
        person(side*0.95,0.42,15,fire?'fire':'police',side);
      }
    }
  }
  // Animated station staff retain writable instance slots. Permanent
  // railings and street fixtures share the city's view-dependent batches.
  const animated=new Set();
  for(const {parts} of stationCrew)for(const {item} of parts)animated.add(item);
  for(const {sleeve,hand} of gestures){animated.add(sleeve);animated.add(hand);}
  for (const group of batches.values()) {
    const material=group.lit?glow:solid;
    const fixed=group.items.filter(item=>!animated.has(item));
    districts.add(group.geo,material,fixed.map(item=>item.matrix),Infinity,false,false,
      fixed.map(item=>new THREE.Color(item.color)));
    const moving=group.items.filter(item=>animated.has(item));
    if(!moving.length)continue;
    const mesh=new THREE.InstancedMesh(group.geo,material,moving.length);
    mesh.frustumCulled=false;
    group.mesh=mesh;
    moving.forEach((item,i)=>{
      item.index=i;
      mesh.setMatrixAt(i,item.matrix);
      mesh.setColorAt(i,new THREE.Color(item.color));
    });
    scene.add(mesh);
  }
  const swivel=new THREE.Matrix4();
  let time=0;
  function update(dt){
    time+=dt;
    for(const {parts,phase,side,fire} of stationCrew){
      const shift=Math.sin(time*.95+phase)*(fire?.018:.024);
      const rise=.013*Math.sin(time*1.8+phase);
      const turn=-side*(.19+.17*Math.sin(time*.84+phase));
      const head=parts[1].rest.elements;
      for(const {item,rest} of parts){
        const body=item===parts[0].item;
        const angle=body?-.12*turn:turn;
        const dx=rest.elements[12]-head[12],dz=rest.elements[14]-head[14];
        item.matrix.multiplyMatrices(swivel.makeRotationY(angle),rest);
        item.matrix.elements[12]=head[12]+dx*Math.cos(angle)+dz*Math.sin(angle)+shift*(body?.5:1);
        item.matrix.elements[13]=rest.elements[13]+rise;
        item.matrix.elements[14]=head[14]+dz*Math.cos(angle)-dx*Math.sin(angle);
        item.group.mesh.setMatrixAt(item.index,item.matrix);
        item.group.mesh.instanceMatrix.needsUpdate=true;
      }
    }
    for (const {sleeve,hand,y,phase} of gestures) {
      const lift=0.14*(1+Math.sin(time*3+phase))*Math.max(0,Math.sin(time+phase));
      for (const item of [sleeve,hand]) {
        item.matrix.elements[13]=y+lift*(item===hand?1:0.5);
        item.group.mesh.setMatrixAt(item.index,item.matrix);
        item.group.mesh.instanceMatrix.needsUpdate=true;
      }
    }
  };
  return {update,fleet};
}
