// Local player: kinematic character controller (Rapier) + third-person camera with
// collision avoidance. Syncs its position to the server, obeys server teleports,
// flies through walls as a spirit, and becomes a showcase orbit on the menu.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { RigidBody, CapsuleCollider, useRapier } from '@react-three/rapier';
import * as THREE from 'three';
import { PLAYER } from '@shared/constants.js';
import { SPAWN, areaAt } from '@shared/map.js';
import { Turtle } from '../characters/Turtle.jsx';
import { input, readMove, consumeLook, consumeZoom, pollGamepad } from '../input/input.js';
import { useGame, isGhost, serverNow } from '../store/gameStore.js';
import { localPlayer } from './localPlayer.js';
import { sendMove } from '../net/socket.js';
import { probeHidden } from '../scene/VisualFx.jsx';

const CENTER = PLAYER.halfHeight + PLAYER.radius; // capsule center above the feet
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const dampAngle = (a, b, k, dt) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * (1 - Math.exp(-k * dt));
};

export function PlayerController({ active, quality }) {
  const skin = useGame((s) => s.skin);
  const ghost = useGame(isGhost);
  const venting = useGame((s) => !!s.game?.you?.ventId);
  const { world, rapier } = useRapier();
  const camera = useThree((s) => s.camera);
  const body = useRef();
  const collider = useRef();
  const visual = useRef();
  const anim = useRef({ speed: 0, grounded: true, vy: 0 });

  const st = useRef({
    pos: new THREE.Vector3(SPAWN.x, SPAWN.y + CENTER + 0.05, SPAWN.z),
    vel: new THREE.Vector3(),
    vy: 0,
    grounded: false,
    yaw: SPAWN.yaw,
    camYaw: SPAWN.yaw - Math.PI,
    camPitch: 0.28,
    zoom: 4.2,
    camDist: 4.2,
    areaTimer: 0,
    showcase: 0,
  });

  const controller = useMemo(() => {
    const c = world.createCharacterController(0.02);
    c.setUp({ x: 0, y: 1, z: 0 });
    c.enableAutostep(0.38, 0.12, false);
    c.enableSnapToGround(0.35);
    c.setMaxSlopeClimbAngle((50 * Math.PI) / 180);
    c.setMinSlopeSlideAngle((35 * Math.PI) / 180);
    c.setSlideEnabled(true);
    return c;
  }, [world]);
  useEffect(() => () => world.removeCharacterController(controller), [world, controller]);

  const tmp = useMemo(() => ({ target: new THREE.Vector3(), dir: new THREE.Vector3(), cam: new THREE.Vector3() }), []);

  useEffect(() => {
    if (import.meta.env.DEV) window.__sewer = Object.assign(window.__sewer ?? {}, { player: st.current, local: localPlayer });
    // don't let the reflection probe capture our own shell from the inside
    const v = visual.current;
    probeHidden.add(v);
    return () => probeHidden.delete(v);
  }, []);

  useEffect(() => {
    if (active) {
      // When entering the game, put the camera back behind the turtle.
      st.current.camYaw = st.current.yaw - Math.PI;
      st.current.camPitch = 0.28;
    }
  }, [active]);

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = st.current;
    const rb = body.current;
    const col = collider.current;
    if (!rb || !col) return;

    const gs = useGame.getState();
    const g = gs.game;
    const frozen = !g || g.phase === 'meeting' || serverNow() < (g.introUntil ?? 0) || !!g.you?.ventId;
    const inputOn = active && !gs.panel && !(g?.phase === 'meeting');
    input.enabled = inputOn;
    const moveOn = inputOn && !frozen;
    pollGamepad(dt);
    const speedMult = g?.settings?.playerSpeed ?? 1;
    const isSpirit = isGhost(gs);

    // ── look ──
    if (inputOn) {
      const look = consumeLook();
      s.camYaw -= look.x;
      s.camPitch = THREE.MathUtils.clamp(s.camPitch + look.y, -0.45, 1.2);
      s.zoom = THREE.MathUtils.clamp(s.zoom + consumeZoom(), 1.6, 7);
    } else consumeLook();

    // ── move ──
    const mv = moveOn ? readMove() : { x: 0, y: 0, run: false };
    const sin = Math.sin(s.camYaw);
    const cos = Math.cos(s.camYaw);
    const wishX = -sin * mv.y + cos * mv.x;
    const wishZ = -cos * mv.y - sin * mv.x;
    const mag = Math.min(1, Math.hypot(mv.x, mv.y));
    const speed = (mv.run ? PLAYER.runSpeed : PLAYER.walkSpeed) * speedMult * (isSpirit ? 1.25 : 1);
    const wl = Math.hypot(wishX, wishZ) || 1;
    const tx = mag > 0.01 ? (wishX / wl) * speed * mag : 0;
    const tz = mag > 0.01 ? (wishZ / wl) * speed * mag : 0;
    const accel = s.grounded || isSpirit ? 12 : 3;
    s.vel.x = damp(s.vel.x, tx, accel, dt);
    s.vel.z = damp(s.vel.z, tz, accel, dt);

    const t = rb.translation();
    let nx;
    let ny;
    let nz;
    let mx;
    let mz;
    if (isSpirit) {
      // spirits drift through walls at a constant hover height
      input.jumpQueued = false;
      s.vy = 0;
      s.grounded = true;
      mx = s.vel.x * dt;
      mz = s.vel.z * dt;
      nx = t.x + mx;
      nz = t.z + mz;
      ny = damp(t.y, CENTER + 0.25, 6, dt);
    } else {
      if (input.jumpQueued) {
        if (s.grounded && moveOn) s.vy = PLAYER.jumpSpeed;
        input.jumpQueued = false;
      }
      s.vy -= PLAYER.gravity * dt;
      controller.computeColliderMovement(col, { x: s.vel.x * dt, y: s.vy * dt, z: s.vel.z * dt });
      const m = controller.computedMovement();
      s.grounded = controller.computedGrounded();
      if (s.grounded && s.vy < 0) s.vy = -0.5;
      if (!s.grounded && m.y > s.vy * dt + 1e-4 && s.vy > 0) s.vy = 0; // bumped the ceiling
      mx = m.x;
      mz = m.z;
      nx = t.x + m.x;
      ny = t.y + m.y;
      nz = t.z + m.z;
    }

    // server-forced position (meetings, kills, vents, corrections)
    const tp = localPlayer.pendingTeleport ?? (import.meta.env.DEV ? window.__sewer?.teleport : null);
    if (tp) {
      localPlayer.pendingTeleport = null;
      if (import.meta.env.DEV && window.__sewer) window.__sewer.teleport = null;
      nx = tp.x;
      ny = (tp.y ?? 0) + CENTER + 0.05;
      nz = tp.z;
      s.vel.set(0, 0, 0);
      s.vy = 0;
      if (tp.yaw !== undefined) {
        s.yaw = tp.yaw;
        s.camYaw = tp.yaw - Math.PI;
      }
      s.camDist = 0.6; // ease the camera back out
    }
    if (ny < -12) {
      // fell out of the world → respawn
      nx = SPAWN.x;
      ny = SPAWN.y + CENTER + 0.2;
      nz = SPAWN.z;
      s.vy = 0;
      s.vel.set(0, 0, 0);
    }
    rb.setNextKinematicTranslation({ x: nx, y: ny, z: nz });
    s.pos.set(nx, ny, nz);

    const hSpeed = Math.hypot(mx, mz) / Math.max(dt, 1e-4);
    if (Math.hypot(s.vel.x, s.vel.z) > 0.3 && mag > 0.01) s.yaw = dampAngle(s.yaw, Math.atan2(s.vel.x, s.vel.z), PLAYER.turnSpeed, dt);
    anim.current.speed = damp(anim.current.speed, s.grounded ? hSpeed : Math.hypot(s.vel.x, s.vel.z), 10, dt);
    anim.current.grounded = s.grounded;
    anim.current.vy = s.vy;

    // share + sync
    localPlayer.x = nx;
    localPlayer.y = ny - CENTER;
    localPlayer.z = nz;
    localPlayer.yaw = s.yaw;
    localPlayer.speed = anim.current.speed;
    localPlayer.grounded = s.grounded;
    if (gs.screen === 'game' && g && !frozen) sendMove(!!tp);

    if (visual.current) {
      visual.current.position.set(nx, ny - CENTER, nz);
      visual.current.rotation.y = s.yaw;
    }

    // ── camera ──
    const dbg = import.meta.env.DEV ? window.__sewer?.cam : null;
    if (dbg) {
      // dev-only: camera relative to the turtle's feet, e.g. window.__sewer.cam = { pos:[0,1.6,1.2], target:[0,1.5,0] }
      camera.position.set(nx + dbg.pos[0], ny - CENTER + dbg.pos[1], nz + dbg.pos[2]);
      camera.lookAt(nx + dbg.target[0], ny - CENTER + dbg.target[1], nz + dbg.target[2]);
      return;
    }
    let pitch = s.camPitch;
    let desired = s.zoom;
    let yaw = s.camYaw;
    let height = 1.55;
    let side = 0.35;
    if (!active) {
      // showcase orbit in front of the turtle on the menu
      s.showcase += dt * 0.12;
      yaw = s.yaw + Math.sin(s.showcase) * 0.9;
      pitch = 0.12;
      desired = 2.7;
      height = 1.2;
      side = 0;
    }
    const target = tmp.target.set(nx + Math.cos(yaw) * side, ny - CENTER + height, nz - Math.sin(yaw) * side);
    const dir = tmp.dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).normalize();
    let allowed = desired;
    const hit = world.castRay(new rapier.Ray(target, dir), desired + 0.3, true, undefined, undefined, col, rb);
    if (hit) {
      const toi = hit.timeOfImpact ?? hit.toi;
      allowed = Math.max(0.5, Math.min(desired, toi - 0.3));
    }
    s.camDist = allowed < s.camDist ? allowed : damp(s.camDist, allowed, 4, dt);
    const cam = tmp.cam.copy(target).addScaledVector(dir, s.camDist);
    if (!active) camera.position.lerp(cam, 1 - Math.exp(-dt * 3));
    else camera.position.copy(cam);
    camera.lookAt(target);

    // ── HUD area name (4 Hz) ──
    s.areaTimer -= dt;
    if (s.areaTimer <= 0) {
      s.areaTimer = 0.25;
      gs.setArea(areaAt(nx, nz));
    }
  });

  return (
    <>
      <RigidBody ref={body} type="kinematicPosition" colliders={false} position={[st.current.pos.x, st.current.pos.y, st.current.pos.z]} enabledRotations={[false, false, false]}>
        <CapsuleCollider ref={collider} args={[PLAYER.halfHeight, PLAYER.radius]} />
      </RigidBody>
      <group ref={visual} visible={!venting}>
        <Turtle skinId={skin} stateRef={anim} headlamp={!ghost} headlampShadow={quality.headlampShadow && !ghost} ghost={ghost} beam={quality.halos} />
        {!ghost && <BlobShadow />}
      </group>
    </>
  );
}

let blobTex = null;
function getBlobTexture() {
  if (blobTex) return blobTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(0,0,0,0.75)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  blobTex = new THREE.CanvasTexture(c);
  return blobTex;
}

/** Soft contact shadow so turtles stay grounded even without shadow maps. */
export function BlobShadow({ size = 0.9 }) {
  const tex = getBlobTexture();
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} renderOrder={1}>
      <planeGeometry args={[size, size]} />
      <meshBasicMaterial map={tex} transparent depthWrite={false} />
    </mesh>
  );
}
