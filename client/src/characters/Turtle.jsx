// <Turtle skinId stateRef headlamp ghost dead /> — the single character interface used by gameplay.
// A future rigged GLB model can implement the same props without touching gameplay code.
import { forwardRef, useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { skinById, PLAYER } from '@shared/constants.js';
import { createTurtle } from './turtleModel.js';
import { TurtleAnimator } from './turtleAnimator.js';
import { getGhostMaterial } from '../shaders/materials.js';

let beamGeo = null;
function getBeamGeometry() {
  if (beamGeo) return beamGeo;
  // cone with its apex at the lens, opening forward (+z) and slightly down
  const L = 3.4;
  beamGeo = new THREE.CylinderGeometry(0.02, 0.85, L, 24, 1, true);
  beamGeo.translate(0, -L / 2, 0);
  beamGeo.rotateX(-Math.PI / 2 + 0.33);
  return beamGeo;
}
const beamMats = new Map();
function getBeamMaterial(skin) {
  if (beamMats.has(skin.id)) return beamMats.get(skin.id);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(skin.lamp) } },
    vertexShader: /* glsl */ `
      varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        vAlong = uv.y;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vN = normalize(mat3(modelMatrix) * normal);
        vV = normalize(cameraPosition - wp.xyz);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; varying float vAlong; varying vec3 vN; varying vec3 vV;
      void main() {
        float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.4);
        float a = pow(vAlong, 2.0) * edge * 0.075;
        gl_FragColor = vec4(uColor * a, a);
      }`,
  });
  beamMats.set(skin.id, m);
  return m;
}

export const Turtle = forwardRef(function Turtle({ skinId, stateRef, headlamp = false, headlampShadow = false, ghost = false, dead = false, beam = false }, ref) {
  const skin = skinById(skinId);
  const rig = useMemo(() => createTurtle(skin, { cracked: dead }), [skin, dead]);
  const animator = useMemo(() => new TurtleAnimator(rig, { walkSpeed: PLAYER.walkSpeed, runSpeed: PLAYER.runSpeed }), [rig]);

  useEffect(() => () => rig.dispose(), [rig]);

  // spirit look: swap every material for the translucent ghost material
  useEffect(() => {
    const ghostMat = getGhostMaterial(skin);
    rig.group.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.userData.baseMaterial) o.userData.baseMaterial = o.material;
      o.material = ghost ? ghostMat : o.userData.baseMaterial;
      o.castShadow = !ghost;
      o.renderOrder = ghost ? 5 : 0;
    });
  }, [rig, ghost, skin]);

  useEffect(() => {
    if (!headlamp) return undefined;
    const light = new THREE.SpotLight(skin.lamp, 9, 20, 0.55, 0.65, 1.6);
    light.position.set(0, 0, 0.03);
    const target = new THREE.Object3D();
    target.position.set(0, -0.35, 1);
    light.target = target;
    if (headlampShadow) {
      light.castShadow = true;
      light.shadow.mapSize.set(1024, 1024);
      light.shadow.bias = -0.0004;
      light.shadow.normalBias = 0.02;
      light.shadow.camera.near = 0.15;
      light.shadow.camera.far = 20;
    }
    rig.headlampAnchor.add(light, target);
    return () => {
      rig.headlampAnchor.remove(light, target);
      light.dispose();
    };
  }, [rig, headlamp, headlampShadow, skin.lamp]);

  // visible head-lamp beam in the damp air (every living turtle; no real light needed)
  useEffect(() => {
    if (!beam || ghost || dead) return undefined;
    const cone = new THREE.Mesh(getBeamGeometry(), getBeamMaterial(skin));
    cone.renderOrder = 11;
    rig.headlampAnchor.add(cone);
    return () => rig.headlampAnchor.remove(cone);
  }, [rig, beam, ghost, dead, skin]);

  useFrame((_, dt) => {
    const st = stateRef?.current ?? {};
    animator.update(Math.min(dt, 0.05), dead ? { ...st, dead: true } : st);
  });

  return <primitive ref={ref} object={rig.group} />;
});
