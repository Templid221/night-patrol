import {landmarks,districtSites} from './civic.js?v=49';
export function createMinimap({ islandHalf, mainlandEdge, mainlandOuter, blockSpacing, outerGridRadius, inland, coast, bridgeRoutes, ziplineRoutes, batmobile,jokermobile,depots,helipads=[] }) {
  const panel = document.getElementById('minimap');
  const canvas = document.getElementById('mapCanvas');
  const location = document.getElementById('mapLocation');
  const mode = document.getElementById('mapMode');
  const ctx = canvas.getContext('2d');
  const size = canvas.width;
  const extent = mainlandOuter + 250;
  const map = document.createElement('canvas');
  map.width = map.height = 2200;
  const paint = map.getContext('2d');
  const scale = map.width / (2*extent);
  const park = blockSpacing * 3.5;
  const hint = document.getElementById('favoriteHint');
  const key = 'night-patrol.favorites.v1';
  let favorites = [];
  try {
    favorites = JSON.parse(localStorage.getItem(key) || '[]').filter(p=>Number.isFinite(p.x) && Number.isFinite(p.z));
  } catch { /* Session-only markers when browser storage is unavailable. */ }
  const atFavorite = pos => favorites.findIndex(p=>Math.hypot(pos.x-p.x,pos.z-p.z)<12);
  function favorite(pos) {
    const index=atFavorite(pos);
    if (index<0) favorites.push({x:pos.x,z:pos.z});
    else favorites.splice(index,1);
    try { localStorage.setItem(key,JSON.stringify(favorites)); } catch { /* Keep the marker in memory. */ }
    elapsed=1;
  }
  const names = [
    ...districtSites.map(site=>({...site,landmark:true})),
    ...landmarks.map(site=>({...site,landmark:true})),
    { name: 'CLOCKTOWER DISTRICT', x: 0, z: -170, island: true },
    { name: 'OLD GOTHAM', x: -525, z: -530, island: true },
    { name: 'NORTHPOINT', x: 525, z: -530, island: true },
    { name: 'THE NARROWS', x: -520, z: 530, island: true },
    { name: 'ROBINSON PARK', x: park, z: park, island: true, landmark: true },
    { name: 'DIAMOND DISTRICT', x: 570, z: 585, island: true },
    { name: 'BRISTOL HEIGHTS', x: 0, z: -1730 },
    { name: 'EAST END', x: 1740, z: 0 },
    { name: 'SOUTH DOCKS', x: 0, z: 1730 },
    { name: 'WEST COVENTRY', x: -1740, z: 0 },
    { name: 'WAYNE TOWER', x: 58, z: 0, landmark: true },
    { name: 'JUSTICE HALL', x: 0, z: -58, landmark: true },
    ...ziplineRoutes.map(route=>({name:route.name.toUpperCase()+' TERMINAL',x:route.end.x,z:route.end.z,landmark:true})),
    { name: 'TRICORNER RIVER', x: 315, z: -1095, water: true },
    { name: 'TRICORNER RIVER', x: -1095, z: 315, water: true, vertical: true },
    { name: 'TRICORNER RIVER', x: -315, z: 1095, water: true },
    { name: 'TRICORNER RIVER', x: 1095, z: -315, water: true, vertical: true },
    { name: 'BLACKGATE OCEAN', x: 0, z: -2370, water: true },
    { name: 'BLACKGATE OCEAN', x: 0, z: 2370, water: true },
    { name: 'BLACKGATE OCEAN', x: 2370, z: 0, water: true, vertical: true },
    { name: 'BLACKGATE OCEAN', x: -2370, z: 0, water: true, vertical: true }
  ];
  const bridgeLabels=bridgeRoutes.map(bridge=>{
    const mid=bridge.sign*(islandHalf+(bridge.start+bridge.end)/2);
    return {
      name:bridge.name.toUpperCase(),bridge,
      x:bridge.axis==='x'?mid:bridge.offset,
      z:bridge.axis==='z'?mid:bridge.offset
    };
  });
  function bridgeAt(pos) {
    return bridgeRoutes.find(bridge=>{
      const along=bridge.sign*(bridge.axis==='x'?pos.x:pos.z)-islandHalf;
      const across=(bridge.axis==='x'?pos.z:pos.x)-bridge.offset;
      return along>=bridge.start && along<=bridge.end && Math.abs(across)<=bridge.width/2;
    });
  }

  paint.fillStyle = '#183649';
  paint.fillRect(0,0,map.width,map.height);
  paint.translate(map.width/2,map.height/2);
  paint.scale(scale,scale);
  function square(r, color) {
    paint.fillStyle = color;
    paint.fillRect(-r,-r,r*2,r*2);
  }
  square(mainlandOuter, '#56636b');
  square(mainlandEdge, '#296079');
  square(islandHalf, '#505b64');
  paint.strokeStyle = '#93b5c3';
  paint.lineWidth = 3;
  for (const r of [mainlandOuter, mainlandEdge, islandHalf]) paint.strokeRect(-r,-r,2*r,2*r);
  // Exact block spacing and park footprint from city.js.
  for (let x=-coast;x<=coast;x++) for (let z=-coast;z<=coast;z++) {
    const r = Math.max(Math.abs(x),Math.abs(z));
    if (r>outerGridRadius && r<inland) continue;
    if (x>=3 && x<=4 && z>=3 && z<=4) continue;
    const cx=x*blockSpacing, cz=z*blockSpacing;
    paint.fillStyle = '#8a979b';
    paint.fillRect(cx-21,cz-21,42,42);
    paint.fillStyle = ['#b3b9b7','#a5b0b2','#9ca9ae'][Math.abs(x*31+z*17)%3];
    paint.fillRect(cx-16,cz-16,32,32);
    paint.fillStyle = '#717f87';
    paint.fillRect(cx-10,cz-10,20,20);
  }
  paint.fillStyle = '#5c846b';
  paint.fillRect(park-50,park-50,100,100);
  paint.fillStyle = '#b0bb9d';
  paint.fillRect(park-4,park-50,8,100);
  paint.fillRect(park-50,park-4,100,8);
  paint.fillStyle = '#4088a1';
  paint.beginPath(); paint.arc(park,park,10,0,Math.PI*2); paint.fill();

  for (const bridge of bridgeRoutes) {
    const a=bridge.sign*(islandHalf+bridge.start), b=bridge.sign*(islandHalf+bridge.end);
    paint.strokeStyle = '#e0dbc5';
    paint.lineWidth = bridge.width;
    paint.beginPath();
    if (bridge.axis==='x') { paint.moveTo(a,bridge.offset); paint.lineTo(b,bridge.offset); }
    else { paint.moveTo(bridge.offset,a); paint.lineTo(bridge.offset,b); }
    paint.stroke();
    paint.strokeStyle = '#cfab60';
    paint.lineWidth = 2; paint.stroke();
  }
  paint.strokeStyle = '#53d3e7';
  paint.lineWidth = 8;
  paint.setLineDash([14,9]);
  for(const route of ziplineRoutes){
    paint.beginPath();paint.moveTo(route.start.x,route.start.z);paint.lineTo(route.end.x,route.end.z);paint.stroke();
  }
  paint.setLineDash([]);

  const north=document.querySelector('.map-north');
  let local = true, elapsed = 1, rotation = 0;
  mode.textContent='M · CITY MAP';
  function toggle() {
    local=!local;elapsed=1;
    panel.classList.toggle('city-map',!local);
    mode.textContent=local?'M · CITY MAP':'M · STREET MAP';
  }
  function region(pos) {
    const bridge=bridgeAt(pos);
    if(bridge)return bridge.name;
    const r=Math.max(Math.abs(pos.x),Math.abs(pos.z));
    if (r>mainlandOuter) return 'Blackgate Ocean';
    if (r>islandHalf && r<mainlandEdge) return 'Tricorner River';
    if (Math.abs(pos.x-park)<58 && Math.abs(pos.z-park)<58) return 'Robinson Park';
    if (r<=islandHalf) {
      if (r<300) return 'Clocktower District';
      if (pos.z<0) return pos.x<0 ? 'Old Gotham' : 'Northpoint';
      return pos.x<0 ? 'The Narrows' : 'Diamond District';
    }
    if (Math.abs(pos.x)>Math.abs(pos.z)) return pos.x>0 ? 'East End' : 'West Coventry';
    return pos.z>0 ? 'South Docks' : 'Bristol Heights';
  }
  const streetName=document.getElementById('streetName');
  const avenues=new Map([[-3,'Trinity Ave'],[-2,'Kane Ave'],[-1,'Grant Ave'],[0,'Wayne Ave'],[1,'Park Ave'],[2,'Mercy Ave'],[9,'Bristol Ave']]);
  const streets=new Map([[-3,'Vesper St'],[-2,'Burnley St'],[-1,'Gotham St'],[0,'Harbor St'],[1,'Crown St'],[2,'Robinson St'],[9,'Dock St']]);
  function roadName(vertical,i) {
    const n=i<0?-i:i+1;
    const suffix=n%100>=11 && n%100<=13 ? 'th' : ['th','st','nd','rd'][n%10] || 'th';
    const side=vertical ? (i<0?'W':'E') : (i<0?'N':'S');
    return (vertical?avenues:streets).get(i) || side+' '+n+suffix+(vertical?' Ave':' St');
  }
  const land=(x,z)=>{
    const r=Math.max(Math.abs(x),Math.abs(z));
    return (r<=islandHalf || (r>=mainlandEdge && r<=mainlandOuter)) &&
      !(Math.abs(x-park)<51 && Math.abs(z-park)<51);
  };
  function labelStreets(pos,point) {
    const ix=Math.floor(pos.x/blockSpacing), iz=Math.floor(pos.z/blockSpacing);
    streetName.textContent=bridgeAt(pos)?'TRICORNER RIVER':land(pos.x,pos.z)?roadName(true,ix)+'  ×  '+roadName(false,iz):'';
    ctx.save();
    ctx.font='bold 17px Arial';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.strokeStyle='#101d29';
    ctx.fillStyle='#c2d9e6';
    ctx.lineWidth=5;
    // Keep a clear central area for the arrow, objectives and downtown landmarks.
    const occupied=[];
    for (const item of [...names,...bridgeLabels]) {
      const [x,y]=point(item.x,item.z);
      if (x>80 && x<size-80 && y>12 && y<size-12)
        occupied.push({x,y:y-(item.landmark?23:0),w:item.name.length*4.7,h:18});
    }
    for(const vertical of [true,false]) {
      const center=vertical?ix:iz;
      const along=vertical?pos.z:pos.x;
      const angle=(vertical?Math.PI/2:0)-rotation;
      for(let i=center-5;i<=center+5;i++) {
        if (i%2!==0) continue;
        const across=(i+0.5)*blockSpacing;
        const offset=along+(i%4===0?1:-1)*blockSpacing*3.55;
        const x=vertical?across:offset, z=vertical?offset:across;
        if(!land(x,z)) continue;
        const [px,py]=point(x,z);
        const w=Math.abs(Math.cos(angle))*50+11, h=Math.abs(Math.sin(angle))*50+11;
        if(px<w || px>size-w || py<h || py>size-h) continue;
        if(occupied.some(b=>Math.abs(b.x-px)<b.w+w && Math.abs(b.y-py)<b.h+h)) continue;
        occupied.push({x:px,y:py,w,h});
        ctx.save();
        ctx.translate(px,py);
        ctx.rotate(angle-Math.round(angle/Math.PI)*Math.PI);
        const label=roadName(vertical,i);
        ctx.strokeText(label,0,0,100);
        ctx.fillText(label,0,0,100);
        ctx.restore();
      }
    }
    ctx.restore();
  }
  let mapX=0, mapZ=0, mapRange=extent;
  canvas.addEventListener('click',event=>{
    const rect=canvas.getBoundingClientRect();
    const dx=((event.clientX-rect.left)/rect.width-0.5)*2*mapRange;
    const dz=((event.clientY-rect.top)/rect.height-0.5)*2*mapRange;
    favorite({
      x:mapX+dx*Math.cos(rotation)-dz*Math.sin(rotation),
      z:mapZ+dx*Math.sin(rotation)+dz*Math.cos(rotation)
    });
  });
  function update(dt,pos,heading,visible,driving,crime,repairTarget,playerHeli) {
    panel.hidden = !visible;
    if (!visible) return;
    elapsed += dt;
    if (elapsed < 0.05) return;
    elapsed = 0;
    const {objective,searchRadius,responders}=crime;
    rotation=heading;
    const c=Math.cos(rotation),s=Math.sin(rotation);
    const range=local ? 315 : extent*(Math.abs(c)+Math.abs(s));
    const centerX=local ? pos.x : 0, centerZ=local ? pos.z : 0;
    mapX=centerX;
    mapZ=centerZ;
    mapRange=range;
    const factor=size/(2*range);
    const point=(x,z)=>[
      ((x-centerX)*c+(z-centerZ)*s)*factor+size/2,
      ((z-centerZ)*c-(x-centerX)*s)*factor+size/2
    ];
    north.style.transform='rotate('+(-heading)+'rad)';
    ctx.fillStyle='#0b2233'; ctx.fillRect(0,0,size,size);
    ctx.save();
    ctx.translate(size/2,size/2);
    ctx.rotate(-rotation);
    ctx.drawImage(map,(-extent-centerX)*factor,(-extent-centerZ)*factor,extent*2*factor,extent*2*factor);
    ctx.restore();
    ctx.fillStyle='rgba(3,11,24,0.49)';
    ctx.fillRect(0,0,size,size);
    if(local) labelStreets(pos,point);
    else streetName.textContent='';
    if(searchRadius) {
      const [x,y]=point(crime.searchCenter.x,crime.searchCenter.z);
      ctx.save();
      ctx.beginPath();
      ctx.arc(x,y,searchRadius*factor,0,Math.PI*2);
      ctx.fillStyle=crime.hidden?'rgba(76,218,165,0.10)':crime.joker?'rgba(239,50,63,0.12)':'rgba(255,65,157,0.13)';
      ctx.fill();
      ctx.setLineDash([9,6]);
      ctx.strokeStyle=crime.hidden?'#57d8ae':crime.joker?'#ff5868':'#ff65b2';
      ctx.lineWidth=3;
      ctx.stroke();
      ctx.restore();
    }
    // Reserve screen-space labels so all bridge names can remain legible.
    const mapLabelBounds=[];
    const reserveLabel=(x,y,w,h)=>mapLabelBounds.push({x,y,w,h});
    for (const item of names) {
      if (!local && item.landmark && item.name !== 'ROBINSON PARK') continue;
      const [x,y]=point(item.x,item.z);
      if (x<12 || y<12 || x>size-12 || y>size-12 || (local && (x<80 || x>size-80))) continue;
      ctx.save();
      ctx.translate(x,y-(item.landmark && local ? 23 : 0));
      const textAngle=item.water?(item.vertical?-Math.PI/2:0)-rotation+Math.PI*Math.round((rotation+(item.vertical?Math.PI/2:0))/Math.PI):0;
      if(item.water)ctx.rotate(textAngle);
      ctx.font = item.water ? 'italic 18px Inter, sans-serif' : (item.landmark ? '700 17px Inter, sans-serif' : (item.island ? '800 17px Inter, sans-serif' : '800 20px Inter, sans-serif'));
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.lineWidth=5; ctx.strokeStyle='#14232d'; ctx.fillStyle=item.water?'#b7eef9':'#f3f2e9';
      const words=item.name.split(' ');
      const lines=!item.water && (!item.landmark || !local) && words.length>1 ? [words.slice(0,-1).join(' '),words.at(-1)] : [item.name];
      const textWidth=Math.max(...lines.map(line=>ctx.measureText(line).width))/2+4;
      const textHeight=lines.length*10.5+4;
      reserveLabel(x,y-(item.landmark&&local?23:0),Math.abs(Math.cos(textAngle))*textWidth+Math.abs(Math.sin(textAngle))*textHeight,Math.abs(Math.sin(textAngle))*textWidth+Math.abs(Math.cos(textAngle))*textHeight);
      lines.forEach((line,i)=>{ const yy=(i-(lines.length-1)/2)*21; ctx.strokeText(line,0,yy); ctx.fillText(line,0,yy); });
      ctx.restore();
    }
    for(const item of bridgeLabels){
      const [x,y]=point(item.x,item.z);
      if(x<18 || y<18 || x>size-18 || y>size-18)continue;
      ctx.save();
      ctx.font=local?'700 16px Inter, sans-serif':'800 13px Inter, sans-serif';
      ctx.textAlign='center';
      ctx.textBaseline='middle';
      ctx.lineWidth=4;
      ctx.strokeStyle='#14212a';
      ctx.fillStyle='#ffe2a0';
      if(local){
        const angle=(item.bridge.axis==='x'?0:Math.PI/2)-rotation;
        ctx.translate(x,y);
        ctx.rotate(angle-Math.round(angle/Math.PI)*Math.PI);
        ctx.strokeText(item.name,0,-15);
        ctx.fillText(item.name,0,-15);
      }else{
        const base=item.name.replace(/ BRIDGE$/,'');
        const w=ctx.measureText(base).width/2+5,h=14;
        // Try compact callouts outside the island first. The leader always
        // points to the exact crossing, even when the map rotates.
        const outerX=item.bridge.axis==='x'?item.bridge.sign:0;
        const outerZ=item.bridge.axis==='z'?item.bridge.sign:0;
        const dx=outerX*c+outerZ*s,dy=outerZ*c-outerX*s;
        const candidates=[];
        for(const distance of [22,34,48,65,82,104,126,148]){
          for(const side of [0,-28,28,-56,56,-84,84]){
            candidates.push({x:x+dx*distance-dy*side,y:y+dy*distance+dx*side});
          }
        }
        // The interior bank is a fallback if an outer district is crowded.
        for(const distance of [24,42,62,85,110])for(const side of [0,-30,30,-60,60,-90,90])
          candidates.push({x:x-dx*distance-dy*side,y:y-dy*distance+dx*side});
        function available(p){
          return p.x>w+8 && p.x<size-w-8 && p.y>h+8 && p.y<size-h-8 &&
            !mapLabelBounds.some(b=>Math.abs(b.x-p.x)<b.w+w+4 && Math.abs(b.y-p.y)<b.h+h+3);
        }
        candidates.sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y));
        let position=candidates.find(available);
        if(!position){
          // Scan the canvas only if the nearby options are crowded.
          let nearest=Infinity;
          for(let px=w+10;px<size-w-10;px+=22)for(let py=h+10;py<size-h-10;py+=22){
            const distance=Math.hypot(px-x,py-y);
            if(distance<nearest && available({x:px,y:py})){
              nearest=distance;position={x:px,y:py};
            }
          }
        }
        position??={x,y};
        const lx=position.x,ly=position.y;
        reserveLabel(lx,ly,w,h);
        ctx.strokeStyle='#ffda87';
        ctx.lineWidth=1.5;
        ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(lx,ly);ctx.stroke();
        ctx.fillStyle='#ffda87';
        ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();
        ctx.fillStyle='#13212ee8';
        ctx.fillRect(lx-w,ly-h,2*w,2*h);
        ctx.fillStyle='#ffe2a0';
        ctx.fillText(base,lx,ly-5);
        ctx.font='700 10px Inter, sans-serif';
        ctx.fillText('BRIDGE',lx,ly+7);
      }
      ctx.restore();
    }
    for (const site of districtSites) {
      const [x,y]=point(site.x,site.z);
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(Math.PI/4);
      ctx.fillStyle='#ffda8c';
      ctx.strokeStyle='#2a1a12';
      ctx.lineWidth=2;
      const r=local?8:5;
      ctx.fillRect(-r,-r,r*2,r*2);
      ctx.strokeRect(-r,-r,r*2,r*2);
      ctx.restore();
    }
    for (const [index,site] of landmarks.entries()) {
      const [x,y]=point(site.x,site.z);
      const r=local?10:5;
      ctx.fillStyle=['#1e69ea','#ed3827','#009885','#a16a32'][index];
      ctx.strokeStyle='#fff';
      ctx.lineWidth=2;
      ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();ctx.stroke();
      if (local) {
        ctx.fillStyle='#fff';ctx.textAlign='center';ctx.font='bold 14px Arial';
        ctx.fillText(['P','F','+','L'][index],x,y+5);
      }
    }
    hint.textContent=atFavorite(pos)>=0?'B · REMOVE ★':'B · FAVORITE HERE';
    for (const pin of favorites) {
      const [x,y]=point(pin.x,pin.z);
      ctx.font='bold 31px Arial';ctx.textAlign='center';
      ctx.strokeStyle='#302408';ctx.lineWidth=4;ctx.fillStyle='#ffd34f';
      ctx.strokeText('★',x,y-13);ctx.fillText('★',x,y-13);
      ctx.fillStyle='#ffd34f';ctx.fillRect(x-2,y-12,4,13);
    }
    const pulse=(Math.sin(performance.now()*0.006)+1)/2;
    for(const incident of crime.incidents){
      const [ax,ay]=point(incident.pos.x,incident.pos.z);
      const x=Math.max(20,Math.min(size-20,ax)),y=Math.max(20,Math.min(size-20,ay));
      ctx.save();ctx.translate(x,y);
      ctx.fillStyle='#40291b';ctx.strokeStyle='#ffb454';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(0,-12);ctx.lineTo(12,10);ctx.lineTo(-12,10);ctx.closePath();ctx.fill();ctx.stroke();
      ctx.fillStyle='#ffdfae';ctx.font='900 15px Inter,sans-serif';ctx.textAlign='center';ctx.fillText('!',0,7);
      ctx.font='bold 10px Inter,sans-serif';ctx.strokeStyle='#161a25';ctx.lineWidth=3;
      const label=incident.blocking?'ROAD BLOCKED':'ACCIDENT';
      ctx.strokeText(label,0,y>size-35?-17:24);ctx.fillText(label,0,y>size-35?-17:24);
      ctx.restore();
    }
    for(const car of responders) {
      if(!car.mesh.visible || !car.siren || car.claimed) continue;
      const [px,py]=point(car.mesh.position.x,car.mesh.position.z);
      const x=Math.max(12,Math.min(size-12,px));
      const y=Math.max(12,Math.min(size-12,py));
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(Math.PI/2-car.mesh.rotation.y-rotation);
      ctx.fillStyle='#061729';
      ctx.fillRect(-9,-13,18,26);
      ctx.fillStyle=car.emergency==='tow'?'#efb750':car.emergency==='fire'?'#ef4b42':car.emergency==='medical'?(pulse>0.5?'#ff536d':'#f5f4de'):(pulse>0.5?'#ff3859':'#539eff');
      ctx.fillRect(-7,-11,14,22);
      ctx.fillStyle='#fff';
      ctx.fillRect(-6,-5,12,4);
      if(car.emergency==='medical'){ctx.fillStyle='#cf273d';ctx.fillRect(-2,-9,4,12);ctx.fillRect(-6,-5,12,4);}
      if(car.emergency==='tow'||car.emergency==='fire'){ctx.fillStyle='#18202a';ctx.font='900 10px Inter,sans-serif';ctx.textAlign='center';ctx.fillText(car.emergency==='tow'?'T':'F',0,6);}
      ctx.restore();
    }
    // Nearby supplies appear as green medical crosses. On the city map
    // show the three closest supplies when injured to avoid a crowded map.
    let medical=crime.healthKits.filter(kit=>kit.available);
    if(!local){
      medical=crime.wounds>0?medical.slice().sort((a,b)=>
        a.position.distanceToSquared(pos)-b.position.distanceToSquared(pos)).slice(0,3):[];
    }
    for(const kit of medical){
      const [x,y]=point(kit.position.x,kit.position.z);
      if(x<8||x>size-8||y<8||y>size-8)continue;
      const r=local?8:6;
      ctx.save();ctx.translate(x,y);
      ctx.fillStyle='#113c30';ctx.strokeStyle='#8effbd';ctx.lineWidth=1.5;
      ctx.beginPath();ctx.arc(0,0,r,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#baffd6';ctx.fillRect(-r*0.58,-r*0.19,r*1.16,r*0.38);ctx.fillRect(-r*0.19,-r*0.58,r*0.38,r*1.16);
      ctx.restore();
    }
    for(const p of depots){
      const [x,y]=point(p.x,p.z);
      if(x<20||x>size-20||y<10||y>size-10)continue;
      ctx.fillStyle='#0c2933';ctx.fillRect(x-18,y-8,36,16);
      ctx.fillStyle='#81fcdf';ctx.textAlign='center';ctx.font='bold 11px sans-serif';ctx.fillText('AUTO',x,y+3);
    }
    for(const unit of crime.serviceVehicles){
      if(!unit.mesh.visible||unit.claimed)continue;
      const [wx,wy]=point(unit.mesh.position.x,unit.mesh.position.z);
      if(wx<15||wx>size-15||wy<15||wy>size-15)continue;
      ctx.fillStyle='#172631';ctx.strokeStyle=unit.emergency==='medical'?'#9ff5ff':'#efb750';ctx.lineWidth=2;
      ctx.beginPath();ctx.arc(wx,wy,10,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle=ctx.strokeStyle;ctx.font='900 12px Arial';ctx.textAlign='center';
      ctx.fillText(unit.emergency==='medical'?'+':'T',wx,wy+4);
      ctx.font='bold 9px Arial';ctx.fillText(unit.emergency==='medical'?'EMS':'TOW',wx,wy-14);
    }
    const service=crime.serviceTask;
    if(service?.point){
      const [wx,wy]=point(service.point.x,service.point.z);
      const x=Math.max(40,Math.min(size-40,wx)),y=Math.max(18,Math.min(size-18,wy));
      ctx.fillStyle='#123b36';ctx.strokeStyle='#aaffcc';ctx.lineWidth=2.5;
      ctx.beginPath();ctx.arc(x,y,13,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#e5fff5';ctx.font='900 14px Arial';ctx.textAlign='center';ctx.fillText('◆',x,y+5);
      ctx.font='800 11px Arial';ctx.fillText(service.label,x,y>size-40?y-19:y+23);
    }
    for(const pickup of crime.vehicleRecoveries.values()){
      const [wx,wy]=point(pickup.point.x,pickup.point.z);
      const x=Math.max(42,Math.min(size-42,wx)),y=Math.max(17,Math.min(size-17,wy));
      const color=pickup.ready?'#a7ffcb':'#ffcf80';
      ctx.strokeStyle=color;ctx.fillStyle='#121c26';ctx.lineWidth=2.5;
      ctx.beginPath();ctx.arc(x,y,12,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle=color;ctx.textAlign='center';ctx.font='900 13px Inter,sans-serif';
      ctx.fillText(pickup.ready?'P':'T',x,y+5);
      ctx.font='800 11px Inter,sans-serif';ctx.strokeStyle='#101923';ctx.lineWidth=4;
      const label=pickup.ready?'CAR PICKUP':'TOW DESTINATION',captionY=y>size-40?y-19:y+23;
      ctx.strokeText(label,x,captionY);ctx.fillText(label,x,captionY);
    }
    if(repairTarget){
      const [rawX,rawY]=point(repairTarget.x,repairTarget.z);
      const dx=rawX-size/2,dy=rawY-size/2;
      const edge=Math.max(Math.abs(dx),Math.abs(dy));
      const pin=Math.min(1,(size/2-28)/Math.max(1,edge));
      const x=size/2+dx*pin,y=size/2+dy*pin;
      ctx.save();ctx.translate(x,y);
      ctx.strokeStyle='#7affda';ctx.fillStyle='#123b36';ctx.lineWidth=3;
      ctx.beginPath();ctx.arc(0,0,18,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#a9ffe3';ctx.font='900 16px Inter,sans-serif';ctx.textAlign='center';
      ctx.fillText('R',0,6);
      ctx.font='800 12px Inter,sans-serif';ctx.strokeStyle='#121920';ctx.lineWidth=4;
      ctx.strokeText('REPAIR',0,y>size-45?-24:28);ctx.fillText('REPAIR',0,y>size-45?-24:28);
      ctx.restore();
    }
    for(const [index,pad] of helipads.entries()){
      if(!local&&index%8!==0&&pad.distanceToSquared(pos)>220**2)continue;
      const [x,y]=point(pad.x,pad.z);if(x<12||x>size-12||y<12||y>size-12)continue;
      ctx.fillStyle='#173c3c';ctx.strokeStyle='#83e6ce';ctx.lineWidth=1.5;ctx.beginPath();ctx.arc(x,y,10,0,Math.PI*2);ctx.fill();ctx.stroke();ctx.font='bold 13px Arial';ctx.textAlign='center';ctx.fillStyle='#e5fff5';ctx.fillText('H',x,y+4);
    }
    const markedPad=playerHeli?.markedPad;
    if(markedPad){
      const [wx,wy]=point(markedPad.x,markedPad.z);
      const x=Math.max(16,Math.min(size-16,wx)),y=Math.max(16,Math.min(size-16,wy));
      ctx.fillStyle='#123b36';ctx.strokeStyle='#aaffcc';ctx.lineWidth=2.5;
      ctx.beginPath();ctx.arc(x,y,13,0,Math.PI*2);ctx.fill();ctx.stroke();
      ctx.fillStyle='#e5fff5';ctx.font='900 14px Arial';ctx.textAlign='center';ctx.fillText('H',x,y+5);
    }
    if(playerHeli?.landing&&!playerHeli.riding){const [wx,wy]=point(playerHeli.landing.x,playerHeli.landing.z),x=Math.max(13,Math.min(size-13,wx)),y=Math.max(13,Math.min(size-13,wy));ctx.strokeStyle='#91ffbd';ctx.lineWidth=3;ctx.beginPath();ctx.arc(x,y,15+pulse*4,0,Math.PI*2);ctx.stroke();ctx.fillStyle='#aaffcc';ctx.font='bold 11px Arial';ctx.textAlign='center';ctx.fillText('PICKUP',x,y-19);}
    for(const unit of crime.airUnits||[]){
      if(!unit.mesh.visible || unit.state==='wreck')continue;
      const [x,y]=point(unit.mesh.position.x,unit.mesh.position.z);
      if(x<10||x>size-10||y<10||y>size-10)continue;
      ctx.save();ctx.translate(x,y);ctx.rotate(-unit.mesh.rotation.y-rotation);
      ctx.fillStyle=unit.state==='falling'?'#ff914f':unit.friendly?(unit.color===0xff459d?'#ff459d':'#242932'):unit.color===0xff459d?'#ff459d':'#9cddff';ctx.strokeStyle=unit.friendly?'#8fffc4':'#223747';ctx.lineWidth=2;
      ctx.beginPath();ctx.moveTo(10,0);ctx.lineTo(-7,-7);ctx.lineTo(-3,0);ctx.lineTo(-7,7);ctx.closePath();
      ctx.fill();ctx.stroke();ctx.restore();
    }
    if(objective) {
      const [worldX,worldY]=point(objective.x,objective.z);
      const px=Math.max(16,Math.min(size-16,worldX));
      const py=Math.max(16,Math.min(size-16,worldY));
      ctx.beginPath();
      ctx.arc(px,py,12+pulse*19,0,Math.PI*2);
      ctx.fillStyle='rgba(255,103,34,0.24)';
      ctx.fill();
      ctx.lineWidth=3;
      ctx.strokeStyle='#ff9950';
      ctx.stroke();
      ctx.fillStyle=pulse>0.5?'#ffbe43':'#ff5637';
      ctx.strokeStyle='#2d1204';
      ctx.font='bold 28px Arial';
      ctx.textAlign='center';
      ctx.strokeText('◆',px,py);
      ctx.fillText('◆',px,py);
    }
    // The unique car is recorded directly from its live world position, even
    // after it is parked on the far side of the city.
    const personal=crime.joker?jokermobile:batmobile;
    const carPos=personal.mesh.position;
    const [carX,carY]=point(carPos.x,carPos.z);
    const edge=Math.max(Math.abs(carX-size/2),Math.abs(carY-size/2));
    const outside=edge>size/2-24;
    const pinScale=outside?(size/2-24)/edge:1;
    const pinX=size/2+(carX-size/2)*pinScale;
    const pinY=size/2+(carY-size/2)*pinScale;
    const sizeFactor=local?1:0.84;
    ctx.save();
    ctx.translate(pinX,pinY);
    ctx.scale(sizeFactor,sizeFactor);
    ctx.fillStyle='#ffd45b';
    ctx.strokeStyle='#1b1720';
    ctx.lineWidth=3;
    ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle='#151a26';
    // Car-shaped marker with a pointed armored nose.
    ctx.beginPath();
    ctx.moveTo(0,-10);ctx.lineTo(7,-4);ctx.lineTo(7,8);ctx.lineTo(-7,8);
    ctx.lineTo(-7,-4);ctx.closePath();ctx.fill();
    ctx.fillStyle='#ffd45b';ctx.fillRect(-4,-3,8,2);ctx.fillRect(-4,5,8,1);
    if(outside){
      const a=Math.atan2(carY-size/2,carX-size/2);
      ctx.save();ctx.rotate(a);
      ctx.fillStyle='#ffd45b';ctx.beginPath();ctx.moveTo(18,0);ctx.lineTo(11,-5);ctx.lineTo(11,5);ctx.closePath();ctx.fill();
      ctx.restore();
    }
    ctx.font='800 12px Inter, sans-serif';
    ctx.textAlign=pinX>size-95?'right':pinX<95?'left':'center';
    const labelX=pinX>size-95?10:pinX<95?-10:0;
    const labelY=pinY>size-42?-22:25;
    const distance=Math.round(Math.hypot(carPos.x-pos.x,carPos.z-pos.z));
    const label=personal.model.toUpperCase()+(outside&&local?' · '+distance+' M':'');
    ctx.lineWidth=4;ctx.strokeStyle='#171923';ctx.fillStyle='#ffdd7b';
    ctx.strokeText(label,labelX,labelY);ctx.fillText(label,labelX,labelY);
    ctx.restore();
    const [rawX,rawY]=point(pos.x,pos.z);
    const x=Math.max(14,Math.min(size-14,rawX)), y=Math.max(14,Math.min(size-14,rawY));
    ctx.save(); ctx.translate(x,y);
    ctx.shadowColor='#06131a'; ctx.shadowBlur=9;
    ctx.fillStyle=driving?'#ffd06e':'#fff';
    ctx.strokeStyle='#082531'; ctx.lineWidth=4;
    ctx.beginPath(); ctx.moveTo(0,-16); ctx.lineTo(10,11); ctx.lineTo(0,6); ctx.lineTo(-10,11); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.restore();
    location.textContent=region(pos);
  }
  return { update, toggle, favorite, region };
}
