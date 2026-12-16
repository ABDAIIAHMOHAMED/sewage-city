// Plant & maintenance minigames: Swap Filter, Water Sample (fill + analyze), Reroute Power,
// Calibrate Pump, Clear Rat Nest, Scrub Algae, Inspect Pipe (visual).
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRaf, rand } from './common.js';
import { useGame, serverNow } from '../../store/gameStore.js';
import { act } from '../../net/socket.js';

// ───────────────────────────── Swap Filter ─────────────────────────────
export function FilterGame({ onDone }) {
  const [stage, setStage] = useState('remove'); // remove → insert → done
  const [drag, setDrag] = useState(null); // { item, x, y }
  const box = useRef();
  const slot = useRef();
  const bin = useRef();
  const rack = useRef();
  const inside = (ref, e) => {
    const r = ref.current?.getBoundingClientRect();
    return r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  };
  const start = (item) => (e) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const r = box.current.getBoundingClientRect();
    setDrag({ item, x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const move = (e) => {
    if (!drag) return;
    const r = box.current.getBoundingClientRect();
    setDrag({ ...drag, x: e.clientX - r.left, y: e.clientY - r.top });
  };
  const end = (e) => {
    if (!drag) return;
    if (drag.item === 'dirty' && inside(bin, e)) setStage('insert');
    if (drag.item === 'clean' && inside(slot, e)) {
      setStage('done');
      setTimeout(onDone, 500);
    }
    setDrag(null);
  };
  return (
    <div className="mg">
      <p className="mg-hint">{stage === 'remove' ? 'Drag the clogged filter into the bin.' : stage === 'insert' ? 'Drag a clean filter into the drum.' : 'Filter swapped!'}</p>
      <div className="filter-box" ref={box} onPointerMove={move} onPointerUp={end} onPointerCancel={() => setDrag(null)}>
        <div className="filter-slot" ref={slot}>
          <span>DRUM</span>
          {stage === 'remove' && drag?.item !== 'dirty' && <div className="filter dirty" onPointerDown={start('dirty')} />}
          {stage === 'done' && <div className="filter clean placed" />}
        </div>
        <div className="filter-bin" ref={bin}>
          <span>BIN</span>
        </div>
        <div className="filter-rack" ref={rack}>
          <span>CLEAN</span>
          {stage !== 'done' && drag?.item !== 'clean' && <div className={`filter clean ${stage === 'insert' ? '' : 'locked'}`} onPointerDown={stage === 'insert' ? start('clean') : undefined} />}
        </div>
        {drag && <div className={`filter ${drag.item} dragging`} style={{ left: drag.x, top: drag.y }} />}
      </div>
    </div>
  );
}

// ───────────────────────────── Water Sample: fill ─────────────────────────────
export function SampleFillGame({ onDone }) {
  const [level, setLevel] = useState(0);
  const [holding, setHolding] = useState(false);
  const [msg, setMsg] = useState('Hold the tap and release when the vial is between the lines.');
  const band = useMemo(() => {
    const lo = rand(0.55, 0.72);
    return [lo, lo + 0.13];
  }, []);
  const doneRef = useRef(false);
  useRaf((dt) => {
    if (!holding) return;
    setLevel((l) => {
      const n = l + dt * 0.32;
      if (n > 1) {
        setHolding(false);
        setMsg('Overflow! The vial was emptied — try again.');
        return 0;
      }
      return n;
    });
  }, holding);
  const release = () => {
    if (!holding) return;
    setHolding(false);
    if (level >= band[0] && level <= band[1] && !doneRef.current) {
      doneRef.current = true;
      setMsg('Perfect sample!');
      setTimeout(onDone, 500);
    } else if (level < band[0]) setMsg('Not enough yet — hold again.');
    else {
      setMsg('Too much — the vial was emptied.');
      setLevel(0);
    }
  };
  return (
    <div className="mg">
      <p className="mg-hint">{msg}</p>
      <div className="vial-row">
        <svg viewBox="0 0 80 200" className="vial">
          <rect x="15" y="10" width="50" height="180" rx="22" fill="#1b2022" stroke="#9aa0a2" strokeWidth="3" />
          <rect x="18" y={10 + 177 * (1 - level)} width="44" height={177 * level} rx="18" fill="#6b8f3a" opacity="0.9" />
          <line x1="8" x2="72" y1={10 + 180 * (1 - band[1])} y2={10 + 180 * (1 - band[1])} stroke="#3fb24f" strokeWidth="3" />
          <line x1="8" x2="72" y1={10 + 180 * (1 - band[0])} y2={10 + 180 * (1 - band[0])} stroke="#3fb24f" strokeWidth="3" />
        </svg>
        <button
          className={`hold-btn ${holding ? 'on' : ''}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setHolding(true);
            setMsg('Filling…');
          }}
          onPointerUp={release}
          onPointerCancel={release}
        >
          Hold tap
        </button>
      </div>
    </div>
  );
}

// ───────────────────────────── Water Sample: analyze ─────────────────────────────
export function SampleAnalyzeGame({ onDone, taskId }) {
  const timerEnds = useGame((s) => s.game?.you.tasks.find((t) => t.id === taskId)?.timerEnds ?? 0);
  const [, force] = useState(0);
  useRaf(() => force((n) => n + 1), !!timerEnds);
  const left = Math.max(0, Math.ceil((timerEnds - serverNow()) / 1000));
  return (
    <div className="mg">
      {!timerEnds && (
        <>
          <p className="mg-hint">Insert the sample and start the analysis. It takes a while — you can leave and come back.</p>
          <button className="primary mg-btn" onClick={() => act('taskTimer', { taskId })}>
            Start analysis
          </button>
        </>
      )}
      {timerEnds > 0 && left > 0 && (
        <>
          <p className="mg-hint">Analyzing sample… you can walk away and come back.</p>
          <div className="analyzer">
            <div className="analyzer-bar" style={{ width: `${100 - (left / 25) * 100}%` }} />
          </div>
          <p className="mg-big">{left}s</p>
        </>
      )}
      {timerEnds > 0 && left === 0 && (
        <>
          <p className="mg-ok">Analysis complete: sewage is within safe limits.</p>
          <button className="primary mg-btn" onClick={onDone}>
            Log results
          </button>
        </>
      )}
    </div>
  );
}

// ───────────────────────────── Reroute Power ─────────────────────────────
export function PowerDivertGame({ onDone, taskName }) {
  const [v, setV] = useState(0);
  const doneRef = useRef(false);
  useEffect(() => {
    if (v >= 0.97 && !doneRef.current) {
      doneRef.current = true;
      setTimeout(onDone, 400);
    }
  }, [v, onDone]);
  return (
    <div className="mg">
      <p className="mg-hint">Push the lever all the way up to divert power. ({taskName})</p>
      <div className="lever-row">
        <div className="power-lamps">
          {[0, 1, 2, 3, 4].map((i) => (
            <i key={i} className={v > i / 5 ? 'on' : ''} />
          ))}
        </div>
        <input className="vertical" type="range" min="0" max="1" step="0.01" value={v} onChange={(e) => setV(+e.target.value)} aria-label="Divert lever" />
      </div>
    </div>
  );
}

export function PowerAcceptGame({ onDone }) {
  const [on, setOn] = useState(false);
  return (
    <div className="mg">
      <p className="mg-hint">Power is waiting at this node. Accept it.</p>
      <button
        className={`breaker ${on ? 'on' : ''}`}
        onClick={() => {
          if (on) return;
          setOn(true);
          setTimeout(onDone, 600);
        }}
      >
        <span>{on ? 'POWER ON' : 'ACCEPT POWER'}</span>
      </button>
    </div>
  );
}

// ───────────────────────────── Calibrate Pump ─────────────────────────────
export function CalibrateGame({ onDone }) {
  const dials = useMemo(() => [0, 1, 2].map((i) => ({ speed: 1.4 + i * 0.55, zone: rand(0.15, 0.75) })), []);
  const [cur, setCur] = useState(0);
  const [miss, setMiss] = useState(false);
  const angle = useRef(0);
  const [, force] = useState(0);
  useRaf((dt) => {
    if (cur >= 3) return;
    angle.current = (angle.current + dt * dials[cur].speed * 0.5) % 1;
    force((n) => n + 1);
  });
  const stop = () => {
    if (cur >= 3) return;
    const a = angle.current;
    const z = dials[cur].zone;
    if (a >= z && a <= z + 0.12) {
      const n = cur + 1;
      setCur(n);
      angle.current = 0;
      if (n === 3) setTimeout(onDone, 500);
    } else {
      setMiss(true);
      setTimeout(() => setMiss(false), 300);
    }
  };
  return (
    <div className="mg">
      <p className="mg-hint">Stop each needle inside the green zone.</p>
      <div className={`dials ${miss ? 'miss' : ''}`}>
        {dials.map((d, i) => {
          const a = i < cur ? d.zone + 0.06 : i === cur ? angle.current : 0;
          const pt = (t, r = 36) => [50 + Math.sin(t * Math.PI * 2) * r, 50 - Math.cos(t * Math.PI * 2) * r];
          const [zx0, zy0] = pt(d.zone);
          const [zx1, zy1] = pt(d.zone + 0.12);
          return (
            <svg key={i} viewBox="0 0 100 100" className={i < cur ? 'locked' : ''}>
              <circle cx="50" cy="50" r="44" fill="#1b2022" stroke="#4a4f50" strokeWidth="4" />
              <path d={`M ${zx0} ${zy0} A 36 36 0 0 1 ${zx1} ${zy1}`} stroke="#3fb24f" strokeWidth="10" fill="none" />
              <line x1="50" y1="50" x2={pt(a, 40)[0]} y2={pt(a, 40)[1]} stroke={i < cur ? '#3fb24f' : '#ffcf40'} strokeWidth="4" strokeLinecap="round" />
              <circle cx="50" cy="50" r="5" fill="#ddd" />
            </svg>
          );
        })}
      </div>
      <button className="primary mg-btn" onPointerDown={stop} disabled={cur >= 3}>
        Stop
      </button>
    </div>
  );
}

// ───────────────────────────── Clear Rat Nest ─────────────────────────────
export function RatsGame({ onDone }) {
  const [rat, setRat] = useState(-1);
  const [hits, setHits] = useState(0);
  const timer = useRef(0);
  useRaf((dt) => {
    timer.current -= dt;
    if (timer.current <= 0 && hits < 6) {
      timer.current = rand(0.65, 1.0);
      setRat((r) => {
        let n = Math.floor(rand(0, 6));
        if (n === r) n = (n + 1) % 6;
        return n;
      });
    }
  });
  const whack = (i) => {
    if (i !== rat || hits >= 6) return;
    setRat(-1);
    timer.current = 0.35;
    const n = hits + 1;
    setHits(n);
    if (n >= 6) setTimeout(onDone, 400);
  };
  return (
    <div className="mg">
      <p className="mg-hint">Shoo the rats out of the pipes! {hits}/6</p>
      <div className="rat-grid">
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <button key={i} className="rat-hole" onPointerDown={() => whack(i)} aria-label={`Pipe ${i + 1}`}>
            {rat === i && <span className="rat">🐀</span>}
          </button>
        ))}
      </div>
    </div>
  );
}

// ───────────────────────────── Scrub Algae ─────────────────────────────
export function AlgaeGame({ onDone }) {
  const cv = useRef();
  const down = useRef(false);
  const [pct, setPct] = useState(0);
  const doneRef = useRef(false);
  useEffect(() => {
    const c = cv.current;
    const g = c.getContext('2d');
    // slime layer: blotchy green
    g.fillStyle = '#3f5a1c';
    g.fillRect(0, 0, c.width, c.height);
    for (let i = 0; i < 260; i++) {
      g.fillStyle = `rgba(${40 + Math.random() * 60},${70 + Math.random() * 60},${20 + Math.random() * 20},${0.4 + Math.random() * 0.5})`;
      g.beginPath();
      g.arc(Math.random() * c.width, Math.random() * c.height, 8 + Math.random() * 30, 0, Math.PI * 2);
      g.fill();
    }
  }, []);
  const scrub = (e) => {
    if (!down.current) return;
    const c = cv.current;
    const r = c.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * c.width;
    const y = ((e.clientY - r.top) / r.height) * c.height;
    const g = c.getContext('2d');
    g.globalCompositeOperation = 'destination-out';
    g.beginPath();
    g.arc(x, y, 30, 0, Math.PI * 2);
    g.fill();
    g.globalCompositeOperation = 'source-over';
  };
  useRaf(() => {
    const c = cv.current;
    if (!c || doneRef.current) return;
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let left = 0;
    let n = 0;
    for (let i = 3; i < d.length; i += 4 * 37) {
      n++;
      if (d[i] > 40) left++;
    }
    const clean = 1 - left / n;
    setPct(Math.round(clean * 100));
    if (clean > 0.9) {
      doneRef.current = true;
      setTimeout(onDone, 400);
    }
  });
  return (
    <div className="mg">
      <p className="mg-hint">Scrub the algae off the tank window. {pct}%</p>
      <div className="algae-window">
        <div className="algae-behind">
          <span>🐢 Tank level OK</span>
        </div>
        <canvas
          ref={cv}
          width="320"
          height="200"
          onPointerDown={(e) => {
            down.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            scrub(e);
          }}
          onPointerMove={scrub}
          onPointerUp={() => (down.current = false)}
        />
      </div>
    </div>
  );
}

// ───────────────────────────── Inspect Pipe (visual) ─────────────────────────────
export function InspectGame({ onDone }) {
  const [p, setP] = useState(0);
  const [holding, setHolding] = useState(false);
  const doneRef = useRef(false);
  useRaf((dt) => {
    if (!holding || doneRef.current) return;
    setP((v) => {
      const n = Math.min(1, v + dt / 4);
      if (n >= 1 && !doneRef.current) {
        doneRef.current = true;
        setTimeout(onDone, 300);
      }
      return n;
    });
  }, holding);
  return (
    <div className="mg">
      <p className="mg-hint">Hold to scan the main pipe. Anyone nearby can see you scanning — it proves you are a Shellworker.</p>
      <div className="scan-pipe">
        <div className="scan-line" style={{ left: `${p * 100}%` }} />
      </div>
      <button
        className={`hold-btn wide ${holding ? 'on' : ''}`}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture?.(e.pointerId);
          setHolding(true);
        }}
        onPointerUp={() => setHolding(false)}
        onPointerCancel={() => setHolding(false)}
      >
        {p >= 1 ? 'Scan complete' : `Hold to scan · ${Math.round(p * 100)}%`}
      </button>
    </div>
  );
}
