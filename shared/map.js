// Sewage City layout. Pure data: the client turns it into geometry + colliders,
// the server will use it for spawn points, task locations and validation.
//
// Coordinates: meters. +x = East, -z = North, y = up. Walkway floor level is y = 0.
// Room `channel`: a sewage channel crossing the room wall-to-wall.
//   axis 'x' → runs East-West at z = room.z + offset; axis 'z' → runs North-South at x = room.x + offset.
// Prop coordinates are relative to the room center. `rot` is in quarter turns.

export const TUNNEL = { width: 3.2, wallHeight: 2.2 }; // arch radius = width / 2
export const WALL_T = 0.5;
export const CHANNEL_DEPTH = 1.5;
export const WATER_LEVEL = -0.75;

export const LAMP = {
  sodium: '#ffb066',
  warm: '#ffc98a',
  fluoro: '#d9efff',
  red: '#ff5638',
  toxic: '#c6ff9a',
  daylight: '#bcd6ff',
};

export const ROOMS = [
  {
    id: 'junction', name: 'Central Junction', x: 0, z: 0, w: 24, d: 24, h: 10, lamp: LAMP.sodium,
    channel: { axis: 'x', offset: 6.5, width: 3.4, flow: 1 },
    shaft: { x: 0, z: -2, size: 3.2 },
    props: [
      { type: 'table', x: 0, z: -2, r: 2.6 },
      { type: 'sirenValve', x: 0, z: -2 },
      { type: 'pillar', x: -8, z: -8 }, { type: 'pillar', x: 8, z: -8 },
      { type: 'pillar', x: -8, z: 2.5 }, { type: 'pillar', x: 8, z: 2.5 },
      { type: 'barrel', x: -10.6, z: -10.4 }, { type: 'barrel', x: -9.8, z: -10.8 }, { type: 'barrel', x: -10.7, z: -9.4, tipped: true },
      { type: 'crate', x: 10.4, z: -10.3, s: 1 }, { type: 'crate', x: 10.5, z: -9.0, s: 0.8 }, { type: 'crate', x: 10.4, z: -10.2, s: 0.7, y: 1 },
      { type: 'valveWheel', side: 'N', offset: -6, y: 1.4 }, { type: 'valveWheel', side: 'N', offset: 6, y: 1.4 },
      { type: 'ladder', side: 'W', offset: -7, height: 6 },
    ],
  },
  {
    id: 'northHall', name: 'North Cistern', x: 0, z: -30, w: 10, d: 10, h: 7, lamp: LAMP.sodium,
    props: [
      { type: 'barrel', x: 3.6, z: -3.6 }, { type: 'barrel', x: 2.8, z: -3.9 },
      { type: 'valveWheel', side: 'N', offset: 3, y: 1.3 },
      { type: 'pipeStack', x: -3.6, z: 3.6 },
    ],
  },
  {
    id: 'reservoir', name: 'Overflow Reservoir', x: 0, z: -58, w: 26, d: 16, h: 9, lamp: LAMP.warm,
    channel: { axis: 'x', offset: -1.2, width: 8, flow: 0.25 },
    props: [
      { type: 'pillar', x: -7, z: -1.2, base: -CHANNEL_DEPTH }, { type: 'pillar', x: 7, z: -1.2, base: -CHANNEL_DEPTH },
      { type: 'pillar', x: -7, z: 5.5 }, { type: 'pillar', x: 7, z: 5.5 },
      { type: 'gauge', side: 'S', offset: 5, y: 1.5 }, { type: 'gauge', side: 'S', offset: -5, y: 1.5 },
      { type: 'ladder', side: 'N', offset: 9, height: 7 },
    ],
  },
  {
    id: 'filtration', name: 'Filtration Plant', x: -30, z: -30, w: 16, d: 14, h: 6, lamp: LAMP.fluoro,
    channel: { axis: 'z', offset: 4.5, width: 2.4, flow: 1 },
    props: [
      { type: 'filter', x: -4.5, z: -4 }, { type: 'filter', x: -1.5, z: -4 }, { type: 'filter', x: -4.5, z: 3.6 }, { type: 'filter', x: -1.5, z: 3.6 },
      { type: 'console', x: -6.6, z: 0, rot: 1 },
      { type: 'valveWheel', side: 'N', offset: -3, y: 1.3 },
    ],
  },
  {
    id: 'treatment', name: 'Treatment Tanks', x: 30, z: -30, w: 18, d: 14, h: 7, lamp: LAMP.toxic,
    channel: { axis: 'z', offset: -5, width: 2.6, flow: -1 },
    props: [
      { type: 'tank', x: 2.5, z: -3.2, r: 1.7, h: 4.2 }, { type: 'tank', x: 6.5, z: -3.2, r: 1.5, h: 3.8 },
      { type: 'tank', x: 2.5, z: 3.4, r: 1.6, h: 4.0 }, { type: 'tank', x: 6.5, z: 3.4, r: 1.5, h: 3.4 },
      { type: 'gauge', side: 'N', offset: 0, y: 1.5 },
      { type: 'barrel', x: -8, z: 5.8, color: '#6d7d2a' }, { type: 'barrel', x: -7.2, z: 6.0, color: '#6d7d2a' },
    ],
  },
  {
    id: 'lab', name: 'Water Lab', x: 58, z: -30, w: 12, d: 10, h: 5, lamp: LAMP.fluoro,
    props: [
      { type: 'labTable', x: 0, z: -2.6, rot: 0 }, { type: 'labTable', x: 0, z: 2.6, rot: 0 },
      { type: 'console', x: 5.2, z: 0, rot: 3 },
      { type: 'cabinet', x: 3, z: -4.3, rot: 0 }, { type: 'cabinet', x: 4.2, z: -4.3, rot: 0 },
    ],
  },
  {
    id: 'storage', name: 'Storage', x: -30, z: 0, w: 14, d: 12, h: 5, lamp: LAMP.sodium,
    props: [
      { type: 'crate', x: -5, z: -4, s: 1.1 }, { type: 'crate', x: -3.8, z: -4.1, s: 0.9 }, { type: 'crate', x: -5, z: -4, s: 0.8, y: 1.1 },
      { type: 'crate', x: -5.2, z: 3.8, s: 1 }, { type: 'crate', x: -5.0, z: 2.6, s: 0.9 },
      { type: 'barrel', x: 4.5, z: -4.4 }, { type: 'barrel', x: 5.3, z: -4.2 }, { type: 'barrel', x: 4.9, z: -3.4 },
      { type: 'barrel', x: 4.8, z: 4.4, tipped: true }, { type: 'pipeStack', x: 0.5, z: 4.2 },
      { type: 'shelf', x: -1.5, z: -5.4, rot: 0 }, { type: 'shelf', x: 1.5, z: -5.4, rot: 0 },
    ],
  },
  {
    id: 'control', name: 'Control Room', x: 30, z: 0, w: 14, d: 12, h: 5, lamp: LAMP.fluoro,
    props: [
      { type: 'console', x: 0, z: -4.8, rot: 0 }, { type: 'console', x: -2.4, z: -4.8, rot: 0 }, { type: 'console', x: 2.4, z: -4.8, rot: 0 },
      { type: 'console', x: 5.8, z: 1.5, rot: 3 }, { type: 'console', x: 5.8, z: -1.5, rot: 3 },
      { type: 'cabinet', x: -5.6, z: -5.3, rot: 0 }, { type: 'cabinet', x: -4.4, z: -5.3, rot: 0 },
      { type: 'chair', x: 0, z: -3.4 }, { type: 'chair', x: -2.4, z: -3.5 },
    ],
  },
  {
    id: 'power', name: 'Power Room', x: -30, z: 30, w: 14, d: 12, h: 6, lamp: LAMP.red, flicker: true,
    props: [
      { type: 'cabinet', x: -6.2, z: -3, rot: 1 }, { type: 'cabinet', x: -6.2, z: -1.8, rot: 1 }, { type: 'cabinet', x: -6.2, z: -0.6, rot: 1 },
      { type: 'cabinet', x: -6.2, z: 1.8, rot: 1 }, { type: 'cabinet', x: -6.2, z: 3, rot: 1 },
      { type: 'generator', x: 1.5, z: -2.5 }, { type: 'generator', x: 1.5, z: 2.5 },
      { type: 'gauge', side: 'S', offset: -3, y: 1.5 },
    ],
  },
  {
    id: 'southHall', name: 'South Cistern', x: 0, z: 30, w: 10, d: 10, h: 7, lamp: LAMP.sodium,
    props: [
      { type: 'barrel', x: -3.6, z: 3.6 }, { type: 'crate', x: 3.5, z: 3.5, s: 1 },
      { type: 'valveWheel', side: 'S', offset: -3, y: 1.3 },
    ],
  },
  {
    id: 'pump', name: 'Pump Station', x: 30, z: 30, w: 18, d: 14, h: 7, lamp: LAMP.sodium,
    channel: { axis: 'z', offset: 5, width: 3, flow: 1 },
    props: [
      { type: 'pumpUnit', x: -4.5, z: -3.5, rot: 0 }, { type: 'pumpUnit', x: -4.5, z: 3.5, rot: 0 }, { type: 'pumpUnit', x: 0.5, z: -3.5, rot: 0 },
      { type: 'gauge', side: 'N', offset: -2, y: 1.6 },
      { type: 'ladder', side: 'E', offset: -4, height: 5.5 },
    ],
  },
  {
    id: 'outfall', name: 'Outfall', x: 58, z: 30, w: 14, d: 16, h: 8, lamp: LAMP.warm,
    channel: { axis: 'x', offset: 4, width: 4, flow: 1, bridges: [0] },
    props: [
      { type: 'grateWall', side: 'E', offset: 4, width: 4 },
      { type: 'barrel', x: -5, z: -6 }, { type: 'barrel', x: -4.2, z: -6.3 },
      { type: 'valveWheel', side: 'N', offset: 2, y: 1.4 },
    ],
  },
  {
    id: 'catacombs', name: 'Maintenance Catacombs', x: 0, z: 58, w: 22, d: 14, h: 5, lamp: LAMP.warm, flicker: true,
    props: [
      ...[-7.5, -2.5, 2.5, 7.5].flatMap((x) => [-3, 3].map((z) => ({ type: 'pillar', x, z, s: 0.8 }))),
      { type: 'crate', x: -9.5, z: 5.5, s: 0.9 }, { type: 'barrel', x: 9.5, z: -5.5, tipped: true },
      { type: 'pipeStack', x: 9, z: 5 },
    ],
  },
];

