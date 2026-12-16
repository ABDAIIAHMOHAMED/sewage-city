// Phase 6 visual layer: live reflection probe, lamp halos (fake volumetrics), post-processing.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, Bloom, Vignette, ToneMapping, N8AO, SMAA } from '@react-three/postprocessing';
import { ToneMappingMode } from 'postprocessing';
import * as THREE from 'three';
import { useGame } from '../store/gameStore.js';
import { lightFx } from '../world/LightPool.jsx';

/** Objects hidden while the probe captures the surroundings (e.g. the local player). */
export const probeHidden = new Set();

/**
 * Live reflections: a cube camera follows the view and periodically re-captures the
 * sewer. Used as scene.environment, so wet floors, water, shells and metal reflect
 * the actual lamps and walls around you (Three re-filters it with PMREM automatically).
 */
export function EnvProbe({ res, every }) {
  const scene = useThree((s) => s.scene);
  const gl = useThree((s) => s.gl);
  const { rt, cam } = useMemo(() => {
    const target = new THREE.WebGLCubeRenderTarget(res, { type: THREE.HalfFloatType, generateMipmaps: false });
    return { rt: target, cam: new THREE.CubeCamera(0.1, 45, target) };
  }, [res]);
  const frame = useRef(0);
  useEffect(
    () => () => {
      if (scene.environment === rt.texture) scene.environment = null;
      rt.dispose();
    },
    [rt, scene],
  );
  useFrame(({ camera }) => {
    if (useGame.getState().panel?.type === 'security') return;
    if (frame.current++ % every !== 0) return;
    cam.position.set(camera.position.x, Math.max(1.0, Math.min(camera.position.y, 3)), camera.position.z);
    const hidden = [...probeHidden].filter((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    cam.update(gl, scene);
    hidden.forEach((o) => (o.visible = true));
    scene.environment = rt.texture;
  });
  return null;
}

/** Soft additive glow around every lamp bulb: cheap fake volumetric light in the damp air. */
export function LampHalos({ lamps }) {
  const mesh = useRef();
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uMult: { value: 1 }, uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute float aSize;
          varying vec2 vUv;
          varying vec3 vColor;
          varying float vFade;
          void main() {
            vUv = uv;
            vColor = instanceColor;
            vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
            vec4 mv = viewMatrix * vec4(center, 1.0);
            float dist = -mv.z;
            vFade = smoothstep(0.6, 2.5, dist) * (1.0 - smoothstep(26.0, 40.0, dist));
            mv.xy += position.xy * aSize;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uMult;
          varying vec2 vUv;
          varying vec3 vColor;
          varying float vFade;
          void main() {
            float r = length(vUv - 0.5) * 2.0;
            float a = pow(max(0.0, 1.0 - r), 2.2) * 0.32 * vFade * uMult;
            gl_FragColor = vec4(vColor * a, a);
          }`,
      }),
    [],
  );
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('aSize', new THREE.InstancedBufferAttribute(new Float32Array(lamps.map((l) => 0.9 + Math.sqrt(l.intensity) * 0.38)), 1));
    return g;
  }, [lamps]);
  useEffect(() => {
    const m = mesh.current;
    const tmp = new THREE.Object3D();
    const c = new THREE.Color();
    lamps.forEach((l, i) => {
      tmp.position.set(...l.pos);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
      m.setColorAt(i, c.set(l.color));
    });
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor.needsUpdate = true;
  }, [lamps]);
  useFrame(() => {
    mat.uniforms.uMult.value = lightFx.mult;
  });
  return <instancedMesh ref={mesh} args={[geo, mat, lamps.length]} frustumCulled={false} renderOrder={12} />;
}

/** Bloom on hot emissives, ambient occlusion (High), vignette, ACES tone mapping, SMAA. */
export function PostFx({ quality }) {
  const securityOpen = useGame((s) => s.panel?.type === 'security');
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    // the composer's ToneMapping effect replaces the renderer's
    const prev = gl.toneMapping;
    gl.toneMapping = THREE.NoToneMapping;
    return () => {
      gl.toneMapping = prev;
    };
  }, [gl]);
  const effects = [
    quality.ao && <N8AO key="ao" aoRadius={0.8} intensity={1.6} distanceFalloff={0.6} quality="performance" halfRes />,
    <Bloom key="bloom" mipmapBlur intensity={0.75} luminanceThreshold={0.85} luminanceSmoothing={0.2} radius={0.7} />,
    <Vignette key="vig" offset={0.32} darkness={0.62} />,
    <ToneMapping key="tone" mode={ToneMappingMode.ACES_FILMIC} />,
    quality.antialias && <SMAA key="smaa" />,
  ].filter(Boolean);
  return (
    <EffectComposer enabled={!securityOpen} multisampling={0} disableNormalPass={!quality.ao}>
      {effects}
    </EffectComposer>
  );
}
