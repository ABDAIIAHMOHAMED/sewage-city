# Sewage City — Game Design & Implementation Plan

> Status: **Approved.** Phases 0–8 ✅ implemented (Phase 8: selected enhancements, see below).

An open-world, third-person, multiplayer social-deduction game set in an underground sewage city.
A crew of turtle engineers repairs the city's pipes while one (or more) **Mimic** turtles secretly sabotage and eliminate them.
Everything in the world (geometry + materials) is generated in code and rendered with custom shaders in Three.js.
Players connect over the **local network (LAN)** only — no cloud backend.

---

## 1. Important decisions up front

### 1.1 Original characters (not Ninja Turtles)
"Teenage Mutant Ninja Turtles" and "Among Us" are trademarked/copyrighted properties. We will:
- Use **original turtle characters** — realistic, armored engineer-turtles with their own names, gear and look.
  No masks in the TMNT colors, no Leonardo/Raph/etc., no katanas/nunchucks set, no pizza branding.
- Use the **social-deduction genre mechanics** (hidden role, tasks, sabotage, meetings, voting) — mechanics are not owned —
  but with our own names, UI, art and map.

| Generic mechanic        | Sewage City name            |
|-------------------------|-----------------------------|
| Crewmate                | **Shellworker** (crew)      |
| Impostor                | **Mimic**                   |
| Dead body               | **Cracked Shell**           |
| Vents                   | **Drain Pipes**             |
| Emergency meeting       | **Siren Valve** (hub bell)  |
| Report body             | **Report Shell**            |
| Ghost                   | **Spirit** (translucent shader) |

Example crew skins (all original): *Brine, Moss, Grit, Coral, Flint, Silt, Rust, Kelp, Pebble, Tide* — each with a distinct shell pattern, helmet lamp color, and tool-belt color.

### 1.2 Networking — no backend, just `npm run dev -- --host` ✅ decided
A browser can't accept incoming connections, but the **Vite dev server already is a process running on the LAN**.
We attach the Socket.IO server **inside Vite** with a small Vite plugin (`configureServer` hook → `server.httpServer`),
so there is no separate backend, no extra command and no cloud:

```
npm run dev -- --host        # one machine runs this
→ http://192.168.x.x:5173    # everyone on the same Wi-Fi opens this (or scans the QR code)
```
- Same port (5173) serves the game **and** the realtime socket (`/socket.io` path).
- Game rules run in that process → each player receives **only their own role**, so nobody can inspect the browser to find the Mimic.
- The same plugin also hooks `configurePreviewServer`, so `npm run build && npm run preview -- --host` works identically for a faster, production build.
- Game rules live in `shared/` and are used by both the socket plugin and the client.

---

## 2. Tech stack

| Area | Choice |
|---|---|
| Build | **Vite** + **React 18** (JavaScript) |
| 3D | **three.js** via **@react-three/fiber** + **@react-three/drei** |
| Shaders | Custom GLSL (`ShaderMaterial`) + `onBeforeCompile` extensions of `MeshPhysicalMaterial` (keeps real PBR lighting) |
| Post FX | `postprocessing` (bloom, SSAO/N8AO, tone mapping ACES, vignette, chromatic aberration on low HP/sabotage) |
| Physics / collision | **@react-three/rapier** (character controller, triggers for task zones) |
| State | **zustand** (client game store) |
| Network | **socket.io** attached to the Vite dev server via a plugin / **socket.io-client** (players), msgpack parser for small packets |
| Game authority | `server/` module loaded by the Vite plugin — authoritative game loop (no separate backend) |
| Touch input | Custom virtual joystick + touch camera drag + on-screen action buttons |
| Audio | Howler.js / Web Audio with positional audio (drips, echoes, footsteps) |
| Optional voice | WebRTC proximity voice chat (Phase 8) |
| QR join | `qrcode` package to show the LAN URL on the host screen |

### Proposed folder layout
```
sewage-city/
├─ client/                # React + R3F game
│  ├─ src/
│  │  ├─ world/           # procedural city generation (tunnels, rooms, pipes, props)
│  │  ├─ shaders/         # GLSL chunks: water, wet-concrete, rust, slime, fog, ghost
│  │  ├─ characters/      # turtle model, animation, skins
│  │  ├─ gameplay/        # tasks, sabotage UI, voting, minimap
│  │  ├─ net/             # socket client, interpolation, prediction
│  │  ├─ ui/              # React HUD, lobby, menus (responsive)
│  │  ├─ input/           # keyboard/mouse, touch joystick, gamepad → one input API
│  │  └─ store/           # zustand stores
├─ server/                # Vite plugin: Socket.IO + authoritative game loop (runs inside `npm run dev`)
├─ shared/                # game rules, constants, map data, message schemas (used by both)
├─ vite.config.js         # registers the game-server plugin
└─ PLAN.md
```

