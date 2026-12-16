// Piping & repair minigames: Pipe Rotation, Splice Wires, Weld the Leak, Pressure Balance, Unclog the Drain.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSvgPoint, useRaf, rand, shuffle } from './common.js';

// ───────────────────────────── Pipe Rotation ─────────────────────────────
const N = 5;
const DIRS = ['N', 'E', 'S', 'W'];
const DELTA = { N: [-1, 0], E: [0, 1], S: [1, 0], W: [0, -1] };
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const rotDir = (d, r) => DIRS[(DIRS.indexOf(d) + r) % 4];
const openings = (tile) => (tile.type === 'straight' ? ['N', 'S'] : tile.type === 'corner' ? ['N', 'E'] : tile.type === 'tee' ? ['N', 'E', 'S'] : []).map((d) => rotDir(d, tile.rot));

function makePipeBoard() {
  for (let attempt = 0; attempt < 50; attempt++) {
    const start = Math.floor(rand(0, N));
    const path = [[start, 0]];
    const seen = new Set([`${start},0`]);
    let [r, c] = [start, 0];
    let ok = true;
    while (c < N - 1 || path.length < 7) {
      const opts = ['E', 'E', 'N', 'S'].filter((d) => {
        const [nr, nc] = [r + DELTA[d][0], c + DELTA[d][1]];
        return nr >= 0 && nr < N && nc >= 0 && nc < N && !seen.has(`${nr},${nc}`);
      });
      if (!opts.length) {
        ok = false;
        break;
      }
      const d = opts[Math.floor(Math.random() * opts.length)];
      [r, c] = [r + DELTA[d][0], c + DELTA[d][1]];
      path.push([r, c]);
      seen.add(`${r},${c}`);
      if (c === N - 1 && path.length >= 7) break;
    }
    if (!ok) continue;
    const grid = Array.from({ length: N }, () => Array.from({ length: N }, () => ({ type: Math.random() < 0.55 ? 'corner' : 'straight', rot: Math.floor(rand(0, 4)) })));
    path.forEach(([pr, pc], i) => {
      const inDir = i === 0 ? 'W' : dirBetween(path[i], path[i - 1]);
      const outDir = i === path.length - 1 ? 'E' : dirBetween(path[i], path[i + 1]);
      const straight = OPP[inDir] === outDir;
      grid[pr][pc] = { type: straight ? 'straight' : 'corner', rot: Math.floor(rand(0, 4)) };
    });
    const board = { grid, inRow: start, outRow: path[path.length - 1][0] };
    if (!flow(board).solved) return board;
  }
  return makePipeBoard();
}
function dirBetween([r, c], [r2, c2]) {
  if (r2 < r) return 'N';
  if (r2 > r) return 'S';
  if (c2 > c) return 'E';
  return 'W';
}
function flow({ grid, inRow, outRow }) {
  const wet = new Set();
  const q = [];
  if (openings(grid[inRow][0]).includes('W')) q.push([inRow, 0]);
  let solved = false;
  while (q.length) {
    const [r, c] = q.shift();
    const key = `${r},${c}`;
    if (wet.has(key)) continue;
    wet.add(key);
    for (const d of openings(grid[r][c])) {
      if (r === outRow && c === N - 1 && d === 'E') solved = true;
      const [nr, nc] = [r + DELTA[d][0], c + DELTA[d][1]];
      if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
      if (openings(grid[nr][nc]).includes(OPP[d])) q.push([nr, nc]);
    }
  }
  return { wet, solved };
}

