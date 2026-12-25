// A small network that runs in memory: PCs, servers, switches and routers.
//
// Every frame crosses its cables one hop at a time, and every device decides from its own
// configuration and tables only. `trace` records each hop and each drop with its reason, so the
// page can replay what happened. Nothing here knows about the page, so Node can test it.
import { broadcastOf, inNet, int, lenOf, maskOf, netOf, toIp, wildMatch } from './ip.ts';

export type Kind = 'pc' | 'server' | 'switch' | 'router';
export interface Port {
  name: string; mac: string; on: boolean; desc?: string; err?: boolean;
  ip?: string; mask?: string; tag?: number; native?: boolean; helper?: string; cost?: number;
  nat?: 'inside' | 'outside'; aclIn?: string; aclOut?: string;
  mode: 'access' | 'trunk'; vlan: number; nativeVlan: number; allowed?: number[];
  secure?: { max: number; violation: 'shutdown' | 'restrict' | 'protect'; sticky: boolean; macs: string[] };
}
export interface Rule { permit: boolean; proto: string; src: string; srcWild: string; dst: string; dstWild: string; port?: number; hits: number }
export interface Config {
  hostname: string; ports: Record<string, Port>; routing: boolean;
  gateway?: string; dns?: string; dhcp?: boolean;
  routes: { net: string; len: number; via?: string; out?: string; ad: number }[];
  vlans: Record<string, string>; stp: Record<string, { priority?: number; off?: boolean }>;
  ospf?: { id: number; routerId?: string; networks: { net: string; wild: string; area: number }[]; passive: string[]; originate?: boolean };
  pools: Record<string, { net?: string; mask?: string; router?: string; dns?: string }>; excluded: [string, string][];
  acls: Record<string, Rule[]>; natLists: { acl: string; out?: string; pool?: string; overload: boolean }[]; natPools: Record<string, { from: string; to: string }>; natStatic: { local: string; global: string }[];
  secret?: string; password?: string; users: Record<string, string>; domain?: string; keys?: boolean; encrypt?: boolean; banner?: string;
  con: { password?: string; login?: 'line' | 'local' }; vty: { password?: string; login?: 'line' | 'local'; transport: 'ssh' | 'telnet' | 'all' | 'none' };
  records: Record<string, string>; http?: string;
}
export interface NatEntry { proto: string; local: string; localKey: number; global: string; globalKey: number; remote: string }
export interface Device {
  id: string; kind: Kind; x: number; y: number; cfg: Config; saved?: string;
  arp: Map<string, { mac: string; port: string }>; macs: Map<string, string>; leases: Map<string, { ip: string; pool: string }>; nat: NatEntry[];
  wait: { ip: string; port: string; pkt: Packet; own: boolean }[]; inbox: Packet[];
}
export interface Cable { a: string; ap: string; b: string; bp: string }
export interface Packet {
  src: string; dst: string; ttl: number; proto: 'icmp' | 'udp' | 'tcp';
  type?: 'echo' | 'reply' | 'unreachable' | 'expired' | 'prohibited' | 'port'; id?: number; orig?: Packet;
  sport?: number; dport?: number; flags?: string; dhcp?: Dhcp; dns?: { name: string; ip?: string }; text?: string;
}
interface Dhcp { op: 'DISCOVER' | 'OFFER' | 'REQUEST' | 'ACK'; mac: string; ip?: string; mask?: string; router?: string; dns?: string; relay?: string }
export interface Frame { src: string; dst: string; tag?: number; arp?: { op: 'ask' | 'tell'; ip: string; mac: string; target: string }; pkt?: Packet }
export type Reason = 'no-ip' | 'no-gateway' | 'gateway-outside' | 'no-route' | 'arp' | 'ttl' | 'acl' | 'port-down' | 'nowhere' | 'vlan-missing' | 'tag' | 'host-forward' | 'closed' | 'secure' | 'storm' | 'no-pool' | 'pool-empty' | 'no-dns' | 'name' | 'no-lease';
export type Event =
  | { t: number; hop: true; cable: number; from: string; fromPort: string; to: string; toPort: string; frame: Frame }
  | { t: number; hop: false; dev: string; port?: string; why: Reason; ip?: string; vlan?: number; name?: string; frame?: Frame };
export type Drop = Extract<Event, { hop: false }>;
export interface Route { code: string; net: string; len: number; via?: string; out: string; ad: number; metric: number }
export interface Saved { devices: { id: string; kind: Kind; x: number; y: number; cfg: Config; saved?: string }[]; cables: Cable[]; count: number }

const ALL = 'ffffffffffff';
const EVERYONE = '255.255.255.255';
const LIMIT = 3000;

export const isSvi = (name: string) => name.startsWith('Vlan');
export const isLoopback = (name: string) => name.startsWith('Loopback');
export const parentOf = (name: string) => name.split('.')[0];
const newPort = (name: string, mac: string, on: boolean): Port => ({ name, mac, on, mode: 'access', vlan: 1, nativeVlan: 1 });

export class Net {
  devices = new Map<string, Device>();
  cables: Cable[] = [];
  trace: Event[] = [];
  storm = false;
  private count = 0;
  private now = 0;
  private hops = 0;
  private queue: { t: number; cable: number; from: string; fromPort: string; to: string; toPort: string; frame: Frame }[] = [];
  private recording = true;
  private ids = 1;
  private memo = new Map<string, unknown>();

