import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { SKINS } from '@shared/constants.js';
import { useGame } from '../store/gameStore.js';
import { NetPanel } from './NetPanel.jsx';
import { enterFullscreen, requestWakeLock } from './screen.js';
import { joinGame } from '../net/socket.js';
import { Settings } from './Settings.jsx';
import { MODEL_CREDIT } from '../characters/glbTurtle.js';

const QUALITY_OPTIONS = [
  ['auto', 'Auto'],
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];

export function StartScreen() {
  const name = useGame((s) => s.name);
  const skin = useGame((s) => s.skin);
  const setName = useGame((s) => s.setName);
  const setSkin = useGame((s) => s.setSkin);
  const qualitySetting = useGame((s) => s.qualitySetting);
  const quality = useGame((s) => s.quality);
  const setQualitySetting = useGame((s) => s.setQualitySetting);
  const device = useGame((s) => s.device);
  const joining = useGame((s) => s.joining);
  const joinError = useGame((s) => s.joinError);
  const taken = useGame((s) => s.net.takenSkins);
  const phase = useGame((s) => s.net.phase);
  const online = useGame((s) => s.net.status === 'connected');
  const current = SKINS.find((s) => s.id === skin);
  const inMatch = phase === 'playing' || phase === 'meeting';
  const [settingsOpen, setSettingsOpen] = useState(false);

  const play = async () => {
    if (joining) return;
    if (device !== 'desktop') enterFullscreen();
    requestWakeLock();
    await joinGame();
  };

  return (
    <div className="start">
      <section className="panel start-main">
        <header className="brand">
          <h1>
            SEWAGE <span>CITY</span>
          </h1>
          <p>Shellworkers keep the city flowing. One of them is a Mimic.</p>
        </header>

        <label className="field">
          <span>Your name</span>
          <input value={name} maxLength={16} placeholder="Shellworker" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && play()} />
        </label>

        <div className="field">
          <span>
            Turtle — <b>{current?.name}</b>
          </span>
          <div className="skins" role="radiogroup" aria-label="Turtle skin">
            {SKINS.map((s) => (
              <button
                key={s.id}
                role="radio"
                aria-checked={s.id === skin}
                className={`skin ${s.id === skin ? 'active' : ''} ${taken.includes(s.id) ? 'taken' : ''}`}
                style={{ '--shell': s.shell, '--shell-light': s.shellLight, '--skin': s.skin, '--helmet': s.helmet }}
                onClick={() => setSkin(s.id)}
                title={taken.includes(s.id) ? `${s.name} (taken)` : s.name}
              >
                <i className="skin-swatch" />
                <em>{s.name}</em>
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span>
            Graphics {qualitySetting === 'auto' && <small>(auto → {quality})</small>}
          </span>
          <div className="segmented">
            {QUALITY_OPTIONS.map(([id, label]) => (
              <button key={id} className={qualitySetting === id ? 'active' : ''} onClick={() => setQualitySetting(id)}>
                {label}
              </button>
            ))}
          </div>
        </div>

        <button className="primary" onClick={play} disabled={!online || joining}>
          {joining ? 'Joining…' : inMatch ? 'Join as spectator' : 'Enter the sewers'}
        </button>
        <button className="secondary" onClick={() => setSettingsOpen(true)}>
          ⚙ Controls, audio & accessibility
        </button>
        {joinError && <p className="hint error">{joinError}</p>}
        {inMatch && !joinError && <p className="hint">A match is running — you will watch as a spirit and play the next round.</p>}
        <p className="hint">{device === 'desktop' ? 'WASD move · Mouse look · Shift run · Space jump · E use · M map' : 'Left thumb moves · Right thumb looks · Push the stick fully to run'}</p>
        <p className="credit">
          Turtle model: “{MODEL_CREDIT.title}” by{' '}
          <a href={MODEL_CREDIT.url} target="_blank" rel="noreferrer">
            {MODEL_CREDIT.author}
          </a>
          ,{' '}
          <a href={MODEL_CREDIT.licenseUrl} target="_blank" rel="noreferrer">
            {MODEL_CREDIT.license}
          </a>{' '}
          (modified)
        </p>
      </section>

      <aside className="panel start-net">
        <NetPanel />
        <JoinCard />
      </aside>
      {settingsOpen && <Settings onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}

function JoinCard() {
  const net = useGame((s) => s.net);
  const [qr, setQr] = useState(null);
  const url = net.lan ? net.joinUrls[0] : null;
  useEffect(() => {
    if (!url) return setQr(null);
    QRCode.toDataURL(url, { margin: 1, width: 220, color: { dark: '#0b0d0e', light: '#e9e2cf' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [url]);

  if (!net.lan) {
    return (
      <div className="join">
        <h3>Invite players</h3>
        <p>
          Only this device can join right now. Restart with <code>npm run dev -- --host</code> so phones and laptops on the same Wi-Fi can play.
        </p>
      </div>
    );
  }
  return (
    <div className="join">
      <h3>Invite players</h3>
      <p>Same Wi-Fi → scan or open:</p>
      {qr && <img className="qr" src={qr} alt={`QR code for ${url}`} width={150} height={150} />}
      {net.joinUrls.map((u) => (
        <code key={u} className="url">
          {u}
        </code>
      ))}
    </div>
  );
}