---

## 3. Game rules

### 3.1 Players & setup
- **4–10 players** per match (recommended 6–10).
- Host sets in the lobby: number of Mimics (1–3), kill cooldown, player speed, vision radius (crew/Mimic),
  number of tasks (common/short/long), meeting count, discussion & voting time, confirm ejects on/off,
  anonymous votes on/off, task-bar updates (always / meetings / never).
- Roles are assigned secretly by the host at match start. Mimics see each other (red outline).

### 3.2 Shellworkers (crew) — goal
Win by **either**:
1. Completing **all tasks** (global task bar reaches 100%), **or**
2. **Ejecting all Mimics** via votes.

Crew can: move, do tasks, use the **Siren Valve** (emergency meeting, limited per player), report cracked shells,
fix sabotages, check the **Control Room cameras** and **admin pressure map**, vote.

### 3.3 Mimic (impostor) — goal
Win by **either**:
1. Eliminating crew until **Mimics ≥ Crew** alive, **or**
2. A **critical sabotage** timer runs out unfixed.

Mimic can:
- **Eliminate** a crew member within range (cooldown, e.g. 25 s) → leaves a **Cracked Shell** body.
- **Travel through Drain Pipes** (connected vent network; visible splash if seen).
- **Sabotage** (shared cooldown):
  | Sabotage | Effect | Fix |
  |---|---|---|
  | **Lights Out** (sewer lamps blow) | Crew vision shrinks to ~25% | Flip breaker panel in Power Room |
  | **Grate Lock** | Closes chosen room's grates for 10 s | Wait / no fix |
  | **Comms Static** | Hides task list & minimap | Reset relay in Control Room |
  | **Flood Valve** ⚠ critical | Water rises city-wide, 45 s timer | Two players turn two valves simultaneously |
  | **Toxic Gas Leak** ⚠ critical | Gas fills tunnels, 40 s timer | Enter 2 codes at 2 scrubber panels |
- **Fake tasks**: can stand at task consoles (no progress); task list is a fake list.
- Cannot do real tasks; cannot report... (*can* report their own kill — classic bluff move — allowed).

### 3.4 Elimination, reporting & meetings
- A cracked shell stays until the next meeting. Any living player near it can **Report Shell** → meeting.
- **Siren Valve** in the Central Junction calls an emergency meeting (cooldown after match start + per-player limit).
- Meeting flow: everyone teleported to the Junction table → **Discussion** (e.g. 45 s, text chat) →
  **Voting** (e.g. 30 s; vote a player or Skip) → result: player with most votes is **flushed down the outfall**
  (ejection animation); ties/skip majority → no one ejected.
- If "confirm ejects" is on: shows whether the flushed turtle was a Mimic.

### 3.5 Dead players (Spirits)
- Become translucent spirits (ghost shader), can pass through walls, see everything, chat only with other spirits.
- Dead crew **still complete their tasks** (counts toward the bar). Dead Mimics can still sabotage (not kill).

### 3.6 Visibility rules (important for fairness)
- Vision is a **radius + line-of-sight occlusion** (shadow-cast fog-of-war shader); players outside vision aren't rendered.
- Host only sends a player the positions of others **inside their vision** (prevents wall-hack cheating).

### 3.7 Tasks / missions (piping & sewage repair)
Each task is a 2D/3D mini-game opened at a console or pipe in the world.

| Task | Type | Description |
|---|---|---|
| **Pipe Rotation** | Long | Rotate pipe tiles on a grid to connect inflow to outflow (puzzle) |
| **Weld the Leak** | Short | Trace the crack with a welding torch (sparks shader) |
| **Pressure Balance** | Short | Turn 3 valves until gauges sit in the green band |
| **Unclog the Drain** | Short | Mash/hold to push a plunger rod; gunk physics |
| **Swap Filter** | Common | Pull dirty filter, insert clean one (drag & drop) |
| **Water Sample** | Long, multi-step | Take sample at Treatment Tanks → analyze in Lab (wait 60 s) |
| **Reroute Power** | Long, multi-room | Divert power from Power Room → accept at 2 other rooms |
| **Splice Wires** | Common | Match colored wires in a junction box |
| **Calibrate Pump** | Short | Stop the oscillating needle at the right moment ×3 |
| **Clear Rat Nest** | Short | Shoo rats out of a pipe grate |
| **Scrub Algae** | Short | Wipe slime off a viewing window (shader mask painting) |
| **Inspect Pipe** | Visual | Walk a pipe route — visible to others (proves innocence) |

