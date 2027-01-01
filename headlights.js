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
  // Integrate haze along a short section of each low beam. The camera
  // and surface sample are in the light's own coordinates.
  const beamShape=new THREE.CylinderGeometry(.12,1.88,13,16,1,true);
  beamShape.translate(0,-6.5,0);beamShape.rotateX(-Math.PI/2);
  const beamMaterial=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`varying vec3 entry,eye;
      void main(){
        entry=position;
        eye=(cameraPosition-modelMatrix[3].xyz)*mat3(modelMatrix);
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`varying vec3 entry,eye;
      void main(){
        vec3 dir=normalize(entry-eye);float scatter=0.;
        for(int i=0;i<8;i++){
          vec3 p=entry+dir*(float(i)+.5)*.52;
          float r=max(.12,.12+p.z*.135);
          float density=1.-smoothstep(.08,1.,length(p.xy*vec2(1.,1.55))/r);
          scatter+=density*(1.-smoothstep(1.,13.,p.z))*step(0.,p.z);
        }
        gl_FragColor=vec4(.85,.91,1.,scatter*.044);
      }`
  });
  const beams=[-1,1].map(()=>{const mesh=new THREE.Mesh(beamShape,beamMaterial);mesh.visible=false;scene.add(mesh);return mesh;});
  const spots=[-1,1].map(()=>{
    const light=new THREE.SpotLight(0xffefd0,0,42,.40,.65,1.5);
    scene.add(light,light.target);return light;
  });
  const pose=new THREE.Object3D(),target=new THREE.Vector3();
  const nearby=new Array(pools.instanceMatrix.count),distances=new Float64Array(nearby.length);
  function enabled(car){return car&&car.mesh.visible&&car.headlights!==false&&!car.aircraftProxy&&!car.isAircraftWreck&&!car.towedBy;}
  function update(cars,playerCar,observer){
    const active=enabled(playerCar);
    for(const [index,light] of spots.entries()){
      beams[index].visible=Boolean(active);
      light.intensity=active?3.1:0;
      if(!active)continue;
      const yaw=playerCar.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw),p=playerCar.mesh.position;
      const side=(index?1:-1)*playerCar.halfD*.65;
      const anchor=playerCar.lampLayout?.head[index];
      light.position.copy(anchor||target.set(playerCar.halfW,playerCar.height*.46,side))
        .applyQuaternion(playerCar.mesh.quaternion).add(p);
      target.set(light.position.x+c*23,light.position.y-1.0,light.position.z-s*23);
      light.target.position.copy(target);
      beams[index].position.copy(light.position);
      beams[index].lookAt(target);
    }
    pools.count=0;
    // Keep the nearest light pools in reusable storage. Measure each
    // vehicle once and reserve the first slot for the player.
    let count=0;
    if(active){nearby[0]=playerCar;distances[0]=-1;count=1;}
    for(const car of cars){
      if(car===playerCar||!enabled(car))continue;
      const d=car.mesh.position.distanceToSquared(observer);
      if(d>=95**2||(count===nearby.length&&d>=distances[count-1]))continue;
      let slot=Math.min(count,nearby.length-1);
      while(slot>0&&d<distances[slot-1]){
        nearby[slot]=nearby[slot-1];distances[slot]=distances[slot-1];slot--;
      }
      nearby[slot]=car;distances[slot]=d;
      if(count<nearby.length)count++;
    }
    for(let i=0;i<count;i++){
      const car=nearby[i];
      const p=car.mesh.position,yaw=car.mesh.rotation.y,c=Math.cos(yaw),s=Math.sin(yaw);
      const length=car===playerCar?26:18;
      const heads=car.lampLayout?.head;
      const start=heads?Math.max(heads[0].x,heads[1].x):car.halfW,mid=start+length/2;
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
