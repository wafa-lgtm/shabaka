// Tests of the simulator: each scenario builds a network with real commands and checks what gets through.
import { build, cable, passes, type } from '../src/net/lab.ts';
import { Cli } from '../src/net/cli.ts';
import { Net } from '../src/net/net.ts';

let bad = 0;
const ok = (name, value) => { if (!value) { bad++; console.log('FAIL', name); } };
const pc = (at, config) => ({ kind: 'pc', at, config });
const sw = (config) => ({ kind: 'switch', at: [2, 2], config });
const r = (config) => ({ kind: 'router', at: [3, 2], config });

{ // One switch, one network
  const n = build({ devices: { A: pc([0, 0], 'ip 10.0.0.1/24'), B: pc([1, 0], 'ip 10.0.0.2/24'), C: pc([1, 0], 'ip 10.0.1.2/24'), S: sw() }, cables: ['A S', 'B S', 'C S'] });
  ok('lan ping', n.ping('A', '10.0.0.2').ok);
  ok('mac table', n.dev('S').macs.size === 2);
  ok('arp learned', n.dev('A').arp.has('10.0.0.2'));
  ok('flood reaches C', n.trace.some((e) => e.hop && e.to === 'C'));
  ok('other net fails', !n.ping('A', '10.0.1.2').ok && n.cause().why === 'no-gateway');
  ok('nobody home', !n.ping('A', '10.0.0.77').ok && n.cause().why === 'arp');
}
{ // Two routers, static routes, traceroute, ttl loop
  const n = build({ devices: {
    A: pc([0, 0], 'ip 192.168.1.10/24 192.168.1.1'), B: pc([5, 0], 'ip 192.168.2.10/24 192.168.2.1'),
    R1: r('hostname R1\nint g0/0\nip address 192.168.1.1 255.255.255.0\nno shut\nint g0/1\nip add 10.0.0.1 255.255.255.252\nno shut\nip route 192.168.2.0 255.255.255.0 10.0.0.2'),
    R2: r('int g0/0\nip address 192.168.2.1 255.255.255.0\nno shut\nint g0/1\nip add 10.0.0.2 255.255.255.252\nno shut'),
  }, cables: ['A R1:g0/0', 'R1:g0/1 R2:g0/1', 'R2:g0/0 B'] });
  ok('no way back', !n.ping('A', '192.168.2.10').ok && n.cause().why === 'no-route' && n.cause().dev === 'R2');
  type(n, 'R2', 'ip route 0.0.0.0 0.0.0.0 10.0.0.1', true);
  ok('static ping', n.ping('A', '192.168.2.10').ok);
  ok('tracert', n.tracert('A', '192.168.2.10').map((h) => h.ip).join() === '192.168.1.1,10.0.0.2,192.168.2.10');
  type(n, 'R1', 'ip route 0.0.0.0 0.0.0.0 10.0.0.2', true);
  ok('routing loop', !n.ping('A', '8.8.8.8').ok && n.cause().why === 'ttl');
  const c = new Cli(n, 'R1');
  c.exec('en');
  ok('ios ping', c.exec('ping 192.168.2.10').out.includes('!!!!!'));
  ok('show route', /S\s+192\.168\.2\.0\/24 \[1\/0\] via 10\.0\.0\.2/.test(c.exec('sh ip ro').out));
  ok('brief', /GigabitEthernet0\/2\s+unassigned.*administratively down/.test(c.exec('sh ip int br').out));
  ok('overlap', (c.exec('conf t'), c.exec('int g0/2'), /overlaps/.test(c.exec('ip address 192.168.1.9 255.255.255.0').out)));
  ok('bad mask', /Bad mask/.test(c.exec('ip address 192.168.9.0 255.255.255.0').out));
  ok('do', /Interface/.test(c.exec('do sh ip int brief').out) && c.mode === 'if');
  ok('jump modes', (c.exec('hostname X'), c.prompt === 'X(config-if)#' || c.prompt === 'X(config)#'));
  c.exec('end'); c.exec('write');
  ok('save', !!n.dev('R1').saved);
  c.exec('conf t'); c.exec('hostname LOST'); c.exec('end'); c.exec('reload'); c.exec('');
  ok('reload restores', n.dev('R1').cfg.hostname === 'X' && n.ping('A', '192.168.2.10').ok);
}
{ // VLANs, trunk, router on a stick, layer 3 switch
  const v = 'vlan 10\nname SALES\nvlan 20\nname HR\nint fa0/1\nswitchport mode access\nswitchport access vlan 10\nint fa0/2\nswitchport access vlan 20\nint g0/1\nswitchport mode trunk';
  const n = build({ devices: {
    A: pc([0, 0], 'ip 10.0.10.2/24 10.0.10.1'), B: pc([1, 0], 'ip 10.0.20.2/24 10.0.20.1'), C: pc([2, 0], 'ip 10.0.10.3/24 10.0.10.1'), D: pc([3, 0], 'ip 10.0.20.3/24 10.0.20.1'),
    S1: sw(v + '\nint g0/2\nswitchport mode trunk'), S2: sw(v),
    R1: r('int g0/0\nno shut\nint g0/0.10\nencapsulation dot1q 10\nip address 10.0.10.1 255.255.255.0\nint g0/0.20\nencapsulation dot1q 20\nip address 10.0.20.1 255.255.255.0'),
  }, cables: ['A S1:fa0/1', 'B S1:fa0/2', 'C S2:fa0/1', 'D S2:fa0/2', 'S1:g0/1 S2:g0/1', 'S1:g0/2 R1:g0/0'] });
  ok('same vlan over trunk', n.ping('A', '10.0.10.3').ok);
  ok('tag on trunk', n.trace.some((e) => e.hop && e.from === 'S1' && e.to === 'S2' && e.frame.tag === 10));
  ok('no flood into other vlan', !n.trace.some((e) => e.hop && e.to === 'B'));
  ok('router on a stick', n.ping('A', '10.0.20.3').ok);
  type(n, 'S1', 'int g0/1\nswitchport trunk allowed vlan 20', true);
  ok('vlan not allowed', !n.ping('A', '10.0.10.3').ok);
  const m = build({ devices: { A: pc([0, 0], 'ip 10.0.10.2/24 10.0.10.1'), B: pc([1, 0], 'ip 10.0.20.2/24 10.0.20.1'), S: sw(v + '\nip routing\nint vlan 10\nip address 10.0.10.1 255.255.255.0\nno shut\nint vlan 20\nip address 10.0.20.1 255.255.255.0\nno shut') }, cables: ['A S:fa0/1', 'B S:fa0/2'] });
  ok('layer 3 switch', m.ping('A', '10.0.20.2').ok);
}
{ // Loop with and without spanning tree
  const n = build({ devices: { A: pc([0, 0], 'ip 10.0.0.1/24'), B: pc([1, 0], 'ip 10.0.0.2/24'), S1: sw('hostname S1'), S2: sw('hostname S2'), S3: sw('spanning-tree vlan 1 root primary') }, cables: ['A S1', 'B S2', 'S1:g0/1 S2:g0/1', 'S2:g0/2 S3:g0/1', 'S3:g0/2 S1:g0/2'] });
  const altn = [...n.tree(1).roles.values()].filter((x) => x === 'Altn').length;
  ok('one blocked port', altn === 1);
  ok('root', passes(n, { root: 'S3 1' }) && !passes(n, { root: 'S1 1' }));
  ok('ping with loop', n.ping('A', '10.0.0.2').ok && !n.storm);
  n.disconnect(3);
  ok('heals', n.ping('A', '10.0.0.2').ok && [...n.tree(1).roles.values()].every((x) => x !== 'Altn'));
  cable(n, 'S2:g0/2 S3:g0/1');
  for (const s of ['S1', 'S2', 'S3']) type(n, s, 'no spanning-tree vlan 1', true);
  n.ping('A', '10.0.0.99');
  ok('storm', n.storm && n.cause().why === 'storm');
}
{ // DHCP, relay, DNS, web, NAT, access lists
  const n = build({ devices: {
    A: pc([0, 0]), B: pc([0, 1], 'ip 192.168.1.50/24 192.168.1.1'), S: sw(), G: pc([0, 3]),
    R1: r('ip dhcp excluded-address 192.168.1.1 192.168.1.9\nip dhcp pool LAN\nnetwork 192.168.1.0 255.255.255.0\ndefault-router 192.168.1.1\ndns-server 203.0.113.10\nip dhcp pool FAR\nnetwork 192.168.3.0 255.255.255.0\ndefault-router 192.168.3.1\nint g0/0\nip address 192.168.1.1 255.255.255.0\nip nat inside\nno shut\nint g0/1\nip address 203.0.113.2 255.255.255.252\nip nat outside\nno shut\nint g0/2\nip address 10.9.9.1 255.255.255.252\nno shut\naccess-list 1 permit 192.168.1.0 0.0.0.255\nip nat inside source list 1 interface g0/1 overload\nip route 0.0.0.0 0.0.0.0 203.0.113.1\nip route 192.168.3.0 255.255.255.0 10.9.9.2'),
    ISP: r('int g0/1\nip address 203.0.113.1 255.255.255.252\nno shut\nint g0/0\nip address 203.0.113.9 255.255.255.248\nno shut'),
    R3: r('int g0/0\nip address 10.9.9.2 255.255.255.252\nno shut\nint g0/1\nip address 192.168.3.1 255.255.255.0\nip helper-address 10.9.9.1\nno shut\nip route 0.0.0.0 0.0.0.0 10.9.9.1'),
    W: { kind: 'server', at: [6, 0], config: 'ip 203.0.113.10/29 203.0.113.9\ndns add www.shabaka.test 203.0.113.10\nweb Welcome' },
  }, cables: ['A S', 'B S', 'S:g0/1 R1:g0/0', 'R1:g0/1 ISP:g0/1', 'ISP:g0/0 W', 'R1:g0/2 R3:g0/0', 'R3:g0/1 G'] });
  ok('dhcp', n.renew('A') && n.dev('A').cfg.ports.Ethernet0.ip === '192.168.1.10' && n.dev('A').cfg.dns === '203.0.113.10');
  ok('relay', n.renew('G') && n.dev('G').cfg.ports.Ethernet0.ip === '192.168.3.2');
  ok('nat ping', n.ping('A', '203.0.113.10').ok && n.trace.some((e) => e.hop && e.to === 'W' && e.frame.pkt?.src === '203.0.113.2'));
  ok('dns and web', n.web('A', 'www.shabaka.test').text === 'Welcome');
  ok('two clients share', n.ping('B', '203.0.113.10').ok && n.dev('R1').nat.length >= 3);
  ok('refused', n.tcp('A', '203.0.113.10', 81).state === 'refused');
  ok('traceroute through nat', n.tracert('A', '203.0.113.10').map((h) => h.ip).join() === '192.168.1.1,203.0.113.1,203.0.113.10');
  type(n, 'R1', 'access-list 110 deny tcp host 192.168.1.50 any eq 80\naccess-list 110 permit ip any any\nint g0/0\nip access-group 110 in', true);
  ok('acl blocks web only', n.web('B', '203.0.113.10').state === 'timeout' && n.cause().why === 'acl' && n.ping('B', '203.0.113.10').ok && n.web('A', '203.0.113.10').state === 'open');
  ok('checks', passes(n, { dhcp: 'A' }) && passes(n, { web: ['A', 'www.shabaka.test'] }) && passes(n, { config: ['R1', 'ip nat inside source list 1'] }));
  n.disconnect(2);
  ok('no dhcp', !n.renew('A') && n.dev('A').cfg.ports.Ethernet0.ip.startsWith('169.254.'));
}
{ // OSPF triangle, cost, failure, default route
  const o = 'router ospf 1\nnetwork 0.0.0.0 255.255.255.255 area 0\n';
  const n = build({ devices: {
    A: pc([0, 0], 'ip 10.1.0.2/24 10.1.0.1'), B: pc([0, 0], 'ip 10.3.0.2/24 10.3.0.1'),
    R1: r(o + 'int g0/0\nip address 10.1.0.1 255.255.255.0\nno shut\nint g0/1\nip address 10.0.12.1 255.255.255.252\nno shut\nint g0/2\nip address 10.0.13.1 255.255.255.252\nno shut'),
    R2: r(o + 'int g0/1\nip address 10.0.12.2 255.255.255.252\nno shut\nint g0/2\nip address 10.0.23.1 255.255.255.252\nno shut'),
    R3: r(o + 'int g0/0\nip address 10.3.0.1 255.255.255.0\nno shut\nint g0/1\nip address 10.0.23.2 255.255.255.252\nno shut\nint g0/2\nip address 10.0.13.2 255.255.255.252\nno shut'),
  }, cables: ['A R1:g0/0', 'B R3:g0/0', 'R1:g0/1 R2:g0/1', 'R2:g0/2 R3:g0/1', 'R1:g0/2 R3:g0/2'] });
  ok('neighbors', n.ospfNeighbors(n.dev('R1')).length === 2);
  ok('ospf direct', n.tracert('A', '10.3.0.2').length === 3);
  type(n, 'R1', 'int g0/2\nshut', true);
  ok('ospf reroutes', n.tracert('A', '10.3.0.2').length === 4);
  type(n, 'R1', 'int g0/2\nno shut\nip ospf cost 50', true);
  ok('ospf cost', n.lookup(n.dev('R1'), '10.3.0.2').via === '10.0.12.2');
  type(n, 'R3', 'router ospf 1\npassive-interface g0/2', true);
  ok('passive', n.ospfNeighbors(n.dev('R1')).length === 1);
}
{ // Switch management, SSH, passwords, port security
  const n = build({ devices: { A: pc([0, 0], 'ip 10.0.0.5/24'), X: pc([0, 0], 'ip 10.0.0.6/24'), S: sw('hostname SW1\nip domain-name a.test\nusername admin secret pw\nenable secret top\ncrypto key generate rsa modulus 2048\nint vlan 1\nip address 10.0.0.2 255.255.255.0\nno shut\nline vty 0 4\nlogin local\ntransport input ssh\nint fa0/1\nswitchport mode access\nswitchport port-security\nswitchport port-security mac-address sticky') }, cables: ['A S:fa0/1'] });
  const c = new Cli(n, 'A');
  c.exec('ssh -l admin 10.0.0.2'); c.exec('wrong'); c.exec('pw');
  ok('ssh in', c.prompt === 'SW1>');
  c.exec('en'); ok('hidden password', c.hidden); c.exec('top');
  ok('enable', c.prompt === 'SW1#');
  c.exec('conf t'); c.exec('hostname NEW'); ok('remote change', n.dev('S').cfg.hostname === 'NEW');
  c.exec('end'); ok('leave', /closed/.test(c.exec('exit').out) && c.prompt === 'C:\\>');
  ok('telnet refused', n.tcp('A', '10.0.0.2', 23).state === 'refused');
  n.disconnect(0); cable(n, 'X S:fa0/1');
  ok('port security', !n.ping('X', '10.0.0.2').ok && n.dev('S').cfg.ports['FastEthernet0/1'].err);
}
{ // Command line help and explanations
  const n = new Net(); n.add('router', 0, 0, 'R1');
  const c = new Cli(n, 'R1');
  ok('wrong mode', /configuration mode/.test(c.exec('hostname A').tip[0]));
  c.exec('en'); c.exec('conf t');
  ok('typo', /did you mean interface/.test(c.exec('intreface g0/0').tip?.[0] ?? ''));
  ok('spaced name', (c.exec('interface gigabitethernet 0/0'), c.sel[0] === 'GigabitEthernet0/0'));
  ok('ambiguous', /Ambiguous/.test(c.exec('ip a 1.1.1.1').out));
  ok('incomplete', /Incomplete/.test(c.exec('ip address 1.1.1.1').out) && /A\.B\.C\.D/.test(c.exec('ip address 1.1.1.1').tip[0]));
  ok('do hint', /do/.test(c.exec('show ip route').tip[0]));
  ok('help', c.help('ip ').some((h) => h.word === 'address') && c.help('sh').some((h) => h.word === 'shutdown'));
  ok('tab', c.complete('ip addr') === 'ip address ');
}
console.log(bad ? `${bad} problems` : 'The simulator behaves.');
process.exit(bad ? 1 : 0);
