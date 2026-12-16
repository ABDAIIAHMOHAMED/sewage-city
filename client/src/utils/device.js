export function detectDevice() {
  const mm = (q) => typeof window !== 'undefined' && window.matchMedia?.(q).matches;
  const coarse = mm('(pointer: coarse)');
  const fine = mm('(pointer: fine)');
  const touch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
  const minSide = Math.min(window.screen?.width ?? 1920, window.screen?.height ?? 1080);
  let device = 'desktop';
  if (coarse && minSide < 600) device = 'phone';
  else if (coarse || (touch && !fine)) device = 'tablet';
  return { device, touch: device !== 'desktop' || (touch && !fine) };
}

export function autoQuality(device) {
  if (device === 'phone') return 'low';
  if (device === 'tablet') return 'medium';
  const cores = navigator.hardwareConcurrency ?? 8;
  return cores <= 4 ? 'medium' : 'high';
}

export const storage = {
  get(key, fallback) {
    try {
      const v = window.localStorage.getItem(`sewage:${key}`);
      return v === null ? fallback : JSON.parse(v);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      window.localStorage.setItem(`sewage:${key}`, JSON.stringify(value));
    } catch {
      /* private mode / blocked storage */
    }
  },
};
