// Nearby traffic uses projected light pools; the player's two real lights
// also illuminate buildings, pedestrians and other vehicles.
import {createTowRoad} from './towRoad.js';

export function createHeadlights(scene,layout){
  const road=createTowRoad(layout);
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d'),data=ctx.createImageData(128,128);
  for(let y=0;y<128;y++)for(let x=0;x<128;x++){
    const u=x/127,v=Math.abs(y-63.5)/63.5;
    const spread=.24+.76*u;
    const opacity=Math.pow(Math.max(0,1-v/spread),1.8)*Math.pow(1-u,1.5)*Math.min(1,u*12);
    const i=(y*128+x)*4;
    data.data.set([255,232,177,Math.round(opacity*160)],i);
  }
  ctx.putImageData(data,0,0);
  const texture=new THREE.CanvasTexture(canvas);
  const geometry=new THREE.PlaneGeometry(1,1);
  geometry.rotateX(-Math.PI/2);
  const pools=new THREE.InstancedMesh(geometry,new THREE.MeshBasicMaterial({
    map:texture,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,opacity:.65,
    polygonOffset:true,polygonOffsetFactor:-1
  }),32);
  pools.count=0;pools.frustumCulled=false;pools.instanceMatrix.setUsage(THREE.DynamicDrawUsage);scene.add(pools);
  const spots=[-1,1].map(()=>{
    const light=new THREE.SpotLight(0xffefd0,0,42,.40,.65,1.5);
    scene.add(light,light.target);return light;
  });
  const pose=new THREE.Object3D(),target=new THREE.Vector3();
  function enabled(car){return car&&car.mesh.visible&&car.headlights!==false&&!car.aircraftProxy&&!car.isAircraftWreck&&!car.towedBy;}
  function update(cars,playerCar,observer){
    const active=enabled(playerCar);
    for(const [index,light] of spots.entries()){
      light.intensity=active?3.1:0;
      if(!active)continue;
      const yaw=playerCar.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw),p=playerCar.mesh.position;
      const side=(index?1:-1)*playerCar.halfD*.65;
      light.position.set(p.x+c*playerCar.halfW+s*side,p.y+playerCar.height*.46,p.z-s*playerCar.halfW+c*side);
      target.set(light.position.x+c*23,light.position.y-1.0,light.position.z-s*23);
      light.target.position.copy(target);
    }
    pools.count=0;
    const nearby=cars.filter(car=>enabled(car)&&car.mesh.position.distanceToSquared(observer)<95**2)
      .sort((a,b)=>a.mesh.position.distanceToSquared(observer)-b.mesh.position.distanceToSquared(observer));
    if(active&&!nearby.includes(playerCar))nearby.unshift(playerCar);
    for(const car of nearby.slice(0,32)){
      const p=car.mesh.position,yaw=car.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw);
      const length=car===playerCar?26:18;
      const start=car.halfW,mid=start+length/2;
      const x=p.x+c*mid,z=p.z-s*mid;
      const y=road.surface(x,z),near=road.surface(p.x+c*start,p.z-s*start);
      if(y===null||near===null)continue;
      pose.position.set(x,y+.075,z);
      pose.rotation.set(0,yaw,Math.atan2(y-near,length/2),'YXZ');
      pose.scale.set(length,1,car===playerCar?9:6);
      pose.updateMatrix();pools.setMatrixAt(pools.count++,pose.matrix);
    }
    pools.visible=pools.count>0;pools.instanceMatrix.needsUpdate=true;
  }
  return {update};
}
