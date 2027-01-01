// Keep the planar pass separate from the road material to avoid sampling
// an active render attachment. Only architecture and light sources reflect.
function streetReflection(scene,renderer,uniforms){
  const target=new THREE.WebGLRenderTarget(512,288);
  const mirror=new THREE.PerspectiveCamera(),look=new THREE.Vector3();
  mirror.layers.set(2);
  scene.traverse(o=>{
    if(o.userData.districtPass)return;
    const m=o.material;
    if(o.isLight||o.isMesh&&m&&!m.userData?.noPlanarReflection&&!m.transparent&&!m.isShaderMaterial&&!m.bumpMap?.isDataTexture&&
      (m.map||m.emissive?.getHex()||m.isMeshBasicMaterial||o.castShadow))o.layers.enable(2);
  });
  uniforms.streetMirror.value=target.texture;
  let last=-1;
  return (camera,time,quality)=>{
    uniforms.stormTime.value=time;
    const low=quality==='performance';
    uniforms.mirrorAmount.value=uniforms.wetness.value*(1-THREE.MathUtils.smoothstep(camera.position.y,26,92))*
      THREE.MathUtils.smoothstep(camera.position.y,0,.65);
    if(!uniforms.mirrorAmount.value||time-last<(low?.12:quality==='high'?.024:.049))return;
    last=time;
    const w=low?320:quality==='high'?768:512;
    target.setSize(w,Math.max(1,Math.min(1024,Math.round(w/camera.aspect))));
    mirror.position.copy(camera.position);mirror.position.y*=-1;
    camera.getWorldDirection(look);look.y*=-1;
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);mirror.up.y*=-1;
    mirror.lookAt(look.add(mirror.position));mirror.updateMatrixWorld();
    mirror.projectionMatrix.copy(camera.projectionMatrix);
    mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    uniforms.mirrorProjection.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const shadows=renderer.shadowMap.needsUpdate;
    renderer.shadowMap.needsUpdate=false;
    renderer.setRenderTarget(target);
    renderer.render(scene,mirror);
    renderer.shadowMap.needsUpdate=shadows;
  };
}

