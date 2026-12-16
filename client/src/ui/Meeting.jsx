// Emergency meeting: intro splash → discussion → voting → result + ejection cutscene.
import { useEffect, useMemo, useRef, useState } from 'react';
import { TIMING } from '@shared/constants.js';
import { play } from '../audio/audio.js';
import { useGame, isGhost } from '../store/gameStore.js';
import { act, sendChat } from '../net/socket.js';
import { ShellIcon } from './ShellIcon.jsx';
import { useNow } from './useNow.js';

export function Meeting() {
  const g = useGame((s) => s.game);
  const myId = useGame((s) => s.myId);
  const ghost = useGame(isGhost);
  const now = useNow(200);
  const [pick, setPick] = useState(null);
  const [chatOpen, setChatOpen] = useState(false);
  const m = g?.meeting;
  useEffect(() => setPick(null), [m?.stage]);
  if (!g || g.phase !== 'meeting' || !m) return null;

  const left = Math.max(0, Math.ceil((m.stageEndsAt - now) / 1000));
  const players = g.players.filter((p) => !p.spectator && !p.left);
  const byId = Object.fromEntries(g.players.map((p) => [p.id, p]));
  const canVote = m.stage === 'voting' && !ghost && !m.myVote;
  const result = m.result;
  const resultAge = result ? now - (m.stageEndsAt - TIMING.resultMs) : 0;

  if (m.stage === 'intro') return <MeetingIntro m={m} byId={byId} />;
  if (m.stage === 'result' && resultAge > 2600) return <Ejection result={result} byId={byId} />;

  const vote = async (target) => {
    const r = await act('vote', { target });
    if (r.ok) setPick(null);
  };
  const votersFor = (target) => (result?.votes ? Object.entries(result.votes).filter(([, t]) => t === target).map(([v]) => byId[v]) : []);

  return (
    <div className="meeting">
      <div className="meeting-main panel">
        <header className="meeting-head">
          <div>
            <h2>{m.reason === 'report' ? 'Cracked shell reported' : 'Emergency meeting'}</h2>
            <small>
              Called by {byId[m.callerId]?.name ?? '—'}
              {m.victimId ? ` · ${byId[m.victimId]?.name} was found` : ''}
            </small>
          </div>
          <div className={`stage-timer ${m.stage}`}>
            <span>{m.stage === 'discussion' ? 'Discuss' : m.stage === 'voting' ? 'Vote' : 'Results'}</span>
            <b>{m.stage === 'result' ? '' : `${left}s`}</b>
          </div>
        </header>
        <div className="vote-grid">
          {players.map((p) => {
            const dead = !p.alive;
            const isPick = pick === p.id;
            const voters = votersFor(p.id);
            const count = result?.counts?.[p.id] ?? 0;
            return (
              <div
                key={p.id}
                className={`vote-card ${dead ? 'dead' : ''} ${p.id === myId ? 'me' : ''} ${canVote && !dead ? 'votable' : ''} ${isPick ? 'picked' : ''} ${m.myVote === p.id ? 'my-vote' : ''}`}
                onClick={() => canVote && !dead && setPick(isPick ? null : p.id)}
              >
                <ShellIcon skin={p.skin} size={38} dead={dead} />
                <div className="vote-name">
                  <b className={p.role === 'mimic' && g.you.role === 'mimic' ? 'red' : ''}>{p.name}</b>
                  <small>
                    {p.id === m.callerId ? '📣 caller' : ''}
                    {p.voted ? ' ✓ voted' : ''}
                    {!p.connected ? ' · away' : ''}
                  </small>
                </div>
                {isPick && (
                  <div className="vote-confirm" onClick={(e) => e.stopPropagation()}>
                    <button className="yes" onClick={() => vote(p.id)} aria-label={`Vote ${p.name}`}>
                      ✓
                    </button>
                    <button className="no" onClick={() => setPick(null)} aria-label="Cancel">
                      ✕
                    </button>
                  </div>
                )}
                {result && (
                  <div className="voters">
                    {result.votes ? voters.map((v) => <ShellIcon key={v.id} skin={v.skin} size={18} />) : count > 0 && <em>{count}</em>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <footer className="meeting-foot">
          {m.stage === 'voting' && !ghost && (
            <button className={`secondary skip ${m.myVote === 'skip' ? 'on' : ''}`} disabled={!canVote} onClick={() => vote('skip')}>
              Skip vote
            </button>
          )}
          {result && (
            <div className="voters skip-voters">
              Skipped: {result.votes ? votersFor('skip').map((v) => <ShellIcon key={v.id} skin={v.skin} size={18} />) : result.counts?.skip ?? 0}
            </div>
          )}
          {ghost && <span className="ghost-note">Spirits cannot vote — but you can whisper to other spirits.</span>}
          {m.stage === 'discussion' && !ghost && <span className="ghost-note">Discuss first — voting opens in {left}s.</span>}
          <button className="secondary chat-toggle" onClick={() => setChatOpen(!chatOpen)}>
            💬 Chat
          </button>
        </footer>
      </div>
      <Chat open={chatOpen} onClose={() => setChatOpen(false)} ghost={ghost} />
    </div>
  );
}

function Chat({ open, onClose, ghost }) {
  const chat = useGame((s) => s.chat);
  const myId = useGame((s) => s.myId);
  const [text, setText] = useState('');
  const list = useRef();
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [chat, open]);
  const send = () => {
    if (!text.trim()) return;
    sendChat(text);
    setText('');
  };
  return (
    <aside className={`meeting-chat panel ${open ? 'open' : ''}`}>
      <div className="chat-head">
        <b>{ghost ? 'Spirit whispers' : 'Discussion'}</b>
        <button className="chip icon chat-close" onClick={onClose} aria-label="Close chat">
          ✕
        </button>
      </div>
      <div className="chat-list" ref={list}>
        {chat.map((c) => (
          <div key={c.id} className={`chat-msg ${c.from === myId ? 'mine' : ''} ${c.dead ? 'dead' : ''}`}>
            <ShellIcon skin={c.skin} size={22} ghost={c.dead} />
            <div>
              <b>{c.name}</b>
              <p>{c.text}</p>
            </div>
          </div>
        ))}
        {!chat.length && <p className="chat-empty">Who did you see? Where were you?</p>}
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          send();
        }}
      >
        <input value={text} maxLength={140} placeholder={ghost ? 'Whisper to spirits…' : 'Say something…'} onChange={(e) => setText(e.target.value)} />
        <button className="primary small" type="submit">
          Send
        </button>
      </form>
    </aside>
  );
}

function MeetingIntro({ m, byId }) {
  const caller = byId[m.callerId];
  const victim = m.victimId ? byId[m.victimId] : null;
  return (
    <div className="splash meeting-intro">
      <div className="siren-flash" />
      <h1>{m.reason === 'report' ? 'CRACKED SHELL REPORTED' : 'EMERGENCY MEETING'}</h1>
      <div className="intro-actors">
        {caller && (
          <div>
            <ShellIcon skin={caller.skin} size={72} />
            <span>{caller.name}</span>
          </div>
        )}
        {victim && (
          <div>
            <ShellIcon skin={victim.skin} size={72} dead />
            <span>{victim.name}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function Ejection({ result, byId }) {
  const ej = result?.ejectedId ? byId[result.ejectedId] : null;
  const line = useMemo(() => {
    if (!ej) return result?.tie ? 'Tied vote. No one was flushed.' : 'No one was flushed. (Skipped)';
    if (result.wasMimic === null) return `${ej.name} was flushed down the outfall.`;
    return result.wasMimic ? `${ej.name} was a Mimic.` : `${ej.name} was not a Mimic.`;
  }, [ej, result]);
  const [typed, setTyped] = useState('');
  useEffect(() => {
    if (ej) play('eject');
  }, [ej]);
  useEffect(() => {
    let i = 0;
    const id = setInterval(() => {
      i++;
      setTyped(line.slice(0, i));
      if (i >= line.length) clearInterval(id);
    }, 45);
    return () => clearInterval(id);
  }, [line]);
  return (
    <div className="splash ejection">
      <div className="eject-water" />
      {ej && (
        <div className="eject-turtle">
          <ShellIcon skin={ej.skin} size={96} />
        </div>
      )}
      <h2>{typed}</h2>
      {result?.mimicsLeft !== null && result?.mimicsLeft !== undefined && typed.length === line.length && (
        <p>
          {result.mimicsLeft} Mimic{result.mimicsLeft === 1 ? '' : 's'} remain{result.mimicsLeft === 1 ? 's' : ''}.
        </p>
      )}
    </div>
  );
}