  // Building

  private mac() { return '02005e' + (++this.count).toString(16).padStart(6, '0'); }
  add(kind: Kind, x: number, y: number, id?: string): Device {
    const prefix = { pc: 'PC', server: 'Server', switch: 'SW', router: 'R' }[kind];
    let n = 1;
    while (!id && this.devices.has(prefix + n)) n++;
    id ??= prefix + n;
    const names = kind === 'router' ? ['GigabitEthernet0/0', 'GigabitEthernet0/1', 'GigabitEthernet0/2']
      : kind === 'switch' ? [...Array.from({ length: 24 }, (_, i) => `FastEthernet0/${i + 1}`), 'GigabitEthernet0/1', 'GigabitEthernet0/2', 'Vlan1'] : ['Ethernet0'];
    const cfg: Config = {
      hostname: kind === 'router' ? 'Router' : kind === 'switch' ? 'Switch' : id, routing: kind === 'router',
      ports: Object.fromEntries(names.map((p) => [p, newPort(p, this.mac(), kind !== 'router' && p !== 'Vlan1')])),
      routes: [], vlans: { 1: 'default' }, stp: {}, pools: {}, excluded: [], acls: {}, natLists: [], natPools: {}, natStatic: [], users: {}, con: {}, vty: { transport: 'all' }, records: {},
    };
    const d = this.wake({ id, kind, x, y, cfg });
    this.touch();
    return d;
  }
  private wake(d: { id: string; kind: Kind; x: number; y: number; cfg: Config; saved?: string }): Device {
    const dev: Device = { ...d, arp: new Map(), macs: new Map(), leases: new Map(), nat: [], wait: [], inbox: [] };
    this.devices.set(d.id, dev);
    return dev;
  }
  remove(id: string) { this.devices.delete(id); this.cables = this.cables.filter((c) => c.a !== id && c.b !== id); this.touch(); }
  dev(id: string): Device { const d = this.devices.get(id); if (!d) throw new Error(`No device called ${id}`); return d; }
  /** The virtual interface, loopback or sub-interface with this name, made on first use. */
  port(d: Device, name: string): Port {
    return d.cfg.ports[name] ??= newPort(name, name.includes('.') ? d.cfg.ports[parentOf(name)].mac : this.mac(), true);
  }
  freePorts(id: string) {
    const used = new Set(this.cables.flatMap((c) => [c.a === id ? c.ap : '', c.b === id ? c.bp : '']));
    return Object.keys(this.dev(id).cfg.ports).filter((p) => !used.has(p) && !isSvi(p) && !isLoopback(p) && !p.includes('.'));
  }
  connect(a: string, b: string, ap = this.freePorts(a)[0], bp = this.freePorts(b)[0]) {
    if (a === b) throw new Error('A cable needs two devices');
    if (!this.freePorts(a).includes(ap) || !this.freePorts(b).includes(bp)) throw new Error(`No free port for ${a} ${ap ?? ''} to ${b} ${bp ?? ''}`);
    this.cables.push({ a, ap, b, bp });
    this.touch();
  }
  disconnect(i: number) { this.cables.splice(i, 1); this.touch(); }
  /** Call after any change to a configuration or a cable. */
  touch() { this.memo.clear(); for (const d of this.devices.values()) d.macs.clear(); }
  private once<T>(key: string, make: () => T): T {
    if (!this.memo.has(key)) this.memo.set(key, make());
    return this.memo.get(key) as T;
  }
  save(): Saved { return structuredClone({ devices: [...this.devices.values()].map(({ id, kind, x, y, cfg, saved }) => ({ id, kind, x, y, cfg, saved })), cables: this.cables, count: this.count }); }
  static load(s: Saved): Net {
    const n = new Net();
    const c = structuredClone(s);
    n.count = c.count; n.cables = c.cables;
    for (const d of c.devices) n.wake(d);
    return n;
  }
  restart(d: Device, cfg: Config) { d.cfg = cfg; d.arp.clear(); d.leases.clear(); d.nat = []; this.touch(); }

  // Links and layer 2

  link(id: string, port: string) {
    const i = this.cables.findIndex((c) => (c.a === id && c.ap === port) || (c.b === id && c.bp === port));
    if (i < 0) return;
    const c = this.cables[i];
    return c.a === id && c.ap === port ? { i, id: c.b, port: c.bp } : { i, id: c.a, port: c.ap };
  }
  isUp(d: Device, name: string): boolean {
    return this.once(`up ${d.id} ${name}`, () => {
      const p = d.cfg.ports[name];
      if (!p?.on || p.err) return false;
      if (isLoopback(name)) return true;
      if (isSvi(name)) { const v = +name.slice(4); return !!d.cfg.vlans[v] && this.vlanPorts(d, v).length > 0; }
      if (name.includes('.')) return this.isUp(d, parentOf(name));
      const l = this.link(d.id, name);
      const q = l && this.dev(l.id).cfg.ports[l.port];
      return !!q?.on && !q.err;
    });
  }
  private carries(p: Port, vlan: number) { return p.mode === 'access' ? p.vlan === vlan : !p.allowed || p.allowed.includes(vlan); }
  /** Physical switch ports that are up and carry the VLAN. */
  vlanPorts(d: Device, vlan: number) { return Object.values(d.cfg.ports).filter((p) => !isSvi(p.name) && this.carries(p, vlan) && this.isUp(d, p.name)); }
  private ingress(p: Port, tag?: number) { return p.mode === 'access' ? (tag == null || tag === p.vlan ? p.vlan : null) : this.carries(p, tag ?? p.nativeVlan) ? tag ?? p.nativeVlan : null; }
  private egressTag(p: Port, vlan: number) { return p.mode === 'trunk' && vlan !== p.nativeVlan ? vlan : undefined; }

