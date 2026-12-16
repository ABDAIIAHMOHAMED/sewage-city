// Sabotage repair minigames: breaker panel, comms relay, flood valves (two players), gas scrubber keypad.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRaf, rand } from './common.js';
import { useGame } from '../../store/gameStore.js';
import { act } from '../../net/socket.js';

export function FixLightsGame({ onDone }) {
  const [sw, setSw] = useState(() => {
    const s = [0, 1, 2, 3, 4].map(() => Math.random() > 0.5);
    if (s.every(Boolean)) s[Math.floor(rand(0, 5))] = false;
    return s;
  });
  const doneRef = useRef(false);
  useEffect(() => {
    if (sw.every(Boolean) && !doneRef.current) {
      doneRef.current = true;
      setTimeout(onDone, 350);
    }
  }, [sw, onDone]);
  return (
    <div className="mg">
      <p className="mg-hint">Flip every breaker up to restore the lights.</p>
      <div className="breakers">
        {sw.map((on, i) => (
          <button key={i} className={`switch ${on ? 'on' : ''}`} onClick={() => setSw(sw.map((x, j) => (j === i ? !x : x)))} aria-label={`Breaker ${i + 1}`}>
            <i />
          </button>
        ))}
      </div>
    </div>
  );
}

export function FixCommsGame({ onDone }) {
  const target = useMemo(() => rand(0.15, 0.85), []);
  const [v, setV] = useState(() => (target > 0.5 ? 0.05 : 0.95));
  const [t, setT] = useState(0);
  const lock = useRef(0);
  const doneRef = useRef(false);
  useRaf((dt, time) => {
    setT(time);
    lock.current = Math.abs(v - target) < 0.035 ? lock.current + dt : 0;
    if (lock.current > 0.8 && !doneRef.current) {
      doneRef.current = true;
      onDone();
    }
  });
  const wave = (freq, amp, phase) =>
    Array.from({ length: 81 }, (_, i) => {
      const x = i * 4;
      return `${x},${60 + Math.sin(i * 0.25 * freq + phase) * amp}`;
    }).join(' ');
  const noise = Math.abs(v - target);
  return (
    <div className="mg">
      <p className="mg-hint">Tune the relay until the signal matches the reference wave.</p>
      <svg viewBox="0 0 320 120" className="mg-svg wave">
        <rect width="320" height="120" rx="10" fill="#0d1a12" />
        <polyline points={wave(1 + target * 3, 30, t * 3)} fill="none" stroke="#3fb24f" strokeWidth="2" opacity="0.6" />
        <polyline points={wave(1 + v * 3, 30 - noise * 20, t * 3 + noise * 9)} fill="none" stroke={noise < 0.035 ? '#7dff9a' : '#ffcf40'} strokeWidth="3" />
      </svg>
      <input type="range" min="0" max="1" step="0.002" value={v} onChange={(e) => setV(+e.target.value)} aria-label="Frequency dial" className="wide-range" />
    </div>
  );
}

export function FixFloodGame({ station }) {
  const sab = useGame((s) => s.game?.sabotage);
  const [holding, setHolding] = useState(false);
  const holdingRef = useRef(false);
  const set = (on) => {
    if (holdingRef.current === on) return;
    holdingRef.current = on;
    setHolding(on);
    act('fixHold', { station, on }, { silent: !on });
  };
  useEffect(() => () => holdingRef.current && act('fixHold', { station, on: false }, { silent: true }), [station]);
  const other = station === 'pump-valve-a' ? 'pump-valve-b' : 'pump-valve-a';
  const otherHeld = (sab?.holders?.[other] ?? 0) > 0;
  return (
    <div className="mg">
      <p className="mg-hint">Hold this valve shut. Someone must hold the other valve at the same time!</p>
      <div className="valve-status">
        <span className={holding ? 'ok' : ''}>This valve: {holding ? 'HELD' : 'open'}</span>
        <span className={otherHeld ? 'ok' : ''}>Other valve: {otherHeld ? 'HELD' : 'open'}</span>
      </div>
      <button
        className={`valve-wheel ${holding ? 'on' : ''}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          set(true);
        }}
        onPointerUp={() => set(false)}
        onPointerCancel={() => set(false)}
        aria-label="Hold valve"
      >
        <span>{holding ? 'HOLDING' : 'HOLD'}</span>
      </button>
    </div>
  );
}

export function FixGasGame({ station }) {
  const code = useGame((s) => s.game?.sabotage?.codes?.[station] ?? '????');
  const fixed = useGame((s) => !!s.game?.sabotage?.fixed?.[station]);
  const [entry, setEntry] = useState('');
  const [err, setErr] = useState(false);
  const press = async (k) => {
    if (fixed) return;
    if (k === 'C') return setEntry('');
    if (k === 'OK') {
      const r = await act('fix', { station, code: entry }, { silent: true });
      if (!r.ok) {
        setErr(true);
        setEntry('');
        setTimeout(() => setErr(false), 500);
      }
      return;
    }
    if (entry.length < 4) setEntry(entry + k);
  };
  return (
    <div className="mg">
      <p className="mg-hint">{fixed ? 'This scrubber is running. Is the other one fixed?' : 'Enter the reset code from the maintenance tag.'}</p>
      <div className="keypad-row">
        <div className="tag">
          <small>RESET CODE</small>
          <b>{code}</b>
        </div>
        <div className={`keypad ${err ? 'err' : ''}`}>
          <div className="keypad-screen">{fixed ? 'OK' : entry.padEnd(4, '•')}</div>
          {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'].map((k) => (
            <button key={k} onClick={() => press(k)} disabled={fixed}>
              {k}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
