// Low-level geometry helpers used by the procedural world builder.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

/** Compose a matrix from position, euler rotation (radians) and scale. */
export function M(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  _e.set(rx, ry, rz, 'YXZ');
  _q.setFromEuler(_e);
  _p.set(x, y, z);
  _s.set(sx, sy, sz);
  return new THREE.Matrix4().compose(_p, _q, _s);
}

/**
 * Collects geometry per (cell, material key) and merges it into a few draw calls per cell.
 * Cells (rooms / tunnels) can then be frustum- and distance-culled independently.
 */
export class GeometryBatch {
  constructor() {
    this.parts = new Map();
    this.cell = 'default';
  }

  add(key, geometry, matrix, color = '#ffffff') {
    key = `${this.cell}|${key}`;
    let g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    if (matrix) g.applyMatrix4(matrix);
    const c = new THREE.Color(color);
    const n = g.attributes.position.count;
    const colors = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
    return this;
  }

  /** @returns {{ [cell]: { geometries: { [key]: BufferGeometry }, box: THREE.Box3 } }} */
  build() {
    const cells = {};
    for (const [composite, list] of this.parts) {
      const [cell, key] = composite.split('|');
      const merged = mergeGeometries(list, false);
      merged.computeBoundingSphere();
      merged.computeBoundingBox();
      if (!cells[cell]) cells[cell] = { geometries: {}, box: new THREE.Box3() };
      cells[cell].geometries[key] = merged;
      cells[cell].box.union(merged.boundingBox);
      list.forEach((g) => g.dispose());
    }
    this.parts.clear();
    return cells;
  }
}

// Shared primitive geometries (cloned on add).
export const P = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 20, 1),
  cylLo: new THREE.CylinderGeometry(1, 1, 1, 10, 1),
  sphere: new THREE.SphereGeometry(1, 16, 12),
  cone: new THREE.ConeGeometry(1, 1, 18, 1, true),
};

/**
 * Inside surface of an arched tunnel (walls + semicircular vault), normals pointing inward.
 * Local space: x across, y up, z along the tunnel from 0 to length.
 */
export function archShellGeometry(width, wallHeight, bottomY, length, arcSegments = 24) {
  const hw = width / 2;
  const profile = []; // [x, y, nx, ny]
  profile.push([-hw, bottomY, 1, 0], [-hw, wallHeight, 1, 0]);
  for (let i = 0; i <= arcSegments; i++) {
    const a = Math.PI - (i / arcSegments) * Math.PI;
    profile.push([hw * Math.cos(a), wallHeight + hw * Math.sin(a), -Math.cos(a), -Math.sin(a)]);
  }
  profile.push([hw, wallHeight, -1, 0], [hw, bottomY, -1, 0]);

  const pos = [];
  const nrm = [];
  const rows = Math.max(1, Math.ceil(length / 4));
  for (let r = 0; r < rows; r++) {
    const z0 = (r / rows) * length;
    const z1 = ((r + 1) / rows) * length;
    for (let i = 0; i < profile.length - 1; i++) {
      const [x0, y0, nx0, ny0] = profile[i];
      const [x1, y1, nx1, ny1] = profile[i + 1];
      if (x0 === x1 && y0 === y1) continue; // duplicated corner vertex (normal seam)
      const quad = [
        [x0, y0, z0, nx0, ny0],
        [x1, y1, z0, nx1, ny1],
        [x1, y1, z1, nx1, ny1],
        [x0, y0, z1, nx0, ny0],
      ];
      pushQuad(pos, nrm, quad);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  return g;
}

function pushQuad(pos, nrm, q) {
  const tris = [
    [q[0], q[1], q[2]],
    [q[0], q[2], q[3]],
  ];
  for (const t of tris) {
    // Orient the triangle so its face normal agrees with the desired vertex normal.
    const a = new THREE.Vector3(t[0][0], t[0][1], t[0][2]);
    const b = new THREE.Vector3(t[1][0], t[1][1], t[1][2]);
    const c = new THREE.Vector3(t[2][0], t[2][1], t[2][2]);
    const fn = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    const want = new THREE.Vector3(t[0][3], t[0][4], 0);
    const order = fn.dot(want) >= 0 ? [0, 1, 2] : [0, 2, 1];
    for (const k of order) {
      pos.push(t[k][0], t[k][1], t[k][2]);
      nrm.push(t[k][3], t[k][4], 0);
    }
  }
}

/** Arch-shaped hole path (door / culvert) for THREE.Shape holes, drawn clockwise. */
export function archPath(center, bottom, width, straightTop) {
  const hw = width / 2;
  const p = new THREE.Path();
  p.moveTo(center - hw, bottom);
  p.lineTo(center - hw, straightTop);
  p.absarc(center, straightTop, hw, Math.PI, 0, true);
  p.lineTo(center + hw, bottom);
  p.lineTo(center - hw, bottom);
  return p;
}

/** Seeded RNG (mulberry32). */
export function rng(seedStr) {
  let h = 1779033703 ^ seedStr.length;
  for (let i = 0; i < seedStr.length; i++) {
    h = Math.imul(h ^ seedStr.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export { _m as tmpMatrix };
