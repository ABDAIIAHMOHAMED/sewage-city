// Modal panels: task minigames, sabotage fixes, security, admin map, minimap/sabotage, host settings…
import { useCallback, useEffect, useRef, useState } from 'react';
import { SETTINGS_SCHEMA } from '@shared/constants.js';
import { stationById, MIN_TASK_MS, FIX_KIND, SABOTAGES } from '@shared/stations.js';
import { SIREN, VENTS, ventById, roomDoors } from '@shared/map.js';
import { useGame, isGhost } from '../store/gameStore.js';
import { act } from '../net/socket.js';
import { MINIGAMES } from './minigames/index.js';
import { MapView, shortName } from './MapView.jsx';
import { securityLayout } from '../gameplay/SecurityView.jsx';
import { localPlayer } from '../gameplay/localPlayer.js';
import { useNow } from './useNow.js';
import { ShellIcon } from './ShellIcon.jsx';
import { play } from '../audio/audio.js';

export function Panels() {
  const panel = useGame((s) => s.panel);
  const close = useGame((s) => s.closePanel);
  useEffect(() => {
    const onKey = (e) => {
      if (e.code === 'Escape' && useGame.getState().panel) {
        e.preventDefault();
        close();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [close]);
  if (!panel) return null;
  switch (panel.type) {
    case 'task':
      return <TaskPanel key={panel.taskId} taskId={panel.taskId} />;
    case 'fix':
      return <FixPanel key={panel.station} station={panel.station} />;
    case 'security':
      return <SecurityPanel />;
    case 'admin':
      return <AdminPanel />;
    case 'map':
      return <MapPanel />;
    case 'host':
      return <HostSettings />;
    case 'confirmEmergency':
      return <ConfirmEmergency />;
    case 'shift':
      return <ShiftPanel />;
    default:
      return null;
  }
}

function Shell({ title, sub, children, wide, onClose }) {
  const close = useGame((s) => s.closePanel);
  return (
    <div className="panel-backdrop">
      <div className={`panel modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <div className="modal-head">
          <div>
            <h3>{title}</h3>
            {sub && <small>{sub}</small>}
          </div>
          <button className="chip icon" onClick={onClose ?? close} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

// ───────────────────────────── tasks ─────────────────────────────
function TaskPanel({ taskId }) {
  const task = useGame((s) => s.game?.you.tasks.find((t) => t.id === taskId));
  const close = useGame((s) => s.closePanel);
  const toast = useGame((s) => s.toast);
  const step = task?.steps[task.step];
  const kind = step?.kind;
  const [ready, setReady] = useState(false);
  const openedAt = useRef(performance.now());
  const finished = useRef(false);

  useEffect(() => {
    let alive = true;
    act('taskOpen', { taskId }).then((r) => {
      if (!alive) return;
      if (!r.ok) close();
      else setReady(true);
    });
    return () => {
      alive = false;
      act('taskClose', {}, { silent: true });
    };
  }, [taskId, close]);

  const onDone = useCallback(async () => {
    if (finished.current) return;
    finished.current = true;
    const wait = (MIN_TASK_MS[kind] ?? 1000) + 150 - (performance.now() - openedAt.current);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    const r = await act('taskDone', { taskId });
    if (r.ok) {
      toast(r.done ? `✓ ${task?.name} complete` : 'Step done — the next location is marked on your map.', 'ok');
      play('taskDone');
    } else finished.current = false;
    close();
  }, [kind, taskId, task?.name, toast, close]);

  if (!task || task.done || !step) return null;
  const Game = MINIGAMES[kind];
  const st = stationById(step.station);
  return (
    <Shell title={task.name} sub={`${st.label}${task.steps.length > 1 ? ` · step ${task.step + 1}/${task.steps.length}` : ''}`}>
      {ready && Game ? <Game onDone={onDone} taskId={taskId} taskName={task.name} station={step.station} /> : <p className="mg-hint">Opening…</p>}
    </Shell>
  );
}

// ───────────────────────────── sabotage fixes ─────────────────────────────
function FixPanel({ station }) {
  const sab = useGame((s) => s.game?.sabotage);
  const close = useGame((s) => s.closePanel);
  const kind = FIX_KIND[station];
  const done = useRef(false);
  useEffect(() => {
    if (!sab || !(station in sab.fixed) || (sab.fixed[station] && kind !== 'fixGas')) close();
  }, [sab, station, kind, close]);
  const onDone = useCallback(() => {
    if (done.current) return;
    done.current = true;
    act('fix', { station }).then((r) => {
      if (!r.ok) done.current = false;
    });
  }, [station]);
  if (!sab) return null;
  const Game = MINIGAMES[kind];
  return (
    <Shell title={SABOTAGES[sab.type].label} sub={stationById(station).label}>
      <Game onDone={onDone} station={station} />
    </Shell>
  );
}

// ───────────────────────────── security cameras ─────────────────────────────
function SecurityPanel() {
  const close = useGame((s) => s.closePanel);
  const comms = useGame((s) => s.game?.sabotage?.type === 'comms');
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const on = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  const layout = securityLayout(size.w, size.h);
  const t = useNow(500);
  return (
    <div className="security">
      <div className="security-head">
        <b>● REC</b>
        <span>Sewer security · {new Date(t).toLocaleTimeString()}</span>
        <button className="chip icon" onClick={close} aria-label="Close cameras">
          ✕
        </button>
      </div>
      {layout.map((l) => (
        <div key={l.id} className={`cam-frame ${comms ? 'static' : ''}`} style={{ left: l.x, top: l.y, width: l.w, height: l.h }}>
          <span>{l.label}</span>
          {comms && <em>NO SIGNAL</em>}
        </div>
      ))}
    </div>
  );
}

// ───────────────────────────── admin pressure map ─────────────────────────────
function AdminPanel() {
  const [counts, setCounts] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      const r = await act('admin', {}, { silent: true });
      if (!alive) return;
      if (r.ok) {
        setCounts(r.counts);
        setErr(null);
      } else setErr(r.error);
    };
    poll();
    const id = setInterval(poll, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return (
    <Shell title="Pressure map" sub="Live occupancy from floor pressure plates" wide>
      {err ? (
        <p className="mg-hint static-text">{err}</p>
      ) : (
        <MapView
          roomExtra={(r) =>
            counts?.[r.id] ? (
              <g>
                {Array.from({ length: counts[r.id] }, (_, i) => (
                  <circle key={i} cx={r.x - (counts[r.id] - 1) * 1.6 + i * 3.2} cy={r.z + 1} r="1.25" className="admin-dot" />
                ))}
              </g>
            ) : null
          }
        />
      )}
    </Shell>
  );
}

// ───────────────────────────── minimap + sabotage ─────────────────────────────
function MapPanel() {
  const g = useGame((s) => s.game);
  const ghost = useGame(isGhost);
  const now = useNow(250);
  if (!g) return null;
  const mimic = g.you.role === 'mimic';
  const comms = g.sabotage?.type === 'comms';
  const sabReady = Math.max(0, Math.ceil((g.sabotageReadyAt - now) / 1000));
  const doorReady = Math.max(0, Math.ceil((g.doorReadyAt - now) / 1000));
  const canSab = mimic && g.phase === 'playing' && !g.sabotage && sabReady === 0;
  const taskStations = comms
    ? []
    : g.you.tasks
        .filter((t) => !t.done)
        .map((t) => stationById(t.steps[t.step]?.station))
        .filter(Boolean);
  const fixStations = g.sabotage && !ghost ? SABOTAGES[g.sabotage.type].stations.filter((id) => !g.sabotage.fixed[id]).map(stationById) : [];
  const hasDoors = (r) => Object.values(roomDoors(r)).some((a) => a.length);
  return (
    <Shell title={mimic ? 'Sabotage map' : 'Sewer map'} sub={comms ? 'Comms disrupted — task locations unavailable' : g.phase === 'playing' ? 'Yellow: your tasks · Red: emergencies' : ''} wide>
      <div className={`map-wrap ${comms ? 'comms' : ''}`}>
        <MapView
          roomClass={(r) => (g.doors?.[r.id] ? 'locked' : '')}
          onRoom={mimic && doorReady === 0 && g.phase === 'playing' ? (r) => hasDoors(r) && act('sabotage', { kind: 'doors', room: r.id }) : undefined}
          roomExtra={(r) =>
            mimic && hasDoors(r) ? (
              <text x={r.x} y={r.z + 3} textAnchor="middle" className={`door-btn ${doorReady ? 'cool' : ''} ${g.doors?.[r.id] ? 'on' : ''}`}>
                ⛓
              </text>
            ) : null
          }
        >
          {mimic &&
            VENTS.map((v) => (
              <g key={v.id}>
                {v.links.map((l) => {
                  const o = ventById(l);
                  return v.id < l ? <line key={l} x1={v.x} y1={v.z} x2={o.x} y2={o.z} className="vent-link" /> : null;
                })}
                <circle cx={v.x} cy={v.z} r="0.9" className="vent-dot" />
              </g>
            ))}
          {taskStations.map((s) => (
            <circle key={s.id} cx={s.x} cy={s.z} r="1.1" className="task-dot" />
          ))}
          {fixStations.map((s) => (
            <circle key={s.id} cx={s.x} cy={s.z} r="1.5" className="fix-dot" />
          ))}
          <circle cx={SIREN.x} cy={SIREN.z} r="0.9" className="siren-dot" />
          <g transform={`translate(${localPlayer.x} ${localPlayer.z}) rotate(${(-localPlayer.yaw * 180) / Math.PI + 180})`}>
            <circle r="1.6" className="me-dot" />
            <path d="M 0 -2.8 L 1.2 -1 L -1.2 -1 Z" className="me-dot" />
          </g>
        </MapView>
      </div>
      {mimic && g.phase === 'playing' && (
        <div className="sabotage-bar">
          {Object.entries(SABOTAGES).map(([kind, def]) => (
            <button key={kind} className={`sab-btn ${def.critical ? 'critical' : ''}`} disabled={!canSab} onClick={() => act('sabotage', { kind })}>
              <span>{def.icon}</span>
              {def.label}
            </button>
          ))}
          <small>
            {g.sabotage ? 'Sabotage in progress' : sabReady ? `Sabotage ready in ${sabReady}s` : 'Sabotage ready'} · {doorReady ? `grates in ${doorReady}s` : 'tap ⛓ on a room to lock its grates'}
          </small>
        </div>
      )}
    </Shell>
  );
}

// ───────────────────────────── host settings ─────────────────────────────
function HostSettings() {
  const g = useGame((s) => s.game);
  const myId = useGame((s) => s.myId);
  if (!g) return null;
  const isHost = g.hostId === myId && g.phase === 'lobby';
  const set = (k, v) => act('settings', { settings: { ...g.settings, [k]: v } });
  return (
    <Shell title="Match settings" sub={isHost ? 'You are the host' : 'Only the host can change these'} wide>
      <div className="settings-grid">
        {Object.entries(SETTINGS_SCHEMA).map(([k, s]) => {
          const v = g.settings[k];
          return (
            <div key={k} className="setting">
              <span>{s.label}</span>
              {s.type === 'bool' ? (
                <button className={`toggle ${v ? 'on' : ''}`} disabled={!isHost} onClick={() => set(k, !v)}>
                  {v ? 'On' : 'Off'}
                </button>
              ) : s.type === 'enum' ? (
                <div className="segmented small">
                  {s.options.map((o) => (
                    <button key={o} className={v === o ? 'active' : ''} disabled={!isHost} onClick={() => set(k, o)}>
                      {o}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="stepper">
                  <button disabled={!isHost || v <= s.min} onClick={() => set(k, +(v - s.step).toFixed(2))}>
                    −
                  </button>
                  <b>
                    {v}
                    {s.unit ?? ''}
                  </b>
                  <button disabled={!isHost || v >= s.max} onClick={() => set(k, +(v + s.step).toFixed(2))}>
                    +
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Shell>
  );
}

// ───────────────────────────── emergency ─────────────────────────────
function ConfirmEmergency() {
  const g = useGame((s) => s.game);
  const close = useGame((s) => s.closePanel);
  const now = useNow(250);
  if (!g) return null;
  const wait = Math.max(0, Math.ceil((g.emergencyReadyAt - now) / 1000));
  const left = g.you.emergencyLeft;
  const critical = g.sabotage && SABOTAGES[g.sabotage.type].critical;
  const blocked = left <= 0 || wait > 0 || critical;
  return (
    <Shell title="Siren Valve" sub="Emergency meeting">
      <div className="siren">
        <p>{left <= 0 ? 'You have used all your emergency meetings.' : critical ? 'Fix the emergency first!' : wait ? `The valve is still pressurising… ${wait}s` : `Crank the valve to call everyone to the Junction. (${left} left)`}</p>
        <button
          className="siren-btn"
          disabled={blocked}
          onClick={async () => {
            const r = await act('emergency');
            if (r.ok) close();
          }}
        >
          EMERGENCY
        </button>
      </div>
    </Shell>
  );
}

// ───────────────────────────── shapeshifter ─────────────────────────────
function ShiftPanel() {
  const g = useGame((s) => s.game);
  const close = useGame((s) => s.closePanel);
  if (!g) return null;
  const options = g.players.filter((p) => p.id !== g.you.id && !p.spectator && !p.left);
  return (
    <Shell title="Shapeshift" sub="Copy another turtle's shell and name for 20 seconds">
      <div className="shift-grid">
        {options.map((p) => (
          <button
            key={p.id}
            className="shift-pick"
            onClick={async () => {
              const r = await act('shift', { targetId: p.id });
              if (r.ok) close();
            }}
          >
            <ShellIcon skin={p.skin} size={44} dead={!p.alive} />
            <span>{p.name}</span>
          </button>
        ))}
      </div>
    </Shell>
  );
}

// ───────────────────────────── drain pipes (not modal) ─────────────────────────────
export function VentControls() {
  const ventId = useGame((s) => s.game?.you?.ventId);
  if (!ventId) return null;
  const v = ventById(ventId);
  const room = (id) => shortName(ventById(id).room);
  return (
    <div className="vent-ui panel">
      <b>Drain pipe · {shortName(v.room)}</b>
      <div className="vent-buttons">
        {v.links.map((l) => (
          <button key={l} className="secondary" onClick={() => act('vent', { action: 'move', to: l })}>
            → {room(l)}
          </button>
        ))}
        <button className="primary small" onClick={() => act('vent', { action: 'exit' })}>
          Climb out
        </button>
      </div>
    </div>
  );
}
