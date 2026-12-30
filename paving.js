// Tileable aggregate, mortar and moisture. R is height, G roughness, B water.
function surfaceMaps(kind){
  const brick=kind==='brick',dirt=kind==='dirt',concrete=kind==='stone';
  const size=512, canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d'),image=ctx.createImageData(size,size);
  const packed=new Uint8ClampedArray(size*size*4);
  let seed=brick?716:dirt?7361:concrete?9031:4189;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  function noise(n){
    const field=Float32Array.from({length:n*n},rand);
    return (x,y)=>{
      const u=x*n/size,v=y*n/size,i=Math.floor(u),j=Math.floor(v);
      const a=u-i,b=v-j,s=a*a*(3-2*a),t=b*b*(3-2*b);
      const p=i%n,q=(i+1)%n,r=(j%n)*n,h=((j+1)%n)*n;
      return (field[r+p]*(1-s)+field[r+q]*s)*(1-t)+(field[h+p]*(1-s)+field[h+q]*s)*t;
    };
  }
  const stain=noise(5),water=noise(9),grit=noise(48),stone=noise(128),weathering=noise(17);
  const courses=Float32Array.from({length:128},rand);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=4*(y*size+x),sand=rand()-.5,chip=stone(x,y)-.5;
    const soil=stain(x,y),wear=grit(x,y);
    const wet=THREE.MathUtils.smoothstep(.47*water(x,y)+.4*soil+.13*wear,.44,.72);
    let r,g,b,height;
    if(brick){
      const row=y>>5,col=(x+32*(row%2))%512;
      const edge=Math.min(col%64,63-col%64,y%32,31-y%32);
      const bevel=THREE.MathUtils.smoothstep(edge+chip*2,1,4);
      const tint=courses[row*8+(col>>6)];
      const v=(.66+tint*.50+chip*.17+sand*.14+wear*.15-soil*.18);
      r=60+bevel*(127*v-60);g=52+bevel*(79*v-52);b=47+bevel*(57*v-47);
      height=36+bevel*146+chip*22+sand*14;
    }else if(concrete){
      const seam=Math.min(x%128,127-x%128);
      const joint=THREE.MathUtils.smoothstep(seam,0,3);
      const v=.74+soil*.22+chip*.11+sand*.16+wear*.17-wet*.09;
      r=126*v*joint+48*(1-joint);g=119*v*joint+45*(1-joint);b=109*v*joint+43*(1-joint);
      height=90+joint*52+chip*22+sand*15;
    }else if(dirt){
      const pebble=THREE.MathUtils.smoothstep(stone(x,y),.69,.86);
      const v=.68+soil*.38+wear*.21+sand*.18-wet*.16;
      r=87*v+pebble*24;g=65*v+pebble*20;b=46*v+pebble*15;
      height=100+wear*45+chip*35+sand*28+pebble*48;
    }else{
      const v=43+chip*24+sand*25+wear*12+soil*9-wet*7+weathering(x,y)*5+(rand()>.98?29:0);
      r=v+6*soil;g=v+4;b=v+11-5*soil;
      height=120+(chip*65+sand*61+wear*17)*(1-wet*.76);
    }
    image.data[i]=r;image.data[i+1]=g;image.data[i+2]=b;image.data[i+3]=255;
    packed[i]=height;packed[i+1]=(brick?222:dirt?238:198)-wet*(brick?92:dirt?84:149)+sand*17;
    packed[i+2]=wet*255;packed[i+3]=255;
  }
  ctx.putImageData(image,0,0);
  if(!brick&&!dirt&&!concrete){
    const crackCanvas=document.createElement('canvas');crackCanvas.width=crackCanvas.height=size;
    const mask=crackCanvas.getContext('2d');
    // Broken seams and hairline branches, away from the repeat boundary.
    for(let i=0;i<11;i++){
      let x=90+rand()*330,y=90+rand()*330,angle=rand()*6.28;
      ctx.beginPath();ctx.moveTo(x,y);mask.beginPath();mask.moveTo(x,y);
      for(let j=0;j<19;j++){
        angle+=(rand()-.5)*1.4;x+=Math.cos(angle)*4;y+=Math.sin(angle)*4;
        ctx.lineTo(x,y);mask.lineTo(x,y);
        if(rand()<.2){const bx=x+rand()*12-6,by=y+rand()*16-8;ctx.lineTo(bx,by);ctx.moveTo(x,y);mask.lineTo(bx,by);mask.moveTo(x,y);}
      }
      ctx.lineWidth=1.9;ctx.strokeStyle='#99907e32';ctx.stroke();
      ctx.lineWidth=.85;ctx.strokeStyle='#0b0d13bb';ctx.stroke();
      mask.lineWidth=1.6;mask.strokeStyle='white';mask.stroke();
    }
    const cracks=mask.getImageData(0,0,size,size).data;
    for(let i=0;i<packed.length;i+=4){
      const amount=cracks[i+3]/255;
      packed[i]=Math.max(0,packed[i]-72*amount);
      packed[i+1]=Math.min(255,packed[i+1]+28*amount);
      packed[i+2]=Math.min(255,packed[i+2]+18*amount);
    }
  }
  // Tangent-space normal map generated from physical surface heights.
  // Wrapped derivatives prevent a visible seam at the tile boundaries.
  const normalPixels=new Uint8Array(packed.length);
  const relief=brick?3.0:dirt?2.5:concrete?2.0:2.1;
  const h=(x,y)=>packed[4*((x+size)%size+((y+size)%size)*size)]/255;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const nx=(h(x-1,y)-h(x+1,y))*relief,ny=(h(x,y+1)-h(x,y-1))*relief;
    const inverse=1/Math.sqrt(nx*nx+ny*ny+1),i=4*(y*size+x);
    normalPixels[i]=Math.round(127.5*(1+nx*inverse));
    normalPixels[i+1]=Math.round(127.5*(1+ny*inverse));
    normalPixels[i+2]=Math.round(127.5*(1+inverse));normalPixels[i+3]=255;
  }
  const map=new THREE.CanvasTexture(canvas);
  const detail=new THREE.DataTexture(new Uint8Array(packed.buffer),size,size,THREE.RGBAFormat);
  detail.flipY=true;detail.generateMipmaps=true;detail.magFilter=THREE.LinearFilter;
  detail.minFilter=THREE.LinearMipmapLinearFilter;detail.needsUpdate=true;
  const normalMap=new THREE.DataTexture(normalPixels,size,size,THREE.RGBAFormat);
  normalMap.flipY=true;normalMap.generateMipmaps=true;normalMap.magFilter=THREE.LinearFilter;
  normalMap.minFilter=THREE.LinearMipmapLinearFilter;normalMap.needsUpdate=true;
  map.encoding=THREE.sRGBEncoding;
  for(const t of [map,detail,normalMap]){t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;}
  return {map,detail,normalMap};
}

