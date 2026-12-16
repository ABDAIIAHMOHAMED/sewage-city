import { Vector3 } from 'three';

// Procedural audio: every sound is synthesised with Web Audio (no asset files).
// Buses: music, sfx (with sewer reverb send), voice. Positional sounds use HRTF panners.

let ctx = null;
let master;
let musicBus;
let sfxBus;
let voiceBus;
let reverb;
let reverbSend;
let noiseBuf = null;
let started = false;
const loops = {};

export const audioState = { volumes: { master: 0.8, music: 0.35, sfx: 0.8, voice: 1 } };

export function getAudioContext() {
  return ctx;
}
export function getVoiceBus() {
  return voiceBus;
}

/** Must be called from a user gesture (e.g. the "Enter the sewers" click). */
export function initAudio() {
  if (ctx) {
    if (ctx.state === 'suspended') ctx.resume();
    return;
  }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master = ctx.createGain();
  master.connect(comp).connect(ctx.destination);
  musicBus = ctx.createGain();
  sfxBus = ctx.createGain();
  voiceBus = ctx.createGain();
  musicBus.connect(master);
  sfxBus.connect(master);
  voiceBus.connect(master);
  // generated impulse response: a long, dark brick-tunnel echo
  reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse(3.2, 2.6);
  reverbSend = ctx.createGain();
  reverbSend.gain.value = 0.55;
  const reverbTone = ctx.createBiquadFilter();
  reverbTone.type = 'lowpass';
  reverbTone.frequency.value = 2400;
  reverbSend.connect(reverb).connect(reverbTone).connect(sfxBus);
  noiseBuf = makeNoise(4);
  setVolumes(audioState.volumes);
  startAmbience();
  startMusic();
  started = true;
}

export function setVolumes(v) {
  audioState.volumes = v;
  if (!ctx) return;
  const t = ctx.currentTime;
  master.gain.setTargetAtTime(v.master, t, 0.05);
  musicBus.gain.setTargetAtTime(v.music, t, 0.05);
  sfxBus.gain.setTargetAtTime(v.sfx, t, 0.05);
  voiceBus.gain.setTargetAtTime(v.voice, t, 0.05);
}

function makeNoise(seconds, brown = false) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * w) / 1.02;
      d[i] = last * 3.5;
    } else d[i] = w;
  }
  return b;
}

function makeImpulse(seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      // early reflections then a smooth tail
      const early = i < ctx.sampleRate * 0.08 && Math.random() < 0.004 ? 1 : 0;
      d[i] = ((Math.random() * 2 - 1) * Math.pow(1 - t, decay) + early * (1 - t)) * 0.6;
    }
  }
  return b;
}

/** Listener follows the camera (called every frame). */
export function updateListener(camera) {
  if (!ctx) return;
  const l = ctx.listener;
  const p = camera.position;
  const f = camera.getWorldDirection(_dir);
  const t = ctx.currentTime;
  if (l.positionX) {
    l.positionX.setTargetAtTime(p.x, t, 0.02);
    l.positionY.setTargetAtTime(p.y, t, 0.02);
    l.positionZ.setTargetAtTime(p.z, t, 0.02);
    l.forwardX.setTargetAtTime(f.x, t, 0.02);
    l.forwardY.setTargetAtTime(f.y, t, 0.02);
    l.forwardZ.setTargetAtTime(f.z, t, 0.02);
    l.upX.value = 0;
    l.upY.value = 1;
    l.upZ.value = 0;
  } else {
    l.setPosition(p.x, p.y, p.z);
    l.setOrientation(f.x, f.y, f.z, 0, 1, 0);
  }
}
const _dir = new Vector3();

export function makePanner(x = 0, y = 1, z = 0, { ref = 2, max = 40, rolloff = 1.4 } = {}) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF';
  p.distanceModel = 'inverse';
  p.refDistance = ref;
  p.maxDistance = max;
  p.rolloffFactor = rolloff;
  setPannerPos(p, x, y, z);
  return p;
}
export function setPannerPos(p, x, y, z) {
  if (p.positionX) {
    p.positionX.value = x;
    p.positionY.value = y;
    p.positionZ.value = z;
  } else p.setPosition(x, y, z);
}

/** Route a node to the sfx bus (optionally positional) with reverb send. */
function out(node, pos, wet = 0.35) {
  let tail = node;
  if (pos) {
    const pan = makePanner(pos.x, pos.y ?? 1, pos.z);
    node.connect(pan);
    tail = pan;
  }
  tail.connect(sfxBus);
  if (wet > 0) {
    const g = ctx.createGain();
    g.gain.value = wet;
    tail.connect(g).connect(reverbSend);
  }
}

function env(g, t, a, peak, d, sustain = 0) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(Math.max(sustain, 0.0001), t + a + d);
}

function noiseBurst(t, dur, { type = 'lowpass', freq = 1000, q = 0.7, gain = 0.4, pos, wet } = {}) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  env(g, t, 0.004, gain, dur);
  src.connect(f).connect(g);
  out(g, pos, wet);
  src.start(t, Math.random() * 3);
  src.stop(t + dur + 0.05);
}

