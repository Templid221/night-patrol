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

const states=new WeakMap(),personalDamageGeometry=new WeakMap();
const smooth=(low,high,value)=>THREE.MathUtils.smoothstep(value,low,high);
const localPoint=new THREE.Vector3(),originalPoint=new THREE.Vector3();
const vehicleMatrix=new THREE.Matrix4(),inverseMatrix=new THREE.Matrix4();
const normalGlass=/window|windshield|windscreen|(^|_)glass(es)?(\d|$|_)|rearglass|frame_black_glass/i;
const lightGlass=/light|lamp|mirror|optic/i;
const materialCache=new WeakMap();
let textures,overlayMaterials;

export function glassTextures(){
  if(textures)return textures;
  getDamageWorker();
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

// Rebuild the same area-weighted vertex normals as BufferGeometry, using
// contiguous attributes directly on the common GLB damage path. The generic
// implementation remains available for interleaved and normalized data.
function refreshDamageGeometry(geometry){
  const position=geometry.attributes.position;
  let normal=geometry.attributes.normal;
  if(position.isInterleavedBufferAttribute||position.normalized||position.itemSize!==3||
    normal&&(normal.isInterleavedBufferAttribute||normal.normalized||normal.itemSize!==3)||
    geometry.morphAttributes.position){
    geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();return;
  }
  if(!normal){normal=new THREE.BufferAttribute(new Float32Array(position.count*3),3);geometry.setAttribute('normal',normal);}
  const vertices=position.array,normals=normal.array,indices=geometry.index?.array;
  normals.fill(0);
  const count=indices?indices.length:position.count;
  for(let i=0;i+2<count;i+=3){
    const a=(indices?indices[i]:i)*3,b=(indices?indices[i+1]:i+1)*3,c=(indices?indices[i+2]:i+2)*3;
    const cbx=vertices[c]-vertices[b],cby=vertices[c+1]-vertices[b+1],cbz=vertices[c+2]-vertices[b+2];
    const abx=vertices[a]-vertices[b],aby=vertices[a+1]-vertices[b+1],abz=vertices[a+2]-vertices[b+2];
    const x=cby*abz-cbz*aby,y=cbz*abx-cbx*abz,z=cbx*aby-cby*abx;
    normals[a]+=x;normals[a+1]+=y;normals[a+2]+=z;
    normals[b]+=x;normals[b+1]+=y;normals[b+2]+=z;
    normals[c]+=x;normals[c+1]+=y;normals[c+2]+=z;
  }
  let minX=Infinity,minY=Infinity,minZ=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;
  for(let i=0;i<vertices.length;i+=3){
    const x=normals[i],y=normals[i+1],z=normals[i+2],inv=1/(Math.sqrt(x*x+y*y+z*z)||1);
    normals[i]=x*inv;normals[i+1]=y*inv;normals[i+2]=z*inv;
    const px=vertices[i],py=vertices[i+1],pz=vertices[i+2];
    minX=Math.min(minX,px);minY=Math.min(minY,py);minZ=Math.min(minZ,pz);
    maxX=Math.max(maxX,px);maxY=Math.max(maxY,py);maxZ=Math.max(maxZ,pz);
  }
  normal.needsUpdate=true;
  const box=geometry.boundingBox??=new THREE.Box3();
  box.min.set(minX,minY,minZ);box.max.set(maxX,maxY,maxZ);
  const sphere=geometry.boundingSphere??=new THREE.Sphere();
  box.getCenter(sphere.center);
  const center=sphere.center;
  let radiusSq=0;
  for(let i=0;i<vertices.length;i+=3){
    const dx=vertices[i]-center.x,dy=vertices[i+1]-center.y,dz=vertices[i+2]-center.z;
    radiusSq=Math.max(radiusSq,dx*dx+dy*dy+dz*dz);
  }
  sphere.radius=Math.sqrt(radiusSq);
}

// The dense personal-car models can take several milliseconds to dent
// on impact. Run the same vertex deformation and normal reconstruction on
// a dedicated worker, then publish the completed geometry together.
function projectDamageVertices(vertices,matrix){
  const projected=new Float64Array(vertices.length);
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<vertices.length;i+=3){
    const x=vertices[i],y=vertices[i+1],z=vertices[i+2];
    const w=1/(matrix[3]*x+matrix[7]*y+matrix[11]*z+matrix[15]);
    projected[i]=(matrix[0]*x+matrix[4]*y+matrix[8]*z+matrix[12])*w;
    projected[i+1]=(matrix[1]*x+matrix[5]*y+matrix[9]*z+matrix[13])*w;
    projected[i+2]=(matrix[2]*x+matrix[6]*y+matrix[10]*z+matrix[14])*w;
    for(let a=0;a<3;a++){
      min[a]=Math.min(min[a],projected[i+a]);max[a]=Math.max(max[a],projected[i+a]);
    }
  }
  return {vertices:projected,min,max};
}
function damageWorkerTask(job){
  const {positions,indices,matrix,inverse,half,height,front,rear,frontCorner,rearCorner,projectGlass}=job;
  const vertices=new Float32Array(positions);
  let changed=false;
  for(let i=0;i<vertices.length;i+=3){
    const ox=positions[i],oy=positions[i+1],oz=positions[i+2];
    const w=1/(matrix[3]*ox+matrix[7]*oy+matrix[11]*oz+matrix[15]);
    let x=(matrix[0]*ox+matrix[4]*oy+matrix[8]*oz+matrix[12])*w;
    let y=(matrix[1]*ox+matrix[5]*oy+matrix[9]*oz+matrix[13])*w;
    let z=(matrix[2]*ox+matrix[6]*oy+matrix[10]*oz+matrix[14])*w;
    const side=x>=0?1:-1,damage=side>0?front:rear,corner=side>0?frontCorner:rearCorner;
    const t=Math.max(0,Math.min(1,(Math.abs(x)/half-.31)/(.99-.31)));
    const weight=t*t*(3-2*t)*damage;
    if(weight<.005||y<height*.14)continue;
    const fold=.69+.31*Math.sin(z*5.2+corner*.7+y*3.1);
    x-=side*half*.31*weight*fold;
    y+=height*.14*weight*Math.sin(z*4.7+corner);
    z+=corner*height*.12*weight*Math.sin(y*4.5+z*2);
    const v=1/(inverse[3]*x+inverse[7]*y+inverse[11]*z+inverse[15]);
    vertices[i]=(inverse[0]*x+inverse[4]*y+inverse[8]*z+inverse[12])*v;
    vertices[i+1]=(inverse[1]*x+inverse[5]*y+inverse[9]*z+inverse[13])*v;
    vertices[i+2]=(inverse[2]*x+inverse[6]*y+inverse[10]*z+inverse[14])*v;
    changed=true;
  }
  const projection=projectGlass?projectDamageVertices(vertices,matrix):null;
  if(!changed)return projection?{projection}:null;
  const normals=new Float32Array(vertices.length),count=indices?indices.length:vertices.length/3;
  for(let i=0;i+2<count;i+=3){
    const a=(indices?indices[i]:i)*3,b=(indices?indices[i+1]:i+1)*3,c=(indices?indices[i+2]:i+2)*3;
    const cbx=vertices[c]-vertices[b],cby=vertices[c+1]-vertices[b+1],cbz=vertices[c+2]-vertices[b+2];
    const abx=vertices[a]-vertices[b],aby=vertices[a+1]-vertices[b+1],abz=vertices[a+2]-vertices[b+2];
    const x=cby*abz-cbz*aby,y=cbz*abx-cbx*abz,z=cbx*aby-cby*abx;
    normals[a]+=x;normals[a+1]+=y;normals[a+2]+=z;
    normals[b]+=x;normals[b+1]+=y;normals[b+2]+=z;
    normals[c]+=x;normals[c+1]+=y;normals[c+2]+=z;
  }
  const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<vertices.length;i+=3){
    const x=normals[i],y=normals[i+1],z=normals[i+2],scale=1/(Math.sqrt(x*x+y*y+z*z)||1);
    normals[i]=x*scale;normals[i+1]=y*scale;normals[i+2]=z*scale;
    for(let a=0;a<3;a++){min[a]=Math.min(min[a],vertices[i+a]);max[a]=Math.max(max[a],vertices[i+a]);}
  }
  const center=min.map((value,i)=>(value+max[i])*.5);
  let radiusSq=0;
  for(let i=0;i<vertices.length;i+=3){
    const dx=vertices[i]-center[0],dy=vertices[i+1]-center[1],dz=vertices[i+2]-center[2];
    radiusSq=Math.max(radiusSq,dx*dx+dy*dy+dz*dz);
  }
  return {vertices,normals,min,max,center,radius:Math.sqrt(radiusSq),projection};
}

