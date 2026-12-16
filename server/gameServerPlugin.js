// Vite plugin that attaches the authoritative game server (Socket.IO) to the
// Vite dev/preview HTTP server. No separate backend process is needed:
//   npm run dev -- --host   →   game + realtime on http://<LAN-IP>:5173
import { Server } from 'socket.io';
import QRCode from 'qrcode';
import { GameServer } from './GameServer.js';
import { getLanAddresses } from './network.js';

function attach(httpServer, config, label) {
  if (!httpServer) return; // middleware mode — nothing to attach to
  if (httpServer.__sewageGameServer) return;

  const io = new Server(httpServer, {
    path: '/socket.io',
    // Vite's HMR websocket shares this HTTP server: never kill upgrades we don't own.
    destroyUpgrade: false,
    cors: { origin: true },
    pingInterval: 5000,
    pingTimeout: 8000,
  });

  const port = () => {
    const addr = httpServer.address();
    return typeof addr === 'object' && addr ? addr.port : 5173;
  };

  const exposed = () => Boolean(config.server?.host ?? config.preview?.host);
  const scheme = () => (config.server?.https || config.preview?.https ? 'https' : 'http');
  const urls = () => {
    const p = port();
    return exposed() ? getLanAddresses().map((ip) => `${scheme()}://${ip}:${p}`) : [`${scheme()}://localhost:${p}`];
  };

  // Testing helpers (devTeleport / devRole) let a client cheat, so they are opt-in:
  //   SEWAGE_DEV=1 npm run dev
  const devTools = label === 'dev' && process.env.SEWAGE_DEV === '1';
  if (devTools) console.log('  ⚠  SEWAGE_DEV=1: dev cheat actions are enabled on this server.');
  const game = new GameServer(io, { getJoinUrls: urls, isLan: exposed, dev: devTools });
  httpServer.__sewageGameServer = game;

  httpServer.once('listening', async () => {
    const list = urls();
    console.log(`\n  🐢 Sewage City game server (${label}) ready on the same port.`);
    if (!exposed()) {
      console.log('  ⚠  Only this machine can join. Run `npm run dev -- --host` to let others on your Wi-Fi join.\n');
      return;
    }
    console.log('  Players on the same Wi-Fi can join at:');
    for (const u of list) console.log(`    → ${u}`);
    if (list[0]) {
      try {
        const qr = await QRCode.toString(list[0], { type: 'terminal', small: true });
        console.log(`\n  Scan to join (${list[0]}):\n${qr}`);
      } catch {
        /* QR is optional */
      }
    }
  });

  httpServer.once('close', () => {
    game.dispose();
    io.close();
  });
}

export function gameServerPlugin() {
  return {
    name: 'sewage-city-game-server',
    configureServer(server) {
      attach(server.httpServer, server.config, 'dev');
    },
    configurePreviewServer(server) {
      attach(server.httpServer, server.config, 'preview');
    },
  };
}
