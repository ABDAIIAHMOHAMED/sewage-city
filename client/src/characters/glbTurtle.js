// "Turtle Monk" by magiccc — CC BY 4.0 — https://sketchfab.com/3d-models/turtle-monk-094a3cdb0879426c8e3b9301b7f39bc5
// (based on Steven Yaffe's art). Modified for Sewage City: rigged in code, necklace recoloured per player,
// textures re-encoded.
//
// The model ships as a single static mesh without a skeleton. At load time we:
//   1. normalise it (1.75 m tall, feet on y = 0, facing +z),
//   2. split it into connected parts and classify them (body, trousers, feet, prayer beads, staff…),
//   3. fit the same 19-bone skeleton the procedural turtle uses (so TurtleAnimator drives it unchanged),
//   4. compute smooth distance-based skin weights for the body/trousers and bind rigid parts to one bone,
//   5. tag the prayer beads so the shader can tint the necklace with each player's colour.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

export const TURTLE_HEIGHT = 1.75;
export const MODEL_CREDIT = {
  title: 'Turtle Monk',
  author: 'magiccc',
  url: 'https://sketchfab.com/3d-models/turtle-monk-094a3cdb0879426c8e3b9301b7f39bc5',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  note: "based on Steven Yaffe's art; rigged, recoloured and compressed for Sewage City",
};

// Joint positions measured on the normalised model (orthographic front + side views on a 10 cm grid).
// Same names / order / parents as the procedural turtle's skeleton.
const BONES = [
  ['root', -1, [0, 0, 0]],
  ['hips', 0, [0, 0.92, -0.15]],
  ['spine', 1, [0, 1.08, -0.16]],
  ['chest', 2, [0, 1.25, -0.15]],
  ['neck', 3, [0, 1.45, -0.1]],
  ['head', 4, [0, 1.58, -0.06]],
  ['upperArm.L', 3, [0.3, 1.24, -0.15]],
  ['foreArm.L', 6, [0.42, 1.0, -0.1]],
  ['hand.L', 7, [0.36, 0.79, -0.02]],
  ['upperArm.R', 3, [-0.31, 1.24, -0.15]],
  ['foreArm.R', 9, [-0.42, 1.0, -0.05]],
  ['hand.R', 10, [-0.25, 0.89, 0.13]],
  ['thigh.L', 1, [0.15, 0.88, -0.16]],
  ['shin.L', 12, [0.24, 0.48, -0.14]],
  ['foot.L', 13, [0.28, 0.14, -0.12]],
  ['thigh.R', 1, [-0.15, 0.88, -0.16]],
  ['shin.R', 15, [-0.24, 0.48, -0.14]],
  ['foot.R', 16, [-0.27, 0.14, -0.12]],
  ['tail', 1, [0, 0.85, -0.4]],
];
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));
const V = (a) => new THREE.Vector3(...a);
const BIND = BONES.map((b) => V(b[2]));
// segment end for every bone (child joint, or an explicit tip for leaf bones)
const TIPS = {
  hips: BIND[BI.spine],
  spine: BIND[BI.chest],
  chest: BIND[BI.neck],
  neck: BIND[BI.head],
  head: V([0, 1.76, 0.02]),
  'upperArm.L': BIND[BI['foreArm.L']],
  'foreArm.L': BIND[BI['hand.L']],
  'hand.L': V([0.33, 0.66, 0.02]),
  'upperArm.R': BIND[BI['foreArm.R']],
  'foreArm.R': BIND[BI['hand.R']],
  'hand.R': V([-0.18, 0.83, 0.26]),
  'thigh.L': BIND[BI['shin.L']],
  'shin.L': BIND[BI['foot.L']],
  'foot.L': V([0.3, 0.03, 0.14]),
  'thigh.R': BIND[BI['shin.R']],
  'shin.R': BIND[BI['foot.R']],
  'foot.R': V([-0.27, 0.03, 0.14]),
  tail: V([0, 0.8, -0.5]),
};
const SEGS = BONES.map(([name], i) => (TIPS[name] ? { i, name, a: BIND[i], b: TIPS[name] } : null)).filter(Boolean);
const segOf = (name) => SEGS.find((s) => s.name === name);

const _ab = new THREE.Vector3();
const _ap = new THREE.Vector3();
function segDist(p, s) {
  _ab.subVectors(s.b, s.a);
  _ap.subVectors(p, s.a);
  const t = Math.max(0, Math.min(1, _ap.dot(_ab) / _ab.lengthSq()));
  return _ap.addScaledVector(_ab, -t).length();
}

