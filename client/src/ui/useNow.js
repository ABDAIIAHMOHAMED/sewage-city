import { useEffect, useState } from 'react';
import { serverNow } from '../store/gameStore.js';

/** Server-synced "now" that re-renders every `ms`. */
export function useNow(ms = 250) {
  const [t, setT] = useState(serverNow);
  useEffect(() => {
    const id = setInterval(() => setT(serverNow()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return t;
}
