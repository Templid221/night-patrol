import {lampLayout,prepareDiabloLamps,updateDiabloLamps} from './vehicleLampLayout.js';
import {applyVehicleDamage,restoreVehicleVisual,clearDamage,preparePersonalDamage} from './vehicleDamage.js?v=117';
import {prepareTrafficPaint,applyTrafficPaint,disposeTrafficPaint,instancedTrafficMaterial} from './trafficPaint.js?v=106';
import {installParkingDoor,poseParkingDoor} from './parkingDoor.js';
// Normalize the different authoring axes once. All driving uses local +X.
const loader=new THREE.GLTFLoader();
const load=url=>loader.loadAsync(url).then(g=>g.scene);
const box=o=>new THREE.Box3().setFromObject(o);
const center=o=>box(o).getCenter(new THREE.Vector3());
const size=o=>box(o).getSize(new THREE.Vector3());
export function normalized(source,yaw,length,width=Infinity){
  const root=new THREE.Group(),pivot=new THREE.Group();
  root.add(pivot);pivot.add(source);pivot.rotation.y=yaw;
  const dims=size(root);
  pivot.scale.setScalar(Math.min(length/dims.x,width/dims.z));
  const bounds=box(root);
  bounds.getCenter(pivot.position).negate();pivot.position.y=-bounds.min.y;
  return root;
}

