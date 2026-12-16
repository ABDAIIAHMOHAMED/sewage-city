import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Environment, Lightformer, PerformanceMonitor } from '@react-three/drei';
import { Physics } from '@react-three/rapier';
import { QUALITY } from '@shared/constants.js';
import { World, getWorld } from '../world/World.jsx';
import { LightPool } from '../world/LightPool.jsx';
import { PlayerController } from '../gameplay/PlayerController.jsx';
import { RemotePlayers } from '../gameplay/RemotePlayers.jsx';
import { Bodies } from '../gameplay/Bodies.jsx';
import { WorldMarkers } from '../gameplay/WorldMarkers.jsx';
import { InteractionScanner } from '../gameplay/InteractionScanner.jsx';
import { SecurityView } from '../gameplay/SecurityView.jsx';
import { SabotageFx } from '../gameplay/SabotageFx.jsx';
import { globalUniforms } from '../shaders/materials.js';
import { EnvProbe, LampHalos, PostFx } from './VisualFx.jsx';
import { AudioDirector } from '../audio/AudioDirector.jsx';
import { useGame } from '../store/gameStore.js';

export function GameCanvas() {
  const qualityId = useGame((s) => s.quality);
  const screen = useGame((s) => s.screen);
  const device = useGame((s) => s.device);
  const q = QUALITY[qualityId];
  const [dprCap, setDprCap] = useState(q.dpr[1]);
  useEffect(() => setDprCap(q.dpr[1]), [q]);

  const onPointerDown = useCallback(
    (e) => {
      if (device !== 'desktop' || useGame.getState().screen !== 'game') return;
      if (!document.pointerLockElement) e.target.requestPointerLock?.();
    },
    [device],
  );

  return (
    <Canvas
      key={qualityId}
      className="game-canvas"
      shadows={q.shadowLights > 0 || q.headlampShadow ? 'soft' : false}
      dpr={[q.dpr[0], Math.min(dprCap, window.devicePixelRatio || 1)]}
      gl={{ antialias: q.antialias, powerPreference: 'high-performance', stencil: false }}
      camera={{ fov: device === 'phone' ? 68 : 62, near: 0.05, far: 140, position: [0, 2, 8] }}
      onPointerDown={onPointerDown}
    >
      <PerformanceMonitor onDecline={() => setDprCap((d) => Math.max(q.dpr[0], d * 0.85))} onIncline={() => setDprCap((d) => Math.min(q.dpr[1], d * 1.1))} />
      <color attach="background" args={['#050607']} />
      <fogExp2 attach="fog" args={['#07090a', q.fogDensity]} />
      <SceneSetup />
      {/* Low quality has fewer dynamic lights, so it gets more ambient fill. */}
      <hemisphereLight args={['#5a6a70', '#1d160d', q.id === 'low' ? 0.9 : 0.45]} />
      <Environment resolution={64} frames={1} environmentIntensity={0.45}>
        <color attach="background" args={['#0b0d0e']} />
        <Lightformer form="rect" intensity={3} color="#ffb066" position={[0, 5, -8]} scale={[10, 1.5, 1]} />
        <Lightformer form="rect" intensity={2} color="#ffc98a" position={[-8, 4, 4]} rotation-y={Math.PI / 2} scale={[8, 1, 1]} />
        <Lightformer form="rect" intensity={2} color="#d9efff" position={[8, 4, 2]} rotation-y={-Math.PI / 2} scale={[8, 1, 1]} />
        <Lightformer form="circle" intensity={4} color="#bcd6ff" position={[0, 9, 0]} rotation-x={Math.PI / 2} scale={3} />
      </Environment>
      <Suspense fallback={null}>
        <Physics gravity={[0, 0, 0]} timeStep={1 / 60}>
          <World quality={q} />
          <PlayerController active={screen === 'game'} quality={q} />
          {screen === 'game' && <WorldMarkers />}
        </Physics>
      </Suspense>
      {screen === 'game' && (
        <>
          <RemotePlayers />
          <Bodies />
          <InteractionScanner />
          <SecurityView />
        </>
      )}
      <SabotageFx quality={q} />
      <AudioDirector />
      <LightPool lamps={getWorld().lamps} quality={q} />
      {q.probe && <EnvProbe res={q.probe.res} every={q.probe.every} />}
      {q.halos && <LampHalos lamps={getWorld().lamps} />}
      {q.post && <PostFx quality={q} />}
    </Canvas>
  );
}

/** Renderer settings, shared shader clock and FPS sampling. */
function SceneSetup() {
  const gl = useThree((s) => s.gl);
  const q = useGame((s) => QUALITY[s.quality]);
  const frames = useRef({ n: 0, t: 0 });
  const tune = useRef({ t: 0, frames: 0, done: false });
  useEffect(() => {
    gl.toneMappingExposure = 1.15;
    globalUniforms.uDetail.value = q.bumpDetail;
    tune.current = { t: 0, frames: 0, done: false };
  }, [gl, q]);
  useFrame((state, dt) => {
    globalUniforms.uTime.value = state.clock.elapsedTime;
    const f = frames.current;
    f.n++;
    f.t += dt;
    if (f.t >= 0.5) {
      useGame.getState().setFps(Math.round(f.n / f.t));
      f.n = 0;
      f.t = 0;
    }
    // Auto quality: benchmark seconds 3–8 of gameplay; step down a tier if it can't hold ~32 fps.
    const gs = useGame.getState();
    const tn = tune.current;
    if (gs.qualitySetting !== 'auto' || gs.screen !== 'game' || tn.done || document.hidden) return;
    tn.t += dt;
    if (tn.t < 3) return;
    tn.frames++;
    if (tn.t >= 8) {
      tn.done = true;
      const fps = tn.frames / (tn.t - 3);
      if (fps < 32) gs.autoDowngrade();
    }
  });
  return null;
}
