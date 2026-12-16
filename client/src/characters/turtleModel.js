// Procedural, skinned turtle engineer built entirely in code.
// Body = one SkinnedMesh with smooth weights over a 19-bone skeleton.
// Shell, plastron, beak, eyes, lids and gear are rigid meshes parented to bones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { createTurtleMaterials } from '../shaders/materials.js';
import { HEAD } from './turtleDims.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// name, parent, bind-pose position (character space: y up, facing +z, left = +x)
const BONE_DEFS = [
  ['root', -1, [0, 0, 0]],
  ['hips', 0, [0, 0.95, 0]],
  ['spine', 1, [0, 1.12, 0]],
  ['chest', 2, [0, 1.32, 0]],
  ['neck', 3, [0, 1.49, 0.03]],
  ['head', 4, [0, 1.63, 0.07]],
  ['upperArm.L', 3, [0.25, 1.43, 0]],
  ['foreArm.L', 6, [0.31, 1.16, 0.02]],
  ['hand.L', 7, [0.34, 0.92, 0.05]],
  ['upperArm.R', 3, [-0.25, 1.43, 0]],
  ['foreArm.R', 9, [-0.31, 1.16, 0.02]],
  ['hand.R', 10, [-0.34, 0.92, 0.05]],
  ['thigh.L', 1, [0.13, 0.93, 0]],
  ['shin.L', 12, [0.145, 0.52, 0.03]],
  ['foot.L', 13, [0.15, 0.1, 0]],
  ['thigh.R', 1, [-0.13, 0.93, 0]],
  ['shin.R', 15, [-0.145, 0.52, 0.03]],
  ['foot.R', 16, [-0.15, 0.1, 0]],
  ['tail', 1, [0, 0.88, -0.16]],
];
const BI = Object.fromEntries(BONE_DEFS.map((d, i) => [d[0], i]));
const BIND = BONE_DEFS.map((d) => V(...d[2]));

// ─────────────────────────── geometry builders ───────────────────────────

/** Interpolate keyframes [[t, v], ...] with smoothstep. */
function keys(list) {
  return (t) => {
    if (t <= list[0][0]) return list[0][1];
    for (let i = 0; i < list.length - 1; i++) {
      const [t0, v0] = list[i];
      const [t1, v1] = list[i + 1];
      if (t <= t1) return v0 + (v1 - v0) * smooth(t0, t1, t);
    }
    return list[list.length - 1][1];
  };
}

/**
 * Skinned loft along a smooth curve through `points`.
 * radius(t) → [ru, rv]; weights(t) → [[boneIndex, weight], ...]
 */
function loft(points, radius, weights, { rings = 28, radial = 22, ref = V(0, 0, 1), capStart = true, capEnd = true } = {}) {
  const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
  const pos = [];
  const sIdx = [];
  const sW = [];
  const idx = [];
  const pushV = (p, w) => {
    pos.push(p.x, p.y, p.z);
    const ws = [...w, [0, 0], [0, 0], [0, 0]].slice(0, 4);
    sIdx.push(...ws.map((x) => x[0]));
    sW.push(...ws.map((x) => x[1]));
  };
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const c = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const u = new THREE.Vector3().crossVectors(ref, tan).normalize();
    const v = new THREE.Vector3().crossVectors(tan, u).normalize();
    const [ru, rv] = radius(t);
    const w = weights(t);
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const p = c.clone().addScaledVector(u, Math.cos(a) * ru).addScaledVector(v, Math.sin(a) * rv);
      pushV(p, w);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * radial + j;
      const b = i * radial + ((j + 1) % radial);
      const c = (i + 1) * radial + j;
      const d = (i + 1) * radial + ((j + 1) % radial);
      // (u, v, tangent) is right-handed → this winding faces outward
      idx.push(a, b, c, b, d, c);
    }
  }
  const cap = (ringIndex, t, dirSign) => {
    const c = curve.getPointAt(t);
    const tan = curve.getTangentAt(t).normalize();
    const [ru, rv] = radius(t);
    const center = c.clone().addScaledVector(tan, dirSign * Math.min(ru, rv) * 0.6);
    const ci = pos.length / 3;
    pushV(center, weights(t));
    for (let j = 0; j < radial; j++) {
      const a = ringIndex * radial + j;
      const b = ringIndex * radial + ((j + 1) % radial);
      if (dirSign < 0) idx.push(ci, b, a);
      else idx.push(ci, a, b);
    }
  };
  if (capStart) cap(0, 0, -1);
  if (capEnd) cap(rings, 1, 1);
  return finishSkinned(pos, idx, sIdx, sW);
}