---

## 4. The map — "Sewage City" (procedurally built in code)

```
                 [Overflow Reservoir]
                         |
 [Filtration]---[North Tunnel]---[Treatment Tanks]---[Lab]
      |                  |                    |
 [Storage]-----[CENTRAL JUNCTION]-------[Control Room]
      |         (Siren Valve, table)          |
 [Power Room]---[South Tunnel]---[Pump Station]---[Outfall]
                         |
                 [Maintenance Catacombs]
```
- ~10 rooms + connecting tunnels + walkways over channels of flowing sewage.
- Built from code: modular kit (arched tunnel segments via extruded shapes, brick walls, catwalks,
  pipes via `TubeGeometry` along splines, valves, ladders, grates), placed from a JSON layout in `/shared`.
- Heavy use of `InstancedMesh` for bricks, bolts, pipes, props → low draw calls.
- Drain-pipe network (Mimic vents) connects pairs/triples of rooms.
- "Open world" feel: tall vertical shafts, multiple levels, side alcoves, light shafts from manhole covers.

---

## 5. Graphics & shaders (realistic, not cartoon)

### 5.1 Custom shaders
| Shader | Technique |
|---|---|
| **Sewage water** | Scrolling dual normal maps (procedural noise), Fresnel, planar reflection (high) / SSR-lite / env cubemap (low), depth-based murk color, foam at edges, flow direction per channel |
| **Wet brick & concrete** | Triplanar procedural bricks (no UV seams), wetness mask (darker albedo + lower roughness near water & at bottom), drips, grime AO |
| **Rusty metal / pipes** | Noise-driven rust vs painted metal blend; roughness/metallic variation; bolt normal detail |
| **Slime & algae** | Emissive-tinted, animated vertex wobble, subsurface approximation |
| **Volumetric fog** | Height fog + light-shaft raymarch (high only), gas sabotage tints it green |
| **Caustics** | Projected animated caustics on walls near water |
| **Turtle skin** | Scaly procedural normal, wrap lighting / fake SSS, wet specular |
| **Turtle shell** | Clearcoat physical material, scute pattern from Voronoi, scratches, per-skin tint |
| **Spirit (ghost)** | Fresnel rim, dithered transparency, distortion |
| **Fog of war / vision** | Screen-space vision mask from player LOS |
| **Flood sabotage** | Global water-level uniform raises all water planes |

### 5.2 Quality presets
| | Low | Medium | High |
|---|---|---|---|
| Resolution scale | 0.75 | 1.0 | 1.0 (DPR up to 2) |
| Shadows | Blob / 1 light | 1–2 PCF lights | Soft shadows, more lights |
| Water reflections | Env cubemap | SSR-lite | Planar reflections |
| Post FX | Tone map only | + Bloom, SSAO | + Volumetric light, DOF in menus |
| Fog | Exponential | Height fog | Raymarched light shafts |
| Auto-detect | Yes — benchmark first 3 s and pick preset |

### 5.3 Characters ✅ decided: realistic turtle built in code now, swappable for a GLB model later
- **Procedural, high-detail turtle** built from code from Phase 1 (not a capsule placeholder):
  - Body from lathe/sculpted geometry with smooth subdivision-style normals; anatomically shaped head (beak, brow ridge, eyelids, nostrils), neck folds, thick limbs with claws.
  - **Shell**: domed carapace generated from a parametric surface; individual **scutes** (Voronoi pattern) with growth rings, edge marginal scutes, plastron underneath; clearcoat physical material, scratches and wet spec.
  - **Skin**: procedural scale normal map (cellular noise), color variation, wrinkle detail at joints, fake subsurface scattering, wet sheen.
  - **Eyes**: refractive cornea + iris shader with catch-light.
  - Gear: helmet with working head-lamp, tool belt, knee pads (per-skin colors).
  - **Procedural skeleton** (`THREE.Skeleton` + `SkinnedMesh`) with code-driven animations: idle breathing, walk/run cycle, task interaction, elimination, death, ghost float.
- Character component exposes one interface (`<Turtle skin anim />`) so a rigged GLB can replace it later without touching gameplay code.

---

## 6. Networking design

