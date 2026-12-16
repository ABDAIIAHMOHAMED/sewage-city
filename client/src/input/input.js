// One input layer for keyboard/mouse, touch joystick, touch look and gamepads.
// Gameplay reads `input` and calls `readMove()` / `consumeLook()` once per frame.
import { useGame } from '../store/gameStore.js';

export const input = {
  keys: new Set(),
  joy: { x: 0, y: 0, active: false },
  pad: { x: 0, y: 0, lx: 0, ly: 0, run: false, connected: false },
  lookX: 0, // accumulated radians since last consume
  lookY: 0,
  jumpQueued: false,
  zoom: 0,
  enabled: false,
};

export const SENSITIVITY = { mouse: 0.0024, touch: 0.0065, pad: 2.6 /* rad/s at full tilt */ };

/** Action callbacks registered by the HUD (keeps this module free of gameplay imports). */
export const actionHandlers = {};

const keys = () => useGame.getState().prefs.keys;

export function readMove() {
  if (!input.enabled) return { x: 0, y: 0, run: false };
  if (input.joy.active) {
    const mag = Math.hypot(input.joy.x, input.joy.y);
    return { x: input.joy.x, y: input.joy.y, run: mag > 0.9 };
  }
  if (Math.hypot(input.pad.x, input.pad.y) > 0.15) return { x: input.pad.x, y: input.pad.y, run: input.pad.run || Math.hypot(input.pad.x, input.pad.y) > 0.95 };
  const k = input.keys;
  const b = keys();
  const on = (action, ...alt) => k.has(b[action]) || alt.some((c) => k.has(c));
  let x = (on('right', 'ArrowRight') ? 1 : 0) - (on('left', 'ArrowLeft') ? 1 : 0);
  let y = (on('forward', 'ArrowUp') ? 1 : 0) - (on('back', 'ArrowDown') ? 1 : 0);
  const len = Math.hypot(x, y);
  if (len > 1) {
    x /= len;
    y /= len;
  }
  return { x, y, run: on('run', 'ShiftRight') };
}

/** Look delta since last frame, with sensitivity and invert-Y applied. */
export function consumeLook() {
  const p = useGame.getState().prefs;
  const l = { x: input.lookX * p.sensitivity, y: input.lookY * p.sensitivity * (p.invertY ? -1 : 1) };
  input.lookX = 0;
  input.lookY = 0;
  return l;
}

export function consumeZoom() {
  const z = input.zoom;
  input.zoom = 0;
  return z;
}

// ───────────────────────────── gamepad ─────────────────────────────
const PAD_BUTTONS = { 0: 'jump', 2: 'use', 1: 'report', 3: 'kill', 4: 'vent', 5: 'map', 9: 'menu', 8: 'back', 6: 'talk', 7: 'run' };
const prevButtons = [];
const dead = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85);

/** Poll the first connected gamepad (called once per frame by the player controller). */
export function pollGamepad(dt) {
  const pads = navigator.getGamepads?.() ?? [];
  const gp = [...pads].find((p) => p && p.connected);
  input.pad.connected = !!gp;
  if (!gp) {
    input.pad.x = input.pad.y = 0;
    return;
  }
  input.pad.x = dead(gp.axes[0] ?? 0);
  input.pad.y = -dead(gp.axes[1] ?? 0);
  if (input.enabled) {
    input.lookX += dead(gp.axes[2] ?? 0) * SENSITIVITY.pad * dt;
    input.lookY += dead(gp.axes[3] ?? 0) * SENSITIVITY.pad * dt;
  }
  gp.buttons.forEach((b, i) => {
    const down = b.pressed;
    const action = PAD_BUTTONS[i];
    if (action === 'run') input.pad.run = down;
    else if (action === 'talk') actionHandlers.talk?.(down);
    else if (down && !prevButtons[i]) {
      if (action === 'jump' && input.enabled) input.jumpQueued = true;
      else actionHandlers[action]?.();
    }
    prevButtons[i] = down;
  });
}

// ───────────────────────────── keyboard / mouse ─────────────────────────────
let attached = false;
export function attachDesktopInput() {
  if (attached) return;
  attached = true;
  const typing = (e) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
  window.addEventListener('keydown', (e) => {
    if (typing(e) || actionHandlers.capture?.(e)) return;
    input.keys.add(e.code);
    if (e.code === keys().jump) {
      if (input.enabled) input.jumpQueued = true;
      e.preventDefault();
    }
    if (e.code === keys().talk && !e.repeat) actionHandlers.talk?.(true);
  });
  window.addEventListener('keyup', (e) => {
    input.keys.delete(e.code);
    if (e.code === keys().talk) actionHandlers.talk?.(false);
  });
  window.addEventListener('blur', () => {
    input.keys.clear();
    actionHandlers.talk?.(false);
  });
  window.addEventListener('mousemove', (e) => {
    if (!document.pointerLockElement || !input.enabled) return;
    input.lookX += e.movementX * SENSITIVITY.mouse;
    input.lookY += e.movementY * SENSITIVITY.mouse;
  });
  window.addEventListener(
    'wheel',
    (e) => {
      if (input.enabled) input.zoom += Math.sign(e.deltaY) * 0.5;
    },
    { passive: true },
  );
}
