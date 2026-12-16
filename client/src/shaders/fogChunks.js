// Global fog override: classic exp² distance fog + a low-lying sewer mist that pools
// near the floor and over the water. Patched into Three's shader chunks so every
// built-in and custom material picks it up. Must be imported before anything compiles.
import { ShaderChunk } from 'three';

ShaderChunk.fog_pars_vertex = /* glsl */ `
#ifdef USE_FOG
  varying float vFogDepth;
  varying float vFogWorldY;
#endif
`;

ShaderChunk.fog_vertex = /* glsl */ `
#ifdef USE_FOG
  vFogDepth = - mvPosition.z;
  vFogWorldY = ( inverse( viewMatrix ) * vec4( mvPosition.xyz, 1.0 ) ).y;
#endif
`;

ShaderChunk.fog_pars_fragment = /* glsl */ `
#ifdef USE_FOG
  uniform vec3 fogColor;
  varying float vFogDepth;
  varying float vFogWorldY;
  #ifdef FOG_EXP2
    uniform float fogDensity;
  #else
    uniform float fogNear;
    uniform float fogFar;
  #endif
#endif
`;

ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * fogDensity * vFogDepth * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  // ground mist: thick at water level, thinning out by ~1.5 m above the walkways
  float mistHeight = exp( - max( vFogWorldY + 0.35, 0.0 ) * 1.7 );
  float mist = ( 1.0 - exp( - vFogDepth * 0.14 ) ) * mistHeight * 0.55;
  vec3 mistColor = fogColor * 2.4 + vec3( 0.014, 0.019, 0.012 );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, mistColor, mist * ( 1.0 - fogFactor ) );
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif
`;
