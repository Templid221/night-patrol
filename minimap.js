import {landmarks} from './civic.js';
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

  let local = false, elapsed = 1;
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
  let mapX=0, mapZ=0, mapRange=extent;
  canvas.addEventListener('click',event=>{
    const rect=canvas.getBoundingClientRect();
    favorite({
      x:mapX+((event.clientX-rect.left)/rect.width-0.5)*2*mapRange,
      z:mapZ+((event.clientY-rect.top)/rect.height-0.5)*2*mapRange
    });
  });
  function update(dt,pos,heading,visible,driving) {
    panel.hidden = !visible;
    if (!visible) return;
    elapsed += dt;
    if (elapsed < 0.075) return;
    elapsed = 0;
    const range=local ? 340 : extent;
    const centerX=local ? pos.x : 0, centerZ=local ? pos.z : 0;
    mapX=centerX;
    mapZ=centerZ;
    mapRange=range;
    const factor=size/(2*range);
    const point=(x,z)=>[(x-centerX)*factor+size/2,(z-centerZ)*factor+size/2];
    ctx.fillStyle='#183649'; ctx.fillRect(0,0,size,size);
    const source=point(-extent,-extent);
    ctx.drawImage(map,source[0],source[1],extent*2*factor,extent*2*factor);
    // Region names are drawn at display resolution for clarity at both zoom levels.
    for (const item of names) {
      if (!local && item.landmark && item.name !== 'ROBINSON PARK') continue;
      const [x,y]=point(item.x,item.z);
      if (x<12 || y<12 || x>size-12 || y>size-12) continue;
      ctx.save();
      ctx.translate(x,y-(item.landmark && local ? 23 : 0));
      if (item.vertical) ctx.rotate(-Math.PI/2);
      ctx.font = item.water ? 'italic 18px Inter, sans-serif' : (item.landmark ? '700 17px Inter, sans-serif' : (item.island ? '800 17px Inter, sans-serif' : '800 20px Inter, sans-serif'));
      ctx.textAlign='center'; ctx.textBaseline='middle';
      ctx.lineWidth=5; ctx.strokeStyle='#14232d'; ctx.fillStyle=item.water?'#b7eef9':'#f3f2e9';
      const words=item.name.split(' ');
      const lines=!item.water && (!item.landmark || !local) && words.length>1 ? [words.slice(0,-1).join(' '),words.at(-1)] : [item.name];
      lines.forEach((line,i)=>{ const yy=(i-(lines.length-1)/2)*21; ctx.strokeText(line,0,yy); ctx.fillText(line,0,yy); });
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
    const [rawX,rawY]=point(pos.x,pos.z);
    const x=Math.max(14,Math.min(size-14,rawX)), y=Math.max(14,Math.min(size-14,rawY));
    ctx.save(); ctx.translate(x,y); ctx.rotate(heading);
    ctx.shadowColor='#06131a'; ctx.shadowBlur=9;
    ctx.fillStyle=driving?'#ffd06e':'#fff';
    ctx.strokeStyle='#082531'; ctx.lineWidth=4;
    ctx.beginPath(); ctx.moveTo(0,-16); ctx.lineTo(10,11); ctx.lineTo(0,6); ctx.lineTo(-10,11); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.restore();
    location.textContent=region(pos);
  }
  return { update, toggle, favorite };
}
