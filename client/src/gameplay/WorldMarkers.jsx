// Gameplay objects placed in the world: station devices, task/fix markers, drain covers,
// security cameras, sabotage grates (with colliders), flood water and splash effects.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import * as THREE from 'three';
import { STATIONS, stationById, SABOTAGES } from '@shared/stations.js';
import { VENTS, CAMERAS, ROOMS, TUNNEL, WALL_T, roomDoors } from '@shared/map.js';
import { useGame, isGhost } from '../store/gameStore.js';
import { localPlayer, fxQueue } from './localPlayer.js';
import { createWaterMaterial } from '../shaders/materials.js';
import { sabotageFx } from './SabotageFx.jsx';

const mat = {
  panel: new THREE.MeshStandardMaterial({ color: '#3d4548', metalness: 0.5, roughness: 0.55 }),
  dark: new THREE.MeshStandardMaterial({ color: '#1d2122', metalness: 0.4, roughness: 0.6 }),
  red: new THREE.MeshStandardMaterial({ color: '#8f1d12', metalness: 0.3, roughness: 0.5 }),
  rust: new THREE.MeshStandardMaterial({ color: '#6e4a2e', metalness: 0.4, roughness: 0.8 }),
  screenG: new THREE.MeshBasicMaterial({ color: new THREE.Color('#5cf2a0').multiplyScalar(1.6) }),
  screenA: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffcf70').multiplyScalar(1.6) }),
  grate: new THREE.MeshStandardMaterial({ color: '#2b2f30', metalness: 0.7, roughness: 0.45 }),
  ledOff: new THREE.MeshBasicMaterial({ color: '#2a0806' }),
  ledOn: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff2a1a').multiplyScalar(3) }),
};

export function WorldMarkers() {
  return (
    <>
      <StationDevices />
      <Vents />
      <SecurityCams />
      <Markers />
      <DoorGrates />
      <FloodWater />
      <Splashes />
    </>
  );
}

// ───────────────────────────── devices ─────────────────────────────
function StationDevices() {
  return STATIONS.filter((s) => s.device).map((s) => {
    const dx = s.x + s.device.dx;
    const dz = s.z + s.device.dz;
    const yaw = Math.atan2(s.x - dx, s.z - dz); // face the standing spot
    return (
      <group key={s.id} position={[dx, 0, dz]} rotation={[0, yaw, 0]}>
        <Device type={s.device.type} />
      </group>
    );
  });
}

function Device({ type }) {
  if (type === 'panel')
    return (
      <>
        <mesh material={mat.panel} position={[0, 0.7, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.7, 1.4, 0.25]} />
        </mesh>
        <mesh material={mat.dark} position={[0, 1.15, 0.13]}>
          <boxGeometry args={[0.6, 0.45, 0.02]} />
        </mesh>
        <mesh material={mat.screenA} position={[0, 1.15, 0.142]}>
          <planeGeometry args={[0.5, 0.32]} />
        </mesh>
        <mesh material={mat.screenG} position={[-0.2, 0.75, 0.13]}>
          <sphereGeometry args={[0.025, 8, 6]} />
        </mesh>
      </>
    );
  if (type === 'valve')
    return (
      <>
        <mesh material={mat.rust} position={[0, 0.65, 0]} castShadow>
          <cylinderGeometry args={[0.14, 0.14, 1.3, 16]} />
        </mesh>
        <mesh material={mat.red} position={[0, 1.1, 0.2]} castShadow>
          <torusGeometry args={[0.32, 0.04, 8, 28]} />
        </mesh>
        <mesh material={mat.red} position={[0, 1.1, 0.1]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.05, 0.05, 0.25, 10]} />
        </mesh>
      </>
    );
  if (type === 'scrubber')
    return (
      <>
        <mesh material={mat.panel} position={[0, 0.8, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.38, 0.42, 1.6, 20]} />
        </mesh>
        {[0.4, 0.8, 1.2].map((y) => (
          <mesh key={y} material={mat.dark} position={[0, y, 0]}>
            <torusGeometry args={[0.4, 0.025, 6, 24]} />
          </mesh>
        ))}
        <mesh material={mat.screenG} position={[0, 1.25, 0.4]}>
          <planeGeometry args={[0.28, 0.16]} />
        </mesh>
      </>
    );
  if (type === 'drain')
    return (
      <mesh material={mat.grate} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[0.05, 0.42, 24, 1]} />
      </mesh>
    );
  return null;
}