function finishSkinned(pos, idx, sIdx, sW) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
  g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sW, 4));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Turn a sphere into a skinned ellipsoid blob with an optional vertex deform. */
function blob(center, scale, bone, { w = 32, h = 24, deform } = {}) {
  const s = new THREE.SphereGeometry(1, w, h);
  const p = s.attributes.position;
  const pos = [];
  const sIdx = [];
  const sW = [];
  for (let i = 0; i < p.count; i++) {
    const d = V(p.getX(i), p.getY(i), p.getZ(i));
    const v = deform ? deform(d) : V(d.x * scale.x, d.y * scale.y, d.z * scale.z);
    v.add(center);
    pos.push(v.x, v.y, v.z);
    const ws = typeof bone === 'function' ? bone(v, d) : [[bone, 1]];
    const full = [...ws, [0, 0], [0, 0], [0, 0]].slice(0, 4);
    sIdx.push(...full.map((x) => x[0]));
    sW.push(...full.map((x) => x[1]));
  }
  const g = finishSkinned(pos, Array.from(s.index.array), sIdx, sW);
  s.dispose();
  return g;
}

/** Weight function for a chain: joints at normalized t, one bone per segment. */
function chainWeights(jointTs, bones, blend = 0.05, start) {
  return (t) => {
    if (start && t < start.t) {
      const w = start.w0 + (1 - start.w0) * smooth(0, start.t, t);
      return [
        [start.parent, 1 - w],
        [bones[0], w],
      ];
    }
    for (let k = 0; k < jointTs.length; k++) {
      const tk = jointTs[k];
      if (Math.abs(t - tk) < blend) {
        const w = smooth(tk - blend, tk + blend, t);
        return [
          [bones[k], 1 - w],
          [bones[k + 1], w],
        ];
      }
    }
    let seg = 0;
    while (seg < jointTs.length && t > jointTs[seg]) seg++;
    return [[bones[seg], 1]];
  };
}

// Head shape: unit direction → offset from head center (meters)
const HEAD_C = V(HEAD.cx, HEAD.cy, HEAD.cz);
const HEAD_R = HEAD.r;
function headDeform(d) {
  let x = d.x;
  let y = d.y;
  const z = d.z;
  const fz = smooth(-0.2, 1.0, z);
  x *= 1 - 0.34 * fz;
  y *= 1 - 0.16 * fz;
  if (y > 0) y *= 0.9;
  if (y < -0.55) y = -0.55 + (y + 0.55) * 0.4;
  // jaw muscles / cheeks
  x *= 1 + 0.16 * Math.exp(-((z + 0.1) ** 2 + (y + 0.2) ** 2) / 0.1);
  let bump = 0;
  // brow ridges over the eyes
  for (const s of [-1, 1]) {
    const dd = (d.x - s * 0.55) ** 2 + (d.y - 0.36) ** 2 + (d.z - 0.55) ** 2;
    bump += 0.06 * Math.exp(-dd / 0.02);
    // eye sockets
    const de = (d.x - s * 0.64) ** 2 + (d.y - 0.12) ** 2 + (d.z - 0.58) ** 2;
    bump -= 0.035 * Math.exp(-de / 0.012);
  }
  // nostril bulge at the top of the snout
  bump += 0.03 * Math.exp(-((d.x ** 2 + (d.y - 0.2) ** 2 + (d.z - 0.97) ** 2) / 0.02));
  // hooked upper beak tip (overbite) and the recessed lower jaw under it
  bump += 0.075 * Math.exp(-(d.x ** 2 / 0.012 + (d.y + 0.14) ** 2 / 0.02 + (d.z - 0.97) ** 2 / 0.02));
  bump -= 0.035 * Math.exp(-(d.x ** 2 / 0.03 + (d.y + 0.42) ** 2 / 0.012 + (d.z - 0.86) ** 2 / 0.03));
  return V(x * HEAD_R * HEAD.sx, y * HEAD_R * HEAD.sy, z * HEAD_R * HEAD.sz).addScaledVector(d, bump * HEAD_R);
}
const headPoint = (dir) => headDeform(dir.clone().normalize()).add(HEAD_C);

