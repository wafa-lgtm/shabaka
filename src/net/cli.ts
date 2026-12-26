// The command line of routers and switches, and the prompt of PCs and servers.
//
// COMMANDS is one table: where a command works, how it is written, what it does. Matching with
// short forms, "?" help, Tab, error messages and the command reference page all read this table.
import { broadcastOf, inNet, int, lenOf, netOf, toInt } from './ip.ts';
import { dashMac, fullName, midName, rangeNames } from './names.ts';
import { isLoopback, isSvi, parentOf, type Device, type Net, type Port, type Rule } from './net.ts';
import * as show from './show.ts';

export type Bi = [en: string, ar: string];
export type Mode = 'user' | 'exec' | 'config' | 'if' | 'vlan' | 'line' | 'router' | 'dhcp';
export interface Row { modes: Mode[]; path: string; help: Bi; only?: 'router' | 'switch'; run(c: Cli, a: string[]): string | void }
export interface Result { out: string; tip?: Bi }

const T: Record<string, (s: string) => boolean> = {
  '<ip>': (s) => toInt(s) != null, '<mask>': (s) => lenOf(s) != null, '<wild>': (s) => toInt(s) != null, '<n>': (s) => /^\d+$/.test(s),
  '<word>': () => true, '<if>': (s) => fullName(s) != null, '<rest>': () => true,
};
const ARG: Record<string, [string, Bi]> = {
  '<ip>': ['A.B.C.D', ['An IP address', 'عنوان IP']], '<mask>': ['A.B.C.D', ['A subnet mask', 'قناع الشبكة']], '<wild>': ['A.B.C.D', ['Wildcard bits', 'القناع المعكوس']], '<n>': ['<number>', ['A number', 'رقم']],
  '<word>': ['WORD', ['A name you choose', 'اسم تختاره']], '<if>': ['INTERFACE', ['A port, such as g0/0', 'منفذ مثل g0/0']], '<rest>': ['LINE', ['The rest of the line', 'بقية السطر']],
};
const PORTS: Record<string, number> = { www: 80, http: 80, telnet: 23, ssh: 22, domain: 53 };
const ports = (c: Cli) => c.sel.map((n) => c.net.port(c.d, n));
const each = (c: Cli, f: (p: Port) => void) => { ports(c).forEach(f); };
const allow = (list: string): number[] | null => { const out: number[] = []; for (const x of list.split(',')) { const m = /^(\d+)(?:-(\d+))?$/.exec(x); if (!m) return null; for (let i = +m[1]; i <= +(m[2] ?? m[1]); i++) out.push(i); } return out; };
const makeVlan = (d: Device, v: number) => { d.cfg.vlans[v] ??= `VLAN${String(v).padStart(4, '0')}`; };
const badVlan = (v: string) => (+v < 1 || +v > 4094 ? '% Bad VLAN list' : undefined);
const later = () => {};

function address(c: Cli, ip: string, mask: string): string | void {
  const len = lenOf(mask)!;
  if (c.sel.length > 1) return '% Invalid input: choose one interface for an IP address';
  const p = c.net.port(c.d, c.sel[0]);
  if (c.d.kind === 'switch' && !isSvi(p.name)) return "% Invalid input detected at '^' marker.\n% A switch port works on layer 2. Use interface vlan 1 for an address.";
  if (p.name.includes('.') && p.tag == null) return '% Configuring IP routing on a LAN subinterface is only allowed if that\nsubinterface is already configured as part of an IEEE 802.10, IEEE 802.1Q, or ISL vLAN.';
  if (len < 31 && (ip === netOf(ip, len) || ip === broadcastOf(ip, len))) return `Bad mask /${len} for address ${ip}`;
  const clash = Object.values(c.d.cfg.ports).find((o) => o !== p && o.ip && (inNet(o.ip, ip, len) || inNet(ip, o.ip, lenOf(o.mask!)!)));
  if (clash) return `% ${netOf(ip, len)} overlaps with ${clash.name}`;
  p.ip = ip; p.mask = mask;
}
function rule(c: Cli, name: string, permit: boolean, text: string): string | void {
  const w = text.trim().toLowerCase().split(/\s+/);
  const bad = "% Invalid input detected at '^' marker.";
  const std = show.isStandard(name);
  if (!std && !(+name >= 100 && +name <= 199)) return '% Use 1-99 for a standard list or 100-199 for an extended list';
  const r: Rule = { permit, proto: 'ip', src: '0.0.0.0', srcWild: '255.255.255.255', dst: '0.0.0.0', dstWild: '255.255.255.255', hits: 0 };
  if (!std) { const p = w.shift(); if (!p || !['ip', 'icmp', 'tcp', 'udp'].includes(p)) return bad; r.proto = p; }
  const spot = (): [string, string] | null => {
    const a = w.shift();
    if (a === 'any') return ['0.0.0.0', '255.255.255.255'];
    if (a === 'host') { const h = w.shift(); return h && toInt(h) != null ? [h, '0.0.0.0'] : null; }
    if (!a || toInt(a) == null) return null;
    if (w[0] && toInt(w[0]) != null) return [a, w.shift()!];
    return std ? [a, '0.0.0.0'] : null;
  };
  const s = spot();
  if (!s) return bad;
  [r.src, r.srcWild] = s;
  if (!std) {
    const d = spot();
    if (!d) return bad;
    [r.dst, r.dstWild] = d;
    if (w[0] === 'eq') { w.shift(); const p = w.shift() ?? ''; r.port = PORTS[p] ?? (/^\d+$/.test(p) ? +p : undefined); if (r.port == null || !['tcp', 'udp'].includes(r.proto)) return bad; }
  }
  if (w.length) return bad;
  (c.d.cfg.acls[name] ??= []).push(r);
}
const pingOut = (c: Cli, ip: string) => {
  const marks = [0, 1, 2, 3, 4].map((i) => { const r = c.net.ping(c.d.id, ip, { quiet: i > 0 }); return r.ok ? '!' : r.type === 'unreachable' || r.type === 'prohibited' ? 'U' : '.'; });
  const ok = marks.filter((m) => m === '!').length;
  return `Type escape sequence to abort.\nSending 5, 100-byte ICMP Echos to ${ip}, timeout is 2 seconds:\n${marks.join('')}\nSuccess rate is ${ok * 20} percent (${ok}/5)${ok ? ', round-trip min/avg/max = 1/1/2 ms' : ''}`;
};
const named = (c: Cli, name: string, f: (ip: string) => string) => (toInt(name) != null ? f(name) : `Translating "${name}"...\n% Unrecognized host or address, or protocol not running.`);
const EX: Mode[] = ['user', 'exec'], X: Mode[] = ['exec'], G: Mode[] = ['config'], I: Mode[] = ['if'];
const ospf = (c: Cli) => c.d.cfg.ospf!;
const pool = (c: Cli) => c.d.cfg.pools[c.sel[0]];
const line = (c: Cli) => (c.sel[0] === 'con' ? c.d.cfg.con : c.d.cfg.vty);

