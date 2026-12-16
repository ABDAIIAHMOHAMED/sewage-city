// Other turtles: interpolated from server snapshots, with name tags.
import { useEffect, useMemo, useRef, useState } from 'react';
import { skinById } from '@shared/constants.js';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { Turtle } from '../characters/Turtle.jsx';
import { BlobShadow } from './PlayerController.jsx';
import { sampleRemote } from '../net/snapshots.js';
import { useGame } from '../store/gameStore.js';
import { localPlayer } from './localPlayer.js';
import { visionRadius } from './vision.js';
import { play } from '../audio/audio.js';

export function RemotePlayers() {
  const myId = useGame((s) => s.myId);
  const players = useGame((s) => s.game?.players);
  const youMimic = useGame((s) => s.game?.you?.role === 'mimic');
  const colorblind = useGame((s) => s.prefs.colorblind);
  const list = useMemo(() => (players ?? []).filter((p) => p.id !== myId && !p.left), [players, myId]);
  return list.map((p) => <RemoteTurtle key={p.id} player={p} players={players} red={youMimic && p.role === 'mimic'} colorblind={colorblind} />);
}

function RemoteTurtle({ player, players, red, colorblind }) {
  const group = useRef();
  const scan = useRef();
  const anim = useRef({ speed: 0, grounded: true, vy: 0 });
  const sample = useRef({});
  const steps = useRef({ x: 0, z: 0, d: 0 });
  // Shapeshifters: the server tells us whose appearance to show
  const [disguiseAs, setDisguiseAs] = useState(0);
  const look = (disguiseAs && players.find((p) => p.id === disguiseAs)) || player;
  const label = colorblind ? `${skinById(look.skin).name[0]} · ${look.name}` : look.name;
  const tag = useMemo(() => makeNameTag(label, red ? '#ff6a5a' : '#f2ead6'), [label, red]);
  useEffect(() => () => tag.material.map.dispose(), [tag]);
  const beams = useGame((s) => s.quality !== 'low');
  const ghostFlag = useGame((s) => {
    // the server only sends dead turtles to spirits; their flag tells us they are spirits
    const g = s.game;
    return !!g && g.phase !== 'lobby' && g.phase !== 'ended' && (!player.alive || player.spectator);
  });

  useFrame((state) => {
    const g = group.current;
    if (!g) return;
    const s = sampleRemote(player.id, sample.current);
    if (!s) {
      g.visible = false;
      return;
    }
    if ((s.disguise || 0) !== disguiseAs) setDisguiseAs(s.disguise || 0);
    const dist = Math.hypot(s.x - localPlayer.x, s.z - localPlayer.z);
    g.visible = dist <= visionRadius();
    // positional footsteps for nearby living turtles
    const st = steps.current;
    const moved = Math.hypot(s.x - st.x, s.z - st.z);
    st.x = s.x;
    st.z = s.z;
    if (g.visible && !(s.flags & 1) && s.grounded && moved < 1 && dist < 16) {
      st.d += moved;
      if (st.d > (s.speed > 4.5 ? 0.95 : 0.72)) {
        st.d = 0;
        play('footstep', { x: s.x, y: 0.1, z: s.z });
      }
    }
    g.position.set(s.x, s.y, s.z);
    g.rotation.y = s.yaw;
    anim.current.speed = s.speed;
    anim.current.grounded = s.grounded;
    tag.material.opacity = dist < 18 ? 1 : Math.max(0, 1 - (dist - 18) / 6);
    if (scan.current) {
      scan.current.visible = !!(s.flags & 2);
      const k = (state.clock.elapsedTime * 1.2) % 1;
      scan.current.position.y = 0.1 + k * 1.7;
      scan.current.material.opacity = 0.65 * (1 - Math.abs(k - 0.5) * 1.6);
    }
  });

  return (
    <group ref={group} visible={false}>
      <Turtle key={look.skin} skinId={look.skin} stateRef={anim} ghost={ghostFlag} beam={beams} />
      {!ghostFlag && <BlobShadow />}
      <primitive object={tag} position={[0, 2.15, 0]} />
      <mesh ref={scan} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.42, 0.5, 40]} />
        <meshBasicMaterial color="#6dff9c" transparent opacity={0.6} depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

/** Canvas-texture sprite: works offline (no font downloads). */
export function makeNameTag(text, color = '#f2ead6') {
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  const font = '600 44px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
  g.font = font;
  const w = Math.ceil(g.measureText(text).width) + 40;
  c.width = w;
  c.height = 72;
  g.font = font;
  g.fillStyle = 'rgba(8,10,11,0.55)';
  const r = 30;
  g.beginPath();
  g.roundRect(0, 6, w, 60, r);
  g.fill();
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, w / 2, 38);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: true, fog: false });
  const sprite = new THREE.Sprite(mat);
  const h = 0.26;
  sprite.scale.set((h * w) / 72, h, 1);
  sprite.renderOrder = 20;
  return sprite;
}