### 6.1 Flow
1. One machine runs `npm run dev -- --host` → terminal and the lobby screen show `http://<LAN-IP>:5173` + QR code.
   The first player to open the lobby becomes **room host** (can change settings and press Start; host role passes on if they leave).
2. Players open URL on any device on the same Wi-Fi → enter name → pick skin → lobby.
3. Host presses Start → roles assigned on host process → each socket receives **only its own role**.

### 6.2 Authority model
- **The game server inside Vite is authoritative** for: roles, kills, task completion, sabotage state, meetings, votes, win checks.
- **Clients** do: input, local movement prediction, rendering, mini-games (result sent to host which validates timing/position).
- Movement: client-side prediction + host validation (max speed, collision bounds); others rendered with
  **100 ms interpolation buffer**.

### 6.3 Rates & messages
- Host tick: **20 Hz** state snapshots; client input: 30 Hz; render: 60 fps.
- Key events (reliable): `join`, `lobby:update`, `game:start` (private role), `kill`, `body:report`, `meeting:start`,
  `chat`, `vote`, `meeting:result`, `task:start/complete`, `sabotage:start/fix`, `vent:enter/exit`, `game:over`.
- Snapshots: `{ id, x, y, z, rotY, anim, flags }` compacted with msgpack; only players in vision (Phase 7).
- Reconnect: player keeps their slot for 60 s using a session token in `localStorage`.

---

### 6.4 Devices & responsive design ✅ decided: desktop, phones and tablets
| | Desktop | Tablet | Phone |
|---|---|---|---|
| Move | WASD / arrows | Left virtual joystick | Left virtual joystick |
| Camera | Mouse (pointer lock) | Drag right side of screen | Drag right side of screen |
| Actions | `E` use, `Q` kill, `R` report, `F` sabotage, `V` drain pipe | Large context buttons bottom-right | Same, larger hit areas |
| Default quality | Auto (Medium/High) | Auto (Low/Medium) | Low, DPR capped at 1.5 |
- One **input layer** turns keyboard/mouse, touch and gamepad into the same actions; UI shows the right hints per device.
- **Context button**: a single "Use" button changes to Fix / Report / Vent depending on what is nearby (keeps phone UI clean).
- HUD, lobby, meeting/voting screens and every task mini-game are built **responsive** (CSS grid/clamp, safe-area insets for notches),
  and mini-games are designed for **both drag and tap** and fit 360 px wide screens.
- Phones: prompt to rotate to landscape in-game; meeting/voting screen also works in portrait.
- Fullscreen button + wake-lock so phones don't sleep mid-match.

### 6.5 Language
English only.

---

## 7. Phases

### Phase 0 — Foundation (setup) ✅ done
- Vite + React + R3F project, `client/ server/ shared/` structure, ESLint/Prettier.
- Game-server Vite plugin: Socket.IO attached to the dev server → `npm run dev -- --host` serves game + realtime on the LAN.
- Basic scene, camera, quality-preset scaffolding + device detection, responsive app shell, stats overlay.
**Deliverable:** 3D scene reachable from a phone, tablet and laptop on the same Wi-Fi, all connected to the socket.

*Implemented:* Socket.IO lives in the Vite process (dev + preview) and prints LAN URLs + a terminal QR code; the start screen
shows connection status, ping, the live list of connected players (name, skin, device) and a scannable join QR. Quality presets
(Auto/Low/Medium/High) with device auto-detection and adaptive resolution; FPS + ping in the HUD.

### Phase 1 — World, movement & the turtle (single player) ✅ done
- Procedural sewer kit: tunnels, rooms, catwalks, pipes, ladders; map built from `shared/map.js`.
- Third-person controller (WASD + mouse orbit / touch joystick + drag, sprint), Rapier collisions, camera collision avoidance.
- **Realistic procedural turtle** (§5.3) with skinned skeleton and walk/run/idle animations.
- Basic lighting, first-pass water + wet-brick shaders.
**Deliverable:** walk around the whole sewage city alone on any device.