function tone(t, freq, dur, { type = 'sine', gain = 0.3, to, pos, wet, attack = 0.005 } = {}) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  env(g, t, attack, gain, dur);
  o.connect(g);
  out(g, pos, wet);
  o.start(t);
  o.stop(t + attack + dur + 0.05);
}

// ───────────────────────────── one-shot sounds ─────────────────────────────
export function play(name, pos) {
  if (!ctx || !started) return;
  const t = ctx.currentTime + 0.01;
  switch (name) {
    case 'footstep': {
      const wet = pos?.wet ?? false;
      noiseBurst(t, wet ? 0.12 : 0.07, { freq: wet ? 1400 : 700, gain: wet ? 0.22 : 0.16, pos, wet: 0.4 });
      tone(t, 90, 0.08, { gain: 0.12, to: 50, pos, wet: 0.2 });
      break;
    }
    case 'drip':
      tone(t, 1400 + Math.random() * 900, 0.07, { gain: 0.08, to: 500, pos, wet: 0.9 });
      break;
    case 'click':
      tone(t, 1800, 0.03, { type: 'square', gain: 0.04, wet: 0 });
      break;
    case 'taskDone':
      [660, 880, 1320].forEach((f, i) => tone(t + i * 0.09, f, 0.3, { type: 'triangle', gain: 0.14, wet: 0.3 }));
      break;
    case 'error':
      tone(t, 220, 0.18, { type: 'square', gain: 0.06, to: 160, wet: 0 });
      break;
    case 'kill':
      noiseBurst(t, 0.25, { type: 'bandpass', freq: 900, q: 1.2, gain: 0.5, pos, wet: 0.5 });
      tone(t, 120, 0.3, { type: 'sawtooth', gain: 0.25, to: 40, pos, wet: 0.4 });
      tone(t + 0.05, 2400, 0.08, { type: 'square', gain: 0.05, to: 900, pos });
      break;
    case 'report':
    case 'meeting': {
      // ship's horn: two detuned saws through a lowpass
      for (const f of [146.8, 147.9, 220]) tone(t, f, 1.4, { type: 'sawtooth', gain: 0.09, attack: 0.08, wet: 0.6 });
      noiseBurst(t, 0.6, { freq: 400, gain: 0.08, wet: 0.6 });
      break;
    }
    case 'sabotage':
      tone(t, 440, 0.25, { type: 'square', gain: 0.08, to: 220, wet: 0.5 });
      tone(t + 0.28, 330, 0.25, { type: 'square', gain: 0.08, to: 160, wet: 0.5 });
      break;
    case 'lightsOut':
      noiseBurst(t, 0.15, { freq: 300, gain: 0.35, wet: 0.6 });
      tone(t, 120, 1.2, { type: 'sawtooth', gain: 0.06, to: 30, wet: 0.4 });
      break;
    case 'fixed':
      tone(t, 523, 0.2, { type: 'triangle', gain: 0.12 });
      tone(t + 0.12, 784, 0.35, { type: 'triangle', gain: 0.12 });
      break;
    case 'splash':
      noiseBurst(t, 0.5, { type: 'bandpass', freq: 1200, q: 0.6, gain: 0.35, pos, wet: 0.7 });
      tone(t, 300, 0.2, { gain: 0.08, to: 900, pos, wet: 0.5 });
      break;
    case 'vote':
      tone(t, 1000, 0.08, { type: 'triangle', gain: 0.12, wet: 0.1 });
      break;
    case 'eject':
      tone(t, 1200, 2.2, { type: 'sine', gain: 0.08, to: 120, wet: 0.5 });
      noiseBurst(t + 2.2, 0.9, { type: 'bandpass', freq: 800, gain: 0.4, wet: 0.8 });
      break;
    case 'win':
      [523, 659, 784, 1047].forEach((f, i) => tone(t + i * 0.14, f, 0.6, { type: 'triangle', gain: 0.12, wet: 0.4 }));
      break;
    case 'lose':
      [392, 330, 262, 196].forEach((f, i) => tone(t + i * 0.18, f, 0.7, { type: 'sawtooth', gain: 0.06, wet: 0.5 }));
      break;
    case 'roleCrew':
      [262, 330, 392].forEach((f) => tone(t, f, 1.6, { type: 'triangle', gain: 0.07, attack: 0.2, wet: 0.5 }));
      break;
    case 'roleMimic':
      [233, 277, 349].forEach((f) => tone(t, f * 0.5, 1.8, { type: 'sawtooth', gain: 0.06, attack: 0.3, wet: 0.6 }));
      break;
    case 'shield':
      tone(t, 880, 0.5, { type: 'sine', gain: 0.12, to: 1760, wet: 0.4 });
      break;
    default:
  }
}