  /** Spanning tree of one VLAN: the root, each switch's cost, and the role of every port between switches. */
  tree(vlan: number) {
    return this.once(`stp ${vlan}`, () => {
      const nodes = [...this.devices.values()].filter((d) => d.kind === 'switch' && d.cfg.vlans[vlan] && !d.cfg.stp[vlan]?.off);
      const bid = (d: Device) => String((d.cfg.stp[vlan]?.priority ?? 32768) + vlan).padStart(6, '0') + d.cfg.ports.Vlan1.mac;
      const cost = (p: string) => (p.startsWith('G') ? 4 : 19);
      const links = this.cables.flatMap((c) => {
        const a = nodes.find((d) => d.id === c.a), b = nodes.find((d) => d.id === c.b);
        return a && b && this.isUp(a, c.ap) && this.carries(a.cfg.ports[c.ap], vlan) && this.carries(b.cfg.ports[c.bp], vlan) ? [{ a, ap: c.ap, b, bp: c.bp }] : [];
      });
      const best = new Map(nodes.map((d) => [d.id, { root: bid(d), cost: 0, port: '', via: '' }]));
      const rank = (x: { root: string; cost: number; via: string }) => `${x.root} ${String(x.cost).padStart(6, '0')} ${x.via}`;
      const order = (d: Device, p: string) => String(Object.keys(d.cfg.ports).indexOf(p)).padStart(3, '0');
      for (let i = 0, moved = true; moved && i <= nodes.length; i++) {
        moved = false;
        for (const l of links) for (const [me, mp, you, yp] of [[l.a, l.ap, l.b, l.bp], [l.b, l.bp, l.a, l.ap]] as const) {
          const y = best.get(you.id)!;
          const offer = { root: y.root, cost: y.cost + cost(mp), port: mp as string, via: bid(you) + order(you, yp) };
          if (rank(offer) < rank(best.get(me.id)!) && offer.root < bid(me)) { best.set(me.id, offer); moved = true; }
        }
      }
      const roles = new Map<string, 'Root' | 'Desg' | 'Altn'>();
      for (const l of links) {
        const key = (d: Device, p: string) => `${String(best.get(d.id)!.cost).padStart(6, '0')} ${bid(d)} ${order(d, p)}`;
        const aWins = key(l.a, l.ap) < key(l.b, l.bp);
        for (const [d, p, wins] of [[l.a, l.ap, aWins], [l.b, l.bp, !aWins]] as const) roles.set(`${d.id} ${p}`, wins ? 'Desg' : best.get(d.id)!.port === p ? 'Root' : 'Altn');
      }
      return { best, roles, bid, cost };
    });
  }
  isBlocked(d: Device, port: string, vlan: number) { return this.tree(vlan).roles.get(`${d.id} ${port}`) === 'Altn'; }

  private transmit(d: Device, port: string, frame: Frame) {
    const l = this.link(d.id, port);
    if (!l || !this.isUp(d, port)) return this.drop(d, 'port-down', { port });
    if (++this.hops > LIMIT) { if (!this.storm) { this.storm = true; this.drop(d, 'storm'); } return; }
    this.queue.push({ t: this.now + 1, cable: l.i, from: d.id, fromPort: port, to: l.id, toPort: l.port, frame });
  }
  private drop(d: Device, why: Reason, more: Partial<Drop> = {}) { if (this.recording) this.trace.push({ t: this.now, hop: false, dev: d.id, why, ...more }); }

  private run() {
    do {
      for (let e; (e = this.queue.shift());) {
        this.now = e.t;
        if (this.storm) { this.queue = []; break; }
        if (this.recording && this.trace.length < 400) this.trace.push({ ...e, hop: true });
        this.receive(this.dev(e.to), e.toPort, e.frame);
      }
      for (const d of this.devices.values()) {
        const left = d.wait;
        d.wait = [];
        for (const w of left) {
          this.drop(d, 'arp', { ip: w.ip, port: w.port });
          if (!w.own && !w.pkt.orig) this.complain(d, w.pkt, 'unreachable');
        }
      }
    } while (this.queue.length);
  }
  /** Starts a new recording. Every action a person takes goes through here. */
  private begin(record = true) { this.queue = []; this.hops = 0; this.storm = false; this.recording = record; if (record) { this.trace = []; this.now = 0; } }

