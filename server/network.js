import os from 'node:os';

/** IPv4 LAN addresses of this machine, most likely Wi-Fi/Ethernet first. */
export function getLanAddresses() {
  const out = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family !== 'IPv4' || a.internal) continue;
      // Virtual adapters (WSL, Hyper-V, VirtualBox, Docker) are rarely reachable by phones.
      const virtual = /vEthernet|VirtualBox|VMware|docker|WSL|Hyper-V|Loopback/i.test(name);
      const privateRange = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      out.push({ ip: a.address, score: (privateRange ? 2 : 0) + (virtual ? -3 : 0) + (a.address.startsWith('192.168.') ? 1 : 0) });
    }
  }
  return out.sort((x, y) => y.score - x.score).map((x) => x.ip);
}
