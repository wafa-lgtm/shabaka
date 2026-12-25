// What the show commands print. The layout follows the output of real devices.
import { broadcastOf, int, lenOf, netOf, wildcard, toIp } from './ip.ts';
import { ciscoMac, midName } from './names.ts';
import { isLoopback, isSvi, type Config, type Device, type Net, type Rule } from './net.ts';

const pad = (s: string | number, n: number) => String(s).padEnd(n);
const SERVICES: Record<number, string> = { 80: 'www', 22: '22', 23: 'telnet', 53: 'domain', 443: '443' };
const status = (net: Net, d: Device, n: string) => { const p = d.cfg.ports[n]; const up = net.isUp(d, n); return [p.err ? 'down (err-disabled)' : !p.on ? 'administratively down' : up ? 'up' : 'down', up ? 'up' : 'down']; };
const range = (l: number[]) => { const s = [...l].sort((a, b) => a - b); const out: string[] = []; for (let i = 0; i < s.length; i++) { let j = i; while (s[j + 1] === s[j] + 1) j++; out.push(j > i ? `${s[i]}-${s[j]}` : `${s[i]}`); i = j; } return out.join(','); };
const host = (ip: string, w: string) => (w === '255.255.255.255' ? 'any' : w === '0.0.0.0' ? `host ${ip}` : `${ip} ${w}`);
export const isStandard = (name: string) => +name >= 1 && +name <= 99;
export const ruleText = (name: string, r: Rule) => isStandard(name) ? `${r.permit ? 'permit' : 'deny'} ${host(r.src, r.srcWild)}`
  : `${r.permit ? 'permit' : 'deny'} ${r.proto} ${host(r.src, r.srcWild)} ${host(r.dst, r.dstWild)}${r.port == null ? '' : ` eq ${SERVICES[r.port] ?? r.port}`}`;