/** Bake node transforms, scale to TURTLE_HEIGHT, feet on y=0, centred between the feet, facing +z. */
function normalizedGeometry(scene) {
  scene.updateMatrixWorld(true);
  let src = null;
  scene.traverse((o) => o.isMesh && !src && (src = o));
  const geo = src.geometry.clone();
  geo.applyMatrix4(src.matrixWorld);
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const k = TURTLE_HEIGHT / (box.max.y - box.min.y);
  const pos = geo.attributes.position;
  const footY = box.min.y + (box.max.y - box.min.y) * 0.04;
  let sx = 0;
  let sz = 0;
  let n = 0;
  for (let i = 0; i < pos.count; i++) {
    if (pos.getY(i) > footY) continue;
    sx += pos.getX(i);
    sz += pos.getZ(i);
    n++;
  }
  geo.translate(-(n ? sx / n : 0), -box.min.y, -(n ? sz / n : 0));
  geo.scale(k, k, k);
  return { geo, material: src.material };
}

/** For the dev model viewer. */
export function normalizeTurtleScene(scene) {
  const { geo, material } = normalizedGeometry(scene);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, material));
  return g;
}

/** Connected parts (vertices welded by position so UV seams don't split parts). */
function components(geo) {
  const pos = geo.attributes.position;
  const parent = new Int32Array(pos.count).map((_, i) => i);
  const find = (a) => {
    while (parent[a] !== a) a = parent[a] = parent[parent[a]];
    return a;
  };
  const union = (a, b) => {
    a = find(a);
    b = find(b);
    if (a !== b) parent[a] = b;
  };
  const weld = new Map();
  for (let i = 0; i < pos.count; i++) {
    const key = `${Math.round(pos.getX(i) * 4000)},${Math.round(pos.getY(i) * 4000)},${Math.round(pos.getZ(i) * 4000)}`;
    if (weld.has(key)) union(i, weld.get(key));
    else weld.set(key, i);
  }
  const idx = geo.index.array;
  for (let i = 0; i < idx.length; i += 3) {
    union(idx[i], idx[i + 1]);
    union(idx[i], idx[i + 2]);
  }
  const map = new Map();
  for (let i = 0; i < pos.count; i++) {
    const r = find(i);
    if (!map.has(r)) map.set(r, { verts: [], min: V([9, 9, 9]), max: V([-9, -9, -9]), c: new THREE.Vector3() });
    const c = map.get(r);
    c.verts.push(i);
    const p = V([pos.getX(i), pos.getY(i), pos.getZ(i)]);
    c.min.min(p);
    c.max.max(p);
    c.c.add(p);
  }
  const list = [...map.values()];
  for (const c of list) {
    c.c.divideScalar(c.verts.length);
    c.size = new THREE.Vector3().subVectors(c.max, c.min);
  }
  return list.sort((a, b) => b.verts.length - a.verts.length);
}

const TORSO = ['hips', 'spine', 'chest', 'neck', 'head'];
const UPPER = ['hips', 'spine', 'chest', 'neck', 'head', 'upperArm.L', 'foreArm.L', 'hand.L', 'upperArm.R', 'foreArm.R', 'hand.R'];
const LOWER = ['hips', 'thigh.L', 'shin.L', 'thigh.R', 'shin.R'];

/** Smooth skin weights from distance to the allowed bone segments (top 4, inverse-power falloff). */
function smoothWeights(p, allowed, out) {
  const cands = [];
  for (const name of allowed) {
    // keep left/right limbs on their own side of the body
    if (name.endsWith('.L') && p.x < -0.06) continue;
    if (name.endsWith('.R') && p.x > 0.06) continue;
    const d = segDist(p, segOf(name));
    cands.push([BI[name], 1 / Math.pow(d * d + 0.0004, 3)]);
  }
  cands.sort((a, b) => b[1] - a[1]);
  const top = cands.slice(0, 4);
  const sum = top.reduce((s, c) => s + c[1], 0);
  for (let k = 0; k < 4; k++) {
    out.idx[k] = top[k]?.[0] ?? 0;
    out.w[k] = top[k] ? top[k][1] / sum : 0;
  }
}

/** Which single bone a rigid part follows. */
function rigidBone(comp, pos) {
  const p = new THREE.Vector3();
  const minDist = (name) => {
    let best = Infinity;
    for (let j = 0; j < comp.verts.length; j += 3) {
      p.fromBufferAttribute(pos, comp.verts[j]);
      best = Math.min(best, segDist(p, segOf(name)));
    }
    return best;
  };
  if (comp.c.y < 0.22) return comp.c.x >= 0 ? 'foot.L' : 'foot.R'; // feet, toe claws
  for (const hand of ['hand.L', 'hand.R']) if (minDist(hand) < 0.06) return hand; // held staff, finger claws
  let best = 'chest';
  let bd = Infinity;
  for (const name of TORSO) {
    const d = segDist(comp.c, segOf(name));
    if (d < bd) {
      bd = d;
      best = name;
    }
  }
  return best;
}