// ───────────────────────────── loops ─────────────────────────────
function startAmbience() {
  // low sewer rumble
  const rumble = ctx.createBufferSource();
  rumble.buffer = makeNoise(6, true);
  rumble.loop = true;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 260;
  const g = ctx.createGain();
  g.gain.value = 0.22;
  rumble.connect(lp).connect(g).connect(sfxBus);
  rumble.start();
  // electrical hum
  const hum = ctx.createOscillator();
  hum.frequency.value = 55;
  const hg = ctx.createGain();
  hg.gain.value = 0.012;
  hum.connect(hg).connect(sfxBus);
  hum.start();
  // flowing water: gain driven by distance to the nearest channel
  const water = ctx.createBufferSource();
  water.buffer = noiseBuf;
  water.loop = true;
  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900;
  bp.Q.value = 0.5;
  const wg = ctx.createGain();
  wg.gain.value = 0;
  water.connect(bp).connect(wg).connect(sfxBus);
  const ws = ctx.createGain();
  ws.gain.value = 0.4;
  wg.connect(ws).connect(reverbSend);
  water.start();
  loops.water = wg;
  loops.hum = hg;
}

/** 0..1 closeness to running water (set by the scene each frame). */
export function setWaterProximity(k) {
  if (!loops.water) return;
  loops.water.gain.setTargetAtTime(0.02 + k * 0.16, ctx.currentTime, 0.3);
}

let dripTimer = 0;
/** Random positional drips around the listener. */
export function tickDrips(dt, around) {
  if (!ctx) return;
  dripTimer -= dt;
  if (dripTimer > 0) return;
  dripTimer = 0.35 + Math.random() * 1.6;
  const a = Math.random() * Math.PI * 2;
  const r = 2 + Math.random() * 9;
  play('drip', { x: around.x + Math.cos(a) * r, y: 2 + Math.random() * 3, z: around.z + Math.sin(a) * r });
}

let alarm = null;
export function setAlarm(on) {
  if (!ctx) return;
  if (on && !alarm) {
    const o = ctx.createOscillator();
    o.type = 'square';
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 1.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 180;
    lfo.connect(lfoGain).connect(o.frequency);
    o.frequency.value = 620;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 1400;
    const g = ctx.createGain();
    g.gain.value = 0;
    g.gain.setTargetAtTime(0.045, ctx.currentTime, 0.2);
    o.connect(f).connect(g);
    out(g, null, 0.6);
    o.start();
    lfo.start();
    alarm = { o, lfo, g };
  } else if (!on && alarm) {
    const a = alarm;
    alarm = null;
    a.g.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    setTimeout(() => {
      a.o.stop();
      a.lfo.stop();
    }, 800);
  }
}

// ───────────────────────────── generative music ─────────────────────────────
const CHORDS = [
  [110, 130.8, 164.8], // Am
  [87.3, 110, 130.8], // F
  [98, 123.5, 146.8], // G
  [82.4, 103.8, 123.5], // E
];
let music = null;
function startMusic() {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 520;
  filter.Q.value = 0.8;
  const g = ctx.createGain();
  g.gain.value = 0.11;
  filter.connect(g).connect(musicBus);
  const verb = ctx.createGain();
  verb.gain.value = 0.5;
  g.connect(verb).connect(reverbSend);
  const voices = [0, 1, 2].map(() => {
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    o2.detune.value = 9;
    const vg = ctx.createGain();
    vg.gain.value = 0.33;
    o1.connect(vg);
    o2.connect(vg);
    vg.connect(filter);
    o1.start();
    o2.start();
    return { o1, o2 };
  });
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 0.07;
  const lg = ctx.createGain();
  lg.gain.value = 220;
  lfo.connect(lg).connect(filter.frequency);
  lfo.start();
  // tension pulse (low throb) faded in during emergencies
  const pulse = ctx.createOscillator();
  pulse.frequency.value = 55;
  const pg = ctx.createGain();
  pg.gain.value = 0;
  const am = ctx.createOscillator();
  am.frequency.value = 2;
  const amg = ctx.createGain();
  amg.gain.value = 0.5;
  am.connect(amg).connect(pg.gain);
  pulse.connect(pg).connect(musicBus);
  pulse.start();
  am.start();
  music = { voices, filter, pulseGain: pg, chord: 0, tension: 0 };
  const step = () => {
    if (!music) return;
    const c = CHORDS[music.chord++ % CHORDS.length];
    const t = ctx.currentTime;
    const up = music.tension > 0.5 ? 1.5 : 1;
    music.voices.forEach((v, i) => {
      v.o1.frequency.setTargetAtTime(c[i] * up, t, 1.2);
      v.o2.frequency.setTargetAtTime(c[i] * up, t, 1.2);
    });
    setTimeout(step, music.tension > 0.5 ? 4000 : 9000);
  };
  step();
}

/** 0 = calm exploration, 1 = emergency / meeting tension. */
export function setTension(k) {
  if (!music) return;
  music.tension = k;
  const t = ctx.currentTime;
  music.filter.frequency.setTargetAtTime(520 + k * 900, t, 0.8);
  music.pulseGain.gain.setTargetAtTime(k * 0.05, t, 0.6);
}

export function audioReady() {
  return !!ctx && started;
}
