// Cracked shells: eliminated turtles lying on their backs in a pool of sludge.
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Turtle } from '../characters/Turtle.jsx';
import { useGame } from '../store/gameStore.js';
import { localPlayer } from './localPlayer.js';
import { visionRadius } from './vision.js';

export function Bodies() {
  const bodies = useGame((s) => s.game?.bodies);
  return (bodies ?? []).map((b) => <Body key={b.id} body={b} />);
}

const still = { current: { speed: 0, grounded: true, vy: 0 } };

function Body({ body }) {
  const ref = useRef();
  useFrame(() => {
    if (!ref.current) return;
    ref.current.visible = Math.hypot(body.x - localPlayer.x, body.z - localPlayer.z) <= visionRadius() + 1;
  });
  return (
    <group ref={ref} position={[body.x, 0, body.z]} rotation={[0, body.yaw ?? 0, 0]}>
      <group position={[0, 0.36, 0]} rotation={[-Math.PI / 2, 0, 0.15]}>
        <Turtle skinId={body.skin} stateRef={still} dead />
      </group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, -0.6]}>
        <circleGeometry args={[0.95, 32]} />
        <meshStandardMaterial color="#1c2410" roughness={0.08} metalness={0} transparent opacity={0.85} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