export const COMMANDS: Row[] = [
  { modes: ['user'], path: 'enable', help: ['Enter privileged mode', 'الدخول إلى الوضع المميّز'], run: (c) => {
    const s = c.d.cfg.secret ?? c.d.cfg.password;
    if (!s) { c.mode = 'exec'; return; }
    let tries = 0;
    const ask = () => c.ask('Password: ', true, (x) => { if (x === s) { c.mode = 'exec'; return ''; } if (++tries < 3) { ask(); return ''; } return '% Bad secrets'; });
    ask();
  } },
  { modes: X, path: 'disable', help: ['Go back to user mode', 'العودة إلى وضع المستخدم'], run: (c) => { c.mode = 'user'; } },
  { modes: X, path: 'configure terminal', help: ['Enter configuration mode', 'الدخول إلى وضع الإعداد'], run: (c) => { c.mode = 'config'; return 'Enter configuration commands, one per line.  End with CNTL/Z.'; } },
  { modes: EX, path: 'exit', help: ['Leave', 'الخروج'], run: (c) => { c.mode = 'user'; c.left = true; } },
  { modes: ['config'], path: 'exit', help: ['Go up one mode', 'الصعود وضعًا واحدًا'], run: (c) => { c.mode = 'exec'; } },
  { modes: ['if', 'vlan', 'line', 'router', 'dhcp'], path: 'exit', help: ['Go up one mode', 'الصعود وضعًا واحدًا'], run: (c) => { c.mode = 'config'; } },
  { modes: ['config', 'if', 'vlan', 'line', 'router', 'dhcp'], path: 'end', help: ['Go straight back to privileged mode', 'العودة مباشرة إلى الوضع المميّز'], run: (c) => { c.mode = 'exec'; } },
  { modes: EX, path: 'ping <word>', help: ['Test whether an address answers', 'اختبار هل يجيب عنوان ما'], run: (c, [a]) => named(c, a, (ip) => pingOut(c, ip)) },
  { modes: EX, path: 'traceroute <word>', help: ['Show every router on the way', 'إظهار كل موجّه على الطريق'], run: (c, [a]) => named(c, a, (ip) => ['Type escape sequence to abort.', `Tracing the route to ${ip}`, '', ...c.net.tracert(c.d.id, ip).map((h, i) => `  ${i + 1} ${h.ip ? `${h.ip} 1 msec 1 msec 1 msec` : ' *  *  *'}`)].join('\n')) },
  { modes: EX, path: 'ssh -l <word> <ip>', help: ['Open a secure session on another device', 'فتح جلسة آمنة على جهاز آخر'], run: (c, [u, ip]) => c.remote(22, ip, u) },
  { modes: EX, path: 'ssh -v <n> -l <word> <ip>', help: ['Open a secure session with a chosen version', 'فتح جلسة آمنة بإصدار محدد'], run: (c, [, u, ip]) => c.remote(22, ip, u) },
  { modes: EX, path: 'telnet <ip>', help: ['Open an unencrypted session', 'فتح جلسة غير مشفّرة'], run: (c, [ip]) => c.remote(23, ip) },
  { modes: X, path: 'copy running-config startup-config', help: ['Save the configuration', 'حفظ الإعدادات'], run: (c) => { c.ask('Destination filename [startup-config]? ', false, () => c.save()); } },
  { modes: X, path: 'write memory', help: ['Save the configuration', 'حفظ الإعدادات'], run: (c) => c.save() },
  { modes: X, path: 'write', help: ['Save the configuration', 'حفظ الإعدادات'], run: (c) => c.save() },
  { modes: X, path: 'erase startup-config', help: ['Delete the saved configuration', 'حذف الإعدادات المحفوظة'], run: (c) => { c.d.saved = undefined; return '[OK]\nErase of nvram: complete'; } },
  { modes: X, path: 'reload', help: ['Restart the device', 'إعادة تشغيل الجهاز'], run: (c) => { c.ask('Proceed with reload? [confirm]', false, () => c.reload()); } },
  { modes: X, path: 'clear mac address-table dynamic', only: 'switch', help: ['Forget learned MAC addresses', 'نسيان عناوين MAC المتعلَّمة'], run: (c) => c.d.macs.clear() },
  { modes: X, path: 'clear ip nat translation *', only: 'router', help: ['Forget NAT translations', 'نسيان ترجمات NAT'], run: (c) => { c.d.nat = []; } },
  { modes: X, path: 'clear arp-cache', help: ['Forget learned ARP entries', 'نسيان سجلات ARP'], run: (c) => c.d.arp.clear() },
  { modes: X, path: 'show running-config', help: ['The configuration in use now', 'الإعدادات العاملة الآن'], run: (c) => `Building configuration...\n\nCurrent configuration:\n${show.running(c.d)}` },
  { modes: X, path: 'show startup-config', help: ['The saved configuration', 'الإعدادات المحفوظة'], run: (c) => (c.d.saved ? show.running(c.d, JSON.parse(c.d.saved)) : 'startup-config is not present') },
  { modes: EX, path: 'show ip interface brief', help: ['All ports, addresses and states', 'كل المنافذ وعناوينها وحالاتها'], run: (c) => show.interfaceBrief(c.net, c.d) },
  { modes: EX, path: 'show interfaces', help: ['Details of every port', 'تفاصيل كل منفذ'], run: (c) => show.interfaces(c.net, c.d) },
  { modes: EX, path: 'show interfaces trunk', only: 'switch', help: ['Trunk links and their VLANs', 'روابط الجذع وشبكاتها'], run: (c) => show.trunks(c.net, c.d) },
  { modes: EX, path: 'show interfaces <if>', help: ['Details of one port', 'تفاصيل منفذ واحد'], run: (c, [n]) => (c.d.cfg.ports[n] ? show.interfaces(c.net, c.d, n) : '% Invalid interface') },
  { modes: EX, path: 'show vlan brief', only: 'switch', help: ['VLANs and their ports', 'الشبكات الافتراضية ومنافذها'], run: (c) => show.vlanBrief(c.net, c.d) },
  { modes: EX, path: 'show vlan', only: 'switch', help: ['VLANs and their ports', 'الشبكات الافتراضية ومنافذها'], run: (c) => show.vlanBrief(c.net, c.d) },
  { modes: EX, path: 'show mac address-table', only: 'switch', help: ['Which MAC address is behind which port', 'أي عنوان MAC خلف أي منفذ'], run: (c) => show.macTable(c.d) },
  { modes: EX, path: 'show spanning-tree', only: 'switch', help: ['Root switch and blocked ports', 'المبدّل الجذر والمنافذ المحجوبة'], run: (c) => show.spanningTree(c.net, c.d) },
  { modes: EX, path: 'show spanning-tree vlan <n>', only: 'switch', help: ['Spanning tree of one VLAN', 'الشجرة الممتدة لشبكة واحدة'], run: (c, [v]) => show.spanningTree(c.net, c.d, +v) },
  { modes: EX, path: 'show port-security', only: 'switch', help: ['Protected ports', 'المنافذ المحمية'], run: (c) => show.portSecurity(c.d) },
  { modes: EX, path: 'show ip route', help: ['The routing table', 'جدول التوجيه'], run: (c) => show.routeTable(c.net, c.d) },
  { modes: EX, path: 'show arp', help: ['Known IP and MAC pairs', 'أزواج IP وMAC المعروفة'], run: (c) => show.arpTable(c.d) },
  { modes: EX, path: 'show ip ospf neighbor', help: ['Routers that share routes with this one', 'الموجّهات التي تتبادل المسارات معه'], run: (c) => show.ospfNeighbors(c.net, c.d) },
  { modes: EX, path: 'show cdp neighbors', help: ['Cisco devices on the other end of each cable', 'أجهزة Cisco في الطرف الآخر من كل كابل'], run: (c) => show.cdp(c.net, c.d) },
  { modes: EX, path: 'show ip dhcp binding', help: ['Addresses given to clients', 'العناوين الممنوحة للأجهزة'], run: (c) => show.dhcpBinding(c.d) },
  { modes: EX, path: 'show ip nat translations', only: 'router', help: ['Active address translations', 'ترجمات العناوين النشطة'], run: (c) => show.natTable(c.d) },
  { modes: EX, path: 'show access-lists', help: ['Traffic rules and how often each matched', 'قواعد المرور وعدد مرات تطابقها'], run: (c) => show.accessLists(c.d) },
  { modes: EX, path: 'show version', help: ['Model and software', 'الطراز والنظام'], run: (c) => `Shabaka practice ${c.d.kind}, simulated command line\n${c.d.cfg.hostname} uptime is 1 hour\n${Object.keys(c.d.cfg.ports).filter((p) => p.startsWith('G')).length} Gigabit Ethernet interfaces` },

  { modes: G, path: 'hostname <word>', help: ['Name this device', 'تسمية الجهاز'], run: (c, [n]) => { if (!/^[A-Za-z][\w-]{0,62}$/.test(n)) return '% Hostname must start with a letter and use letters, digits and hyphens'; c.d.cfg.hostname = n; } },
  { modes: G, path: 'interface range <rest>', help: ['Set up several ports at once', 'إعداد عدة منافذ معًا'], run: (c, [r]) => { const l = rangeNames(r); if (!l || l.some((n) => !c.d.cfg.ports[n])) return '% Invalid interface range'; c.sel = l; c.mode = 'if'; c.range = true; } },
  { modes: G, path: 'interface <if>', help: ['Set up one port', 'إعداد منفذ واحد'], run: (c, [n]) => {
    const made = isSvi(n) ? c.d.kind === 'switch' : isLoopback(n) ? c.d.kind === 'router' : n.includes('.') && c.d.kind === 'router' && !!c.d.cfg.ports[parentOf(n)];
    if (!c.d.cfg.ports[n] && !made) return '% Invalid interface type and number';
    c.net.port(c.d, n); c.sel = [n]; c.range = false; c.mode = 'if';
  } },
  { modes: G, path: 'no interface <if>', help: ['Remove a virtual port', 'حذف منفذ افتراضي'], run: (c, [n]) => { if (isSvi(n) || isLoopback(n) || n.includes('.')) delete c.d.cfg.ports[n]; else return '% Removal of physical interfaces is not permitted'; } },
  { modes: ['config', 'vlan'], path: 'vlan <n>', only: 'switch', help: ['Create a VLAN', 'إنشاء شبكة افتراضية'], run: (c, [v]) => { const e = badVlan(v); if (e) return e; makeVlan(c.d, +v); c.sel = [v]; c.mode = 'vlan'; } },
  { modes: G, path: 'no vlan <n>', only: 'switch', help: ['Delete a VLAN', 'حذف شبكة افتراضية'], run: (c, [v]) => { if (v === '1') return '% Default VLAN 1 may not be deleted.'; delete c.d.cfg.vlans[v]; } },
  { modes: ['vlan'], path: 'name <word>', help: ['Name the VLAN', 'تسمية الشبكة الافتراضية'], run: (c, [n]) => { c.d.cfg.vlans[c.sel[0]] = n; } },
  { modes: G, path: 'enable secret <word>', help: ['Protect privileged mode with a hidden password', 'حماية الوضع المميّز بكلمة مرور مخفية'], run: (c, [s]) => { c.d.cfg.secret = s; } },
  { modes: G, path: 'enable password <word>', help: ['An older, readable password. Prefer enable secret', 'كلمة مرور قديمة مقروءة. استخدم enable secret'], run: (c, [s]) => { c.d.cfg.password = s; } },
  { modes: G, path: 'service password-encryption', help: ['Scramble plain passwords in the configuration', 'إخفاء كلمات المرور المقروءة في الإعدادات'], run: (c) => { c.d.cfg.encrypt = true; } },
  { modes: G, path: 'username <word> secret <word>', help: ['Create a login', 'إنشاء حساب دخول'], run: (c, [u, p]) => { c.d.cfg.users[u] = p; } },
  { modes: G, path: 'username <word> password <word>', help: ['Create a login', 'إنشاء حساب دخول'], run: (c, [u, p]) => { c.d.cfg.users[u] = p; } },
  { modes: G, path: 'username <word> privilege <n> secret <word>', help: ['Create a login with a level', 'إنشاء حساب دخول بمستوى'], run: (c, [u, , p]) => { c.d.cfg.users[u] = p; } },
  { modes: G, path: 'banner motd <rest>', help: ['A message shown before login', 'رسالة تظهر قبل الدخول'], run: (c, [t]) => { const m = /^(\S)(.*?)\1?$/.exec(t); c.d.cfg.banner = m?.[2].trim() || t; } },
  { modes: G, path: 'no ip domain-lookup', help: ['Do not treat typos as names to look up', 'عدم البحث عن الأخطاء الإملائية كأسماء'], run: later },
  { modes: G, path: 'ip domain-name <word>', help: ['Domain name, needed for SSH keys', 'اسم النطاق، لازم لمفاتيح SSH'], run: (c, [n]) => { c.d.cfg.domain = n; } },
  { modes: G, path: 'crypto key generate rsa', help: ['Make the keys that SSH needs', 'إنشاء المفاتيح التي يحتاجها SSH'], run: (c) => { if (['Router', 'Switch'].includes(c.d.cfg.hostname)) return `% Please define a hostname other than ${c.d.cfg.hostname}.`; if (!c.d.cfg.domain) return '% Please define a domain-name first.'; c.ask('How many bits in the modulus [512]: ', false, (n) => c.keys(+(n || 512))); } },
  { modes: G, path: 'crypto key generate rsa modulus <n>', help: ['Make the keys that SSH needs', 'إنشاء المفاتيح التي يحتاجها SSH'], run: (c, [n]) => { if (['Router', 'Switch'].includes(c.d.cfg.hostname)) return `% Please define a hostname other than ${c.d.cfg.hostname}.`; if (!c.d.cfg.domain) return '% Please define a domain-name first.'; return c.keys(+n); } },
  { modes: G, path: 'ip domain name <word>', help: ['Domain name, needed for SSH keys', 'اسم النطاق، لازم لمفاتيح SSH'], run: (c, [n]) => { c.d.cfg.domain = n; } },
  { modes: G, path: 'crypto key generate rsa general-keys modulus <n>', help: ['Make the keys that SSH needs', 'إنشاء المفاتيح التي يحتاجها SSH'], run: (c, [n]) => COMMANDS.find((r) => r.path === 'crypto key generate rsa modulus <n>')!.run(c, [n]) },
  { modes: G, path: 'ip ssh version <n>', help: ['Use the safer SSH version 2', 'استخدام الإصدار 2 الأكثر أمانًا'], run: later },
  { modes: G, path: 'line console 0', help: ['Set up the console port', 'إعداد منفذ الكونسول'], run: (c) => { c.sel = ['con']; c.mode = 'line'; } },
  { modes: G, path: 'line vty <n> <n>', help: ['Set up remote logins', 'إعداد الدخول عن بُعد'], run: (c) => { c.sel = ['vty']; c.mode = 'line'; } },
  { modes: ['line'], path: 'password <word>', help: ['Password of this line', 'كلمة مرور هذا الخط'], run: (c, [p]) => { line(c).password = p; } },
  { modes: ['line'], path: 'login', help: ['Ask for the line password', 'طلب كلمة مرور الخط'], run: (c) => { line(c).login = 'line'; } },
  { modes: ['line'], path: 'login local', help: ['Ask for a user name and password', 'طلب اسم مستخدم وكلمة مرور'], run: (c) => { line(c).login = 'local'; } },
  ...(['ssh', 'telnet', 'all', 'none'] as const).map((t): Row => ({ modes: ['line'], path: `transport input ${t}`, help: ['Which remote login is accepted', 'نوع الدخول عن بُعد المقبول'], run: (c) => { c.d.cfg.vty.transport = t; } })),
  { modes: ['line'], path: 'logging synchronous', help: ['Keep messages from cutting your typing', 'منع الرسائل من مقاطعة كتابتك'], run: later },
  { modes: ['line'], path: 'exec-timeout <n> <n>', help: ['Log out after some idle time', 'إنهاء الجلسة بعد فترة خمول'], run: later },
  { modes: G, path: 'ip default-gateway <ip>', only: 'switch', help: ['The way out for the switch itself', 'مخرج المبدّل نفسه'], run: (c, [ip]) => { c.d.cfg.gateway = ip; } },
  { modes: G, path: 'ip routing', help: ['Let this device route between networks', 'السماح للجهاز بالتوجيه بين الشبكات'], run: (c) => { c.d.cfg.routing = true; } },
  { modes: G, path: 'no ip routing', help: ['Stop routing', 'إيقاف التوجيه'], run: (c) => { c.d.cfg.routing = false; } },
  { modes: G, path: 'ip route <ip> <mask> <ip>', help: ['Add a static route', 'إضافة مسار ثابت'], run: (c, [n, m, v]) => route(c, n, m, v) },
  { modes: G, path: 'ip route <ip> <mask> <ip> <n>', help: ['A backup route with a worse rating', 'مسار احتياطي بأفضلية أقل'], run: (c, [n, m, v, a]) => route(c, n, m, v, +a) },
  { modes: G, path: 'ip route <ip> <mask> <if>', help: ['A static route through a port', 'مسار ثابت عبر منفذ'], run: (c, [n, m, o]) => route(c, n, m, undefined, 1, o) },
  { modes: G, path: 'no ip route <ip> <mask> <ip>', help: ['Remove a static route', 'حذف مسار ثابت'], run: (c, [n, m, v]) => { const l = c.d.cfg.routes, i = l.findIndex((r) => r.net === n && r.len === lenOf(m) && r.via === v); if (i < 0) return '%No matching route to delete'; l.splice(i, 1); } },
  { modes: G, path: 'ip dhcp excluded-address <ip>', help: ['Never hand out this address', 'عدم توزيع هذا العنوان'], run: (c, [a]) => { c.d.cfg.excluded.push([a, a]); } },
  { modes: G, path: 'ip dhcp excluded-address <ip> <ip>', help: ['Never hand out these addresses', 'عدم توزيع هذه العناوين'], run: (c, [a, b]) => { if (int(b) < int(a)) return '% Invalid address range'; c.d.cfg.excluded.push([a, b]); } },
  { modes: G, path: 'no ip dhcp excluded-address <ip> <ip>', help: ['Hand these addresses out again', 'السماح بتوزيع هذه العناوين'], run: (c, [a, b]) => { c.d.cfg.excluded = c.d.cfg.excluded.filter((x) => x[0] !== a || x[1] !== b); } },
  { modes: G, path: 'ip dhcp pool <word>', help: ['Make a pool of addresses to hand out', 'إنشاء مجموعة عناوين للتوزيع'], run: (c, [n]) => { c.d.cfg.pools[n] ??= {}; c.sel = [n]; c.mode = 'dhcp'; } },
  { modes: G, path: 'no ip dhcp pool <word>', help: ['Remove a pool', 'حذف مجموعة عناوين'], run: (c, [n]) => { delete c.d.cfg.pools[n]; } },
  { modes: ['dhcp'], path: 'network <ip> <mask>', help: ['The network of this pool', 'شبكة هذه المجموعة'], run: (c, [n, m]) => { Object.assign(pool(c), { net: netOf(n, lenOf(m)!), mask: m }); } },
  { modes: ['dhcp'], path: 'default-router <ip>', help: ['The gateway that clients get', 'البوابة التي تحصل عليها الأجهزة'], run: (c, [ip]) => { pool(c).router = ip; } },
  { modes: ['dhcp'], path: 'dns-server <ip>', help: ['The DNS server that clients get', 'خادم DNS الذي تحصل عليه الأجهزة'], run: (c, [ip]) => { pool(c).dns = ip; } },
  { modes: G, path: 'access-list <n> permit <rest>', help: ['Let this traffic pass', 'السماح بمرور هذه الحركة'], run: (c, [n, t]) => rule(c, n, true, t) },
  { modes: G, path: 'access-list <n> deny <rest>', help: ['Stop this traffic', 'منع هذه الحركة'], run: (c, [n, t]) => rule(c, n, false, t) },
  { modes: G, path: 'no access-list <n>', help: ['Remove a whole list', 'حذف القائمة كلها'], run: (c, [n]) => { delete c.d.cfg.acls[n]; } },
  { modes: G, path: 'ip nat inside source list <n> interface <if> overload', only: 'router', help: ['Many private addresses share one public address', 'عناوين خاصة كثيرة تتشارك عنوانًا عامًا واحدًا'], run: (c, [l, i]) => { if (!c.d.cfg.ports[i]) return '% Invalid interface'; c.d.cfg.natLists = [...c.d.cfg.natLists.filter((n) => n.acl !== l), { acl: l, out: i, overload: true }]; } },
  { modes: G, path: 'ip nat inside source list <n> pool <word>', only: 'router', help: ['Each device gets its own address from a pool', 'كل جهاز يأخذ عنوانًا خاصًا به من مجموعة'], run: (c, [l, p]) => { c.d.cfg.natLists = [...c.d.cfg.natLists.filter((n) => n.acl !== l), { acl: l, pool: p, overload: false }]; } },
  { modes: G, path: 'ip nat inside source list <n> pool <word> overload', only: 'router', help: ['Devices share the addresses of a pool', 'الأجهزة تتشارك عناوين مجموعة'], run: (c, [l, p]) => { c.d.cfg.natLists = [...c.d.cfg.natLists.filter((n) => n.acl !== l), { acl: l, pool: p, overload: true }]; } },
  { modes: G, path: 'ip nat pool <word> <ip> <ip> prefix-length <n>', only: 'router', help: ['A range of public addresses for NAT', 'نطاق عناوين عامة لترجمة NAT'], run: (c, [n, a, b]) => { c.d.cfg.natPools[n] = { from: a, to: b }; } },
  { modes: G, path: 'ip nat pool <word> <ip> <ip> netmask <mask>', only: 'router', help: ['A range of public addresses for NAT', 'نطاق عناوين عامة لترجمة NAT'], run: (c, [n, a, b]) => { c.d.cfg.natPools[n] = { from: a, to: b }; } },
  { modes: G, path: 'ip nat inside source static <ip> <ip>', only: 'router', help: ['Give one inside device a fixed public address', 'منح جهاز داخلي عنوانًا عامًا ثابتًا'], run: (c, [l, g]) => { c.d.cfg.natStatic.push({ local: l, global: g }); } },
  { modes: G, path: 'router ospf <n>', help: ['Share routes automatically with OSPF', 'مشاركة المسارات تلقائيًا عبر OSPF'], run: (c, [n]) => { if (!c.d.cfg.routing) return 'IP routing not enabled'; c.d.cfg.ospf ??= { id: +n, networks: [], passive: [] }; c.mode = 'router'; } },
  { modes: G, path: 'no router ospf <n>', help: ['Stop OSPF', 'إيقاف OSPF'], run: (c) => { c.d.cfg.ospf = undefined; } },
  { modes: ['router'], path: 'network <ip> <wild> area <n>', help: ['Use OSPF on ports in this network', 'تشغيل OSPF على منافذ هذه الشبكة'], run: (c, [n, w, a]) => { ospf(c).networks.push({ net: n, wild: w, area: +a }); } },
  { modes: ['router'], path: 'no network <ip> <wild> area <n>', help: ['Remove a network from OSPF', 'إزالة شبكة من OSPF'], run: (c, [n, w, a]) => { ospf(c).networks = ospf(c).networks.filter((x) => x.net !== n || x.wild !== w || x.area !== +a); } },
  { modes: ['router'], path: 'router-id <ip>', help: ['The name of this router in OSPF', 'معرّف هذا الموجّه في OSPF'], run: (c, [ip]) => { ospf(c).routerId = ip; } },
  { modes: ['router'], path: 'passive-interface <if>', help: ['Announce the network but send no hellos there', 'الإعلان عن الشبكة دون إرسال رسائل التحية'], run: (c, [n]) => { if (!ospf(c).passive.includes(n)) ospf(c).passive.push(n); } },
  { modes: ['router'], path: 'no passive-interface <if>', help: ['Send hellos on this port again', 'إرسال رسائل التحية على المنفذ من جديد'], run: (c, [n]) => { ospf(c).passive = ospf(c).passive.filter((x) => x !== n); } },
  { modes: ['router'], path: 'default-information originate', help: ['Share the default route', 'مشاركة المسار الافتراضي'], run: (c) => { ospf(c).originate = true; } },
  { modes: G, path: 'spanning-tree vlan <n> priority <n>', only: 'switch', help: ['Lower wins the election for root switch', 'الأقل يفوز بانتخاب المبدّل الجذر'], run: (c, [v, p]) => { if (+p % 4096 || +p > 61440) return '% Bridge Priority must be in increments of 4096.\n% Allowed values are: 0 4096 8192 ... 61440'; c.d.cfg.stp[v] = { priority: +p }; } },
  { modes: G, path: 'spanning-tree vlan <n> root primary', only: 'switch', help: ['Make this the root switch', 'جعل هذا المبدّل هو الجذر'], run: (c, [v]) => { c.d.cfg.stp[v] = { priority: 24576 }; } },
  { modes: G, path: 'spanning-tree vlan <n>', only: 'switch', help: ['Turn loop protection on', 'تشغيل الحماية من الحلقات'], run: (c, [v]) => { delete c.d.cfg.stp[v]; } },
  { modes: G, path: 'no spanning-tree vlan <n>', only: 'switch', help: ['Turn loop protection off. Dangerous', 'إيقاف الحماية من الحلقات. خطر'], run: (c, [v]) => { c.d.cfg.stp[v] = { off: true }; } },

  { modes: I, path: 'ip address <ip> <mask>', help: ['Give this port an address', 'منح المنفذ عنوانًا'], run: (c, [ip, m]) => address(c, ip, m) },
  { modes: I, path: 'no ip address', help: ['Remove the address', 'إزالة العنوان'], run: (c) => each(c, (p) => { p.ip = p.mask = undefined; }) },
  { modes: I, path: 'shutdown', help: ['Turn the port off', 'إيقاف المنفذ'], run: (c) => c.power(false) },
  { modes: I, path: 'no shutdown', help: ['Turn the port on', 'تشغيل المنفذ'], run: (c) => c.power(true) },
  { modes: I, path: 'description <rest>', help: ['A note about what is connected', 'ملاحظة عمّا هو موصول'], run: (c, [t]) => each(c, (p) => { p.desc = t; }) },
  { modes: I, path: 'speed <word>', help: ['Speed of the link', 'سرعة الرابط'], run: later },
  { modes: I, path: 'duplex <word>', help: ['Send and receive at the same time, or in turns', 'الإرسال والاستقبال معًا أو بالتناوب'], run: later },
  { modes: I, path: 'encapsulation dot1q <n>', only: 'router', help: ['Tie this sub-interface to a VLAN', 'ربط المنفذ الفرعي بشبكة افتراضية'], run: (c, [v]) => c.dot1q(+v) },
  { modes: I, path: 'encapsulation dot1q <n> native', only: 'router', help: ['The same, for the untagged VLAN', 'الأمر نفسه للشبكة غير الموسومة'], run: (c, [v]) => c.dot1q(+v, true) },
  { modes: I, path: 'ip helper-address <ip>', help: ['Pass DHCP requests on to a server', 'تمرير طلبات DHCP إلى خادم'], run: (c, [ip]) => each(c, (p) => { p.helper = ip; }) },
  { modes: I, path: 'ip access-group <n> in', help: ['Check traffic that enters here', 'فحص الحركة الداخلة من هنا'], run: (c, [n]) => each(c, (p) => { p.aclIn = n; }) },
  { modes: I, path: 'ip access-group <n> out', help: ['Check traffic that leaves here', 'فحص الحركة الخارجة من هنا'], run: (c, [n]) => each(c, (p) => { p.aclOut = n; }) },
  { modes: I, path: 'no ip access-group <n> in', help: ['Stop checking', 'إيقاف الفحص'], run: (c) => each(c, (p) => { p.aclIn = undefined; }) },
  { modes: I, path: 'no ip access-group <n> out', help: ['Stop checking', 'إيقاف الفحص'], run: (c) => each(c, (p) => { p.aclOut = undefined; }) },
  { modes: I, path: 'ip nat inside', only: 'router', help: ['This side has the private addresses', 'هذا الجانب للعناوين الخاصة'], run: (c) => each(c, (p) => { p.nat = 'inside'; }) },
  { modes: I, path: 'ip nat outside', only: 'router', help: ['This side faces the internet', 'هذا الجانب يواجه الإنترنت'], run: (c) => each(c, (p) => { p.nat = 'outside'; }) },
  { modes: I, path: 'no ip nat inside', only: 'router', help: ['Not a NAT port any more', 'لم يعد منفذ NAT'], run: (c) => each(c, (p) => { p.nat = undefined; }) },
  { modes: I, path: 'no ip nat outside', only: 'router', help: ['Not a NAT port any more', 'لم يعد منفذ NAT'], run: (c) => each(c, (p) => { p.nat = undefined; }) },
  { modes: I, path: 'ip ospf cost <n>', help: ['Make this way cheaper or dearer', 'جعل هذا الطريق أرخص أو أغلى'], run: (c, [n]) => each(c, (p) => { p.cost = +n; }) },
  { modes: I, path: 'switchport mode access', only: 'switch', help: ['A port for one end device', 'منفذ لجهاز طرفي واحد'], run: (c) => each(c, (p) => { p.mode = 'access'; }) },
  { modes: I, path: 'switchport mode trunk', only: 'switch', help: ['A port that carries many VLANs', 'منفذ يحمل عدة شبكات افتراضية'], run: (c) => each(c, (p) => { p.mode = 'trunk'; }) },
  { modes: I, path: 'switchport access vlan <n>', only: 'switch', help: ['Put this port in a VLAN', 'وضع المنفذ في شبكة افتراضية'], run: (c, [v]) => { const e = badVlan(v); if (e) return e; const fresh = !c.d.cfg.vlans[v]; makeVlan(c.d, +v); each(c, (p) => { p.vlan = +v; }); if (fresh) return `% Access VLAN does not exist. Creating vlan ${v}`; } },
  { modes: I, path: 'switchport trunk allowed vlan add <word>', only: 'switch', help: ['Let more VLANs use the trunk', 'السماح لشبكات أخرى باستخدام الجذع'], run: (c, [l]) => { const v = allow(l); if (!v) return '% Bad VLAN list'; each(c, (p) => { if (p.allowed) p.allowed = [...new Set([...p.allowed, ...v])]; }); } },
  { modes: I, path: 'switchport trunk allowed vlan <word>', only: 'switch', help: ['Only these VLANs may use the trunk', 'هذه الشبكات فقط تستخدم الجذع'], run: (c, [l]) => { const v = l === 'all' ? undefined : allow(l); if (v === null) return '% Bad VLAN list'; each(c, (p) => { p.allowed = v; }); } },
  { modes: I, path: 'switchport trunk encapsulation dot1q', only: 'switch', help: ['Choose the tag format. Needed on some models only', 'اختيار نوع الوسم. مطلوب في بعض الطرازات فقط'], run: later },
  { modes: I, path: 'switchport trunk native vlan <n>', only: 'switch', help: ['The VLAN that travels without a tag', 'الشبكة التي تسير دون وسم'], run: (c, [v]) => each(c, (p) => { p.nativeVlan = +v; }) },
  { modes: I, path: 'switchport port-security', only: 'switch', help: ['Accept only known devices here', 'قبول الأجهزة المعروفة فقط'], run: (c) => { if (ports(c).some((p) => p.mode !== 'access')) return 'Command rejected: not an access port.'; each(c, (p) => { p.secure ??= { max: 1, violation: 'shutdown', sticky: false, macs: [] }; }); } },
  { modes: I, path: 'no switchport port-security', only: 'switch', help: ['Stop protecting this port', 'إيقاف حماية المنفذ'], run: (c) => each(c, (p) => { p.secure = undefined; }) },
  { modes: I, path: 'switchport port-security maximum <n>', only: 'switch', help: ['How many devices may use the port', 'عدد الأجهزة المسموح بها'], run: (c, [n]) => each(c, (p) => { if (p.secure) p.secure.max = +n; }) },
  { modes: I, path: 'switchport port-security mac-address sticky', only: 'switch', help: ['Remember the devices it has seen', 'تذكّر الأجهزة التي ظهرت'], run: (c) => each(c, (p) => { if (p.secure) p.secure.sticky = true; }) },
  ...(['shutdown', 'restrict', 'protect'] as const).map((v): Row => ({ modes: I, path: `switchport port-security violation ${v}`, only: 'switch', help: ['What to do with a stranger', 'ما يحدث مع جهاز غريب'], run: (c) => each(c, (p) => { if (p.secure) p.secure.violation = v; }) })),
];
function route(c: Cli, net: string, mask: string, via?: string, ad = 1, out?: string): string | void {
  const len = lenOf(mask)!;
  if (netOf(net, len) !== net) return '%Inconsistent address and mask';
  if (via && c.net.l3(c.d).some((p) => p.ip === via)) return "%Invalid next hop address (it's this router)";
  const l = c.d.cfg.routes;
  if (!l.some((r) => r.net === net && r.len === len && r.via === via && r.out === out)) l.push({ net, len, via, out, ad });
}

