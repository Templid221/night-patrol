// Damage is stored on the car, while its detailed rendering can move between
// pooled views. Never mutate shared source geometry or source materials.
export function recordDamage(car,direction,amount,corner){
  const zones=car.damageZones||(car.damageZones={front:0,rear:0,corner:1});
  const zone=direction<0?'rear':'front';
  zones[zone]=Math.min(100,zones[zone]+amount);
  zones.corner=corner;zones[zone+'Corner']=corner;
}
export function clearDamage(car){
  car.damage=0;car.damageZones=null;car.smokeTimer=0;car.onFire=false;car.fireIntensity=0;
}

const states=new WeakMap();
const smooth=(low,high,value)=>THREE.MathUtils.smoothstep(value,low,high);
const localPoint=new THREE.Vector3(),originalPoint=new THREE.Vector3();
const vehicleMatrix=new THREE.Matrix4(),inverseMatrix=new THREE.Matrix4();
const normalGlass=/window|windshield|windscreen|(^|_)glass(es)?(\d|$|_)|rearglass|frame_black_glass/i;
const lightGlass=/light|lamp|mirror|optic/i;
const materialCache=new WeakMap();
let textures,overlayMaterials;

export function glassTextures(){
  if(textures)return textures;
  function draw(severe,overlay){
    const canvas=document.createElement('canvas');canvas.width=canvas.height=256;
    const ctx=canvas.getContext('2d');
    if(!overlay){
      const gradient=ctx.createLinearGradient(0,0,256,256);
      gradient.addColorStop(0,'#45576a');gradient.addColorStop(.45,'#161f2d');gradient.addColorStop(1,'#344758');
      ctx.fillStyle=gradient;ctx.fillRect(0,0,256,256);
    }
    const x=severe?118:110,y=severe?130:116;
    const ends=[];
    for(let i=0;i<12;i++){
      const angle=i*Math.PI/6+Math.sin(i*4)*.13;
      ends.push([x+Math.cos(angle)*145,y+Math.sin(angle)*145]);
    }
    if(severe){
      ctx.beginPath();
      for(let i=0;i<12;i++){
        const angle=i*Math.PI/6,r=45+Math.sin(i*7)*17;
        const px=x+Math.cos(angle)*r,py=y+Math.sin(angle)*r;
        if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
      ctx.closePath();ctx.fillStyle='#080d14';ctx.fill();
      ctx.strokeStyle='#a4c1d1';ctx.lineWidth=2.5;ctx.stroke();
    }
    for(let i=0;i<ends.length;i++){
      const [ex,ey]=ends[i],angle=Math.atan2(ey-y,ex-x);
      const bx=x+(ex-x)*.33,by=y+(ey-y)*.33;
      ctx.beginPath();ctx.moveTo(x,y);
      ctx.lineTo(bx+Math.sin(angle)*7,by-Math.cos(angle)*7);
      ctx.lineTo(x+(ex-x)*.68,y+(ey-y)*.68);
      ctx.lineTo(ex,ey);ctx.strokeStyle='rgba(211,234,244,.91)';ctx.lineWidth=1.6;ctx.stroke();
      ctx.beginPath();ctx.moveTo(bx,by);
      ctx.lineTo(bx+Math.cos(angle+.6)*38,by+Math.sin(angle+.6)*38);
      ctx.strokeStyle='rgba(193,215,228,.6)';ctx.lineWidth=.9;ctx.stroke();
    }
    for(const size of [22,39,65]){
      ctx.beginPath();
      for(let i=0;i<=12;i++){
        const a=i*Math.PI/6,r=size*(1+.16*Math.cos(i*5));
        const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r;
        if(i===0)ctx.moveTo(px,py);else ctx.lineTo(px,py);
      }
      ctx.strokeStyle='rgba(192,221,231,.75)';ctx.lineWidth=1;ctx.stroke();
    }
    const texture=new THREE.CanvasTexture(canvas);texture.encoding=THREE.sRGBEncoding;
    return texture;
  }
  textures=[draw(false,false),draw(true,false),draw(false,true),draw(true,true)];
  overlayMaterials=[2,3].map(i=>new THREE.MeshBasicMaterial({map:textures[i],transparent:true,
    depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3}));
  return textures;
}
function crackedMaterial(original,severe){
  const old=materialCache.get(original)||[];
  const i=severe?1:0;
  if(!old[i]){
    const material=original.clone();
    material.map=glassTextures()[i];
    if(material.color)material.color.setHex(0xffffff);
    if(material.emissive)material.emissive.setHex(0x172330);
    material.emissiveIntensity=.45;
    material.transparent=false;material.opacity=1;material.alphaTest=0;
    if('transmission' in material)material.transmission=0;
    if('roughness' in material)material.roughness=.38;
    if('metalness' in material)material.metalness=.12;
    material.needsUpdate=true;old[i]=material;materialCache.set(original,old);
  }
  return old[i];
}
function insideWheel(mesh,root){
  for(let node=mesh;node&&node!==root;node=node.parent)
    if(node.name==='rolling' || node.name==='tyre')return true;
  return false;
}
function deformation(point,half,h,front,rear,frontCorner,rearCorner){
  const side=point.x>=0?1:-1,damage=side>0?front:rear;
  const corner=side>0?frontCorner:rearCorner;
  const weight=smooth(.31,.99,Math.abs(point.x)/half)*damage;
  if(weight<.005 || point.y<h*.14)return false;
  const fold=.69+.31*Math.sin(point.z*5.2+corner*.7+point.y*3.1);
  point.x-=side*half*.31*weight*fold;
  point.y+=h*.14*weight*Math.sin(point.z*4.7+corner);
  point.z+=corner*h*.12*weight*Math.sin(point.y*4.5+point.z*2);
  return true;
}

export function restoreVehicleVisual(root){
  const state=states.get(root);
  if(!state)return;
  for(const entry of state.records){
    if(entry.geometry){entry.mesh.geometry.dispose();entry.mesh.geometry=entry.geometry;}
    if(entry.material)entry.mesh.material=entry.material;
    if(entry.instances){entry.mesh.instanceMatrix=entry.instances;entry.instances.needsUpdate=true;}
  }
  for(const patch of state.patches){root.remove(patch);patch.geometry.dispose();}
  states.delete(root);
}

// Project the glass grid in vehicle space. Visit each triangle once per
// window, testing only the rays inside its projected bounds. The ordinary
// Three raycaster handles instanced, skinned and multi-material surfaces.
function sampleGlass(root,meshes,rays,axis,cols,rows,min,max,low,high,far){
  const hits=new Array(rays.length).fill(null),fallback=[];
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),hit=new THREE.Vector3();
  const u=axis==='x'?'z':'x',sx=cols/(max-min),sy=rows/(high-low);
  const inverse=root.matrixWorld.clone().invert(),transform=new THREE.Matrix4();
  const distance=new Float64Array(rays.length).fill(far);
  for(const mesh of meshes){
    const {material,geometry}=mesh;
    if(mesh.isInstancedMesh||mesh.isSkinnedMesh||Array.isArray(material)||geometry.morphAttributes.position){
      fallback.push(mesh);continue;
    }
    if(!(mesh.layers.mask&1))continue;
    transform.multiplyMatrices(inverse,mesh.matrixWorld);
    const {index,drawRange,attributes}=geometry,pos=attributes.position;
    const end=Math.min(index?index.count:pos.count,drawRange.start+drawRange.count);
    const reverse=(material.side===THREE.BackSide)!==(transform.determinant()<0);
    const single=material.side!==THREE.DoubleSide;
    for(let n=drawRange.start;n+2<end;n+=3){
      a.fromBufferAttribute(pos,index?index.getX(n):n).applyMatrix4(transform);
      b.fromBufferAttribute(pos,index?index.getX(n+1):n+1).applyMatrix4(transform);
      c.fromBufferAttribute(pos,index?index.getX(n+2):n+2).applyMatrix4(transform);
      const y0=Math.max(0,Math.ceil((Math.min(a.y,b.y,c.y)-low)*sy-1e-6));
      const y1=Math.min(rows,Math.floor((Math.max(a.y,b.y,c.y)-low)*sy+1e-6));
      if(y0>y1)continue;
      const x0=Math.max(0,Math.ceil((Math.min(a[u],b[u],c[u])-min)*sx-1e-6));
      const x1=Math.min(cols,Math.floor((Math.max(a[u],b[u],c[u])-min)*sx+1e-6));
      for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
        const k=j*(cols+1)+i,ray=rays[k];
        if(!ray.intersectTriangle(reverse?c:a,b,reverse?a:c,single,hit))continue;
        const d=Math.abs(hit[axis]-ray.origin[axis]);
        if(d<=distance[k]){distance[k]=d;hits[k]=hit.clone();}
      }
    }
  }
  if(fallback.length){
    const caster=new THREE.Raycaster();
    rays.forEach((ray,k)=>{
      caster.ray.copy(ray).applyMatrix4(root.matrixWorld);
      caster.far=distance[k];
      const first=caster.intersectObjects(fallback,false)[0];
      if(first)hits[k]=first.point.applyMatrix4(inverse);
    });
  }
  return hits;
}