*Implemented:* 13 rooms + 16 arched brick tunnels with gutters, sewage channels with culverts/grates, grated bridges, railings,
pillars, ribs, pipes, lamps and room props (pumps, tanks, filters, consoles, cabinets, generators, crates, barrels, shelves,
Siren Valve + meeting table), ~500 box colliders, all merged into a handful of draw calls. Custom shaders: triplanar wet brick
with moss/drips/salt, concrete with slab joints/cracks/puddles, rust & chipped paint, see-through grates, plank wood, flowing
sewage water with scum/edge foam, animated screens, daylight shaft with god-ray beam + dust. A camera-following light pool
(4–8 point lights, 0–2 with shadows) serves ~100 city lamps without shader recompiles. The turtle is a 19-bone skinned mesh with
sculpted head (beak, brow, eye sockets, nostrils), blinking eyelids, Voronoi scute carapace, plastron, scale/keratin skin shaders,
helmet with a working head-lamp spotlight, tool belt and knee pads; procedural idle/walk/run/jump animation. Touch joystick,
drag-look, jump button, rotate prompt, fullscreen + wake-lock attempts.

### Phase 2 — Multiplayer core ✅ done
- Lobby UI (name, skin, ready, room-host settings), QR/LAN URL, responsive on all devices.
- Movement sync with prediction + interpolation, name tags, disconnect/reconnect.
**Deliverable:** 10 players walking together in the same city on LAN.

*Implemented:* walkable lobby in the Junction; first player is host (passes on if they leave); host settings panel for all
16 match settings; unique skins (server reassigns duplicates); 15 Hz server snapshots with 110 ms client interpolation;
client-authoritative movement with server speed validation + snap-back; offline canvas name tags; session tokens in
localStorage → refresh / Wi-Fi drop rejoins the same turtle (60 s grace in a match); late joiners spectate as spirits;
empty matches reset to the lobby.

### Phase 3 — Social-deduction loop ✅ done
- Role assignment, Mimic kill + cooldown, cracked shells, report, Siren Valve meeting.
- Meeting screen (chat, voting, skip, timers), ejection "flush" cutscene, win/lose checks, end screen, back to lobby.
- Spirits (ghost mode).
**Deliverable:** a complete playable match (without tasks/sabotage yet — crew can only win by voting).

*Implemented:* secret roles (each client only receives its own role; Mimics see each other in red); role reveal;
kills with range/cooldown/vent checks, killer lunges onto the victim; cracked-shell bodies (turtle on its back, fractured
shell shader, sludge); deaths hidden from the living until a meeting; report + Siren Valve (charges, cooldown, blocked
during critical sabotage); meeting intro → discussion → voting (confirm, skip, early end, timers) → results with voter
avatars or anonymous counts → ejection cutscene with "was / was not a Mimic"; meeting chat with spirit-only whispers;
translucent fresnel spirits that fly through walls; win checks after every kill/vote/task/disconnect; end screen with
every role and host "Back to lobby" (auto after 20 s).

### Phase 4 — Tasks & missions ✅ done
- Task system in `shared/` (assignment, progress, multi-step), task bar, task list HUD, task arrows/minimap markers.
- Implement 8–12 piping/repair mini-games (table in §3.7), Mimic fake tasks.
**Deliverable:** crew can win by tasks.

*Implemented:* 14 task definitions / 14 minigames: Pipe Rotation, Splice Wires (×2 stations), Weld the Leak, Pressure
Balance, Unclog the Drain, Swap Filter, Water Sample (fill → walk to Lab → 25 s analysis you can leave), Reroute Power
(Power Room → Junction or Pump node), Calibrate Pump, Clear Rat Nest, Scrub Algae, Inspect Outfall Pipe (visual — others
see a green scan ring). Server validates distance, step order and minimum time per minigame. Common/short/long assignment,
global task bar (always / meetings / never), task list HUD, glowing diamond markers, minimap dots; spirits keep working.

### Phase 5 — Sabotage, drain pipes, surveillance ✅ done
- Mimic sabotage menu + all sabotages (lights, grates, comms, flood, gas) with world effects driven by shader uniforms.
- Drain-pipe vent network with travel UI.
- Control Room cameras (render-to-texture feeds) and pressure admin map.
**Deliverable:** full ruleset parity with the genre.

*Implemented:* sabotage map for Mimics (also as dead Mimics) with shared cooldowns; Lights Out (crew lights ×0.12 + fog,
vision 4.5 m; Mimics unaffected; breaker minigame); Comms Static (task list/markers/cams/admin disabled; relay tuning
minigame); Flood Valve (critical 45 s: channels and room floors visibly flood, red alarm lighting; two players must hold
both valves at once); Toxic Gas Leak (critical 40 s: green fog; keypad codes at two scrubbers); Grate Lock (per-room
grates slam down with real colliders for 10 s); 13 drain pipes in 4 networks (enter/travel/exit, splash rings);
security cameras rendered as 4 scissored viewports of the main canvas (cheaper than render-to-texture) with a blinking
red LED on the cameras while someone watches; live pressure map (occupancy per room, includes bodies).