// ───────────────────────────── vents ─────────────────────────────
function Vents() {
  const geo = useMemo(() => {
    const g = new THREE.CylinderGeometry(0.55, 0.55, 0.05, 28);
    return g;
  }, []);
  const slats = useMemo(() => new THREE.BoxGeometry(0.9, 0.03, 0.06), []);
  return VENTS.map((v) => (
    <group key={v.id} position={[v.x, 0.02, v.z]}>
      <mesh geometry={geo} material={mat.grate} receiveShadow />
      {[-0.3, -0.15, 0, 0.15, 0.3].map((o) => (
        <mesh key={o} geometry={slats} material={mat.dark} position={[0, 0.03, o]} scale={[Math.sqrt(1 - (o / 0.5) ** 2), 1, 1]} />
      ))}
    </group>
  ));
}

// ───────────────────────────── security cams ─────────────────────────────
function SecurityCams() {
  const watching = useGame((s) => !!s.game?.camsWatching);
  const leds = useRef([]);
  useFrame((state) => {
    const on = watching && Math.sin(state.clock.elapsedTime * 6) > 0;
    for (const l of leds.current) if (l) l.material = on ? mat.ledOn : mat.ledOff;
  });
  return CAMERAS.map((c, i) => {
    const dir = new THREE.Vector3(...c.target).sub(new THREE.Vector3(...c.pos)).normalize();
    const yaw = Math.atan2(dir.x, dir.z);
    const pitch = -Math.asin(dir.y);
    return (
      <group key={c.id} position={c.pos} rotation={[pitch, yaw, 0, 'YXZ']}>
        <mesh material={mat.panel} castShadow>
          <boxGeometry args={[0.22, 0.2, 0.42]} />
        </mesh>
        <mesh material={mat.dark} position={[0, 0, 0.24]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.07, 0.08, 0.1, 14]} />
        </mesh>
        <mesh ref={(m) => (leds.current[i] = m)} material={mat.ledOff} position={[0.07, 0.11, 0.15]}>
          <sphereGeometry args={[0.025, 8, 6]} />
        </mesh>
      </group>
    );
  });
}

// ───────────────────────────── markers ─────────────────────────────
const markerGeo = new THREE.OctahedronGeometry(0.13, 0);
const markerMats = {
  task: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd34a').multiplyScalar(2.2), transparent: true, opacity: 0.9, depthWrite: false }),
  fix: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3b2a').multiplyScalar(2.5), transparent: true, opacity: 0.95, depthWrite: false }),
};

function Markers() {
  const game = useGame((s) => s.game);
  const ghost = useGame(isGhost);
  const items = useMemo(() => {
    if (!game || game.phase !== 'playing') return [];
    const out = [];
    const comms = game.sabotage?.type === 'comms';
    if (!comms)
      for (const tk of game.you.tasks) {
        if (tk.done) continue;
        const st = stationById(tk.steps[tk.step]?.station);
        if (st) out.push({ key: `t-${tk.id}`, st, kind: 'task' });
      }
    const sab = game.sabotage;
    if (sab && !ghost)
      for (const id of SABOTAGES[sab.type].stations) if (!sab.fixed[id]) out.push({ key: `f-${id}`, st: stationById(id), kind: 'fix' });
    return out;
  }, [game, ghost]);
  return items.map((it) => <Marker key={it.key} st={it.st} kind={it.kind} />);
}

function Marker({ st, kind }) {
  const ref = useRef();
  useFrame((state) => {
    if (!ref.current) return;
    const t = state.clock.elapsedTime;
    ref.current.position.y = st.y + 0.85 + Math.sin(t * 2.4 + st.x) * 0.07;
    ref.current.rotation.y = t * 1.5;
    const near = Math.hypot(st.x - localPlayer.x, st.z - localPlayer.z) < 2.2;
    ref.current.scale.setScalar(near ? 1.35 : 1);
  });
  return <mesh ref={ref} geometry={markerGeo} material={markerMats[kind]} position={[st.x, st.y + 0.85, st.z]} renderOrder={15} />;
}

// ───────────────────────────── door grates ─────────────────────────────
const barGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 8);
function DoorGrates() {
  const doors = useGame((s) => s.game?.doors);
  const locked = Object.keys(doors ?? {});
  return locked.map((roomId) => <RoomGrates key={roomId} room={ROOMS.find((r) => r.id === roomId)} />);
}

