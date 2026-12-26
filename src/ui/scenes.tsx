// The pictures of a mission. Most of them can be touched.
import { useEffect, useState } from 'preact/hooks';
import data from 'virtual:data';
import { L, lang, tr, type Bi } from '../i18n';
import { build } from '../net/lab';
import { int, maskOf, toIp } from '../net/ip';
import type { Kind } from '../net/net';
import { Courier, Icon, Portrait } from './art';
import { Art } from './closeups';
import { Sim } from './Sim';
import { beep } from './sound';
import { T } from './text';

const bin = (n: number) => n.toString(2).padStart(8, '0');

export function Closeup({ id }: { id: string }) {
  const p = data.closeups[id], [on, setOn] = useState<number | null>(null), [seen, setSeen] = useState<number[]>([]);
  const open = (i: number) => { setOn(on === i ? null : i); if (!seen.includes(i)) setSeen([...seen, i]); beep('tap'); };
  return <figure class="photo"><div class="photo-in" role="group" aria-label={L(p.alt)}><Art id={id} />{p.spots.map((s, i) => <button type="button" class={`spot${on === i ? ' on' : ''}${seen.includes(i) ? ' seen' : ''}`} style={{ left: `${s.x}%`, top: `${s.y}%` }} aria-expanded={on === i} aria-label={`${i + 1}`} onClick={() => open(i)}>{i + 1}</button>)}</div>
    <p class="spot-text" role="status">{on == null ? tr('Tap a number in the picture.', 'اضغط رقمًا في الصورة.') : <span key={on}><b class="num">{on + 1}</b> <T t={p.spots[on].say} /></span>}</p>
    {p.photo && <figcaption><a class="link" href={`https://commons.wikimedia.org/wiki/${encodeURI(p.photo)}`} target="_blank" rel="noopener">{tr('See a photo of a real one', 'شاهد صورة حقيقية')} <Icon name="open" size={15} /></a></figcaption>}</figure>;
}

