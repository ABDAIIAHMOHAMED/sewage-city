// Proximity voice chat: WebRTC peer-to-peer mesh on the LAN (no STUN/TURN needed),
// signalled through the game server. Audio is spatialised through the game's audio engine.
//
// Who hears whom (Among-Us style):
//   lobby / end screen  → everyone, by distance
//   playing (alive)     → living turtles near you (fades out by ~14 m); spirits are silent to you
//   playing (spirit)    → everyone (spirits talk freely, the living can't hear them)
//   meeting             → every living turtle at full volume; spirits hear all, talk only to spirits
import { NET } from '@shared/constants.js';
import { useGame } from '../store/gameStore.js';
import { getSocket, act } from './socket.js';
import { initAudio, getAudioContext, getVoiceBus, makePanner, setPannerPos } from '../audio/audio.js';
import { latestRemote } from './snapshots.js';
import { localPlayer } from '../gameplay/localPlayer.js';

const peers = new Map(); // id → { pc, el, src, gain, panner, analyser, level }
let stream = null;
let micAnalyser = null;
export const voiceState = { enabled: false, talking: false, micLevel: 0, speaking: new Set(), error: null };

const send = (to, data) => getSocket()?.emit(NET.RTC, { to, data });

export function voiceSupported() {
  return !!(window.isSecureContext && navigator.mediaDevices?.getUserMedia && window.RTCPeerConnection);
}

export async function enableVoice() {
  const st = useGame.getState();
  if (!voiceSupported()) {
    voiceState.error = 'insecure';
    st.toast('Voice chat needs HTTPS on the LAN: start the game with  npm run dev:secure -- --host', 'warn');
    return false;
  }
  try {
    initAudio();
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch {
    st.toast('Microphone permission was denied.', 'error');
    return false;
  }
  const ctx = getAudioContext();
  if (ctx) {
    micAnalyser = ctx.createAnalyser();
    micAnalyser.fftSize = 256;
    ctx.createMediaStreamSource(stream).connect(micAnalyser);
  }
  voiceState.enabled = true;
  setTalking(!st.prefs.voice.pushToTalk);
  st.setPrefs({ voice: { enabled: true } });
  await act('voice', { on: true }, { silent: true });
  syncPeers();
  return true;
}

export function disableVoice() {
  voiceState.enabled = false;
  for (const id of [...peers.keys()]) closePeer(id);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  micAnalyser = null;
  useGame.getState().setPrefs({ voice: { enabled: false } });
  act('voice', { on: false }, { silent: true });
}

export function setTalking(on) {
  voiceState.talking = on;
  stream?.getAudioTracks().forEach((t) => (t.enabled = on));
}

/** Connect to every voice-enabled player (lower id makes the offer → no glare). */
export function syncPeers() {
  const st = useGame.getState();
  const me = st.myId;
  if (!voiceState.enabled || !me || !st.game) return;
  const want = new Set(st.game.players.filter((p) => p.voice && p.id !== me && p.connected && !p.left).map((p) => p.id));
  for (const id of [...peers.keys()]) if (!want.has(id)) closePeer(id);
  for (const id of want) {
    if (peers.has(id)) continue;
    const peer = createPeer(id);
    if (me < id) makeOffer(id, peer);
  }
}

function createPeer(id) {
  const pc = new RTCPeerConnection({ iceServers: [] }); // LAN: host candidates are enough
  const peer = { pc, el: null, src: null, gain: null, panner: null, analyser: null, level: 0 };
  peers.set(id, peer);
  stream?.getTracks().forEach((t) => pc.addTrack(t, stream));
  pc.onicecandidate = (e) => e.candidate && send(id, { candidate: e.candidate.toJSON() });
  pc.ontrack = (e) => attachRemote(id, e.streams[0]);
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === 'failed') {
      closePeer(id);
      setTimeout(syncPeers, 1500);
    }
  };
  return peer;
}

async function makeOffer(id, peer) {
  const offer = await peer.pc.createOffer();
  await peer.pc.setLocalDescription(offer);
  send(id, { sdp: peer.pc.localDescription.toJSON() });
}