// Rain wraps around the camera in world space, so turning doesn't drag
// streaks across the screen. The depth buffer shelters streets under roofs.
function rainField(scene){
  scene.userData.rainIntensity=0;
  const count=6500,vertices=new Float32Array(count*6);
  for(let i=0;i<count;i++){
    const x=Math.random()*52,y=Math.random()*32,z=Math.random()*52;
    vertices.set([x,y,z,x,y,z],6*i);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute('position',new THREE.BufferAttribute(vertices,3));
  geometry.setAttribute('tip',new THREE.BufferAttribute(Float32Array.from({length:count*2},(_,i)=>i%2),1));
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,uniforms:{time:{value:0},storm:{value:0}},
    vertexShader:`
      attribute float tip;
      uniform float time,storm;
      varying float alpha;
      void main(){
        float seed=fract(position.x*14.7);
        vec3 velocity=vec3(2.7,-18.-seed*7.,.85);
        vec3 bounds=vec3(52.,32.,52.);
        vec3 relative=mod(position+time*velocity-cameraPosition+.5*bounds,bounds)-.5*bounds;
        vec3 p=cameraPosition+relative+velocity*tip*(.012+.011*storm);
        float d=length(relative);
        // Both endpoints share the same distance. Zero-opacity drops
        // outside the fade envelope need no rasterization.
        if(d<=1.5||d>=26.){alpha=0.;gl_Position=vec4(2.,2.,2.,1.);return;}
        alpha=(.095+.20*seed)*(.9+.8*storm)*(.25+.75*tip)*smoothstep(1.5,4.,d)*(1.-smoothstep(15.,26.,d))*smoothstep(0.,.65,p.y);
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:'varying float alpha;void main(){gl_FragColor=vec4(.57,.72,.94,alpha);}'
  });
  const rain=new THREE.LineSegments(geometry,material);
  rain.frustumCulled=false;rain.renderOrder=6;scene.add(rain);
  function update(t,low){
    material.uniforms.time.value=t;
    material.uniforms.storm.value=scene.userData.rainIntensity;
    const drops=Math.round((low?2700:count)*scene.userData.rainIntensity);
    rain.visible=drops>0;
    geometry.setDrawRange(0,2*drops);
  }
  update.mesh=rain;
  return update;
}

export function nightWeather(scene,renderer,reflection){
  const mirror=streetReflection(scene,renderer,reflection),rain=rainField(scene);
  const target=depthBuffer=>new THREE.WebGLRenderTarget(1,1,{depthBuffer});
  const frame=target(true),bright=target(false),horizontal=target(false),halo=target(false);
  // r128 applies ACES and the output encoding in the scene shaders.
  frame.texture.encoding=THREE.sRGBEncoding;
  const depthAvailable=renderer.capabilities.isWebGL2||renderer.extensions.has('WEBGL_depth_texture');
  if(depthAvailable)frame.depthTexture=new THREE.DepthTexture(1,1);
  const cameraRow=new THREE.Vector3(),clip=new THREE.Vector2();
  const post=new THREE.Scene(),ortho=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  const px=new THREE.Vector2(),stride=new THREE.Vector2();
  function pass(code){
    return new THREE.ShaderMaterial({depthTest:false,depthWrite:false,toneMapped:false,
      uniforms:{source:{value:null},bloom:{value:halo.texture},stepUV:{value:stride},pixel:{value:px}},
      vertexShader:'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
      fragmentShader:`
        uniform sampler2D source,bloom;
        uniform vec2 stepUV,pixel;
        varying vec2 v;
        vec3 sampleAt(vec2 offset){return texture2D(source,v+offset).rgb;}
        vec3 threshold(vec3 c){
          float peak=max(c.r,max(c.g,c.b));
          return c*c*smoothstep(.56,.98,peak);
        }
        void main(){${code}}`
    });
  }
  const extract=pass(`
    vec2 o=pixel*.83;
    vec3 c=threshold(sampleAt(o))+threshold(sampleAt(-o))+
      threshold(sampleAt(vec2(o.x,-o.y)))+threshold(sampleAt(vec2(-o.x,o.y)));
    gl_FragColor=vec4(c*.25,1.);`);
  const blur=pass(`
    vec3 c=sampleAt(vec2(0.))*.227;
    c+=(sampleAt(stepUV*1.385)+sampleAt(-stepUV*1.385))*.316;
    c+=(sampleAt(stepUV*3.23)+sampleAt(-stepUV*3.23))*.0705;
    gl_FragColor=vec4(c,1.);`);
  // Integrate an exponential layer of low mist along the view ray. Use
  // eye-space depth, so the same street stays clear when seen from a roof.
  const mist=depthAvailable?`
    float z=texture2D(depthImage,v).x;
    float distanceZ=clip.x*clip.y/(clip.y-z*(clip.y-clip.x));
    float rise=dot(cameraRow,vec3(2.*v-1.,1.))*distanceZ;
    float a=clamp(eyeHeight/48.,0.,12.);
    float b=clamp((eyeHeight+rise)/48.,0.,12.);
    float average=abs(b-a)<.001?exp(-a):(exp(-a)-exp(-b))/(b-a);
    float haze=(1.-exp(-.00155*distanceZ*average))*smoothstep(8.,65.,distanceZ);
    c=mix(c,vec3(.175,.234,.325),.72*haze*(1.-smoothstep(1200.,3000.,distanceZ)));
  `:'';
  const grade=pass(`
    vec3 c=sampleAt(vec2(0.));
    // Smooth high-contrast silhouette edges before grading.
    vec3 n=sampleAt(vec2(0.,pixel.y)),s=sampleAt(vec2(0.,-pixel.y));
    vec3 e=sampleAt(vec2(pixel.x,0.)),w=sampleAt(vec2(-pixel.x,0.));
    vec3 l=vec3(.2126,.7152,.0722);
    float edge=abs(dot(n-s,l))+abs(dot(e-w,l));
    c=mix(c,(n+s+e+w)*.25,.34*smoothstep(.13,.48,edge));
    vec3 glow=texture2D(bloom,v).rgb;
    c+=glow*.80*(1.-c*.72);
    ${mist}
    float lum=dot(c,l);
    c=mix(vec3(lum),c,1.045);
    c=(c-.24)*1.045+.24;
    c+=vec3(.005,.016,.033)*(1.-smoothstep(.0,.48,lum));
    c*=mix(vec3(.95,1.,1.05),vec3(1.045,1.,.955),smoothstep(.2,.85,lum));
    c*=1.-.13*smoothstep(.09,.52,dot(v-.5,v-.5));
    gl_FragColor=vec4(clamp(c,0.,1.),1.);`);
  if(depthAvailable){
    grade.fragmentShader='uniform sampler2D depthImage;uniform vec3 cameraRow;uniform vec2 clip;uniform float eyeHeight;\n'+grade.fragmentShader;
    Object.assign(grade.uniforms,{depthImage:{value:frame.depthTexture},cameraRow:{value:cameraRow},
      clip:{value:clip},eyeHeight:{value:0}});
  }
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),grade);
  quad.frustumCulled=false;post.add(quad);
  function draw(mat,input,destination){
    quad.material=mat;mat.uniforms.source.value=input.texture;
    renderer.setRenderTarget(destination);renderer.render(post,ortho);
  }
  // The opening menu has a fixed rooftop camera. Retain the full-size
  // skyline and its depth, so live rain, characters, gear, haze and bloom
  // can still be rendered at full rate without drawing every block.
  let backdrop,copy,foreground,skyDensity,skyColor;
  const skyProjection=new THREE.Matrix4(),skyView=new THREE.Matrix4();
  function needsSkyline(camera,w,h){
    return !backdrop||backdrop.width!==w||backdrop.height!==h||!skyProjection.equals(camera.projectionMatrix)||
      !skyView.equals(camera.matrixWorld)||renderer.shadowMap.needsUpdate||
      skyDensity!==scene.fog.density||skyColor!==scene.fog.color.r;
  }
  function drawSelection(camera,actors,w,h,refresh){
    if(!backdrop){
      backdrop=target(true);
      backdrop.depthTexture=new THREE.DepthTexture(1,1);
      copy=pass('gl_FragColor=texture2D(source,v);gl_FragDepth=texture2D(savedDepth,v).x;');
      copy.fragmentShader='uniform sampler2D savedDepth;\n'+copy.fragmentShader;
      copy.uniforms.savedDepth={value:backdrop.depthTexture};
      copy.depthTest=copy.depthWrite=true;
      copy.depthFunc=THREE.AlwaysDepth;
      foreground=new THREE.Scene();
      foreground.autoUpdate=false;foreground.fog=scene.fog;
      // A read-only draw list. The original scene retains parentage.
      foreground.children.push(...scene.children.filter(node=>node.isLight),...actors,rain.mesh);
    }
    if(refresh){
      backdrop.setSize(w,h);
      skyProjection.copy(camera.projectionMatrix);skyView.copy(camera.matrixWorld);
      skyDensity=scene.fog.density;skyColor=scene.fog.color.r;
      const hidden=[...actors,rain.mesh].filter(node=>node.visible);
      for(const node of hidden)node.visible=false;
      try{
        renderer.setRenderTarget(backdrop);renderer.render(scene,camera);
      }finally{for(const node of hidden)node.visible=true;}
    }
    draw(copy,backdrop,frame);
    const clear=renderer.autoClear;
    renderer.autoClear=false;
    try{renderer.render(foreground,camera);}finally{renderer.autoClear=clear;}
  }
  return (camera,time,quality,actors=null)=>{
    const low=quality==='performance',w=renderer.domElement.width,h=renderer.domElement.height;
    if(!w||!h)return;
    const bw=Math.max(1,Math.floor(w/(low?5:3))),bh=Math.max(1,Math.floor(h/(low?5:3)));
    frame.setSize(w,h);bright.setSize(bw,bh);horizontal.setSize(bw,bh);halo.setSize(bw,bh);
    px.set(1/w,1/h);rain(time,low);
    // Both passes see identical world transforms. Update visible roots once
    // instead of traversing the car, aircraft and actor pools twice.
    const menu=actors&&renderer.capabilities.isWebGL2;
    const refresh=menu&&needsSkyline(camera,w,h);
    const auto=scene.autoUpdate;
    if(auto){
      scene.updateWorldMatrix(false,false);
      for(const root of menu&&!refresh?foreground.children:scene.children){
        if(!root.visible)continue;
        if(root.userData.worldSpaceBatch)continue;
        if(root.userData.preparedForNight){root.userData.preparedForNight=false;continue;}
        // Immutable district batches already hold world-space matrices.
        if(!root.matrixAutoUpdate&&!root.matrixWorldNeedsUpdate&&!root.children.length)continue;
        root.updateMatrixWorld(true);
      }
      scene.autoUpdate=false;
    }
    try{
      if(menu)drawSelection(camera,actors,w,h,refresh);
      else{
        if(backdrop){
          backdrop.dispose();copy.dispose();
          backdrop=foreground=copy=null;
        }
        mirror(camera,time,quality);
        renderer.setRenderTarget(frame);renderer.render(scene,camera);
      }
    }finally{scene.autoUpdate=auto;}
    draw(extract,frame,bright);
    stride.set(1.45/bw,0);draw(blur,bright,horizontal);
    stride.set(0,1.45/bh);draw(blur,horizontal,halo);
    if(depthAvailable){
      const view=camera.matrixWorld.elements,projection=camera.projectionMatrix.elements;
      cameraRow.set(view[1]/projection[0],view[5]/projection[5],-view[9]);
      clip.set(camera.near,camera.far);
      grade.uniforms.eyeHeight.value=camera.position.y;
    }
    draw(grade,frame,null);
  };
}