const SUFFIX: Record<Mode, string> = { user: '>', exec: '#', config: '(config)#', if: '(config-if)#', vlan: '(config-vlan)#', line: '(config-line)#', router: '(config-router)#', dhcp: '(dhcp-config)#' };
export const MODE_NAMES: Record<Mode, Bi> = {
  user: ['user mode', 'وضع المستخدم'], exec: ['privileged mode', 'الوضع المميّز'], config: ['configuration mode', 'وضع الإعداد'], if: ['interface mode', 'وضع المنفذ'],
  vlan: ['VLAN mode', 'وضع VLAN'], line: ['line mode', 'وضع الخط'], router: ['router mode', 'وضع التوجيه'], dhcp: ['DHCP pool mode', 'وضع مجموعة DHCP'],
};
const ENTER: Record<Mode, string> = { user: 'end', exec: 'enable', config: 'configure terminal', if: 'interface g0/0', vlan: 'vlan 10', line: 'line vty 0 4', router: 'router ospf 1', dhcp: 'ip dhcp pool LAN' };

type Match = { row: Row; args: string[] } | { error: 'ambiguous' | 'incomplete' | 'invalid'; at: number; word: string; rows: Row[] };
const words = (s: string) => [...s.matchAll(/\S+/g)].map((m) => ({ text: m[0], at: m.index }));