export async function handleRtc({ from, data }) {
  if (!voiceState.enabled || !data) return;
  let peer = peers.get(from);
  if (!peer) peer = createPeer(from);
  const pc = peer.pc;
  try {
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') {
        await pc.setLocalDescription(await pc.createAnswer());
        send(from, { sdp: pc.localDescription.toJSON() });
      }
    } else if (data.candidate) {
      await pc.addIceCandidate(data.candidate);
    }
  } catch (err) {
    console.warn('[voice] signalling error', err);
  }
}

function attachRemote(id, remoteStream) {
  const peer = peers.get(id);
  const ctx = getAudioContext();
  if (!peer || !ctx || peer.src) return;
  // Chrome only pulls WebRTC audio into Web Audio if an element is playing the stream
  const el = new Audio();
  el.muted = true;
  el.srcObject = remoteStream;
  el.play().catch(() => {});
  peer.el = el;
  peer.src = ctx.createMediaStreamSource(remoteStream);
  peer.gain = ctx.createGain();
  peer.gain.gain.value = 0;
  peer.panner = makePanner(0, 1.5, 0, { rolloff: 0 }); // distance handled by our own rules
  peer.analyser = ctx.createAnalyser();
  peer.analyser.fftSize = 256;
  peer.src.connect(peer.analyser);
  peer.src.connect(peer.gain).connect(peer.panner).connect(getVoiceBus());
}

function closePeer(id) {
  const p = peers.get(id);
  if (!p) return;
  try {
    p.pc.close();
    p.src?.disconnect();
    p.gain?.disconnect();
    p.panner?.disconnect();
    if (p.el) p.el.srcObject = null;
  } catch {
    /* already closed */
  }
  peers.delete(id);
  voiceState.speaking.delete(id);
}

const buf = new Uint8Array(128);
function level(analyser) {
  if (!analyser) return 0;
  analyser.getByteTimeDomainData(buf);
  let sum = 0;
  for (const v of buf) sum += ((v - 128) / 128) ** 2;
  return Math.sqrt(sum / buf.length);
}

/** Per-frame mix: who you hear, how loud, and from where. */
export function updateVoice() {
  if (!voiceState.enabled) return;
  const st = useGame.getState();
  const g = st.game;
  const ctx = getAudioContext();
  if (!g || !ctx) return;
  const byId = Object.fromEntries(g.players.map((p) => [p.id, p]));
  const lobby = g.phase === 'lobby' || g.phase === 'ended';
  const meDead = !lobby && (!g.you.alive || g.you.spectator);
  voiceState.micLevel = voiceState.talking ? level(micAnalyser) : 0;
  for (const [id, peer] of peers) {
    if (!peer.gain) continue;
    const sp = byId[id];
    const spDead = !lobby && sp && (!sp.alive || sp.spectator);
    const pos = latestRemote(id);
    let gain = 0;
    if (sp && !(spDead && !meDead)) {
      if (g.phase === 'meeting' || (meDead && spDead)) gain = 1;
      else if (pos) {
        const d = Math.hypot(pos.x - localPlayer.x, pos.z - localPlayer.z);
        gain = Math.max(0, Math.min(1, 1 - (d - 2.5) / 12));
      }
    }
    if (pos) setPannerPos(peer.panner, pos.x, (pos.y ?? 0) + 1.5, pos.z);
    peer.gain.gain.setTargetAtTime(gain, ctx.currentTime, 0.08);
    peer.level = level(peer.analyser) * gain;
    if (peer.level > 0.02) voiceState.speaking.add(id);
    else voiceState.speaking.delete(id);
  }
}

/** Debug/testing: connection states per peer. */
export function voiceDebug() {
  return [...peers.entries()].map(([id, p]) => ({ id, state: p.pc.connectionState, audio: !!p.src }));
}

// React to roster changes
useGame.subscribe((s, prev) => {
  if (s.game !== prev.game && voiceState.enabled) syncPeers();
});
if (import.meta.env.DEV) window.__sewer = Object.assign(window.__sewer ?? {}, { voiceDebug, voiceState, enableVoice, setTalking });
