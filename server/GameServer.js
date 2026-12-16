// Socket.IO session layer. Runs inside the Vite process (see gameServerPlugin.js).
// Game rules live in Game.js; this file only maps sockets ↔ players and messages ↔ methods.
import { NET, SKINS, MAX_PLAYERS, TICK_HZ } from '../shared/constants.js';
import { Game } from './Game.js';

const clean = (s, max = 16) =>
  String(s ?? '')
    .replace(/[^\p{L}\p{N} _.'-]/gu, '')
    .trim()
    .slice(0, max);

export class GameServer {
  constructor(io, { getJoinUrls, isLan, dev = false }) {
    this.io = io;
    this.getJoinUrls = getJoinUrls;
    this.isLan = isLan;
    /** Sockets on the menu (not joined yet): socketId → profile */
    this.menu = new Map();
    const to = (p) => (p.socketId ? io.to(p.socketId) : null);
    this.game = new Game({
      sendState: (p, state) => to(p)?.emit(NET.STATE, state),
      sendEvent: (p, ev) => to(p)?.emit(NET.EVENT, ev),
      sendSnap: (p, snap) => to(p)?.volatile.emit(NET.SNAP, snap),
      sendChat: (p, msg) => to(p)?.emit(NET.CHAT, msg),
      teleport: (p, tp) => to(p)?.emit(NET.TELEPORT, tp),
    }, { dev });
    let lastPresence = '';
    this.timer = setInterval(() => {
      this.game.tick();
      // presence changes are cheap to detect by value
      const pres = JSON.stringify(this.presence());
      if (pres !== lastPresence) {
        lastPresence = pres;
        this.io.emit(NET.PRESENCE, JSON.parse(pres));
      }
    }, 1000 / TICK_HZ);
    io.on('connection', (socket) => this.onConnection(socket));
  }

  playerOf(socket) {
    const id = socket.data.playerId;
    const p = id ? this.game.players.get(id) : null;
    return p && p.socketId === socket.id ? p : null;
  }

  presence() {
    const inGame = this.game.list
      .filter((p) => !p.left)
      .map((p) => ({ id: p.id, name: p.name, skin: p.skin, device: p.device, status: p.connected ? (this.game.phase === 'lobby' ? 'lobby' : 'match') : 'away', socketId: p.socketId }));
    const menu = [...this.menu.entries()].map(([sid, m]) => ({ id: sid, name: m.name, skin: m.skin, device: m.device, status: 'menu', socketId: sid }));
    return { players: [...inGame, ...menu], max: MAX_PLAYERS, phase: this.game.phase, takenSkins: inGame.map((p) => p.skin) };
  }

  /** Token bucket per socket and channel: drops floods from buggy or malicious clients. */
  allow(socket, channel, perSecond, burst = perSecond) {
    const now = Date.now();
    const buckets = (socket.data.buckets ??= {});
    const b = (buckets[channel] ??= { tokens: burst, at: now });
    b.tokens = Math.min(burst, b.tokens + ((now - b.at) / 1000) * perSecond);
    b.at = now;
    if (b.tokens < 1) return false;
    b.tokens--;
    return true;
  }

  onConnection(socket) {
    socket.emit(NET.SERVER_INFO, { joinUrls: this.getJoinUrls(), lan: this.isLan(), maxPlayers: MAX_PLAYERS, serverTime: Date.now() });
    socket.emit(NET.PRESENCE, this.presence());
    this.menu.set(socket.id, { name: 'Shellworker', skin: SKINS[0].id, device: 'desktop' });

    socket.on(NET.HELLO, (msg = {}) => {
      if (!this.menu.has(socket.id)) return;
      this.menu.set(socket.id, {
        name: clean(msg.name) || 'Shellworker',
        skin: SKINS.some((s) => s.id === msg.skin) ? msg.skin : SKINS[0].id,
        device: ['desktop', 'tablet', 'phone'].includes(msg.device) ? msg.device : 'desktop',
      });
    });

    socket.on(NET.JOIN, (msg, ack) => {
      const res = this.game.join(socket.id, msg ?? {});
      if (res.ok) {
        socket.data.playerId = res.id;
        this.menu.delete(socket.id);
      }
      if (typeof ack === 'function') ack(res);
    });

    socket.on(NET.LEAVE, (_, ack) => {
      const p = this.playerOf(socket);
      if (p) this.game.leave(p);
      socket.data.playerId = null;
      this.menu.set(socket.id, { name: p?.name ?? 'Shellworker', skin: p?.skin ?? SKINS[0].id, device: p?.device ?? 'desktop' });
      if (typeof ack === 'function') ack({ ok: true });
    });

    socket.on(NET.MOVE, (m) => this.allow(socket, 'move', 40, 60) && this.game.move(this.playerOf(socket), m));

    // WebRTC voice signalling: relayed only between joined players who enabled voice
    socket.on(NET.RTC, (msg) => {
      if (!this.allow(socket, 'rtc', 60, 120)) return;
      const p = this.playerOf(socket);
      const q = msg && this.game.players.get(msg.to);
      if (!p || !q || !p.voice || !q.voice || !q.connected) return;
      this.io.to(q.socketId).emit(NET.RTC, { from: p.id, data: msg.data });
    });

    socket.on(NET.ACTION, (msg, ack) => {
      if (!this.allow(socket, 'action', 15, 30)) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Slow down.' });
        return;
      }
      let res;
      try {
        res = this.game.action(this.playerOf(socket), msg ?? {});
      } catch (err) {
        console.error('[sewage] action failed', msg?.type, err);
        res = { ok: false, error: 'Server error.' };
      }
      if (typeof ack === 'function') ack(res);
    });

    socket.on(NET.CHAT, (text) => this.allow(socket, 'chat', 2, 5) && this.game.chat(this.playerOf(socket), text));

    socket.on(NET.PING, (t, ack) => {
      if (typeof ack === 'function') ack(t);
    });

    socket.on('disconnect', () => {
      this.menu.delete(socket.id);
      const p = this.playerOf(socket);
      if (p) this.game.disconnect(p);
    });
  }

  dispose() {
    clearInterval(this.timer);
  }
}
