import { create } from 'zustand';
import { SKINS } from '@shared/constants.js';
import { detectDevice, autoQuality, storage } from '../utils/device.js';

const { device, touch } = detectDevice();
const TIERS = ['low', 'medium', 'high'];
/** Auto = device default, capped by any downgrade the in-game benchmark recorded. */
const resolveQuality = (setting) => {
  if (setting !== 'auto') return setting;
  const base = autoQuality(device);
  const cap = storage.get('autoCap', 'high');
  return TIERS[Math.min(TIERS.indexOf(base), TIERS.indexOf(cap))];
};
const initialQualitySetting = storage.get('quality', 'auto');

export const DEFAULT_KEYS = {
  forward: 'KeyW',
  back: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  run: 'ShiftLeft',
  jump: 'Space',
  use: 'KeyE',
  report: 'KeyR',
  kill: 'KeyQ',
  vent: 'KeyV',
  map: 'KeyM',
  talk: 'KeyT',
};

export const DEFAULT_PREFS = {
  sensitivity: 1, // look speed multiplier (mouse, touch, gamepad)
  invertY: false,
  volume: { master: 0.8, music: 0.35, sfx: 0.8, voice: 1 },
  keys: DEFAULT_KEYS,
  touch: { scale: 1, opacity: 0.85, leftHanded: false },
  colorblind: false, // shape/letter labels on turtle icons + name tags
  captions: true, // text captions for important sounds
  reduceMotion: false,
  characterModel: 'monk', // 'monk' = detailed Turtle Monk model, 'classic' = code-built turtle
  voice: { enabled: false, pushToTalk: true },
};

function loadPrefs() {
  const p = storage.get('prefs', {});
  return {
    ...DEFAULT_PREFS,
    ...p,
    volume: { ...DEFAULT_PREFS.volume, ...p.volume },
    keys: { ...DEFAULT_KEYS, ...p.keys },
    touch: { ...DEFAULT_PREFS.touch, ...p.touch },
    voice: { ...DEFAULT_PREFS.voice, ...p.voice },
  };
}

/** Session token so a refresh / dropped Wi-Fi can rejoin the same turtle. */
function sessionToken() {
  let t = storage.get('token', null);
  if (!t) {
    t = Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2) + Date.now().toString(36);
    storage.set('token', t);
  }
  return t;
}

export const useGame = create((set, get) => ({
  // ── local profile & settings ──
  screen: 'start', // 'start' | 'game'
  name: storage.get('name', ''),
  skin: SKINS.some((s) => s.id === storage.get('skin')) ? storage.get('skin') : SKINS[Math.floor(Math.random() * SKINS.length)].id,
  token: sessionToken(),
  device,
  touch,
  qualitySetting: initialQualitySetting,
  quality: resolveQuality(initialQualitySetting),
  area: 'Central Junction',
  fps: 0,
  pointerLocked: false,
  settingsOpen: false,

  // ── network ──
  net: { status: 'connecting', id: null, ping: null, players: [], takenSkins: [], joinUrls: [], lan: false, maxPlayers: 10, phase: 'lobby' },
  joining: false,
  joinError: null,
  myId: null,
  clockOffset: 0, // serverTime - Date.now()

  // ── authoritative game state (per player, from the server) ──
  game: null,
  chat: [],
  toasts: [],
  panel: null, // { type: 'task' | 'fix' | 'security' | 'admin' | 'map' | 'host' | 'vent' | 'confirmEmergency', ... }
  actions: { use: null, report: null, kill: null, vent: null, emergency: false },
  flash: null, // big overlay events: { type: 'killed' | 'meeting' | 'eject' | ... }

  setName: (name) => {
    storage.set('name', name);
    set({ name });
  },
  setSkin: (skin) => {
    storage.set('skin', skin);
    set({ skin });
  },
  setQualitySetting: (qualitySetting) => {
    storage.set('quality', qualitySetting);
    set({ qualitySetting, quality: resolveQuality(qualitySetting) });
  },
  autoDowngrade: () => {
    const cur = get().quality;
    const i = TIERS.indexOf(cur);
    if (i <= 0) return;
    storage.set('autoCap', TIERS[i - 1]);
    set({ quality: TIERS[i - 1] });
    get().toast(`Graphics lowered to ${TIERS[i - 1]} for smoother play.`);
  },

  prefs: loadPrefs(),
  /** Deep-ish merge: setPrefs({ volume: { music: 0.2 } }) */
  setPrefs: (partial) => {
    const cur = get().prefs;
    const next = { ...cur };
    for (const [k, v] of Object.entries(partial)) next[k] = v && typeof v === 'object' && !Array.isArray(v) ? { ...cur[k], ...v } : v;
    storage.set('prefs', next);
    set({ prefs: next });
  },
  resetPrefs: () => {
    storage.set('prefs', DEFAULT_PREFS);
    set({ prefs: loadPrefs() });
  },
  captions: [],
  caption: (text) => {
    if (!get().prefs.captions) return;
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ captions: [...s.captions.slice(-2), { id, text }] }));
    setTimeout(() => set((s) => ({ captions: s.captions.filter((c) => c.id !== id) })), 2600);
  },
  setArea: (area) => get().area !== area && set({ area }),
  setFps: (fps) => set({ fps }),
  setPointerLocked: (pointerLocked) => set({ pointerLocked }),
  toggleSettings: (open) => set((s) => ({ settingsOpen: open ?? !s.settingsOpen })),
  setNet: (partial) => set((s) => ({ net: { ...s.net, ...partial } })),

  setGame: (game) => set({ game, clockOffset: game.serverTime - Date.now() }),
  openPanel: (panel) => {
    if (document.pointerLockElement) document.exitPointerLock?.();
    set({ panel });
  },
  closePanel: () => set({ panel: null }),
  setActions: (actions) => set({ actions }),
  pushChat: (msg) => set((s) => ({ chat: [...s.chat.slice(-80), msg] })),
  clearChat: () => set({ chat: [] }),
  toast: (text, kind = 'info') => {
    const id = Math.random().toString(36).slice(2);
    set((s) => ({ toasts: [...s.toasts.slice(-3), { id, text, kind }] }));
    setTimeout(() => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })), 3200);
  },
  setFlash: (flash) => set({ flash }),
}));

/** Server-synchronised clock (ms). */
export const serverNow = () => Date.now() + useGame.getState().clockOffset;

// ── derived selectors ──
export const selectMe = (s) => s.game?.players.find((p) => p.id === s.myId) ?? null;
export const selectYou = (s) => s.game?.you ?? null;
export const isGhost = (s) => {
  const g = s.game;
  if (!g || g.phase === 'lobby' || g.phase === 'ended') return false;
  return !g.you.alive || g.you.spectator;
};
