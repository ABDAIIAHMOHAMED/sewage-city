// Interactive stations (tasks, sabotage fixes, consoles), task definitions and sabotages.
// Shared by the server (validation) and the client (markers, panels, minimap).

/**
 * Station = a spot in the world where the player stands to interact. y = marker height.
 * `device` (optional) = extra prop rendered next to it: { type: panel|valve|scrubber|drain, dx, dz }.
 */
export const STATIONS = [
  // tasks
  { id: 'storage-wires', room: 'storage', x: -31.5, z: -4.3, y: 1.2, label: 'Storage junction box', device: { type: 'panel', dx: 0, dz: -0.75 } },
  { id: 'control-wires', room: 'control', x: 35.4, z: 3.2, y: 1.2, label: 'Control junction box', device: { type: 'panel', dx: 1.2, dz: 0 } },
  { id: 'filtration-filter', room: 'filtration', x: -34.5, z: -32.3, y: 1.4, label: 'Filter drum' },
  { id: 'north-weld', room: 'northHall', x: 3, z: -34.1, y: 1.3, label: 'Leaking main' },
  { id: 'reservoir-pressure', room: 'reservoir', x: 5, z: -50.9, y: 1.5, label: 'Pressure gauges' },
  { id: 'south-unclog', room: 'southHall', x: -3, z: 33.8, y: 1.0, label: 'Clogged drain', device: { type: 'drain', dx: 0, dz: 0.6 } },
  { id: 'pump-calibrate', room: 'pump', x: 28, z: 23.9, y: 1.6, label: 'Pump gauge' },
  { id: 'pump-pipes', room: 'pump', x: 30.5, z: 28.3, y: 1.2, label: 'Pump manifold' },
  { id: 'catacombs-rats', room: 'catacombs', x: 9, z: 61.2, y: 0.6, label: 'Rat nest' },
  { id: 'treatment-algae', room: 'treatment', x: 32.5, z: -30.9, y: 1.8, label: 'Tank viewing window' },
  { id: 'treatment-sample', room: 'treatment', x: 36.5, z: -29.4, y: 1.4, label: 'Sample tap' },
  { id: 'lab-analyzer', room: 'lab', x: 62.2, z: -30, y: 1.3, label: 'Water analyzer' },
  { id: 'power-divert', room: 'power', x: -35.1, z: 27.4, y: 1.4, label: 'Power divert lever' },
  { id: 'junction-power', room: 'junction', x: -9.6, z: -10.8, y: 1.4, label: 'Junction power node', device: { type: 'panel', dx: 0, dz: -0.85 } },
  { id: 'pump-power', room: 'pump', x: 24, z: 35.9, y: 1.4, label: 'Pump power node', device: { type: 'panel', dx: 0, dz: 0.75 } },
  { id: 'outfall-inspect', room: 'outfall', x: 60, z: 23.4, y: 1.4, label: 'Outfall main pipe' },
  // sabotage fixes
  { id: 'power-lights', room: 'power', x: -35.1, z: 30.6, y: 1.6, label: 'Breaker panel', device: { type: 'panel', dx: -0.85, dz: 0 } },
  { id: 'control-comms', room: 'control', x: 25, z: -4.4, y: 1.6, label: 'Comms relay' },
  { id: 'pump-valve-a', room: 'pump', x: 22.8, z: 24.6, y: 1.3, label: 'Flood valve A', device: { type: 'valve', dx: -0.9, dz: 0 } },
  { id: 'pump-valve-b', room: 'pump', x: 37.6, z: 24.6, y: 1.3, label: 'Flood valve B', device: { type: 'valve', dx: 0.9, dz: 0 } },
  { id: 'filtration-scrubber', room: 'filtration', x: -23.3, z: -24.4, y: 1.4, label: 'Gas scrubber', device: { type: 'scrubber', dx: 0.7, dz: 0 } },
  { id: 'treatment-scrubber', room: 'treatment', x: 22.2, z: -24.4, y: 1.4, label: 'Gas scrubber', device: { type: 'scrubber', dx: -0.7, dz: 0 } },
  // consoles
  { id: 'security', room: 'control', x: 30, z: -3.7, y: 1.4, label: 'Security cameras' },
  { id: 'admin', room: 'control', x: 32.4, z: -3.7, y: 1.4, label: 'Pressure map' },
];
export const stationById = (id) => STATIONS.find((s) => s.id === id);

