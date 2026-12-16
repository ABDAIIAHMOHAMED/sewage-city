// Full-screen story moments + banners: role reveal, death, game over, sabotage alarm, toasts.
import { useEffect } from 'react';
import { SABOTAGES } from '@shared/stations.js';
import { SUB_ROLES } from '@shared/constants.js';
import { play } from '../audio/audio.js';
import { useGame } from '../store/gameStore.js';
import { act } from '../net/socket.js';
import { ShellIcon } from './ShellIcon.jsx';
import { useNow } from './useNow.js';

export function Overlays() {
  return (
    <>
      <RoleReveal />
      <KilledFlash />
      <EndScreen />
      <Toasts />
    </>
  );
}

function RoleReveal() {
  const g = useGame((s) => s.game);
  const myId = useGame((s) => s.myId);
  const now = useNow(200);
  const showing = !!g && g.phase === 'playing' && now <= g.introUntil && !g.you.spectator;
  const role = g?.you.role;
  useEffect(() => {
    if (showing) play(role === 'mimic' ? 'roleMimic' : 'roleCrew');
  }, [showing, role]);
  if (!showing) return null;
  const mimic = g.you.role === 'mimic';
  const sub = g.you.sub ? SUB_ROLES[g.you.sub] : null;
  const mates = g.players.filter((p) => p.role === 'mimic' && p.id !== myId);
  const crew = g.players.filter((p) => !p.spectator && !p.left);
  return (
    <div className={`splash role-reveal ${mimic ? 'mimic' : 'crew'}`}>
      <small>You are a</small>
      <h1>{sub ? sub.label.toUpperCase() : mimic ? 'MIMIC' : 'SHELLWORKER'}</h1>
      {sub && <h3 className="sub-of">{mimic ? 'a Mimic' : 'a Shellworker'}</h3>}
      <p>
        {sub ? `${sub.blurb} ` : ''}
        {mimic
          ? 'Blend in. Crack shells, sabotage the sewers, and never get caught.'
          : `There ${g.settings.mimics === 1 ? 'is 1 Mimic' : `are ${g.settings.mimics} Mimics`} among us. Finish your repairs and flush them out.`}
      </p>
      <div className="reveal-row">
        {(mimic ? [g.players.find((p) => p.id === myId), ...mates] : crew).filter(Boolean).map((p) => (
          <div key={p.id}>
            <ShellIcon skin={p.skin} size={52} />
            <span className={mimic ? 'red' : ''}>{p.name}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function KilledFlash() {
  const flash = useGame((s) => s.flash);
  const g = useGame((s) => s.game);
  const setFlash = useGame((s) => s.setFlash);
  useEffect(() => {
    if (flash?.type !== 'killed') return undefined;
    const id = setTimeout(() => setFlash(null), 3600);
    return () => clearTimeout(id);
  }, [flash, setFlash]);
  if (flash?.type !== 'killed' || !g) return null;
  const killer = g.players.find((p) => p.id === flash.by);
  return (
    <div className="splash killed" onClick={() => setFlash(null)}>
      <div className="crack-lines" />
      {killer && <ShellIcon skin={killer.skin} size={96} />}
      <h1>YOUR SHELL WAS CRACKED</h1>
      <p>{killer ? `${killer.name} was a Mimic.` : ''} You are now a Spirit — drift through walls and finish your tasks.</p>
    </div>
  );
}

/** Awards from match stats. */
function awards(roles) {
  const out = [];
  const best = (key, filter = () => true) => {
    const list = roles.filter(filter).filter((r) => (r.stats?.[key] ?? 0) > 0);
    list.sort((a, b) => b.stats[key] - a.stats[key]);
    return list[0];
  };
  const fixer = best('tasks', (r) => r.role === 'crew');
  if (fixer) out.push({ icon: '🔧', title: 'Master plumber', who: fixer, value: `${fixer.stats.tasks} repairs` });
  const hunter = best('kills');
  if (hunter) out.push({ icon: '🦷', title: 'Deadliest Mimic', who: hunter, value: `${hunter.stats.kills} shells cracked` });
  const detective = best('votesRight', (r) => r.role === 'crew');
  if (detective) out.push({ icon: '🔎', title: 'Detective', who: detective, value: `${detective.stats.votesRight} correct votes` });
  const finder = best('reports');
  if (finder) out.push({ icon: '📣', title: 'Body finder', who: finder, value: `${finder.stats.reports} reports` });
  const saver = best('shields');
  if (saver) out.push({ icon: '🛡', title: 'Guardian', who: saver, value: `${saver.stats.shields} shields` });
  return out;
}

function EndScreen() {
  const g = useGame((s) => s.game);
  const myId = useGame((s) => s.myId);
  const now = useNow(500);
  const e = g?.phase === 'ended' ? g.ended : null;
  const me = e?.roles.find((r) => r.id === myId);
  const won = !!me && ((e.winner === 'crew' && me.role === 'crew') || (e.winner === 'mimic' && me.role === 'mimic'));
  useEffect(() => {
    if (e) play(won ? 'win' : 'lose');
  }, [e, won]);
  if (!e) return null;
  const back = Math.max(0, Math.ceil((e.returnAt - now) / 1000));
  return (
    <div className={`splash end-screen ${e.winner}`}>
      <small>{me ? (won ? 'Victory' : 'Defeat') : 'Match over'}</small>
      <h1>{e.winner === 'crew' ? 'SHELLWORKERS WIN' : 'MIMICS WIN'}</h1>
      <p>{e.reason}</p>
      <div className="reveal-row">
        {e.roles.map((r) => (
          <div key={r.id} className={r.role}>
            <ShellIcon skin={r.skin} size={48} dead={!r.alive} />
            <span>{r.name}</span>
            <em>{r.sub ? SUB_ROLES[r.sub].label : r.role === 'mimic' ? 'Mimic' : 'Shellworker'}</em>
          </div>
        ))}
      </div>
      <div className="awards">
        {awards(e.roles).map((a) => (
          <div key={a.title} className="award">
            <span className="award-icon">{a.icon}</span>
            <div>
              <b>{a.title}</b>
              <small>
                {a.who.name} · {a.value}
              </small>
            </div>
          </div>
        ))}
      </div>
      <table className="stats-table">
        <thead>
          <tr>
            <th>Turtle</th>
            <th title="Task steps">🔧</th>
            <th title="Kills">🦷</th>
            <th title="Bodies reported">📣</th>
            <th title="Emergency meetings">🚨</th>
            <th title="Votes on a Mimic / on crew">🗳</th>
          </tr>
        </thead>
        <tbody>
          {e.roles.map((r) => (
            <tr key={r.id} className={r.id === myId ? 'me' : ''}>
              <td>{r.name}</td>
              <td>{r.stats?.tasks ?? 0}</td>
              <td>{r.stats?.kills ?? 0}</td>
              <td>{r.stats?.reports ?? 0}</td>
              <td>{r.stats?.meetings ?? 0}</td>
              <td>
                {r.stats?.votesRight ?? 0}/{r.stats?.votesWrong ?? 0}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {g.hostId === myId ? (
        <button className="primary" onClick={() => act('returnLobby')}>
          Back to lobby ({back}s)
        </button>
      ) : (
        <p className="muted">Back to the lobby in {back}s…</p>
      )}
    </div>
  );
}

export function SabotageBanner() {
  const g = useGame((s) => s.game);
  const now = useNow(200);
  const sab = g?.phase === 'playing' ? g.sabotage : null;
  if (!sab) return null;
  const def = SABOTAGES[sab.type];
  const left = sab.endsAt ? Math.max(0, Math.ceil((sab.endsAt - now) / 1000)) : null;
  let detail = '';
  if (sab.type === 'flood') detail = `Valves held: ${Object.values(sab.holders ?? {}).filter((n) => n > 0).length}/2`;
  if (sab.type === 'gas') detail = `Scrubbers reset: ${Object.values(sab.fixed).filter(Boolean).length}/2`;
  if (sab.type === 'lights') detail = 'Fix the breaker panel in the Power Room';
  if (sab.type === 'comms') detail = 'Reset the relay in the Control Room';
  return (
    <div className={`sab-banner ${def.critical ? 'critical' : ''}`}>
      <b>
        {def.icon} {def.label}
        {left !== null ? ` · ${left}s` : ''}
      </b>
      <span>{detail}</span>
    </div>
  );
}

function Toasts() {
  const toasts = useGame((s) => s.toasts);
  return (
    <div className="toasts" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast ${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