// The traffic pack bakes its windows into an atlas. Project a cracked-glass
// patch onto the existing body surface instead of swapping its entire texture.
function windowPatch(root,meshes,car,axis,side,severe,commercial){
  const h=car.height,half=car.halfW,w=car.halfD;
  const special=car.model==='Jokermobile';
  const top=special?.46:commercial?.88:.88,bottom=special?.25:commercial?.60:.57;
  let min,max;
  if(axis==='z'){
    min=commercial?half*.31:-half*.53;
    max=commercial?half*.84:half*.30;
  }else{min=-w*.65;max=w*.65;}
  const cols=7,rows=5,rays=[],uv=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
    const u=i/cols,v=j/rows,a=min+(max-min)*u,y=h*(bottom+(top-bottom)*v);
    const ray=new THREE.Ray();
    if(axis==='z'){ray.origin.set(a,y,side*(w+.7));ray.direction.set(0,0,-side);}
    else{ray.origin.set(side*(half+.7),y,a);ray.direction.set(-side,0,0);}
    rays.push(ray);uv.push(u,v);
  }
  const far=axis==='z'?w*1.2+1:half*1.4+1;
  const points=sampleGlass(root,meshes,rays,axis,cols,rows,min,max,h*bottom,h*top,far);
  const valid=points.map(Boolean);
  for(let k=0;k<points.length;k++){
    if(valid[k])points[k][axis]+=side*.018;
    else points[k]=new THREE.Vector3();
  }
  const indices=[];
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
    const a=j*(cols+1)+i,b=a+1,c=a+cols+1,d=c+1;
    if([a,b,c,d].every(k=>valid[k]) && points[a].distanceTo(points[d])<h*.65+half*.22){
      indices.push(a,b,c,b,d,c);
    }
  }
  if(!indices.length)return null;
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points.flatMap(p=>p.toArray()),3));
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
  glassTextures();
  const patch=new THREE.Mesh(geometry,overlayMaterials[severe?1:0]);
  patch.renderOrder=3;patch.name='cracked-window';root.add(patch);
  return patch;
}

