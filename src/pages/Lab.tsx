import { useMemo, useState } from 'preact/hooks';
import data from 'virtual:data';
import { L, tr } from '../i18n';
import { build } from '../net/lab';
import { Net } from '../net/net';
import { store } from '../store';
import { Sim } from '../ui/Sim';
import { T } from '../ui/text';
import { Icon } from '../ui/art';
import { beep } from '../ui/sound';

const load = (key: string) => { try { const s = store.p.nets[key]; return s ? Net.load(s) : null; } catch { return null; } };
export function Lab() {
  const [round, setRound] = useState(0), [start, setStart] = useState<Net | null>(null), [note, setNote] = useState('');
  const net = useMemo(() => start ?? load('now') ?? build(data.examples[0].net), [round]);
  const open = (n: Net) => { setStart(n); setRound(round + 1); store.net('now', n.save()); };
  const mine = Object.keys(store.p.nets).filter((k) => k !== 'now');
  const file = async (f?: File) => { if (!f) return; try { open(Net.load(JSON.parse(await f.text()))); setNote(''); } catch { beep('bad'); setNote(tr('This file is not a network from this site.', 'هذا الملف ليس شبكة من هذا الموقع.')); } };
  return <main class="labpage"><header class="head"><h1>{tr('Simulator', 'المحاكي')}</h1><p>{tr('Build anything you like. Your network is saved as you go.', 'ابنِ ما تشاء. تُحفظ شبكتك أثناء العمل.')}</p></header>
    <div class="shelf"><span>{tr('Start from:', 'ابدأ من:')}</span><button type="button" class="chip" onClick={() => open(new Net())}>{tr('Empty board', 'لوحة فارغة')}</button>{data.examples.map((x) => <button type="button" class="chip" title={L(x.about)} onClick={() => open(build(x.net))}>{L(x.name)}</button>)}{mine.map((k) => <span class="chip mine"><button type="button" onClick={() => open(load(k)!)}><bdi>{k}</bdi></button><button type="button" aria-label={tr(`Delete ${k}`, `احذف ${k}`)} onClick={() => store.net(k, null)}><Icon name="x" size={15} /></button></span>)}</div>
    <Sim key={round} net={net} log={[]} build onChange={() => store.net('now', net.save())} />
    <form class="row keep" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget as HTMLFormElement, n = String(new FormData(f).get('n')).trim(); if (!n || n === 'now') return; store.net(n, net.save()); f.reset(); beep('good'); }}><input name="n" maxLength={30} placeholder={tr('Name this network', 'سمِّ هذه الشبكة')} aria-label={tr('Name this network', 'سمِّ هذه الشبكة')} /><button class="btn small"><Icon name="save" size={17} />{tr('Keep it', 'احتفظ بها')}</button>
      <button type="button" class="btn small" onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(net.save())], { type: 'application/json' })); a.download = 'network.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }}>{tr('Download', 'نزّل')}</button><label class="btn small">{tr('Open a file', 'افتح ملفًا')}<input type="file" accept=".json,application/json" hidden onChange={(e) => { file(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label></form>
    {note && <p class="bad" role="alert">{note}</p>}
    <details class="limits"><summary>{tr('What this simulator can and cannot do', 'ما يستطيعه هذا المحاكي وما لا يستطيعه')}</summary><p><T t={['It runs switches, VLANs, trunks, spanning tree, static routes, OSPF, DHCP, DNS, NAT, access lists, port security, SSH and Telnet, with the common commands. It works with IPv4 only. It has no Wi-Fi, no serial links and no EtherChannel. For those, use Cisco Packet Tracer.', 'يشغّل المبدّلات وشبكات VLAN والجذوع والشجرة الممتدة والمسارات الثابتة وOSPF وDHCP وDNS وNAT وقوائم الوصول وحماية المنافذ وSSH وTelnet بالأوامر الشائعة. يعمل مع IPv4 فقط، ولا يدعم Wi-Fi ولا الروابط التسلسلية ولا EtherChannel. لهذه استخدم Cisco Packet Tracer.']} /></p></details>
  </main>;
}
