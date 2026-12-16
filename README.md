# Sewage City

Open-world, third-person LAN social-deduction game: turtle engineers (Shellworkers) repair a
procedurally built sewage city while a hidden Mimic sabotages them. Everything in the world —
geometry and materials — is generated in code and shaded with custom GLSL on top of Three.js PBR.

See [PLAN.md](PLAN.md) for the full design, rules and phase roadmap.

## Run

```bash
npm install
npm run dev -- --host     # game + realtime game server on your LAN
```

The terminal prints the LAN address (and a QR code). Everyone on the same Wi-Fi opens it —
desktop, tablet or phone. `npm run dev` without `--host` is local-only.

Production-like run: `npm run build && npm run preview -- --host`.

**Voice chat** needs a secure page (browsers block the microphone on plain `http://` LAN addresses):
`npm run dev:secure -- --host`, then open the printed **https://** address and accept the self-signed
certificate warning once per device. Turn voice on in ⚙ → Audio & voice (push-to-talk: hold T / the Talk button).

> The game server lives inside the Vite process (`server/gameServerPlugin.js`), so editing files in
> `server/` requires restarting `npm run dev`. Client code hot-reloads.

## Controls

| | Desktop | Phone / tablet |
|---|---|---|
| Move | WASD / arrows | Left thumb (floating joystick) |
| Look | Mouse (click to lock) | Drag on the right side |
| Run | Shift | Push the joystick to the edge |
| Jump | Space | Jump button |
| Zoom | Mouse wheel | — |
| Use / task / fix | E | Use button |
| Report body | R | Report button |
| Kill (Mimic) | Q | Kill button |
| Drain pipe (Mimic) | V | Drain button |
| Map / sabotage | M or Tab | Map button |
| Shield (Medic) | Q | Shield button |
| Shapeshift (Shapeshifter) | V | Shift button |
| Push to talk | T (hold) | Talk button |
| Menu | Esc / ⚙ | ⚙ |

All keys can be rebound in ⚙ → Controls. Gamepads work too: left stick move, right stick look, A jump, X use,
B report, Y kill, LB drain, RB map, LT talk, RT run, Start menu.

## Playing a match

1. One machine runs `npm run dev -- --host`; everyone opens the printed LAN URL (or scans the QR code).
2. The first turtle in the lobby is the host: ⚙ **Settings** for match rules, **Start match** (≥ 3 players for 1 Mimic).
3. Shellworkers win by finishing every repair or flushing out all Mimics; Mimics win at parity or when a critical
   sabotage (Flood / Gas) runs out.

## Project layout

```
client/            React + React Three Fiber game (Vite root)
  src/world/       procedural city builder, light pool, water, light shafts
  src/shaders/     GLSL noise/voronoi/bump chunks + procedural PBR materials
  src/characters/  procedural skinned turtle, animator, <Turtle/> component
  src/gameplay/    player controller, remote players, bodies, markers, sabotage FX, security cams, interactions
  src/input/       unified keyboard/mouse/touch/gamepad input (rebindable)
  src/net/         socket.io client, snapshot interpolation, WebRTC proximity voice
  src/audio/       procedural Web Audio engine (ambience, footsteps, alarms, music) — no audio files
  src/scene/       canvas, post-processing, reflection probe, lamp halos
  src/ui/          start screen, lobby, HUD, panels, meeting, overlays, touch controls (responsive)
  src/ui/minigames/ 14 task + 4 sabotage-fix minigames
server/            Vite plugin + Socket.IO session layer (GameServer.js) + authoritative rules (Game.js)
shared/            constants & settings, skins, city layout, vents, cameras, stations, tasks, sabotages
```

## Dev helpers

The cheat actions let any client teleport or pick a role, so they are **off by default**. Enable them only for testing:
`SEWAGE_DEV=1 npm run dev` (PowerShell: `$env:SEWAGE_DEV=1; npm run dev`). Never in preview/production.

In the browser console:

```js
__sewer.act('devTeleport', { x: 30, z: 30 })                    // server-side teleport (Pump Station)
__sewer.act('devRole', { role: 'mimic' })                        // swap roles during a match
__sewer.cam = { pos: [0.3, 1.7, -0.7], target: [0, 1.65, 0] }    // camera relative to the turtle
__sewer.cam = null                                               // back to the normal camera
__sewer.store.getState().game                                    // your view of the game state
```

Minigame gallery: open `http://localhost:5173/?mg=pipes` (any kind from `client/src/ui/minigames/index.js`).

## Credits

- Turtle character model: **“Turtle Monk”** by **magiccc** —
  https://sketchfab.com/3d-models/turtle-monk-094a3cdb0879426c8e3b9301b7f39bc5 —
  licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), based on Steven Yaffe's art.
  Changes: rigged in code onto the game skeleton, necklace recoloured per player, textures re-encoded
  (`client/public/models/turtle-2k.glb`, `turtle-1k.glb`; the original is kept as `turtle.glb`).
- Everything else (city, shaders, code-built turtle, sounds, UI) is generated in code for this project.