const pendingDamage=new WeakMap(),workerRequests=new Map();
let damageWorker,workerUnavailable=false,damageRequestId=0;
function getDamageWorker(){
  if(damageWorker||workerUnavailable)return damageWorker;
  if(typeof Worker==='undefined'){workerUnavailable=true;return null;}
  try{
    const code=`${projectDamageVertices.toString()}
const deform=${damageWorkerTask.toString()};
      self.onmessage=({data})=>{
        try{
          const results=data.jobs.map(deform),transfer=[];
          for(const result of results)if(result){
            if(result.vertices)transfer.push(result.vertices.buffer,result.normals.buffer);
            if(result.projection)transfer.push(result.projection.vertices.buffer);
          }
          self.postMessage({id:data.id,results},transfer);
        }catch(error){self.postMessage({id:data.id,error:String(error)});}
      };`;
    const url=URL.createObjectURL(new Blob([code],{type:'text/javascript'}));
    damageWorker=new Worker(url);URL.revokeObjectURL(url);
    damageWorker.onmessage=({data})=>{
      const request=workerRequests.get(data.id);workerRequests.delete(data.id);
      if(request){request.results=data.results;request.failed=Boolean(data.error);request.ready=true;}
    };
    damageWorker.onerror=()=>{
      workerUnavailable=true;damageWorker.terminate();damageWorker=null;
      for(const request of workerRequests.values()){request.failed=true;request.ready=true;}
      workerRequests.clear();
    };
  }catch{workerUnavailable=true;}
  return damageWorker;
}

