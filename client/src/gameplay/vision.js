import { useGame, isGhost } from '../store/gameStore.js';

/** How far the local player can see other turtles (meters). */
export function visionRadius(gs = useGame.getState()) {
  const g = gs.game;
  if (!g || g.phase === 'lobby' || g.phase === 'ended' || isGhost(gs)) return Infinity;
  const mimic = g.you.role === 'mimic';
  let r = mimic ? g.settings.mimicVision : g.settings.crewVision;
  if (g.sabotage?.type === 'lights' && !mimic) r = Math.min(r, 4.5);
  return r;
}
