// Shared between the game server (inside Vite) and the browser client.

export const MAX_PLAYERS = 10;

export const NET = {
  SERVER_INFO: 'server:info',
  HELLO: 'client:hello', // profile update while on the menu (presence list)
  PRESENCE: 'presence',
  PING: 'net:ping',
  JOIN: 'client:join', // enter the match / lobby  { name, skin, device, token }
  LEAVE: 'client:leave',
  JOINED: 'joined', // server → client { id, token, skin }
  STATE: 'game:state', // per-recipient game state (on change)
  SNAP: 'snap', // positions at TICK_HZ
  MOVE: 'move', // client position report
  TELEPORT: 'teleport', // server → client forced position
  EVENT: 'event', // one-shot events (kill, report, meeting, eject…)
  CHAT: 'chat',
  ACTION: 'action', // client → server { type, ... } with ack
  RTC: 'rtc', // WebRTC voice signalling relay { to | from, data }
};

export const TICK_HZ = 15; // server snapshot rate
export const MOVE_HZ = 15; // client position report rate

/** Interaction ranges (meters, horizontal). */
export const RANGE = {
  use: 1.9,
  report: 3.5,
  vent: 1.4,
  emergency: 4.2, // seats around the table (r = 3.7) can reach the Siren Valve
};

export const TIMING = {
  introMs: 4500, // role reveal; movement frozen
  meetingIntroMs: 3000,
  resultMs: 7500, // vote result + ejection cutscene
  firstKillCooldownS: 12,
  sabotageCooldownS: 30,
  doorCooldownS: 20,
  doorLockS: 10,
  analyzeS: 25, // Water Sample analysis wait
  reconnectGraceS: 60,
  endAutoLobbyS: 20,
  shiftS: 20, // Shapeshifter disguise duration
  shiftCooldownS: 30,
};

/** Special roles (layered on crew / mimic). */
export const SUB_ROLES = {
  engineer: { label: 'Engineer', of: 'crew', blurb: 'You can travel through the drain pipes. You cannot kill.' },
  medic: { label: 'Medic', of: 'crew', blurb: 'Shield one turtle. Their shell survives one attack. Recharges after each meeting.' },
  shapeshifter: { label: 'Shapeshifter', of: 'mimic', blurb: 'Disguise yourself as another turtle for 20 seconds.' },
};

/** Host-configurable match settings. */
export const SETTINGS_SCHEMA = {
  mimics: { label: 'Mimics', min: 1, max: 3, step: 1, def: 1 },
  killCooldown: { label: 'Kill cooldown', min: 10, max: 60, step: 5, def: 25, unit: 's' },
  killRange: { label: 'Kill range', min: 1.2, max: 2.4, step: 0.4, def: 1.6, unit: 'm' },
  playerSpeed: { label: 'Player speed', min: 0.75, max: 1.5, step: 0.25, def: 1, unit: '×' },
  crewVision: { label: 'Crew vision', min: 8, max: 30, step: 2, def: 18, unit: 'm' },
  mimicVision: { label: 'Mimic vision', min: 8, max: 30, step: 2, def: 24, unit: 'm' },
  commonTasks: { label: 'Common tasks', min: 0, max: 2, step: 1, def: 1 },
  shortTasks: { label: 'Short tasks', min: 0, max: 5, step: 1, def: 3 },
  longTasks: { label: 'Long tasks', min: 0, max: 3, step: 1, def: 1 },
  emergencyMeetings: { label: 'Emergency meetings', min: 0, max: 5, step: 1, def: 1 },
  emergencyCooldown: { label: 'Emergency cooldown', min: 0, max: 60, step: 5, def: 15, unit: 's' },
  discussionTime: { label: 'Discussion time', min: 0, max: 120, step: 15, def: 30, unit: 's' },
  votingTime: { label: 'Voting time', min: 15, max: 180, step: 15, def: 45, unit: 's' },
  engineers: { label: 'Engineers (crew, use drains)', min: 0, max: 2, step: 1, def: 0 },
  medics: { label: 'Medics (crew, one shield)', min: 0, max: 1, step: 1, def: 0 },
  shapeshifters: { label: 'Mimics can shapeshift', type: 'bool', def: false },
  confirmEjects: { label: 'Confirm ejects', type: 'bool', def: true },
  anonymousVotes: { label: 'Anonymous votes', type: 'bool', def: false },
  taskBarUpdates: { label: 'Task bar updates', type: 'enum', options: ['always', 'meetings', 'never'], def: 'always' },
};

export const defaultSettings = () => Object.fromEntries(Object.entries(SETTINGS_SCHEMA).map(([k, v]) => [k, v.def]));

export function sanitizeSettings(input = {}, base = defaultSettings()) {
  const out = { ...base };
  for (const [k, s] of Object.entries(SETTINGS_SCHEMA)) {
    if (!(k in input)) continue;
    const v = input[k];
    if (s.type === 'bool') out[k] = !!v;
    else if (s.type === 'enum') out[k] = s.options.includes(v) ? v : out[k];
    else if (Number.isFinite(+v)) out[k] = Math.min(s.max, Math.max(s.min, Math.round(+v / s.step) * s.step));
  }
  out.killRange = +out.killRange.toFixed(2);
  return out;
}