export function PipesGame({ onDone }) {
  const [board, setBoard] = useState(makePipeBoard);
  const { wet, solved } = useMemo(() => flow(board), [board]);
  useEffect(() => {
    if (!solved) return undefined;
    const t = setTimeout(onDone, 700);
    return () => clearTimeout(t);
  }, [solved, onDone]);
  const S = 60;
  const rotate = (r, c) => {
    if (solved) return;
    setBoard((b) => {
      const grid = b.grid.map((row) => row.map((t) => ({ ...t })));
      grid[r][c].rot = (grid[r][c].rot + 1) % 4;
      return { ...b, grid };
    });
  };
  return (
    <div className="mg">
      <p className="mg-hint">Tap pipes to rotate them. Connect the inflow to the outflow.</p>
      <svg viewBox={`-30 -10 ${N * S + 60} ${N * S + 20}`} className="mg-svg">
        <rect x={-30} y={board.inRow * S + S / 2 - 9} width={30} height={18} fill="#4ab0d8" />
        <rect x={N * S} y={board.outRow * S + S / 2 - 9} width={30} height={18} fill={solved ? '#4ab0d8' : '#3a3f41'} />
        {board.grid.map((row, r) =>
          row.map((t, c) => {
            const isWet = wet.has(`${r},${c}`);
            const color = isWet ? '#4ab0d8' : '#8a6a4a';
            const cx = c * S + S / 2;
            const cy = r * S + S / 2;
            return (
              <g key={`${r}-${c}`} transform={`translate(${cx} ${cy}) rotate(${t.rot * 90})`} onPointerDown={() => rotate(r, c)} style={{ cursor: 'pointer', transition: 'transform 120ms' }}>
                <rect x={-S / 2 + 2} y={-S / 2 + 2} width={S - 4} height={S - 4} rx={6} fill="#1b2022" stroke="#2c3335" />
                {t.type === 'straight' ? (
                  <rect x={-9} y={-S / 2 + 2} width={18} height={S - 4} fill={color} rx={3} />
                ) : (
                  <path d={`M 0 ${-S / 2 + 2} L 0 0 L ${S / 2 - 2} 0`} stroke={color} strokeWidth={18} fill="none" strokeLinejoin="round" />
                )}
                <circle r={11} fill="#2b3134" stroke={color} strokeWidth={3} />
              </g>
            );
          }),
        )}
      </svg>
      {solved && <p className="mg-ok">Flow restored!</p>}
    </div>
  );
}

// ───────────────────────────── Splice Wires ─────────────────────────────
const WIRE_COLORS = ['#e0453a', '#3a7be0', '#e0c43a', '#3ac46d'];

export function WiresGame({ onDone }) {
  const right = useMemo(() => shuffle([0, 1, 2, 3]), []);
  const [links, setLinks] = useState({}); // leftIndex → true
  const [drag, setDrag] = useState(null); // { from, x, y }
  const svg = useRef();
  const pt = useSvgPoint(svg);
  const Y = (i) => 40 + i * 70;
  const tryConnect = (from, p) => {
    const ri = right.findIndex((_, i) => Math.abs(p.y - Y(i)) < 32 && p.x > 220);
    if (ri >= 0 && right[ri] === from) {
      const next = { ...links, [from]: true };
      setLinks(next);
      if (Object.keys(next).length === 4) setTimeout(onDone, 500);
      return true;
    }
    return false;
  };
  return (
    <div className="mg">
      <p className="mg-hint">Drag (or tap then tap) each wire to its matching colour.</p>
      <svg
        ref={svg}
        viewBox="0 0 320 300"
        className="mg-svg"
        onPointerMove={(e) => drag && setDrag({ ...drag, ...pt(e) })}
        onPointerUp={(e) => {
          if (!drag) return;
          const p = pt(e);
          const moved = Math.hypot(p.x - drag.sx, p.y - drag.sy) > 12;
          if (tryConnect(drag.from, p) || moved) setDrag(null);
        }}
        onPointerDown={(e) => {
          // tap-tap mode: second tap on the right side
          if (drag && e.target.dataset.side !== 'L') {
            tryConnect(drag.from, pt(e));
            setDrag(null);
          }
        }}
      >
        <rect x="0" y="0" width="320" height="300" rx="12" fill="#191d1f" />
        {WIRE_COLORS.map((col, i) => (
          <g key={`l${i}`}>
            <rect x="0" y={Y(i) - 8} width="36" height="16" fill={col} />
            {links[i] && <line x1="36" y1={Y(i)} x2="284" y2={Y(right.indexOf(i))} stroke={col} strokeWidth="10" strokeLinecap="round" />}
            <circle
              data-side="L"
              cx="44"
              cy={Y(i)}
              r="16"
              fill={col}
              stroke="#0a0c0d"
              strokeWidth="3"
              style={{ cursor: 'grab' }}
              onPointerDown={(e) => {
                if (links[i]) return;
                e.stopPropagation();
                e.currentTarget.ownerSVGElement.setPointerCapture?.(e.pointerId);
                const p = pt(e);
                setDrag({ from: i, x: p.x, y: p.y, sx: p.x, sy: p.y });
              }}
            />
          </g>
        ))}
        {right.map((ci, i) => (
          <g key={`r${i}`}>
            <rect x="284" y={Y(i) - 8} width="36" height="16" fill={WIRE_COLORS[ci]} />
            <circle cx="276" cy={Y(i)} r="16" fill={WIRE_COLORS[ci]} stroke="#0a0c0d" strokeWidth="3" />
          </g>
        ))}
        {drag && <line x1="44" y1={Y(drag.from)} x2={drag.x} y2={drag.y} stroke={WIRE_COLORS[drag.from]} strokeWidth="10" strokeLinecap="round" pointerEvents="none" />}
      </svg>
    </div>
  );
}