function scheduleDamage(root,car,signature,front,rear,frontCorner,rearCorner,glassTier){
  if(workerUnavailable)return null;
  let request=pendingDamage.get(root);
  if(request){
    if(!request.ready)return request;
    if(request.signature===signature)return request;
    pendingDamage.delete(root);
  }
  const previous=states.get(root),sources=new Map();
  if(previous)for(const entry of previous.records)if(entry.geometry)sources.set(entry.mesh,entry.geometry);
  root.updateMatrixWorld(true);
  const inverse=root.matrixWorld.clone().invert(),matrix=new THREE.Matrix4(),localInverse=new THREE.Matrix4();
  const jobs=[],meshes=[];
  let vertices=0;
  root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||mesh.name==='cracked-window'||insideWheel(mesh,root))return;
    const geometry=sources.get(mesh)||mesh.geometry,position=geometry.attributes.position,normal=geometry.attributes.normal;
    if(!position||position.itemSize!==3||position.normalized||position.isInterleavedBufferAttribute||
      !(position.array instanceof Float32Array)||normal&&(normal.itemSize!==3||normal.normalized||normal.isInterleavedBufferAttribute||
        !(normal.array instanceof Float32Array))||geometry.morphAttributes.position)return;
    matrix.multiplyMatrices(inverse,mesh.matrixWorld);
    if(!geometry.boundingBox)geometry.computeBoundingBox();
    const bounds=geometry.boundingBox.clone().applyMatrix4(matrix);
    if(!glassTier&&!((front&&bounds.max.x>car.halfW*.31)||(rear&&bounds.min.x<-car.halfW*.31)))return;
    localInverse.copy(matrix).invert();
    jobs.push({positions:position.array,indices:geometry.index?.array,matrix:matrix.toArray(),inverse:localInverse.toArray(),
      half:car.halfW,height:car.height,front,rear,frontCorner,rearCorner,projectGlass:Boolean(glassTier)});
    meshes.push(mesh);vertices+=position.count;
  });
  if(vertices<(car.owner?12000:2500))return null;
  const worker=getDamageWorker();
  if(!worker)return null;
  const id=++damageRequestId;
  request={id,signature,meshes,ready:false,results:null,failed:false};
  pendingDamage.set(root,request);workerRequests.set(id,request);
  try{worker.postMessage({id,jobs});}
  catch{workerRequests.delete(id);pendingDamage.delete(root);return null;}
  return request;
}

