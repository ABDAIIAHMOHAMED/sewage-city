import { useEffect, useState } from 'react';
import { stationById } from '@shared/stations.js';
import { SUB_ROLES } from '@shared/constants.js';
import { useGame, isGhost } from '../store/gameStore.js';
import { NetStatus } from './NetPanel.jsx';
import { act } from '../net/socket.js';
import { doUse, doReport, doKill, doVent, doShield, doShift, openMap } from '../gameplay/interactions.js';
import { input, actionHandlers } from '../input/input.js';
import { SabotageBanner } from './Overlays.jsx';
import { VentControls } from './Panels.jsx';
import { ShellIcon } from './ShellIcon.jsx';
import { MapView, shortName } from './MapView.jsx';
import { useNow } from './useNow.js';
import { Settings, keyLabel } from './Settings.jsx';
import { localPlayer } from '../gameplay/localPlayer.js';
import { voiceState, setTalking } from '../net/voice.js';

export function Hud() {
  const area = useGame((s) => s.area);
  const fps = useGame((s) => s.fps);
  const device = useGame((s) => s.device);
  const touch = useGame((s) => s.touch);
  const locked = useGame((s) => s.pointerLocked);
  const settingsOpen = useGame((s) => s.settingsOpen);
  const toggleSettings = useGame((s) => s.toggleSettings);
  const phase = useGame((s) => s.game?.phase);
  const role = useGame((s) => s.game?.you?.role);
  const sub = useGame((s) => s.game?.you?.sub);
  const ghost = useGame(isGhost);
  const panel = useGame((s) => s.panel);
  const keys = useGame((s) => s.prefs.keys);

  useEffect(() => {
    document.body.dataset.playing = '1';
    const busy = () => {
      const st = useGame.getState();
      return st.settingsOpen || st.game?.phase === 'meeting';
    };
    Object.assign(actionHandlers, {
      use: () => !busy() && doUse(),
      report: () => !busy() && doReport(),
      kill: () => !busy() && doKill(),
      vent: () => !busy() && doVent(),
      map: () => !busy() && openMap(),
      menu: () => toggleSettings(),
      back: () => useGame.getState().closePanel(),
      talk: (on) => {
        const st = useGame.getState();
        if (voiceState.enabled && st.prefs.voice.pushToTalk) setTalking(on);
      },
    });
    const onKey = (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const st = useGame.getState();
      if (e.code === 'Escape') {
        if (!st.panel && !document.pointerLockElement) toggleSettings();
        return;
      }
      if (busy() || e.repeat) return;
      const k = st.prefs.keys;
      if (e.code === k.use) doUse();
      else if (e.code === k.report) doReport();
      else if (e.code === k.kill) {
        if (st.actions.shield) doShield();
        else doKill();
      } else if (e.code === k.vent) {
        if (st.actions.vent) doVent();
        else doShift();
      } else if (e.code === k.map || e.code === 'Tab') {
        e.preventDefault();
        openMap();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.dataset.playing = '0';
      window.removeEventListener('keydown', onKey);
    };
  }, [toggleSettings]);

  const inMatch = phase === 'playing' || phase === 'meeting';
  if (panel?.type === 'security') return null; // the camera wall takes the whole screen
  const roleLabel = ghost ? 'Spirit' : sub ? SUB_ROLES[sub].label : role === 'mimic' ? 'Mimic' : inMatch ? 'Shellworker' : 'Lobby';
  return (
    <div className="hud">
      <div className="hud-top">
        <div className="hud-left">{inMatch ? <TaskList /> : phase === 'lobby' ? <LobbyCard /> : null}</div>
        <div className="hud-center">
          <div className={`chip area ${role === 'mimic' && !ghost ? 'mimic' : ''}`} key={area}>
            <small>{roleLabel}</small>
            <b>{area}</b>
          </div>
          <SabotageBanner />
          <RoleStatus />
        </div>
        <div className="hud-right">
          <div className="hud-chips">
            <div className="chip">
              <NetStatus compact />
            </div>
            <div className="chip fps">{fps} fps</div>
            <button
              className="chip icon"
              aria-label="Settings"
              onClick={() => {
                document.exitPointerLock?.();
                toggleSettings();
              }}
            >
              ⚙
            </button>
          </div>
          {phase === 'playing' && device !== 'phone' && <Radar />}
          <VoiceIndicator />
        </div>
      </div>

      {device === 'desktop' && !locked && !settingsOpen && !panel && phase !== 'meeting' && (
        <div className="lock-hint">
          <b>Click to look around</b>
          <span>
            {keyLabel(keys.forward)}
            {keyLabel(keys.left)}
            {keyLabel(keys.back)}
            {keyLabel(keys.right)} move · {keyLabel(keys.use)} use · {keyLabel(keys.report)} report
            {role === 'mimic' ? ` · ${keyLabel(keys.kill)} kill · ${keyLabel(keys.vent)} drain` : ''} · {keyLabel(keys.map)} map · Esc menu
          </span>
        </div>
      )}

      {phase !== 'meeting' && !panel && <ActionButtons touch={touch} />}
      <Captions />
      <VentControls />
      {settingsOpen && <Settings onClose={() => toggleSettings(false)} />}
    </div>
  );
}

// ───────────────────────────── task list ─────────────────────────────
function TaskList() {
  const g = useGame((s) => s.game);
  const ghost = useGame(isGhost);
  const touch = useGame((s) => s.touch);
  const [open, setOpen] = useState(!touch);
  if (!g) return null;
  const mimic = g.you.role === 'mimic';
  const comms = g.sabotage?.type === 'comms';
  const tasks = g.you.tasks;
  const done = tasks.filter((t) => t.done).length;
  return (
    <div className={`tasklist panel ${open ? 'open' : ''}`}>
      <button className="tasklist-head" onClick={() => setOpen(!open)}>
        <b>{mimic ? 'Fake tasks' : 'Tasks'}</b>
        <span>{mimic ? '' : `${done}/${tasks.length}`}</span>
        <i>{open ? '▴' : '▾'}</i>
      </button>
      {g.taskBar !== null && (
        <div className="taskbar" title="Total city repairs">
          <i style={{ width: `${Math.round(g.taskBar * 100)}%` }} />
        </div>
      )}
      {open && (
        <ul>
          {mimic && <li className="note red">Crack shells, sabotage, blend in. These tasks are only a cover.</li>}
          {g.you.sub && !ghost && <li className="note role">{SUB_ROLES[g.you.sub].blurb}</li>}
          {ghost && !mimic && <li className="note ghosty">You are a Spirit. Finish your tasks to help the crew win.</li>}
          {comms ? (
            <li className="note warn">📡 Comms disrupted — task list unavailable.</li>
          ) : (
            tasks.map((t) => {
              const st = stationById(t.steps[Math.min(t.step, t.steps.length - 1)].station);
              return (
                <li key={t.id} className={t.done ? 'done' : t.step > 0 ? 'partial' : ''}>
                  <span>{shortName(st.room)}:</span> {t.name}
                  {t.steps.length > 1 && !t.done ? ` (${t.step}/${t.steps.length})` : ''}
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
}

/** Small status line for special roles (shield target, disguise timer). */
function RoleStatus() {
  const you = useGame((s) => s.game?.you);
  const players = useGame((s) => s.game?.players);
  const now = useNow(500);
  if (!you || !players) return null;
  const name = (id) => players.find((p) => p.id === id)?.name ?? '?';
  if (you.sub === 'medic' && you.shieldTarget) return <div className="role-status medic">🛡 Shielding {name(you.shieldTarget)}</div>;
  if (you.sub === 'medic' && !you.shieldReady) return <div className="role-status">🛡 Shield used — recharges at the next meeting</div>;
  if (you.disguise) return <div className="role-status mimic">🎭 Disguised as {name(you.disguise.as)} · {Math.max(0, Math.ceil((you.disguise.until - now) / 1000))}s</div>;
  return null;
}

// ───────────────────────────── radar minimap ─────────────────────────────
function Radar() {
  const g = useGame((s) => s.game);
  useNow(150); // re-render to follow the player
  if (!g) return null;
  const comms = g.sabotage?.type === 'comms';
  const R = 22;
  const vb = `${localPlayer.x - R} ${localPlayer.z - R} ${R * 2} ${R * 2}`;
  const tasks = comms
    ? []
    : g.you.tasks
        .filter((t) => !t.done)
        .map((t) => stationById(t.steps[t.step]?.station))
        .filter(Boolean);
  return (
    <div className={`radar panel ${comms ? 'static' : ''}`} aria-label="Minimap">
      {comms ? (
        <span>NO SIGNAL</span>
      ) : (
        <MapView viewBox={vb} className="radar-map">
          {tasks.map((s) => (
            <circle key={s.id} cx={s.x} cy={s.z} r="1.3" className="task-dot" />
          ))}
          <g transform={`translate(${localPlayer.x} ${localPlayer.z}) rotate(${(-localPlayer.yaw * 180) / Math.PI + 180})`}>
            <path d="M 0 -2.6 L 1.7 1.8 L 0 0.9 L -1.7 1.8 Z" className="me-dot" />
          </g>
        </MapView>
      )}
    </div>
  );
}

function VoiceIndicator() {
  const enabled = useGame((s) => s.prefs.voice.enabled);
  const players = useGame((s) => s.game?.players);
  const [, tick] = useState(0);
  useEffect(() => {
    if (!enabled) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 200);
    return () => clearInterval(id);
  }, [enabled]);
  if (!enabled || !voiceState.enabled) return null;
  const speaking = [...voiceState.speaking].map((id) => players?.find((p) => p.id === id)).filter(Boolean);
  return (
    <div className="voice-ind">
      <div className={`chip mic ${voiceState.talking ? 'live' : ''}`} style={{ '--lvl': Math.min(1, voiceState.micLevel * 6) }}>
        🎙 {voiceState.talking ? 'Live' : 'Muted'}
      </div>
      {speaking.map((p) => (
        <div key={p.id} className="chip speaking">
          <ShellIcon skin={p.skin} size={16} /> {p.name}
        </div>
      ))}
    </div>
  );
}

function Captions() {
  const captions = useGame((s) => s.captions);
  if (!captions.length) return null;
  return (
    <div className="captions" aria-live="polite">
      {captions.map((c) => (
        <span key={c.id}>{c.text}</span>
      ))}
    </div>
  );
}

// ───────────────────────────── lobby ─────────────────────────────
function LobbyCard() {
  const g = useGame((s) => s.game);
  const myId = useGame((s) => s.myId);
  const openPanel = useGame((s) => s.openPanel);
  if (!g) return null;
  const players = g.players.filter((p) => !p.left);
  const isHost = g.hostId === myId;
  const enough = players.length >= g.minPlayers;
  return (
    <div className="lobby-card panel">
      <div className="lobby-head">
        <b>Lobby</b>
        <span>
          {players.length}/10 · need {g.minPlayers}
        </span>
      </div>
      <div className="lobby-players">
        {players.map((p) => (
          <div key={p.id} title={p.name} className={p.id === g.hostId ? 'host' : ''}>
            <ShellIcon skin={p.skin} size={26} />
            <span>{p.name}</span>
            {p.voice && <i title="Voice chat on">🎙</i>}
          </div>
        ))}
      </div>
      <div className="lobby-actions">
        <button className="secondary small" onClick={() => openPanel({ type: 'host' })}>
          {isHost ? 'Settings' : 'Rules'}
        </button>
        {isHost ? (
          <button className="primary small" disabled={!enough} onClick={() => act('start')}>
            {enough ? 'Start match' : `Need ${g.minPlayers - players.length} more`}
          </button>
        ) : (
          <span className="muted">Waiting for the host…</span>
        )}
      </div>
    </div>
  );
}

// ───────────────────────────── action buttons ─────────────────────────────
function ActBtn({ k, label, on, onPress, cls = '', badge, showKey, hold }) {
  return (
    <button
      className={`act-btn ${cls} ${on ? 'on' : ''}`}
      disabled={!on}
      onPointerDown={(e) => {
        e.stopPropagation();
        if (on) onPress(true);
      }}
      onPointerUp={hold ? () => onPress(false) : undefined}
      onPointerCancel={hold ? () => onPress(false) : undefined}
      onPointerLeave={hold ? () => onPress(false) : undefined}
    >
      <span>{label}</span>
      {badge !== undefined && <em>{badge}</em>}
      {showKey && k && <kbd>{k}</kbd>}
    </button>
  );
}

function ActionButtons({ touch }) {
  const g = useGame((s) => s.game);
  const a = useGame((s) => s.actions);
  const keys = useGame((s) => s.prefs.keys);
  const voice = useGame((s) => s.prefs.voice);
  const ghost = useGame(isGhost);
  const now = useNow(250);
  if (!g) return null;
  const playing = g.phase === 'playing';
  const mimic = g.you.role === 'mimic' && !ghost;
  const sub = ghost ? null : g.you.sub;
  const killLeft = mimic ? Math.max(0, Math.ceil((g.you.killReadyAt - now) / 1000)) : 0;
  const shiftLeft = sub === 'shapeshifter' ? Math.max(0, Math.ceil((g.you.shiftReadyAt - now) / 1000)) : 0;
  const sk = !touch;
  return (
    <div className={`actions ${touch ? 'touch' : ''}`}>
      {voice.enabled && voice.pushToTalk && voiceState.enabled && <ActBtn label="Talk" k={keyLabel(keys.talk)} showKey={sk} on onPress={(down) => setTalking(down)} cls="talk" hold />}
      {touch && (
        <button
          className="act-btn jump on"
          onPointerDown={(e) => {
            e.stopPropagation();
            input.jumpQueued = true;
          }}
        >
          <span>Jump</span>
        </button>
      )}
      <ActBtn k={keyLabel(keys.map)} showKey={sk} label={mimic && playing ? 'Sabotage' : 'Map'} on onPress={openMap} cls={mimic && playing ? 'sab' : ''} />
      {playing && sub === 'shapeshifter' && <ActBtn k={keyLabel(keys.vent)} showKey={sk && !a.vent} label="Shift" on={!!a.shift?.ready && !a.shift.active} onPress={doShift} cls="shift" badge={shiftLeft > 0 && !a.shift?.active ? shiftLeft : undefined} />}
      {playing && (mimic || sub === 'engineer') && <ActBtn k={keyLabel(keys.vent)} showKey={sk} label={a.vent?.inside ? 'Exit' : 'Drain'} on={!!a.vent} onPress={doVent} cls="vent" />}
      {playing && sub === 'medic' && <ActBtn k={keyLabel(keys.kill)} showKey={sk} label="Shield" on={!!a.shield} onPress={doShield} cls="shield" />}
      {playing && mimic && <ActBtn k={keyLabel(keys.kill)} showKey={sk} label="Kill" on={!!a.kill?.ready} onPress={doKill} cls="kill" badge={killLeft > 0 ? killLeft : undefined} />}
      {playing && !ghost && <ActBtn k={keyLabel(keys.report)} showKey={sk} label="Report" on={!!a.report} onPress={doReport} cls="report" />}
      {playing && <ActBtn k={keyLabel(keys.use)} showKey={sk} label={a.use?.label ?? 'Use'} on={!!a.use} onPress={doUse} cls="use" />}
    </div>
  );
}