// ───────────────────────────── Weld the Leak ─────────────────────────────
export function WeldGame({ onDone }) {
  const pts = useMemo(() => {
    const out = [];
    let y = rand(60, 140);
    for (let i = 0; i <= 40; i++) {
      y = Math.min(170, Math.max(30, y + rand(-9, 9)));
      out.push({ x: 20 + i * 7, y });
    }
    return out;
  }, []);
  const [covered, setCovered] = useState(() => new Set());
  const [torch, setTorch] = useState(null);
  const svg = useRef();
  const pt = useSvgPoint(svg);
  const down = useRef(false);
  const doneRef = useRef(false);
  const heat = (e) => {
    const p = pt(e);
    setTorch(p);
    if (!down.current) return;
    setCovered((prev) => {
      const next = new Set(prev);
      pts.forEach((q, i) => Math.hypot(q.x - p.x, q.y - p.y) < 15 && next.add(i));
      if (next.size / pts.length > 0.92 && !doneRef.current) {
        doneRef.current = true;
        setTimeout(onDone, 500);
      }
      return next;
    });
  };
  const pct = Math.round((covered.size / pts.length) * 100);
  return (
    <div className="mg">
      <p className="mg-hint">Hold and trace the crack with the torch to seal it. {pct}%</p>
      <svg
        ref={svg}
        viewBox="0 0 320 200"
        className="mg-svg weld"
        onPointerDown={(e) => {
          down.current = true;
          e.currentTarget.setPointerCapture?.(e.pointerId);
          heat(e);
        }}
        onPointerMove={heat}
        onPointerUp={() => (down.current = false)}
        onPointerLeave={() => setTorch(null)}
      >
        <defs>
          <linearGradient id="pipeg" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7d6a55" />
            <stop offset="0.5" stopColor="#a58b6c" />
            <stop offset="1" stopColor="#4a3d30" />
          </linearGradient>
        </defs>
        <rect x="0" y="10" width="320" height="180" rx="14" fill="url(#pipeg)" />
        <polyline points={pts.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="#1a120b" strokeWidth="6" strokeLinejoin="round" />
        {pts.map((p, i) => (covered.has(i) ? <circle key={i} cx={p.x} cy={p.y} r="6" fill="#ffb347" /> : null))}
        {[...Array(6)].map((_, i) => (i % 2 ? null : <circle key={`drip${i}`} cx={pts[i * 7].x} cy={pts[i * 7].y + 10} r="3" fill="#5a7d3a" opacity={covered.has(i * 7) ? 0 : 0.9} />))}
        {torch && (
          <g pointerEvents="none">
            <circle cx={torch.x} cy={torch.y} r="12" fill="#fff6c8" opacity={down.current ? 0.9 : 0.35} />
            {down.current && [...Array(5)].map((_, i) => <circle key={i} cx={torch.x + rand(-22, 22)} cy={torch.y + rand(-22, 22)} r={rand(1, 2.5)} fill="#ffd27a" />)}
          </g>
        )}
      </svg>
    </div>
  );
}

// ───────────────────────────── Pressure Balance ─────────────────────────────
export function PressureGame({ onDone }) {
  const bands = useMemo(() => [0, 1, 2].map(() => rand(0.15, 0.68)), []);
  const [vals, setVals] = useState(() => bands.map((b) => (b > 0.4 ? rand(0, 0.12) : rand(0.88, 1))));
  const [t, setT] = useState(0);
  const okFor = useRef(0);
  const doneRef = useRef(false);
  useRaf((dt, time) => {
    setT(time);
    const shown = vals.map((v, i) => v + Math.sin(time * (2 + i) + i) * 0.025);
    const ok = shown.every((v, i) => v >= bands[i] && v <= bands[i] + 0.18);
    okFor.current = ok ? okFor.current + dt : 0;
    if (okFor.current > 1 && !doneRef.current) {
      doneRef.current = true;
      onDone();
    }
  });
  return (
    <div className="mg">
      <p className="mg-hint">Turn each valve until its needle holds in the green band.</p>
      <div className="gauges">
        {vals.map((v, i) => {
          const shown = Math.min(1, Math.max(0, v + Math.sin(t * (2 + i) + i) * 0.025));
          const a = -120 + shown * 240;
          const b0 = -120 + bands[i] * 240;
          const b1 = -120 + (bands[i] + 0.18) * 240;
          const arc = (deg) => [50 + Math.sin((deg * Math.PI) / 180) * 38, 55 - Math.cos((deg * Math.PI) / 180) * 38];
          const [x0, y0] = arc(b0);
          const [x1, y1] = arc(b1);
          return (
            <div key={i} className="gauge">
              <svg viewBox="0 0 100 80">
                <circle cx="50" cy="55" r="44" fill="#d8d0b0" stroke="#3a3d3c" strokeWidth="5" />
                <path d={`M ${x0} ${y0} A 38 38 0 0 1 ${x1} ${y1}`} stroke="#3fb24f" strokeWidth="8" fill="none" />
                <line x1="50" y1="55" x2={arc(a)[0]} y2={arc(a)[1]} stroke="#b0201a" strokeWidth="3" strokeLinecap="round" />
                <circle cx="50" cy="55" r="4" fill="#222" />
              </svg>
              <input type="range" min="0" max="1" step="0.005" value={v} onChange={(e) => setVals(vals.map((x, j) => (j === i ? +e.target.value : x)))} aria-label={`Valve ${i + 1}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ───────────────────────────── Unclog the Drain ─────────────────────────────
export function UnclogGame({ onDone }) {
  const [p, setP] = useState(0);
  const [push, setPush] = useState(0);
  const doneRef = useRef(false);
  useRaf((dt) => {
    setP((v) => Math.max(0, v - dt * 0.06));
    setPush((v) => Math.max(0, v - dt * 4));
  });
  const plunge = () => {
    setPush(1);
    setP((v) => {
      const n = Math.min(1, v + 0.085);
      if (n >= 1 && !doneRef.current) {
        doneRef.current = true;
        setTimeout(onDone, 400);
      }
      return n;
    });
  };
  return (
    <div className="mg">
      <p className="mg-hint">Pump the plunger fast to break the clog!</p>
      <svg viewBox="0 0 200 220" className="mg-svg narrow" onPointerDown={plunge}>
        <rect x="40" y="120" width="120" height="90" rx="8" fill="#2b2f30" />
        <rect x="48" y={128 + 74 * p} width="104" height={74 * (1 - p)} fill="#4b3a1e" />
        <rect x="48" y="128" width="104" height={74 * p} fill="#2c5a6b" opacity="0.8" />
        <g transform={`translate(0 ${push * 18})`}>
          <rect x="94" y="10" width="12" height="100" rx="4" fill="#8a6a45" />
          <path d="M 70 108 Q 100 90 130 108 L 130 122 L 70 122 Z" fill="#b0201a" />
        </g>
        <text x="100" y="216" textAnchor="middle" fill="#e9e2cf" fontSize="13">
          {Math.round(p * 100)}%
        </text>
      </svg>
    </div>
  );
}