*Verified:* 48-check multiplayer protocol test (5 socket clients), 20-check in-process rules test, 7 minigames completed with
real pointer input, desktop + phone-landscape screenshot runs of lobby, role reveal, HUD, map, kill/body, sabotage,
blackout, cams, meeting, ejection and end screen.

### Phase 6 — Realism & visual pass
- Character refinement (or swap in your GLB model) + all skins, helmet lamps.
- Full shader set (§5.1): reflections, caustics, volumetric fog, rust, slime, ghost; post-processing stack.
- Quality presets + auto-detect, LOD, instancing, occlusion by rooms (portal culling).
**Deliverable:** realistic look at 60 fps on mid-range laptops (Medium), playable on Low.

*Implemented (✅):* post-processing (bloom on hot emissives, N8AO ambient occlusion on High, vignette, ACES tone mapping,
SMAA); live reflection probe (cube camera around the view, re-captured every 20/45 frames, used as the scene environment
so wet floors, water, shells and metal reflect the real lamps and walls); low-lying ground mist patched into Three's fog
chunks (every material); animated caustics on channel trenches; instanced lamp halos (fake volumetrics); head-lamp light
beams on every turtle; per-room/tunnel cells (world split into ~29 cells → frustum + fog-distance culling, shadows only
for nearby cells); Auto graphics benchmarks seconds 3–8 of play and drops a tier if under ~32 fps (remembered).
Not done: separate LOD meshes for turtles, true portal visibility (fog-distance culling is used instead).

### Phase 7 — Fairness, stability, polish
- Vision-filtered snapshots (anti wall-hack), server-side validation of kill range/cooldown/task timing.
- Fog-of-war LOS shader, minimap, settings menu, key rebinding, touch-control customization (size/position), device testing pass.
- Audio: positional drips, echoing footsteps, sabotage alarms, meeting siren, ambient music.
**Deliverable:** release-candidate v1.0.

*Implemented (✅):* server never sends positions beyond your vision radius (+3 m; shrinks during Lights Out; spirits and
meetings see all) — a modified client cannot reveal hidden players; per-socket rate limits (moves, actions, chat, RTC);
corner radar minimap; settings with tabs (graphics, controls, audio & voice, accessibility); click-to-rebind keys;
look sensitivity + invert Y; touch button size/opacity + left-handed layout; procedural Web Audio (ambient rumble + hum,
positional drips, water rush near channels, wet footsteps for everyone through a generated tunnel reverb, alarm siren loop,
meeting horn, kill, chimes, splashes, ejection, win/lose stings, generative music pad that turns tense in emergencies).
Instead of a fog-of-war LOS shader: the 3D walls already occlude other turtles, and the server-side vision filter covers
the cheating side.

### Phase 8 — Enhancements (post-v1, pick any)
- **Proximity voice chat** (WebRTC mesh, host signals). ✅
- Extra roles: *Engineer* (can use drains) ✅, *Inspector* (sees last kill location), *Medic shell* (shield one player) ✅, *Shapeshifter Mimic* ✅.
- Second map: *Abandoned Subway Junction* / *Flooded Reservoir*.
- Cosmetics: shell paints, helmets, pets (rats, snails).
- Spectator mode, match statistics ✅, replay of last 10 s before a kill (for spirits only).
- Gamepad support ✅, accessibility (colorblind-safe skins, subtitles for alarms) ✅.

*Implemented:* voice chat over a WebRTC mesh signalled through the game server, spatialised with HRTF panning and
Among-Us rules (living hear nearby living; spirits hear all; meetings full volume), push-to-talk or open mic, speaking
indicators; `npm run dev:secure -- --host` serves HTTPS (needed for microphone access on LAN). Engineer / Medic /
Shapeshifter roles (host-configurable). Match stats + awards on the end screen. Gamepad (move/look/all actions).
Colour-blind letter labels on icons and name tags, sound captions, reduce-motion.
*Deferred:* Inspector role, second map, cosmetics, kill replays.

---

## 8. Decisions log
| # | Question | Decision |
|---|---|---|
| 1 | Networking | Browser only, run with `npm run dev -- --host`; Socket.IO lives inside the Vite dev server |
| 2 | Characters | Realistic, detailed turtle built in code now; GLB model swapped in later |
| 3 | Devices | Desktop, tablets and phones — fully responsive, touch controls |
| 4 | Language | English only |