export function applyVehicleDamage(root,car){
  const damage=car.damage||0;
  if(!damage){restoreVehicleVisual(root);return;}
  const zones=car.damageZones||{front:damage,rear:0,corner:1};
  const front=Math.min(1,Math.ceil(zones.front/8)*.08),rear=Math.min(1,Math.ceil(zones.rear/8)*.08);
  const glassTier=damage>=65?2:damage>=28?1:0;
  const frontCorner=zones.frontCorner??zones.corner, rearCorner=zones.rearCorner??zones.corner;
  const signature=[front,rear,frontCorner,rearCorner,glassTier,car.model].join(':');
  if(states.get(root)?.signature===signature)return;
  restoreVehicleVisual(root);
  const state={signature,records:[],patches:[]};
  states.set(root,state);
  root.updateMatrixWorld(true);
  const rootInverse=root.matrixWorld.clone().invert(),meshes=[];
  root.traverse(mesh=>{if(mesh.isMesh && !insideWheel(mesh,root))meshes.push(mesh);});
  let glassCount=0;
  for(const mesh of meshes){
    const record={mesh},material=mesh.material;
    const glass=glassTier && !Array.isArray(material) && normalGlass.test(material.name||'') && !lightGlass.test(material.name||'');
    if(glass){record.material=material;mesh.material=crackedMaterial(material,glassTier===2);glassCount++;}
    vehicleMatrix.multiplyMatrices(rootInverse,mesh.matrixWorld);
    inverseMatrix.copy(vehicleMatrix).invert();
    if(mesh.isInstancedMesh){
      let changed=false;
      const old=mesh.instanceMatrix,matrix=new THREE.Matrix4();
      const copy=old.clone();
      for(let i=0;i<mesh.count;i++){
        mesh.getMatrixAt(i,matrix);
        localPoint.setFromMatrixPosition(matrix).applyMatrix4(vehicleMatrix);
        if(!deformation(localPoint,car.halfW,car.height,front,rear,frontCorner,rearCorner))continue;
        localPoint.applyMatrix4(inverseMatrix);
        matrix.setPosition(localPoint);matrix.toArray(copy.array,i*16);changed=true;
      }
      if(changed){record.instances=old;mesh.instanceMatrix=copy;copy.needsUpdate=true;}
    }else{
      const geometry=mesh.geometry,positions=geometry.attributes.position;
      if(!positions)continue;
      if(!geometry.boundingBox)geometry.computeBoundingBox();
      const bounds=geometry.boundingBox.clone().applyMatrix4(vehicleMatrix);
      if((front && bounds.max.x>car.halfW*.31)||(rear && bounds.min.x<-car.halfW*.31)){
        const clone=geometry.clone(),v=clone.attributes.position;
        let changed=false;
        for(let i=0;i<v.count;i++){
          originalPoint.fromBufferAttribute(positions,i);
          localPoint.copy(originalPoint).applyMatrix4(vehicleMatrix);
          if(!deformation(localPoint,car.halfW,car.height,front,rear,frontCorner,rearCorner))continue;
          localPoint.applyMatrix4(inverseMatrix);v.setXYZ(i,localPoint.x,localPoint.y,localPoint.z);changed=true;
        }
        if(changed){
          v.needsUpdate=true;clone.computeVertexNormals();clone.computeBoundingBox();clone.computeBoundingSphere();
          record.geometry=geometry;mesh.geometry=clone;
        }else clone.dispose();
      }
    }
    if(record.geometry||record.material||record.instances)state.records.push(record);
  }
  if(glassTier && (!glassCount || glassTier===2)){
    const commercial=/bus|truck|engine|road service|van/i.test(car.model);
    root.updateMatrixWorld(true);
    const sign=rear>front?-1:1;
    for(const [axis,side] of [['x',sign],['z',1],['z',-1]].slice(0,glassTier===2?3:2)){
      const patch=windowPatch(root,meshes,car,axis,side,glassTier===2,commercial);
      if(patch)state.patches.push(patch);
    }
  }
}