/** Build the shared skinned geometry + material from the loaded glTF scene. */
function buildBase(gltf) {
  const { geo, material } = normalizedGeometry(gltf.scene);
  const pos = geo.attributes.position;
  const comps = components(geo);
  const skinIndex = new Uint16Array(pos.count * 4);
  const skinWeight = new Float32Array(pos.count * 4);
  const tint = new Float32Array(pos.count);
  const tmp = { idx: [0, 0, 0, 0], w: [0, 0, 0, 0] };
  const p = new THREE.Vector3();

  // prayer beads: the biggest group of identical, round parts high on the body
  const round = comps.filter((c) => c.c.y > 1.1 && c.size.y > 0.12 && Math.min(c.size.x, c.size.y, c.size.z) / Math.max(c.size.x, c.size.y, c.size.z) > 0.9);
  const groups = new Map();
  for (const c of round) {
    const key = Math.round(c.size.y * 100);
    groups.set(key, [...(groups.get(key) ?? []), c]);
  }
  const beads = new Set([...groups.values()].sort((a, b) => b.length - a.length)[0] ?? []);

  const body = comps[0];
  const trousers = comps.find((c) => c !== body && c.c.y < 0.75 && c.size.y > 0.6 && c.verts.length > 300);
  const classes = { body: 1, trousers: trousers ? 1 : 0, beads: beads.size, rigid: 0, scarf: 0 };

  for (const c of comps) {
    let mode = 'rigid';
    let allowed = null;
    if (c === body) {
      mode = 'smooth';
      allowed = UPPER;
    } else if (c === trousers) {
      mode = 'smooth';
      allowed = LOWER;
    } else if (c.verts.length > 800 && c.c.y > 1.1) {
      mode = 'smooth'; // scarf / collar wrapped around the neck
      allowed = TORSO;
      classes.scarf++;
    }
    if (mode === 'smooth') {
      for (const v of c.verts) {
        p.fromBufferAttribute(pos, v);
        smoothWeights(p, allowed, tmp);
        for (let k = 0; k < 4; k++) {
          skinIndex[v * 4 + k] = tmp.idx[k];
          skinWeight[v * 4 + k] = tmp.w[k];
        }
      }
    } else {
      classes.rigid++;
      const bone = beads.has(c) ? 'chest' : rigidBone(c, pos);
      for (const v of c.verts) {
        skinIndex[v * 4] = BI[bone];
        skinWeight[v * 4] = 1;
        if (beads.has(c)) tint[v] = 1;
      }
    }
  }
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  geo.setAttribute('aTint', new THREE.Float32BufferAttribute(tint, 1));
  geo.computeBoundingSphere();
  if (import.meta.env?.DEV) console.info('[turtle-monk] rigged', { parts: comps.length, ...classes });
  return { geo, material };
}

let base = null;
let loading = null;
const loadedUrl = { url: null };

/** Load + rig once (shared geometry for every turtle). */
export function loadTurtleModel(url) {
  if (base && loadedUrl.url === url) return Promise.resolve(base);
  if (loading) return loading;
  loading = new GLTFLoader()
    .loadAsync(url)
    .then((gltf) => {
      base = buildBase(gltf);
      loadedUrl.url = url;
      return base;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}
export const getTurtleBase = () => base;

const matCache = new Map();
function monkMaterial(skin) {
  if (matCache.has(skin.id)) return matCache.get(skin.id);
  const m = base.material.clone();
  m.side = THREE.FrontSide;
  const uTint = { value: new THREE.Color(skin.helmet) };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTint = uTint;
    shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float aTint;\nvarying float vTint;\nvoid main() {\n  vTint = aTint;');
    shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform vec3 uTint;\nvarying float vTint;\nvoid main() {').replace(
      '#include <map_fragment>',
      /* glsl */ `#include <map_fragment>
      if (vTint > 0.5) {
        // necklace in the player's colour, keeping the beads' painted shading
        float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
        diffuseColor.rgb = uTint * (0.18 + 2.2 * l);
      }`,
    );
  };
  m.customProgramCacheKey = () => 'turtle-monk';
  matCache.set(skin.id, m);
  return m;
}

/** Same interface as createTurtle(): { group, bones, eyelids, headlampAnchor, dispose }. */
export function createMonkTurtle(skin) {
  const group = new THREE.Group();
  group.name = `monk-${skin.id}`;
  const bones = BONES.map(([name]) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  BONES.forEach(([, parent, p], i) => {
    const pp = parent >= 0 ? BONES[parent][2] : [0, 0, 0];
    bones[i].position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    if (parent >= 0) bones[parent].add(bones[i]);
  });
  bones[0].updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  group.add(bones[0]);
  const mesh = new THREE.SkinnedMesh(base.geo, monkMaterial(skin));
  mesh.bind(skeleton, new THREE.Matrix4());
  mesh.frustumCulled = false;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  // light source on the forehead (gameplay light; the monk has no helmet lamp to draw)
  const headlampAnchor = new THREE.Object3D();
  headlampAnchor.position.set(0, 1.74 - 1.58, 0.1 + 0.06);
  bones[BI.head].add(headlampAnchor);
  return {
    group,
    bones: Object.fromEntries(bones.map((b) => [b.name, b])),
    eyelids: [],
    headlampAnchor,
    monk: true,
    dispose() {
      skeleton.dispose();
    },
  };
}
