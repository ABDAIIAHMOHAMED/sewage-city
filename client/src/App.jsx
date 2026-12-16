import { GameCanvas } from './scene/GameCanvas.jsx';
import { StartScreen } from './ui/StartScreen.jsx';
import { Hud } from './ui/Hud.jsx';
import { TouchControls } from './ui/TouchControls.jsx';
import { RotatePrompt } from './ui/RotatePrompt.jsx';
import { Panels } from './ui/Panels.jsx';
import { Meeting } from './ui/Meeting.jsx';
import { Overlays } from './ui/Overlays.jsx';
import { useGame } from './store/gameStore.js';
import { MinigameGallery } from './ui/MinigameGallery.jsx';
import { ModelViewer } from './ui/ModelViewer.jsx';

const galleryKind = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('mg') : null;
if (import.meta.env.DEV) window.__sewer = Object.assign(window.__sewer ?? {}, { store: useGame });

const viewerUrl = import.meta.env.DEV ? new URLSearchParams(window.location.search).get('model') : null;

export function App() {
  if (galleryKind) return <MinigameGallery kind={galleryKind} />;
  if (viewerUrl) {
    const q = new URLSearchParams(window.location.search);
    return <ModelViewer url={viewerUrl} view={q.get('view')} ortho={q.get('ortho') === '1'} />;
  }
  return <GameApp />;
}

function GameApp() {
  const screen = useGame((s) => s.screen);
  const touch = useGame((s) => s.touch);
  const device = useGame((s) => s.device);
  const phase = useGame((s) => s.game?.phase);
  const prefs = useGame((s) => s.prefs);
  const style = { '--touch-scale': prefs.touch.scale, '--touch-opacity': prefs.touch.opacity };
  const cls = `${prefs.touch.leftHanded ? 'left-handed' : ''} ${prefs.reduceMotion ? 'reduce-motion' : ''}`;
  return (
    <div className={`app device-${device} screen-${screen} phase-${phase ?? 'none'} ${cls}`} style={style}>
      <GameCanvas />
      <div className="vignette" />
      {screen === 'start' && <StartScreen />}
      {screen === 'game' && (
        <>
          {touch && <TouchControls />}
          <Hud />
          <Panels />
          <Meeting />
          <Overlays />
          {device === 'phone' && phase !== 'meeting' && <RotatePrompt />}
        </>
      )}
    </div>
  );
}