  private receive(d: Device, port: string, f: Frame) {
    if (d.kind === 'switch') return this.bridge(d, port, f);
    const p = Object.values(d.cfg.ports).find((x) => parentOf(x.name) === port && x.on && (x.tag == null ? x.name === port && f.tag == null : x.native ? f.tag == null : x.tag === f.tag));
    if (!p) { if (f.tag != null || d.cfg.ports[port]) this.drop(d, 'tag', { port, vlan: f.tag }); return; }
    this.hear(d, p, f);
  }
  private bridge(d: Device, port: string, f: Frame) {
    const p = d.cfg.ports[port];
    const vlan = this.ingress(p, f.tag);
    if (vlan == null) return this.drop(d, 'tag', { port, vlan: f.tag });
    if (!d.cfg.vlans[vlan]) return this.drop(d, 'vlan-missing', { port, vlan });
    if (this.isBlocked(d, port, vlan)) return;
    if (p.secure && !p.secure.macs.includes(f.src)) {
      if (p.secure.macs.length < p.secure.max) p.secure.macs.push(f.src);
      else {
        this.drop(d, 'secure', { port, name: f.src });
        if (p.secure.violation === 'shutdown') { p.err = true; this.touch(); }
        return;
      }
    }
    d.macs.set(`${vlan} ${f.src}`, port);
    this.switchFrame(d, vlan, { ...f, tag: undefined }, port);
  }
  private switchFrame(d: Device, vlan: number, f: Frame, from?: string) {
    const svi = d.cfg.ports[`Vlan${vlan}`];
    if (from && svi && this.isUp(d, svi.name) && (f.dst === ALL || f.dst === svi.mac)) { this.hear(d, svi, f); if (f.dst === svi.mac) return; }
    const known = f.dst === ALL ? undefined : d.macs.get(`${vlan} ${f.dst}`);
    if (known === from && known) return;
    const outs = this.vlanPorts(d, vlan).filter((p) => p.name !== from && !this.isBlocked(d, p.name, vlan) && (!known || p.name === known));
    if (!outs.length) this.drop(d, 'nowhere', { vlan });
    for (const p of outs) this.transmit(d, p.name, { ...f, tag: this.egressTag(p, vlan) });
  }

  // Layer 3

  /** Sends a frame out of an interface that has an IP address. */
  private emit(d: Device, p: Port, f: Omit<Frame, 'src'>) {
    const frame: Frame = { ...f, src: p.mac };
    if (isSvi(p.name)) { const v = +p.name.slice(4); d.macs.delete(`${v} ${p.mac}`); this.switchFrame(d, v, frame); }
    else this.transmit(d, parentOf(p.name), { ...frame, tag: p.native ? undefined : p.tag });
  }
  l3(d: Device) { return Object.values(d.cfg.ports).filter((p) => p.ip && this.isUp(d, p.name)); }
  private owns(d: Device, ip: string) { return this.l3(d).some((p) => p.ip === ip); }

  private hear(d: Device, p: Port, f: Frame) {
    if (f.dst !== ALL && f.dst !== p.mac) return;
    if (f.arp) {
      const a = f.arp;
      const forMe = a.target === p.ip || (a.op === 'ask' && p.nat === 'outside' && (d.cfg.natStatic.some((s) => s.global === a.target) || Object.values(d.cfg.natPools).some((x) => int(a.target) >= int(x.from) && int(a.target) <= int(x.to))));
      if (!forMe) return;
      d.arp.set(a.ip, { mac: a.mac, port: p.name });
      if (a.op === 'ask') this.emit(d, p, { dst: a.mac, arp: { op: 'tell', ip: a.target, mac: p.mac, target: a.ip } });
      const ready = d.wait.filter((w) => w.ip === a.ip);
      d.wait = d.wait.filter((w) => w.ip !== a.ip);
      for (const w of ready) this.emit(d, d.cfg.ports[w.port], { dst: a.mac, pkt: w.pkt });
      return;
    }
    let k = f.pkt!;
    if (k.dhcp && (k.dst === EVERYONE || (k.dhcp.relay && this.owns(d, k.dst)))) return this.dhcp(d, p, k);
    if (p.aclIn && !this.allowed(d, p.aclIn, k)) { this.drop(d, 'acl', { port: p.name, name: p.aclIn, frame: f }); return this.complain(d, k, 'prohibited'); }
    if (p.nat === 'outside') k = this.natIn(d, k);
    if (this.owns(d, k.dst)) return this.deliver(d, k);
    if (k.dst === EVERYONE || (p.ip && k.dst === broadcastOf(p.ip, lenOf(p.mask!)!))) return;
    if (!d.cfg.routing) return this.drop(d, 'host-forward', { ip: k.dst });
    if (k.ttl <= 1) { this.drop(d, 'ttl', { ip: k.dst }); return this.complain(d, k, 'expired'); }
    this.send(d, { ...k, ttl: k.ttl - 1 }, p);
  }

