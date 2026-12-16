// Procedurally builds the whole sewage city from shared/map.js:
// merged render geometry per material, physics colliders, lamps and water surfaces.
import * as THREE from 'three';
import { ROOMS, TUNNEL, WALL_T, CHANNEL_DEPTH, WATER_LEVEL, LAMP, resolveTunnels, roomDoors } from '@shared/map.js';
import { GeometryBatch, P, M, archShellGeometry, archPath, rng } from './geometryKit.js';

const DOOR_W = TUNNEL.width;
const ARCH_R = DOOR_W / 2;
const DOOR_STRAIGHT = TUNNEL.wallHeight;
const DOOR_H = DOOR_STRAIGHT + ARCH_R;
const WALL_BOTTOM = -CHANNEL_DEPTH - 0.3;
const PI = Math.PI;
const HALF_PI = PI / 2;

const COLORS = {
  stoneTrim: '#8d877a',
  concrete: '#9a958a',
  darkConcrete: '#6f6a60',
  rail: '#7a6420',
  pipeGreen: '#4d5a3a',
  pipeRust: '#8a6a4a',
  darkPaint: '#2c2f30',
  red: '#8f1d12',
  yellow: '#b8901c',
};

export function buildWorld() {
  const batch = new GeometryBatch();
  const colliders = [];
  const lamps = [];
  const waters = [];
  const shafts = [];

  const box = (key, cx, cy, cz, sx, sy, sz, color = '#ffffff', ry = 0) => batch.add(key, P.box, M(cx, cy, cz, ry, 0, 0, sx, sy, sz), color);
  const solid = (cx, cy, cz, sx, sy, sz) => colliders.push({ p: [cx, cy, cz], h: [sx / 2, sy / 2, sz / 2] });
  const cylY = (key, cx, cy, cz, r, h, color, lo = false) => batch.add(key, lo ? P.cylLo : P.cyl, M(cx, cy, cz, 0, 0, 0, r, h, r), color);
  /** Cylinder between two points. */
  const cylBetween = (key, a, b, r, color, lo = false) => {
    const va = new THREE.Vector3(...a);
    const vb = new THREE.Vector3(...b);
    const dir = new THREE.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mid = va.clone().add(vb).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(r, len, r));
    batch.add(key, lo ? P.cylLo : P.cyl, m, color);
  };
  const addLamp = (pos, color, intensity, distance = 14, flicker = false) => lamps.push({ pos, color, intensity, distance, flicker });

  // ───────────────────────────────── lamps ─────────────────────────────────
  /** Caged bulkhead lamp on a wall. `p` = point on wall surface, `n` = inward normal (x,z). */
  function wallLamp(p, n, color, flicker) {
    const [x, y, z] = p;
    // Fixture parts use the non-shadow-casting 'fixture' batch: right next to the bulb they
    // would throw huge hard shadows across the vault.
    const ry = Math.atan2(n[0], n[1]);
    box('fixture', x + n[0] * 0.08, y + 0.12, z + n[1] * 0.08, 0.12, 0.4, 0.16, COLORS.darkPaint, ry);
    const cx = x + n[0] * 0.3;
    const cz = z + n[1] * 0.3;
    batch.add('glow', P.sphere, M(cx, y, cz, 0, 0, 0, 0.11, 0.14, 0.11), color);
    // cage
    for (const dy of [-0.1, 0.05]) batch.add('fixture', new THREE.TorusGeometry(0.15, 0.012, 6, 16), M(cx, y + dy, cz, 0, HALF_PI), COLORS.darkPaint);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2;
      cylBetween('fixture', [cx + Math.cos(a) * 0.15, y - 0.16, cz + Math.sin(a) * 0.15], [cx + Math.cos(a) * 0.15, y + 0.12, cz + Math.sin(a) * 0.15], 0.01, COLORS.darkPaint, true);
    }
    box('fixture', cx, y + 0.19, cz, 0.36, 0.06, 0.36, COLORS.darkPaint, ry);
    addLamp([cx + n[0] * 0.45, y - 0.1, cz + n[1] * 0.45], color, 13, 15, flicker);
  }

  /** Industrial shade lamp hanging from the ceiling. */
  function hangingLamp(x, z, ceilingY, dropY, color, flicker) {
    cylBetween('rust', [x, ceilingY, z], [x, dropY + 0.25, z], 0.015, COLORS.darkPaint, true);
    batch.add('paint', P.cone, M(x, dropY + 0.12, z, 0, 0, 0, 0.42, 0.3, 0.42), '#3d4342');
    batch.add('paint', new THREE.CylinderGeometry(0.1, 0.1, 0.12, 12), M(x, dropY + 0.3, z), '#2d3131');
    batch.add('glow', P.sphere, M(x, dropY + 0.02, z, 0, 0, 0, 0.13, 0.13, 0.13), color);
    addLamp([x, dropY - 0.25, z], color, 34, 20, flicker);
  }

  // ───────────────────────────── wall helpers ─────────────────────────────
  /** Wall descriptors with mapping from (s along wall, y, depth-in from inner face) → world. */
  function wallFrames(r) {
    return {
      N: { len: r.w + 2 * WALL_T, inner: [0, 1], at: (s, y, d = 0) => [r.x + s, y, r.z - r.d / 2 + d], ry: 0 },
      S: { len: r.w + 2 * WALL_T, inner: [0, -1], at: (s, y, d = 0) => [r.x + s, y, r.z + r.d / 2 - d], ry: PI },
      E: { len: r.d, inner: [-1, 0], at: (s, y, d = 0) => [r.x + r.w / 2 - d, y, r.z + s], ry: -HALF_PI },
      W: { len: r.d, inner: [1, 0], at: (s, y, d = 0) => [r.x - r.w / 2 + d, y, r.z + s], ry: HALF_PI },
    };
  }

  /** Subtract [a,b] gaps from range [lo,hi]. */
  function segmentsExcluding(lo, hi, gaps) {
    const sorted = gaps.filter(([a, b]) => b > lo && a < hi).sort((u, v) => u[0] - v[0]);
    const out = [];
    let cur = lo;
    for (const [a, b] of sorted) {
      if (a > cur) out.push([cur, a]);
      cur = Math.max(cur, b);
    }
    if (cur < hi) out.push([cur, hi]);
    return out.filter(([a, b]) => b - a > 0.05);
  }

  // ──────────────────────────────── rooms ────────────────────────────────
  function buildRoom(r) {
    batch.cell = r.id;
    const R = rng(r.id);
    const doors = roomDoors(r);
    const ch = r.channel;
    const frames = wallFrames(r);
    const lampColor = r.lamp ?? LAMP.sodium;

    // Culverts: where the channel passes through walls.
    const culverts = { N: [], S: [], E: [], W: [] };
    if (ch) {
      if (ch.axis === 'x') culverts.E.push(ch.offset), culverts.W.push(ch.offset);
      else culverts.N.push(ch.offset), culverts.S.push(ch.offset);
    }

    // ── floor, channel, water ──
    const floorColor = COLORS.concrete;
    if (!ch) {
      box('concrete', r.x, -0.75, r.z, r.w, 1.5, r.d, floorColor);
      solid(r.x, -0.75, r.z, r.w, 1.5, r.d);
    } else {
      const along = ch.axis === 'x' ? r.w : r.d; // channel length inside room
      const across = ch.axis === 'x' ? r.d : r.w;
      const c0 = ch.offset - ch.width / 2;
      const c1 = ch.offset + ch.width / 2;
      const slabs = [
        [-across / 2, c0],
        [c1, across / 2],
      ];
      for (const [a, b] of slabs) {
        if (b - a <= 0.01) continue;
        const mid = (a + b) / 2;
        const size = b - a;
        if (ch.axis === 'x') {
          box('concrete', r.x, -CHANNEL_DEPTH / 2, r.z + mid, r.w, CHANNEL_DEPTH, size, floorColor);
          solid(r.x, -CHANNEL_DEPTH / 2, r.z + mid, r.w, CHANNEL_DEPTH, size);
        } else {
          box('concrete', r.x + mid, -CHANNEL_DEPTH / 2, r.z, size, CHANNEL_DEPTH, r.d, floorColor);
          solid(r.x + mid, -CHANNEL_DEPTH / 2, r.z, size, CHANNEL_DEPTH, r.d);
        }
      }
      const ext = along + 2 * (WALL_T + 2.5); // runs into culverts
      // channel bed + culvert darkness
      if (ch.axis === 'x') {
        box('concrete', r.x, -CHANNEL_DEPTH - 0.15, r.z + ch.offset, ext, 0.3, ch.width + 0.6, COLORS.darkConcrete);
        solid(r.x, -CHANNEL_DEPTH - 0.15, r.z + ch.offset, along, 0.3, ch.width);
        waters.push({ x: r.x, z: r.z + ch.offset, w: ext, d: ch.width, y: WATER_LEVEL, flow: [ch.flow ?? 1, 0] });
      } else {
        box('concrete', r.x + ch.offset, -CHANNEL_DEPTH - 0.15, r.z, ch.width + 0.6, 0.3, ext, COLORS.darkConcrete);
        solid(r.x + ch.offset, -CHANNEL_DEPTH - 0.15, r.z, ch.width, 0.3, along);
        waters.push({ x: r.x + ch.offset, z: r.z, w: ch.width, d: ext, y: WATER_LEVEL, flow: [0, ch.flow ?? 1] });
      }

      // bridges: auto at door lines crossing the channel + explicit ones
      const bridgeOffsets = new Set(ch.bridges ?? []);
      if (ch.axis === 'x') [...doors.N, ...doors.S].forEach((o) => bridgeOffsets.add(o));
      else [...doors.E, ...doors.W].forEach((o) => bridgeOffsets.add(o));
      const BW = 2.4;
      for (const o of bridgeOffsets) {
        const span = ch.width + 0.5;
        const [bx, bz, sx, sz] = ch.axis === 'x' ? [r.x + o, r.z + ch.offset, BW, span] : [r.x + ch.offset, r.z + o, span, BW];
        box('grate', bx, -0.04, bz, sx, 0.08, sz, '#9a9488');
        solid(bx, -0.15, bz, sx, 0.3, sz);
        // I-beam stringers under the grate
        for (const side of [-1, 1]) {
          const off = (BW / 2 - 0.08) * side;
          if (ch.axis === 'x') box('rust', bx + off, -0.2, bz, 0.12, 0.26, span, COLORS.pipeRust);
          else box('rust', bx, -0.2, bz + off, span, 0.26, 0.12, COLORS.pipeRust);
        }
        // hand rails on the bridge
        for (const side of [-1, 1]) {
          const off = (BW / 2 - 0.05) * side;
          const a = ch.axis === 'x' ? [bx + off, 0, bz - span / 2] : [bx - span / 2, 0, bz + off];
          const b = ch.axis === 'x' ? [bx + off, 0, bz + span / 2] : [bx + span / 2, 0, bz + off];
          railing(a, b, COLORS.yellow);
        }
      }

      // railings + coping along both channel edges, with gaps at bridges
      const gaps = [...bridgeOffsets].map((o) => [o - BW / 2, o + BW / 2]);
      for (const edge of [c0, c1]) {
        const segs = segmentsExcluding(-along / 2, along / 2, gaps);
        const out = edge === c0 ? -1 : 1; // coping sits on the walkway side
        for (const [a, b] of segs) {
          const m = (a + b) / 2;
          const len = b - a;
          if (ch.axis === 'x') {
            box('concrete', r.x + m, 0.04, r.z + edge + out * 0.15, len, 0.08, 0.3, COLORS.stoneTrim);
            railing([r.x + a + 0.1, 0.08, r.z + edge + out * 0.12], [r.x + b - 0.1, 0.08, r.z + edge + out * 0.12], COLORS.rail);
          } else {
            box('concrete', r.x + edge + out * 0.15, 0.04, r.z + m, 0.3, 0.08, len, COLORS.stoneTrim);
            railing([r.x + edge + out * 0.12, 0.08, r.z + a + 0.1], [r.x + edge + out * 0.12, 0.08, r.z + b - 0.1], COLORS.rail);
          }
        }
      }
    }

    // ── walls with arched door + culvert holes ──
    for (const side of ['N', 'S', 'E', 'W']) {
      const f = frames[side];
      const L = f.len;
      const shape = new THREE.Shape();
      shape.moveTo(-L / 2, WALL_BOTTOM);
      shape.lineTo(L / 2, WALL_BOTTOM);
      shape.lineTo(L / 2, r.h);
      shape.lineTo(-L / 2, r.h);
      shape.lineTo(-L / 2, WALL_BOTTOM);
      for (const o of doors[side]) shape.holes.push(archPath(o, 0, DOOR_W, DOOR_STRAIGHT));
      for (const o of culverts[side]) shape.holes.push(archPath(o, -CHANNEL_DEPTH, ch.width, -0.25));
      const geo = new THREE.ExtrudeGeometry(shape, { depth: WALL_T, bevelEnabled: false, curveSegments: 20 });
      // Shape space: x along wall, y up, z = thickness (0 → inner face side handled by placement)
      let m;
      if (side === 'N') m = M(r.x, 0, r.z - r.d / 2 - WALL_T);
      else if (side === 'S') m = M(r.x, 0, r.z + r.d / 2);
      else if (side === 'E') m = M(r.x + r.w / 2 + WALL_T, 0, r.z, -HALF_PI);
      else m = M(r.x - r.w / 2, 0, r.z, -HALF_PI);
      batch.add('brick', geo, m, '#ffffff');
      geo.dispose();

      // colliders (full height except doorways)
      const doorGaps = doors[side].map((o) => [o - DOOR_W / 2, o + DOOR_W / 2]);
      for (const [a, b] of segmentsExcluding(-L / 2, L / 2, doorGaps)) {
        const c = f.at((a + b) / 2, 0, -WALL_T / 2);
        const sx = side === 'N' || side === 'S' ? b - a : WALL_T;
        const sz = side === 'N' || side === 'S' ? WALL_T : b - a;
        solid(c[0], (WALL_BOTTOM + r.h) / 2, c[2], sx, r.h - WALL_BOTTOM, sz);
      }
      for (const o of doors[side]) {
        const c = f.at(o, 0, -WALL_T / 2);
        const sx = side === 'N' || side === 'S' ? DOOR_W : WALL_T;
        const sz = side === 'N' || side === 'S' ? WALL_T : DOOR_W;
        if (r.h > DOOR_H) solid(c[0], (DOOR_H + r.h) / 2, c[2], sx, r.h - DOOR_H, sz);
      }

      // stone door frames: jambs + arch ring
      for (const o of doors[side]) {
        for (const sgn of [-1, 1]) {
          const p = f.at(o + sgn * (DOOR_W / 2 + 0.17), DOOR_STRAIGHT / 2, 0.06);
          box('concrete', p[0], p[1], p[2], 0.34, DOOR_STRAIGHT, 0.34, COLORS.stoneTrim, f.ry);
        }
        const p = f.at(o, DOOR_STRAIGHT, 0.06);
        batch.add('concrete', new THREE.TorusGeometry(ARCH_R + 0.17, 0.17, 6, 20, PI), M(p[0], p[1], p[2], f.ry), COLORS.stoneTrim);
        // keystone
        const k = f.at(o, DOOR_H + 0.12, 0.1);
        box('concrete', k[0], k[1], k[2], 0.4, 0.5, 0.36, COLORS.stoneTrim, f.ry);
      }

      // culvert recess (dark tunnel behind the wall) + grates
      for (const o of culverts[side]) {
        const p = f.at(o, -0.6, -WALL_T - 1.4);
        const cw = ch.width;
        const top = -0.25 + cw / 2;
        if (side === 'N' || side === 'S') box('dark', p[0], (top + -CHANNEL_DEPTH) / 2, p[2], cw + 0.6, top + CHANNEL_DEPTH + 0.2, 2.6, '#050505');
        else box('dark', p[0], (top + -CHANNEL_DEPTH) / 2, p[2], 2.6, top + CHANNEL_DEPTH + 0.2, cw + 0.6, '#050505');
        // vertical grate bars
        const bars = Math.max(3, Math.round(cw / 0.35));
        for (let i = 1; i < bars; i++) {
          const s = o - cw / 2 + (i / bars) * cw;
          const rel = (s - o) / (cw / 2);
          const yTop = -0.25 + Math.sqrt(Math.max(0, 1 - rel * rel)) * (cw / 2);
          const a = f.at(s, -CHANNEL_DEPTH, -WALL_T * 0.5);
          cylBetween('rust', a, [a[0], yTop, a[2]], 0.035, COLORS.pipeRust, true);
        }
        const hb = f.at(o, 0.15, -WALL_T * 0.5);
        if (side === 'N' || side === 'S') box('rust', hb[0], hb[1], hb[2], cw, 0.08, 0.08, COLORS.pipeRust);
        else box('rust', hb[0], hb[1], hb[2], 0.08, 0.08, cw, COLORS.pipeRust);
      }

      // skirting (only where there is walkway floor)
      const floorGaps = [...doorGaps];
      if (ch) for (const o of culverts[side]) floorGaps.push([o - ch.width / 2, o + ch.width / 2]);
      const inner = side === 'N' || side === 'S' ? r.w : r.d;
      for (const [a, b] of segmentsExcluding(-inner / 2, inner / 2, floorGaps)) {
        const p = f.at((a + b) / 2, 0.18, 0.05);
        if (side === 'N' || side === 'S') box('concrete', p[0], p[1], p[2], b - a, 0.36, 0.1, COLORS.darkConcrete);
        else box('concrete', p[0], p[1], p[2], 0.1, 0.36, b - a, COLORS.darkConcrete);
      }

      // pipes along the wall, above the doorways
      const pipeYs = [r.h - 0.75, r.h - 1.15].filter((y) => y > DOOR_H + 0.15);
      pipeYs.forEach((py, i) => {
        const rad = i === 0 ? 0.13 : 0.08;
        const dIn = i === 0 ? 0.28 : 0.5;
        const color = (R() > 0.5 ? COLORS.pipeGreen : COLORS.pipeRust);
        const key = color === COLORS.pipeGreen ? 'paint' : 'rust';
        const a = f.at(-inner / 2 + 0.05, py, dIn);
        const b = f.at(inner / 2 - 0.05, py, dIn);
        cylBetween(key, a, b, rad, color);
        for (let s = -inner / 2 + 1.5; s < inner / 2 - 0.5; s += 3) {
          const c = f.at(s, py, dIn);
          const d = f.at(s + 0.08, py, dIn);
          cylBetween(key, c, d, rad + 0.035, color);
          const br = f.at(s + 0.4, py, dIn / 2);
          if (side === 'N' || side === 'S') box('paint', br[0], br[1], br[2], 0.06, 0.05, dIn, COLORS.darkPaint);
          else box('paint', br[0], br[1], br[2], dIn, 0.05, 0.06, COLORS.darkPaint);
        }
      });

      // wall lamps, avoiding doors and culverts
      const lampY = Math.min(r.h - 1.6, 3.1);
      const busy = [...doorGaps.map(([a, b]) => [a - 0.6, b + 0.6]), ...culverts[side].map((o) => [o - ch.width / 2 - 0.6, o + ch.width / 2 + 0.6])];
      const spacing = inner > 16 ? 6.5 : 5;
      const count = Math.max(1, Math.floor(inner / spacing));
      for (let i = 0; i < count; i++) {
        const s = -inner / 2 + ((i + 0.5) / count) * inner;
        if (busy.some(([a, b]) => s > a && s < b)) continue;
        wallLamp(f.at(s, lampY, 0), f.inner, lampColor, r.flicker && R() > 0.5);
      }
    }

    // ── ceiling (with optional light shaft) + ribs ──
    const ceilY = r.h + 0.25;
    if (r.shaft) {
      const { x: sx0, z: sz0, size } = r.shaft;
      const x0 = r.x - r.w / 2, x1 = r.x + r.w / 2, z0 = r.z - r.d / 2, z1 = r.z + r.d / 2;
      const hx0 = r.x + sx0 - size / 2, hx1 = r.x + sx0 + size / 2, hz0 = r.z + sz0 - size / 2, hz1 = r.z + sz0 + size / 2;
      box('concrete', (x0 + hx0) / 2, ceilY, r.z, hx0 - x0, 0.5, r.d, COLORS.darkConcrete);
      box('concrete', (hx1 + x1) / 2, ceilY, r.z, x1 - hx1, 0.5, r.d, COLORS.darkConcrete);
      box('concrete', (hx0 + hx1) / 2, ceilY, (z0 + hz0) / 2, size, 0.5, hz0 - z0, COLORS.darkConcrete);
      box('concrete', (hx0 + hx1) / 2, ceilY, (hz1 + z1) / 2, size, 0.5, z1 - hz1, COLORS.darkConcrete);
      const sh = 7;
      const cx = r.x + sx0;
      const cz = r.z + sz0;
      box('brick', cx, r.h + sh / 2, hz0 - 0.25, size + 1, sh, 0.5);
      box('brick', cx, r.h + sh / 2, hz1 + 0.25, size + 1, sh, 0.5);
      box('brick', hx0 - 0.25, r.h + sh / 2, cz, 0.5, sh, size);
      box('brick', hx1 + 0.25, r.h + sh / 2, cz, 0.5, sh, size);
      // manhole skylight + grate at the top
      batch.add('sky', new THREE.CircleGeometry(size * 0.42, 32), M(cx, r.h + sh - 0.3, cz, 0, HALF_PI), '#ffffff');
      batch.add('rust', new THREE.TorusGeometry(size * 0.42, 0.08, 8, 32), M(cx, r.h + sh - 0.35, cz, 0, HALF_PI), COLORS.pipeRust);
      for (let i = -3; i <= 3; i++) box('rust', cx + i * size * 0.11, r.h + sh - 0.36, cz, 0.05, 0.06, size * 0.84, COLORS.pipeRust);
      box('concrete', cx, r.h + sh + 0.25, cz, size + 1, 0.5, size + 1, COLORS.darkConcrete);
      shafts.push({ x: cx, z: cz, top: r.h + sh - 0.4, bottom: 0, radius: size * 0.42 });
      addLamp([cx, r.h + 1.5, cz], LAMP.daylight, 60, 22, false);
    } else {
      box('concrete', r.x, ceilY, r.z, r.w, 0.5, r.d, COLORS.darkConcrete);
    }
    solid(r.x, ceilY, r.z, r.w, 0.5, r.d);

    // ribs across the shorter dimension, with brick pilasters underneath
    const ribAlongX = r.w >= r.d; // ribs positioned along x, spanning z
    const span = ribAlongX ? r.w : r.d;
    const ribCount = Math.max(1, Math.floor(span / 4.5));
    for (let i = 1; i < ribCount + 1; i++) {
      const s = -span / 2 + (i / (ribCount + 1)) * span;
      if (r.shaft && Math.abs(s - (ribAlongX ? r.shaft.x : r.shaft.z)) < r.shaft.size / 2 + 0.4) continue;
      if (ribAlongX) box('concrete', r.x + s, r.h - 0.22, r.z, 0.5, 0.45, r.d, COLORS.concrete);
      else box('concrete', r.x, r.h - 0.22, r.z + s, r.w, 0.45, 0.5, COLORS.concrete);
      for (const side of ribAlongX ? ['N', 'S'] : ['E', 'W']) {
        const blocked = [...doors[side].map((o) => [o - DOOR_W / 2 - 0.9, o + DOOR_W / 2 + 0.9]), ...culverts[side].map((o) => [o - ch.width / 2 - 0.5, o + ch.width / 2 + 0.5])];
        if (blocked.some(([a, b]) => s > a && s < b)) continue;
        const p = frames[side].at(s, 0, 0.14);
        const bottom = ch && channelUnder(r, side, s) ? -CHANNEL_DEPTH : 0;
        const ht = r.h - bottom;
        if (side === 'N' || side === 'S') {
          box('brick', p[0], bottom + ht / 2, p[2], 0.6, ht, 0.28);
          solid(p[0], bottom + ht / 2, p[2], 0.6, ht, 0.28);
        } else {
          box('brick', p[0], bottom + ht / 2, p[2], 0.28, ht, 0.6);
          solid(p[0], bottom + ht / 2, p[2], 0.28, ht, 0.6);
        }
      }
    }

    // hanging lamps in large rooms
    if (r.w * r.d > 200) {
      const nx = Math.max(1, Math.round(r.w / 9));
      const nz = Math.max(1, Math.round(r.d / 9));
      for (let i = 0; i < nx; i++) {
        for (let j = 0; j < nz; j++) {
          const lx = r.x - r.w / 2 + ((i + 0.5) / nx) * r.w;
          const lz = r.z - r.d / 2 + ((j + 0.5) / nz) * r.d;
          if (r.shaft && Math.abs(lx - (r.x + r.shaft.x)) < r.shaft.size && Math.abs(lz - (r.z + r.shaft.z)) < r.shaft.size) continue;
          hangingLamp(lx, lz, r.h, Math.max(3.6, r.h - 3.5), lampColor, r.flicker && R() > 0.4);
        }
      }
    }

    for (const prop of r.props ?? []) buildProp(r, prop, frames, R);
  }

  function channelUnder(r, side, s) {
    const ch = r.channel;
    if (!ch) return false;
    const perpendicular = (ch.axis === 'x' && (side === 'N' || side === 'S')) || (ch.axis === 'z' && (side === 'E' || side === 'W'));
    return perpendicular && Math.abs(s - ch.offset) < ch.width / 2;
  }

  /** Two-rail safety railing from a → b at floor height a[1]. Adds a collider. */
  function railing(a, b, color) {
    const ya = a[1];
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const len = Math.hypot(dx, dz);
    const posts = Math.max(2, Math.ceil(len / 1.6) + 1);
    for (let i = 0; i < posts; i++) {
      const t = i / (posts - 1);
      const x = a[0] + dx * t;
      const z = a[2] + dz * t;
      cylBetween('paint', [x, ya, z], [x, ya + 1.05, z], 0.03, color, true);
    }
    for (const h of [0.55, 1.05]) cylBetween('paint', [a[0], ya + h, a[2]], [b[0], ya + h, b[2]], 0.028, color, true);
    const cx = (a[0] + b[0]) / 2;
    const cz = (a[2] + b[2]) / 2;
    solid(cx, ya + 0.6, cz, Math.abs(dx) + 0.1, 1.2, Math.abs(dz) + 0.1);
  }

  // ──────────────────────────────── props ────────────────────────────────
  function buildProp(r, p, frames, R) {
    const x = r.x + (p.x ?? 0);
    const z = r.z + (p.z ?? 0);
    const ry = ((p.rot ?? 0) * PI) / 2;
    const rotXZ = (lx, lz) => [x + lx * Math.cos(ry) + lz * Math.sin(ry), z - lx * Math.sin(ry) + lz * Math.cos(ry)];
    const swap = (p.rot ?? 0) % 2 === 1;
    const footprint = (sx, sz, h, y0 = 0) => solid(x, y0 + h / 2, z, swap ? sz : sx, h, swap ? sx : sz);

    switch (p.type) {
      case 'table': {
        const rad = p.r ?? 2;
        cylY('concrete', x, 0.45, z, rad * 0.35, 0.9, COLORS.darkConcrete);
        cylY('concrete', x, 0.97, z, rad, 0.14, COLORS.stoneTrim);
        batch.add('rust', new THREE.TorusGeometry(rad, 0.05, 8, 48), M(x, 0.97, z, 0, HALF_PI), COLORS.pipeRust);
        solid(x, 0.5, z, rad * 1.4, 1.0, rad * 1.4);
        break;
      }
      case 'sirenValve': {
        cylY('paint', x, 1.3, z, 0.12, 0.6, COLORS.red);
        cylY('paint', x, 1.06, z, 0.3, 0.06, COLORS.yellow);
        const wy = 1.62;
        batch.add('paint', new THREE.TorusGeometry(0.42, 0.045, 10, 36), M(x, wy, z, 0, HALF_PI), COLORS.red);
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * PI * 2;
          cylBetween('paint', [x, wy, z], [x + Math.cos(a) * 0.42, wy, z + Math.sin(a) * 0.42], 0.025, COLORS.red, true);
        }
        cylY('paint', x, wy, z, 0.08, 0.12, COLORS.darkPaint);
        batch.add('glow', P.sphere, M(x, wy + 0.16, z, 0, 0, 0, 0.07, 0.07, 0.07), '#ff3a20');
        addLamp([x, wy + 0.5, z], '#ff4a30', 3, 5, false);
        break;
      }
      case 'pillar': {
        const s = p.s ?? 1;
        const base = p.base ?? 0;
        const ht = r.h - base;
        box('brick', x, base + ht / 2, z, 1.0 * s, ht, 1.0 * s);
        box('concrete', x, base + 0.25, z, 1.2 * s, 0.5, 1.2 * s, COLORS.stoneTrim);
        box('concrete', x, r.h - 0.3, z, 1.25 * s, 0.4, 1.25 * s, COLORS.stoneTrim);
        solid(x, base + ht / 2, z, 1.2 * s, ht, 1.2 * s);
        break;
      }
      case 'barrel': {
        const colors = ['#2d4f6b', '#7a2a1a', '#6b5d22', '#2f3b2a', '#4a4a48'];
        const color = p.color ?? colors[Math.floor(R() * colors.length)];
        if (p.tipped) {
          const a = R() * PI;
          batch.add('paint', P.cyl, M(x, 0.3, z, a, 0, HALF_PI, 0.3, 0.88, 0.3), color);
          for (const o of [-0.25, 0.25]) batch.add('paint', new THREE.TorusGeometry(0.305, 0.02, 6, 24), M(x + Math.cos(a) * o, 0.3, z - Math.sin(a) * o, a + HALF_PI), color);
          solid(x, 0.3, z, 0.8, 0.6, 0.8);
        } else {
          cylY('paint', x, 0.45, z, 0.3, 0.9, color);
          for (const y of [0.25, 0.65]) batch.add('paint', new THREE.TorusGeometry(0.305, 0.02, 6, 24), M(x, y, z, 0, HALF_PI), color);
          cylY('paint', x, 0.905, z, 0.27, 0.01, '#222222');
          solid(x, 0.45, z, 0.6, 0.9, 0.6);
        }
        break;
      }
      case 'crate': {
        const s = p.s ?? 1;
        const y0 = p.y ?? 0;
        const a = (R() - 0.5) * 0.3;
        box('wood', x, y0 + s / 2, z, s, s, s, '#8a6a45', a);
        // edge battens
        for (const dy of [0.06, s - 0.06]) {
          box('wood', x, y0 + dy, z, s + 0.04, 0.1, s + 0.04, '#6e5233', a);
        }
        solid(x, y0 + s / 2, z, s, s, s);
        break;
      }
      case 'valveWheel': {
        const f = frames[p.side];
        const base = f.at(p.offset, p.y ?? 1.3, 0);
        const tip = f.at(p.offset, p.y ?? 1.3, 0.35);
        cylBetween('rust', base, tip, 0.07, COLORS.pipeRust);
        const wy = f.ry;
        batch.add('paint', new THREE.TorusGeometry(0.28, 0.035, 8, 28), M(tip[0], tip[1], tip[2], wy), p.color ?? COLORS.red);
        const alongWallX = p.side === 'N' || p.side === 'S';
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * PI * 2 + 0.4;
          const t = Math.cos(a) * 0.28;
          const end = [tip[0] + (alongWallX ? t : 0), tip[1] + Math.sin(a) * 0.28, tip[2] + (alongWallX ? 0 : t)];
          cylBetween('paint', tip, end, 0.02, p.color ?? COLORS.red, true);
        }
        // vertical feed pipe from the floor up to the valve
        const down = f.at(p.offset, 0, 0.18);
        cylBetween('rust', down, [down[0], (p.y ?? 1.3) - 0.05, down[2]], 0.06, COLORS.pipeRust);
        break;
      }
      case 'gauge': {
        const f = frames[p.side];
        const c = f.at(p.offset, p.y ?? 1.5, 0.08);
        batch.add('paint', new THREE.CylinderGeometry(0.18, 0.18, 0.1, 24), M(c[0], c[1], c[2], f.ry, HALF_PI), '#3a3d3c');
        const face = f.at(p.offset, p.y ?? 1.5, 0.135);
        batch.add('screen', new THREE.CircleGeometry(0.15, 24), M(face[0], face[1], face[2], f.ry), '#d8d0b0');
        const pipeB = f.at(p.offset, 0, 0.08);
        cylBetween('rust', [pipeB[0], 0, pipeB[2]], [c[0], c[1] - 0.18, c[2]], 0.035, COLORS.pipeRust, true);
        break;
      }
      case 'ladder': {
        const f = frames[p.side];
        const ht = p.height ?? 5;
        for (const sgn of [-1, 1]) {
          const a = f.at(p.offset + sgn * 0.25, 0, 0.18);
          cylBetween('rust', a, [a[0], ht, a[2]], 0.03, COLORS.pipeRust, true);
        }
        for (let y = 0.3; y < ht; y += 0.3) {
          cylBetween('rust', f.at(p.offset - 0.25, y, 0.18), f.at(p.offset + 0.25, y, 0.18), 0.018, COLORS.pipeRust, true);
        }
        break;
      }
      case 'pipeStack': {
        const a = R() * PI;
        const pts = [
          [-0.32, 0.25],
          [0.32, 0.25],
          [0, 0.75],
        ];
        for (const [o, y] of pts) {
          const dx = Math.cos(a) * 1.4;
          const dz = -Math.sin(a) * 1.4;
          const ox = Math.sin(a) * o;
          const oz = Math.cos(a) * o;
          cylBetween('rust', [x + ox - dx, y, z + oz - dz], [x + ox + dx, y, z + oz + dz], 0.25, COLORS.pipeRust);
        }
        solid(x, 0.5, z, 2.4, 1.0, 2.4);
        break;
      }
      case 'filter': {
        cylY('paint', x, 1.1, z, 0.8, 2.2, '#4f5d63');
        batch.add('paint', P.sphere, M(x, 2.2, z, 0, 0, 0, 0.8, 0.35, 0.8), '#4f5d63');
        for (const y of [0.35, 1.1, 1.85]) batch.add('rust', new THREE.TorusGeometry(0.81, 0.04, 6, 32), M(x, y, z, 0, HALF_PI), COLORS.pipeRust);
        cylBetween('rust', [x, 2.5, z], [x, r.h, z], 0.12, COLORS.pipeRust);
        batch.add('screen', new THREE.PlaneGeometry(0.3, 0.12), M(x, 1.4, z + 0.81), '#7dffb0');
        solid(x, 1.2, z, 1.7, 2.4, 1.7);
        break;
      }
      case 'console': {
        const [sx, sz] = rotXZ(0, 0);
        box('paint', sx, 0.45, sz, 1.6, 0.9, 0.8, '#3b4245', ry);
        const [tx, tz] = rotXZ(0, -0.05);
        batch.add('paint', P.box, M(tx, 1.0, tz, ry, -0.5, 0, 1.6, 0.06, 0.75), '#2b3134');
        const [scx, scz] = rotXZ(0, -0.3);
        box('paint', scx, 1.35, scz, 1.2, 0.75, 0.12, '#1c2124', ry);
        const [fx, fz] = rotXZ(0, -0.235);
        batch.add('screen', new THREE.PlaneGeometry(1.05, 0.6), M(fx, 1.35, fz, ry), R() > 0.5 ? '#5cf2a0' : '#59b8ff');
        for (let i = 0; i < 6; i++) {
          const [bx, bz] = rotXZ(-0.6 + i * 0.24, 0.1);
          batch.add('glow', P.sphere, M(bx, 1.04, bz, 0, 0, 0, 0.025, 0.02, 0.025), ['#ff4a30', '#4aff70', '#ffd040'][i % 3]);
        }
        footprint(1.6, 0.9, 1.2);
        addLamp([scx + Math.sin(ry) * 0.7, 1.4, scz + Math.cos(ry) * 0.7], '#7fd8ff', 1.5, 4, false);
        break;
      }
      case 'tank': {
        const rad = p.r ?? 1.5;
        const ht = p.h ?? 4;
        cylY('paint', x, ht / 2, z, rad, ht, '#56614a');
        batch.add('paint', P.cone, M(x, ht + 0.3, z, 0, 0, 0, rad, 0.6, rad), '#56614a');
        for (let y = 0.4; y < ht; y += 1.1) batch.add('rust', new THREE.TorusGeometry(rad + 0.01, 0.045, 6, 40), M(x, y, z, 0, HALF_PI), COLORS.pipeRust);
        batch.add('glow', P.box, M(x, ht * 0.5, z + rad * 0.99, 0, 0, 0, 0.12, ht * 0.6, 0.04), '#9cff6a');
        cylBetween('rust', [x, ht + 0.5, z], [x, r.h, z], 0.15, COLORS.pipeRust);
        solid(x, ht / 2, z, rad * 2, ht, rad * 2);
        break;
      }
      case 'labTable': {
        box('paint', x, 0.92, z, 2.8, 0.08, 1.1, '#9aa0a2', ry);
        for (const lx of [-1.3, 1.3]) for (const lz of [-0.48, 0.48]) {
          const [px, pz] = rotXZ(lx, lz);
          box('paint', px, 0.45, pz, 0.06, 0.9, 0.06, '#6d7273');
        }
        for (let i = 0; i < 5; i++) {
          const [bx, bz] = rotXZ(-1 + i * 0.5, (R() - 0.5) * 0.5);
          const hh = 0.15 + R() * 0.15;
          batch.add('glow', P.cylLo, M(bx, 0.96 + hh / 2, bz, 0, 0, 0, 0.05, hh, 0.05), ['#8cff6a', '#6ad8ff', '#ffe06a'][i % 3]);
        }
        footprint(2.8, 1.1, 1.0);
        break;
      }
      case 'cabinet': {
        box('paint', x, 1.0, z, 1.0, 2.0, 0.55, '#5c6366', ry);
        const [fx, fz] = rotXZ(0, 0.28);
        box('paint', fx, 1.0, fz, 0.9, 1.85, 0.02, '#4d5457', ry);
        for (let i = 0; i < 3; i++) {
          const [lx, lz] = rotXZ(-0.25 + i * 0.25, 0.3);
          batch.add('glow', P.sphere, M(lx, 1.7, lz, 0, 0, 0, 0.03, 0.03, 0.03), ['#4aff70', '#ff4a30', '#ffd040'][(i + Math.floor(R() * 3)) % 3]);
        }
        const [hx, hz] = rotXZ(0.35, 0.3);
        box('rust', hx, 1.0, hz, 0.04, 0.3, 0.04, COLORS.pipeRust, ry);
        footprint(1.0, 0.55, 2.0);
        break;
      }
      case 'generator': {
        box('paint', x, 0.15, z, 3.2, 0.3, 1.8, '#2a2d2c');
        box('paint', x - 0.6, 0.95, z, 1.6, 1.3, 1.4, '#3e5a3a');
        batch.add('paint', P.cyl, M(x + 0.8, 0.95, z, 0, 0, HALF_PI, 0.6, 1.4, 0.6), '#3e5a3a');
        for (let i = -2; i <= 2; i++) batch.add('rust', new THREE.TorusGeometry(0.61, 0.03, 6, 24), M(x + 0.8 + i * 0.25, 0.95, z, HALF_PI), COLORS.pipeRust);
        cylBetween('rust', [x - 1, 1.6, z + 0.4], [x - 1, r.h, z + 0.4], 0.12, COLORS.pipeRust);
        batch.add('glow', P.sphere, M(x - 0.6, 1.4, z + 0.71, 0, 0, 0, 0.05, 0.05, 0.02), '#ffb020');
        batch.add('screen', new THREE.PlaneGeometry(0.5, 0.3), M(x - 0.6, 1.05, z + 0.705), '#ffcf70');
        solid(x, 0.9, z, 3.2, 1.8, 1.8);
        break;
      }
      case 'pumpUnit': {
        box('paint', x, 0.2, z, 3.6, 0.4, 1.8, '#2a2d2c');
        batch.add('paint', P.cyl, M(x - 0.7, 1.05, z, 0, 0, HALF_PI, 0.55, 1.8, 0.55), '#35546b');
        for (let i = -3; i <= 3; i++) batch.add('rust', new THREE.TorusGeometry(0.56, 0.025, 6, 24), M(x - 0.7 + i * 0.25, 1.05, z, HALF_PI), '#22313d');
        batch.add('paint', P.cyl, M(x + 1.0, 1.05, z, 0, HALF_PI, 0, 0.75, 0.6, 0.75), '#4a4f50');
        cylBetween('rust', [x + 1.0, 1.05, z + 0.3], [x + 1.0, 1.05, z + 1.6], 0.22, COLORS.pipeRust);
        cylBetween('rust', [x + 1.0, 1.8, z], [x + 1.0, r.h, z], 0.22, COLORS.pipeRust);
        batch.add('screen', new THREE.PlaneGeometry(0.35, 0.2), M(x - 0.7, 1.05, z + 0.56), '#ffdd88');
        solid(x, 0.9, z, 3.6, 1.8, 1.8);
        break;
      }
      case 'chair': {
        box('paint', x, 0.5, z, 0.5, 0.08, 0.5, '#2c3134');
        box('paint', x, 0.8, z + 0.24, 0.5, 0.55, 0.06, '#2c3134');
        cylY('rust', x, 0.25, z, 0.04, 0.5, '#555a5c', true);
        solid(x, 0.4, z, 0.5, 0.8, 0.5);
        break;
      }
      case 'shelf': {
        for (const lx of [-1.1, 1.1]) for (const lz of [-0.28, 0.28]) {
          const [px, pz] = rotXZ(lx, lz);
          box('rust', px, 1.1, pz, 0.05, 2.2, 0.05, '#5a5e5c');
        }
        for (const y of [0.15, 0.85, 1.55, 2.15]) {
          box('paint', x, y, z, 2.3, 0.05, 0.62, '#4b4f4e', ry);
          if (y < 2) for (let i = 0; i < 3; i++) {
            if (R() > 0.7) continue;
            const [bx, bz] = rotXZ(-0.75 + i * 0.75, 0);
            const s = 0.35 + R() * 0.2;
            box('wood', bx, y + s / 2 + 0.03, bz, s, s, s, '#8a6a45', ry + (R() - 0.5) * 0.4);
          }
        }
        footprint(2.3, 0.62, 2.2);
        break;
      }
      case 'grateWall':
        break; // culverts already get grates
      default:
        console.warn('Unknown prop', p.type);
    }
  }

  // ─────────────────────────────── tunnels ───────────────────────────────
  function buildTunnel(t) {
    batch.cell = t.id;
    const R = rng(t.id);
    const len = t.to - t.from;
    const hw = TUNNEL.width / 2;
    const ry = t.axis === 'z' ? 0 : HALF_PI;
    // local (u across, v up, w along) → world
    const at = (u, v, w) => (t.axis === 'z' ? [t.x + u, v, t.from + w] : [t.from + w, v, t.z - u]);

    // The vault starts at the rooms' outer wall faces: inside the wall thickness the arched
    // door opening already forms the tunnel surface (overlapping would z-fight).
    const shell = archShellGeometry(TUNNEL.width, TUNNEL.wallHeight, -0.3, len - 2 * WALL_T);
    const so = at(0, 0, WALL_T);
    batch.add('brick', shell, M(so[0], 0, so[2], ry));
    shell.dispose();

    // walkway + gutter
    const gw = 0.6;
    const walk = TUNNEL.width - gw;
    const wc = at(-hw + walk / 2, -0.25, len / 2);
    const gc = at(hw - gw / 2, -0.55, len / 2);
    const waterC = at(hw - gw / 2, 0, len / 2);
    if (t.axis === 'z') {
      box('concrete', wc[0], wc[1], wc[2], walk, 0.5, len, COLORS.concrete);
      box('concrete', gc[0], gc[1], gc[2], gw, 0.5, len, COLORS.darkConcrete);
      solid(wc[0], wc[1], wc[2], walk, 0.5, len);
      solid(gc[0], gc[1], gc[2], gw, 0.5, len);
      waters.push({ x: waterC[0], z: waterC[2], w: gw, d: len, y: -0.14, flow: [0, 1] });
    } else {
      box('concrete', wc[0], wc[1], wc[2], len, 0.5, walk, COLORS.concrete);
      box('concrete', gc[0], gc[1], gc[2], len, 0.5, gw, COLORS.darkConcrete);
      solid(wc[0], wc[1], wc[2], len, 0.5, walk);
      solid(gc[0], gc[1], gc[2], len, 0.5, gw);
      waters.push({ x: waterC[0], z: waterC[2], w: len, d: gw, y: -0.14, flow: [1, 0] });
    }
    // gutter curb
    const curb = at(hw - gw - 0.06, 0.04, len / 2);
    if (t.axis === 'z') box('concrete', curb[0], curb[1], curb[2], 0.12, 0.08, len, COLORS.stoneTrim);
    else box('concrete', curb[0], curb[1], curb[2], len, 0.08, 0.12, COLORS.stoneTrim);

    // walls + stepped vault colliders
    const bands = [
      [-0.3, TUNNEL.wallHeight, 0],
      [TUNNEL.wallHeight, TUNNEL.wallHeight + 0.8, hw - Math.sqrt(hw * hw - 0.8 * 0.8)],
      [TUNNEL.wallHeight + 0.8, TUNNEL.wallHeight + 1.3, hw - Math.sqrt(hw * hw - 1.3 * 1.3)],
    ];
    for (const [y0, y1, inset] of bands) {
      for (const sgn of [-1, 1]) {
        const c = at(sgn * (hw - inset + 0.5), (y0 + y1) / 2, len / 2);
        if (t.axis === 'z') solid(c[0], c[1], c[2], 1, y1 - y0, len);
        else solid(c[0], c[1], c[2], len, y1 - y0, 1);
      }
    }
    const top = at(0, TUNNEL.wallHeight + hw + 0.25, len / 2);
    if (t.axis === 'z') solid(top[0], top[1], top[2], TUNNEL.width, 0.5 + 0.4, len);
    else solid(top[0], top[1], top[2], len, 0.9, TUNNEL.width);

    // pipes along the vault on the gutter side
    const p1a = at(hw - 0.32, 2.45, 0);
    const p1b = at(hw - 0.32, 2.45, len);
    cylBetween('rust', p1a, p1b, 0.12, COLORS.pipeRust);
    const p2a = at(hw - 0.62, 2.95, 0);
    const p2b = at(hw - 0.62, 2.95, len);
    cylBetween('paint', p2a, p2b, 0.06, COLORS.pipeGreen);
    for (let w = 1.5; w < len - 0.5; w += 3) {
      cylBetween('rust', at(hw - 0.32, 2.45, w), at(hw - 0.32, 2.45, w + 0.08), 0.155, COLORS.pipeRust);
      const br = at(hw - 0.15, 2.45, w + 0.5);
      if (t.axis === 'z') box('paint', br[0], br[1], br[2], 0.3, 0.05, 0.06, COLORS.darkPaint);
      else box('paint', br[0], br[1], br[2], 0.06, 0.05, 0.3, COLORS.darkPaint);
    }
    // cable along the other wall
    cylBetween('paint', at(-hw + 0.05, 2.0, 0), at(-hw + 0.05, 2.0, len), 0.025, '#1a1a1a', true);

    // lamps: caged bulbs on the walkway wall
    const n = Math.max(1, Math.round(len / 7));
    for (let i = 0; i < n; i++) {
      const w = ((i + 0.5) / n) * len;
      const p = at(-hw, 2.0, w);
      const inward = t.axis === 'z' ? [1, 0] : [0, -1];
      wallLamp(p, inward, LAMP.sodium, R() > 0.75);
    }
  }

  for (const r of ROOMS) buildRoom(r);
  for (const t of resolveTunnels()) buildTunnel(t);

  return { cells: batch.build(), colliders, lamps, waters, shafts };
}
