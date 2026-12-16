import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RigidBody, CuboidCollider } from '@react-three/rapier';
import { sabotageFx } from '../gameplay/SabotageFx.jsx';
import { Sparkles } from '@react-three/drei';
import * as THREE from 'three';
import { buildWorld } from './buildWorld.js';
import { createWorldMaterials, createWaterMaterial } from '../shaders/materials.js';

// The city is deterministic: build it once per page load.
let cached = null;
export function getWorld() {
  if (!cached) {
    cached = buildWorld();
    if (import.meta.env.DEV) window.__sewer = Object.assign(window.__sewer ?? {}, { world: cached });
  }
  return cached;
}

const NO_SHADOW = new Set(['glow', 'screen', 'sky', 'dark', 'grate', 'fixture']);

export function World({ quality }) {
  const world = getWorld();
  const mats = useMemo(() => {
    const m = createWorldMaterials(quality);
    m.fixture = m.paint; // lamp fixtures: same look, but never cast shadows
    return m;
  }, [quality]);
  const shadows = quality.shadowLights > 0;
  useEffect(() => () => new Set(Object.values(mats)).forEach((m) => m.dispose()), [mats]);

  return (
    <>
      {Object.entries(world.cells).map(([id, cell]) => (
        <WorldCell key={id} cell={cell} mats={mats} shadows={shadows} viewDistance={quality.viewDistance} />
      ))}
      {world.waters.map((w, i) => (
        <WaterSurface key={i} w={w} />
      ))}
      {world.shafts.map((s, i) => (
        <LightShaft key={i} shaft={s} quality={quality} />
      ))}
      <RigidBody type="fixed" colliders={false}>
        {world.colliders.map((c, i) => (
          <CuboidCollider key={i} args={c.h} position={c.p} />
        ))}
      </RigidBody>
    </>
  );
}

/**
 * One room or tunnel. Hidden when it is fully swallowed by fog (distance culling, a cheap
 * stand-in for portal culling); only nearby cells cast shadows.
 */
function WorldCell({ cell, mats, shadows, viewDistance }) {
  const group = useRef();
  const timer = useRef(Math.random() * 0.25);
  useFrame(({ camera }, dt) => {
    timer.current -= dt;
    if (timer.current > 0 || !group.current) return;
    timer.current = 0.25;
    const d = cell.box.distanceToPoint(camera.position);
    group.current.visible = d < viewDistance;
    const cast = shadows && d < 16;
    for (const m of group.current.children) m.castShadow = cast && !NO_SHADOW.has(m.userData.key);
  });
  return (
    <group ref={group}>
      {Object.entries(cell.geometries).map(([key, geo]) => (
        <mesh key={key} userData={{ key }} geometry={geo} material={mats[key]} castShadow={shadows && !NO_SHADOW.has(key)} receiveShadow={!NO_SHADOW.has(key)} matrixAutoUpdate={false} />
      ))}
    </group>
  );
}

function WaterSurface({ w }) {
  const mat = useMemo(() => createWaterMaterial(w), [w]);
  const geo = useMemo(() => new THREE.PlaneGeometry(w.w, w.d), [w]);
  useEffect(
    () => () => {
      mat.dispose();
      geo.dispose();
    },
    [mat, geo],
  );
  const ref = useRef();
  useFrame(() => {
    // flood sabotage: channels swell up to the walkways
    if (ref.current) ref.current.position.y = w.y + sabotageFx.flood * Math.max(0, 0.25 - w.y);
  });
  return <mesh ref={ref} geometry={geo} material={mat} position={[w.x, w.y, w.z]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow />;
}

const beamVertex = /* glsl */ `
varying vec3 vN; varying vec3 vV; varying float vH;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  vH = uv.y;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const beamFragment = /* glsl */ `
uniform float uTime; uniform vec3 uColor;
varying vec3 vN; varying vec3 vV; varying float vH;
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
void main() {
  float facing = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
  float fadeY = smoothstep(0.0, 0.35, vH) * (0.55 + 0.45 * vH);
  float flick = 0.9 + 0.1 * sin(uTime * 0.7 + vH * 6.0);
  float a = facing * fadeY * 0.16 * flick;
  gl_FragColor = vec4(uColor * a, a);
}`;

function LightShaft({ shaft, quality }) {
  const height = shaft.top - shaft.bottom;
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color('#bcd6ff') } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );
  const geo = useMemo(() => new THREE.CylinderGeometry(shaft.radius * 0.9, shaft.radius * 1.5, height, 32, 1, true), [shaft, height]);
  return (
    <group position={[shaft.x, shaft.bottom + height / 2, shaft.z]}>
      <mesh geometry={geo} material={mat} renderOrder={10} />
      {quality.id !== 'low' && <Sparkles count={70} scale={[shaft.radius * 2.2, height, shaft.radius * 2.2]} size={1.6} speed={0.15} opacity={0.6} color="#dce8ff" noise={0.4} />}
    </group>
  );
}
