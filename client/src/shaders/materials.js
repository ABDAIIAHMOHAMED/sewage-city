// Procedural PBR materials: Three.js Standard/Physical materials extended with
// custom GLSL surface functions (albedo, roughness, metalness, bump, AO, emissive).
import * as THREE from 'three';
import { NOISE, VARYINGS, VERTEX_CAPTURE } from './chunks.js';
import { BEAK } from '../characters/turtleDims.js';

/** Uniforms shared by every procedural material (updated once per frame). */
export const globalUniforms = {
  uTime: { value: 0 },
  uDetail: { value: 1 }, // 0 on low quality: disables micro-detail bump
};

/**
 * Build a material whose surface is computed by `surfaceGLSL`, which must define
 * `void surface(inout Surf s)`.
 */
export function surfaceMaterial({ key, type = 'standard', params = {}, uniforms = {}, surfaceGLSL, bumpFade = [10, 40] }) {
  const Ctor = type === 'physical' ? THREE.MeshPhysicalMaterial : type === 'basic' ? THREE.MeshBasicMaterial : THREE.MeshStandardMaterial;
  const mat = new Ctor(params);
  const lit = type !== 'basic';
  mat.userData.uniforms = uniforms;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, globalUniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('void main() {', `${VARYINGS}\nvoid main() {`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${VERTEX_CAPTURE}`);
    // Basic materials don't compute objectNormal; supply one.
    if (!lit) shader.vertexShader = shader.vertexShader.replace('void main() {', 'void main() {\n  vec3 objectNormal = normal;');

    const init = /* glsl */ `
      Surf s;
      #ifdef USE_COLOR
        s.tint = vColor.rgb * diffuse;
      #else
        s.tint = diffuse;
      #endif
      s.albedo = s.tint;
      s.rough = ${lit ? 'roughness' : '1.0'};
      s.metal = ${lit ? 'metalness' : '0.0'};
      s.height = 0.0; s.ao = 1.0; s.emissive = vec3(0.0); s.wn = vec3(0.0, 1.0, 0.0); s.useWN = 0.0;
      surface(s);
    `;
    let fs = shader.fragmentShader
      .replace('void main() {', `${VARYINGS}\n${NOISE}\n${surfaceGLSL}\nvoid main() {\n${init}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = s.albedo * s.ao;');
    if (lit) {
      fs = fs
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = clamp(s.rough, 0.03, 1.0);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor = clamp(s.metal, 0.0, 1.0);')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
  if (s.useWN > 0.5) {
    normal = normalize((viewMatrix * vec4(s.wn, 0.0)).xyz);
  } else {
    float bumpFade = 1.0 - smoothstep(${bumpFade[0].toFixed(1)}, ${bumpFade[1].toFixed(1)}, length(vViewPosition));
    vec2 dH = vec2(dFdx(s.height), dFdy(s.height)) * bumpFade;
    normal = perturbNormalH(-vViewPosition, normal, dH, faceDirection);
  }`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += s.emissive;');
    }
    shader.fragmentShader = fs;
  };
  mat.customProgramCacheKey = () => `surface:${key}:${type}`;
  return mat;
}

// ───────────────────────────── world surfaces ─────────────────────────────

const BRICK = /* glsl */ `
vec4 brickAt(vec2 uv) {
  vec2 size = vec2(0.42, 0.14);
  vec2 p = uv / size;
  float row = floor(p.y);
  p.x += mod(row, 2.0) * 0.5 + hash11(row) * 0.1;
  vec2 id = floor(p);
  vec2 f = fract(p);
  vec2 d = min(f, 1.0 - f) * size;
  float e = min(d.x, d.y);
  float bevel = smoothstep(0.004, 0.028, e);
  return vec4(bevel, e, hash12(id), hash12(id + 7.7));
}
void surface(inout Surf s) {
  vec3 P = vWPos;
  vec3 w = triWeights(vWNrm);
  vec4 bx = brickAt(P.zy + vec2(0.0, 0.07));
  vec4 by = brickAt(P.xz);
  vec4 bz = brickAt(P.xy);
  vec4 b = bx * w.x + by * w.y + bz * w.z;
  float mortar = 1.0 - smoothstep(0.006, 0.013, b.y);

  // brick palette: clay reds, soot browns, rare pale bricks
  vec3 clay = mix(vec3(0.30, 0.13, 0.08), vec3(0.42, 0.22, 0.14), b.z);
  clay = mix(clay, vec3(0.20, 0.15, 0.12), step(0.78, b.w));
  clay = mix(clay, vec3(0.46, 0.38, 0.30), step(0.95, b.w));
  float soot = fbm3(P * 0.45);
  clay *= 0.65 + 0.55 * soot;
  vec3 mortarCol = vec3(0.30, 0.29, 0.26) * (0.7 + 0.4 * fbm3(P * 3.0));
  vec3 col = mix(clay, mortarCol, mortar);

  // moss / algae creeping up from the floor and water
  float creep = fbm3(P * vec3(1.2, 0.6, 1.2));
  float moss = smoothstep(1.4, -0.2, P.y + creep * 1.2) * smoothstep(0.35, 0.65, fbm3(P * 2.5 + 3.0));
  col = mix(col, vec3(0.07, 0.10, 0.035), moss * 0.85);

  // wetness: near the floor + vertical drip streaks
  float streak = smoothstep(0.55, 0.85, vnoise3(vec3(P.x * 4.0, P.y * 0.18 - uTime * 0.01, P.z * 4.0)));
  float wet = clamp(smoothstep(1.8, -0.3, P.y) + streak * 0.8, 0.0, 1.0);
  col *= mix(1.0, 0.55, wet);
  // calcium / salt deposits
  float salt = smoothstep(0.78, 0.9, fbm3(P * vec3(2.0, 0.5, 2.0) + 11.0)) * (1.0 - wet);
  col = mix(col, vec3(0.55, 0.54, 0.5), salt * 0.5);

  float micro = uDetail > 0.5 ? (vnoise3(P * 38.0) - 0.5) * 0.0025 : 0.0;
  s.height = b.x * 0.006 + micro * (1.0 - mortar * 0.5);
  s.albedo = col;
  s.rough = mix(mix(0.88, 0.97, mortar), 0.2, wet * (1.0 - mortar * 0.6));
  s.metal = 0.0;
  s.ao = mix(1.0, 0.55, mortar);
}
`;

const CONCRETE = /* glsl */ `
void surface(inout Surf s) {
  vec3 P = vWPos;
  vec3 w = triWeights(vWNrm);
  float up = smoothstep(0.7, 0.95, vWNrm.y);
  float n3 = fbm3(P * 0.8);
  vec3 col = s.tint * (0.62 + 0.5 * n3);
  float stain = smoothstep(0.45, 0.75, fbm3(P * 0.22 + 5.0));
  col = mix(col, col * vec3(0.55, 0.5, 0.42), stain * 0.7);
  float h = 0.0;
  float wet = 0.0;

  float floorLevel = up * (1.0 - smoothstep(0.15, 0.35, P.y)); // only walkable floors get puddles & joints
  if (floorLevel > 0.0) {
    vec2 xz = P.xz;
    // slab joints every 2 m
    vec2 g = abs(fract(xz / 2.0 + 0.5) - 0.5) * 2.0;
    float joint = 1.0 - smoothstep(0.004, 0.012, min(g.x, g.y));
    // sparse hairline cracks
    vec3 v = voronoi2(xz * 0.7 + 13.0);
    float crackLine = 1.0 - smoothstep(0.0, 0.018, v.y - v.x);
    float crack = crackLine * smoothstep(0.58, 0.72, fbm2(xz * 0.35 + 2.0));
    // puddles: small, dark and mirror-like
    float pudN = fbm2(xz * 0.7 + 3.1) + (fbm2(xz * 3.0) - 0.5) * 0.12;
    float pud = smoothstep(0.62, 0.66, pudN);
    float damp = smoothstep(0.52, 0.62, pudN); // darker damp ring around puddles
    // boot grime + oil stains
    float grime = smoothstep(0.4, 0.9, fbm2(xz * vec2(0.4, 2.2)));
    col = mix(col, col * 0.7, grime * 0.4 * floorLevel);
    col = mix(col, vec3(0.04), max(joint * 0.8, crack * 0.65) * floorLevel);
    float rip = uDetail > 0.5 ? (vnoise2(xz * 9.0 + uTime * 0.4) - 0.5) * 0.0003 : 0.0;
    h += (-(joint + crack) * 0.003 + (uDetail > 0.5 ? (vnoise2(xz * 45.0) - 0.5) * 0.0015 : 0.0)) * (1.0 - pud) * floorLevel + rip * pud;
    col = mix(col, col * 0.7, damp * 0.4 * floorLevel);
    col = mix(col, col * 0.35, pud * floorLevel);
    wet = max(wet, max(pud, damp * 0.45) * floorLevel);
  } else {
    float pits = uDetail > 0.5 ? (vnoise3(P * 30.0) - 0.5) * 0.002 : 0.0;
    h += pits + (fbm3(P * 4.0) - 0.5) * 0.002;
  }

  // water-line stain on vertical faces inside channels
  float side = 1.0 - up;
  float band = smoothstep(-1.0, -0.6, P.y) * smoothstep(-0.25, -0.55, P.y);
  col = mix(col, vec3(0.08, 0.09, 0.04), band * side * 0.85);
  float submerged = smoothstep(-0.55, -0.9, P.y);
  col = mix(col, vec3(0.05, 0.05, 0.03), submerged * 0.9);
  wet = max(wet, clamp(smoothstep(0.4, -0.8, P.y), 0.0, 1.0) * side);
  wet = max(wet, smoothstep(0.55, 0.8, fbm3(P * 0.5 + 9.0)) * 0.5);

  col *= mix(1.0, 0.5, wet);
  s.albedo = col;
  s.height = h;
  s.rough = mix(0.88, 0.1, wet);

  // caustics: rippling light reflected off the water onto trench walls and beds
  float trench = smoothstep(-1.6, -1.05, P.y) * (1.0 - smoothstep(-0.2, -0.02, P.y));
  if (uDetail > 0.5 && trench > 0.0) {
    vec2 cp = P.xz * 1.7 + vec2(P.y * 0.8) + vec2(uTime * 0.21, uTime * 0.13);
    vec3 c1 = voronoi2(cp + vnoise2(cp * 0.5 + uTime * 0.1) * 0.6);
    float caustic = 1.0 - smoothstep(0.0, 0.14, c1.y - c1.x);
    s.emissive += vec3(0.32, 0.4, 0.27) * caustic * trench * 0.22;
  }
  s.metal = 0.0;
  s.ao = 1.0;
}
`;

const METAL = /* glsl */ `
uniform float uRustLo;
uniform float uRustHi;
uniform float uObjectSpace;
void surface(inout Surf s) {
  vec3 P = uObjectSpace > 0.5 ? vObjPos * 6.0 : vWPos;
  float n = fbm3(P * 2.2);
  float drip = vnoise3(vec3(P.x * 3.0, P.y * 0.4, P.z * 3.0));
  float r = n * 0.75 + drip * 0.35 + (uObjectSpace > 0.5 ? 0.0 : smoothstep(1.0, -0.5, P.y) * 0.25);
  float rust = smoothstep(uRustLo, uRustHi, r);
  float fine = fbm3(P * 14.0);
  vec3 rustCol = mix(vec3(0.20, 0.07, 0.025), vec3(0.48, 0.21, 0.07), fine);
  rustCol = mix(rustCol, vec3(0.12, 0.06, 0.03), smoothstep(0.6, 0.9, fbm3(P * 5.0 + 4.0)));
  vec3 paint = s.tint * (0.8 + 0.35 * fbm3(P * 1.3 + 2.0));
  // grime collects low and in recesses
  float grime = smoothstep(0.5, 0.85, fbm3(P * 0.9 + 8.0));
  paint = mix(paint, paint * 0.55, grime * 0.6);
  s.albedo = mix(paint, rustCol, rust);
  s.metal = mix(0.35, 0.15, rust);
  s.rough = mix(0.42 + grime * 0.25, 0.85, rust);
  s.height = rust * (fine - 0.5) * 0.004 + rust * 0.0008;
  s.ao = 1.0;
}
`;

const GRATE = /* glsl */ `
void surface(inout Surf s) {
  vec3 P = vWPos;
  if (abs(vWNrm.y) > 0.5) {
    vec2 g = vec2(fract(P.x / 0.06), fract(P.z / 0.06));
    float barA = step(0.72, g.x);
    float barB = step(0.72, g.y);
    if (barA < 0.5 && barB < 0.5) discard;
  }
  float rust = smoothstep(0.45, 0.75, fbm3(P * 3.0));
  s.albedo = mix(s.tint * 0.55, vec3(0.32, 0.14, 0.05), rust);
  s.metal = mix(0.6, 0.2, rust);
  s.rough = mix(0.45, 0.85, rust);
}
`;

const WOOD = /* glsl */ `
void surface(inout Surf s) {
  vec3 P = vWPos;
  vec3 w = triWeights(vWNrm);
  // planks run horizontally; grain stretched along them
  float along = w.x > w.z ? P.z : P.x;
  float plank = floor(P.y / 0.16);
  float edge = abs(fract(P.y / 0.16) - 0.5) * 2.0;
  float seam = smoothstep(0.92, 0.98, edge) * (1.0 - w.y);
  float grain = fbm2(vec2(along * 1.5 + plank * 13.0, P.y * 40.0));
  vec3 col = s.tint * (0.65 + 0.55 * grain) * (0.85 + 0.3 * hash11(plank));
  float rot = smoothstep(0.55, 0.85, fbm3(P * 1.5 + 3.0));
  col = mix(col, vec3(0.12, 0.1, 0.06), rot * 0.6);
  col = mix(col, vec3(0.05), seam);
  s.albedo = col;
  s.rough = 0.8;
  s.metal = 0.0;
  s.height = (grain - 0.5) * 0.001 - seam * 0.003;
}
`;

const SCREEN = /* glsl */ `
void surface(inout Surf s) {
  vec3 P = vWPos;
  float scan = 0.82 + 0.18 * sin(P.y * 520.0);
  float rows = step(0.5, hash12(floor(vec2(P.x * 26.0 + P.z * 26.0, P.y * 40.0)))) * 0.25;
  float flick = 0.92 + 0.08 * sin(uTime * 37.0 + P.x * 3.0);
  s.albedo = s.tint * (0.9 + rows) * scan * flick * 1.6;
}
`;

const WATER = /* glsl */ `
uniform vec2 uFlow;
uniform vec4 uRect; // center xz, half extents
float waterH(vec2 p) {
  float t = uTime;
  vec2 f = uFlow;
  float h = vnoise2(p * 1.1 - f * t * 0.7) * 0.5;
  h += vnoise2(p * 2.6 + vec2(1.7, 9.2) - f * t * 1.25) * 0.3;
  h += vnoise2(p * 6.3 + vec2(t * 0.15, -t * 0.1) - f * t * 2.0) * 0.2;
  return h;
}
void surface(inout Surf s) {
  vec2 p = vWPos.xz;
  float e = 0.04;
  float h0 = waterH(p);
  float hx = waterH(p + vec2(e, 0.0));
  float hz = waterH(p + vec2(0.0, e));
  float k = 0.16;
  s.wn = normalize(vec3(-(hx - h0) / e * k, 1.0, -(hz - h0) / e * k));
  s.useWN = 1.0;
  vec2 drift = uFlow * uTime * 0.45;
  float scum = smoothstep(0.52, 0.78, vnoise2(p * 0.7 - drift)) * smoothstep(0.35, 0.7, vnoise2(p * 3.1 - drift * 1.1));
  // foam along the channel walls
  vec2 d2 = uRect.zw - abs(p - uRect.xy);
  float edge = min(d2.x, d2.y);
  float foam = (1.0 - smoothstep(0.0, 0.35, edge)) * smoothstep(0.35, 0.75, vnoise2(p * 4.0 - drift * 2.0));
  float m = clamp(scum + foam, 0.0, 1.0);
  vec3 murk = mix(vec3(0.03, 0.035, 0.018), vec3(0.06, 0.06, 0.03), h0);
  s.albedo = mix(murk, vec3(0.24, 0.23, 0.17), m);
  s.rough = mix(0.035, 0.55, m);
  s.metal = 0.0;
}
`;

const SKY = /* glsl */ `
void surface(inout Surf s) {
  float n = fbm2(vWPos.xz * 2.0 + uTime * 0.03);
  s.albedo = vec3(2.2, 2.6, 3.2) * (0.8 + 0.4 * n);
}
`;

export function createWorldMaterials(quality) {
  const shadows = quality.shadowLights > 0;
  const mats = {
    brick: surfaceMaterial({ key: 'brick', params: { vertexColors: true }, surfaceGLSL: BRICK }),
    concrete: surfaceMaterial({ key: 'concrete', params: { vertexColors: true, envMapIntensity: 0.55 }, surfaceGLSL: CONCRETE }),
    rust: surfaceMaterial({
      key: 'metal',
      params: { vertexColors: true },
      uniforms: { uRustLo: { value: 0.25 }, uRustHi: { value: 0.55 }, uObjectSpace: { value: 0 } },
      surfaceGLSL: METAL,
    }),
    paint: surfaceMaterial({
      key: 'metal',
      params: { vertexColors: true },
      uniforms: { uRustLo: { value: 0.62 }, uRustHi: { value: 0.72 }, uObjectSpace: { value: 0 } },
      surfaceGLSL: METAL,
    }),
    grate: surfaceMaterial({ key: 'grate', params: { vertexColors: true, side: THREE.DoubleSide }, surfaceGLSL: GRATE }),
    wood: surfaceMaterial({ key: 'wood', params: { vertexColors: true }, surfaceGLSL: WOOD }),
    screen: surfaceMaterial({ key: 'screen', type: 'basic', params: { vertexColors: true }, surfaceGLSL: SCREEN }),
    sky: surfaceMaterial({ key: 'sky', type: 'basic', params: {}, surfaceGLSL: SKY }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(3.2, 3.2, 3.2) }),
    dark: new THREE.MeshBasicMaterial({ color: '#030303' }),
  };
  void shadows;
  return mats;
}

export function createWaterMaterial(w) {
  return surfaceMaterial({
    key: 'water',
    type: 'physical',
    params: { color: '#ffffff', roughness: 0.05, metalness: 0, ior: 1.33, specularIntensity: 1, envMapIntensity: 1.4 },
    uniforms: {
      uFlow: { value: new THREE.Vector2(w.flow[0], w.flow[1]) },
      uRect: { value: new THREE.Vector4(w.x, w.z, w.w / 2, w.d / 2) },
    },
    surfaceGLSL: WATER,
  });
}

// ─────────────────────────── character surfaces ───────────────────────────

const SKIN = /* glsl */ `
uniform vec3 uSkin;
uniform vec3 uSkinDark;
uniform vec3 uBelly;
uniform vec3 uBeak; // zStart, zFull, yTop (rest pose)
void surface(inout Surf s) {
  vec3 p = vObjPos;
  float headZone = smoothstep(1.56, 1.64, p.y);
  float neckZone = smoothstep(1.4, 1.48, p.y) * (1.0 - smoothstep(1.6, 1.66, p.y));
  // small pebbly scales on the body, finer on the head, larger plates on the forelimb fronts
  float armFront = smoothstep(0.25, 0.28, abs(p.x)) * step(0.86, p.y) * (1.0 - step(1.44, p.y)) * smoothstep(-0.2, 0.5, vObjNrm.z);
  float legFront = (1.0 - step(0.9, p.y)) * smoothstep(0.15, 0.7, vObjNrm.z);
  float big = max(armFront, legFront);
  // Blend fixed-frequency cell layers. (Varying the frequency in space would multiply
  // the absolute coordinate and smear the cells into noise in transition bands.)
  vec3 v = voronoi3(p * 88.0);
  if (headZone > 0.001) v = mix(v, voronoi3(p * 150.0), headZone);
  if (big > 0.001) v = mix(v, voronoi3(p * 42.0), big);
  float freq = mix(mix(88.0, 150.0, headZone), 42.0, big);
  float edge = v.y - v.x;
  float scale = smoothstep(0.0, 0.28, edge);
  float dome = scale * (1.0 - v.x * 0.5);
  // anti-alias: fade cell detail once cells get smaller than ~2 pixels
  float px = length(fwidth(p)) * freq;
  float aa = smoothstep(0.12, 0.45, px);
  scale = mix(scale, 0.8, aa);
  dome = mix(dome, 0.55, aa);

  // pale underside: throat, chin, inner limbs
  float under = smoothstep(-0.15, -0.65, vObjNrm.y);
  float throat = smoothstep(0.2, 0.75, vObjNrm.z) * smoothstep(1.4, 1.48, p.y) * (1.0 - smoothstep(1.66, 1.72, p.y)) * (1.0 - smoothstep(0.07, 0.12, abs(p.x)));
  float belly = clamp(max(under * 0.75, throat), 0.0, 1.0);

  vec3 base = mix(uSkin, uBelly, belly);
  base *= 0.86 + 0.28 * mix(v.z, 0.5, aa);
  // large-scale mottling + yellowish head stripes
  float mott = smoothstep(0.48, 0.78, fbm3(p * 6.0));
  base = mix(base, uSkinDark, mott * 0.5 * (1.0 - belly));
  float stripeN = fbm3(p * 18.0);
  float stripes = smoothstep(0.86, 0.97, sin(p.z * 120.0 + p.y * 60.0 + stripeN * 5.0) * 0.5 + 0.5) * headZone * (1.0 - belly);
  base = mix(base, uBelly * 1.15, stripes * 0.45);
  // soft creases between scales
  base = mix(base * 0.62, base, 0.45 + 0.55 * scale);

  // neck folds (anti-aliased)
  float foldF = 70.0;
  float folds = sin(p.y * foldF + stripeN * 3.0) * 0.5 + 0.5;
  folds = mix(folds, 0.5, smoothstep(0.3, 0.8, length(fwidth(p)) * foldF));
  base *= 1.0 - neckZone * (1.0 - folds) * 0.25;

  // keratin beak
  float beak = smoothstep(uBeak.x, uBeak.y, p.z) * smoothstep(uBeak.z + 0.004, uBeak.z - 0.006, p.y) * step(1.58, p.y);
  float beakStreak = fbm3(vec3(p.x * 220.0, p.y * 40.0, p.z * 90.0));
  vec3 keratin = mix(vec3(0.07, 0.065, 0.045), vec3(0.28, 0.24, 0.14), beakStreak * 0.6 + smoothstep(uBeak.y, uBeak.y + 0.03, p.z) * 0.4);

  s.albedo = mix(base, keratin, beak);
  s.height = mix(dome * 0.0007 + folds * neckZone * 0.0009, (beakStreak - 0.5) * 0.0003, beak);
  s.rough = mix(mix(0.72, 0.42, scale), 0.3, beak);
  s.metal = 0.0;
  s.ao = mix(0.7 + 0.3 * scale, 1.0, beak);
  // faint subsurface warmth in thin, pale areas
  s.emissive = uBelly * 0.01 * belly * (1.0 - beak);
}
`;

const LID = /* glsl */ `
uniform vec3 uSkin;
uniform vec3 uSkinDark;
void surface(inout Surf s) {
  vec3 p = vObjPos;
  float w = sin(length(p.xz) * 900.0) * 0.5 + 0.5;
  s.albedo = mix(uSkinDark, uSkin, 0.55 + 0.25 * w);
  s.rough = 0.5;
  s.height = w * 0.00015;
}
`;

const SHELL = /* glsl */ `
uniform vec2 uSeeds[37];
uniform vec3 uShell;
uniform vec3 uShellDark;
uniform vec3 uShellLight;
uniform float uCrack;
void surface(inout Surf s) {
  vec2 q = vObjPos.xy;
  float f1 = 9.0, f2 = 9.0;
  int id = 0;
  vec2 c1 = vec2(0.0);
  for (int i = 0; i < 37; i++) {
    float d = distance(q, uSeeds[i]);
    if (d < f1) { f2 = f1; f1 = d; id = i; c1 = uSeeds[i]; }
    else if (d < f2) { f2 = d; }
  }
  float seam = smoothstep(0.0, 0.03, f2 - f1);
  // impact cracks (dead turtles): voronoi fracture lines radiating from a hit point
  if (uCrack > 0.0) {
    vec3 cv = voronoi2(q * 9.0 + 3.0);
    float near = smoothstep(0.75, 0.1, length(q - vec2(0.15, 0.2)));
    float crack = (1.0 - smoothstep(0.0, 0.05, cv.y - cv.x)) * near * uCrack;
    seam = min(seam, 1.0 - crack);
  }
  float fid = float(id);
  float rings = sin((f2 - f1) * 140.0 + fbm2(q * 9.0 + fid) * 2.5) * 0.5 + 0.5;
  vec2 dir = q - c1;
  float ang = atan(dir.y, dir.x);
  float streak = fbm2(vec2(ang * 3.0 + fid * 3.1, length(dir) * 3.0));
  float hid = hash11(fid * 13.1 + 1.0);

  vec3 col = mix(uShellDark, uShell, 0.35 + 0.65 * streak);
  col = mix(col, uShellLight, smoothstep(0.16, 0.0, f1) * 0.55);
  col *= 0.8 + 0.4 * hid;
  col *= 0.9 + 0.12 * rings;
  float grime = smoothstep(0.45, 0.8, fbm2(q * 3.5 + 7.0));
  col = mix(col, col * 0.5, grime * 0.55);
  // algae on the lower shell edge
  float algae = smoothstep(-0.2, -0.8, q.y) * smoothstep(0.5, 0.75, fbm2(q * 6.0 + 2.0));
  col = mix(col, vec3(0.08, 0.11, 0.04), algae * 0.7);
  col = mix(uShellDark * 0.45, col, seam);
  // scratches
  float scratch = smoothstep(0.93, 1.0, vnoise2(vec2(q.x * 60.0 + q.y * 25.0, q.y * 2.0 + fid)));
  col = mix(col, uShellLight * 1.2, scratch * 0.35);

  s.albedo = col;
  s.height = seam * 0.004 + rings * 0.0005 * seam - scratch * 0.0004;
  s.rough = mix(0.75, 0.42, seam) + grime * 0.2 + algae * 0.1;
  s.metal = 0.0;
  s.ao = 0.5 + 0.5 * seam;
}
`;

const PLASTRON = /* glsl */ `
uniform vec3 uPlastron;
uniform vec3 uShellDark;
void surface(inout Surf s) {
  vec2 q = vObjPos.xy;
  float dy = min(min(abs(q.y + 0.58), abs(q.y + 0.2)), min(abs(q.y - 0.18), abs(q.y - 0.55)));
  float wav = (fbm2(q * 6.0) - 0.5) * 0.04;
  float d = min(abs(q.x + wav), dy + wav);
  float rim = abs(length(q) - 0.9);
  d = min(d, rim);
  float seam = smoothstep(0.0, 0.018, d);
  float growth = sin(d * 260.0 + fbm2(q * 8.0) * 3.0) * 0.5 + 0.5;
  vec3 col = uPlastron * 0.72 * (0.78 + 0.3 * fbm2(q * 5.0)) * (0.92 + 0.08 * growth);
  float dirt = smoothstep(0.35, 0.8, fbm2(q * 3.0 + 4.0));
  col = mix(col, col * vec3(0.5, 0.45, 0.35), dirt * 0.7);
  float blotch = smoothstep(0.62, 0.8, fbm2(q * 7.0 + 9.0));
  col = mix(col, uShellDark * 1.4, blotch * 0.45);
  col = mix(mix(uShellDark, col, 0.35), col, seam);
  s.albedo = col;
  s.height = seam * 0.0025 + growth * 0.0003;
  s.rough = mix(0.75, 0.52, seam) + dirt * 0.15;
  s.ao = 0.65 + 0.35 * seam;
}
`;

const KERATIN = /* glsl */ `
void surface(inout Surf s) {
  vec3 p = vObjPos;
  float streak = fbm3(vec3(p.x * 120.0, p.y * 20.0, p.z * 120.0));
  s.albedo = s.tint * (0.7 + 0.5 * streak);
  s.rough = 0.35 + streak * 0.2;
  s.height = (streak - 0.5) * 0.0006;
}
`;

const LEATHER = /* glsl */ `
void surface(inout Surf s) {
  vec3 p = vObjPos;
  float n = fbm3(p * 60.0);
  float scuff = smoothstep(0.6, 0.85, fbm3(p * 12.0));
  s.albedo = mix(s.tint * (0.75 + 0.4 * n), s.tint * 1.6, scuff * 0.4);
  s.rough = 0.55 + 0.25 * n;
  s.height = (n - 0.5) * 0.0007;
}
`;

const shellSeeds = (() => {
  const seeds = [];
  // vertebral row down the spine
  for (const y of [-0.7, -0.36, 0, 0.36, 0.68]) seeds.push(new THREE.Vector2(0, y));
  // costal scutes, 4 per side
  for (const sx of [-1, 1]) for (const y of [-0.55, -0.2, 0.15, 0.5]) seeds.push(new THREE.Vector2(sx * 0.48, y * 1.05));
  // marginal ring
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2 + Math.PI / 24;
    seeds.push(new THREE.Vector2(Math.cos(a) * 0.97, Math.sin(a) * 0.97));
  }
  return seeds;
})();

const charCache = new Map();
/** Character materials for a skin (cached per skin id; `cracked` = body variant). */
export function createTurtleMaterials(skin, { cracked = false } = {}) {
  const cacheKey = `${skin.id}${cracked ? ':cracked' : ''}`;
  if (charCache.has(cacheKey)) return charCache.get(cacheKey);
  const c = (hex) => new THREE.Color(hex);
  const mats = {
    skin: surfaceMaterial({
      key: 'turtleSkin',
      type: 'physical',
      params: { roughness: 0.6, clearcoat: 0.25, clearcoatRoughness: 0.45, sheen: 0.6, sheenRoughness: 0.5, sheenColor: c(skin.belly).multiplyScalar(0.5) },
      uniforms: {
        uSkin: { value: c(skin.skin) },
        uSkinDark: { value: c(skin.skinDark) },
        uBelly: { value: c(skin.belly) },
        uBeak: { value: new THREE.Vector3(BEAK.zStart, BEAK.zFull, BEAK.yTop) },
      },
      surfaceGLSL: SKIN,
      bumpFade: [3, 12],
    }),
    lid: surfaceMaterial({
      key: 'turtleLid',
      type: 'physical',
      params: { roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.3 },
      uniforms: { uSkin: { value: c(skin.skin) }, uSkinDark: { value: c(skin.skinDark) } },
      surfaceGLSL: LID,
      bumpFade: [2, 6],
    }),
    shell: surfaceMaterial({
      key: 'turtleShell',
      type: 'physical',
      params: { roughness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.28, side: THREE.DoubleSide },
      uniforms: {
        uSeeds: { value: shellSeeds },
        uShell: { value: c(skin.shell) },
        uShellDark: { value: c(skin.shellDark) },
        uShellLight: { value: c(skin.shellLight) },
        uCrack: { value: cracked ? 1 : 0 },
      },
      surfaceGLSL: SHELL,
      bumpFade: [4, 14],
    }),
    plastron: surfaceMaterial({
      key: 'turtlePlastron',
      type: 'physical',
      params: { roughness: 0.6, clearcoat: 0.35, clearcoatRoughness: 0.4 },
      uniforms: { uPlastron: { value: c(skin.plastron) }, uShellDark: { value: c(skin.shellDark) } },
      surfaceGLSL: PLASTRON,
      bumpFade: [4, 14],
    }),
    keratin: surfaceMaterial({
      key: 'keratin',
      type: 'physical',
      params: { color: '#3a3428', roughness: 0.4, clearcoat: 0.5, clearcoatRoughness: 0.3 },
      surfaceGLSL: KERATIN,
      bumpFade: [2, 8],
    }),
    helmet: surfaceMaterial({
      key: 'helmetPaint',
      params: { color: skin.helmet, roughness: 0.45, metalness: 0.2 },
      uniforms: { uRustLo: { value: 0.72 }, uRustHi: { value: 0.8 }, uObjectSpace: { value: 1 } },
      surfaceGLSL: METAL,
      bumpFade: [3, 12],
    }),
    leather: surfaceMaterial({
      key: 'leather',
      params: { color: skin.belt, roughness: 0.6 },
      surfaceGLSL: LEATHER,
      bumpFade: [2, 8],
    }),
    steel: new THREE.MeshStandardMaterial({ color: '#8a8d8f', metalness: 0.9, roughness: 0.32 }),
    darkRubber: new THREE.MeshStandardMaterial({ color: '#1b1c1c', roughness: 0.85 }),
    lens: new THREE.MeshBasicMaterial({ color: c(skin.lamp).multiplyScalar(4) }),
    mouth: new THREE.MeshStandardMaterial({ color: '#0d0b08', roughness: 0.6 }),
    eye: createEyeMaterial(),
  };
  charCache.set(cacheKey, mats);
  return mats;
}

const ghostCache = new Map();
/** Translucent spirit material (works on skinned meshes). */
export function getGhostMaterial(skin) {
  if (ghostCache.has(skin.id)) return ghostCache.get(skin.id);
  const m = new THREE.MeshStandardMaterial({
    color: new THREE.Color(skin.skin).lerp(new THREE.Color('#bfe6ff'), 0.5),
    emissive: new THREE.Color('#8fd0ff'),
    emissiveIntensity: 0.45,
    roughness: 0.35,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  m.onBeforeCompile = (shader) => {
    // fresnel rim: edges glow, faces fade
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `#include <dithering_fragment>
       float rim = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition)));
       gl_FragColor.rgb += vec3(0.45, 0.75, 1.0) * pow(rim, 2.0) * 0.8;
       gl_FragColor.a = clamp(opacity * 0.4 + pow(rim, 1.5) * 0.75, 0.0, 0.85);`,
    );
  };
  m.customProgramCacheKey = () => 'ghost';
  ghostCache.set(skin.id, m);
  return m;
}

let eyeMat;
function createEyeMaterial() {
  if (eyeMat) return eyeMat;
  const W = 256;
  const H = 128;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  g.fillStyle = '#2e2212';
  g.fillRect(0, 0, W, H);
  const cx = W * 0.25;
  const cy = H * 0.5;
  const R = (W / (2 * Math.PI)) * 1.15; // ~65° iris
  const grad = g.createRadialGradient(cx, cy, R * 0.15, cx, cy, R);
  grad.addColorStop(0, '#d9a441');
  grad.addColorStop(0.55, '#8a5a1c');
  grad.addColorStop(0.9, '#3a2510');
  grad.addColorStop(1, '#120c06');
  g.fillStyle = grad;
  g.beginPath();
  g.arc(cx, cy, R, 0, Math.PI * 2);
  g.fill();
  // iris fibers
  g.strokeStyle = 'rgba(30,18,6,0.5)';
  g.lineWidth = 1;
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * R * 0.35, cy + Math.sin(a) * R * 0.35);
    g.lineTo(cx + Math.cos(a) * R * 0.95, cy + Math.sin(a) * R * 0.95);
    g.stroke();
  }
  // pupil (horizontal ellipse like many turtles)
  g.fillStyle = '#020202';
  g.beginPath();
  g.ellipse(cx, cy, R * 0.42, R * 0.3, 0, 0, Math.PI * 2);
  g.fill();
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  eyeMat = new THREE.MeshPhysicalMaterial({ map: tex, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.02, ior: 1.4 });
  return eyeMat;
}