// Personal models stay resident for the whole session. Allocate their
// damage variants during model loading and keep the buffers across hits.
export function preparePersonalDamage(root){
  root.traverse(mesh=>{
    if(!mesh.isMesh||mesh.isInstancedMesh||mesh.isSkinnedMesh||insideWheel(mesh,root))return;
    const source=mesh.geometry,position=source.attributes.position;
    if(!position||position.normalized||position.isInterleavedBufferAttribute||source.morphAttributes.position)return;
    const cached=personalDamageGeometry.get(mesh);
    if(cached?.source===source)return;
    if(cached)cached.clone.dispose();
    personalDamageGeometry.set(mesh,{source,clone:source.clone()});
  });
}

function installWorkerGeometry(mesh,geometry,result,keepCache){
  let cached=keepCache?personalDamageGeometry.get(mesh):null;
  if(cached?.source!==geometry){
    if(cached)cached.clone.dispose();
    cached={source:geometry,clone:geometry.clone()};
    if(keepCache)personalDamageGeometry.set(mesh,cached);
  }
  const clone=cached.clone;
  clone.attributes.position.array.set(result.vertices);clone.attributes.position.needsUpdate=true;
  if(clone.attributes.normal)clone.attributes.normal.array.set(result.normals);
  else clone.setAttribute('normal',new THREE.BufferAttribute(result.normals,3));
  clone.attributes.normal.needsUpdate=true;
  clone.boundingBox=new THREE.Box3(new THREE.Vector3(...result.min),new THREE.Vector3(...result.max));
  clone.boundingSphere=new THREE.Sphere(new THREE.Vector3(...result.center),result.radius);
  return clone;
}

export function restoreVehicleVisual(root){
  pendingDamage.delete(root);
  const state=states.get(root);
  if(!state)return;
  if(state.sockets)for(const [socket,original] of state.sockets)socket.copy(original);
  for(const entry of state.records){
    if(entry.geometry){
      if(personalDamageGeometry.get(entry.mesh)?.clone!==entry.mesh.geometry)entry.mesh.geometry.dispose();
      entry.mesh.geometry=entry.geometry;
    }
    if(entry.material)entry.mesh.material=entry.material;
    if(entry.instances){entry.mesh.instanceMatrix=entry.instances;entry.instances.needsUpdate=true;}
  }
  for(const patch of state.patches){root.remove(patch);patch.geometry.dispose();}
  states.delete(root);
}