  /** Routes a packet and sends it. `from` is set when the device only passes it on. */
  private send(d: Device, k: Packet, from?: Port): boolean {
    const r = this.lookup(d, k.dst);
    if (!r) {
      const has = this.l3(d).length > 0;
      const why: Reason = d.cfg.routing ? 'no-route' : !has ? 'no-ip' : !d.cfg.gateway ? 'no-gateway' : 'gateway-outside';
      this.drop(d, why, { ip: k.dst });
      if (from) this.complain(d, k, 'unreachable');
      return false;
    }
    const out = d.cfg.ports[r.out];
    if (from?.nat === 'inside' && out.nat === 'outside') k = this.natOut(d, k, out);
    if (from && out.aclOut && !this.allowed(d, out.aclOut, k)) { this.drop(d, 'acl', { port: out.name, name: out.aclOut }); this.complain(d, k, 'prohibited'); return false; }
    if (isLoopback(out.name)) { this.drop(d, 'no-route', { ip: k.dst }); return false; }
    const hop = r.via ?? k.dst;
    const known = d.arp.get(hop);
    if (known && known.port === out.name) this.emit(d, out, { dst: known.mac, pkt: k });
    else {
      d.wait.push({ ip: hop, port: out.name, pkt: k, own: !from });
      if (d.wait.filter((w) => w.ip === hop).length === 1) this.emit(d, out, { dst: ALL, arp: { op: 'ask', ip: out.ip!, mac: out.mac, target: hop } });
    }
    return true;
  }
  private originate(d: Device, k: Omit<Packet, 'src' | 'ttl'> & { ttl?: number; src?: string }) {
    if (this.owns(d, k.dst)) return this.deliver(d, { ...k, ttl: k.ttl ?? 255, src: k.src ?? k.dst } as Packet);
    const r = this.lookup(d, k.dst);
    const via = r && d.cfg.ports[r.out];
    return this.send(d, { ...k, ttl: k.ttl ?? (d.kind === 'pc' || d.kind === 'server' ? 128 : 255), src: k.src ?? via?.ip ?? '0.0.0.0' });
  }
  /** Tells the sender why its packet died. */
  private complain(d: Device, k: Packet, type: Packet['type']) {
    if (k.type && k.type !== 'echo') return;
    this.originate(d, { dst: k.src, proto: 'icmp', type, id: k.id, orig: k });
  }

  private deliver(d: Device, k: Packet) {
    if (k.proto === 'icmp') {
      if (k.type === 'echo') this.originate(d, { dst: k.src, src: k.dst, proto: 'icmp', type: 'reply', id: k.id });
      else d.inbox.push(k);
    } else if (k.proto === 'udp') {
      if (k.dport !== 53) { d.inbox.push(k); return; }
      if (d.kind !== 'server' || !Object.keys(d.cfg.records).length) { this.drop(d, 'closed', { name: '53' }); return this.complain(d, k, 'port'); }
      this.originate(d, { dst: k.src, src: k.dst, proto: 'udp', sport: 53, dport: k.sport, dns: { name: k.dns!.name, ip: d.cfg.records[k.dns!.name.toLowerCase()] } });
    } else if (k.flags === 'SYN') {
      const open = this.listens(d, k.dport!);
      if (!open) this.drop(d, 'closed', { name: String(k.dport) });
      this.originate(d, { dst: k.src, src: k.dst, proto: 'tcp', sport: k.dport, dport: k.sport, flags: open ? 'SYN-ACK' : 'RST' });
    } else if (k.flags === 'GET') this.originate(d, { dst: k.src, src: k.dst, proto: 'tcp', sport: k.dport, dport: k.sport, flags: 'DATA', text: d.cfg.http });
    else if (k.flags !== 'ACK') d.inbox.push(k);
  }
  listens(d: Device, port: number) {
    const c = d.cfg;
    if (port === 80) return d.kind === 'server' && c.http != null;
    if (d.kind !== 'router' && d.kind !== 'switch') return false;
    if (port === 22) return !!c.keys && c.vty.login === 'local' && Object.keys(c.users).length > 0 && ['ssh', 'all'].includes(c.vty.transport);
    return port === 23 && (c.vty.login === 'local' ? Object.keys(c.users).length > 0 : !!c.vty.password) && ['telnet', 'all'].includes(c.vty.transport);
  }

