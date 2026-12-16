// Fullscreen + screen wake lock helpers (best effort: LAN http is not a secure
// context, so Wake Lock is often unavailable — failures are silently ignored).

export function enterFullscreen() {
  const el = document.documentElement;
  try {
    const req = el.requestFullscreen ?? el.webkitRequestFullscreen;
    if (req && !document.fullscreenElement) req.call(el, { navigationUI: 'hide' })?.catch?.(() => {});
  } catch {
    /* not supported (e.g. iPhone Safari) */
  }
}

export function exitFullscreen() {
  try {
    if (document.fullscreenElement) document.exitFullscreen?.();
  } catch {
    /* ignore */
  }
}

export const fullscreenSupported = () => !!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);

let lock = null;
export async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !lock) {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener?.('release', () => (lock = null));
    }
  } catch {
    lock = null;
  }
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && document.body.dataset.playing === '1') requestWakeLock();
});
