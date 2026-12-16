// Settings: graphics, controls (rebinding, sensitivity, touch layout, gamepad), audio & voice, accessibility.
import { useEffect, useState } from 'react';
import { useGame, DEFAULT_KEYS } from '../store/gameStore.js';
import { NetPanel } from './NetPanel.jsx';
import { enterFullscreen, exitFullscreen, fullscreenSupported } from './screen.js';
import { leaveGame } from '../net/socket.js';
import { actionHandlers, input } from '../input/input.js';
import { enableVoice, disableVoice, voiceSupported, voiceState, setTalking } from '../net/voice.js';
import { play } from '../audio/audio.js';
import { MODEL_CREDIT } from '../characters/glbTurtle.js';

const QUALITY_OPTIONS = [
  ['auto', 'Auto'],
  ['low', 'Low'],
  ['medium', 'Medium'],
  ['high', 'High'],
];
const KEY_ACTIONS = [
  ['forward', 'Move forward'],
  ['back', 'Move back'],
  ['left', 'Move left'],
  ['right', 'Move right'],
  ['run', 'Run (hold)'],
  ['jump', 'Jump'],
  ['use', 'Use / task'],
  ['report', 'Report body'],
  ['kill', 'Kill / Shield'],
  ['vent', 'Drain / Shift'],
  ['map', 'Map / Sabotage'],
  ['talk', 'Push to talk'],
];

export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return { Space: 'Space', ShiftLeft: 'Shift', ShiftRight: 'R-Shift', ControlLeft: 'Ctrl', AltLeft: 'Alt', Tab: 'Tab', CapsLock: 'Caps' }[code] ?? code.replace('Arrow', '↑');
}

