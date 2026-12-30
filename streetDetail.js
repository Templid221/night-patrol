// A single mesh per repeated fixture, with materials shared across the grid.
export function fixtures(merge,at,box){
  const part=(geo,c,x,y,z,w,h,d,rx=0,rz=0)=>({geo,c,m:at(x,y,z,rx,0,rz).scale(new THREE.Vector3(w,h,d))});
  const bar=(...args)=>part(box,...args);
  const round=new THREE.CylinderGeometry(.5,.5,1,12);
  const turned=profile=>new THREE.LatheGeometry(profile.map(([y,r])=>new THREE.Vector2(r,y)),10);
  const pole=turned([[-.5,.96],[-.48,.96],[-.47,.78],[-.395,.68],[-.39,.82],[-.38,.82],
    [-.365,.48],[.39,.34],[.395,.58],[.406,.58],[.41,.36],[.5,.36]]);
  const hydrant=merge([
    part(turned([[-.5,.6],[-.43,.6],[-.4,.4],[.16,.4],[.19,.52],[.25,.52],[.26,.45],[.39,.29],[.44,.12]]),0xb42917,0,0,0,1,1,1),
    part(round,0xc28c50,0,.465,0,.24,.09,.24),
    part(round,0x942515,0,-.06,0,.63,1.24,.29,0,Math.PI/2),
    ...[-1,1].map(s=>part(round,0x39353b,s*.59,-.06,0,.72,.18,.32,0,Math.PI/2))
  ]);
  const iron=0x242832,brass=0xa08048;
  const frontage=[
    bar(iron,0,.26,.29,5.34,.52,.22),
    bar(brass,0,.56,.38,5.4,.085,.19),
    bar(iron,0,2.78,.36,5.46,.21,.29),
    bar(iron,0,2.29,.37,5.34,.068,.11),
    bar(iron,0,3.94,.18,4.78,1.22,.25),
    bar(brass,-1.47,1.22,.43,.038,.54,.07)
  ];
  for(const x of [-2.57,-1.18,-.92,.17,1.23,2.4]){
    frontage.push(bar(iron,x,1.54,.36,.075,2.78,.1));
  }
  for(const x of [-2.54,2.54]){
    frontage.push(bar(iron,x,1.37,.36,.21,2.74,.32),bar(brass,x,2.64,.37,.35,.12,.42));
  }
  const stairs=[];
  for(let i=0;i<11;i++){
    stairs.push(bar(iron,(i-5)*.24,(i-5)*.24,0,.265,.052,.72));
  }
  for(const z of [-.34,.34])stairs.push(part(box,iron,0,-.075,z,3.72,.1,.055,0,Math.PI/4));
  const rails=[bar(iron,0,.41,0,3.2,.065,.09),bar(iron,0,-.3,0,3.2,.045,.07)];
  for(let i=-6;i<=6;i++)rails.push(bar(iron,i*.26,0,0,.038,.9,.038));
  const drain=[bar(0x090e14,0,.012,0,1.12,.024,.59)];
  for(let i=-5;i<=5;i++)drain.push(bar(0x565453,i*.099,.031,0,.047,.018,.54));
  for(const s of [-1,1])drain.push(bar(iron,0,.029,s*.29,1.18,.052,.065));
  const cover=[part(new THREE.CylinderGeometry(.52,.52,.035,32),iron,0,.02,0,1,1,1)];
  for(const r of [.49,.42,.17])cover.push(part(new THREE.TorusGeometry(r,.015,5,28),0x63584a,0,.04,0,1,1,1,Math.PI/2));
  for(let n=-4;n<=4;n++)cover.push(bar(0x4d4946,n*.08,.04,0,.027,.018,2*Math.sqrt(.16-n*n*.0064)));
  return {pole,hydrant,frontage:merge(frontage),stairs:merge(stairs),rails:merge(rails),
    drain:merge(drain),cover:merge(cover)};
}

// Integrate scattering along the camera ray inside a tapered light volume.
// The instance origin is the lamp lens, its local +Z points toward the street.
export function lampMist(pool){
  const shell=new THREE.CylinderGeometry(.24,3.75,6,14,1,false);
  shell.translate(0,-3,0);
  const positions=shell.attributes.position;
  for(let i=0;i<positions.count;i++)positions.setZ(i,positions.getZ(i)-positions.getY(i)*.51);
  const time={value:0},humidity={value:.35};
  const beams=pool(shell,new THREE.ShaderMaterial({
    uniforms:{time,humidity},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`
      varying vec3 localEye,entry;
      void main(){
        vec3 eye=cameraPosition-instanceMatrix[3].xyz;
        localEye=eye*mat3(instanceMatrix);
        entry=position;
        gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float time,humidity;
      varying vec3 localEye,entry;
      void main(){
        float depth=length(localEye);
        if(depth>=145.)discard;
        vec3 ray=normalize(entry-localEye);
        float light=0.;
        for(int i=0;i<8;i++){
          vec3 p=entry+ray*(float(i)+.5)*.77;
          float h=-p.y;
          // Samples outside this volume have exactly zero contribution.
          if(h<=0.||h>=6.)continue;
          float radius=.24+.58*h;
          vec2 offset=p.xz-vec2(0.,.51*h);
          float radialSquared=dot(offset,offset);
          if(radialSquared>=radius*radius)continue;
          float falloff=1.-smoothstep(.05,1.,sqrt(radialSquared)/radius);
          float haze=.87+.13*sin(p.x*2.+p.z+time*.7)*cos(p.y*1.7-time*.3);
          light+=falloff*haze*smoothstep(0.,.26,h)*(1.-smoothstep(4.,6.,h))/(1.+.22*h*h);
        }
        gl_FragColor=vec4(1.,.69,.39,light*(.24+.13*humidity)*(1.-smoothstep(55.,145.,depth)));
      }`
  }),512);
  const glow=pool(new THREE.PlaneGeometry(8.8,10.2).rotateX(-Math.PI/2),new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`varying vec2 coord;
      void main(){coord=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);}`,
    fragmentShader:`varying vec2 coord;
      void main(){float a=max(0.,1.-dot(coord,coord));gl_FragColor=vec4(1.,.73,.43,.26*a*a+.045*a*a*a);}`
  }),512);
  return {beams,glow,time,humidity};
}