/**
 * Task definitions. Each step happens at a station and runs a minigame `kind`.
 * type: common (everyone gets the same), short, long. visual = others can see it.
 */
export const TASKS = [
  { id: 'wires-storage', name: 'Splice Wires', type: 'common', steps: [{ station: 'storage-wires', kind: 'wires' }] },
  { id: 'filter', name: 'Swap Filter', type: 'common', steps: [{ station: 'filtration-filter', kind: 'filter' }] },
  { id: 'weld', name: 'Weld the Leak', type: 'short', steps: [{ station: 'north-weld', kind: 'weld' }] },
  { id: 'pressure', name: 'Pressure Balance', type: 'short', steps: [{ station: 'reservoir-pressure', kind: 'pressure' }] },
  { id: 'unclog', name: 'Unclog the Drain', type: 'short', steps: [{ station: 'south-unclog', kind: 'unclog' }] },
  { id: 'calibrate', name: 'Calibrate Pump', type: 'short', steps: [{ station: 'pump-calibrate', kind: 'calibrate' }] },
  { id: 'rats', name: 'Clear Rat Nest', type: 'short', steps: [{ station: 'catacombs-rats', kind: 'rats' }] },
  { id: 'algae', name: 'Scrub Algae', type: 'short', steps: [{ station: 'treatment-algae', kind: 'algae' }] },
  { id: 'wires-control', name: 'Splice Wires', type: 'short', steps: [{ station: 'control-wires', kind: 'wires' }] },
  { id: 'inspect', name: 'Inspect Outfall Pipe', type: 'short', visual: true, steps: [{ station: 'outfall-inspect', kind: 'inspect' }] },
  { id: 'pipes', name: 'Pipe Rotation', type: 'long', steps: [{ station: 'pump-pipes', kind: 'pipes' }] },
  {
    id: 'sample',
    name: 'Water Sample',
    type: 'long',
    steps: [
      { station: 'treatment-sample', kind: 'sampleFill' },
      { station: 'lab-analyzer', kind: 'sampleAnalyze' },
    ],
  },
  {
    id: 'power-junction',
    name: 'Reroute Power',
    type: 'long',
    steps: [
      { station: 'power-divert', kind: 'powerDivert' },
      { station: 'junction-power', kind: 'powerAccept' },
    ],
  },
  {
    id: 'power-pump',
    name: 'Reroute Power',
    type: 'long',
    steps: [
      { station: 'power-divert', kind: 'powerDivert' },
      { station: 'pump-power', kind: 'powerAccept' },
    ],
  },
];
export const taskById = (id) => TASKS.find((t) => t.id === id);

/** Minimum time (ms) a minigame must stay open before the server accepts completion. */
export const MIN_TASK_MS = {
  wires: 1500, filter: 1500, weld: 1500, pressure: 1500, unclog: 1500, calibrate: 1500, rats: 1500, algae: 1500,
  inspect: 3500, pipes: 2000, sampleFill: 1200, sampleAnalyze: 300, powerDivert: 700, powerAccept: 500,
};

export const SABOTAGES = {
  lights: { label: 'Lights Out', critical: false, stations: ['power-lights'], icon: '💡' },
  comms: { label: 'Comms Static', critical: false, stations: ['control-comms'], icon: '📡' },
  flood: { label: 'Flood Valve', critical: true, duration: 45, stations: ['pump-valve-a', 'pump-valve-b'], mode: 'simultaneous', icon: '🌊' },
  gas: { label: 'Toxic Gas Leak', critical: true, duration: 40, stations: ['filtration-scrubber', 'treatment-scrubber'], mode: 'each', icon: '☣' },
};

/** Minigame kind for each sabotage fix station. */
export const FIX_KIND = {
  'power-lights': 'fixLights',
  'control-comms': 'fixComms',
  'pump-valve-a': 'fixFlood',
  'pump-valve-b': 'fixFlood',
  'filtration-scrubber': 'fixGas',
  'treatment-scrubber': 'fixGas',
};

export const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
