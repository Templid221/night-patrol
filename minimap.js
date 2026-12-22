import {landmarks,districtSites} from './civic.js?v=25';
export function createMinimap({ islandHalf, mainlandEdge, mainlandOuter, blockSpacing, outerGridRadius, inland, coast, bridgeRoutes, terminalX }) {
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
    { name: 'EAST TERMINAL', x: terminalX, z: 29, landmark: true },
    { name: 'TRICORNER RIVER', x: 120, z: -1095, water: true },
    { name: 'TRICORNER RIVER', x: -1095, z: 70, water: true, vertical: true },
    { name: 'TRICORNER RIVER', x: -140, z: 1095, water: true },
    { name: 'TRICORNER RIVER', x: 1095, z: -70, water: true, vertical: true },
    { name: 'BLACKGATE OCEAN', x: 0, z: -2370, water: true },
    { name: 'BLACKGATE OCEAN', x: 0, z: 2370, water: true },
    { name: 'BLACKGATE OCEAN', x: 2370, z: 0, water: true, vertical: true },
    { name: 'BLACKGATE OCEAN', x: -2370, z: 0, water: true, vertical: true }
  ];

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
    const a=bridge.sign*(islandHalf-9), b=bridge.sign*(mainlandEdge+9);
    paint.strokeStyle = '#e0dbc5';
    paint.lineWidth = 18;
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
  paint.beginPath(); paint.moveTo(0,29); paint.lineTo(terminalX,29); paint.stroke();
  paint.setLineDash([]);

  const north=document.querySelector('.map-north');
  let local = true, elapsed = 1, rotation = 0;
  mode.textContent='M · CITY MAP';
  function toggle() { local = !local; elapsed = 1; mode.textContent = local ? 'M · CITY MAP' : 'M · STREET MAP'; }
  function region(pos) {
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
    streetName.textContent=land(pos.x,pos.z) ? roadName(true,ix)+'  ×  '+roadName(false,iz) : '';
    ctx.save();
    ctx.font='bold 17px Arial';
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    ctx.strokeStyle='#101d29';
    ctx.fillStyle='#c2d9e6';
    ctx.lineWidth=5;
    // Keep a clear central area for the arrow, objectives and downtown landmarks.
    const occupied=[];
    for (const item of names) {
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
  function update(dt,pos,heading,visible,driving,crime) {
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
      ctx.fillStyle='rgba(239,50,63,0.12)';
      ctx.fill();
      ctx.setLineDash([9,6]);
      ctx.strokeStyle='#ff5868';
      ctx.lineWidth=3;
      ctx.stroke();
      ctx.restore();
    }
    // Region names are drawn at display resolution for clarity at both zoom levels.
    for (const item of names) {
      if (!local && item.landmark && item.name !== 'ROBINSON PARK') continue;
      const [x,y]=point(item.x,item.z);
      if (x<12 || y<12 || x>size-12 || y>size-12 || (local && (x<80 || x>size-80))) continue;
      ctx.save();
      ctx.translate(x,y-(item.landmark && local ? 23 : 0));
      if (item.water) ctx.rotate((item.vertical?-Math.PI/2:0)-rotation+Math.PI*Math.round((rotation+(item.vertical?Math.PI/2:0))/Math.PI));
      ctx.font = item.water ? 'italic 18px Inter, sans-serif' : (item.landmark ? '700 17px Inter, sans-serif' : (item.island ? '800 17px Inter, sans-serif' : '800 20px Inter, sans-serif'));
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.lineWidth=5; ctx.strokeStyle='#14232d'; ctx.fillStyle=item.water?'#b7eef9':'#f3f2e9';
      const words=item.name.split(' ');
      const lines=!item.water && (!item.landmark || !local) && words.length>1 ? [words.slice(0,-1).join(' '),words.at(-1)] : [item.name];
      lines.forEach((line,i)=>{ const yy=(i-(lines.length-1)/2)*21; ctx.strokeText(line,0,yy); ctx.fillText(line,0,yy); });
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
      ctx.fillStyle=pulse>0.5?'#ff3859':'#539eff';
      ctx.fillRect(-7,-11,14,22);
      ctx.fillStyle='#fff';
      ctx.fillRect(-6,-5,12,4);
      ctx.restore();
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
  return { update, toggle, favorite };
}