function buildSkinGeometry() {
  const parts = [];
  // torso
  parts.push(
    loft(
      [V(0, 0.8, 0.0), V(0, 1.15, 0.035), V(0, 1.52, 0.0)],
      (t) => [
        // top closes well inside the neck so the two surfaces never coincide (z-fighting)
        keys([[0, 0.15], [0.15, 0.205], [0.5, 0.235], [0.8, 0.238], [0.9, 0.17], [1, 0.045]])(t),
        keys([[0, 0.13], [0.15, 0.17], [0.5, 0.198], [0.8, 0.178], [0.9, 0.12], [1, 0.035]])(t),
      ],
      (t) => {
        const y = 0.8 + t * 0.72;
        if (y < 0.98) return [[BI.hips, 1]];
        if (y < 1.14) { const w = smooth(0.98, 1.14, y); return [[BI.hips, 1 - w], [BI.spine, w]]; }
        if (y < 1.3) { const w = smooth(1.14, 1.3, y); return [[BI.spine, 1 - w], [BI.chest, w]]; }
        return [[BI.chest, 1]];
      },
      { rings: 30, radial: 28 },
    ),
  );
  // neck
  parts.push(
    loft(
      [V(0, 1.38, 0.0), V(0, 1.52, 0.05), V(0, 1.68, 0.1)],
      (t) => [keys([[0, 0.115], [0.35, 0.088], [1, 0.08]])(t), keys([[0, 0.105], [0.35, 0.085], [1, 0.082]])(t)],
      chainWeights([0.82], [BI.neck, BI.head], 0.1, { t: 0.3, parent: BI.chest, w0: 0 }),
      { rings: 18, radial: 22 },
    ),
  );
  // head
  parts.push(blob(HEAD_C, null, BI.head, { w: 48, h: 36, deform: headDeform }));

  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    // arm
    parts.push(
      loft(
        [V(s * 0.2, 1.46, 0), V(s * 0.31, 1.16, 0.02), V(s * 0.345, 0.9, 0.055)],
        (t) => {
          const r = keys([[0, 0.085], [0.15, 0.078], [0.3, 0.072], [0.5, 0.055], [0.62, 0.062], [0.9, 0.046], [1, 0.042]])(t);
          return [r, r * 0.92];
        },
        chainWeights([0.52, 0.95], [BI[`upperArm.${side}`], BI[`foreArm.${side}`], BI[`hand.${side}`]], 0.06, { t: 0.14, parent: BI.chest, w0: 0.35 }),
        { rings: 26, radial: 18 },
      ),
    );
    // leg
    parts.push(
      loft(
        [V(s * 0.12, 1.0, 0), V(s * 0.145, 0.52, 0.03), V(s * 0.15, 0.1, 0)],
        (t) => {
          const r = keys([[0, 0.12], [0.15, 0.115], [0.42, 0.085], [0.55, 0.082], [0.65, 0.088], [0.88, 0.07], [1, 0.066]])(t);
          return [r, r * 1.05];
        },
        chainWeights([0.53, 0.97], [BI[`thigh.${side}`], BI[`shin.${side}`], BI[`foot.${side}`]], 0.06, { t: 0.1, parent: BI.hips, w0: 0.4 }),
        { rings: 26, radial: 20 },
      ),
    );
    // hand: palm + 3 fingers + thumb
    const hb = BI[`hand.${side}`];
    const wrist = BIND[hb];
    parts.push(blob(V(wrist.x + s * 0.004, wrist.y - 0.06, wrist.z + 0.005), V(0.036, 0.06, 0.05), hb, { w: 18, h: 14 }));
    for (const [i, zo] of [-0.026, 0, 0.026].entries()) {
      const b = V(wrist.x + s * 0.002, wrist.y - 0.1, wrist.z + zo);
      parts.push(
        loft([b, b.clone().add(V(-s * 0.006, -0.04, 0.006)), b.clone().add(V(-s * 0.022, -0.072 + i * 0.004, 0.016))], () => [0.014, 0.013], () => [[hb, 1]], { rings: 6, radial: 10 }),
      );
    }
    const tb = V(wrist.x - s * 0.004, wrist.y - 0.05, wrist.z + 0.045);
    parts.push(loft([tb, tb.clone().add(V(-s * 0.012, -0.03, 0.02)), tb.clone().add(V(-s * 0.026, -0.05, 0.022))], () => [0.014, 0.013], () => [[hb, 1]], { rings: 6, radial: 10 }));
    // foot: broad elephant-like pad + toes
    const fb = BI[`foot.${side}`];
    parts.push(
      blob(V(s * 0.15, 0.06, 0.04), null, fb, {
        w: 24,
        h: 16,
        deform: (d) => {
          const v = V(d.x * 0.078, d.y * 0.06, d.z * 0.12);
          if (v.y < -0.045) v.y = -0.045 - (v.y + 0.045) * 0.1;
          return v;
        },
      }),
    );
    for (const xo of [-0.045, -0.015, 0.015, 0.045]) {
      parts.push(blob(V(s * 0.15 + xo, 0.03, 0.15 - Math.abs(xo) * 0.4), V(0.019, 0.017, 0.025), fb, { w: 10, h: 8 }));
    }
  }
  // tail
  parts.push(
    loft(
      [V(0, 0.93, -0.08), V(0, 0.86, -0.22), V(0, 0.76, -0.3)],
      (t) => {
        const r = keys([[0, 0.055], [1, 0.008]])(t);
        return [r, r];
      },
      (t) => {
        const w = smooth(0.1, 0.5, t);
        return [[BI.hips, 1 - w], [BI.tail, w]];
      },
      { rings: 10, radial: 12, ref: V(1, 0, 0) },
    ),
  );
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return merged;
}

