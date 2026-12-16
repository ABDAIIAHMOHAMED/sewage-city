// A fixed pool of point lights that follows the camera, assigned to the most
// relevant lamps of the city. Keeps the light count (and shader programs) constant.
import { useMemo, useRef, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';

/** Global light modifiers driven by sabotage: mult (blackout), alarm (0..1 red pulse). */
export const lightFx = { mult: 1, alarm: 0, focus: null /* optional Vector3[]: light around these instead of the camera */ };
const ALARM = new THREE.Color('#ff2a18');

function flicker(t, seed) {
  const base = 0.8 + 0.2 * Math.sin(t * 23 + seed) * Math.sin(t * 7.3 + seed * 2);
  const drop = Math.sin(t * 1.3 + seed * 5) > 0.93 ? 0.15 : 1;
  return base * drop;
}

export function LightPool({ lamps, quality }) {
  const camera = useThree((s) => s.camera);
  const lights = useMemo(
    () =>
      Array.from({ length: quality.lights }, (_, i) => {
        const l = new THREE.PointLight('#ffffff', 0, 14, 2);
        if (i < quality.shadowLights) {
          l.castShadow = true;
          l.shadow.mapSize.set(quality.shadowMap, quality.shadowMap);
          l.shadow.bias = -0.003;
          l.shadow.normalBias = 0.04;
          l.shadow.camera.near = 0.15;
          l.shadow.camera.far = 18;
        }
        return l;
      }),
    [quality],
  );
  const slots = useRef(lights.map(() => ({ lamp: null, level: 0 })));
  const timer = useRef(0);
  const tmp = useMemo(() => new THREE.Vector3(), []);

  useEffect(() => {
    slots.current = lights.map(() => ({ lamp: null, level: 0 }));
    return () => lights.forEach((l) => l.dispose());
  }, [lights]);

  useFrame((state, dt) => {
    timer.current -= dt;
    if (timer.current <= 0) {
      timer.current = 0.2;
      const focus = lightFx.focus ?? [camera.position];
      const ranked = [];
      for (const lamp of lamps) {
        tmp.set(lamp.pos[0], lamp.pos[1], lamp.pos[2]);
        let d2 = Infinity;
        for (const f of focus) d2 = Math.min(d2, tmp.distanceToSquared(f));
        if (d2 > 40 * 40) continue;
        ranked.push({ lamp, score: lamp.intensity / (d2 + 6) });
      }
      ranked.sort((a, b) => b.score - a.score);
      const wanted = ranked.slice(0, lights.length).map((r) => r.lamp);
      const s = slots.current;
      // shadow slots always take the strongest lamps
      for (let i = 0; i < quality.shadowLights && i < s.length; i++) {
        if (wanted[i] && s[i].lamp !== wanted[i]) {
          s[i].lamp = wanted[i];
          s[i].level = 0;
        }
      }
      const rest = new Set(wanted.slice(quality.shadowLights));
      for (let i = quality.shadowLights; i < s.length; i++) if (s[i].lamp && rest.has(s[i].lamp)) rest.delete(s[i].lamp);
      else s[i].lamp = null;
      const free = [...rest];
      for (let i = quality.shadowLights; i < s.length; i++) {
        if (!s[i].lamp && free.length) {
          s[i].lamp = free.shift();
          s[i].level = 0;
        }
      }
    }

    const t = state.clock.elapsedTime;
    slots.current.forEach((slot, i) => {
      const l = lights[i];
      // Lights stay visible even when idle: changing the visible light count recompiles shaders.
      if (!slot.lamp) {
        l.intensity = 0;
        return;
      }
      slot.level = Math.min(1, slot.level + dt * 3);
      const lamp = slot.lamp;
      if (l.userData.lamp !== lamp) {
        l.userData.lamp = lamp;
        l.position.set(lamp.pos[0], lamp.pos[1], lamp.pos[2]);
        l.userData.base = new THREE.Color(lamp.color);
        l.distance = lamp.distance;
        l.userData.seed = lamp.pos[0] * 1.3 + lamp.pos[2] * 0.7;
      }
      l.color.copy(l.userData.base).lerp(ALARM, lightFx.alarm * 0.75);
      const f = lamp.flicker || lightFx.mult < 0.9 ? flicker(t, l.userData.seed) : 1;
      l.intensity = lamp.intensity * slot.level * f * lightFx.mult * (1 + lightFx.alarm * 0.3);
    });
  });

  return lights.map((l) => <primitive key={l.uuid} object={l} />);
}
