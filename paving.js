// World-space brick courses stay the same size on tiny paving blocks and long quays.
export function brickPaving() {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=512;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#41312b';
  ctx.fillRect(0,0,512,512);
  let seed=716;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(let row=0;row<16;row++) for(let col=-1;col<8;col++){
    const x=col*64+(row%2)*32;
    const y=row*32;
    const tone=0.8+random()*0.35;
    ctx.fillStyle='rgb('+[123,79,57].map(c=>Math.round(c*tone)).join(',')+')';
    ctx.fillRect(x+2,y+2,60,28);
    ctx.fillStyle='#ffffff18';
    ctx.fillRect(x+2,y+2,60,2);
    ctx.fillStyle='#00000030';
    ctx.fillRect(x+2,y+28,60,2);
  }
  const map=new THREE.CanvasTexture(canvas);
  map.wrapS=map.wrapT=THREE.RepeatWrapping;
  map.encoding=THREE.sRGBEncoding;
  map.anisotropy=8;
  const mat=new THREE.MeshStandardMaterial({map,roughness:0.95,metalness:0.02});
  mat.onBeforeCompile=shader=>{
    shader.vertexShader='varying vec3 vPavingPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
      vec4 pavingPosition=vec4(transformed,1.0);
      #ifdef USE_INSTANCING
        pavingPosition=instanceMatrix*pavingPosition;
      #endif
      vPavingPosition=(modelMatrix*pavingPosition).xyz;`);
    shader.fragmentShader='varying vec3 vPavingPosition;\n'+shader.fragmentShader.replace('#include <map_fragment>',`
      vec4 texelColor=texture2D(map,vPavingPosition.xz/3.2);
      diffuseColor *= mapTexelToLinear(texelColor);`);
  };
  return mat;
}