// ─────────────────────────── rigid attachments ───────────────────────────

function shellGeometry() {
  const g = new THREE.SphereGeometry(1, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2);
  g.rotateX(-Math.PI / 2); // dome bulges toward -z (the back)
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const flare = 1 + 0.08 * smooth(-0.35, 0, z) + 0.05 * smooth(-0.35, 0, z) * smooth(0, -1, y);
    // slight keel along the spine
    const keel = 1 + 0.06 * Math.exp(-(x * x) / 0.02);
    p.setXYZ(i, x * flare, y * flare, z * keel);
  }
  g.computeVertexNormals();
  return g;
}

function ringGeometry(rx, ry, tube, z = 0, segments = 72) {
  const pts = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(V(Math.cos(a) * rx, Math.sin(a) * ry, z));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), segments, tube, 8, true);
}

function attach(group, bones, boneName, mesh, bindPos) {
  const bone = bones[BI[boneName]];
  mesh.position.copy(bindPos).sub(BIND[BI[boneName]]);
  bone.add(mesh);
  group.userData.casters.push(mesh);
  return mesh;
}

/**
 * Create a turtle. Returns { group, bones, eyelids, headlampAnchor, dispose }.
 */
export function createTurtle(skin, { cracked = false } = {}) {
  const mats = createTurtleMaterials(skin, { cracked });
  const group = new THREE.Group();
  group.name = `turtle-${skin.id}`;
  group.userData.casters = [];

  // skeleton
  const bones = BONE_DEFS.map(([name]) => {
    const b = new THREE.Bone();
    b.name = name;
    return b;
  });
  BONE_DEFS.forEach(([, parent, p], i) => {
    const pp = parent >= 0 ? BONE_DEFS[parent][2] : [0, 0, 0];
    bones[i].position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    if (parent >= 0) bones[parent].add(bones[i]);
  });
  bones[0].updateMatrixWorld(true);
  const skeleton = new THREE.Skeleton(bones);
  group.add(bones[0]);

  const body = new THREE.SkinnedMesh(buildSkinGeometry(), mats.skin);
  body.bind(skeleton, new THREE.Matrix4());
  body.frustumCulled = false;
  group.add(body);
  group.userData.casters.push(body);

  // carapace
  const shell = new THREE.Mesh(shellGeometry(), mats.shell);
  shell.scale.set(0.35, 0.43, 0.25);
  attach(group, bones, 'chest', shell, V(0, 1.17, -0.075));
  const rim = new THREE.Mesh(ringGeometry(1.075, 1.075, 0.05, -0.01), mats.shell);
  rim.scale.copy(shell.scale);
  attach(group, bones, 'chest', rim, V(0, 1.17, -0.075));

  // plastron (belly plate), sitting on the torso surface
  const plastronGeo = new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2);
  plastronGeo.rotateX(Math.PI / 2);
  const plastron = new THREE.Mesh(plastronGeo, mats.plastron);
  plastron.scale.set(0.17, 0.33, 0.1);
  attach(group, bones, 'spine', plastron, V(0, 1.13, 0.14));

  // mouth line along the jaw (the beak itself is sculpted + shaded on the head)
  const mouthPts = [V(0.6, -0.3, 0.45), V(0.42, -0.3, 0.76), V(0.18, -0.27, 0.94), V(0, -0.25, 1), V(-0.18, -0.27, 0.94), V(-0.42, -0.3, 0.76), V(-0.6, -0.3, 0.45)].map((d) => {
    const p = headPoint(d);
    return p.add(p.clone().sub(HEAD_C).multiplyScalar(0.012));
  });
  const mouth = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(mouthPts), 32, 0.0022, 5), mats.mouth);
  attach(group, bones, 'head', mouth, V(0, 0, 0)); // geometry is already in character space

  // nostrils
  for (const s of [1, -1]) {
    const n = new THREE.Mesh(new THREE.SphereGeometry(0.004, 8, 6), mats.mouth);
    n.scale.set(1, 0.7, 1);
    attach(group, bones, 'head', n, headPoint(V(s * 0.1, 0.2, 0.98)));
  }

  // eyes + eyelids
  const eyelids = [];
  for (const s of [1, -1]) {
    const dir = V(s * 0.64, 0.12, 0.58).normalize();
    const surf = headPoint(dir);
    const center = HEAD_C.clone().add(surf.clone().sub(HEAD_C).multiplyScalar(0.9));
    const eyeRig = new THREE.Group();
    attach(group, bones, 'head', eyeRig, center);
    const look = V(s * 0.75, 0.05, 1).normalize();
    eyeRig.lookAt(center.clone().add(look)); // bones have no rotation in bind pose → world == local axes
    // SphereGeometry maps texture u = 0.25 to +z, where the iris is painted.
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.019, 24, 16), mats.eye);
    eyeRig.add(eye);
    const upper = new THREE.Mesh(new THREE.SphereGeometry(0.0215, 24, 10, 0, Math.PI * 2, 0, Math.PI * 0.46), mats.lid);
    const lower = new THREE.Mesh(new THREE.SphereGeometry(0.0212, 24, 8, 0, Math.PI * 2, Math.PI * 0.6, Math.PI * 0.4), mats.lid);
    eyeRig.add(upper, lower);
    eyelids.push({ upper, lower });
  }

  // helmet with head-lamp (sized from the head so the eyes stay visible under the brim)
  const hy = HEAD.cy + HEAD.r * 0.33;
  const hs = V(HEAD.r * 0.9, HEAD.r * 0.8, HEAD.r * 1.12);
  const helmetGeo = new THREE.SphereGeometry(1, 40, 18, 0, Math.PI * 2, 0, Math.PI * 0.47);
  const helmet = new THREE.Mesh(helmetGeo, mats.helmet);
  helmet.scale.copy(hs);
  attach(group, bones, 'head', helmet, V(0, hy, HEAD.cz - 0.012));
  const brim = new THREE.Mesh(ringGeometry(hs.x * 1.02, hs.z * 1.02, 0.005), mats.helmet);
  brim.rotation.x = Math.PI / 2;
  attach(group, bones, 'head', brim, V(0, hy + 0.008, HEAD.cz - 0.012));
  const ridge = new THREE.Mesh(new THREE.TorusGeometry(1, 0.06, 6, 40, Math.PI), mats.helmet);
  ridge.scale.set(hs.z * 1.01, hs.y * 1.02, hs.x);
  ridge.rotation.y = Math.PI / 2;
  attach(group, bones, 'head', ridge, V(0, hy + 0.004, HEAD.cz - 0.012));
  const lampY = hy + hs.y * 0.58;
  const lampZ = HEAD.cz - 0.012 + hs.z * 0.82;
  const lampHousing = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.019, 0.03, 20), mats.steel);
  lampHousing.rotation.x = Math.PI / 2;
  attach(group, bones, 'head', lampHousing, V(0, lampY, lampZ + 0.01));
  const lens = new THREE.Mesh(new THREE.CircleGeometry(0.0135, 20), mats.lens);
  attach(group, bones, 'head', lens, V(0, lampY, lampZ + 0.0255));
  const headlampAnchor = new THREE.Object3D();
  attach(group, bones, 'head', headlampAnchor, V(0, lampY, lampZ + 0.03));
  // chin strap
  const strap = new THREE.Mesh(new THREE.TorusGeometry(hs.x * 0.98, 0.0045, 5, 32, Math.PI), mats.leather);
  strap.rotation.x = Math.PI - 0.55; // arc hangs under the jaw, tilted forward
  attach(group, bones, 'head', strap, V(0, hy + 0.004, HEAD.cz - 0.03));

  // tool belt
  const beltGeo = new THREE.CylinderGeometry(1, 1, 0.07, 48, 1, true);
  const belt = new THREE.Mesh(beltGeo, mats.leather);
  belt.material.side = THREE.DoubleSide;
  belt.scale.set(0.228, 1, 0.192);
  attach(group, bones, 'hips', belt, V(0, 0.93, 0.015));
  const buckle = new THREE.Mesh(new RoundedBoxGeometry(0.06, 0.05, 0.012, 2, 0.004), mats.steel);
  attach(group, bones, 'hips', buckle, V(0, 0.93, 0.212));
  for (const a of [0.9, 1.35, -0.9, -1.35]) {
    const pouch = new THREE.Mesh(new RoundedBoxGeometry(0.075, 0.09, 0.045, 2, 0.012), mats.leather);
    const px = Math.sin(a) * 0.248;
    const pz = 0.015 + Math.cos(a) * 0.21;
    pouch.rotation.y = a;
    attach(group, bones, 'hips', pouch, V(px, 0.9, pz));
  }
  // wrench on the belt
  const wrench = new THREE.Mesh(new RoundedBoxGeometry(0.018, 0.2, 0.008, 1, 0.003), mats.steel);
  wrench.rotation.set(0, -1.2, 0.15);
  attach(group, bones, 'hips', wrench, V(-0.23, 0.86, 0.07));

  // knee pads
  for (const s of [1, -1]) {
    const pad = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), mats.darkRubber);
    pad.rotation.x = Math.PI / 2;
    pad.scale.set(0.072, 0.085, 0.04);
    attach(group, bones, `shin.${s > 0 ? 'L' : 'R'}`, pad, V(s * 0.145, 0.53, 0.095));
  }

  // claws
  const clawGeo = new THREE.ConeGeometry(0.007, 0.03, 8);
  for (const s of [1, -1]) {
    const side = s > 0 ? 'L' : 'R';
    const wrist = BIND[BI[`hand.${side}`]];
    for (const [i, zo] of [-0.026, 0, 0.026].entries()) {
      const c = new THREE.Mesh(clawGeo, mats.keratin);
      c.rotation.set(Math.PI - 0.35, 0, s * 0.5);
      attach(group, bones, `hand.${side}`, c, V(wrist.x - s * 0.026, wrist.y - 0.172 + i * 0.004, wrist.z + zo + 0.022));
    }
    const thumbClaw = new THREE.Mesh(clawGeo, mats.keratin);
    thumbClaw.rotation.set(Math.PI - 0.8, 0, s * 0.6);
    attach(group, bones, `hand.${side}`, thumbClaw, V(wrist.x - s * 0.03, wrist.y - 0.1, wrist.z + 0.07));
    for (const xo of [-0.045, -0.015, 0.015, 0.045]) {
      const c = new THREE.Mesh(clawGeo, mats.keratin);
      c.rotation.set(Math.PI / 2 + 0.4, 0, 0);
      attach(group, bones, `foot.${side}`, c, V(s * 0.15 + xo, 0.022, 0.178 - Math.abs(xo) * 0.4));
    }
  }

  for (const m of group.userData.casters) {
    m.traverse?.((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
  }

  return {
    group,
    bones: Object.fromEntries(bones.map((b) => [b.name, b])),
    eyelids,
    headlampAnchor,
    dispose() {
      group.traverse((o) => {
        if (o.isMesh) o.geometry.dispose();
      });
      skeleton.dispose();
    },
  };
}
