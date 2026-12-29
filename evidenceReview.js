// Evidence meshes are pooled with an investigation kit. The display is a
// compact reconstruction of the witness's recorded observations, so playback
// never needs another live render of Gotham or reveals unseen positions.
export function createEvidenceReview(){
  const casingMat=new THREE.MeshStandardMaterial({color:0xaa8447,roughness:.36,metalness:.7});
  const fragmentMat=new THREE.MeshStandardMaterial({color:0x30353c,roughness:.52});
  const fabricMat=new THREE.MeshStandardMaterial({color:0x885168,roughness:.91});
  const bagMat=new THREE.MeshStandardMaterial({color:0xd6e8e5,transparent:true,opacity:.48,roughness:.25,depthWrite:false,side:THREE.DoubleSide});
  const paper=new THREE.MeshStandardMaterial({color:0xf1e7c6,roughness:.75});
  const caseMat=new THREE.MeshStandardMaterial({color:0x22262e,roughness:.65});
  const box=new THREE.BoxGeometry(),shell=new THREE.CylinderGeometry(.021,.021,.085,9);
  const objects=['casing','fragment','fabric'];
  function prop(type){
    const root=new THREE.Group();
    const body=type==='casing'?new THREE.Mesh(shell,casingMat):new THREE.Mesh(box,type==='fragment'?fragmentMat:fabricMat);
    if(type==='casing')body.rotation.x=Math.PI/2;else body.scale.set(.11,.028,.075);
    root.add(body);return root;
  }
  function makeKit(officer,scene){
    const items=objects.map(type=>{
      const root=prop(type);root.visible=false;scene.add(root);return {type,root};
    });
    const bag=new THREE.Group(),plastic=new THREE.Mesh(box,bagMat),label=new THREE.Mesh(box,paper),zip=new THREE.Mesh(box,caseMat);
    plastic.scale.set(.19,.24,.024);label.scale.set(.15,.06,.027);label.position.y=.04;zip.scale.set(.19,.014,.032);zip.position.y=.112;
    const sample=prop('casing');sample.position.y=-.045;bag.add(plastic,label,zip,sample);
    bag.position.set(0,-.65,.04);officer.arms[1].add(bag);bag.visible=false;
    const tablet=new THREE.Group(),body=new THREE.Mesh(box,caseMat);body.scale.set(.28,.19,.026);tablet.add(body);
    const canvas=document.createElement('canvas');canvas.width=384;canvas.height=256;
    const ctx=canvas.getContext('2d'),texture=new THREE.CanvasTexture(canvas);texture.encoding=THREE.sRGBEncoding;
    const screen=new THREE.Mesh(new THREE.PlaneGeometry(.251,.165),new THREE.MeshBasicMaterial({map:texture}));screen.position.z=.014;tablet.add(screen);
    tablet.position.set(.05,-.57,.09);tablet.rotation.x=-.85;officer.arms[0].add(tablet);tablet.visible=false;
    return {items,bag,sample,tablet,ctx,texture,frameAt:-1};
  }
  function setup(kit,markers,reason){
    const gun=/gun|shot|officer/i.test(reason||'');
    for(const [i,item] of kit.items.entries()){
      const marker=markers[i];item.type=i===0&&gun?'casing':i===1?'fragment':'fabric';
      const mesh=item.root.children[0];
      mesh.geometry=item.type==='casing'?shell:box;
      mesh.material=item.type==='casing'?casingMat:item.type==='fragment'?fragmentMat:fabricMat;
      mesh.rotation.set(item.type==='casing'?Math.PI/2:0,0,0);
      mesh.scale.set(1,1,1);
      if(item.type!=='casing')mesh.scale.set(.11,.028,.075);
      item.root.position.copy(marker.position);item.root.position.y-=.055;
      item.root.visible=Boolean(marker.valid);item.collected=false;
    }
    kit.bag.visible=kit.tablet.visible=false;kit.frameAt=-1;
  }
  function collect(kit,index){
    const item=kit.items[index];
    if(!item||item.collected)return null;
    item.collected=true;item.root.visible=false;kit.bag.visible=true;
    const sample=kit.sample.children[0],original=item.root.children[0];
    sample.geometry=original.geometry;sample.material=original.material;sample.rotation.copy(original.rotation);sample.scale.copy(original.scale);
    return {type:item.type,position:item.root.position.clone()};
  }
  function hide(kit){kit.bag.visible=kit.tablet.visible=false;for(const item of kit.items)item.root.visible=false;}
  function playback(kit,footage,age){
    kit.tablet.visible=true;
    const clips=footage?.clips.filter(c=>c.frames.length)||[];
    const frames=clips.flatMap(c=>c.frames).sort((a,b)=>a.time-b.time);
    const index=frames.length?Math.min(frames.length-1,Math.floor(age*4)%frames.length):0;
    if(kit.frameAt===index)return;kit.frameAt=index;
    const ctx=kit.ctx,w=384,h=256;
    ctx.fillStyle='#111923';ctx.fillRect(0,0,w,h);
    ctx.fillStyle='#263540';ctx.fillRect(12,37,w-24,173);
    const frame=frames[index];
    if(frame){
      // Reconstruct the phone's horizontal view from the recorded camera
      // origin and suspect position. The background stays schematic.
      const f=frame.focus.clone().sub(frame.eye);f.y=0;f.normalize();
      const right=new THREE.Vector3(f.z,0,-f.x);
      ctx.fillStyle='#46535d';ctx.beginPath();ctx.moveTo(12,210);ctx.lineTo(140,100);ctx.lineTo(244,100);ctx.lineTo(372,210);ctx.fill();
      ctx.fillStyle='#202934';for(let i=0;i<5;i++){ctx.fillRect(15+i*24,50,21,80-i*5);ctx.fillRect(349-i*24,55,18,78-i*4);}
      if(frame.suspect){
        const d=frame.suspect.clone().sub(frame.eye),depth=Math.max(1,d.dot(f)),offset=d.dot(right);
        const x=THREE.MathUtils.clamp(192+offset/depth*145,35,349),size=THREE.MathUtils.clamp(185/depth,13,80);
        const y=THREE.MathUtils.clamp(139+frame.eye.y/depth*30,62,172);
        ctx.fillStyle='#765195';ctx.fillRect(x-size*.28,y-size*.42,size*.56,size*.78);
        ctx.fillStyle='#d5d7b5';ctx.beginPath();ctx.arc(x,y-size*.57,size*.18,0,Math.PI*2);ctx.fill();
        ctx.strokeStyle='#a6dcae';ctx.lineWidth=2;ctx.strokeRect(x-size*.43,y-size*.80,size*.86,size*1.35);
        ctx.fillStyle='#b9f4bf';ctx.font='11px monospace';ctx.fillText('SUSPECT',x-size*.4,y-size*.88-2);
      }else{ctx.fillStyle='#cad6dc';ctx.font='15px monospace';ctx.fillText('SUBJECT NOT VISIBLE',104,116);}
      ctx.fillStyle='#d0d9d7';ctx.font='14px monospace';ctx.fillText('CAM '+(clips.length||1)+'  T+'+Math.max(0,frame.time-footage.started).toFixed(1)+'s',19,200);
    }else{ctx.fillStyle='#a6b4bc';ctx.font='16px monospace';ctx.fillText('NO USABLE CLIP',115,125);}
    ctx.fillStyle='#e8c45c';ctx.font='bold 16px monospace';ctx.fillText('GCPD / WITNESS VIDEO',16,24);
    ctx.fillStyle='#76848d';ctx.fillRect(15,226,w-30,6);ctx.fillStyle='#f3c75b';ctx.fillRect(15,226,(w-30)*(frames.length?(index+1)/frames.length:0),6);
    ctx.fillStyle='#b5c8cf';ctx.font='11px monospace';ctx.fillText('REVIEWING RECORDED OBSERVATIONS',16,249);
    kit.texture.needsUpdate=true;
  }
  return {makeKit,setup,collect,hide,playback};
}
