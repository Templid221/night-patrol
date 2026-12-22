// A custom angular armored pursuit vehicle built from shared Three.js primitives.
// Like the city's other vehicles, its nose points along local +X.
export function createBatmobile(scene,envMap) {
  const mesh=new THREE.Group();
  mesh.name='Batmobile';
  mesh.position.set(-8,0,22.65);
  mesh.rotation.order='YXZ';
  const material=(color,roughness,metalness)=>new THREE.MeshStandardMaterial({
    color,roughness,metalness,envMap,envMapIntensity:0.75
  });
  const armor=material(0x151921,0.36,0.72);
  const edge=material(0x333d48,0.34,0.78);
  const black=material(0x080a0e,0.85,0.12);
  const canopy=material(0x263f50,0.16,0.72);
  const metal=material(0x535861,0.37,0.9);
  const bronze=material(0x9a6b29,0.4,0.76);
  const headlight=new THREE.MeshBasicMaterial({color:0xc7ebff});
  const tail=new THREE.MeshBasicMaterial({color:0xff2b1b});
  const afterburner=new THREE.MeshBasicMaterial({color:0xff9848});
  const box=new THREE.BoxGeometry();
  function part(geometry,mat,x,y,z,w=1,h=1,d=1) {
    const obj=new THREE.Mesh(geometry,mat);
    obj.position.set(x,y,z);
    obj.scale.set(w,h,d);
    obj.castShadow=true;
    obj.receiveShadow=true;
    mesh.add(obj);
    return obj;
  }
  // Each station defines a faceted cross-section of the low-slung body.
  function shell(stations,mat) {
    const positions=[],indices=[];
    for(const [x,width,bottom,top,shoulder] of stations) {
      const z=width/2;
      positions.push(x,bottom,-z*0.8,x,shoulder,-z,x,top,-z*0.72,
        x,top,z*0.72,x,shoulder,z,x,bottom,z*0.8);
    }
    const count=6;
    for(let i=0;i<stations.length-1;i++)for(let j=0;j<count;j++){
      const a=i*count+j,b=i*count+(j+1)%count,c=a+count,d=b+count;
      indices.push(a,b,c,b,d,c);
    }
    for(let j=1;j<count-1;j++){
      indices.push(0,j+1,j);
      const end=(stations.length-1)*count;
      indices.push(end,end+j,end+j+1);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setIndex(indices);
    const flat=geometry.toNonIndexed();
    flat.computeVertexNormals();
    geometry.dispose();
    return part(flat,mat,0,0,0);
  }
  shell([
    [-2.8,1.95,0.30,0.79,0.58],[-2.1,2.45,0.29,1.04,0.76],
    [-0.8,2.55,0.28,0.96,0.70],[1.2,2.45,0.29,0.83,0.59],
    [2.48,2.05,0.32,0.56,0.48],[2.83,1.55,0.34,0.44,0.41]
  ],armor);
  shell([
    [-1.25,1.45,0.85,0.98,0.94],[-0.82,1.5,0.86,1.53,1.29],
    [0.22,1.38,0.86,1.48,1.24],[0.95,1.08,0.77,0.88,0.85]
  ],canopy);
  part(box,armor,-0.38,1.49,0,0.86,0.10,0.93);
  part(box,edge,-0.14,1.49,0,0.07,0.10,1.03);
  part(box,black,1.55,0.68,0,1.26,0.10,0.42);
  for(let i=0;i<5;i++)part(box,edge,1.05+i*0.2,0.745,0,0.065,0.04,0.51);

  const tire=new THREE.CylinderGeometry(1,1,1,24);
  for(const x of [-1.83,1.65])for(const side of [-1,1]){
    const radius=x<0?0.61:0.51;
    const wheel=part(tire,black,x,radius,side*1.14,radius,0.50,radius);
    wheel.rotation.x=Math.PI/2;
    const hub=part(tire,metal,x,radius,side*1.405,radius*0.68,0.045,radius*0.68);
    hub.rotation.x=Math.PI/2;
    const cap=part(tire,black,x,radius,side*1.438,radius*0.46,0.035,radius*0.46);
    cap.rotation.x=Math.PI/2;
    for(let k=0;k<5;k++){
      const angle=k*Math.PI*2/5;
      const spoke=part(box,edge,x+Math.cos(angle)*radius*0.44,radius+Math.sin(angle)*radius*0.44,side*1.464,
        radius*0.42,0.065,0.028);
      spoke.rotation.z=angle;
    }
  }

  const finShape=new THREE.Shape();
  finShape.moveTo(-2.63,0.78);finShape.lineTo(-2.48,1.6);
  finShape.lineTo(-1.65,1.21);finShape.lineTo(-0.82,0.88);
  finShape.closePath();
  const fin=new THREE.ExtrudeGeometry(finShape,{depth:0.13,bevelEnabled:false});
  for(const side of [-1,1]){
    part(fin,edge,0,0,side*1.01-0.065);
    const sill=part(box,edge,-0.12,0.43,side*1.19,2.05,0.17,0.17);
    sill.rotation.z=-0.025;
    part(box,black,-0.62,0.72,side*1.22,0.67,0.23,0.11);
    for(let i=0;i<4;i++)part(box,metal,-0.87+i*0.16,0.72,side*1.28,0.045,0.20,0.03);
    const lamp=part(box,headlight,2.53,0.56,side*0.72,0.36,0.105,0.10);
    lamp.rotation.y=side*0.34;
    part(box,tail,-2.79,0.65,side*0.68,0.055,0.16,0.44);
    const turbine=part(tire,metal,-2.78,0.46,side*0.42,0.28,0.29,0.28);
    turbine.rotation.z=Math.PI/2;
    const core=part(tire,afterburner,-2.94,0.46,side*0.42,0.17,0.045,0.17);
    core.rotation.z=Math.PI/2;
  }
  part(box,bronze,2.81,0.47,0,0.055,0.08,0.24);
  part(box,black,2.66,0.37,0,0.30,0.10,1.73);
  scene.add(mesh);
  return {mesh,halfW:2.97,halfD:1.50,height:1.62,owner:'batman',model:'Batmobile'};
}
