// 2D city map generated from shared/map.js (used by the minimap, admin map and sabotage menu).
import { ROOMS, TUNNEL, resolveTunnels } from '@shared/map.js';

const tunnels = resolveTunnels();
const pad = 3;
const minX = Math.min(...ROOMS.map((r) => r.x - r.w / 2)) - pad;
const maxX = Math.max(...ROOMS.map((r) => r.x + r.w / 2)) + pad;
const minZ = Math.min(...ROOMS.map((r) => r.z - r.d / 2)) - pad;
const maxZ = Math.max(...ROOMS.map((r) => r.z + r.d / 2)) + pad;
export const MAP_BOUNDS = { minX, maxX, minZ, maxZ };

const SHORT = {
  junction: 'Junction',
  northHall: 'N. Cistern',
  reservoir: 'Reservoir',
  filtration: 'Filtration',
  treatment: 'Treatment',
  lab: 'Lab',
  storage: 'Storage',
  control: 'Control',
  power: 'Power',
  southHall: 'S. Cistern',
  pump: 'Pump Stn',
  outfall: 'Outfall',
  catacombs: 'Catacombs',
};
export const shortName = (id) => SHORT[id] ?? id;

/**
 * @param {{ roomClass?: (room) => string, onRoom?: (room) => void, children?: any, roomExtra?: (room) => any }} props
 * Children are rendered in world coordinates (x, z) inside the SVG.
 */
export function MapView({ roomClass, onRoom, roomExtra, children, className = '', viewBox }) {
  return (
    <svg className={`map-svg ${className}`} viewBox={viewBox ?? `${minX} ${minZ} ${maxX - minX} ${maxZ - minZ}`} preserveAspectRatio="xMidYMid meet">
      <rect x={minX} y={minZ} width={maxX - minX} height={maxZ - minZ} fill="#0c1011" rx="3" />
      {tunnels.map((t) =>
        t.axis === 'z' ? (
          <rect key={t.id} x={t.x - TUNNEL.width / 2} y={t.from} width={TUNNEL.width} height={t.to - t.from} className="map-tunnel" />
        ) : (
          <rect key={t.id} x={t.from} y={t.z - TUNNEL.width / 2} width={t.to - t.from} height={TUNNEL.width} className="map-tunnel" />
        ),
      )}
      {ROOMS.map((r) => (
        <g key={r.id} onClick={onRoom ? () => onRoom(r) : undefined} className={`map-room ${roomClass?.(r) ?? ''}`}>
          <rect x={r.x - r.w / 2} y={r.z - r.d / 2} width={r.w} height={r.d} rx="1" />
          <text x={r.x} y={r.z - r.d / 2 + 3.4} textAnchor="middle">
            {shortName(r.id)}
          </text>
          {roomExtra?.(r)}
        </g>
      ))}
      {children}
    </svg>
  );
}
