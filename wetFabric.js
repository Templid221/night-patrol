// Saturation persists between movement states. Drizzle wets the surface,
// while a sustained downpour saturates the lining in about 16 seconds.
export function wetnessAfter(wet, rain, dt) {
  const target = Math.sqrt(rain);
  return wet < target ? Math.min(target, wet + dt * rain / 16)
                      : Math.max(target, wet - dt / 75);
}

// Mask in bind space so the wet area follows the same threads through poses.
// Joker's vest shares the jacket mesh, so exclude its warm-colored fabric.
export function shadeFabric(shader, soak, coat) {
  shader.uniforms.soak = soak;
  const mask = coat
    ? 'smoothstep(-0.20,-0.12,position.y)*(1.0-smoothstep(0.59,0.68,position.y))'
    : 'smoothstep(0.28,0.46,-position.z)';
  shader.vertexShader = 'uniform float soak; varying float vDamp;\n' +
    shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vDamp = soak * ' + mask + ';');
  shader.fragmentShader = 'varying float vDamp;\n' +
    shader.fragmentShader.replace('#include <roughnessmap_fragment>', `
      #include <roughnessmap_fragment>
      float dampness = vDamp;
      ${coat ? 'dampness *= smoothstep(0.0,0.32,(diffuseColor.b-diffuseColor.g)/max(diffuseColor.b,0.001));' : ''}
      diffuseColor.rgb *= mix(vec3(1.0), vec3(0.46,0.51,0.59), dampness);
      roughnessFactor = mix(roughnessFactor, 0.34, dampness*dampness);
    `).replace('#include <lights_fragment_end>', `
      #include <lights_fragment_end>
      // Soften the brightest rooftop reflections without changing dry cloth.
      reflectedLight.directSpecular /= 1.0 + 2.4*dampness*reflectedLight.directSpecular;
    `);
}
