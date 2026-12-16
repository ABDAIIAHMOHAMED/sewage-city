// Scene-wide sabotage effects: blackout, alarm lighting, rising flood water, toxic fog.
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useGame, serverNow, isGhost } from '../store/gameStore.js';
import { lightFx } from '../world/LightPool.jsx';

/** Shared values read by other systems every frame. */
export const sabotageFx = { flood: 0, gas: 0, dark: 0 };

const baseFog = new THREE.Color('#07090a');
const gasFog = new THREE.Color('#1f3a12');

export function SabotageFx({ quality }) {
  const scene = useThree((s) => s.scene);
  useFrame((state, dt) => {
    const gs = useGame.getState();
    const g = gs.game;
    const sab = g?.phase === 'playing' ? g.sabotage : null;
    const mimic = g?.you?.role === 'mimic';
    const spirit = isGhost(gs);
    const k = 1 - Math.exp(-dt * 2.5);

    // Lights Out: crew lose most lighting; Mimics see fine
    const darkTarget = sab?.type === 'lights' && !mimic && !spirit ? 1 : 0;
    sabotageFx.dark += (darkTarget - sabotageFx.dark) * k;

    // Flood: water rises over the sabotage duration
    let floodTarget = 0;
    if (sab?.type === 'flood' && sab.endsAt) {
      const total = 45000;
      floodTarget = Math.min(1, Math.max(0, 1 - (sab.endsAt - serverNow()) / total));
    }
    sabotageFx.flood += (floodTarget - sabotageFx.flood) * k;

    const gasTarget = sab?.type === 'gas' ? 1 : 0;
    sabotageFx.gas += (gasTarget - sabotageFx.gas) * k;

    const critical = sab && (sab.type === 'flood' || sab.type === 'gas');
    lightFx.mult = 1 - sabotageFx.dark * 0.88;
    lightFx.alarm = critical ? 0.5 + 0.5 * Math.sin(state.clock.elapsedTime * 5) : 0;

    if (scene.fog) {
      scene.fog.color.copy(baseFog).lerp(gasFog, sabotageFx.gas);
      scene.fog.density = quality.fogDensity * (1 + sabotageFx.dark * 2.2 + sabotageFx.gas * 1.6);
    }
    if (scene.background?.isColor) scene.background.copy(scene.fog?.color ?? baseFog);
  });
  return null;
}