/** Two sides talking, one line at a time. */
function Ladder({ left, right, rows }: { left: { kind: Kind; name: Bi | string }; right: { kind: Kind; name: Bi | string }; rows: { to: 'left' | 'right'; tag: string; say: Bi }[] }) {
  const [n, setN] = useState(1);
  useEffect(() => { if (n >= rows.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const t = setTimeout(() => setN(n + 1), 1900); return () => clearTimeout(t); }, [n]);
  return <div class="ladder"><div class="ladder-top"><span><Portrait kind={left.kind} size={64} />{L(left.name)}</span><span><Portrait kind={right.kind} size={64} />{L(right.name)}</span></div>
    <ol>{rows.map((r, i) => <li class={`${r.to}${i < n ? ' in' : ''}`}><button type="button" onClick={() => setN(i + 1)} tabIndex={i < n ? 0 : -1}><b dir="ltr">{r.tag}</b><span><T t={r.say} /></span></button></li>)}</ol>
    <button type="button" class="btn small" onClick={() => setN(n >= rows.length ? 1 : n + 1)}>{n >= rows.length ? tr('Play again', 'أعد العرض') : tr('Next line', 'السطر التالي')}</button></div>;
}
/** The packet as envelopes inside each other. */
function Layers() {
  const rows: [string, Bi, Bi, string][] = [
    ['MAC', ['Outer envelope: the next stop', 'المغلف الخارجي: المحطة التالية'], ['Your home router or a switch reads this. It changes at every router.', 'يقرؤه الموجّه أو المبدّل. يتغير عند كل موجّه.'], 'blue'],
    ['IP', ['Second envelope: start and end', 'المغلف الثاني: البداية والنهاية'], ['Who sent it and who should get it. Routers read this.', 'من أرسله ومن يستلمه. تقرؤه الموجّهات.'], 'red'],
    ['TCP', ['Third envelope: which program', 'المغلف الثالث: أي برنامج'], ['Port 443 means a secure web page. It also counts the pieces.', 'المنفذ 443 يعني صفحة ويب آمنة. وهو يعدّ القطع أيضًا.'], 'violet'],
    ['DATA', ['The letter itself', 'الرسالة نفسها'], ['The photo, the page or the chat message.', 'الصورة أو الصفحة أو رسالة المحادثة.'], 'green'],
  ];
  const [n, setN] = useState(0);
  return <div class="layers">{rows.map(([k, t, d, c], i) => <button type="button" class={`layer ${c}${i < n ? ' gone' : ''}${i === n ? ' on' : ''}`} style={{ '--i': i }} onClick={() => setN(i)}><b dir="ltr">{k}</b><span>{L(t)}{i === n && <small>{L(d)}</small>}</span></button>)}
    <button type="button" class="btn small" onClick={() => setN((n + 1) % rows.length)}>{n < 3 ? tr('Open the next envelope', 'افتح المغلف التالي') : tr('Close them all', 'أغلقها كلها')}</button></div>;
}
/** The doors of the command line. */
export function Stairs() {
  const rooms: [string, Bi, Bi, string][] = [
    ['Router>', ['Front door', 'الباب الأمامي'], ['Look only.', 'نظر فقط.'], 'enable'],
    ['Router#', ['Office', 'المكتب'], ['See everything, save, test.', 'رؤية كل شيء، والحفظ، والاختبار.'], 'configure terminal'],
    ['Router(config)#', ['Workshop', 'الورشة'], ['Change the whole device.', 'تغيير الجهاز كله.'], 'interface g0/0'],
    ['Router(config-if)#', ['One port', 'منفذ واحد'], ['Change only this port.', 'تغيير هذا المنفذ فقط.'], ''],
  ];
  const [n, setN] = useState(0);
  return <div class="stairs"><ol>{rooms.map(([p, t, d], i) => <li class={i === n ? 'on' : i < n ? 'past' : ''} style={{ '--i': i }}><b dir="ltr">{p}</b><span>{L(t)}{i === n && <small> · {L(d)}</small>}</span>{i === n && <Courier size={54} />}</li>)}</ol>
    <div class="row"><button type="button" class="btn small" disabled={!n} onClick={() => setN(n - 1)}><code>exit</code></button>{n < 3 && <button type="button" class="btn go small" onClick={() => setN(n + 1)}><code>{rooms[n][3]}</code></button>}{n > 1 && <button type="button" class="btn small" onClick={() => setN(1)}><code>end</code></button>}</div></div>;
}
/** Eight switches that make one number. With a target it becomes a task. */
export function Bits({ target, onDone }: { target?: number; onDone?(): void }) {
  const [v, setV] = useState(target == null ? 65 : 0);
  useEffect(() => { if (v === target) onDone?.(); }, [v]);
  return <div class="bits" dir="ltr">{target != null && <p dir="auto">{tr('Make', 'كوّن')} <b>{target}</b></p>}<div class="bit-row">{[128, 64, 32, 16, 8, 4, 2, 1].map((b) => <button type="button" aria-pressed={!!(v & b)} aria-label={`${b}`} onClick={() => setV(v ^ b)}><small>{b}</small><i>{v & b ? 1 : 0}</i></button>)}</div>
    <output class={v === target ? 'yes' : ''}>{[128, 64, 32, 16, 8, 4, 2, 1].filter((b) => v & b).join(' + ') || 0} = <b>{v}</b></output></div>;
}
/** Slide the border between network and device. With a target it becomes a task. */
export function Mask({ ip = '192.168.10.77', at = 24, target, onDone }: { ip?: string; at?: number; target?: number; onDone?(): void }) {
  const [n, setN] = useState(at);
  useEffect(() => { if (n === target) onDone?.(); }, [n]);
  const m = int(maskOf(n)), net = (int(ip) & m) >>> 0, last = (net | (~m >>> 0)) >>> 0, bits = ip.split('.').map((x) => bin(+x)).join('');
  return <div class="maskbox"><div class="maskbits" dir="ltr">{[0, 1, 2, 3].map((o) => <span>{[...bits.slice(o * 8, o * 8 + 8)].map((b, i) => <i class={o * 8 + i < n ? 'net' : 'host'}>{b}</i>)}</span>)}</div>
    <input type="range" dir="ltr" min={8} max={30} value={n} aria-label={tr('Mask length', 'طول القناع')} onInput={(e) => setN(+e.currentTarget.value)} />
    <dl dir="ltr"><div><dt dir="auto">{tr('Address', 'العنوان')}</dt><dd>{ip} <b>/{n}</b></dd></div><div><dt dir="auto">{tr('Mask', 'القناع')}</dt><dd>{maskOf(n)}</dd></div><div><dt dir="auto">{tr('Network', 'الشبكة')}</dt><dd>{toIp(net)}</dd></div><div><dt dir="auto">{tr('Broadcast', 'البث')}</dt><dd>{toIp(last)}</dd></div><div class="big"><dt dir="auto">{tr('Room for devices', 'أماكن للأجهزة')}</dt><dd>{(2 ** (32 - n) - 2).toLocaleString('en')}</dd></div></dl></div>;
}
/** Cuts a /24 into equal pieces. */
export function Split({ target, onDone, base = '192.168.5' }: { target?: number; onDone?(): void; base?: string }) {
  const [n, setN] = useState(24), parts = 2 ** (n - 24), size = 256 / parts;
  useEffect(() => { if (n === target) onDone?.(); }, [n]);
  return <div class="split"><div class="cake" dir="ltr" style={{ '--n': Math.min(parts, 8) }}>{Array.from({ length: parts }, (_, i) => <span style={{ '--h': (i * 47) % 360 }}><b>.{i * size}</b><small>/{n}</small></span>)}</div>
    <div class="row"><button type="button" class="btn small" disabled={n === 24} onClick={() => setN(n - 1)}>{tr('Join', 'ادمج')}</button><button type="button" class="btn go small" disabled={n === 28} onClick={() => setN(n + 1)}>{tr('Cut in half', 'اقسم نصفين')}</button></div>
    <p dir="auto"><b>{parts}</b> {parts === 1 ? tr('network', 'شبكة') : tr('networks', 'شبكات')} · <b>{size - 2}</b> {tr('devices in each', 'جهازًا في كل واحدة')} · <code dir="ltr">{maskOf(n)}</code> <span class="quiet" dir="ltr">{base}.0</span></p></div>;
}
function Wifi() {
  const [ch, setCh] = useState([1, 3, 6]);
  const clash = ch.flatMap((a, i) => ch.slice(i + 1).map((b) => Math.abs(a - b) < 5)).filter(Boolean).length;
  const col = ['#ff4f64', '#2f7bff', '#17b26a'];
  return <div class="wifi"><svg viewBox="0 0 340 120" aria-hidden="true" dir="ltr">{ch.map((c, i) => { const x = 28 + (c - 1) * 23; return <g><path d={`M${x - 46} 96C${x - 40} 10 ${x - 24} 14 ${x} 14S${x + 40} 10 ${x + 46} 96`} fill={col[i]} fill-opacity=".35" stroke={col[i]} stroke-width="3" /></g>; })}<path d="M4 96h332" stroke="currentColor" stroke-width="2" />{Array.from({ length: 13 }, (_, i) => <text x={28 + i * 23} y="113" text-anchor="middle" font-size="12" fill="currentColor">{i + 1}</text>)}</svg>
    {ch.map((c, i) => <label style={{ color: col[i] }}>{tr('Access point', 'نقطة وصول')} {i + 1}<input type="range" dir="ltr" min={1} max={13} value={c} onInput={(e) => setCh(ch.map((x, k) => (k === i ? +e.currentTarget.value : x)))} /><b>{c}</b></label>)}
    <p class={clash ? 'bad' : 'good'} role="status">{clash ? tr('They talk over each other. Move them apart.', 'يتكلمون فوق بعضهم. أبعدهم عن بعض.') : tr('Quiet air! Nobody disturbs anybody.', 'هواء هادئ! لا أحد يزعج أحدًا.')}</p></div>;
}
function Ip6() {
  const [n, setN] = useState(0);
  const s: [string, Bi][] = [['2001:0db8:0000:0000:0000:0000:0000:0010', ['The full address: 8 groups', 'العنوان الكامل: 8 مجموعات']], ['2001:db8:0:0:0:0:0:10', ['Drop zeros at the start of each group', 'احذف الأصفار في بداية كل مجموعة']], ['2001:db8::10', ['Replace one long run of zeros with ::', 'استبدل سلسلة أصفار واحدة طويلة بـ ::']]];
  return <div class="ip6"><p dir="ltr" key={n}>{s[n][0]}</p><span>{L(s[n][1])}</span><button type="button" class="btn go small" onClick={() => setN((n + 1) % 3)}>{n < 2 ? tr('Make it shorter', 'اختصره') : tr('Start again', 'ابدأ من جديد')}</button></div>;
}
/** The world at each layer of the model, as a stack to touch. */
function Model() {
  const rows: [string, string, Bi][] = [['7 · 6 · 5', 'Application', ['Your browser, mail and chat', 'المتصفح والبريد والمحادثة']], ['4', 'Transport', ['TCP and UDP: which program, and did it arrive?', 'TCP وUDP: أي برنامج، وهل وصل؟']], ['3', 'Network', ['IP addresses and routers', 'عناوين IP والموجّهات']], ['2', 'Data link', ['MAC addresses and switches', 'عناوين MAC والمبدّلات']], ['1', 'Physical', ['Cables, light and radio', 'الكابلات والضوء والراديو']]];
  const [n, setN] = useState(4);
  return <ol class="model">{rows.map(([k, name, d], i) => <li><button type="button" class={i === n ? 'on' : ''} style={{ '--i': i }} onClick={() => setN(i)}><b dir="ltr">{k}</b><span><strong dir="ltr">{name}</strong>{i === n && <small>{L(d)}</small>}</span></button></li>)}</ol>;
}
const Cast = ({ items }: { items: { kind?: Kind; courier?: boolean; name: Bi | string; note?: Bi }[] }) => <ul class="cast">{items.map((x) => <li>{x.courier ? <Courier size={84} wave /> : <Portrait kind={x.kind!} />}<b>{L(x.name)}</b>{x.note && <span><T t={x.note} /></span>}</li>)}</ul>;
function Flips({ items }: { items: { front: Bi | string; back: Bi }[] }) {
  const [open, setOpen] = useState<number[]>([]);
  return <ul class="flips">{items.map((x, i) => { const on = open.includes(i); return <li><button type="button" class={on ? 'on' : ''} aria-expanded={on} onClick={() => setOpen(on ? open.filter((k) => k !== i) : [...open, i])}>{on ? <span><T t={x.back} /></span> : <b>{typeof x.front === 'string' ? <span dir="ltr">{x.front}</span> : L(x.front)}</b>}{!on && <small>{tr('Tap me', 'اضغطني')}</small>}</button></li>; })}</ul>;
}
const Code = ({ lines }: { lines: { cmd: string; say?: Bi }[] }) => <ol class="code" dir="ltr">{lines.map((x) => <li><code>{x.cmd}</code>{x.say && <span dir={lang.value === 'ar' ? 'rtl' : 'ltr'}><T t={x.say} /></span>}</li>)}</ol>;
const Address = ({ ip, len }: { ip: string; len: number }) => { const k = Math.round(len / 8), o = ip.split('.'); return <div class="addr" dir="ltr"><span class="net">{o.slice(0, k).join('.')}.<small dir="auto">{tr('street = network', 'الشارع = الشبكة')}</small></span><span class="host">{o.slice(k).join('.')}<small dir="auto">{tr('house = device', 'البيت = الجهاز')}</small></span></div>; };
const Table = ({ head, rows }: { head: Bi[]; rows: (Bi | string)[][] }) => <div class="scroll"><table><thead><tr>{head.map((h) => <th>{L(h)}</th>)}</tr></thead><tbody>{rows.map((r) => <tr>{r.map((c) => <td>{typeof c === 'string' ? <code dir="ltr">{c}</code> : <T t={c} />}</td>)}</tr>)}</tbody></table></div>;
/** Six ways a wire can be placed in the plug. */
function Plug() {
  const w: [string, Bi][] = [['#ffb27a', ['white-orange', 'أبيض برتقالي']], ['#ff7a1a', ['orange', 'برتقالي']], ['#a9e6b8', ['white-green', 'أبيض أخضر']], ['#2f7bff', ['blue', 'أزرق']], ['#b3d0ff', ['white-blue', 'أبيض أزرق']], ['#17a34a', ['green', 'أخضر']], ['#dcbfa0', ['white-brown', 'أبيض بني']], ['#8a5a2b', ['brown', 'بني']]];
  const [n, setN] = useState(0);
  return <div class="rj"><svg viewBox="0 0 220 150" role="img" aria-label="T568B" dir="ltr"><path d="M30 8h160v84h-18v22H48V92H30z" fill="#eaf3ff" stroke="#1b1f4b" stroke-width="4" stroke-linejoin="round" />{w.map(([c], i) => <g onClick={() => setN(i)} style={{ cursor: 'pointer' }}><rect x={40 + i * 17.800} y="14" width="13" height={i === n ? 134 : 124} rx="4" fill={c} stroke="#1b1f4b" stroke-width={i === n ? 4 : 2} />{i % 2 === 0 && <path d={`M${43 + i * 17.800} 40l8 -6M${43 + i * 17.800} 64l8 -6M${43 + i * 17.800} 88l8 -6`} stroke="#fff" stroke-width="4" />}<rect x={42 + i * 17.800} y="12" width="9" height="16" fill="#ffc61a" /></g>)}</svg><p role="status"><b>{n + 1}</b> {L(w[n][1])} <button type="button" class="btn small" onClick={() => setN((n + 1) % 8)}>{tr('Next wire', 'السلك التالي')}</button></p></div>;
}
function Board({ net }: { net: Spec }) { const [n] = useState(() => build(net)); return <Sim net={n} log={[]} watch />; }
const Pic = ({ mood, text }: { mood?: 'happy' | 'sad'; text?: Bi }) => <div class="hello-courier"><Courier size={150} wave mood={mood ?? 'happy'} />{text && <p class="bubble"><T t={text} /></p>}</div>;

export const SCENES = ['courier', 'cast', 'closeup', 'ladder', 'layers', 'stairs', 'bits', 'mask', 'split', 'wifi', 'ip6', 'model', 'flips', 'code', 'address', 'table', 'plug', 'board'];
export function SceneView({ scene: s }: { scene: Scene }) {
  switch (s.type) {
    case 'courier': return <Pic mood={s.mood} text={s.text} />;
    case 'cast': return <Cast items={s.items} />;
    case 'closeup': return <Closeup id={s.id} />;
    case 'ladder': return <Ladder left={s.left} right={s.right} rows={s.rows} />;
    case 'layers': return <Layers />;
    case 'stairs': return <Stairs />;
    case 'bits': return <Bits />;
    case 'mask': return <Mask ip={s.ip} at={s.at} />;
    case 'split': return <Split />;
    case 'wifi': return <Wifi />;
    case 'ip6': return <Ip6 />;
    case 'model': return <Model />;
    case 'flips': return <Flips items={s.items} />;
    case 'code': return <Code lines={s.lines} />;
    case 'address': return <Address ip={s.ip} len={s.len} />;
    case 'table': return <Table head={s.head} rows={s.rows} />;
    case 'plug': return <Plug />;
    case 'board': return <Board net={s.net} />;
    default: return null;
  }
}