  private allowed(d: Device, name: string, k: Packet) {
    const rules = d.cfg.acls[name];
    if (!rules?.length) return true; // As on real devices, a list that does not exist lets everything pass.
    const hit = rules.find((r) => (r.proto === 'ip' || r.proto === k.proto) && wildMatch(k.src, r.src, r.srcWild) && wildMatch(k.dst, r.dst, r.dstWild) && (r.port == null || r.port === k.dport));
    if (hit) hit.hits++;
    return !!hit?.permit;
  }
  private natOut(d: Device, k: Packet, out: Port): Packet {
    const fixed = d.cfg.natStatic.find((s) => s.local === k.src);
    if (fixed) return { ...k, src: fixed.global };
    const list = d.cfg.natLists.find((n) => (!n.out || n.out === out.name) && d.cfg.acls[n.acl]?.length && this.allowed(d, n.acl, k));
    if (!list) return k;
    const key = k.proto === 'icmp' ? k.id! : k.sport!;
    let e = d.nat.find((n) => n.proto === k.proto && n.local === k.src && n.localKey === key);
    if (!e) {
      let global = out.ip!;
      if (list.pool) {
        const pool = d.cfg.natPools[list.pool];
        if (!pool) return k;
        global = pool.from;
        if (!list.overload) {
          const mine = d.nat.find((n) => n.local === k.src);
          const taken = new Set(d.nat.map((n) => n.global));
          let n = int(pool.from);
          while (!mine && n <= int(pool.to) && taken.has(toIp(n))) n++;
          if (!mine && n > int(pool.to)) return k;
          global = mine?.global ?? toIp(n);
        }
      }
      let g = key;
      while (d.nat.some((n) => n.proto === k.proto && n.global === global && n.globalKey === g)) g++;
      d.nat.push(e = { proto: k.proto, local: k.src, localKey: key, global, globalKey: g, remote: k.dst });
    }
    return k.proto === 'icmp' ? { ...k, src: e.global, id: e.globalKey } : { ...k, src: e.global, sport: e.globalKey };
  }
  private natIn(d: Device, k: Packet): Packet {
    const fixed = d.cfg.natStatic.find((s) => s.global === k.dst);
    if (fixed) return { ...k, dst: fixed.local };
    const key = k.orig ? (k.orig.proto === 'icmp' ? k.orig.id : k.orig.sport) : k.proto === 'icmp' ? k.id : k.dport;
    const e = d.nat.find((n) => n.proto === (k.orig?.proto ?? k.proto) && n.global === k.dst && n.globalKey === key);
    if (!e) return k;
    if (k.orig) return { ...k, dst: e.local, id: e.localKey, orig: { ...k.orig, src: e.local, ...(k.orig.proto === 'icmp' ? { id: e.localKey } : { sport: e.localKey }) } };
    return k.proto === 'icmp' ? { ...k, dst: e.local, id: e.localKey } : { ...k, dst: e.local, dport: e.localKey };
  }

  // Routing

  lookup(d: Device, ip: string): Route | undefined { return this.routes(d).filter((r) => r.code !== 'L' && inNet(ip, r.net, r.len)).sort((a, b) => b.len - a.len)[0]; }
  routes(d: Device): Route[] {
    return this.once(`routes ${d.id}`, () => {
      const list: Route[] = this.l3(d).flatMap((p) => { const len = lenOf(p.mask!)!; return [{ code: 'C', net: netOf(p.ip!, len), len, out: p.name, ad: 0, metric: 0 }, { code: 'L', net: p.ip!, len: 32, out: p.name, ad: 0, metric: 0 }]; });
      const connected = list.filter((r) => r.code === 'C');
      const near = (ip: string) => connected.find((r) => inNet(ip, r.net, r.len));
      if (!d.cfg.routing) {
        const g = d.cfg.gateway && near(d.cfg.gateway);
        return g ? [...list, { code: 'S', net: '0.0.0.0', len: 0, via: d.cfg.gateway, out: g.out, ad: 1, metric: 0 }] : list;
      }
      const more: Route[] = [];
      for (const s of d.cfg.routes) {
        if (s.out) { if (this.isUp(d, s.out) && d.cfg.ports[s.out]?.ip) more.push({ code: 'S', net: s.net, len: s.len, via: s.via, out: s.out, ad: s.ad, metric: 0 }); continue; }
        const direct = near(s.via!);
        const step = direct ? undefined : d.cfg.routes.find((o) => o !== s && o.via && inNet(s.via!, o.net, o.len) && near(o.via));
        if (direct) more.push({ code: 'S', net: s.net, len: s.len, via: s.via, out: direct.out, ad: s.ad, metric: 0 });
        else if (step) more.push({ code: 'S', net: s.net, len: s.len, via: step.via, out: near(step.via!)!.out, ad: s.ad, metric: 0 });
      }
      more.push(...this.ospfRoutes(d));
      const seen = new Map<string, Route>();
      for (const r of [...connected, ...more].sort((a, b) => a.ad - b.ad || a.metric - b.metric)) { const key = `${r.net}/${r.len}`; if (!seen.has(key)) seen.set(key, r); }
      return [...seen.values(), ...list.filter((r) => r.code === 'L')].sort((a, b) => int(a.net) - int(b.net) || a.len - b.len);
    });
  }

