// Shared mutable state for the local player (read by many systems every frame).
export const localPlayer = {
  x: 0,
  y: 0,
  z: 3,
  yaw: Math.PI,
  speed: 0,
  grounded: true,
  seq: 0, // teleport sequence from the server; moves with an older seq are ignored
  pendingTeleport: null, // { x, y, z, yaw, seq }
};

/** One-shot world effects (splashes, etc.) consumed by the 3D scene. */
export const fxQueue = [];
