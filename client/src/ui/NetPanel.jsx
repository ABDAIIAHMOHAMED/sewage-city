import { useGame } from '../store/gameStore.js';
import { ShellIcon } from './ShellIcon.jsx';

const DEVICE_ICON = { desktop: '🖥', tablet: '▭', phone: '📱' };
const STATUS = { menu: 'on menu', lobby: 'in lobby', match: 'in match', away: 'reconnecting' };

export function NetStatus({ compact = false }) {
  const net = useGame((s) => s.net);
  const label = net.status === 'connected' ? 'Connected' : net.status === 'connecting' ? 'Connecting…' : 'Offline';
  const count = net.players.filter((p) => p.status !== 'menu').length;
  return (
    <div className={`net-status ${net.status}`}>
      <i className="dot" />
      <span>{compact ? `${count}/${net.maxPlayers}` : label}</span>
      {net.ping !== null && <span className="ping">{net.ping} ms</span>}
    </div>
  );
}

export function NetPanel() {
  const net = useGame((s) => s.net);
  const playing = net.players.filter((p) => p.status !== 'menu').length;
  return (
    <div className="net">
      <div className="net-head">
        <h3>Sewer network</h3>
        <NetStatus />
      </div>
      <ul className="players">
        {net.players.map((p) => (
          <li key={p.id} className={p.socketId === net.id ? 'me' : ''}>
            <ShellIcon skin={p.skin} size={20} />
            <span className="pname">{p.name}</span>
            <span className="pstatus">{STATUS[p.status] ?? ''}</span>
            <span className="pdev" title={p.device}>
              {DEVICE_ICON[p.device] ?? ''}
            </span>
            {p.socketId === net.id && <span className="you">you</span>}
          </li>
        ))}
        {!net.players.length && <li className="empty">Nobody in the sewers yet…</li>}
      </ul>
      <p className="count">
        {playing}/{net.maxPlayers} turtles in the game · {net.players.length - playing} on the menu
      </p>
    </div>
  );
}