/** Tunnels connect two rooms that share an x (N-S tunnel) or a z (E-W tunnel) coordinate. */
export const TUNNELS = [
  ['reservoir', 'northHall'],
  ['filtration', 'northHall'],
  ['northHall', 'treatment'],
  ['treatment', 'lab'],
  ['filtration', 'storage'],
  ['storage', 'junction'],
  ['northHall', 'junction'],
  ['junction', 'control'],
  ['treatment', 'control'],
  ['storage', 'power'],
  ['junction', 'southHall'],
  ['power', 'southHall'],
  ['southHall', 'pump'],
  ['pump', 'outfall'],
  ['control', 'pump'],
  ['southHall', 'catacombs'],
];

export const SPAWN = { x: 0, y: 0, z: 3, yaw: Math.PI };

/** Siren Valve (emergency meeting button) on the Junction table. */
export const SIREN = { x: 0, z: -2 };

/** Seat i of n around the meeting table, facing the table. */
export function meetingSeat(i, n) {
  const a = (i / Math.max(1, n)) * Math.PI * 2 + Math.PI / 2;
  const r = 3.7;
  const x = SIREN.x + Math.cos(a) * r;
  const z = SIREN.z + Math.sin(a) * r;
  return { x, z, yaw: Math.atan2(SIREN.x - x, SIREN.z - z) };
}

