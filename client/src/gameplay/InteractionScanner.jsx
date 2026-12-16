// Re-computes available actions ~10×/s and publishes them to the store (only on change).
import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGame } from '../store/gameStore.js';
import { computeActions } from './interactions.js';

export function InteractionScanner() {
  const t = useRef(0);
  const last = useRef('');
  useFrame((_, dt) => {
    t.current -= dt;
    if (t.current > 0) return;
    t.current = 0.1;
    const a = computeActions();
    const key = JSON.stringify(a);
    if (key !== last.current) {
      last.current = key;
      useGame.getState().setActions(a);
    }
  });
  return null;
}
