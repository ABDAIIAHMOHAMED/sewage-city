// What can the local player do right now? (Use / Report / Kill / Vent)
// The server re-validates everything; this only drives the HUD buttons.
import { RANGE } from '@shared/constants.js';
import { SIREN, VENTS } from '@shared/map.js';
import { stationById, SABOTAGES, FIX_KIND } from '@shared/stations.js';
import { useGame, serverNow, isGhost } from '../store/gameStore.js';
import { latestRemote } from '../net/snapshots.js';
import { localPlayer } from './localPlayer.js';
import { act } from '../net/socket.js';

const d = (a) => Math.hypot(a.x - localPlayer.x, a.z - localPlayer.z);
const EMPTY = { use: null, report: null, kill: null, vent: null, shield: null, shift: null };

export function computeActions(gs = useGame.getState()) {
  const g = gs.game;
  if (!g || gs.screen !== 'game' || g.phase !== 'playing' || serverNow() < g.introUntil) return EMPTY;
  const you = g.you;
  const ghost = isGhost(gs);
  const mimic = you.role === 'mimic';
  const out = { use: null, report: null, kill: null, vent: null, shield: null, shift: null };
  if (you.ventId) return { ...out, vent: { id: you.ventId, inside: true } };
  const engineer = you.sub === 'engineer' && !ghost;

  // ── use ──
  const sab = g.sabotage;
  if (sab && !ghost) {
    for (const id of SABOTAGES[sab.type].stations) {
      const st = stationById(id);
      if (!sab.fixed[id] && d(st) <= RANGE.use) {
        out.use = { kind: 'fix', station: id, label: 'Fix', fixKind: FIX_KIND[id] };
        break;
      }
    }
  }
  if (!out.use && you.role === 'crew') {
    // tasks still work during Comms Static — only the list and markers are hidden
    for (const tk of you.tasks) {
      if (tk.done) continue;
      const st = stationById(tk.steps[tk.step]?.station);
      if (st && d(st) <= RANGE.use) {
        out.use = { kind: 'task', taskId: tk.id, label: 'Use', name: tk.name };
        break;
      }
    }
  }
  if (!out.use && !ghost && d(SIREN) <= RANGE.emergency) out.use = { kind: 'emergency', label: 'Siren' };
  if (!out.use && !ghost) {
    for (const id of ['security', 'admin']) {
      if (d(stationById(id)) <= RANGE.use) {
        out.use = { kind: id, label: id === 'security' ? 'Cams' : 'Map' };
        break;
      }
    }
  }

  // ── report ──
  if (!ghost) {
    let best = null;
    for (const b of g.bodies) {
      const dist = d(b);
      if (dist <= RANGE.report && (!best || dist < best.dist)) best = { id: b.id, dist };
    }
    out.report = best?.id ?? null;
  }

  // ── kill / vent (Mimic) ──
  if (mimic && !ghost) {
    let best = null;
    for (const p of g.players) {
      if (p.id === you.id || !p.alive || p.role === 'mimic' || p.spectator || p.left) continue;
      const r = latestRemote(p.id);
      if (!r) continue;
      const dist = d(r);
      if (dist <= g.settings.killRange && (!best || dist < best.dist)) best = { id: p.id, dist };
    }
    out.kill = best ? { id: best.id, ready: serverNow() >= you.killReadyAt } : null;
    if (you.sub === 'shapeshifter') out.shift = { ready: serverNow() >= you.shiftReadyAt, active: !!you.disguise };
  }
  if ((mimic && !ghost) || engineer) {
    for (const v of VENTS) {
      if (d(v) <= RANGE.vent) {
        out.vent = { id: v.id, inside: false };
        break;
      }
    }
  }
  // Medic: shield the nearest living turtle
  if (you.sub === 'medic' && !ghost && you.shieldReady) {
    let best = null;
    for (const p of g.players) {
      if (p.id === you.id || !p.alive || p.spectator || p.left) continue;
      const r = latestRemote(p.id);
      if (!r) continue;
      const dist = d(r);
      if (dist <= RANGE.use && (!best || dist < best.dist)) best = { id: p.id, dist };
    }
    out.shield = best?.id ?? null;
  }
  return out;
}

export function doShield() {
  const id = useGame.getState().actions.shield;
  if (id) act('shield', { targetId: id }).then((r) => r.ok && useGame.getState().toast('🛡 Shield placed.', 'ok'));
}

export function doShift() {
  const gs = useGame.getState();
  const s = gs.actions.shift;
  if (s?.ready && !s.active && !gs.panel) gs.openPanel({ type: 'shift' });
}

// ── action dispatchers (keyboard + buttons) ──
export function doUse() {
  const gs = useGame.getState();
  const u = gs.actions.use;
  if (!u || gs.panel) return;
  if (u.kind === 'task') gs.openPanel({ type: 'task', taskId: u.taskId });
  else if (u.kind === 'fix') gs.openPanel({ type: 'fix', station: u.station });
  else if (u.kind === 'emergency') gs.openPanel({ type: 'confirmEmergency' });
  else if (u.kind === 'security') gs.openPanel({ type: 'security' });
  else if (u.kind === 'admin') gs.openPanel({ type: 'admin' });
}

export function doReport() {
  const id = useGame.getState().actions.report;
  if (id) act('report', { bodyId: id });
}

export function doKill() {
  const k = useGame.getState().actions.kill;
  if (k?.ready) act('kill', { targetId: k.id });
}

export function doVent() {
  const v = useGame.getState().actions.vent;
  if (!v) return;
  if (v.inside) act('vent', { action: 'exit' });
  else act('vent', { action: 'enter', ventId: v.id });
}

export function openMap() {
  const gs = useGame.getState();
  if (gs.panel?.type === 'map') gs.closePanel();
  else if (!gs.panel && gs.game) gs.openPanel({ type: 'map' });
}