/** Drain pipes (Mimic vents). Each vent links to the listed vents. */
export const VENTS = [
  { id: 'v-junction', room: 'junction', x: -6, z: -9, links: ['v-storage', 'v-power'] },
  { id: 'v-storage', room: 'storage', x: -27, z: 3.5, links: ['v-junction', 'v-power'] },
  { id: 'v-power', room: 'power', x: -25, z: 34.5, links: ['v-junction', 'v-storage'] },
  { id: 'v-north', room: 'northHall', x: 2.5, z: -27.5, links: ['v-reservoir', 'v-filtration'] },
  { id: 'v-reservoir', room: 'reservoir', x: -10, z: -53.5, links: ['v-north', 'v-filtration'] },
  { id: 'v-filtration', room: 'filtration', x: -34.5, z: -31.5, links: ['v-north', 'v-reservoir'] },
  { id: 'v-treatment', room: 'treatment', x: 28.5, z: -33.5, links: ['v-lab', 'v-control'] },
  { id: 'v-lab', room: 'lab', x: 61.5, z: -26.8, links: ['v-treatment', 'v-control'] },
  { id: 'v-control', room: 'control', x: 26, z: 4, links: ['v-treatment', 'v-lab'] },
  { id: 'v-pump', room: 'pump', x: 30, z: 34.5, links: ['v-outfall', 'v-south'] },
  { id: 'v-outfall', room: 'outfall', x: 54, z: 26, links: ['v-pump'] },
  { id: 'v-south', room: 'southHall', x: -3, z: 27, links: ['v-pump', 'v-catacombs'] },
  { id: 'v-catacombs', room: 'catacombs', x: -5, z: 58, links: ['v-south'] },
];
export const ventById = (id) => VENTS.find((v) => v.id === id);

