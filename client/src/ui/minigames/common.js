import { useCallback, useEffect, useRef } from 'react';

/** Convert a pointer event to SVG viewBox coordinates. */
export function useSvgPoint(svgRef) {
  return useCallback(
    (e) => {
      const svg = svgRef.current;
      if (!svg) return { x: 0, y: 0 };
      const pt = svg.createSVGPoint();
      pt.x = e.clientX;
      pt.y = e.clientY;
      const m = svg.getScreenCTM();
      const p = m ? pt.matrixTransform(m.inverse()) : pt;
      return { x: p.x, y: p.y };
    },
    [svgRef],
  );
}

/** requestAnimationFrame loop with dt (seconds). */
export function useRaf(fn, active = true) {
  const ref = useRef(fn);
  ref.current = fn;
  useEffect(() => {
    if (!active) return undefined;
    let id;
    let last = performance.now();
    const loop = (t) => {
      const dt = Math.min(0.05, (t - last) / 1000);
      last = t;
      ref.current(dt, t / 1000);
      id = requestAnimationFrame(loop);
    };
    id = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(id);
  }, [active]);
}

export const rand = (a, b) => a + Math.random() * (b - a);
export const shuffle = (arr) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

/** Call once. */
export function useOnce(fn) {
  const done = useRef(false);
  return useCallback(
    (...args) => {
      if (done.current) return;
      done.current = true;
      fn(...args);
    },
    [fn],
  );
}
