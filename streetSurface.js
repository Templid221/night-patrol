// World-aligned pavement modules. Boundaries are exact so neighbouring
// tiles, bridge approaches and the shoreline never overlap or leave gaps.
export function addStreetTiles(districts,material,rectangles,step=58){
  const geometry=new THREE.PlaneGeometry(1,1).rotateX(-Math.PI/2);
  const matrices=[],position=new THREE.Vector3(),scale=new THREE.Vector3(),rotation=new THREE.Quaternion();
  for(const {minX,maxX,minZ,maxZ} of rectangles){
    for(let x=minX;x<maxX;){
      const right=Math.min(maxX,(Math.floor(x/step)+1)*step);
      for(let z=minZ;z<maxZ;){
        const far=Math.min(maxZ,(Math.floor(z/step)+1)*step);
        matrices.push(new THREE.Matrix4().compose(position.set((x+right)/2,0,(z+far)/2),rotation,scale.set(right-x,1,far-z)));
        z=far;
      }
      x=right;
    }
  }
  const count=matrices.length;
  districts.add(geometry,material,matrices,Infinity,false,true);
  return count;
}

function seedFor(x,z){
  let seed=Math.imul(x+137,73856093)^Math.imul(z+491,19349663);
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}

// Thin, irregular resurfacing patches and patched utility trenches. They
// sit just above the asphalt and follow the same wet surface shader.
export function addStreetRepairs(districts,material,{blockSpacing,outerGridRadius,inland,coast}){
  const shape=new THREE.Shape();
  for(const [i,[x,z]] of [[-.48,-.38],[-.36,-.5],[.38,-.5],[.5,-.31],[.47,.35],[.29,.5],[-.42,.46],[-.5,.13]].entries()){
    if(i)shape.lineTo(x,z);else shape.moveTo(x,z);
  }
  shape.closePath();
  const geometry=new THREE.ShapeGeometry(shape).rotateX(-Math.PI/2);
  const patch=material.clone();
  patch.onBeforeCompile=material.onBeforeCompile;
  patch.customProgramCacheKey=material.customProgramCacheKey;
  patch.userData={...material.userData};
  patch.color.setHex(0xb4b1ad);
  patch.polygonOffset=true;patch.polygonOffsetFactor=-1;patch.polygonOffsetUnits=-1;
  const matrices=[],position=new THREE.Vector3(),rotation=new THREE.Quaternion(),scale=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  for(let i=-coast;i<=coast;i++)for(let j=-coast;j<=coast;j++){
    const ring=Math.max(Math.abs(i),Math.abs(j));
    if(ring>outerGridRadius&&ring<inland)continue;
    const random=seedFor(i,j),x=i*blockSpacing,z=j*blockSpacing;
    for(const axis of ['x','z']){
      // Only neighbouring land blocks own the shared roadway. Keep all
      // patches away from the intersection paint and bridge transitions.
      const nextRing=Math.max(Math.abs(i+(axis==='x'?1:0)),Math.abs(j+(axis==='z'?1:0)));
      if(nextRing>coast||(nextRing>outerGridRadius&&nextRing<inland))continue;
      if(i>=3&&i<=4&&j>=3&&j<=4)continue;
      if(random()>.62)continue;
      const along=(random()-.5)*22,across=(random()-.5)*8;
      const px=axis==='x'?x+29+across:x+along,pz=axis==='z'?z+29+across:z+along;
      rotation.setFromAxisAngle(up,(axis==='x'?Math.PI/2:0)+(random()-.5)*.16);
      matrices.push(new THREE.Matrix4().compose(position.set(px,.004,pz),rotation,scale.set(1.1+random()*2.6,1,2+random()*5.5)));
    }
  }
  const count=matrices.length;
  districts.add(geometry,patch,matrices,Infinity,false,true);
  return count;
}

// Exposed soil beneath trees, with gently uneven rather than circular
// edges. They are flush with the park lawn and require no new collider.
export function addTreeSoil(districts,material,trees,y=.182){
  const shape=new THREE.Shape();
  for(let i=0;i<16;i++){
    const angle=i*Math.PI/8,r=1+Math.sin(i*2.3)*.13;
    const x=Math.cos(angle)*r,z=Math.sin(angle)*r;
    if(i)shape.lineTo(x,z);else shape.moveTo(x,z);
  }
  shape.closePath();
  const geometry=new THREE.ShapeGeometry(shape).rotateX(-Math.PI/2);
  const rotation=new THREE.Quaternion(),position=new THREE.Vector3(),scale=new THREE.Vector3(),up=new THREE.Vector3(0,1,0);
  const matrices=trees.map(({x,z},i)=>{
    const random=seedFor(i,23),radius=.8+random()*.55;
    return new THREE.Matrix4().compose(position.set(x,y,z),rotation.setFromAxisAngle(up,random()*Math.PI*2),scale.set(radius,1,radius));
  });
  districts.add(geometry,material,matrices,250,false,true);
}