// The standalone exports bake the tyres into the chassis. Separate
// triangles around each axle in vehicle coordinates, sharing vertex buffers.
function axles(root,locations,wheelMaterials,tireMaterial){
  const L=size(root).x,half=size(root).z/2;
  const hubs=locations.map(([x,r])=>{
    const hub=new THREE.Group();hub.name='rolling';
    hub.position.set(x*L,r*L,0);return hub;
  });
  const meshes=[];
  root.updateMatrixWorld(true);
  root.traverse(m=>{if(m.isMesh)meshes.push(m);});
  // Refine the hub axes from the exported tyre vertices when the
  // asset exposes a dedicated tyre material. This avoids eccentric rotation.
  if(tireMaterial){
    const bounds=hubs.map(()=>new THREE.Box3());
    const p=new THREE.Vector3();
    for(const m of meshes){
      if(!tireMaterial.test(m.material.name))continue;
      const v=m.geometry.attributes.position;
      for(let i=0;i<v.count;i++){
        p.fromBufferAttribute(v,i).applyMatrix4(m.matrixWorld);
        const axle=p.x>=0?0:1;
        bounds[axle].expandByPoint(p);
      }
    }
    bounds.forEach((b,i)=>{
      if(b.isEmpty())return;
      if(b.max.x-b.min.x>1.3 || b.max.y-b.min.y>1.2 || b.max.y-b.min.y<0.2)return;
      const center=b.getCenter(new THREE.Vector3());
      hubs[i].position.set(center.x,center.y,0);
      hubs[i].userData.radius=(b.max.y-b.min.y)/2;
    });
  }
  for(const m of meshes){
    if(wheelMaterials && (!wheelMaterials.test(m.material.name) || /support|calip/i.test(m.material.name)))continue;
    const g=m.geometry.clone().applyMatrix4(m.matrixWorld),v=g.attributes.position;
    const groups=[[],[],[]],p=new THREE.Vector3(),q=new THREE.Vector3();
    for(let i=0;i<(g.index?.count??v.count);i+=3){
      const a=g.index?g.index.getX(i):i,b=g.index?g.index.getX(i+1):i+1,c=g.index?g.index.getX(i+2):i+2;
      p.fromBufferAttribute(v,a).add(q.fromBufferAttribute(v,b)).add(q.fromBufferAttribute(v,c)).multiplyScalar(1/3);
      let slot=0;
      if(Math.abs(p.z)>half*0.55)for(let k=0;k<2;k++){
        const h=hubs[k].position;
        const radius=hubs[k].userData.radius||h.y;
        if((p.x-h.x)**2+(p.y-h.y)**2<(radius*1.10)**2)slot=k+1;
      }
      groups[slot].push(a,b,c);
    }
    m.parent.remove(m);
    groups.forEach((indices,i)=>{
      if(!indices.length)return;
      const part=new THREE.BufferGeometry();
      for(const [name,attr] of Object.entries(g.attributes))part.setAttribute(name,attr);
      part.setIndex(indices);
      part.boundingBox=new THREE.Box3();
      for(const index of indices)part.boundingBox.expandByPoint(p.fromBufferAttribute(v,index));
      const mesh=new THREE.Mesh(part,m.material);
      if(i){mesh.position.copy(hubs[i-1].position).negate();hubs[i-1].add(mesh);}
      else root.add(mesh);
    });
  }
  root.add(...hubs);
  return root;
}
const definitions={
  armor:[-Math.PI/2,5.8,2.92,[[0.24,0.082],[-0.33,0.082]]],
  haha:[Math.PI,5.85,2.97,[[0.297,0.058],[-0.18,0.058]]],
  mini:[Math.PI/2,4.44,2.08,[[0.30,0.085],[-0.34,0.085]]],
  e55:[Math.PI/2,4.72,2.05,[[0.31,0.071],[-0.27,0.071]]],
  diablo:[Math.PI/2,4.47,2.10,[[0.292,0.0693],[-0.306,0.0735]]]
};
const wheelMaterials={
  mini:/misc_f_wheels_s|rim_|wheel_Carbon|MINI_GP_Lables2/i,
  e55:/wheel_paint|brake_discs|Material #32|Material #48|blacklugnutds/i,
  diablo:/Wheel1A|^Disk$|^material$/i,
  armor:/tyre/i
};
const tires={
  mini:/Wheel_tyre/i,
  e55:/wheel_paint|Material #32|Material #48/i,
  diablo:/Wheel1A/i,
  armor:/tyre/i
};
const cache=new Map();
function standalone(key){
  if(!cache.has(key)){
    const [yaw,l,w,hubs]=definitions[key];
    cache.set(key,load('assets/fleet/'+key+'.glb').then(src=>axles(normalized(src,yaw,l,w),hubs,wheelMaterials[key],tires[key])));
  }
  return cache.get(key);
}
export function spin(root,distance,absolute=false){
  if(!root.rolling){
    const hubs=[];
    root.traverse(m=>{if(m.name==='rolling')hubs.push(m);});
    // Keep Object3D references out of serializable userData.
    root.rolling=hubs;
  }
  for(const h of root.rolling||[]){
    const radius=h.userData.radius||Math.max(0.16,h.position.y);
    const rotation=distance/radius;
    h.rotation.z=((absolute?0:h.rotation.z)-rotation)%(2*Math.PI);
  }
}
// The HAHA car's fins reach 2.62 m. Height-based rays pass above its
// fenders. These sockets are measured on the normalized, stationary body
// of assets/fleet/haha.glb, independently of the wheel rotation and pose.
function jokerLampLayout(){
  const pair=(x,y,z)=>[-z,z].map(side=>new THREE.Vector3(x,y,side));
  return {
    length:5.85,width:2.123,height:2.622,
    head:pair(2.48,.48,.8),tail:pair(-1.92,.48,.8),
    signalFront:pair(2.31,.60,.8),signalRear:pair(-1.78,.60,.8),
    reverse:pair(-2.03,.48,.4)
  };
}
export function personalCars(scene,batmobile){
  const mesh=new THREE.Group();mesh.position.set(8,0,22.65);scene.add(mesh);
  const joker={mesh,model:'Jokermobile',owner:'joker',halfW:2.97,halfD:1.5,height:2.65};
  for(const car of [batmobile,joker]){
    car.ready=standalone(car===joker?'haha':'armor').then(model=>{
      const lamps=car===joker?jokerLampLayout():lampLayout(model);
      restoreVehicleVisual(car.mesh);car.mesh.clear();car.mesh.add(model);delete car.mesh.rolling;preparePersonalDamage(car.mesh);
      car.lampLayout=lamps;car.halfW=lamps.length/2;car.halfD=lamps.width/2;car.height=lamps.height;
      return true;
    }).catch(e=>{console.error(e);return false;});
  }
  return joker;
}

