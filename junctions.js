// Both the signal heads and the stop-line checks use this clock.
function phase(axis, time) {
  const t = (time + (axis === 'x' ? 0 : 10)) % 20;
  return t < 7 ? 2 : t < 8.5 ? 1 : 0;
}

export function junctions(scene, spacing, land) {
  const heads = [];
  const hardware = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({
    color: 0x252730, metalness: 0.48, roughness: 0.52
  }), 3500);
  const lens = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.16,0.16,0.09,12),
    new THREE.MeshBasicMaterial(), 1500);
  scene.add(hardware,lens);
  const part = new THREE.Object3D();
  let lastX, lastZ, lastPhase;
  function add(mesh,x,y,z,w,h,d,angle,tilt=0) {
    part.position.set(x,y,z);
    part.scale.set(w,h,d);
    part.rotation.set(tilt,angle,0,'YXZ');
    part.updateMatrix();
    mesh.setMatrixAt(mesh.count++,part.matrix);
  }
  function refresh(pos,time) {
    const gx = Math.floor(pos.x/spacing), gz = Math.floor(pos.z/spacing);
    if (gx !== lastX || gz !== lastZ) {
      lastX = gx;
      lastZ = gz;
      lastPhase = -1;
      hardware.count = lens.count = heads.length = 0;
      for (let i=gx-5;i<=gx+5;i++) for (let j=gz-5;j<=gz+5;j++) {
        const x=(i+0.5)*spacing, z=(j+0.5)*spacing;
        if (!land(x,z)) continue;
        for (let k=0;k<4;k++) {
          const yaw=k*Math.PI/2, c=Math.cos(yaw), s=Math.sin(yaw);
          const px=x+9*c-9*s, pz=z-9*s-9*c;
          const hx=px-5.8*c, hz=pz+5.8*s;
          add(hardware,px,3.15,pz,0.19,6.3,0.19,yaw);
          add(hardware,px-3*c,6.2,pz+3*s,6.2,0.15,0.15,yaw);
          add(hardware,hx,5.39,hz,0.59,1.6,0.43,yaw);
          heads.push(k%2 ? 'x' : 'z');
          for (let row=0;row<3;row++) {
            const y=5.88-row*0.49;
            add(hardware,hx+s*0.33,y+0.2,hz+c*0.33,0.46,0.05,0.36,yaw);
            add(lens,hx+s*0.23,y,hz+c*0.23,1,1,1,yaw,Math.PI/2);
          }
        }
      }
      hardware.instanceMatrix.needsUpdate = lens.instanceMatrix.needsUpdate = true;
    }
    const key = phase('x',time)*3+phase('z',time);
    if (key === lastPhase) return;
    lastPhase = key;
    const color = new THREE.Color();
    heads.forEach((axis,i) => {
      for (let row=0;row<3;row++) {
        lens.setColorAt(i*3+row,color.setHex(phase(axis,time) === row ? [0xff1809,0xffab00,0x06ff62][row] : 0x100f13));
      }
    });
    lens.instanceColor.needsUpdate = true;
  }

  function mustStop(car,time) {
    const {axis,offset}=car.bridgeRoute;
    if (phase(axis,time)===2) return false;
    const pos=car.mesh.position[axis];
    const direction=axis==='x' ? Math.cos(car.mesh.rotation.y) : -Math.sin(car.mesh.rotation.y);
    const crossing=(Math.floor(pos/spacing)+0.5)*spacing;
    const distance=(crossing-pos)*direction;
    return distance>=11 && distance<=12 && (axis==='x' ? land(crossing,offset) : land(offset,crossing));
  }
  function crossedRed(from,to,time) {
    for (const axis of ['x','z']) {
      if (phase(axis,time)!==0) continue;
      const cross=axis==='x'?'z':'x';
      const center=(Math.floor(from[axis]/spacing)+0.5)*spacing;
      const street=(Math.floor(from[cross]/spacing)+0.5)*spacing;
      if (Math.abs(from[cross]-street)>8) continue;
      const sign=Math.sign(to[axis]-from[axis]);
      if ((center-from[axis])*sign>10 && (center-to[axis])*sign<=10 &&
          (axis==='x'?land(center,street):land(street,center))) return true;
    }
    return false;
  }
  return {refresh,mustStop,crossedRed};
}

// Reserve the old footprint until a car has a clear new position. This
// protects waiting queues as well as opposing cars crossing a junction.
export function trafficGrid() {
  const buckets=new Map();
  const key=(x,z)=>Math.floor(x/6)*10000+Math.floor(z/6);
  function reserve(car) {
    const {x,z}=car.mesh.position;
    const cell=key(x,z);
    if (!buckets.has(cell)) buckets.set(cell,[]);
    buckets.get(cell).push(car);
    car.cell=cell;
  }
  function remove(car) {
    const list=buckets.get(car.cell);
    list.splice(list.indexOf(car),1);
  }
  function blocked(car) {
    const p=car.mesh.position;
    const center=key(p.x,p.z);
    for (let i=-1;i<=1;i++) for (let j=-1;j<=1;j++) {
      const list=buckets.get(center+i*10000+j);
      if (!list) continue;
      for (const other of list) {
        const q=other.mesh.position;
        const dx=p.x-q.x, dz=p.z-q.z;
        if (dx*dx+dz*dz>80 || Math.abs(p.y-q.y)>1.7) continue;
        const a=car.mesh.rotation.y, b=other.mesh.rotation.y;
        const c=Math.abs(Math.cos(a-b)), s=Math.abs(Math.sin(a-b));
        const long=2.45+other.halfW*c+other.halfD*s, short=1.1+other.halfD*c+other.halfW*s;
        const overlap=t=>Math.abs(dx*Math.cos(t)-dz*Math.sin(t))<long &&
          Math.abs(dx*Math.sin(t)+dz*Math.cos(t))<short;
        if (overlap(a) && overlap(b)) return true;
      }
    }
    return false;
  }
  return {reserve,remove,blocked,clear:()=>buckets.clear()};
}
