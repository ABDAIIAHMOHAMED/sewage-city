// Dev-only: render one minigame standalone — http://localhost:5173/?mg=pipes
import { useState } from 'react';
import { MINIGAMES } from './minigames/index.js';

export function MinigameGallery({ kind }) {
  const [done, setDone] = useState(false);
  const Game = MINIGAMES[kind];
  return (
    <div className="panel-backdrop">
      <div className="panel modal" role="dialog">
        <div className="modal-head">
          <div>
            <h3>Minigame · {kind}</h3>
            <small>{done ? 'onDone fired ✓' : Object.keys(MINIGAMES).join(' · ')}</small>
          </div>
        </div>
        <div className="modal-body">{Game ? <Game onDone={() => setDone(true)} taskId="sample" taskName="Reroute Power" station="pump-valve-a" /> : <p>Unknown minigame</p>}</div>
      </div>
    </div>
  );
}
