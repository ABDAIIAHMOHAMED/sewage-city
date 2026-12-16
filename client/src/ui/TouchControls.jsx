// Touch layer for phones/tablets: floating joystick (left half) and drag-to-look (right half).
// Action buttons live in the HUD (shared with desktop).
import { useEffect, useRef, useState } from 'react';
import { input, SENSITIVITY } from '../input/input.js';
import { useGame } from '../store/gameStore.js';

const RADIUS = 56;

export function TouchControls() {
  const [stick, setStick] = useState(null); // { ox, oy, kx, ky }
  const stickId = useRef(null);
  const lookId = useRef(null);
  const lastLook = useRef({ x: 0, y: 0 });
  const hidden = useGame((s) => !!s.panel || s.game?.phase === 'meeting');

  // a panel or meeting opened mid-gesture: release the stick
  useEffect(() => {
    if (!hidden) return;
    stickId.current = null;
    lookId.current = null;
    input.joy.active = false;
    input.joy.x = 0;
    input.joy.y = 0;
    setStick(null);
  }, [hidden]);

  if (hidden) return null;

  const onDown = (e) => {
    const lefty = useGame.getState().prefs.touch.leftHanded;
    const leftSide = lefty ? e.clientX > window.innerWidth * 0.55 : e.clientX < window.innerWidth * 0.45;
    if (leftSide && stickId.current === null) {
      stickId.current = e.pointerId;
      setStick({ ox: e.clientX, oy: e.clientY, kx: 0, ky: 0 });
      input.joy.active = true;
      input.joy.x = 0;
      input.joy.y = 0;
    } else if (!leftSide && lookId.current === null) {
      lookId.current = e.pointerId;
      lastLook.current = { x: e.clientX, y: e.clientY };
    } else return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onMove = (e) => {
    if (e.pointerId === stickId.current && stick) {
      let dx = e.clientX - stick.ox;
      let dy = e.clientY - stick.oy;
      const len = Math.hypot(dx, dy);
      if (len > RADIUS) {
        dx = (dx / len) * RADIUS;
        dy = (dy / len) * RADIUS;
      }
      input.joy.x = dx / RADIUS;
      input.joy.y = -dy / RADIUS;
      setStick((s) => s && { ...s, kx: dx, ky: dy });
    } else if (e.pointerId === lookId.current) {
      input.lookX += (e.clientX - lastLook.current.x) * SENSITIVITY.touch;
      input.lookY += (e.clientY - lastLook.current.y) * SENSITIVITY.touch;
      lastLook.current = { x: e.clientX, y: e.clientY };
    }
  };

  const onUp = (e) => {
    if (e.pointerId === stickId.current) {
      stickId.current = null;
      input.joy.active = false;
      input.joy.x = 0;
      input.joy.y = 0;
      setStick(null);
    }
    if (e.pointerId === lookId.current) lookId.current = null;
  };

  const running = stick && Math.hypot(stick.kx, stick.ky) / RADIUS > 0.9;

  return (
    <div className="touch-layer" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
      {stick ? (
        <div className="stick" style={{ left: stick.ox, top: stick.oy }}>
          <div className={`stick-knob ${running ? 'run' : ''}`} style={{ transform: `translate(${stick.kx}px, ${stick.ky}px)` }} />
        </div>
      ) : (
        <div className="stick-ghost">
          <span>Move</span>
        </div>
      )}
      {running && <div className="run-badge">RUN</div>}
    </div>
  );
}
