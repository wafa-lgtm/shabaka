// Interface names the way people type them: g0/0, gi0/0, GigabitEthernet 0/0, fa0/1, vlan 10, lo0.
const KINDS: [string, RegExp][] = [['GigabitEthernet', /^\d+\/\d+(\.\d+)?$/], ['FastEthernet', /^\d+\/\d+$/], ['Ethernet', /^\d+$/], ['Vlan', /^\d+$/], ['Loopback', /^\d+$/]];
export function fullName(text: string): string | null {
  const m = /^([a-z]+)\s*([\d/.]+)$/i.exec(text.trim());
  if (!m) return null;
  const k = KINDS.find(([n, num]) => n.toLowerCase().startsWith(m[1].toLowerCase()) && num.test(m[2]));
  return k ? k[0] + m[2] : null;
}
export const shortName = (n: string) => n.replace('GigabitEthernet', 'G').replace('FastEthernet', 'Fa').replace('Ethernet', 'E').replace('Loopback', 'Lo');
export const midName = (n: string) => n.replace('GigabitEthernet', 'Gi').replace('FastEthernet', 'Fa').replace('Loopback', 'Lo').replace('Vlan', 'Vl');
/** fa0/1 - 4, g0/1 → every port in the range. */
export function rangeNames(text: string): string[] | null {
  const out: string[] = [];
  for (const part of text.split(',')) {
    const m = /^\s*(.+?)(?:\s*-\s*(\d+))?\s*$/.exec(part);
    const first = m && fullName(m[1]);
    if (!m || !first) return null;
    const [, head, n] = /^(.*?)(\d+)$/.exec(first)!;
    const last = m[2] ? +m[2] : +n;
    if (last < +n || last - +n > 60) return null;
    for (let i = +n; i <= last; i++) out.push(head + i);
  }
  return out;
}
export const ciscoMac = (m: string) => `${m.slice(0, 4)}.${m.slice(4, 8)}.${m.slice(8)}`;
export const dashMac = (m: string) => m.toUpperCase().match(/../g)!.join('-');
