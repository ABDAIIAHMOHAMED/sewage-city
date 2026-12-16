import './shaders/fogChunks.js'; // must patch shader chunks before any material compiles
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.jsx';
import { connectNet } from './net/socket.js';
import { attachDesktopInput } from './input/input.js';
import { useGame } from './store/gameStore.js';
import { initAudio } from './audio/audio.js';
import './styles.css';
import './game-ui.css';

connectNet();
attachDesktopInput();

document.addEventListener('pointerlockchange', () => useGame.getState().setPointerLocked(!!document.pointerLockElement));
// Browsers only start audio after a user gesture: the first tap/click/key starts the sewer soundscape.
const startAudio = () => initAudio();
window.addEventListener('pointerdown', startAudio, { once: true });
window.addEventListener('keydown', startAudio, { once: true });
// Block pinch-zoom / double-tap zoom gestures on iOS during play.
document.addEventListener('gesturestart', (e) => e.preventDefault());

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
