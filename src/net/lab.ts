// Builds a network from its short description in the content files, and checks goals.
import { Cli } from './cli.ts';
import { fullName } from './names.ts';
import { Net, type Kind } from './net.ts';
import { running } from './show.ts';

export interface NetSpec { devices: Record<string, { kind: Kind; at: [number, number]; config?: string }>; cables?: string[] }
export type Check = Record<string, string | string[]>;

/** Types lines into a device. Routers and switches start in privileged mode when `config` is set. */
export function type(net: Net, id: string, text: string, config = false) {
  const c = new Cli(net, id);
  if (config && c.ios) { c.mode = 'config'; }
  const out: string[] = [];
  for (const l of text.split('\n')) if (l.trim()) out.push(c.exec(l.trim()).out);
  return out;
}
export const end = (s: string): [string, string | undefined] => { const [id, p] = s.split(':'); return [id, p ? fullName(p) ?? p : undefined]; };
export function cable(net: Net, text: string) { const [a, b] = text.trim().split(/\s+/).map(end); net.connect(a[0], b[0], a[1], b[1]); }
export function build(spec: NetSpec): Net {
  const net = new Net();
  for (const [id, d] of Object.entries(spec.devices)) net.add(d.kind, d.at[0], d.at[1], id);
  for (const c of spec.cables ?? []) cable(net, c);
  for (const [id, d] of Object.entries(spec.devices)) if (d.config) {
    const bad = type(net, id, d.config, true).find((o) => /^\s*\^|^% (?!Access VLAN|Gen|The key)|^Usage|not a valid|not recognized/m.test(o));
    if (bad) throw new Error(`${id}: ${bad}`);
  }
  net.trace = [];
  return net;
}

const list = (v: string | string[]) => (Array.isArray(v) ? v.map(String) : String(v).split(/\s+/));
/** Runs a goal on a copy, so that checking never changes the learner's network. */
export function passes(live: Net, check: Check, log: string[] = []): boolean {
  const net = Net.load(live.save());
  const addr = (x: string) => { const d = net.devices.get(x); return d ? net.l3(d)[0]?.ip : x; };
  return Object.entries(check).every(([kind, v]) => {
    const [a, b, c] = list(v);
    if (kind === 'did') return log.some((x) => x.startsWith(list(v).join(' ')));
    const d = net.devices.get(a);
    if (!d) return false;
    const port = b && d.cfg.ports[fullName(b) ?? b];
    switch (kind) {
      case 'exists': return true;
      case 'cable': case 'nocable': return (kind === 'cable') === net.cables.some((x) => { const [p, q] = [end(a), end(b)]; const is = (id: string, pt: string, e: typeof p) => id === e[0] && (!e[1] || pt === e[1]); return (is(x.a, x.ap, p) && is(x.b, x.bp, q)) || (is(x.a, x.ap, q) && is(x.b, x.bp, p)); });
      case 'ping': { const ip = addr(b); return !!ip && net.ping(a, ip).ok; }
      case 'noping': { const ip = addr(b); return !!ip && !net.ping(a, ip).ok; }
      case 'web': return net.web(a, b).state === 'open';
      case 'noweb': return net.web(a, b).state !== 'open';
      case 'ssh': return net.tcp(a, addr(b) ?? b, 22).state === 'open';
      case 'notelnet': return net.tcp(a, addr(b) ?? b, 23).state !== 'open';
      case 'ip': return net.l3(d).some((p) => (b.includes('/') ? `${p.ip}/${p.mask!.split('.').map((x) => (+x).toString(2).replace(/0/g, '')).join('').length}` : p.ip) === b);
      case 'gateway': return d.cfg.gateway === b;
      case 'dhcp': return !!d.cfg.dhcp && !!d.cfg.ports.Ethernet0.ip && !d.cfg.ports.Ethernet0.ip.startsWith('169.254');
      case 'up': return !!port && net.isUp(d, port.name);
      case 'down': return !!port && !port.on;
      case 'vlan': return c ? !!port && port.mode === 'access' && port.vlan === +c && !!d.cfg.vlans[c] : !!d.cfg.vlans[b];
      case 'trunk': return !!port && port.mode === 'trunk';
      case 'root': { const t = net.tree(+b); return t.best.get(a)?.root === t.bid(d); }
      case 'neighbors': return net.ospfNeighbors(d).length >= +b;
      case 'saved': return !!d.saved;
      case 'secure': return !!port && !!port.secure;
      case 'config': { const all = running(d); return list(v).length > 2 || Array.isArray(v) ? (Array.isArray(v) ? v.slice(1) : [String(v).split(/\s+/).slice(1).join(' ')]).every((re) => new RegExp(re, 'mi').test(all)) : new RegExp(b, 'mi').test(all); }
      default: throw new Error(`Unknown check: ${kind}`);
    }
  });
}

/** The lines to type for a goal. An empty line stands for Enter alone. */
export const lines = (g: { run?: string; exec?: string }) => (g.exec ?? g.run ?? '').replace(/\n$/, '').split('\n').map((l) => l.trim());

/** Does what a goal asks. The page uses it for "do it for me", the checker to prove that every goal can be reached. */
export function perform(net: Net, goal: { on?: string; run?: string; exec?: string }, log: string[] = []) {
  if (!goal.on) {
    for (const l of (goal.run ?? '').split('\n').filter((x) => x.trim())) {
      const [verb, ...a] = l.trim().split(/\s+/);
      if (verb === 'cable') cable(net, a.join(' '));
      else if (verb === 'uncable') { const [p, q] = a.map((x) => end(x)[0]); const i = net.cables.findIndex((c) => (c.a === p && c.b === q) || (c.a === q && c.b === p)); if (i >= 0) net.disconnect(i); }
      else if (verb === 'add') { const [x, y] = a[2].split(',').map(Number); if (!net.devices.has(a[1])) net.add(a[0] as Kind, x, y, a[1]); }
      else throw new Error(`Unknown step: ${l}`);
    }
    return [];
  }
  const c = new Cli(net, goal.on);
  const out: string[] = [];
  if (c.ios) c.mode = goal.exec ? 'exec' : 'config';
  for (const l of lines(goal)) { out.push(c.exec(l).out); if (c.last) log.push(`${goal.on} ${c.last}`); }
  return out;
}