const names=['Cubara','Liga','Sedan','Terra','Post Van','Road Service','City Bus','Garbage Truck','Mini JCW F56','Mercedes-Benz W211 E55','Lamborghini Diablo SV'];
const bodies=['BodyCubara','BodyLiga','SedanBody','Terra','BodyPost_Van_Low','BodyRdServTruck','BodyCityBus','BodyGarbageTruck'];
// Length, width and overall height in city metres. Preserve the proportions
// of each source mesh, including commercial vehicles.
const dimensions=[
  [4.35,1.85,1.35],[4.65,2.05,1.4],[4.55,1.95,1.5],[4.95,2.18,1.9],
  [5.35,2.2,2.2],[5.65,2.25,2.55],[10.5,2.65,3.05],[8.1,2.6,3.2],
  [4.44,2.08,1.48],[4.72,2.05,1.42],[4.47,2.1,1.12]
];
function applyDimensions(car){
  const bounds=dimensions[car.variant];
  if(car.dimensions===bounds)return;
  car.dimensions=bounds;
  car.halfW=bounds[0]/2;car.halfD=bounds[1]/2;car.height=bounds[2];
}
async function trafficPack(){
  const src=await load('traffic_ai_vehicles_lowpoly.glb');
  src.updateMatrixWorld(true);
  const wheels=[];
  src.traverse(o=>{if(!o.isMesh && /^Graphic/.test(o.name))wheels.push([o,center(o)]);});
  return [...bodies,"BodyAmbulance"].map((name,index)=>{
    const body=src.getObjectByName(name),bounds=box(body),group=new THREE.Group();
    group.attach(body);
    for(const [wheel,p] of wheels){
      if(p.x<bounds.min.x||p.x>bounds.max.x||p.z<bounds.min.z||p.z>bounds.max.z)continue;
      const hub=new THREE.Group();hub.position.copy(p);group.add(hub);hub.attach(wheel);hub.name='rolling';
    }
    const [length,width]=index===bodies.length?[6.7,2.55]:dimensions[index];
    const root=normalized(group,Math.PI/2,length,width);
    // Move pivots to vehicle space for a shared Z-axis spin.
    root.updateMatrixWorld(true);
    for(const hub of [...group.children])if(hub.name==='rolling'){
      const pivot=new THREE.Group();pivot.name='rolling';hub.name='tyre';
      const wheelBounds=box(hub);
      pivot.position.copy(wheelBounds.getCenter(new THREE.Vector3()));
      pivot.userData.radius=(wheelBounds.max.y-wheelBounds.min.y)/2;
      root.add(pivot);root.updateMatrixWorld(true);pivot.attach(hub);
    }
    return root;
  });
}

let packPromise;
function sharedTrafficPack(){return packPromise||(packPromise=trafficPack());}
export async function roadServiceModel(){return (await sharedTrafficPack())[5].clone();}
export async function ambulanceModel(){return (await sharedTrafficPack())[bodies.length].clone();}

// Healthy traffic shares the original meshes, atlases and wheel/door
// animation. Each source mesh has one draw call across all visible cars of
// that type; damaged cars continue to use their individually deformed model.
function createTrafficInstances(scene,prototype,capacity=128){
  const pose=prototype.clone(),parts=[],materials=new Map(),color=new THREE.Color();
  let compatible=true;
  pose.updateMatrixWorld(true);
  pose.traverseVisible(node=>{
    if(node.isMesh&&(node.isSkinnedMesh||node.isInstancedMesh||Array.isArray(node.material)||
      node.material.transparent||node.matrixWorld.determinant()<=0))compatible=false;
  });
  if(!compatible)return null;
  const group=new THREE.Group();group.name='Traffic instances';group.matrixAutoUpdate=false;group.userData.worldSpaceBatch=true;
  pose.traverseVisible(node=>{
    if(!node.isMesh)return;
    let material=null;
    let inWheel=false;
    for(let p=node;p&&p!==pose;p=p.parent)if(p.name==='rolling')inWheel=true;
    if(!inWheel){
      if(!materials.has(node.material))materials.set(node.material,instancedTrafficMaterial(node.material));
      material=materials.get(node.material);
    }
    const mesh=new THREE.InstancedMesh(node.geometry,material||node.material,capacity);
    mesh.castShadow=node.castShadow;mesh.receiveShadow=node.receiveShadow;
    mesh.frustumCulled=false;mesh.matrixAutoUpdate=false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if(material)mesh.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(THREE.DynamicDrawUsage);
    mesh.count=0;group.add(mesh);parts.push({node,mesh});
  });
  group.updateMatrixWorld(true);scene.add(group);
  let count=0;
  return {group,
    begin(){count=0;},
    draw(car){
      if(count===capacity)return false;
      pose.position.copy(car.mesh.position);pose.rotation.copy(car.mesh.rotation);
      spin(pose,car.travel??0,true);poseParkingDoor(pose,car.parking?.door||0);
      pose.updateMatrixWorld(true);
      color.setHex(car.paint??0x848b91).convertSRGBToLinear();
      for(const {node,mesh} of parts){
        mesh.setMatrixAt(count,node.matrixWorld);
        if(mesh.instanceColor)mesh.setColorAt(count,color);
      }
      count++;return true;
    },
    end(){
      group.visible=count>0;
      for(const {mesh} of parts){
        mesh.count=count;
        if(!count)continue;
        mesh.instanceMatrix.updateRange.count=count*16;mesh.instanceMatrix.needsUpdate=true;
        if(mesh.instanceColor){mesh.instanceColor.updateRange.count=count*3;mesh.instanceColor.needsUpdate=true;}
      }
    }
  };
}