  /** Every interface with an address that shares this interface's layer 2 segment. */
  segment(d: Device, p: Port): { d: Device; p: Port }[] {
    const found: { d: Device; p: Port }[] = [];
    const seen = new Set<string>();
    const wire = (from: Device, port: string, tag?: number) => {
      const l = this.isUp(from, port) && this.link(from.id, port);
      if (!l) return;
      const to = this.dev(l.id);
      if (to.kind === 'switch') { const v = this.ingress(to.cfg.ports[l.port], tag); if (v != null) inside(to, v, l.port); return; }
      const q = Object.values(to.cfg.ports).find((x) => parentOf(x.name) === l.port && x.on && (x.tag == null ? x.name === l.port && tag == null : x.native ? tag == null : x.tag === tag));
      if (q?.ip) found.push({ d: to, p: q });
    };
    const inside = (sw: Device, vlan: number, from?: string) => {
      if (seen.has(`${sw.id} ${vlan}`) || !sw.cfg.vlans[vlan]) return;
      seen.add(`${sw.id} ${vlan}`);
      const svi = sw.cfg.ports[`Vlan${vlan}`];
      if (svi?.ip && from && this.isUp(sw, svi.name)) found.push({ d: sw, p: svi });
      for (const o of this.vlanPorts(sw, vlan)) if (o.name !== from) wire(sw, o.name, this.egressTag(o, vlan));
    };
    if (isSvi(p.name)) inside(d, +p.name.slice(4)); else if (!isLoopback(p.name)) wire(d, parentOf(p.name), p.native ? undefined : p.tag);
    return found;
  }
  ospfPorts(d: Device) {
    const o = d.cfg.ospf;
    if (!o || !d.cfg.routing) return [];
    return this.l3(d).flatMap((p) => { const n = o.networks.find((x) => wildMatch(p.ip!, x.net, x.wild)); return n ? [{ p, area: n.area, cost: p.cost ?? 1, passive: o.passive.includes(p.name) }] : []; });
  }
  routerId(d: Device) {
    const top = (list: Port[]) => list.map((p) => p.ip!).sort((a, b) => int(b) - int(a))[0];
    return d.cfg.ospf?.routerId ?? top(this.l3(d).filter((p) => isLoopback(p.name))) ?? top(this.l3(d)) ?? '0.0.0.0';
  }
  ospfNeighbors(d: Device) {
    return this.once(`ospf ${d.id}`, () => this.ospfPorts(d).filter((x) => !x.passive).flatMap((x) => this.segment(d, x.p).flatMap((s) => {
      const y = this.ospfPorts(s.d).find((q) => q.p === s.p);
      return y && !y.passive && y.area === x.area && s.p.mask === x.p.mask && inNet(s.p.ip!, x.p.ip!, lenOf(x.p.mask!)!) ? [{ id: s.d.id, routerId: this.routerId(s.d), ip: s.p.ip!, out: x.p.name, cost: x.cost }] : [];
    })));
  }
  private ospfRoutes(d: Device): Route[] {
    if (!d.cfg.ospf) return [];
    const dist = new Map<string, { cost: number; via?: string; out?: string }>([[d.id, { cost: 0 }]]);
    const open = [d.id];
    while (open.length) {
      const id = open.sort((a, b) => dist.get(a)!.cost - dist.get(b)!.cost).shift()!;
      const here = dist.get(id)!;
      for (const n of this.ospfNeighbors(this.dev(id))) {
        const cost = here.cost + n.cost;
        if (cost < (dist.get(n.id)?.cost ?? Infinity)) { dist.set(n.id, { cost, via: here.via ?? n.ip, out: here.out ?? n.out }); if (!open.includes(n.id)) open.push(n.id); }
      }
    }
    return [...dist].filter(([id]) => id !== d.id).flatMap(([id, x]) => {
      const far = this.dev(id);
      const base = { via: x.via, out: x.out!, ad: 110 };
      const nets: Route[] = this.ospfPorts(far).map(({ p, cost }) => { const len = isLoopback(p.name) ? 32 : lenOf(p.mask!)!; return { code: 'O', net: netOf(p.ip!, len), len, metric: x.cost + cost, ...base }; });
      if (far.cfg.ospf!.originate && far.cfg.routes.some((r) => r.len === 0)) nets.push({ code: 'O*E2', net: '0.0.0.0', len: 0, metric: 1, ...base });
      return nets;
    });
  }

  // DHCP

  private dhcp(d: Device, p: Port, k: Packet) {
    const m = k.dhcp!;
    if (m.op === 'OFFER' || m.op === 'ACK') {
      if (m.relay && this.owns(d, m.relay)) { const back = this.l3(d).find((x) => x.ip === m.relay)!; this.emit(d, back, { dst: m.mac, pkt: { ...k, src: m.relay, dst: EVERYONE, dhcp: { ...m, relay: undefined } } }); }
      else if (m.mac === p.mac) d.inbox.push(k);
      return;
    }
    if (d.kind === 'pc' || d.kind === 'server') return;
    const near = m.relay ?? p.ip;
    if (!near) return;
    const [name, pool] = Object.entries(d.cfg.pools).find(([, x]) => x.net && inNet(near, x.net, lenOf(x.mask!)!)) ?? [];
    if (!pool || !name) {
      if (p.helper && !m.relay) this.originate(d, { dst: p.helper, src: p.ip, proto: 'udp', sport: 67, dport: 67, dhcp: { ...m, relay: p.ip } });
      else if (Object.keys(d.cfg.pools).length || d.kind === 'router') this.drop(d, 'no-pool', { ip: near, port: p.name });
      return;
    }
    const len = lenOf(pool.mask!)!;
    let ip = d.leases.get(m.mac)?.ip;
    if (ip && !inNet(ip, pool.net!, len)) ip = undefined;
    if (!ip) {
      const taken = new Set([...d.leases.values()].map((l) => l.ip));
      const last = int(broadcastOf(pool.net!, len));
      for (let n = int(pool.net!) + 1; n < last; n++) {
        const a = toIp(n);
        if (!taken.has(a) && a !== pool.router && a !== m.relay && !this.owns(d, a) && !d.cfg.excluded.some(([x, y]) => n >= int(x) && n <= int(y))) { ip = a; break; }
      }
    }
    if (!ip) return this.drop(d, 'pool-empty', { name });
    if (m.op === 'REQUEST') d.leases.set(m.mac, { ip, pool: name });
    const answer: Packet = { src: p.ip!, dst: m.relay ?? EVERYONE, ttl: 255, proto: 'udp', sport: 67, dport: m.relay ? 67 : 68, dhcp: { op: m.op === 'DISCOVER' ? 'OFFER' : 'ACK', mac: m.mac, ip, mask: pool.mask, router: pool.router, dns: pool.dns, relay: m.relay } };
    if (m.relay) this.originate(d, answer); else this.emit(d, p, { dst: m.mac, pkt: answer });
  }
  /** Asks for an address, as a PC does. Without an answer it takes a 169.254 address. */
  renew(id: string): boolean {
    const d = this.dev(id), p = d.cfg.ports.Ethernet0;
    Object.assign(d.cfg, { dhcp: true, gateway: undefined, dns: undefined });
    p.ip = p.mask = undefined;
    d.arp.clear();
    this.touch();
    this.begin();
    let got: Dhcp | undefined;
    for (const op of ['DISCOVER', 'REQUEST'] as const) {
      d.inbox = [];
      this.emit(d, p, { dst: ALL, pkt: { src: '0.0.0.0', dst: EVERYONE, ttl: 128, proto: 'udp', sport: 68, dport: 67, dhcp: { op, mac: p.mac, ip: got?.ip } } });
      this.run();
      got = d.inbox.find((k) => k.dhcp)?.dhcp;
      if (!got) break;
    }
    const n = parseInt(p.mac.slice(-4), 16);
    p.ip = got?.ip ?? `169.254.${(n >> 8) % 254 + 1}.${n % 254 + 1}`;
    p.mask = got?.mask ?? '255.255.0.0';
    d.cfg.gateway = got?.router;
    d.cfg.dns = got?.dns;
    if (!got) this.drop(d, 'no-lease');
    this.touch();
    return !!got;
  }

