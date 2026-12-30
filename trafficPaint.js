// A mix of believable factory colours and more distinctive custom finishes.
// The same stable colour is used by the distant car and its detailed model.
export const trafficPaints=[
  0x131922,0x34404b,0x515968,0x848b91,0xb8c2cc,0xe7eaf0,0xf4eee0,0xb6a58b,
  0x826b52,0x633e28,0xa96b38,0xc88745,0x835b31,0xdda72d,0xffcf36,0xe8b765,
  0xeb762d,0xd95429,0xf04735,0xc41c32,0x8a2636,0x552d41,0xbd4777,0xe987ae,
  0x9654b5,0x673e99,0x4c439b,0x283b78,0x2265a8,0x267fcc,0x56a4d4,0x77b9e1,
  0x238eaa,0x20acbc,0x267d83,0x1b635f,0x17553f,0x34845b,0x4d9251,0x91b852,
  0xb8ce48,0x56bd9e,0x79988c,0x5d797a,0x54617c,0xb6a6c4,0x9f7fa5,0xd8cbb3
];

export function paintForTrafficId(id){
  let hash=Math.imul(id^0x9e3779b9,0x85ebca6b);
  hash=Math.imul(hash^(hash>>>16),0xc2b2ae35);
  return trafficPaints[((hash^(hash>>>13))>>>0)%trafficPaints.length];
}

// The traffic pack contains baked paint, windows and trim in the same
// texture atlas. Select the original paint hue before tinting, leaving its
// baked shading, black windows, tires, lights and coloured decals intact.
const neutral='(1.0-smoothstep(.035,.085,hi-lo))*smoothstep(.36,.55,hi)';
const blue='smoothstep(.055,.14,b-r)*smoothstep(.035,.12,b-g)*smoothstep(.17,.33,b)';
const atlasRules={
  Cubara:{mask:'smoothstep(.045,.16,min(g,b)-r)*smoothstep(.23,.41,hi)',reference:.72},
  Liga:{mask:neutral,reference:.78},
  Lexus_Is250_2_tga_baseColor:{mask:'smoothstep(.055,.115,r-g)*smoothstep(.025,.075,g-b)*smoothstep(.19,.32,r)*smoothstep(.32,.50,g/max(r,.01))',reference:.54},
  Terra:{mask:blue,reference:.49},
  postvan_baked:{mask:blue,reference:.43},
  servicetruck_baked:{mask:neutral,reference:.9},
  citybus_baked:{mask:neutral,reference:.74},
  garbagetruck_baked:{mask:'smoothstep(.018,.07,g-r)*smoothstep(-.025,.025,g-b)*smoothstep(.08,.16,g)',reference:.23},
  CarPaint:{mask:'smoothstep(.10,.42,r-max(g,b))*smoothstep(.24,.55,r)',reference:.9}
};
const flatPaints=new Set(['mini_gpCarPaint','EXT_Carpaint','15 - Glossy Plastic']);

function atlasMaterial(original,rule){
  const material=original.clone(),paint={value:new THREE.Color()};
  material.onBeforeCompile=shader=>{
    shader.uniforms.trafficPaint=paint;
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nuniform vec3 trafficPaint;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #ifdef USE_MAP
        vec4 texelColor = texture2D(map,vUv);
        float r=texelColor.r,g=texelColor.g,b=texelColor.b;
        float hi=max(r,max(g,b)),lo=min(r,min(g,b));
        float paintMask=clamp(${rule.mask},0.0,1.0);
        float paintShade=clamp(pow(hi/${rule.reference.toFixed(3)},1.45),.26,1.32);
        texelColor=mapTexelToLinear(texelColor);
        texelColor.rgb=mix(texelColor.rgb,trafficPaint*paintShade,paintMask);
        diffuseColor*=texelColor;
      #endif
    `);
  };
  material.customProgramCacheKey=()=>`traffic-paint-${original.name}`;
  return {material,color:paint.value};
}

// The atlas tint is per instance, while the baked trim and windows retain
// their original texture colours. The existing uniform path remains for
// unique vehicles and damaged meshes.
export function instancedTrafficMaterial(original){
  const rule=atlasRules[original.name],flat=flatPaints.has(original.name);
  if(!rule&&!flat)return null;
  const textured=rule&&original.map;
  const material=textured?atlasMaterial(original,rule).material:original.clone();
  if(!textured){
    material.color.setHex(0xffffff);
    if(flat)material.map=null;
  }
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=shader=>{
    compile.call(material,shader);
    shader.vertexShader=shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 vTrafficPaint;').replace('#include <color_vertex>',
      THREE.ShaderChunk.color_vertex.replace('vColor.xyz *= instanceColor.xyz;', 'vTrafficPaint = instanceColor;'));
    if(textured){
      shader.fragmentShader=shader.fragmentShader.replace('uniform vec3 trafficPaint;','varying vec3 vTrafficPaint;')
        .replace('trafficPaint*paintShade','vTrafficPaint*paintShade');
    }else{
      shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vTrafficPaint;')
        .replace('#include <color_fragment>','#include <color_fragment>\ndiffuseColor.rgb *= vTrafficPaint;');
    }
  };
  material.customProgramCacheKey=()=>`traffic-paint-instanced-${original.name}`;
  return material;
}

function isWheel(mesh,root){
  for(let p=mesh;p&&p!==root;p=p.parent)if(p.name==='rolling')return true;
  return false;
}

// The materials belong to a bounded pool slot or a damaged view, never to
// the shared GLB template. Reusing a slot only changes a colour uniform.
export function prepareTrafficPaint(view){
  const records=new Map();
  view.traverse(mesh=>{
    if(!mesh.isMesh||isWheel(mesh,view))return;
    const replace=original=>{
      const rule=atlasRules[original.name];
      if(!rule&&!flatPaints.has(original.name))return original;
      if(!records.has(original)){
        let record;
        if(rule&&original.map)record=atlasMaterial(original,rule);
        else{
          const material=original.clone();
          // The Mini uses a solid colour. The Mercedes has black
          // baked body panels and a separate solid rear paint material.
          if(flatPaints.has(original.name))material.map=null;
          record={material,color:material.color};
        }
        records.set(original,record);
      }
      return records.get(original).material;
    };
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(replace):replace(mesh.material);
  });
  view.trafficPaint={records:[...records.values()],hex:null};
  return view;
}

export function applyTrafficPaint(view,hex){
  const paint=view.trafficPaint;
  if(!paint||paint.hex===hex)return;
  paint.hex=hex;
  for(const record of paint.records)record.color.setHex(hex??0x848b91).convertSRGBToLinear();
}

export function disposeTrafficPaint(view){
  for(const record of view.trafficPaint?.records||[])record.material.dispose();
}