// Pool close-up cars. Distant traffic stays in the instanced batches.
export function fleetViews(scene){
  const templates=[],lampLayouts=[],instances=[],pools=names.map(()=>[]),used=new Uint8Array(names.length);
  // A damaged vehicle keeps its own detailed view while nearby. Passing
  // traffic cannot reshuffle it into another pool slot and rebuild its dents.
  const damagedViews=new Map(),usedDamaged=new Set();
  function discardDamaged(car){
    const entry=damagedViews.get(car);
    if(!entry)return;
    restoreVehicleVisual(entry.view);disposeTrafficPaint(entry.view);scene.remove(entry.view);damagedViews.delete(car);
  }
  function register(model,i){
    const lamps=lampLayout(model);lampLayouts[i]=lamps;
    const bounds=new THREE.Vector3(lamps.length,lamps.height,lamps.width);
    dimensions[i]=[bounds.x,bounds.z,bounds.y];
    if(i===10)prepareDiabloLamps(model);
    if(i<4||i===6)installParkingDoor(model,bounds.x/2,bounds.z/2,bounds.y,i===6?'citybus_baked':['Cubara','Liga','Lexus_Is250_2_tga_baseColor','Terra'][i],i===6);
    templates[i]=model;
    if(i<8)instances[i]=createTrafficInstances(scene,model);
    // The first slot owns the actual paint shader for this model. It can
    // be compiled before the first time the car drives into camera range.
    const view=prepareTrafficPaint(model.clone());
    view.visible=false;pools[i].push(view);scene.add(view);
  }
  const pending=[sharedTrafficPack().then(models=>models.slice(0,bodies.length).forEach(register))];
  for(const [i,key] of [[8,'mini'],[9,'e55'],[10,'diablo']]){
    pending.push(standalone(key).then(m=>register(m,i)));
  }
  const ready=Promise.all(pending.map(job=>job.catch(console.error)))
    .then(()=>[...pools.map(pool=>pool[0]),...instances.map(batch=>batch?.group)].filter(Boolean));
  let serial=0;
  return {
    ready,
    setVariant(car,index){
      car.variant=index;
      car.model=names[index];applyDimensions(car);
    },
    replace(car){
      this.setVariant(car,(car.variant+1)%names.length);
      clearDamage(car);car.travel=0;car.taxi=false;car.taxiPassenger=false;
    },
    assign(car,parkedOnly=false){
      let index=serial++%names.length;
      // The two largest vehicles use the travel lanes. Kerb spaces are
      // six metres long and cannot safely fit a bus or refuse truck.
      while(parkedOnly && dimensions[index][0]>5.9)index=serial++%names.length;
      this.setVariant(car,index);
    },
    updateBounds(car){applyDimensions(car);car.lampLayout=lampLayouts[car.variant];},
    begin(){used.fill(0);usedDamaged.clear();for(const batch of instances)batch?.begin();},
    draw(car,observer,controlled,signal,blink){
      const i=car.variant,prototype=templates[i],d=car.mesh.position.distanceToSquared(observer);
      if(!prototype || (car!==controlled && d>(i>=8?34:75)**2))return false;
      if(!car.damage&&instances[i]?.draw(car))return true;
      let view;
      if(car.damage){
        let entry=damagedViews.get(car);
        if(entry?.variant!==i){discardDamaged(car);entry=null;}
        if(!entry){
          entry={variant:i,view:prepareTrafficPaint(prototype.clone())};
          damagedViews.set(car,entry);scene.add(entry.view);
        }
        view=entry.view;usedDamaged.add(car);
      }else{
        const pool=pools[i],slot=used[i]++;
        if(!pool[slot]){pool[slot]=prepareTrafficPaint(prototype.clone());scene.add(pool[slot]);}
        view=pool[slot];
      }
      applyTrafficPaint(view,car.paint);
      view.visible=true;view.position.copy(car.mesh.position);view.rotation.copy(car.mesh.rotation);
      const travel=car.travel??0;
      spin(view,travel,true);
      applyVehicleDamage(view,car);
      poseParkingDoor(view,car.parking?.door||0);
      if(i===10)updateDiabloLamps(view,car,signal,blink);
      return true;
    },
    end(){
      for(const batch of instances)batch?.end();
      pools.forEach((pool,i)=>{for(let j=used[i];j<pool.length;j++)pool[j].visible=false;});
      for(const car of damagedViews.keys())if(!usedDamaged.has(car))discardDamaged(car);
    }
  };
}