/** Minimum players to start: Mimics must be outnumbered. */
export const minPlayersFor = (mimics) => mimics * 2 + 1;

/**
 * Original turtle engineer skins. Colors are linear-ish sRGB hex strings.
 * skin/skinDark/belly → reptile skin, shell/shellDark/shellLight → carapace,
 * plastron → belly plate, helmet/belt → gear, lamp → head-lamp light color.
 */
export const SKINS = [
  { id: 'brine', name: 'Brine', skin: '#5f6b45', skinDark: '#2f3622', belly: '#b9a877', shell: '#4a3b26', shellDark: '#1f170d', shellLight: '#8a6a3c', plastron: '#b8a06a', helmet: '#c99a1e', belt: '#4b3423', lamp: '#ffe2b0' },
  { id: 'moss', name: 'Moss', skin: '#4f6a3a', skinDark: '#25331b', belly: '#a9a56c', shell: '#38452a', shellDark: '#151b0e', shellLight: '#6f7f45', plastron: '#a69a62', helmet: '#d8d2c2', belt: '#3a2a1c', lamp: '#fff1cc' },
  { id: 'grit', name: 'Grit', skin: '#6b6a58', skinDark: '#34332a', belly: '#bdb08a', shell: '#4d4537', shellDark: '#201c15', shellLight: '#857760', plastron: '#b3a47e', helmet: '#b2401f', belt: '#2d2a26', lamp: '#ffd59a' },
  { id: 'coral', name: 'Coral', skin: '#6e6045', skinDark: '#382f20', belly: '#c4ae7c', shell: '#5a3524', shellDark: '#24130b', shellLight: '#9b5c38', plastron: '#c2a472', helmet: '#2f6db5', belt: '#523a26', lamp: '#d8ecff' },
  { id: 'flint', name: 'Flint', skin: '#555c50', skinDark: '#272b25', belly: '#a8a284', shell: '#3a3a36', shellDark: '#151513', shellLight: '#6a6a60', plastron: '#a39b7c', helmet: '#e0b21a', belt: '#1f1f1f', lamp: '#fff4d6' },
  { id: 'silt', name: 'Silt', skin: '#73694d', skinDark: '#3a3424', belly: '#cbb98a', shell: '#5e4b2e', shellDark: '#271d10', shellLight: '#a0814d', plastron: '#c9b07a', helmet: '#3f7a3a', belt: '#4a3a28', lamp: '#ffe8bd' },
  { id: 'rust', name: 'Rust', skin: '#62583c', skinDark: '#30291b', belly: '#b7a272', shell: '#5c2f18', shellDark: '#240f06', shellLight: '#9a5124', plastron: '#b79a66', helmet: '#d36a1c', belt: '#3b2617', lamp: '#ffd2a0' },
  { id: 'kelp', name: 'Kelp', skin: '#3f5b3c', skinDark: '#1d2b1c', belly: '#9ea36f', shell: '#2d3b2b', shellDark: '#0f160f', shellLight: '#58704f', plastron: '#9b9566', helmet: '#7d2f8c', belt: '#2c241a', lamp: '#e6d7ff' },
  { id: 'pebble', name: 'Pebble', skin: '#6a6b5e', skinDark: '#34352d', belly: '#c3bd9e', shell: '#55504a', shellDark: '#22201d', shellLight: '#8e877c', plastron: '#bdb393', helmet: '#e8e8e8', belt: '#5a4530', lamp: '#ffffff' },
  { id: 'tide', name: 'Tide', skin: '#4e6555', skinDark: '#233027', belly: '#a9ad88', shell: '#2f4540', shellDark: '#0f1a18', shellLight: '#55786e', plastron: '#a7a27c', helmet: '#1f8f8a', belt: '#33291f', lamp: '#c9fff6' },
];

export const skinById = (id) => SKINS.find((s) => s.id === id) ?? SKINS[0];

/** Render quality presets (see PLAN §5.2). */
export const QUALITY = {
  // post: bloom/vignette/tonemap; ao: screen-space AO; probe: live reflection cubemap (res, frames between updates)
  low: { id: 'low', label: 'Low', dpr: [0.6, 1], lights: 4, shadowLights: 0, shadowMap: 0, antialias: false, fogDensity: 0.05, bumpDetail: 0, headlampShadow: false, viewDistance: 42, post: false, ao: false, probe: null, halos: false },
  medium: { id: 'medium', label: 'Medium', dpr: [0.8, 1.5], lights: 6, shadowLights: 1, shadowMap: 512, antialias: true, fogDensity: 0.042, bumpDetail: 1, headlampShadow: false, viewDistance: 56, post: true, ao: false, probe: { res: 64, every: 45 }, halos: true },
  high: { id: 'high', label: 'High', dpr: [1, 2], lights: 8, shadowLights: 2, shadowMap: 1024, antialias: true, fogDensity: 0.036, bumpDetail: 1, headlampShadow: true, viewDistance: 70, post: true, ao: true, probe: { res: 128, every: 20 }, halos: true },
};

export const PLAYER = {
  walkSpeed: 3.2,
  runSpeed: 6.0,
  jumpSpeed: 4.6,
  gravity: 14,
  radius: 0.34,
  halfHeight: 0.52, // capsule half-height (cylinder part)
  turnSpeed: 12,
};