export function running(d: Device, c: Config = d.cfg): string {
  const o: string[] = ['!', `hostname ${c.hostname}`, '!'];
  const hide = (s: string) => (c.encrypt ? `7 ${[...s].map((x, i) => ((x.charCodeAt(0) ^ (i * 7 + 13)) & 255).toString(16).padStart(2, '0')).join('').toUpperCase()}` : s);
  const lock = (s: string) => `9 $9$${[...s].reduce((h, x) => (h * 31 + x.charCodeAt(0)) >>> 0, 7).toString(36)}...`;
  if (c.encrypt) o.unshift('service password-encryption');
  if (c.secret) o.push(`enable secret ${lock(c.secret)}`);
  if (c.password) o.push(`enable password ${hide(c.password)}`);
  for (const [a, b] of c.excluded) o.push(`ip dhcp excluded-address ${a}${a === b ? '' : ` ${b}`}`);
  for (const [n, p] of Object.entries(c.pools)) { o.push(`ip dhcp pool ${n}`); if (p.net) o.push(` network ${p.net} ${p.mask}`); if (p.router) o.push(` default-router ${p.router}`); if (p.dns) o.push(` dns-server ${p.dns}`); }
  if (c.domain) o.push(`ip domain-name ${c.domain}`);
  for (const [u, s] of Object.entries(c.users)) o.push(`username ${u} secret ${lock(s)}`);
  if (d.kind === 'switch' && c.routing) o.push('ip routing');
  for (const [v, s] of Object.entries(c.stp)) o.push(s.off ? `no spanning-tree vlan ${v}` : `spanning-tree vlan ${v} priority ${s.priority}`);
  for (const [v, n] of Object.entries(c.vlans)) if (v !== '1') o.push(`vlan ${v}`, ` name ${n}`);
  o.push('!');
  for (const p of Object.values(c.ports)) {
    o.push(`interface ${p.name}`);
    if (p.desc) o.push(` description ${p.desc}`);
    if (p.tag != null) o.push(` encapsulation dot1Q ${p.tag}${p.native ? ' native' : ''}`);
    if (d.kind === 'switch' && !isSvi(p.name)) {
      if (p.mode === 'trunk') { o.push(' switchport mode trunk'); if (p.nativeVlan !== 1) o.push(` switchport trunk native vlan ${p.nativeVlan}`); if (p.allowed) o.push(` switchport trunk allowed vlan ${range(p.allowed)}`); }
      else if (p.vlan !== 1) o.push(` switchport access vlan ${p.vlan}`, ' switchport mode access');
      if (p.secure) { o.push(' switchport port-security'); if (p.secure.max !== 1) o.push(` switchport port-security maximum ${p.secure.max}`); if (p.secure.violation !== 'shutdown') o.push(` switchport port-security violation ${p.secure.violation}`); if (p.secure.sticky) o.push(' switchport port-security mac-address sticky', ...p.secure.macs.map((m) => ` switchport port-security mac-address sticky ${ciscoMac(m)}`)); }
    } else o.push(p.ip ? ` ip address ${p.ip} ${p.mask}` : ' no ip address');
    if (p.helper) o.push(` ip helper-address ${p.helper}`);
    if (p.aclIn) o.push(` ip access-group ${p.aclIn} in`);
    if (p.aclOut) o.push(` ip access-group ${p.aclOut} out`);
    if (p.nat) o.push(` ip nat ${p.nat}`);
    if (p.cost) o.push(` ip ospf cost ${p.cost}`);
    if (!p.on) o.push(' shutdown');
    o.push('!');
  }
  if (c.ospf) { o.push(`router ospf ${c.ospf.id}`); if (c.ospf.routerId) o.push(` router-id ${c.ospf.routerId}`); for (const p of c.ospf.passive) o.push(` passive-interface ${p}`); for (const n of c.ospf.networks) o.push(` network ${n.net} ${n.wild} area ${n.area}`); if (c.ospf.originate) o.push(' default-information originate'); o.push('!'); }
  if (c.gateway && d.kind === 'switch') o.push(`ip default-gateway ${c.gateway}`);
  for (const [n, x] of Object.entries(c.natPools)) o.push(`ip nat pool ${n} ${x.from} ${x.to} prefix-length 24`);
  for (const n of c.natLists) o.push(`ip nat inside source list ${n.acl} ${n.pool ? `pool ${n.pool}` : `interface ${n.out}`}${n.overload ? ' overload' : ''}`);
  for (const n of c.natStatic) o.push(`ip nat inside source static ${n.local} ${n.global}`);
  for (const r of c.routes) o.push(`ip route ${r.net} ${toIp(r.len ? 2 ** 32 - 2 ** (32 - r.len) : 0)} ${[r.out, r.via].filter(Boolean).join(' ')}${r.ad === 1 ? '' : ` ${r.ad}`}`);
  for (const [n, l] of Object.entries(c.acls)) for (const r of l) o.push(`access-list ${n} ${ruleText(n, r)}`);
  if (c.banner) o.push(`banner motd ^C${c.banner}^C`);
  for (const [name, l] of [['line con 0', c.con], ['line vty 0 4', c.vty]] as const) { o.push(name); if (l.password) o.push(` password ${hide(l.password)}`); if (l.login) o.push(l.login === 'local' ? ' login local' : ' login'); if ('transport' in l && l.transport !== 'all') o.push(` transport input ${l.transport}`); }
  return [...o, '!', 'end'].join('\n');
}

export const interfaceBrief = (net: Net, d: Device) => [`${pad('Interface', 23)}${pad('IP-Address', 16)}OK? Method ${pad('Status', 22)}Protocol`,
  ...Object.values(d.cfg.ports).map((p) => { const [a, b] = status(net, d, p.name); return `${pad(p.name, 23)}${pad(p.ip ?? 'unassigned', 16)}YES ${pad(p.ip ? 'manual' : 'unset', 6)} ${pad(a, 22)}${b}`; })].join('\n');

export function interfaces(net: Net, d: Device, only?: string) {
  return Object.values(d.cfg.ports).filter((p) => !only || p.name === only).map((p) => {
    const [a, b] = status(net, d, p.name);
    return [`${p.name} is ${a}, line protocol is ${b}`, `  Hardware is ${isSvi(p.name) ? 'EtherSVI' : isLoopback(p.name) ? 'Loopback' : 'Ethernet'}, address is ${ciscoMac(p.mac)}`, p.desc && `  Description: ${p.desc}`, p.ip && `  Internet address is ${p.ip}/${lenOf(p.mask!)}`, `  MTU 1500 bytes, BW ${p.name.startsWith('F') ? 100000 : 1000000} Kbit/sec`].filter(Boolean).join('\n');
  }).join('\n');
}
export const vlanBrief = (net: Net, d: Device) => ['VLAN Name                             Status    Ports', '---- -------------------------------- --------- -------------------------------',
  ...Object.entries(d.cfg.vlans).flatMap(([v, n]) => {
    const ports = Object.values(d.cfg.ports).filter((p) => !isSvi(p.name) && p.mode === 'access' && p.vlan === +v).map((p) => midName(p.name));
    const rows: string[] = [];
    for (let i = 0; i === 0 || i < ports.length; i += 4) rows.push((i ? ' '.repeat(48) : `${pad(v, 5)}${pad(n, 33)}${pad('active', 10)}`) + ports.slice(i, i + 4).join(', '));
    return rows;
  })].join('\n');
