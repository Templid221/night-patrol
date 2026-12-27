// Split the curb-side front door out of the existing textured low-poly body.
// Both halves share the source paint atlas, so an open door matches the car.
export function installParkingDoor(root,halfW,halfD,height,materialName,bus=false){
  const body=[];
  root.updateMatrixWorld(true);
  root.traverse(mesh=>{if(mesh.isMesh&&!Array.isArray(mesh.material)&&mesh.material.name===materialName){
    for(let p=mesh;p&&p!==root;p=p.parent)if(p.name==='rolling')return;
    body.push(mesh);
  }});
  const hinge=new THREE.Group(),front=halfW*(bus?.93:.44),back=halfW*(bus?.66:-.27);
  hinge.name='parkingDoor';hinge.position.set(front,0,halfD*.9);
  const inverse=root.matrixWorld.clone().invert();
  // Planes describe the actual passenger-door patch from sill to window.
  const planes=[[0,front,1],[0,back,-1],[1,height*(bus?.94:.91),1],[1,height*(bus?.12:.21),-1],[2,halfD*(bus?.72:.54),-1]];
  for(const mesh of body){
    const source=mesh.geometry.clone().applyMatrix4(inverse.clone().multiply(mesh.matrixWorld));
    const attributes=Object.entries(source.attributes).filter(([name])=>['position','normal','uv','uv2','color'].includes(name));
    const position=attributes.findIndex(([name])=>name==='position');
    const widths=attributes.map(([,a])=>a.itemSize),offsets=[];
    let stride=0;
    for(const width of widths){offsets.push(stride);stride+=width;}
    const positionOffset=offsets[position];
    const outside=[],panel=[];
    function vertex(index){
      const values=[];
      for(const [,a] of attributes)for(let k=0;k<a.itemSize;k++)values.push(a.array[index*a.itemSize+k]);
      return values;
    }
    function triangulate(polygon,array){
      for(let i=1;i<polygon.length-1;i++)array.push(...polygon[0],...polygon[i],...polygon[i+1]);
    }
    function partition(polygon,axis,bound,sign){
      const inside=[],out=[];
      for(let i=0;i<polygon.length;i++){
        const a=polygon[i],b=polygon[(i+1)%polygon.length];
        const da=(a[positionOffset+axis]-bound)*sign,db=(b[positionOffset+axis]-bound)*sign;
        (da<=0?inside:out).push(a);
        if((da<=0)!==(db<=0)){
          const t=da/(da-db),cut=a.map((value,k)=>value+(b[k]-value)*t);
          inside.push(cut);out.push(cut);
        }
      }
      return [inside,out];
    }
    const count=source.index?.count??source.attributes.position.count;
    for(let i=0;i<count;i+=3){
      let polygon=[0,1,2].map(k=>vertex(source.index?source.index.getX(i+k):i+k));
      for(const [axis,bound,sign] of planes){
        const [inside,out]=partition(polygon,axis,bound,sign);
        triangulate(out,outside);polygon=inside;
        if(polygon.length<3)break;
      }
      if(polygon.length>=3)triangulate(polygon,panel);
    }
    source.dispose();
    if(!panel.length)continue;
    function geometry(values){
      const g=new THREE.BufferGeometry(),vertices=values.length/stride;
      attributes.forEach(([name],i)=>{
        const data=new Float32Array(vertices*widths[i]);
        for(let v=0;v<vertices;v++)for(let k=0;k<widths[i];k++)data[v*widths[i]+k]=values[v*stride+offsets[i]+k];
        g.setAttribute(name,new THREE.BufferAttribute(data,widths[i]));
      });
      g.computeBoundingBox();g.computeBoundingSphere();return g;
    }
    const shell=new THREE.Mesh(geometry(outside),mesh.material);
    const doorGeometry=geometry(panel);doorGeometry.translate(-hinge.position.x,0,-hinge.position.z);
    const door=new THREE.Mesh(doorGeometry,mesh.material);
    shell.castShadow=door.castShadow=mesh.castShadow;
    shell.receiveShadow=door.receiveShadow=mesh.receiveShadow;
    mesh.parent.remove(mesh);root.add(shell);hinge.add(door);
  }
  if(hinge.children.length)root.add(hinge);
}
export function poseParkingDoor(view,amount=0){
  if(view.parkingDoor===undefined)view.parkingDoor=view.getObjectByName('parkingDoor')||null;
  if(view.parkingDoor)view.parkingDoor.rotation.y=amount*1.05;
}