export function Settings({ onClose }) {
  const [tab, setTab] = useState('graphics');
  const inGame = useGame((s) => s.screen === 'game');
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="panel sheet settings" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h3>Settings</h3>
          <button className="chip icon" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="tabs" role="tablist">
          {[
            ['graphics', 'Graphics'],
            ['controls', 'Controls'],
            ['audio', 'Audio & voice'],
            ['access', 'Accessibility'],
          ].map(([id, label]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="tab-body">
          {tab === 'graphics' && <GraphicsTab />}
          {tab === 'controls' && <ControlsTab />}
          {tab === 'audio' && <AudioTab />}
          {tab === 'access' && <AccessTab />}
        </div>
        <div className="row-buttons">
          <button className="secondary" onClick={onClose}>
            Resume
          </button>
          {inGame && (
            <button
              className="secondary danger"
              onClick={() => {
                onClose();
                leaveGame();
              }}
            >
              Leave game
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function GraphicsTab() {
  const prefs = useGame((s) => s.prefs);
  const setPrefs = useGame((s) => s.setPrefs);
  const qualitySetting = useGame((s) => s.qualitySetting);
  const quality = useGame((s) => s.quality);
  const setQualitySetting = useGame((s) => s.setQualitySetting);
  const openPanel = useGame((s) => s.openPanel);
  const toggleSettings = useGame((s) => s.toggleSettings);
  const inGame = useGame((s) => s.screen === 'game');
  return (
    <>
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
        <small className="muted">High: soft shadows, live reflections, ambient occlusion. Low: fastest, for phones.</small>
      </div>
      <div className="field">
        <span>Character model</span>
        <div className="segmented two">
          {[
            ['monk', 'Turtle Monk'],
            ['classic', 'Classic (code-built)'],
          ].map(([id, label]) => (
            <button key={id} className={prefs.characterModel === id ? 'active' : ''} onClick={() => setPrefs({ characterModel: id })}>
              {label}
            </button>
          ))}
        </div>
        <small className="muted">
          “{MODEL_CREDIT.title}” by{' '}
          <a href={MODEL_CREDIT.url} target="_blank" rel="noreferrer">
            {MODEL_CREDIT.author}
          </a>{' '}
          ·{' '}
          <a href={MODEL_CREDIT.licenseUrl} target="_blank" rel="noreferrer">
            {MODEL_CREDIT.license}
          </a>{' '}
          · {MODEL_CREDIT.note}
        </small>
      </div>
      <div className="row-buttons">
        {fullscreenSupported() && (
          <button className="secondary" onClick={() => (document.fullscreenElement ? exitFullscreen() : enterFullscreen())}>
            Toggle fullscreen
          </button>
        )}
        {inGame && (
          <button
            className="secondary"
            onClick={() => {
              toggleSettings(false);
              openPanel({ type: 'host' });
            }}
          >
            Match rules
          </button>
        )}
      </div>
      <NetPanel />
    </>
  );
}

function Slider({ label, value, min, max, step, onChange, format = (v) => v }) {
  return (
    <label className="slider-row">
      <span>{label}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(+e.target.value)} />
      <b>{format(value)}</b>
    </label>
  );
}

function Toggle({ label, value, onChange, hint }) {
  return (
    <div className="setting">
      <span>
        {label}
        {hint && <small className="muted"> · {hint}</small>}
      </span>
      <button className={`toggle ${value ? 'on' : ''}`} onClick={() => onChange(!value)}>
        {value ? 'On' : 'Off'}
      </button>
    </div>
  );
}

function ControlsTab() {
  const prefs = useGame((s) => s.prefs);
  const setPrefs = useGame((s) => s.setPrefs);
  const touch = useGame((s) => s.touch);
  const [waiting, setWaiting] = useState(null);
  const [pad, setPad] = useState(input.pad.connected);
  useEffect(() => {
    const id = setInterval(() => setPad(input.pad.connected || [...(navigator.getGamepads?.() ?? [])].some(Boolean)), 500);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    if (!waiting) return undefined;
    actionHandlers.capture = (e) => {
      e.preventDefault();
      if (e.code !== 'Escape') setPrefs({ keys: { [waiting]: e.code } });
      setWaiting(null);
      return true;
    };
    return () => {
      actionHandlers.capture = null;
    };
  }, [waiting, setPrefs]);
  return (
    <>
      <Slider label="Look sensitivity" value={prefs.sensitivity} min={0.3} max={2.5} step={0.05} onChange={(v) => setPrefs({ sensitivity: v })} format={(v) => `${v.toFixed(2)}×`} />
      <Toggle label="Invert look up/down" value={prefs.invertY} onChange={(v) => setPrefs({ invertY: v })} />
      <h4>Keyboard</h4>
      <div className="keybinds">
        {KEY_ACTIONS.map(([id, label]) => {
          const dupe = Object.entries(prefs.keys).some(([k, c]) => k !== id && c === prefs.keys[id]);
          return (
            <div key={id} className="setting">
              <span>{label}</span>
              <button className={`key-btn ${waiting === id ? 'waiting' : ''} ${dupe ? 'dupe' : ''}`} onClick={() => setWaiting(id)}>
                {waiting === id ? 'Press a key…' : keyLabel(prefs.keys[id])}
              </button>
            </div>
          );
        })}
      </div>
      <button className="secondary small" onClick={() => setPrefs({ keys: DEFAULT_KEYS })}>
        Reset keys
      </button>
      <h4>Touch controls{!touch && <small className="muted"> (for phones & tablets)</small>}</h4>
      <Slider label="Button size" value={prefs.touch.scale} min={0.7} max={1.5} step={0.05} onChange={(v) => setPrefs({ touch: { scale: v } })} format={(v) => `${Math.round(v * 100)}%`} />
      <Slider label="Opacity" value={prefs.touch.opacity} min={0.3} max={1} step={0.05} onChange={(v) => setPrefs({ touch: { opacity: v } })} format={(v) => `${Math.round(v * 100)}%`} />
      <Toggle label="Left-handed layout" hint="stick on the right" value={prefs.touch.leftHanded} onChange={(v) => setPrefs({ touch: { leftHanded: v } })} />
      <h4>Gamepad</h4>
      <p className="muted small-text">
        {pad ? '🎮 Gamepad connected. ' : 'Connect a gamepad and press any button. '}Left stick move · Right stick look · A jump · X use · B report · Y kill · LB drain · RB map · LT talk · RT run · Start menu
      </p>
    </>
  );
}

function AudioTab() {
  const prefs = useGame((s) => s.prefs);
  const setPrefs = useGame((s) => s.setPrefs);
  const [, rerender] = useState(0);
  const pct = (v) => `${Math.round(v * 100)}%`;
  const vol = (k) => (v) => setPrefs({ volume: { [k]: v } });
  return (
    <>
      <Slider label="Master" value={prefs.volume.master} min={0} max={1} step={0.05} onChange={vol('master')} format={pct} />
      <Slider label="Music" value={prefs.volume.music} min={0} max={1} step={0.05} onChange={vol('music')} format={pct} />
      <Slider label="Effects" value={prefs.volume.sfx} min={0} max={1} step={0.05} onChange={vol('sfx')} format={pct} />
      <Slider label="Voices" value={prefs.volume.voice} min={0} max={1.5} step={0.05} onChange={vol('voice')} format={pct} />
      <button className="secondary small" onClick={() => play('taskDone')}>
        Test sound
      </button>
      <h4>Proximity voice chat</h4>
      {!voiceSupported() && (
        <p className="muted small-text">
          Browsers only allow the microphone on secure pages. Start the game with <code>npm run dev:secure -- --host</code> and open the <b>https://</b> address (accept the
          certificate warning once).
        </p>
      )}
      <Toggle
        label="Voice chat"
        hint="hear turtles near you"
        value={voiceState.enabled}
        onChange={async (v) => {
          if (v) await enableVoice();
          else disableVoice();
          rerender((n) => n + 1);
        }}
      />
      <Toggle
        label="Push to talk"
        hint={`hold ${keyLabel(prefs.keys.talk)} or the Talk button`}
        value={prefs.voice.pushToTalk}
        onChange={(v) => {
          setPrefs({ voice: { pushToTalk: v } });
          if (voiceState.enabled) setTalking(!v);
        }}
      />
    </>
  );
}

function AccessTab() {
  const prefs = useGame((s) => s.prefs);
  const setPrefs = useGame((s) => s.setPrefs);
  const resetPrefs = useGame((s) => s.resetPrefs);
  return (
    <>
      <Toggle label="Colour-blind labels" hint="letters on turtles & name tags" value={prefs.colorblind} onChange={(v) => setPrefs({ colorblind: v })} />
      <Toggle label="Sound captions" hint="alarms, sirens, splashes" value={prefs.captions} onChange={(v) => setPrefs({ captions: v })} />
      <Toggle label="Reduce motion" hint="calmer animations" value={prefs.reduceMotion} onChange={(v) => setPrefs({ reduceMotion: v })} />
      <button className="secondary small" onClick={resetPrefs}>
        Reset all preferences
      </button>
    </>
  );
}