export function trunks(net: Net, d: Device) {
  const t = Object.values(d.cfg.ports).filter((p) => p.mode === 'trunk' && net.isUp(d, p.name));
  if (!t.length) return '';
  const known = Object.keys(d.cfg.vlans).map(Number);
  return [`${pad('Port', 12)}${pad('Mode', 13)}${pad('Encapsulation', 15)}${pad('Status', 14)}Native vlan`, ...t.map((p) => `${pad(midName(p.name), 12)}${pad('on', 13)}${pad('802.1q', 15)}${pad('trunking', 14)}${p.nativeVlan}`), '',
    `${pad('Port', 12)}Vlans allowed on trunk`, ...t.map((p) => `${pad(midName(p.name), 12)}${p.allowed ? range(p.allowed) : '1-4094'}`), '',
    `${pad('Port', 12)}Vlans allowed and active in management domain`, ...t.map((p) => `${pad(midName(p.name), 12)}${range(known.filter((v) => !p.allowed || p.allowed.includes(v))) || 'none'}`)].join('\n');
}
export const macTable = (d: Device) => ['          Mac Address Table', '-------------------------------------------', '', 'Vlan    Mac Address       Type        Ports', '----    -----------       --------    -----',
  ...[...d.macs].map(([k, port]) => { const [v, m] = k.split(' '); return `${v.padStart(4)}    ${pad(ciscoMac(m), 18)}${pad('DYNAMIC', 12)}${midName(port)}`; })].join('\n');
export const arpTable = (d: Device) => [`${pad('Protocol', 10)}${pad('Address', 17)}${pad('Hardware Addr', 16)}${pad('Type', 6)}Interface`,
  ...Object.values(d.cfg.ports).filter((p) => p.ip && !isLoopback(p.name)).map((p) => [p.ip!, p.mac, p.name]).concat([...d.arp].map(([ip, a]) => [ip, a.mac, a.port])).map(([ip, m, p]) => `${pad('Internet', 10)}${pad(ip, 17)}${pad(ciscoMac(m), 16)}${pad('ARPA', 6)}${p}`)].join('\n');

