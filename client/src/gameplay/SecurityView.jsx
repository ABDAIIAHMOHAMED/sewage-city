// Security cameras: while the panel is open, the main canvas renders 4 fixed camera
// views in scissored viewports (cheaper than render-to-texture).
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { CAMERAS } from '@shared/map.js';
import { useGame } from '../store/gameStore.js';
import { lightFx } from '../world/LightPool.jsx';
import { act } from '../net/socket.js';

/** Layout shared with the DOM overlay (CSS pixels). */
export function securityLayout(width, height) {
  const top = Math.min(64, height * 0.12);
  const pad = 8;
  const portrait = height > width * 1.2;
  const cols = portrait ? 1 : 2;
  const rows = portrait ? 4 : 2;
  const cw = (width - pad * (cols + 1)) / cols;
  const ch = (height - top - pad * (rows + 1)) / rows;
  return CAMERAS.map((c, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    return { id: c.id, label: c.label, x: pad + col * (cw + pad), y: top + pad + row * (ch + pad), w: cw, h: ch };
  });
}

export function SecurityView() {
  const open = useGame((s) => s.panel?.type === 'security');
  return open ? <SecurityRenderer /> : null;
}

function SecurityRenderer() {
  const cams = useMemo(
    () =>
      CAMERAS.map((c) => {
        const cam = new THREE.PerspectiveCamera(72, 16 / 9, 0.1, 90);
        // sit just in front of the physical camera prop's lens
        const pos = new THREE.Vector3(...c.pos);
        const dir = new THREE.Vector3(...c.target).sub(pos).normalize();
        cam.position.copy(pos).addScaledVector(dir, 0.45);
        cam.lookAt(...c.target);
        return cam;
      }),
    [],
  );
  useEffect(() => {
    act('cams', { on: true }, { silent: true });
    lightFx.focus = CAMERAS.map((c) => new THREE.Vector3(...c.target));
    return () => {
      lightFx.focus = null;
      act('cams', { on: false }, { silent: true });
    };
  }, []);

  // priority 1 → this replaces R3F's automatic render while mounted
  useFrame(({ gl, scene, size }) => {
    const comms = useGame.getState().game?.sabotage?.type === 'comms';
    gl.setScissorTest(false);
    gl.setClearColor('#000000', 1);
    gl.clear();
    if (comms) return; // static is drawn by the DOM overlay
    gl.setScissorTest(true);
    const layout = securityLayout(size.width, size.height);
    layout.forEach((l, i) => {
      const y = size.height - l.y - l.h; // GL origin is bottom-left
      gl.setViewport(l.x, y, l.w, l.h);
      gl.setScissor(l.x, y, l.w, l.h);
      cams[i].aspect = l.w / l.h;
      cams[i].updateProjectionMatrix();
      gl.render(scene, cams[i]);
    });
    gl.setScissorTest(false);
    gl.setViewport(0, 0, size.width, size.height);
  }, 1);
  return null;
}