/** Security cameras viewed from the Control Room. */
export const CAMERAS = [
  { id: 'cam-junction', label: 'Central Junction', pos: [11.2, 8, 11.2], target: [0, 0.5, -2] },
  { id: 'cam-pump', label: 'Pump Station', pos: [38.4, 6.2, 36.4], target: [27, 0.5, 28] },
  { id: 'cam-north', label: 'North Cistern', pos: [4.4, 6.2, -25.4], target: [-1.5, 0.5, -32] },
  { id: 'cam-storage', label: 'Storage', pos: [-23.4, 4.5, 5.4], target: [-31, 0.5, -1.5] },
];

export function roomAt(x, z) {
  return ROOMS.find((r) => Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2) ?? null;
}

export const roomById = (id) => ROOMS.find((r) => r.id === id);

/** Resolve tunnels into concrete segments with door positions. */
export function resolveTunnels() {
  return TUNNELS.map(([aId, bId]) => {
    let a = roomById(aId);
    let b = roomById(bId);
    if (a.x === b.x) {
      if (a.z > b.z) [a, b] = [b, a]; // a is north
      return { id: `${a.id}-${b.id}`, axis: 'z', a, b, x: a.x, from: a.z + a.d / 2, to: b.z - b.d / 2 };
    }
    if (a.z === b.z) {
      if (a.x > b.x) [a, b] = [b, a]; // a is west
      return { id: `${a.id}-${b.id}`, axis: 'x', a, b, z: a.z, from: a.x + a.w / 2, to: b.x - b.w / 2 };
    }
    throw new Error(`Tunnel ${aId}-${bId}: rooms are not aligned`);
  });
}

/** Door openings per room side: { N|S|E|W: [offsetAlongWall] } (offset from room center). */
export function roomDoors(room) {
  const doors = { N: [], S: [], E: [], W: [] };
  for (const t of resolveTunnels()) {
    if (t.axis === 'z') {
      if (t.a === room) doors.S.push(t.x - room.x);
      if (t.b === room) doors.N.push(t.x - room.x);
    } else {
      if (t.a === room) doors.E.push(t.z - room.z);
      if (t.b === room) doors.W.push(t.z - room.z);
    }
  }
  return doors;
}

/** Which named area contains a point (rooms first, then tunnels). */
export function areaAt(x, z) {
  for (const r of ROOMS) {
    if (Math.abs(x - r.x) <= r.w / 2 && Math.abs(z - r.z) <= r.d / 2) return r.name;
  }
  for (const t of resolveTunnels()) {
    const half = TUNNEL.width / 2 + 0.5;
    if (t.axis === 'z' && Math.abs(x - t.x) <= half && z >= t.from - 0.5 && z <= t.to + 0.5) return `Tunnel · ${t.a.name} ↔ ${t.b.name}`;
    if (t.axis === 'x' && Math.abs(z - t.z) <= half && x >= t.from - 0.5 && x <= t.to + 0.5) return `Tunnel · ${t.a.name} ↔ ${t.b.name}`;
  }
  return 'Sewers';
}
