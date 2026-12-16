// Drives the procedural audio from the game state each frame.
import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { updateListener, tickDrips, setWaterProximity, setAlarm, setTension, setVolumes, play, audioReady } from './audio.js';
import { useGame } from '../store/gameStore.js';
import { localPlayer } from '../gameplay/localPlayer.js';
import { getWorld } from '../world/World.jsx';
import { SABOTAGES } from '@shared/stations.js';
import { updateVoice } from '../net/voice.js';

/** Distance from a point to the nearest water surface rectangle. */
function waterDistance(x, z) {
  let best = Infinity;
  for (const w of getWorld().waters) {
    const dx = Math.max(0, Math.abs(x - w.x) - w.w / 2);
    const dz = Math.max(0, Math.abs(z - w.z) - w.d / 2);
    best = Math.min(best, Math.hypot(dx, dz));
  }
  return best;
}

export function AudioDirector() {
  const step = useRef({ dist: 0, lx: 0, lz: 0, timer: 0 });
  useEffect(() => {
    setVolumes(useGame.getState().prefs.volume);
    return useGame.subscribe((s, prev) => {
      if (s.prefs.volume !== prev.prefs.volume) setVolumes(s.prefs.volume);
    });
  }, []);

  useFrame(({ camera }, dt) => {
    if (!audioReady()) return;
    updateListener(camera);
    updateVoice();
    const gs = useGame.getState();
    const g = gs.game;
    tickDrips(dt, localPlayer);

    const s = step.current;
    s.timer -= dt;
    if (s.timer <= 0) {
      s.timer = 0.25;
      setWaterProximity(Math.max(0, 1 - waterDistance(localPlayer.x, localPlayer.z) / 10));
      const sab = g?.phase === 'playing' ? g.sabotage : null;
      const critical = !!sab && SABOTAGES[sab.type].critical;
      setAlarm(critical);
      setTension(critical || g?.phase === 'meeting' ? 1 : 0);
    }

    // local footsteps (spirits are silent)
    const spirit = g && g.phase !== 'lobby' && g.phase !== 'ended' && (!g.you.alive || g.you.spectator);
    const moved = Math.hypot(localPlayer.x - s.lx, localPlayer.z - s.lz);
    s.lx = localPlayer.x;
    s.lz = localPlayer.z;
    if (gs.screen === 'game' && !spirit && localPlayer.grounded && moved < 1) {
      s.dist += moved;
      const stride = localPlayer.speed > 4.5 ? 0.95 : 0.72;
      if (s.dist > stride) {
        s.dist = 0;
        play('footstep', { x: localPlayer.x, y: 0.1, z: localPlayer.z, wet: waterDistance(localPlayer.x, localPlayer.z) < 2 });
      }
    }
  });
  return null;
}