function RoomGrates({ room }) {
  const ref = useRef();
  const grates = useMemo(() => {
    const d = roomDoors(room);
    const out = [];
    const inset = WALL_T / 2;
    for (const o of d.N) out.push({ x: room.x + o, z: room.z - room.d / 2 - inset, alongX: true });
    for (const o of d.S) out.push({ x: room.x + o, z: room.z + room.d / 2 + inset, alongX: true });
    for (const o of d.E) out.push({ x: room.x + room.w / 2 + inset, z: room.z + o, alongX: false });
    for (const o of d.W) out.push({ x: room.x - room.w / 2 - inset, z: room.z + o, alongX: false });
    return out;
  }, [room]);
  useFrame((_, dt) => {
    // slam down animation
    if (ref.current && ref.current.position.y > 0) ref.current.position.y = Math.max(0, ref.current.position.y - dt * 14);
  });
  const H = TUNNEL.wallHeight + TUNNEL.width / 2;
  const W = TUNNEL.width;
  return (
    <>
      <group ref={ref} position={[0, 3.5, 0]}>
        {grates.map((g, i) => (
          <group key={i} position={[g.x, 0, g.z]} rotation={[0, g.alongX ? 0 : Math.PI / 2, 0]}>
            {Array.from({ length: 13 }, (_, k) => {
              const x = -W / 2 + 0.12 + (k * (W - 0.24)) / 12;
              const rel = x / (W / 2);
              const h = TUNNEL.wallHeight + Math.sqrt(Math.max(0, 1 - rel * rel)) * (W / 2) - 0.05;
              return <mesh key={k} geometry={barGeo} material={mat.grate} position={[x, h / 2, 0]} scale={[1, h, 1]} castShadow />;
            })}
            {[0.5, 1.4].map((y) => (
              <mesh key={y} material={mat.grate} position={[0, y, 0]}>
                <boxGeometry args={[W, 0.08, 0.08]} />
              </mesh>
            ))}
          </group>
        ))}
      </group>
      <RigidBody type="fixed" colliders={false}>
        {grates.map((g, i) => (
          <CuboidCollider key={i} args={g.alongX ? [W / 2, H / 2, 0.15] : [0.15, H / 2, W / 2]} position={[g.x, H / 2, g.z]} />
        ))}
      </RigidBody>
    </>
  );
}

// ───────────────────────────── flood ─────────────────────────────
function FloodWater() {
  const active = useGame((s) => s.game?.sabotage?.type === 'flood');
  if (!active) return null;
  return ROOMS.map((r) => <FloodPlane key={r.id} room={r} />);
}

function FloodPlane({ room }) {
  const ref = useRef();
  const material = useMemo(() => createWaterMaterial({ x: room.x, z: room.z, w: room.w, d: room.d, flow: [0.2, 0.1] }), [room]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(() => {
    if (!ref.current) return;
    const lvl = sabotageFx.flood;
    ref.current.visible = lvl > 0.04;
    ref.current.position.y = -0.03 + lvl * 0.28;
  });
  return (
    <mesh ref={ref} material={material} position={[room.x, 0, room.z]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
      <planeGeometry args={[room.w, room.d]} />
    </mesh>
  );
}

// ───────────────────────────── splashes ─────────────────────────────
function Splashes() {
  const pool = useRef([]);
  const group = useRef();
  const ringMat = useMemo(() => new THREE.MeshBasicMaterial({ color: '#b9c7a0', transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide }), []);
  const ringGeo = useMemo(() => new THREE.RingGeometry(0.85, 1, 40), []);
  useFrame(() => {
    const now = performance.now();
    while (fxQueue.length) {
      const fx = fxQueue.shift();
      if (fx.type !== 'splash' || !group.current) continue;
      const m = new THREE.Mesh(ringGeo, ringMat.clone());
      m.rotation.x = -Math.PI / 2;
      m.position.set(fx.x, 0.06, fx.z);
      m.userData.at = now;
      group.current.add(m);
      pool.current.push(m);
    }
    pool.current = pool.current.filter((m) => {
      const k = (now - m.userData.at) / 900;
      if (k >= 1) {
        group.current.remove(m);
        m.material.dispose();
        return false;
      }
      m.scale.setScalar(0.3 + k * 0.9);
      m.material.opacity = 0.8 * (1 - k);
      return true;
    });
  });
  return <group ref={group} />;
}
