// Realtime connection to the game server running inside the Vite process (same origin).
import { io } from 'socket.io-client';
import { NET, MOVE_HZ } from '@shared/constants.js';
import { SABOTAGES } from '@shared/stations.js';
import { useGame } from '../store/gameStore.js';
import { pushSnapshot, clearSnapshots } from './snapshots.js';
import { localPlayer, fxQueue } from '../gameplay/localPlayer.js';
import { play, initAudio } from '../audio/audio.js';
import { handleRtc } from './voice.js';

let socket = null;
let helloTimer = null;

export function getSocket() {
  return socket;
}

function profile() {
  const { name, skin, device, token } = useGame.getState();
  return { name: name || 'Shellworker', skin, device, token };
}

function sendHello() {
  if (socket?.connected && useGame.getState().screen === 'start') socket.emit(NET.HELLO, profile());
}

/** Enter the lobby / match (or rejoin with the stored token). */
export function joinGame() {
  initAudio(); // called from a click → allowed to start audio
  const st = useGame.getState();
  if (!socket?.connected) {
    st.toast('Not connected to the game server.', 'error');
    return Promise.resolve(false);
  }
  useGame.setState({ joining: true, joinError: null });
  return new Promise((resolve) => {
    socket.timeout(5000).emit(NET.JOIN, profile(), (err, res) => {
      if (err || !res?.ok) {
        useGame.setState({ joining: false, joinError: res?.error ?? 'Could not join.' });
        return resolve(false);
      }
      if (res.skin !== useGame.getState().skin) {
        useGame.getState().setSkin(res.skin);
        useGame.getState().toast('Your turtle was taken — you got another one.');
      }
      useGame.setState({ joining: false, myId: res.id, screen: 'game' });
      resolve(true);
    });
  });
}

export function leaveGame() {
  socket?.emit(NET.LEAVE, null, () => {});
  clearSnapshots();
  useGame.setState({ screen: 'start', game: null, myId: null, panel: null, flash: null, chat: [] });
  if (document.pointerLockElement) document.exitPointerLock?.();
}

/** Send a game action; resolves with the server's answer. Errors are toasted. */
export function act(type, data = {}, { silent = false } = {}) {
  return new Promise((resolve) => {
    if (!socket?.connected) return resolve({ ok: false, error: 'Offline' });
    socket.timeout(4000).emit(NET.ACTION, { type, ...data }, (err, res) => {
      const r = err ? { ok: false, error: 'No answer from the server.' } : res;
      if (!r.ok && !silent && r.error) {
        useGame.getState().toast(r.error, 'error');
        play('error');
      }
      resolve(r);
    });
  });
}

if (import.meta.env.DEV) window.__sewer = Object.assign(window.__sewer ?? {}, { act });

export function sendChat(text) {
  socket?.emit(NET.CHAT, text);
}

let lastMove = 0;
export function sendMove(force = false) {
  const t = performance.now();
  if (!socket?.connected || (!force && t - lastMove < 1000 / MOVE_HZ)) return;
  lastMove = t;
  const lp = localPlayer;
  socket.volatile.emit(NET.MOVE, { x: +lp.x.toFixed(3), y: +lp.y.toFixed(3), z: +lp.z.toFixed(3), yaw: +lp.yaw.toFixed(3), speed: +lp.speed.toFixed(2), grounded: lp.grounded, seq: lp.seq });
}