function surface(kind,reflection){
  const brick=kind==='brick',dirt=kind==='dirt',concrete=kind==='stone';
  const {map,detail,normalMap}=surfaceMaps(kind);
  const mat=new THREE.MeshStandardMaterial({map,normalMap,normalScale:new THREE.Vector2(brick?.85:dirt?.85:.62,brick?.85:dirt?.85:.62),
    roughnessMap:detail,roughness:1,metalness:dirt?0:.035,envMapIntensity:dirt?.25:brick?.44:.60});
  // The planar street shader must never reflect itself, including copies.
  mat.userData.noPlanarReflection=true;
  if(dirt){mat.transparent=true;mat.depthWrite=false;mat.polygonOffset=true;mat.polygonOffsetFactor=-1;mat.polygonOffsetUnits=-1;}
  mat.customProgramCacheKey=()=>kind+'-street-pbr';
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 surfacePos;\n'+shader.vertexShader.replace('#include <uv_vertex>',`
      mat4 worldSurface=modelMatrix;
      #ifdef USE_INSTANCING
        worldSurface*=instanceMatrix;
      #endif
      surfacePos=(worldSurface*vec4(position,1.)).xyz;
      vec3 face=abs(normalize(mat3(worldSurface)*normal));
      vUv=(face.y>.45?surfacePos.xz:(face.x>face.z?surfacePos.zy:surfacePos.xy))/${brick?'3.2':dirt?'2.6':concrete?'4.0':'9.0'};
    `);
    shader.fragmentShader='varying vec3 surfacePos;\n'+shader.fragmentShader;
    if(dirt){
      shader.vertexShader='varying vec2 soilLocal;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        soilLocal=position.xz;
      `);
      shader.fragmentShader='varying vec2 soilLocal;\n'+shader.fragmentShader.replace('#include <alphatest_fragment>',`
        float edgeNoise=texture2D(roughnessMap,vUv*.8).b;
        diffuseColor.a*=1.-smoothstep(.64,.98,length(soilLocal)+edgeNoise*.2);
        #include <alphatest_fragment>
      `);
    }
    // Analytic local irradiance from the actual repeating street lamps.
    // Baked attenuation avoids hundreds of dynamic point lights.
    shader.fragmentShader=shader.fragmentShader.replace('#include <tonemapping_fragment>',`
      vec2 streetCell=floor((surfacePos.xz+29.)/58.);
      vec2 lampCell=abs(mod(surfacePos.xz+29.,58.)-29.);
      float outer=step(5.5,max(abs(streetCell.x),abs(streetCell.y)));
      float along=mix(9.,15.,outer);
      vec2 lampX=vec2(lampCell.x-23.3,lampCell.y-along);
      vec2 lampZ=vec2(lampCell.y-23.3,lampCell.x-along);
      float energy=exp(-min(dot(lampX,lampX),dot(lampZ,lampZ))*.060);
      float park=step(153.,surfacePos.x)*step(surfacePos.x,253.)*step(153.,surfacePos.z)*step(surfacePos.z,253.);
      float waterway=step(967.,max(abs(surfacePos.x),abs(surfacePos.z)))*step(max(abs(surfacePos.x),abs(surfacePos.z)),1227.);
      energy*=1.-park;energy*=1.-waterway;
      energy*=1.-smoothstep(.55,1.5,abs(surfacePos.y));
      outgoingLight+=diffuseColor.rgb*vec3(1.22,.80,.46)*energy*.36;
      gl_FragColor.rgb=outgoingLight;
      #include <tonemapping_fragment>
    `);
    if(brick||dirt||concrete){
      shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        vec4 detail=texture2D(roughnessMap,vUv);
        float stain=texture2D(roughnessMap,vUv*.17+vec2(.31,.13)).b;
        diffuseColor.rgb*=.84+.28*stain;
        float roughnessFactor=detail.g;
      `);
      return;
    }
    Object.assign(shader.uniforms,reflection);
    shader.fragmentShader=`
      uniform sampler2D streetMirror;
      uniform mat4 mirrorProjection;
      uniform float mirrorAmount,stormTime,wetness,rainRate;
    `+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      vec4 grit=texture2D(roughnessMap,vUv);
      vec2 street=abs(mod(surfacePos.xz,58.)-29.);
      float across=min(street.x,street.y);
      float gutter=smoothstep(5.8,8.1,across);
      float tires=1.-smoothstep(.32,.8,abs(abs(across-3.2)-.83));
      float dirt=texture2D(roughnessMap,vUv*.31+vec2(.21,.53)).b;
      float pool=max(0.,clamp(grit.b*.78+gutter*.3+.24*dirt,0.,1.)-(1.-wetness)*.83);
      diffuseColor.rgb*=1.+(1.-wetness)*(.13+.23*grit.b);
      diffuseColor.rgb*=1.-tires*.19-gutter*.12;
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.069,.044,.026),gutter*dirt*.62);
      float roughnessFactor=clamp(mix(.84,grit.g-.07*tires-.09*gutter,wetness),.17,.94);
    `).replace('#include <tonemapping_fragment>',`
      if(mirrorAmount>0. && abs(surfacePos.y)<.05){
        vec4 projected=mirrorProjection*vec4(surfacePos,1.);
        vec2 uvR=projected.xy/projected.w*.5+.5;
        vec2 fade=smoothstep(vec2(0.),vec2(.055),min(uvR,1.-uvR));
        float fresnel=pow(1.-max(0.,dot(normal,normalize(vViewPosition))),3.);
        vec2 wobble=texture2D(roughnessMap,vUv*1.75+stormTime*.002).rg-.5;
        uvR+=wobble*vec2(.007,.028)*(1.1-pool*.68);
        // Expanding rings perturb only the wet portions nearest the viewer.
        if(rainRate>0. && length(vViewPosition)<26.){
          vec2 cellUV=surfacePos.xz*1.4;
          float seed=fract(sin(dot(floor(cellUV),vec2(17.1,34.7)))*2731.53);
          float age=fract(stormTime*.76+seed);
          vec2 local=fract(cellUV)-.5+vec2(seed-.5,fract(seed*35.)-.5)*.38;
          float ripple=length(local)-age*.58;
          float crest=(1.-smoothstep(.0,.032,abs(ripple)))*(1.-smoothstep(.05,.45,age));
          float impact=crest*pool*rainRate*(1.-smoothstep(12.,26.,length(vViewPosition)));
          uvR+=local*impact*.042;
          outgoingLight+=impact*vec3(.035,.042,.055);
        }
        vec2 blur=vec2(.001,.006)*(1.25-pool);
        vec3 reflected=texture2D(streetMirror,uvR).rgb*.5+
          .25*(texture2D(streetMirror,uvR+blur).rgb+texture2D(streetMirror,uvR-blur).rgb);
        outgoingLight+=reflected*(.028+.32*pool)*(.38+.62*fresnel)*fade.x*fade.y*mirrorAmount;
        gl_FragColor.rgb=outgoingLight;
      }
      #include <tonemapping_fragment>
    `);
  };
  return mat;
}
export const brickPaving=()=>surface('brick');
export const dirtPaving=()=>surface('dirt');
export const stonePaving=()=>surface('stone');
export function wetAsphalt(){
  const reflection={streetMirror:{value:null},mirrorProjection:{value:new THREE.Matrix4()},
    mirrorAmount:{value:0},stormTime:{value:0},wetness:{value:0},rainRate:{value:0}};
  const material=surface('asphalt',reflection);
  // Mirror the fragment shader's repeat, flipped V and blue channel.
  const {data,width,height}=material.roughnessMap.image;
  function moisture(u,v){
    const x=Math.floor((u-Math.floor(u))*width);
    const y=height-1-Math.floor((v-Math.floor(v))*height);
    return data[(x+y*width)*4+2]/255;
  }
  function puddleAt(x,z){
    if(!reflection.wetness.value)return 0;
    const u=x/9,v=z/9;
    const across=Math.min(Math.abs(x-58*Math.floor(x/58)-29),Math.abs(z-58*Math.floor(z/58)-29));
    const gutter=THREE.MathUtils.smoothstep(across,5.8,8.1);
    const depth=Math.min(1,moisture(u,v)*.78+gutter*.3+moisture(u*.31+.21,v*.31+.53)*.24);
    return Math.max(0,depth-(1-reflection.wetness.value)*.83);
  }
  return {material,reflection,puddleAt};
}
