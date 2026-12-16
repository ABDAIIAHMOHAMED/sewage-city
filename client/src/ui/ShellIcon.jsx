import { skinById } from '@shared/constants.js';
import { useGame } from '../store/gameStore.js';

/** Top-down turtle avatar in the player's skin colours (+ letter label in colour-blind mode). */
export function ShellIcon({ skin, size = 40, dead = false, ghost = false, className = '' }) {
  const s = skinById(skin);
  const letters = useGame((st) => st.prefs.colorblind);
  return (
    <svg className={`shell-icon ${dead ? 'dead' : ''} ${ghost ? 'ghost' : ''} ${className}`} width={size} height={size} viewBox="0 0 40 40" aria-label={s.name} role="img">
      {/* flippers */}
      {[
        [9, 13, -30],
        [31, 13, 30],
        [11, 29, 30],
        [29, 29, -30],
      ].map(([x, y, r], i) => (
        <ellipse key={i} cx={x} cy={y} rx="4.2" ry="2.6" transform={`rotate(${r} ${x} ${y})`} fill={s.skin} />
      ))}
      <ellipse cx="20" cy="35" rx="1.6" ry="2.6" fill={s.skin} />
      {/* head + helmet */}
      <ellipse cx="20" cy="6.5" rx="4" ry="4.4" fill={s.skin} />
      <path d="M 16 6 A 4 4 0 0 1 24 6 Z" fill={s.helmet} />
      {/* carapace */}
      <ellipse cx="20" cy="21" rx="11" ry="12.5" fill={s.shell} stroke={s.shellDark} strokeWidth="1.2" />
      <path d="M 20 9.5 L 20 32.5 M 13 14 L 27 14 M 10 21 L 30 21 M 13 28 L 27 28" stroke={s.shellDark} strokeWidth="0.9" opacity="0.8" />
      <ellipse cx="20" cy="21" rx="4.2" ry="5" fill={s.shellLight} opacity="0.35" />
      {letters && (
        <text x="20" y="25.5" textAnchor="middle" fontSize="13" fontWeight="900" fill="#fff" stroke="#000" strokeWidth="2.5" paintOrder="stroke">
          {s.name[0]}
        </text>
      )}
      {dead && <path d="M 11 12 L 29 30 M 29 12 L 11 30" stroke="#ff4a3a" strokeWidth="3" strokeLinecap="round" />}
    </svg>
  );
}