  // What a person can do from a device

  /** One echo request. `quiet` keeps the recording of the previous one. */
  ping(id: string, ip: string, o: { ttl?: number; quiet?: boolean; src?: string } = {}): { ok: boolean; from?: string; type?: Packet['type']; ttl?: number } {
    const d = this.dev(id), key = this.ids++;
    this.begin(!o.quiet);
    d.inbox = [];
    this.originate(d, { dst: ip, proto: 'icmp', type: 'echo', id: key, ttl: o.ttl, src: o.src });
    this.run();
    const r = d.inbox.find((k) => k.id === key || k.orig?.id === key);
    return { ok: r?.type === 'reply', from: r?.src, type: r?.type, ttl: r?.ttl };
  }
  tracert(id: string, ip: string, max = 15) {
    const hops: { ip?: string; type?: Packet['type'] }[] = [];
    for (let ttl = 1; ttl <= max; ttl++) {
      const r = this.ping(id, ip, { ttl, quiet: ttl > 1 });
      hops.push({ ip: r.from, type: r.type });
      if (r.type !== 'expired' && r.from) break;
      if (hops.length >= 4 && hops.slice(-4).every((h) => !h.ip)) break;
    }
    return hops;
  }
  resolve(id: string, name: string, record = true): string | undefined {
    const d = this.dev(id);
    if (/^[\d.]+$/.test(name)) return name;
    if (record) this.begin();
    if (!d.cfg.dns) { this.drop(d, 'no-dns'); return; }
    d.inbox = [];
    this.originate(d, { dst: d.cfg.dns, proto: 'udp', sport: 40000 + this.ids++, dport: 53, dns: { name } });
    this.run();
    const a = d.inbox.find((k) => k.dns);
    if (a && !a.dns!.ip) this.drop(d, 'name', { name });
    return a?.dns!.ip;
  }
  /** Opens a TCP connection. With `get` it also asks for the web page. */
  tcp(id: string, ip: string, port: number, get = false, keep = false): { state: 'open' | 'refused' | 'timeout'; text?: string } {
    const d = this.dev(id), sport = 50000 + this.ids++;
    if (!keep) this.begin();
    const say = (flags: string) => { d.inbox = []; this.originate(d, { dst: ip, proto: 'tcp', sport, dport: port, flags }); this.run(); return d.inbox.find((k) => k.dport === sport || k.orig?.sport === sport); };
    const a = say('SYN');
    if (a?.flags !== 'SYN-ACK') return { state: a?.flags === 'RST' ? 'refused' : 'timeout' };
    say('ACK');
    return { state: 'open', text: get ? say('GET')?.text : undefined };
  }
  web(id: string, host: string) {
    const ip = this.resolve(id, host);
    return ip ? this.tcp(id, ip, 80, true, !/^[\d.]+$/.test(host)) : { state: 'timeout' as const, noName: true };
  }
  /** The drop that explains a failure best: the last one, unless it only says that a flood ended. */
  cause(): Drop | undefined {
    const drops = this.trace.filter((e): e is Drop => !e.hop);
    const real = drops.filter((e) => e.why !== 'nowhere' && e.why !== 'tag' && e.why !== 'vlan-missing');
    const special = drops.find((e) => ['storm', 'acl', 'secure', 'vlan-missing', 'no-pool', 'pool-empty'].includes(e.why));
    return special ?? real.filter((e) => e.why !== 'no-lease').at(-1) ?? real.at(-1) ?? drops.at(-1);
  }
}
export { maskOf };