// Project the glass grid in vehicle space. Visit each triangle once per
// window, testing only the rays inside its projected bounds. The ordinary
// Three raycaster handles instanced, skinned and multi-material surfaces.
function sampleGlass(root,meshes,rays,axis,cols,rows,min,max,low,high,far,cache=new Map()){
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
    let projected=cache.get(mesh);
    if(!projected){
      transform.multiplyMatrices(inverse,mesh.matrixWorld);
      const {index,drawRange,attributes}=geometry,pos=attributes.position;
      const end=Math.min(index?index.count:pos.count,drawRange.start+drawRange.count);
      const reverse=(material.side===THREE.BackSide)!==(transform.determinant()<0);
      const single=material.side!==THREE.DoubleSide;
      // One indexed vertex can belong to several triangles, and a severe
      // crash projects three window patches. Transform it once per damage
      // update and retain exact double-precision vehicle-space coordinates.
      const vertices=new Float64Array(pos.count*3),bounds=new THREE.Box3();
      for(let i=0;i<pos.count;i++){
        a.fromBufferAttribute(pos,i).applyMatrix4(transform);
        a.toArray(vertices,i*3);bounds.expandByPoint(a);
      }
      projected={vertices,bounds,index,drawRange,end,reverse,single};
      cache.set(mesh,projected);
    }
    const {vertices,bounds,index,drawRange,end,reverse,single}=projected;
    if(bounds.max.y<low-1e-6||bounds.min.y>high+1e-6||bounds.max[u]<min-1e-6||bounds.min[u]>max+1e-6)continue;
    const indices=index?.array;
    for(let n=drawRange.start;n+2<end;n+=3){
      a.fromArray(vertices,(indices?indices[n]:n)*3);
      b.fromArray(vertices,(indices?indices[n+1]:n+1)*3);
      c.fromArray(vertices,(indices?indices[n+2]:n+2)*3);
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
function windowPatch(root,meshes,car,axis,side,severe,commercial,cache){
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
  const points=sampleGlass(root,meshes,rays,axis,cols,rows,min,max,h*bottom,h*top,far,cache);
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
  const request=scheduleDamage(root,car,signature,front,rear,frontCorner,rearCorner,glassTier);
  if(request&&!request.ready)return;
  const prepared=request&&!request.failed&&request.signature===signature?
    new Map(request.meshes.map((mesh,i)=>[mesh,request.results[i]])):null;
  restoreVehicleVisual(root);
  if(prepared)root.userData.damageWorkerUpdates=(root.userData.damageWorkerUpdates||0)+1;
  const state={signature,records:[],patches:[]};
  states.set(root,state);
  // Only the personal model owns its sockets. Move them with the same
  // deformation as the fenders, once the worker's mesh is actually ready.
  if(car.owner==='joker'&&car.lampLayout){
    state.sockets=[];
    for(const kind of ['head','signalFront','tail','signalRear','reverse']){
      for(const socket of car.lampLayout[kind]){
        state.sockets.push([socket,socket.clone()]);
        deformation(socket,car.halfW,car.height,front,rear,frontCorner,rearCorner);
      }
    }
  }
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
      if(prepared?.has(mesh)){
        const result=prepared.get(mesh);
        if(result?.vertices){record.geometry=geometry;mesh.geometry=installWorkerGeometry(mesh,geometry,result,Boolean(car.owner));}
        if(record.geometry||record.material)state.records.push(record);
        continue;
      }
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
          v.needsUpdate=true;refreshDamageGeometry(clone);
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
    const cache=new Map();
    if(prepared)for(const [mesh,result] of prepared){
      const projection=result?.projection,{geometry,material}=mesh;
      if(!projection||Array.isArray(material)||mesh.isInstancedMesh||mesh.isSkinnedMesh||
        geometry.morphAttributes.position||!(mesh.layers.mask&1))continue;
      const {index,drawRange,attributes}=geometry;
      vehicleMatrix.multiplyMatrices(rootInverse,mesh.matrixWorld);
      cache.set(mesh,{
        vertices:projection.vertices,
        bounds:new THREE.Box3(new THREE.Vector3(...projection.min),new THREE.Vector3(...projection.max)),
        index,drawRange,end:Math.min(index?index.count:attributes.position.count,drawRange.start+drawRange.count),
        reverse:(material.side===THREE.BackSide)!==(vehicleMatrix.determinant()<0),
        single:material.side!==THREE.DoubleSide
      });
    }
    for(const [axis,side] of [['x',sign],['z',1],['z',-1]].slice(0,glassTier===2?3:2)){
      const patch=windowPatch(root,meshes,car,axis,side,glassTier===2,commercial,cache);
      if(patch)state.patches.push(patch);
    }
  }
}
