// Remote player snapshot buffers + interpolation (outside React for performance).

const INTERP_DELAY = 110; // ms behind the newest snapshot
const buffers = new Map(); // id → [{ t, x, y, z, yaw, speed, grounded, flags }]

export function pushSnapshot(snap) {
  const t = performance.now();
  const seen = new Set();
  for (const [id, x, y, z, yaw, speed, grounded, flags, disguise] of snap.p) {
    seen.add(id);
    let b = buffers.get(id);
    if (!b) buffers.set(id, (b = []));
    b.push({ t, x, y, z, yaw, speed, grounded: !!grounded, flags, disguise: disguise || 0 });
    if (b.length > 20) b.shift();
  }
  // players missing from the snapshot are hidden (vented, dead to the living, disconnected)
  for (const [id, b] of buffers) if (!seen.has(id)) b.length = 0;
}

export function clearSnapshots() {
  buffers.clear();
}

const lerpAngle = (a, b, t) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
};

/** Interpolated state for a remote player, or null if not visible. */
export function sampleRemote(id, out = {}) {
  const b = buffers.get(id);
  if (!b || !b.length) return null;
  const now = performance.now();
  if (now - b[b.length - 1].t > 1500) return null; // stale
  const rt = now - INTERP_DELAY;
  let i = b.length - 1;
  while (i > 0 && b[i - 1].t > rt) i--;
  const b1 = b[i];
  const b0 = b[i - 1] ?? b1;
  const span = b1.t - b0.t;
  const k = span > 0 ? Math.min(1, Math.max(0, (rt - b0.t) / span)) : 1;
  out.x = b0.x + (b1.x - b0.x) * k;
  out.y = b0.y + (b1.y - b0.y) * k;
  out.z = b0.z + (b1.z - b0.z) * k;
  out.yaw = lerpAngle(b0.yaw, b1.yaw, k);
  out.speed = b1.speed;
  out.grounded = b1.grounded;
  out.flags = b1.flags;
  out.disguise = b1.disguise;
  return out;
}

/** Latest known (non-interpolated) positions, for gameplay range checks. */
export function latestRemote(id) {
  const b = buffers.get(id);
  return b && b.length ? b[b.length - 1] : null;
}

export function visibleRemoteIds() {
  return [...buffers.entries()].filter(([, b]) => b.length).map(([id]) => id);
}