function onEvent(ev) {
  const st = useGame.getState();
  const here = { x: localPlayer.x, y: 1, z: localPlayer.z };
  switch (ev.type) {
    case 'gameStart':
      st.clearChat();
      st.closePanel();
      st.setFlash({ type: 'intro', at: Date.now() });
      break;
    case 'killed':
      st.closePanel();
      st.setFlash({ type: 'killed', by: ev.by, at: Date.now() });
      play('kill', here);
      st.caption('[Your shell cracks]');
      break;
    case 'killDone':
      st.toast('Shell cracked. Get away before someone finds it.', 'danger');
      play('kill', here);
      break;
    case 'meeting':
      st.clearChat();
      st.closePanel();
      st.setFlash(null);
      play('meeting');
      st.caption(ev.reason === 'report' ? '[Alarm horn: body reported]' : '[Alarm horn: emergency meeting]');
      break;
    case 'voteResult':
      play('vote');
      break;
    case 'sabotage': {
      const def = SABOTAGES[ev.kind];
      st.toast(`⚠ ${def?.label ?? 'Sabotage'}!`, def?.critical ? 'danger' : 'warn');
      play(ev.kind === 'lights' ? 'lightsOut' : 'sabotage');
      st.caption(def?.critical ? `[Siren: ${def.label}]` : `[${def?.label ?? 'Sabotage'}]`);
      break;
    }
    case 'sabotageFixed':
      st.toast(`${SABOTAGES[ev.kind]?.label ?? 'Sabotage'} fixed.`, 'ok');
      play('fixed');
      if (st.panel?.type === 'fix') st.closePanel();
      break;
    case 'doors':
      st.toast('Grates slammed shut somewhere in the sewers.', 'warn');
      play('sabotage');
      st.caption('[Metal grates slam shut]');
      break;
    case 'splash': {
      fxQueue.push({ type: 'splash', x: ev.x, z: ev.z, at: performance.now() });
      const d = Math.hypot(ev.x - localPlayer.x, ev.z - localPlayer.z);
      if (d < 18) {
        play('splash', { x: ev.x, y: 0.2, z: ev.z });
        if (d < 10) st.caption('[Splash nearby]');
      }
      break;
    }
    case 'shielded':
      st.toast('🛡 Their shell was shielded by a Medic!', 'warn');
      play('shield', here);
      break;
    case 'shieldBroken':
      st.toast('🛡 Your shield just saved someone — a Mimic struck!', 'warn');
      play('shield', here);
      st.caption('[Shield shatters]');
      break;
    case 'left':
      st.toast(`${ev.name} left the sewers.`);
      break;
    case 'gameOver':
      st.closePanel();
      break;
    default:
  }
}

export function connectNet() {
  if (socket) return socket;
  const { setNet } = useGame.getState();

  socket = io({ path: '/socket.io', transports: ['websocket', 'polling'], reconnectionDelayMax: 3000 });

  socket.on('connect', () => {
    setNet({ status: 'connected', id: socket.id });
    sendHello();
    // auto-rejoin after a dropped connection
    if (useGame.getState().screen === 'game') joinGame();
  });
  socket.on('disconnect', () => setNet({ status: 'disconnected', ping: null }));
  socket.io.on('reconnect_attempt', () => setNet({ status: 'connecting' }));
  socket.on('connect_error', () => setNet({ status: 'disconnected' }));

  socket.on(NET.SERVER_INFO, (info) => setNet({ joinUrls: info.joinUrls ?? [], lan: !!info.lan, maxPlayers: info.maxPlayers }));
  socket.on(NET.PRESENCE, (p) => setNet({ players: p.players ?? [], takenSkins: p.takenSkins ?? [], phase: p.phase }));
  socket.on(NET.STATE, (state) => {
    const prev = useGame.getState().game;
    useGame.getState().setGame(state);
    if (prev?.phase === 'meeting' && state.phase !== 'meeting') useGame.getState().setFlash(null);
  });
  socket.on(NET.SNAP, pushSnapshot);
  socket.on(NET.TELEPORT, (tp) => {
    localPlayer.seq = tp.seq;
    localPlayer.pendingTeleport = tp;
  });
  socket.on(NET.EVENT, onEvent);
  socket.on(NET.RTC, handleRtc);
  socket.on(NET.CHAT, (msg) => useGame.getState().pushChat(msg));

  setInterval(() => {
    if (!socket.connected) return;
    const t = performance.now();
    socket.timeout(3000).emit(NET.PING, t, (err) => {
      if (!err) setNet({ ping: Math.round(performance.now() - t) });
    });
  }, 2000);

  // Re-announce the menu profile when it changes (debounced).
  useGame.subscribe((s, prev) => {
    if (s.name === prev.name && s.skin === prev.skin && s.device === prev.device) return;
    clearTimeout(helloTimer);
    helloTimer = setTimeout(sendHello, 300);
  });

  return socket;
}