export function routeTable(net: Net, d: Device) {
  if (!d.cfg.routing) return `Default gateway is ${d.cfg.gateway ?? 'not set'}`;
  const all = net.routes(d);
  const def = all.find((r) => r.len === 0);
  const line = (r: typeof all[number]) => {
    const code = pad(r.code + (r.len === 0 && r.code === 'S' ? '*' : ''), 9);
    if (r.code === 'C' || r.code === 'L') return `${code}${r.net}/${r.len} is directly connected, ${r.out}`;
    if (r.code === 'S' && !r.via) return `${code}${r.net}/${r.len} is directly connected, ${r.out}`;
    return `${code}${r.net}/${r.len} [${r.ad}/${r.metric}] via ${r.via}${r.code.startsWith('O') ? `, 00:01:00, ${r.out}` : ''}`;
  };
  return ['Codes: L - local, C - connected, S - static, O - OSPF, E2 - OSPF external type 2', '       * - candidate default', '', def ? `Gateway of last resort is ${def.via ?? '0.0.0.0'} to network 0.0.0.0` : 'Gateway of last resort is not set', '', ...all.map(line)].join('\n');
}
export function spanningTree(net: Net, d: Device, only?: number) {
  return Object.keys(d.cfg.vlans).map(Number).filter((v) => !only || v === only).map((v) => {
    if (d.cfg.stp[v]?.off) return `Spanning tree instance for VLAN${String(v).padStart(4, '0')} does not exist.`;
    const t = net.tree(v), me = t.best.get(d.id);
    if (!me || !net.vlanPorts(d, v).length) return '';
    const isRoot = me.root === t.bid(d);
    const split = (b: string) => [+b.slice(0, 6), ciscoMac(b.slice(6))];
    const [rp, rm] = split(me.root), [p, m] = split(t.bid(d));
    return [`VLAN${String(v).padStart(4, '0')}`, '  Spanning tree enabled protocol ieee', `  Root ID    Priority    ${rp}`, `             Address     ${rm}`, isRoot ? '             This bridge is the root' : `             Cost        ${me.cost}\n             Port        ${me.port}`,
      `  Bridge ID  Priority    ${p}  (priority ${+p - v} sys-id-ext ${v})`, `             Address     ${m}`, '', 'Interface        Role Sts Cost      Type', '---------------- ---- --- --------- --------',
      ...net.vlanPorts(d, v).map((x) => { const role = t.roles.get(`${d.id} ${x.name}`) ?? 'Desg'; return `${pad(midName(x.name), 17)}${role} ${role === 'Altn' ? 'BLK' : 'FWD'} ${pad(t.cost(x.name), 10)}P2p`; })].join('\n');
  }).filter(Boolean).join('\n\n') || 'No spanning tree instance exists.';
}
export const cdp = (net: Net, d: Device) => ['Device ID        Local Intrfce     Capability  Platform  Port ID',
  ...Object.values(d.cfg.ports).flatMap((p) => { const l = net.isUp(d, p.name) && net.link(d.id, p.name); const o = l && net.dev(l.id); return l && o && (o.kind === 'router' || o.kind === 'switch') ? [`${pad(o.cfg.hostname, 17)}${pad(midName(p.name), 18)}${pad(o.kind === 'router' ? 'R' : 'S', 12)}${pad(o.kind === 'router' ? 'Router' : 'Switch', 10)}${midName(l.port)}`] : []; })].join('\n');
export const ospfNeighbors = (net: Net, d: Device) => ['Neighbor ID     Pri   State           Dead Time   Address         Interface',
  ...net.ospfNeighbors(d).map((n) => `${pad(n.routerId, 16)}${pad(1, 6)}${pad('FULL/  -', 16)}${pad('00:00:35', 12)}${pad(n.ip, 16)}${n.out}`)].join('\n');
export const dhcpBinding = (d: Device) => ['IP address       Client-ID/Hardware address   Lease expiration        Type', ...[...d.leases].map(([m, l]) => `${pad(l.ip, 17)}${pad(ciscoMac(m), 29)}${pad('1 day', 24)}Automatic`)].join('\n');
export const natTable = (d: Device) => [`${pad('Pro', 5)}${pad('Inside global', 24)}${pad('Inside local', 24)}Outside global`, ...d.cfg.natStatic.map((s) => `${pad('---', 5)}${pad(s.global, 24)}${pad(s.local, 24)}---`), ...d.nat.map((n) => `${pad(n.proto, 5)}${pad(`${n.global}:${n.globalKey}`, 24)}${pad(`${n.local}:${n.localKey}`, 24)}${n.remote}`)].join('\n');
export const accessLists = (d: Device) => Object.entries(d.cfg.acls).map(([n, l]) => [`${isStandard(n) ? 'Standard' : 'Extended'} IP access list ${n}`, ...l.map((r, i) => `    ${(i + 1) * 10} ${ruleText(n, r)}${r.hits ? ` (${r.hits} matches)` : ''}`)].join('\n')).join('\n');
export const portSecurity = (d: Device) => ['Secure Port  MaxSecureAddr  CurrentAddr  Status         Security Action', ...Object.values(d.cfg.ports).filter((p) => p.secure).map((p) => `${pad(midName(p.name), 13)}${pad(p.secure!.max, 15)}${pad(p.secure!.macs.length, 13)}${pad(p.err ? 'Secure-shutdown' : 'Secure-up', 15)} ${p.secure!.violation}`)].join('\n');
export const describeNet = (ip: string, mask: string) => { const len = lenOf(mask)!; return { net: netOf(ip, len), broadcast: broadcastOf(ip, len), wild: wildcard(mask), hosts: Math.max(0, 2 ** (32 - len) - 2), n: int(ip) }; };