function match(rows: Row[], input: string): Match {
  const w = words(input);
  let cand = rows.map((row) => ({ row, path: row.path.split(' '), args: [] as string[] }));
  let pos = 0;
  for (let i = 0; i < w.length; i++, pos++) {
    const tok = w[i].text, low = tok.toLowerCase();
    let lits = [...new Set(cand.map((c) => c.path[pos]).filter((p) => p && !p.startsWith('<') && p.toLowerCase().startsWith(low)))];
    if (lits.some((l) => l.toLowerCase() === low)) lits = lits.filter((l) => l.toLowerCase() === low);
    if (lits.length > 1) return { error: 'ambiguous', at: w[i].at, word: tok, rows: cand.map((c) => c.row) };
    if (lits.length === 1) { cand = cand.filter((c) => c.path[pos] === lits[0]); continue; }
    const rest = cand.filter((c) => c.path[pos] === '<rest>');
    if (rest.length) return { row: rest[0].row, args: [...rest[0].args, input.slice(w[i].at).trim()] };
    const joined = w[i + 1] && !fullName(tok) ? fullName(`${tok} ${w[i + 1].text}`) : null;
    const next = cand.filter((c) => c.path[pos]?.startsWith('<') && (c.path[pos] === '<if>' ? joined ?? fullName(tok) : T[c.path[pos]]?.(tok)));
    if (!next.length) return { error: 'invalid', at: w[i].at, word: tok, rows: cand.map((c) => c.row) };
    const asIf = next.every((c) => c.path[pos] === '<if>');
    for (const c of next) c.args.push(c.path[pos] === '<if>' ? (joined ?? fullName(tok))! : tok);
    if (asIf && joined) i++;
    cand = next;
  }
  const done = cand.find((c) => c.path.length === pos);
  return done ? { row: done.row, args: done.args } : { error: 'incomplete', at: input.length, word: '', rows: cand.map((c) => c.row) };
}
const distance = (a: string, b: string) => {
  const m = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) m[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) m[i][j] = Math.min(m[i - 1][j] + 1, m[i][j - 1] + 1, m[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return m[a.length][b.length];
};

export class Cli {
  net: Net;
  id: string;
  mode: Mode = 'user';
  /** Selected interfaces, VLAN, line or pool. */
  sel: string[] = [];
  range = false;
  left = false;
  /** The command that ran last, in its full form. */
  last = '';
  /** The session on another device, after ssh or telnet. */
  far?: Cli;
  private question?: { text: string; hide: boolean; then(answer: string): string | void };
  constructor(net: Net, id: string) { this.net = net; this.id = id; }
  get d() { return this.net.dev(this.id); }
  get ios() { return this.d.kind === 'router' || this.d.kind === 'switch'; }
  get prompt(): string {
    if (this.question) return this.question.text;
    if (this.far) return this.far.prompt;
    if (!this.ios) return 'C:\\>';
    const s = this.mode === 'if' ? (this.range ? '(config-if-range)#' : this.sel[0]?.includes('.') ? '(config-subif)#' : SUFFIX.if) : SUFFIX[this.mode];
    return this.d.cfg.hostname + s;
  }
  get hidden(): boolean { return this.question?.hide ?? this.far?.hidden ?? false; }
  ask(text: string, hide: boolean, then: (a: string) => string | void) { this.question = { text, hide, then }; }
  save() { this.d.saved = JSON.stringify(this.d.cfg); return 'Building configuration...\n[OK]'; }
  keys(bits: number) { if (bits < 360 || bits > 4096) return '% Choose a size between 360 and 4096'; this.d.cfg.keys = true; return `% The key modulus size is ${bits} bits\n% Generating ${bits} bit RSA keys, keys will be non-exportable...\n[OK]`; }
  reload() {
    const d = this.d;
    const fresh = Object.fromEntries(Object.entries(d.cfg.ports).filter(([n]) => !isLoopback(n) && !n.includes('.') && (!isSvi(n) || n === 'Vlan1')).map(([n, p]) => [n, { name: n, mac: p.mac, on: d.kind === 'switch' && n !== 'Vlan1', mode: 'access' as const, vlan: 1, nativeVlan: 1 }]));
    this.net.restart(d, d.saved ? JSON.parse(d.saved) : { hostname: d.kind === 'router' ? 'Router' : 'Switch', routing: d.kind === 'router', ports: fresh, routes: [], vlans: { 1: 'default' }, stp: {}, pools: {}, excluded: [], acls: {}, natLists: [], natPools: {}, natStatic: [], users: {}, con: {}, vty: { transport: 'all' }, records: {} });
    this.mode = 'user';
    return `System Bootstrap\n...\nLoading configuration: ${d.saved ? 'startup-config found' : 'none saved, starting empty'}`;
  }
  power(on: boolean) {
    const out: string[] = [];
    for (const n of this.sel) {
      const p = this.net.port(this.d, n), was = this.net.isUp(this.d, n);
      p.on = on;
      if (!on) p.err = false;
      if (on && p.err) { out.push(`% ${n} is err-disabled. Enter shutdown first, then no shutdown.`); continue; }
      this.net.touch();
      const is = this.net.isUp(this.d, n);
      if (this.sel.length > 4) continue;
      if (!on) out.push(`%LINK-5-CHANGED: Interface ${n}, changed state to administratively down`);
      else if (is && !was) out.push(`%LINK-5-CHANGED: Interface ${n}, changed state to up\n%LINEPROTO-5-UPDOWN: Line protocol on Interface ${n}, changed state to up`);
      else if (!is) out.push(`%LINK-5-CHANGED: Interface ${n}, changed state to down`);
    }
    return out.join('\n');
  }
  dot1q(v: number, native = false) {
    if (!this.sel[0].includes('.')) return "% Invalid input detected at '^' marker.\n% Use a sub-interface such as g0/0.10";
    const p = this.net.port(this.d, this.sel[0]);
    p.tag = v; p.native = native;
  }
  remote(port: 22 | 23, ip: string, user?: string): string {
    const r = this.net.tcp(this.id, ip, port);
    if (r.state !== 'open') return r.state === 'refused' ? '% Connection refused by remote host' : '% Connection timed out; remote host not responding';
    const far = [...this.net.devices.values()].find((d) => this.net.l3(d).some((p) => p.ip === ip));
    if (!far) return '% Connection closed';
    const c = far.cfg, start = () => { this.far = new Cli(this.net, far.id); return c.banner ?? ''; };
    let tries = 0, name = user;
    const pass = (): void => this.ask('Password: ', true, (x) => {
      if (c.vty.login === 'local' ? name != null && c.users[name] === x : c.vty.password === x) return start();
      if (++tries < 3) { pass(); return '% Login invalid'; }
      return '% Connection closed: too many wrong passwords';
    });
    if (c.vty.login === 'local' && !name) this.ask('Username: ', false, (x) => { name = x; pass(); }); else pass();
    return port === 22 ? '' : 'Trying ' + ip + ' ... Open';
  }

  private rows(mode = this.mode) { const k = this.d.kind; return COMMANDS.filter((r) => r.modes.includes(mode) && (!r.only || r.only === k)); }
  exec(raw: string): Result {
    this.last = '';
    if (this.question) { const q = this.question; this.question = undefined; const out = q.then(raw.trim()) ?? ''; this.net.touch(); return { out }; }
    if (this.far) { const r = this.far.exec(raw); if (this.far.left) { this.far = undefined; return { out: 'Connection closed.' }; } return r; }
    if (!raw.trim() || raw.trim().startsWith('!')) return { out: '' };
    if (!this.ios) return shell(this, raw.trim());
    let input = raw, rows = this.rows(), back: Mode | undefined;
    const inConfig = this.mode !== 'user' && this.mode !== 'exec';
    const d = /^(\s*do\s)/i.exec(raw);
    if (d && inConfig) { input = ' '.repeat(d[1].length) + raw.slice(d[1].length); rows = this.rows('exec'); back = this.mode; }
    let m = match(rows, input);
    if ('error' in m && inConfig && !back && this.mode !== 'config') {
      const up = match(this.rows('config'), input);
      if (!('error' in up) || (m.error === 'invalid' && up.at > m.at)) m = up;
    }
    if ('error' in m) return this.explain(m, input);
    this.last = m.row.path;
    const out = m.row.run(this, m.args) ?? '';
    if (back) this.mode = back;
    if (!/^(ping|show|traceroute|ssh|telnet)/.test(m.row.path)) this.net.touch();
    const bad = /^(%|Bad mask)/.test(out);
    return { out, tip: bad ? tipFor(out) : undefined };
  }
  private explain(m: Extract<Match, { error: string }>, input: string): Result {
    if (m.error === 'ambiguous') return { out: `% Ambiguous command:  "${input.trim()}"`, tip: [`“${m.word}” fits more than one command. Type a few more letters, or type ${m.word}? to see them.`, `«${m.word}» تطابق أكثر من أمر. اكتب حروفًا أكثر، أو اكتب ${m.word}? لتراها.`] };
    if (m.error === 'incomplete') { const n = [...new Set(m.rows.map((r) => r.path.split(' ')[words(input).length] ?? '').filter(Boolean))].slice(0, 4).map((x) => ARG[x]?.[0] ?? x).join(', '); return { out: '% Incomplete command.', tip: [`Something is missing after this. Next could be: ${n}`, `ينقص شيء بعد هذا. قد يأتي بعده: ${n}`] }; }
    const out = `${' '.repeat(this.prompt.length + m.at)}^\n% Invalid input detected at '^' marker.`;
    const text = input.trim().replace(/^do\s+/i, '');
    for (const mode of ['exec', 'config', 'if', 'vlan', 'line', 'router', 'dhcp', 'user'] as Mode[]) {
      if (mode === this.mode || 'error' in match(this.rows(mode), text)) continue;
      const [en, ar] = MODE_NAMES[mode];
      if ((mode === 'exec' || mode === 'user') && this.mode !== 'user') return { out, tip: [`This command belongs to ${en}. Put do in front of it, or type end first.`, `هذا الأمر يعمل في ${ar}. ضع do قبله، أو اكتب end أولًا.`] };
      return { out, tip: [`Right command, wrong place. It works in ${en}. Get there with: ${ENTER[mode]}`, `الأمر صحيح لكن المكان خطأ. يعمل في ${ar}. اذهب إليه بكتابة: ${ENTER[mode]}`] };
    }
    const i = words(input).findIndex((w) => w.at === m.at);
    const near = [...new Set(m.rows.map((r) => r.path.split(' ')[i]).filter((x) => x && !x.startsWith('<')))].map((x) => [x, distance(m.word.toLowerCase(), x)] as const).sort((a, b) => a[1] - b[1])[0];
    if (near && near[1] <= Math.max(1, Math.floor(near[0].length / 3))) return { out, tip: [`Check the spelling: did you mean ${near[0]}?`, `راجع الكتابة: هل تقصد ${near[0]}؟`] };
    return { out, tip: ['The ^ points at the word it did not understand. Type ? to see what fits here.', 'تشير علامة ^ إلى الكلمة غير المفهومة. اكتب ? لترى ما يصلح هنا.'] };
  }
  /** What may come next. `prefix` holds only words that start with the last typed letters. */
  help(line: string): { word: string; help: Bi }[] {
    if (this.far) return this.far.help(line);
    if (!this.ios) return Object.entries(SHELL).map(([word, s]) => ({ word: s.usage ?? word, help: s.help }));
    const d = /^\s*do\s/i.exec(line);
    const text = d ? line.slice(d[0].length) : line;
    const w = words(text), partial = /\S$/.test(text) ? w.pop()!.text.toLowerCase() : '';
    const head = w.map((x) => x.text).join(' ');
    const out = new Map<string, Bi>();
    const collect = (rows: Row[]) => {
      const pos = w.length;
      for (const r of rows) {
        const p = r.path.split(' ');
        if (p.length < pos) continue;
        const sub = { ...r, path: p.slice(0, pos).join(' ') };
        if (pos && 'error' in match([sub], head)) continue;
        const next = p[pos];
        if (next == null) { if (!partial) out.set('<cr>', ['Press Enter', 'اضغط Enter']); continue; }
        if (partial && !next.startsWith('<') && !next.toLowerCase().startsWith(partial)) continue;
        const [name, about] = ARG[next] ?? [next, r.help];
        if (!out.has(name)) out.set(name, about); else if (!ARG[next]) out.set(name, WORDS[name] ?? out.get(name)!);
      }
    };
    collect(this.rows(d ? 'exec' : this.mode));
    if (!d && !['user', 'exec', 'config'].includes(this.mode) && !out.size) collect(this.rows('config'));
    return [...out].map(([word, help]) => ({ word, help })).sort((a, b) => a.word.localeCompare(b.word));
  }
  /** Tab: finish the last word when only one command fits. */
  complete(line: string): string {
    const last = /(\S+)$/.exec(line)?.[1];
    if (!last || !this.ios) return line;
    const fits = this.help(line).map((h) => h.word).filter((x) => x.toLowerCase().startsWith(last.toLowerCase()) && x !== last);
    return fits.length === 1 ? line.slice(0, -last.length) + fits[0] + ' ' : line;
  }
}
const WORDS: Record<string, Bi> = {
  show: ['Look at the state of the device', 'عرض حالة الجهاز'], ip: ['IP settings', 'إعدادات IP'], no: ['Undo a command', 'إلغاء أمر'], switchport: ['Switch port settings', 'إعدادات منفذ المبدّل'], interface: ['Choose a port to set up', 'اختيار منفذ لإعداده'],
  clear: ['Empty a table', 'تفريغ جدول'], 'spanning-tree': ['Loop protection', 'الحماية من الحلقات'], line: ['Console and remote logins', 'الكونسول والدخول عن بُعد'], username: ['Create a login', 'إنشاء حساب دخول'], 'access-list': ['Traffic rules', 'قواعد المرور'],
  enable: ['Passwords for privileged mode', 'كلمات مرور الوضع المميّز'], nat: ['Address translation', 'ترجمة العناوين'], dhcp: ['Hand out addresses', 'توزيع العناوين'], router: ['Automatic routing', 'التوجيه التلقائي'], transport: ['Remote login types', 'أنواع الدخول عن بُعد'],
};
function tipFor(out: string): Bi | undefined {
  const t: [RegExp, Bi][] = [
    [/overlaps/, ['Two ports of one router cannot be in the same network. Use a different network here.', 'لا يمكن أن يكون منفذان من موجّه واحد في الشبكة نفسها. استخدم شبكة مختلفة هنا.']],
    [/Bad mask/, ['This is the first or last address of the network, so no device may use it. Pick one in between.', 'هذا أول عنوان في الشبكة أو آخرها، ولا يجوز لأي جهاز استخدامه. اختر عنوانًا بينهما.']],
    [/Inconsistent/, ['The route needs the network address. With 255.255.255.0 it ends in 0.', 'يحتاج المسار إلى عنوان الشبكة. مع 255.255.255.0 ينتهي بالرقم 0.']],
    [/next hop/, ['Give the address of the neighbour router, not your own.', 'اكتب عنوان الموجّه المجاور، لا عنوان هذا الموجّه.']],
    [/subinterface/, ['Type encapsulation dot1q with the VLAN number first, then the address.', 'اكتب encapsulation dot1q مع رقم الشبكة أولًا، ثم العنوان.']],
    [/layer 2/, ['Switch ports have no address. Give one to interface vlan 1.', 'منافذ المبدّل بلا عناوين. امنح العنوان إلى interface vlan 1.']],
    [/hostname other/, ['SSH keys are named after the device. Set a hostname first.', 'تُسمّى مفاتيح SSH باسم الجهاز. حدّد hostname أولًا.']],
    [/domain-name first/, ['Set ip domain-name first, for example ip domain-name shabaka.test', 'حدّد ip domain-name أولًا، مثل ip domain-name shabaka.test']],
    [/err-disabled/, ['Port security closed this port. Type shutdown, then no shutdown.', 'أغلقت الحماية هذا المنفذ. اكتب shutdown ثم no shutdown.']],
    [/Creating vlan/, ['The VLAN did not exist, so the switch made it for you.', 'لم تكن الشبكة موجودة، فأنشأها المبدّل لك.']],
  ];
  return t.find(([re]) => re.test(out))?.[1];
}

// PCs and servers

const lookup = (c: Cli, name: string) => c.net.resolve(c.id, name);
const known = (d: Device) => { const p = d.cfg.ports.Ethernet0; return { p, d }; };
const SHELL: Record<string, { usage?: string; help: Bi; run(c: Cli, a: string[], raw: string): string }> = {
  ping: { usage: 'ping ADDRESS', help: ['Test whether a device answers', 'اختبار هل يجيب جهاز ما'], run: (c, [host]) => {
    if (!host) return 'Usage: ping ADDRESS';
    const ip = lookup(c, host);
    if (!ip) return `Ping request could not find host ${host}. Please check the name and try again.`;
    const byName = ip !== host;
    const r = [0, 1, 2, 3].map((i) => c.net.ping(c.id, ip, { quiet: i > 0 || byName }));
    const ok = r.filter((x) => x.ok).length;
    const say = (x: typeof r[0]) => x.ok ? `Reply from ${ip}: bytes=32 time<1ms TTL=${x.ttl}` : x.type === 'unreachable' || x.type === 'prohibited' ? `Reply from ${x.from}: Destination host unreachable.` : x.type === 'expired' ? `Reply from ${x.from}: TTL expired in transit.` : 'Request timed out.';
    return [`Pinging ${host}${byName ? ` [${ip}]` : ''} with 32 bytes of data:`, '', ...r.map(say), '', `Ping statistics for ${ip}:`, `    Packets: Sent = 4, Received = ${ok}, Lost = ${4 - ok} (${(4 - ok) * 25}% loss)`].join('\n');
  } },
  tracert: { usage: 'tracert ADDRESS', help: ['Show every router on the way', 'إظهار كل موجّه على الطريق'], run: (c, [host]) => { if (!host) return 'Usage: tracert ADDRESS'; const ip = lookup(c, host); if (!ip) return `Unable to resolve target system name ${host}.`; return [`Tracing route to ${ip} over a maximum of 15 hops:`, '', ...c.net.tracert(c.id, ip).map((h, i) => `  ${String(i + 1).padStart(2)}   ${h.ip ? `<1 ms   <1 ms   <1 ms   ${h.ip}` : '*       *       *       Request timed out.'}`), '', 'Trace complete.'].join('\n'); } },
  ipconfig: { usage: 'ipconfig [/all /renew]', help: ['Show this device’s address', 'إظهار عنوان هذا الجهاز'], run: (c, [o = '']) => {
    const { p, d } = known(c.d);
    const flag = o.replace(/^[/-]/, '').toLowerCase();
    if (flag === 'renew') { if (!c.net.renew(c.id)) return 'DHCP request failed. No server answered.'; }
    if (flag === 'release') { p.ip = p.mask = d.cfg.gateway = undefined; c.net.touch(); }
    const row = (k: string, v?: string) => `   ${(k + ' ').padEnd(24, '. ')}: ${v ?? ''}`;
    return ['Ethernet adapter Ethernet0:', '', ...(flag === 'all' ? [row('Physical Address', dashMac(p.mac)), row('DHCP Enabled', d.cfg.dhcp ? 'Yes' : 'No')] : []), row('IPv4 Address', p.ip ?? '0.0.0.0'), row('Subnet Mask', p.mask ?? '0.0.0.0'), row('Default Gateway', d.cfg.gateway ?? '0.0.0.0'), ...(flag === 'all' ? [row('DNS Servers', d.cfg.dns ?? '0.0.0.0')] : [])].join('\n');
  } },
  ip: { usage: 'ip ADDRESS/24 GATEWAY', help: ['Set the address by hand, or: ip dhcp', 'ضبط العنوان يدويًا، أو: ip dhcp'], run: (c, a) => {
    const { p, d } = known(c.d);
    if (a[0] === 'dhcp') return c.net.renew(c.id) ? `DHCP request successful. Address: ${p.ip}` : 'DHCP request failed. No server answered.';
    const [ip, bits] = (a.shift() ?? '').split('/');
    const mask = bits != null ? (+bits >= 1 && +bits <= 30 ? show_mask(+bits) : '') : a.shift() ?? '';
    return setAddress(c.net, d, ip, mask, a.shift()) ?? `Address set: ${p.ip} ${p.mask}${d.cfg.gateway ? ` gateway ${d.cfg.gateway}` : ''}`;
  } },
  dns: { usage: 'dns ADDRESS', help: ['Set the DNS server to ask', 'تحديد خادم DNS'], run: (c, a) => {
    if (a[0] === 'add' && c.d.kind === 'server' && a[1] && toInt(a[2] ?? '') != null) { c.d.cfg.records[a[1].toLowerCase()] = a[2]; return `Record added: ${a[1]} = ${a[2]}`; }
    if (toInt(a[0] ?? '') == null) return c.d.kind === 'server' ? 'Usage: dns ADDRESS, or dns add NAME ADDRESS' : 'Usage: dns ADDRESS';
    c.d.cfg.dns = a[0]; return `DNS server: ${a[0]}`;
  } },
  nslookup: { usage: 'nslookup NAME', help: ['Ask DNS for the address of a name', 'سؤال DNS عن عنوان اسم'], run: (c, [n]) => { if (!n) return 'Usage: nslookup NAME'; const ip = lookup(c, n); return ip ? `Server:  ${c.d.cfg.dns}\n\nName:    ${n}\nAddress: ${ip}` : `*** Can't find ${n}: no answer`; } },
  curl: { usage: 'curl NAME', help: ['Open a web page', 'فتح صفحة ويب'], run: (c, [u]) => { if (!u) return 'Usage: curl NAME'; const r = c.net.web(c.id, u.replace(/^https?:\/\//, '').replace(/\/.*$/, '')); return 'noName' in r ? `curl: (6) Could not resolve host: ${u}` : r.state === 'open' ? `HTTP/1.1 200 OK\n\n${r.text}` : r.state === 'refused' ? 'curl: (7) Connection refused' : 'curl: (28) Connection timed out'; } },
  arp: { usage: 'arp -a', help: ['Known IP and MAC pairs', 'أزواج IP وMAC المعروفة'], run: (c, [o]) => { if (o === '-d') { c.d.arp.clear(); return ''; } return c.d.arp.size ? ['  Internet Address      Physical Address      Type', ...[...c.d.arp].map(([ip, a]) => `  ${ip.padEnd(22)}${dashMac(a.mac).padEnd(22)}dynamic`)].join('\n') : 'No ARP Entries Found.'; } },
  ssh: { usage: 'ssh -l USER ADDRESS', help: ['Log in to a router or switch, encrypted', 'الدخول المشفّر إلى موجّه أو مبدّل'], run: (c, a) => { const u = a[0] === '-l' ? a[1] : a[0]?.split('@')[0]; const ip = a[0] === '-l' ? a[2] : a[0]?.split('@')[1]; return u && ip && toInt(ip) != null ? c.remote(22, ip, u) : 'Usage: ssh -l USER ADDRESS'; } },
  telnet: { usage: 'telnet ADDRESS', help: ['The old, readable way to log in', 'طريقة الدخول القديمة المقروءة'], run: (c, [ip]) => (toInt(ip ?? '') != null ? c.remote(23, ip) : 'Usage: telnet ADDRESS') },
  web: { usage: 'web TEXT', help: ['Servers only: publish a page. web off stops it', 'للخوادم فقط: نشر صفحة. web off يوقفها'], run: (c, a, raw) => { if (c.d.kind !== 'server') return 'Only servers can publish a page.'; c.d.cfg.http = a[0] === 'off' ? undefined : raw.replace(/^\S+\s*/, '') || 'Hello from this server'; return c.d.cfg.http == null ? 'Web server stopped.' : 'Web server is running on port 80.'; } },
  help: { help: ['Show this list', 'إظهار هذه القائمة'], run: () => Object.entries(SHELL).map(([n, s]) => `${(s.usage ?? n).padEnd(26)}${s.help[0]}`).join('\n') },
};
const show_mask = (len: number) => ['255', '255', '255', '255'].map((_, i) => 256 - 2 ** (8 - Math.max(0, Math.min(8, len - i * 8)))).join('.');
/** Sets the address of a PC or server. Returns what is wrong, or nothing. */
export function setAddress(net: Net, d: Device, ip: string, mask: string, gateway?: string): string | undefined {
  const len = lenOf(mask);
  if (toInt(ip) == null) return 'This is not a valid IP address. It needs four numbers from 0 to 255.';
  if (len == null || len === 0) return 'This is not a valid subnet mask. Try 255.255.255.0';
  if (ip === netOf(ip, len) || ip === broadcastOf(ip, len)) return `${ip} is the first or last address of its network. Pick one in between.`;
  if (gateway && toInt(gateway) == null) return 'This gateway is not a valid IP address.';
  Object.assign(d.cfg.ports.Ethernet0, { ip, mask });
  Object.assign(d.cfg, { gateway: gateway || undefined, dhcp: false });
  net.touch();
}
function shell(c: Cli, raw: string): Result {
  const [name, ...a] = raw.split(/\s+/);
  const cmd = SHELL[name.toLowerCase()] ?? (name === '?' ? SHELL.help : name === 'http' ? SHELL.web : name === 'traceroute' ? SHELL.tracert : undefined);
  if (!cmd) return { out: `'${name}' is not recognized as a command. Type help to see the list.`, tip: 'error' in match(COMMANDS.filter((r) => r.modes.includes('user') || r.modes.includes('exec')), raw) ? undefined : ['This is a PC. That command belongs on a router or switch.', 'هذا حاسوب. هذا الأمر يعمل على موجّه أو مبدّل.'] };
  c.last = raw.toLowerCase();
  const out = cmd.run(c, a, raw);
  c.net.touch();
  return { out };
}
export { midName };
