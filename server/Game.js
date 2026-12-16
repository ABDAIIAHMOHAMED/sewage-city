// Authoritative match rules. Pure game logic: talks to the network through `net`.
// Clients only ever see what `stateFor(player)` gives them (own role, own tasks…).
import { MAX_PLAYERS, SKINS, PLAYER, TIMING, RANGE, defaultSettings, sanitizeSettings, minPlayersFor } from '../shared/constants.js';
import { SIREN, meetingSeat, ventById, ROOMS, roomAt, roomDoors } from '../shared/map.js';
import { stationById, TASKS, taskById, MIN_TASK_MS, SABOTAGES, dist2 } from '../shared/stations.js';

const now = () => Date.now();
const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const clean = (s, max = 16) =>
  String(s ?? '')
    .replace(/[^\p{L}\p{N} _.'-]/gu, '')
    .trim()
    .slice(0, max);
const randomToken = () => Math.random().toString(36).slice(2) + Math.random().toString(36).slice(2);
const lobbySpot = (i) => ({ x: [-10, -5, 0, 5, 10][i % 5], z: i < 5 ? 3.2 : 1.2, yaw: Math.PI });

let nextId = 1;

export class Game {
  constructor(net, { dev = false } = {}) {
    this.net = net;
    this.dev = dev; // enables dev-only helper actions (npm run dev only)
    /** @type {Map<string, any>} */
    this.players = new Map();
    this.settings = defaultSettings();
    this.dirty = true;
    this.resetToLobby();
  }

  // ───────────────────────────── helpers ─────────────────────────────
  get list() {
    return [...this.players.values()];
  }
  active() {
    return this.list.filter((p) => !p.left);
  }
  hostId() {
    const c = this.active()
      .filter((p) => p.connected)
      .sort((a, b) => a.joinedAt - b.joinedAt);
    return c[0]?.id ?? null;
  }
  inMatch() {
    return this.phase === 'playing' || this.phase === 'meeting';
  }
  isCrew(p) {
    return p.role === 'crew';
  }
  markDirty() {
    this.dirty = true;
  }
  event(ev, filter = () => true) {
    for (const p of this.list) if (p.connected && filter(p)) this.net.sendEvent(p, ev);
  }
  teleport(p, x, z, yaw = p.yaw) {
    p.tpSeq++;
    p.x = x;
    p.z = z;
    p.y = 0;
    p.yaw = yaw;
    p.lastMoveAt = now();
    if (p.connected) this.net.teleport(p, { x, y: 0, z, yaw, seq: p.tpSeq });
  }

  // ───────────────────────────── sessions ─────────────────────────────
  join(socketId, msg = {}) {
    const token = typeof msg.token === 'string' && msg.token.length > 8 ? msg.token : null;
    const existing = token ? this.list.find((p) => p.token === token && !p.left) : null;
    if (existing) {
      existing.socketId = socketId;
      existing.connected = true;
      existing.disconnectedAt = null;
      if (msg.name) existing.name = clean(msg.name) || existing.name;
      this.markDirty();
      this.net.teleport(existing, { x: existing.x, y: 0, z: existing.z, yaw: existing.yaw, seq: existing.tpSeq });
      return { ok: true, id: existing.id, token: existing.token, skin: existing.skin, rejoined: true };
    }
    if (this.active().length >= MAX_PLAYERS) return { ok: false, error: 'The sewers are full (10 turtles max).' };

    const taken = new Set(this.active().map((p) => p.skin));
    let skin = SKINS.some((s) => s.id === msg.skin) ? msg.skin : SKINS[0].id;
    if (taken.has(skin)) skin = SKINS.find((s) => !taken.has(s.id))?.id ?? skin;
    const spot = lobbySpot(this.active().length);
    const p = {
      id: `p${nextId++}`,
      token: token ?? randomToken(),
      socketId,
      name: clean(msg.name) || 'Shellworker',
      skin,
      device: ['desktop', 'tablet', 'phone'].includes(msg.device) ? msg.device : 'desktop',
      connected: true,
      disconnectedAt: null,
      joinedAt: now(),
      left: false,
      spectator: this.phase !== 'lobby',
      x: spot.x,
      y: 0,
      z: spot.z,
      yaw: spot.yaw,
      speed: 0,
      grounded: true,
      tpSeq: 1,
      lastMoveAt: now(),
      ...this.freshMatchState(),
    };
    if (p.spectator) p.alive = false;
    this.players.set(p.id, p);
    this.markDirty();
    this.net.teleport(p, { x: p.x, y: 0, z: p.z, yaw: p.yaw, seq: p.tpSeq });
    return { ok: true, id: p.id, token: p.token, skin: p.skin };
  }

  freshMatchState() {
    return {
      role: null,
      sub: null, // engineer | medic | shapeshifter
      shieldTarget: null, // medic: who is protected
      shieldReady: true, // medic: can place a shield (recharges after meetings)
      disguise: null, // shapeshifter: { as: playerId, until }
      shiftReadyAt: 0,
      stats: { tasks: 0, kills: 0, reports: 0, meetings: 0, votesRight: 0, votesWrong: 0, shields: 0 },
      alive: true,
      revealedDead: false,
      ejected: false,
      tasks: [],
      emergencyLeft: 0,
      killReadyAt: 0,
      ventId: null,
      taskOpen: null,
      watchingCams: false,
      lastChatAt: 0,
    };
  }

  setProfile(p, { name, skin }) {
    if (this.phase !== 'lobby') return { ok: false, error: 'Only in the lobby.' };
    if (name !== undefined) p.name = clean(name) || p.name;
    if (skin && SKINS.some((s) => s.id === skin)) {
      if (this.active().some((q) => q !== p && q.skin === skin)) return { ok: false, error: 'That turtle is taken.' };
      p.skin = skin;
    }
    this.markDirty();
    return { ok: true };
  }

  leave(p) {
    if (!p) return;
    if (this.phase === 'lobby') this.players.delete(p.id);
    else this.abandon(p);
    this.markDirty();
  }

  disconnect(p) {
    if (!p) return;
    p.connected = false;
    p.disconnectedAt = now();
    p.watchingCams = false;
    this.releaseHolds(p);
    this.markDirty();
  }

  /** Player is gone for good during a match. */
  abandon(p) {
    p.left = true;
    p.connected = false;
    if (this.inMatch() && p.alive && !p.spectator) {
      p.alive = false;
      p.revealedDead = true;
    }
    this.releaseHolds(p);
    this.event({ type: 'left', id: p.id, name: p.name });
    this.checkWin();
    this.markDirty();
  }

  // ───────────────────────────── lobby / start ─────────────────────────────
  resetToLobby() {
    this.phase = 'lobby';
    this.bodies = [];
    this.meeting = null;
    this.sabotage = null;
    this.doors = {};
    this.ended = null;
    this.introUntil = 0;
    this.emergencyReadyAt = 0;
    this.sabotageReadyAt = 0;
    this.doorReadyAt = 0;
    this.totalSteps = 0;
    this.frozenTaskBar = 0;
    for (const p of this.list) {
      if (p.left || !p.connected) {
        this.players.delete(p.id);
        continue;
      }
      Object.assign(p, this.freshMatchState(), { spectator: false });
    }
    this.active().forEach((p, i) => {
      const s = lobbySpot(i);
      this.teleport(p, s.x, s.z, s.yaw);
    });
    this.markDirty();
  }

  start(host) {
    if (this.phase !== 'lobby') return { ok: false, error: 'A match is already running.' };
    if (host.id !== this.hostId()) return { ok: false, error: 'Only the host can start.' };
    const players = this.active().filter((p) => p.connected);
    const need = minPlayersFor(this.settings.mimics);
    if (players.length < need) return { ok: false, error: `Need at least ${need} turtles for ${this.settings.mimics} Mimic(s).` };

    const shuffled = shuffle(players);
    const mimics = new Set(shuffled.slice(0, this.settings.mimics).map((p) => p.id));
    const common = shuffle(TASKS.filter((t) => t.type === 'common')).slice(0, this.settings.commonTasks);
    const t = now();
    this.phase = 'playing';
    this.introUntil = t + TIMING.introMs;
    this.emergencyReadyAt = this.introUntil + this.settings.emergencyCooldown * 1000;
    this.sabotageReadyAt = this.introUntil + 10000;
    this.doorReadyAt = this.introUntil + 10000;
    this.bodies = [];
    this.totalSteps = 0;

    // special roles
    const crewIds = shuffle(shuffled.filter((p) => !mimics.has(p.id)).map((p) => p.id));
    const subs = new Map();
    for (let i = 0; i < this.settings.engineers && crewIds.length; i++) subs.set(crewIds.shift(), 'engineer');
    for (let i = 0; i < this.settings.medics && crewIds.length; i++) subs.set(crewIds.shift(), 'medic');
    if (this.settings.shapeshifters) for (const id of mimics) subs.set(id, 'shapeshifter');

    players.forEach((p, i) => {
      Object.assign(p, this.freshMatchState());
      p.spectator = false;
      p.role = mimics.has(p.id) ? 'mimic' : 'crew';
      p.sub = subs.get(p.id) ?? null;
      p.shiftReadyAt = this.introUntil + 10000;
      p.emergencyLeft = this.settings.emergencyMeetings;
      p.killReadyAt = this.introUntil + TIMING.firstKillCooldownS * 1000;
      p.tasks = this.assignTasks(common).map((def) => ({ id: def.id, step: 0, done: false, timerEnds: 0 }));
      if (p.role === 'crew') this.totalSteps += p.tasks.reduce((n, tk) => n + taskById(tk.id).steps.length, 0);
      const seat = meetingSeat(i, players.length);
      this.teleport(p, seat.x, seat.z, seat.yaw);
    });
    this.event({ type: 'gameStart' });
    this.markDirty();
    return { ok: true };
  }

  assignTasks(common) {
    const out = [...common];
    const names = new Set(out.map((t) => t.name));
    for (const type of ['short', 'long']) {
      const n = type === 'short' ? this.settings.shortTasks : this.settings.longTasks;
      for (const def of shuffle(TASKS.filter((t) => t.type === type))) {
        if (out.filter((t) => t.type === type).length >= n) break;
        if (names.has(def.name)) continue; // e.g. only one "Reroute Power" variant
        out.push(def);
        names.add(def.name);
      }
    }
    return out;
  }

  // ───────────────────────────── movement ─────────────────────────────
  move(p, m) {
    if (!p || !m || m.seq !== p.tpSeq) return; // stale (sent before a teleport)
    const t = now();
    if (this.phase === 'meeting' || p.ventId || t < this.introUntil) return;
    const x = +m.x;
    const z = +m.z;
    const y = +m.y;
    if (![x, y, z].every(Number.isFinite)) return;
    const ghost = !p.alive && this.phase !== 'lobby';
    const dt = Math.min(2, (t - p.lastMoveAt) / 1000);
    const max = PLAYER.runSpeed * this.settings.playerSpeed * (ghost ? 1.6 : 1.35) * dt + 1.0;
    if (Math.hypot(x - p.x, z - p.z) > max) {
      // too fast: snap back to the last accepted position
      this.teleport(p, p.x, p.z, p.yaw);
      return;
    }
    p.x = x;
    p.y = Math.max(-2, Math.min(6, y));
    p.z = z;
    p.yaw = +m.yaw || 0;
    p.speed = Math.min(12, Math.max(0, +m.speed || 0));
    p.grounded = !!m.grounded;
    p.lastMoveAt = t;
    if (p.taskOpen) {
      const st = stationById(p.taskOpen.station);
      if (st && dist2(p, st) > RANGE.use + 1.2) this.closeTask(p);
    }
  }

  // ───────────────────────────── actions ─────────────────────────────
  action(p, msg = {}) {
    if (!p) return { ok: false, error: 'Not in the game.' };
    switch (msg.type) {
      case 'profile':
        return this.setProfile(p, msg);
      case 'settings':
        if (this.phase !== 'lobby' || p.id !== this.hostId()) return { ok: false, error: 'Only the host can change settings in the lobby.' };
        this.settings = sanitizeSettings(msg.settings, this.settings);
        this.markDirty();
        return { ok: true };
      case 'start':
        return this.start(p);
      case 'returnLobby':
        if (this.phase !== 'ended' || p.id !== this.hostId()) return { ok: false, error: 'Only the host can do that now.' };
        this.resetToLobby();
        return { ok: true };
      case 'kill':
        return this.kill(p, this.players.get(msg.targetId));
      case 'report':
        return this.report(p, msg.bodyId);
      case 'emergency':
        return this.emergency(p);
      case 'vote':
        return this.vote(p, msg.target);
      case 'taskOpen':
        return this.openTask(p, msg.taskId);
      case 'taskClose':
        this.closeTask(p);
        return { ok: true };
      case 'taskTimer':
        return this.taskTimer(p, msg.taskId);
      case 'taskDone':
        return this.taskDone(p, msg.taskId);
      case 'sabotage':
        return this.startSabotage(p, msg);
      case 'fix':
        return this.fix(p, msg);
      case 'fixHold':
        return this.fixHold(p, msg);
      case 'vent':
        return this.vent(p, msg);
      case 'cams':
        p.watchingCams = !!msg.on && this.inMatch();
        this.markDirty();
        return { ok: true };
      case 'admin':
        return this.adminCounts();
      case 'shield':
        return this.shield(p, this.players.get(msg.targetId));
      case 'shift':
        return this.shift(p, msg.targetId);
      case 'voice':
        p.voice = !!msg.on;
        this.markDirty();
        return { ok: true };
      // ── dev-server-only helpers for testing ──
      case 'devTeleport':
        if (!this.dev) break;
        this.teleport(p, +msg.x || 0, +msg.z || 0, msg.yaw ?? p.yaw);
        return { ok: true };
      case 'devRole': {
        if (!this.dev || !this.inMatch() || p.role === msg.role) break;
        const other = this.active().find((q) => q.role === msg.role && q !== p);
        if (other) other.role = p.role;
        p.role = msg.role;
        this.markDirty();
        return { ok: true };
      }
      default:
        return { ok: false, error: 'Unknown action.' };
    }
    return { ok: false, error: 'Unknown action.' };
  }

  playable(p) {
    return this.phase === 'playing' && now() >= this.introUntil && !p.spectator && !p.left;
  }

  // ───────────────────────────── kills / bodies ─────────────────────────────
  kill(p, target) {
    if (!this.playable(p) || p.role !== 'mimic' || !p.alive || p.ventId) return { ok: false, error: 'You cannot do that now.' };
    if (now() < p.killReadyAt) return { ok: false, error: 'Kill is cooling down.' };
    if (!target || !target.alive || target.role !== 'crew' || target.left) return { ok: false, error: 'No valid target.' };
    if (dist2(p, target) > this.settings.killRange + 0.6) return { ok: false, error: 'Too far away.' };

    // Medic shield absorbs the attack
    const medic = this.active().find((q) => q.sub === 'medic' && q.shieldTarget === target.id);
    if (medic) {
      medic.shieldTarget = null;
      p.killReadyAt = now() + this.settings.killCooldown * 1000;
      this.net.sendEvent(p, { type: 'shielded' });
      this.net.sendEvent(medic, { type: 'shieldBroken', target: target.id });
      this.markDirty();
      return { ok: false, error: 'Their shell was shielded!' };
    }

    p.stats.kills++;
    target.alive = false;
    target.deathAt = now();
    this.closeTask(target);
    this.releaseHolds(target);
    target.watchingCams = false;
    this.bodies.push({ id: `b${nextId++}`, victimId: target.id, x: target.x, z: target.z, yaw: target.yaw, skin: target.skin });
    p.killReadyAt = now() + this.settings.killCooldown * 1000;
    this.teleport(p, target.x, target.z, p.yaw); // the Mimic lunges onto the victim
    this.net.sendEvent(target, { type: 'killed', by: p.id });
    this.net.sendEvent(p, { type: 'killDone', victim: target.id });
    this.markDirty();
    this.checkWin();
    return { ok: true };
  }

  report(p, bodyId) {
    if (!this.playable(p) || !p.alive || p.ventId) return { ok: false, error: 'You cannot report now.' };
    const body = this.bodies.find((b) => b.id === bodyId);
    if (!body || dist2(p, body) > RANGE.report + 0.6) return { ok: false, error: 'No cracked shell nearby.' };
    p.stats.reports++;
    this.startMeeting('report', p, body);
    return { ok: true };
  }

  emergency(p) {
    if (!this.playable(p) || !p.alive || p.ventId) return { ok: false, error: 'You cannot call a meeting now.' };
    if (p.emergencyLeft <= 0) return { ok: false, error: 'You have no emergency meetings left.' };
    if (now() < this.emergencyReadyAt) return { ok: false, error: 'The Siren Valve is still cooling down.' };
    if (this.sabotage && SABOTAGES[this.sabotage.type].critical) return { ok: false, error: 'Fix the emergency first!' };
    if (dist2(p, SIREN) > RANGE.emergency + 0.6) return { ok: false, error: 'Go to the Siren Valve.' };
    p.emergencyLeft--;
    p.stats.meetings++;
    this.startMeeting('emergency', p, null);
    return { ok: true };
  }

  // ───────────────────────────── special roles ─────────────────────────────
  shield(p, target) {
    if (!this.playable(p) || p.sub !== 'medic' || !p.alive) return { ok: false, error: 'Only a living Medic can shield.' };
    if (!p.shieldReady) return { ok: false, error: 'Your shield recharges at the next meeting.' };
    if (!target || target === p || !target.alive || target.left) return { ok: false, error: 'No one to shield.' };
    if (dist2(p, target) > RANGE.use + 0.8) return { ok: false, error: 'Too far away.' };
    p.shieldTarget = target.id;
    p.shieldReady = false;
    p.stats.shields++;
    this.markDirty();
    return { ok: true };
  }

  shift(p, targetId) {
    if (!this.playable(p) || p.sub !== 'shapeshifter' || !p.alive || p.ventId) return { ok: false, error: 'You cannot shapeshift now.' };
    if (now() < p.shiftReadyAt) return { ok: false, error: 'Shapeshift is cooling down.' };
    const target = this.players.get(targetId);
    if (!target || target === p || target.left || target.spectator) return { ok: false, error: 'Pick someone to copy.' };
    p.disguise = { as: target.id, until: now() + TIMING.shiftS * 1000 };
    p.shiftReadyAt = now() + (TIMING.shiftS + TIMING.shiftCooldownS) * 1000;
    this.event({ type: 'splash', x: p.x, z: p.z });
    this.markDirty();
    return { ok: true };
  }

  // ───────────────────────────── meetings ─────────────────────────────
  startMeeting(reason, caller, body) {
    const t = now();
    this.phase = 'meeting';
    this.frozenTaskBar = this.taskProgress();
    for (const q of this.list) {
      if (!q.alive) q.revealedDead = true;
      q.ventId = null;
      q.watchingCams = false;
      q.disguise = null; // disguises drop when everyone gathers
      if (q.sub === 'medic') q.shieldReady = true; // shield recharges
      this.closeTask(q);
    }
    this.bodies = [];
    this.sabotage = null;
    this.doors = {};
    this.meeting = {
      reason,
      callerId: caller.id,
      victimId: body?.victimId ?? null,
      stage: 'intro',
      stageEndsAt: t + TIMING.meetingIntroMs,
      votes: {},
      result: null,
    };
    const seated = this.active().filter((q) => q.alive && !q.spectator);
    seated.forEach((q, i) => {
      const s = meetingSeat(i, seated.length);
      this.teleport(q, s.x, s.z, s.yaw);
    });
    this.event({ type: 'meeting', reason, callerId: caller.id, victimId: body?.victimId ?? null });
    this.markDirty();
  }

  vote(p, target) {
    const m = this.meeting;
    if (this.phase !== 'meeting' || !m || m.stage !== 'voting') return { ok: false, error: 'Voting is not open.' };
    if (!p.alive || p.spectator) return { ok: false, error: 'Spirits cannot vote.' };
    if (m.votes[p.id] !== undefined) return { ok: false, error: 'You already voted.' };
    if (target !== 'skip') {
      const q = this.players.get(target);
      if (!q || !q.alive || q.left || q.spectator) return { ok: false, error: 'Invalid vote.' };
    }
    m.votes[p.id] = target;
    this.markDirty();
    if (this.voters().every((v) => m.votes[v.id] !== undefined)) this.finishVoting();
    return { ok: true };
  }

  voters() {
    return this.active().filter((q) => q.alive && !q.spectator && q.connected);
  }

  finishVoting() {
    const m = this.meeting;
    const counts = {};
    for (const target of Object.values(m.votes)) counts[target] = (counts[target] ?? 0) + 1;
    let top = null;
    let topN = 0;
    let tie = false;
    for (const [target, n] of Object.entries(counts)) {
      if (n > topN) {
        top = target;
        topN = n;
        tie = false;
      } else if (n === topN) tie = true;
    }
    const ejected = !tie && top && top !== 'skip' ? this.players.get(top) : null;
    for (const [voterId, target] of Object.entries(m.votes)) {
      const voter = this.players.get(voterId);
      const t = this.players.get(target);
      if (!voter || !t || voter.role !== 'crew') continue;
      if (t.role === 'mimic') voter.stats.votesRight++;
      else voter.stats.votesWrong++;
    }
    if (ejected) {
      ejected.alive = false;
      ejected.revealedDead = true;
      ejected.ejected = true;
    }
    m.stage = 'result';
    m.stageEndsAt = now() + TIMING.resultMs;
    m.result = {
      ejectedId: ejected?.id ?? null,
      tie,
      skipped: !ejected && !tie,
      wasMimic: ejected && this.settings.confirmEjects ? ejected.role === 'mimic' : null,
      mimicsLeft: this.settings.confirmEjects ? this.active().filter((q) => q.alive && q.role === 'mimic').length : null,
      counts,
      votes: this.settings.anonymousVotes ? null : { ...m.votes },
    };
    this.event({ type: 'voteResult' });
    this.markDirty();
  }

  endMeeting() {
    const t = now();
    this.meeting = null;
    this.phase = 'playing';
    this.emergencyReadyAt = t + this.settings.emergencyCooldown * 1000;
    this.sabotageReadyAt = t + 10000;
    for (const q of this.active()) if (q.role === 'mimic') q.killReadyAt = t + this.settings.killCooldown * 1000;
    this.markDirty();
    this.checkWin();
  }

  // ───────────────────────────── tasks ─────────────────────────────
  currentStep(p, taskId) {
    const tk = p.tasks.find((t) => t.id === taskId);
    if (!tk || tk.done) return null;
    const def = taskById(tk.id);
    return { tk, def, step: def.steps[tk.step] };
  }

  openTask(p, taskId) {
    if (!(this.phase === 'playing' && now() >= this.introUntil) || p.role !== 'crew' || p.spectator) return { ok: false, error: 'You cannot do tasks now.' };
    const cur = this.currentStep(p, taskId);
    if (!cur) return { ok: false, error: 'Nothing to do here.' };
    const st = stationById(cur.step.station);
    if (dist2(p, st) > RANGE.use + 0.8) return { ok: false, error: 'Too far away.' };
    p.taskOpen = { taskId, station: st.id, kind: cur.step.kind, at: now(), visual: !!cur.def.visual && p.alive };
    return { ok: true };
  }

  closeTask(p) {
    p.taskOpen = null;
  }

  taskTimer(p, taskId) {
    const cur = this.currentStep(p, taskId);
    if (!cur || cur.step.kind !== 'sampleAnalyze' || p.taskOpen?.taskId !== taskId) return { ok: false, error: 'Nothing to start.' };
    if (!cur.tk.timerEnds) cur.tk.timerEnds = now() + TIMING.analyzeS * 1000;
    this.markDirty();
    return { ok: true, timerEnds: cur.tk.timerEnds };
  }

  taskDone(p, taskId) {
    const open = p.taskOpen;
    const cur = this.currentStep(p, taskId);
    if (!cur || !open || open.taskId !== taskId || open.kind !== cur.step.kind) return { ok: false, error: 'Task not open.' };
    if (now() - open.at < (MIN_TASK_MS[cur.step.kind] ?? 1000)) return { ok: false, error: 'Too fast.' };
    if (cur.step.kind === 'sampleAnalyze' && (!cur.tk.timerEnds || now() < cur.tk.timerEnds)) return { ok: false, error: 'Analysis still running.' };
    cur.tk.step++;
    cur.tk.timerEnds = 0;
    p.stats.tasks++;
    if (cur.tk.step >= cur.def.steps.length) cur.tk.done = true;
    p.taskOpen = null;
    this.markDirty();
    this.checkWin();
    return { ok: true, done: cur.tk.done };
  }

  doneSteps() {
    let n = 0;
    for (const p of this.list) if (p.role === 'crew' && !p.left) for (const tk of p.tasks) n += tk.step;
    return n;
  }
  totalCrewSteps() {
    let n = 0;
    for (const p of this.list) if (p.role === 'crew' && !p.left) for (const tk of p.tasks) n += taskById(tk.id).steps.length;
    return n;
  }
  taskProgress() {
    const total = this.totalCrewSteps();
    return total ? this.doneSteps() / total : 0;
  }

  // ───────────────────────────── sabotage ─────────────────────────────
  startSabotage(p, { kind, room }) {
    if (!this.playable(p) || p.role !== 'mimic') return { ok: false, error: 'You cannot sabotage now.' };
    const t = now();
    if (kind === 'doors') {
      const r = ROOMS.find((x) => x.id === room);
      const doors = r ? roomDoors(r) : null;
      if (!doors || !Object.values(doors).some((a) => a.length)) return { ok: false, error: 'No grates there.' };
      if (t < this.doorReadyAt) return { ok: false, error: 'Grates are cooling down.' };
      this.doors[room] = t + TIMING.doorLockS * 1000;
      this.doorReadyAt = t + TIMING.doorCooldownS * 1000;
      this.event({ type: 'doors', room });
      this.markDirty();
      return { ok: true };
    }
    const def = SABOTAGES[kind];
    if (!def) return { ok: false, error: 'Unknown sabotage.' };
    if (this.sabotage) return { ok: false, error: 'A sabotage is already active.' };
    if (t < this.sabotageReadyAt) return { ok: false, error: 'Sabotage is cooling down.' };
    this.sabotage = {
      type: kind,
      startedAt: t,
      endsAt: def.critical ? t + def.duration * 1000 : 0,
      fixed: Object.fromEntries(def.stations.map((s) => [s, false])),
      holders: Object.fromEntries(def.stations.map((s) => [s, []])),
      codes: kind === 'gas' ? Object.fromEntries(def.stations.map((s) => [s, String(Math.floor(1000 + Math.random() * 9000))])) : null,
    };
    for (const q of this.list) if (kind === 'comms' && q.watchingCams) q.watchingCams = false;
    this.event({ type: 'sabotage', kind });
    this.markDirty();
    return { ok: true };
  }

  canFix(p, station) {
    const s = this.sabotage;
    if (!s || this.phase !== 'playing' || !p.alive || p.spectator) return 'Nothing to fix.';
    if (!(station in s.fixed)) return 'Not part of this emergency.';
    const st = stationById(station);
    if (dist2(p, st) > RANGE.use + 0.8) return 'Too far away.';
    return null;
  }

  fix(p, { station, code }) {
    const err = this.canFix(p, station);
    if (err) return { ok: false, error: err };
    const s = this.sabotage;
    if (s.type === 'flood') return { ok: false, error: 'Hold the valve.' };
    if (s.type === 'gas' && String(code) !== s.codes[station]) return { ok: false, error: 'Wrong code.' };
    s.fixed[station] = true;
    const def = SABOTAGES[s.type];
    const all = def.stations.every((x) => s.fixed[x]);
    if (all || def.stations.length === 1 || (s.type !== 'gas' && s.type !== 'flood')) this.clearSabotage(true);
    else this.markDirty();
    return { ok: true };
  }

  fixHold(p, { station, on }) {
    const err = this.canFix(p, station);
    if (err && on) return { ok: false, error: err };
    const s = this.sabotage;
    if (!s || s.type !== 'flood') return { ok: false, error: 'Nothing to hold.' };
    const h = s.holders[station];
    if (!h) return { ok: false, error: 'Invalid valve.' };
    const i = h.indexOf(p.id);
    if (on && i < 0) h.push(p.id);
    if (!on && i >= 0) h.splice(i, 1);
    if (Object.values(s.holders).every((list) => list.length > 0)) this.clearSabotage(true);
    else this.markDirty();
    return { ok: true };
  }

  releaseHolds(p) {
    const s = this.sabotage;
    if (!s?.holders) return;
    for (const list of Object.values(s.holders)) {
      const i = list.indexOf(p.id);
      if (i >= 0) list.splice(i, 1);
    }
  }

  clearSabotage(fixed) {
    if (!this.sabotage) return;
    const kind = this.sabotage.type;
    this.sabotage = null;
    this.sabotageReadyAt = now() + TIMING.sabotageCooldownS * 1000;
    if (fixed) this.event({ type: 'sabotageFixed', kind });
    this.markDirty();
  }

  // ───────────────────────────── vents / consoles ─────────────────────────────
  vent(p, { action, to, ventId }) {
    if (!this.playable(p) || !(p.role === 'mimic' || p.sub === 'engineer') || !p.alive) return { ok: false, error: 'You cannot use drain pipes.' };
    if (action === 'enter') {
      const v = ventById(ventId);
      if (!v || p.ventId || dist2(p, v) > RANGE.vent + 0.8) return { ok: false, error: 'No drain pipe here.' };
      this.closeTask(p);
      p.ventId = v.id;
      this.teleport(p, v.x, v.z, p.yaw);
      this.event({ type: 'splash', x: v.x, z: v.z });
    } else if (action === 'move') {
      const cur = ventById(p.ventId);
      if (!cur || !cur.links.includes(to)) return { ok: false, error: 'No pipe that way.' };
      const v = ventById(to);
      p.ventId = v.id;
      this.teleport(p, v.x, v.z, p.yaw);
    } else if (action === 'exit') {
      const v = ventById(p.ventId);
      if (!v) return { ok: false, error: 'Not in a drain pipe.' };
      p.ventId = null;
      this.teleport(p, v.x, v.z, p.yaw);
      this.event({ type: 'splash', x: v.x, z: v.z });
    } else return { ok: false, error: 'Unknown drain action.' };
    this.markDirty();
    return { ok: true, ventId: p.ventId };
  }

  adminCounts() {
    if (!this.inMatch()) return { ok: false, error: 'Nothing to show.' };
    if (this.sabotage?.type === 'comms') return { ok: false, error: 'Comms disrupted.' };
    const counts = {};
    const add = (x, z) => {
      const r = roomAt(x, z);
      if (r) counts[r.id] = (counts[r.id] ?? 0) + 1;
    };
    for (const p of this.active()) if (p.alive && !p.ventId && !p.spectator && p.connected) add(p.x, p.z);
    for (const b of this.bodies) add(b.x, b.z);
    return { ok: true, counts };
  }

  // ───────────────────────────── chat ─────────────────────────────
  chat(p, text) {
    const t = now();
    if (!p || t - p.lastChatAt < 500) return;
    const msg = String(text ?? '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);
    if (!msg) return;
    const dead = this.phase !== 'lobby' && (!p.alive || p.spectator);
    if (this.phase === 'playing' && !dead) return; // the living talk only in meetings
    p.lastChatAt = t;
    const out = { id: `c${nextId++}`, from: p.id, name: p.name, skin: p.skin, text: msg, dead, at: t };
    for (const q of this.list) {
      if (!q.connected) continue;
      const qDead = this.phase !== 'lobby' && (!q.alive || q.spectator);
      if (dead && !qDead) continue; // spirits whisper only to spirits
      this.net.sendChat(q, out);
    }
  }

  // ───────────────────────────── win check ─────────────────────────────
  checkWin() {
    if (!this.inMatch()) return;
    if (this.phase === 'meeting' && this.meeting?.stage === 'result') return; // decided after the cutscene
    const act = this.active().filter((p) => !p.spectator);
    const mimics = act.filter((p) => p.role === 'mimic' && p.alive).length;
    const crew = act.filter((p) => p.role === 'crew' && p.alive).length;
    if (mimics === 0) return this.end('crew', 'Every Mimic was flushed out of the sewers.');
    if (mimics >= crew) return this.end('mimic', 'The Mimics outnumber the Shellworkers.');
    const total = this.totalCrewSteps();
    if (total > 0 && this.doneSteps() >= total) return this.end('crew', 'All repairs completed — the city is safe.');
  }

  end(winner, reason) {
    this.phase = 'ended';
    this.meeting = null;
    this.sabotage = null;
    this.doors = {};
    this.ended = {
      winner,
      reason,
      at: now(),
      returnAt: now() + TIMING.endAutoLobbyS * 1000,
      roles: this.list
        .filter((p) => !p.spectator && p.role)
        .map((p) => ({ id: p.id, name: p.name, skin: p.skin, role: p.role, sub: p.sub, alive: p.alive, left: p.left, stats: p.stats })),
    };
    this.event({ type: 'gameOver', winner });
    this.markDirty();
  }

  // ───────────────────────────── tick ─────────────────────────────
  tick() {
    const t = now();
    // everybody left mid-match → back to an empty lobby
    if (this.phase !== 'lobby') {
      const anyone = this.list.some((p) => p.connected);
      if (anyone) this.emptySince = 0;
      else if (!this.emptySince) this.emptySince = t;
      else if (t - this.emptySince > 5000) {
        this.emptySince = 0;
        this.resetToLobby();
      }
    }
    // disconnect grace
    for (const p of this.list) {
      if (p.connected || p.left || !p.disconnectedAt) continue;
      const grace = this.phase === 'lobby' ? 4000 : TIMING.reconnectGraceS * 1000;
      if (t - p.disconnectedAt > grace) {
        if (this.phase === 'lobby') {
          this.players.delete(p.id);
          this.markDirty();
        } else this.abandon(p);
      }
    }
    // meeting stages
    const m = this.meeting;
    if (this.phase === 'meeting' && m && t >= m.stageEndsAt) {
      if (m.stage === 'intro') {
        m.stage = this.settings.discussionTime > 0 ? 'discussion' : 'voting';
        m.stageEndsAt = t + (m.stage === 'discussion' ? this.settings.discussionTime : this.settings.votingTime) * 1000;
      } else if (m.stage === 'discussion') {
        m.stage = 'voting';
        m.stageEndsAt = t + this.settings.votingTime * 1000;
      } else if (m.stage === 'voting') this.finishVoting();
      else if (m.stage === 'result') this.endMeeting();
      this.markDirty();
    }
    // sabotage
    const s = this.sabotage;
    if (s && this.phase === 'playing') {
      if (s.endsAt && t >= s.endsAt) {
        this.end('mimic', s.type === 'flood' ? 'The sewers flooded.' : 'The toxic gas took the city.');
      } else if (s.holders) {
        // valve holders must stay at their valve
        for (const [station, list] of Object.entries(s.holders)) {
          const st = stationById(station);
          const keep = list.filter((id) => {
            const q = this.players.get(id);
            return q && q.connected && q.alive && dist2(q, st) <= RANGE.use + 1.2;
          });
          if (keep.length !== list.length) {
            s.holders[station] = keep;
            this.markDirty();
          }
        }
      }
    }
    for (const p of this.list) {
      if (p.disguise && t >= p.disguise.until) {
        p.disguise = null;
        this.event({ type: 'splash', x: p.x, z: p.z });
        this.markDirty();
      }
    }
    for (const [room, until] of Object.entries(this.doors)) {
      if (t >= until) {
        delete this.doors[room];
        this.markDirty();
      }
    }
    if (this.phase === 'ended' && this.ended && t >= this.ended.returnAt) this.resetToLobby();

    this.sendSnapshots();
    if (this.dirty) {
      this.dirty = false;
      for (const p of this.list) if (p.connected) this.net.sendState(p, this.stateFor(p));
    }
  }

  /** How far a living player can see (server copy of the client rule, used for anti wall-hack). */
  visionOf(p) {
    let r = p.role === 'mimic' ? this.settings.mimicVision : this.settings.crewVision;
    if (this.sabotage?.type === 'lights' && p.role !== 'mimic') r = Math.min(r, 4.5);
    return r;
  }

  sendSnapshots() {
    const t = now();
    const lobby = this.phase === 'lobby' || this.phase === 'ended';
    for (const viewer of this.list) {
      if (!viewer.connected) continue;
      const viewerDead = !lobby && (!viewer.alive || viewer.spectator);
      // Players beyond your vision are never sent, so a modified client cannot reveal them.
      const range = lobby || viewerDead || this.phase === 'meeting' ? Infinity : this.visionOf(viewer) + 3;
      const list = [];
      for (const q of this.list) {
        if (q === viewer || q.left || !q.connected || q.ventId) continue;
        const ghost = !lobby && (!q.alive || q.spectator);
        if (ghost && !viewerDead) continue;
        if (range !== Infinity && dist2(viewer, q) > range) continue;
        const flags = (ghost ? 1 : 0) | (q.taskOpen?.visual ? 2 : 0);
        const disguise = q.disguise && !viewerDead ? q.disguise.as : 0;
        list.push([q.id, +q.x.toFixed(2), +q.y.toFixed(2), +q.z.toFixed(2), +q.yaw.toFixed(2), +q.speed.toFixed(1), q.grounded ? 1 : 0, flags, disguise]);
      }
      this.net.sendSnap(viewer, { t, p: list });
    }
  }

  // ───────────────────────────── per-player view ─────────────────────────────
  stateFor(p) {
    const t = now();
    const lobby = this.phase === 'lobby';
    const knowsAll = this.phase === 'ended' || !p.alive || p.spectator || p.role === 'mimic';
    const m = this.meeting;
    const hostId = this.hostId();
    const players = this.list
      .filter((q) => !q.left || this.phase === 'ended')
      .map((q) => ({
        id: q.id,
        name: q.name,
        skin: q.skin,
        device: q.device,
        connected: q.connected,
        spectator: q.spectator,
        left: q.left,
        alive: lobby ? true : q === p || knowsAll || q.revealedDead ? q.alive : true,
        ejected: q.revealedDead ? q.ejected : false,
        role: q === p || this.phase === 'ended' || (p.role === 'mimic' && q.role === 'mimic') ? q.role : null,
        sub: q === p || this.phase === 'ended' ? q.sub : null,
        voice: !!q.voice,
        voted: m?.stage === 'voting' ? m.votes[q.id] !== undefined : undefined,
      }));
    const tb = this.settings.taskBarUpdates;
    const isMimic = p.role === 'mimic';
    const s = this.sabotage;
    return {
      serverTime: t,
      phase: this.phase,
      hostId,
      settings: this.settings,
      introUntil: this.introUntil,
      emergencyReadyAt: this.emergencyReadyAt,
      players,
      you: {
        id: p.id,
        role: p.role,
        sub: p.sub,
        shieldTarget: p.sub === 'medic' ? p.shieldTarget : null,
        shieldReady: p.sub === 'medic' ? p.shieldReady : false,
        disguise: p.disguise,
        shiftReadyAt: p.sub === 'shapeshifter' ? p.shiftReadyAt : 0,
        alive: p.alive,
        spectator: p.spectator,
        emergencyLeft: p.emergencyLeft,
        killReadyAt: isMimic ? p.killReadyAt : 0,
        ventId: p.ventId,
        tpSeq: p.tpSeq,
        fakeTasks: isMimic,
        tasks: p.tasks.map((tk) => {
          const def = taskById(tk.id);
          return { id: tk.id, name: def.name, type: def.type, step: tk.step, done: tk.done, timerEnds: tk.timerEnds, steps: def.steps };
        }),
      },
      bodies: this.phase === 'playing' ? this.bodies : [],
      taskBar: this.inMatch() ? (tb === 'always' ? this.taskProgress() : tb === 'meetings' ? this.frozenTaskBar : null) : null,
      meeting: m && {
        reason: m.reason,
        callerId: m.callerId,
        victimId: m.victimId,
        stage: m.stage,
        stageEndsAt: m.stageEndsAt,
        myVote: m.votes[p.id] ?? null,
        result: m.result,
      },
      sabotage: s && {
        type: s.type,
        endsAt: s.endsAt,
        fixed: s.fixed,
        holders: s.holders ? Object.fromEntries(Object.entries(s.holders).map(([k, v]) => [k, v.length])) : null,
        codes: s.codes,
      },
      doors: this.doors,
      sabotageReadyAt: isMimic ? this.sabotageReadyAt : 0,
      doorReadyAt: isMimic ? this.doorReadyAt : 0,
      camsWatching: this.list.some((q) => q.watchingCams && q.connected),
      ended: this.ended,
      minPlayers: minPlayersFor(this.settings.mimics),
    };
  }
}
