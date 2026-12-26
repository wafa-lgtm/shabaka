import { useMemo, useState } from 'preact/hooks';
import data from 'virtual:data';
import questions from 'virtual:questions';
import { L, count, lang, tr, type Bi } from '../i18n';
import { COMMANDS, MODE_NAMES } from '../net/cli';
import { build, passes } from '../net/lab';
import { int, maskOf, toIp } from '../net/ip';
import { go, href } from '../router';
import { REASONS, sample } from '../smart/explain';
import { store } from '../store';
import { Courier, Icon } from '../ui/art';
import { Sim } from '../ui/Sim';
import { beep } from '../ui/sound';
import { T } from '../ui/text';
import { Choose } from './Mission';

const TABS: [string, Bi][] = [['', ['Repair shop', 'ورشة الإصلاح']], ['addresses', ['Address game', 'لعبة العناوين']], ['review', ['Review', 'مراجعة']], ['commands', ['Commands', 'الأوامر']], ['failures', ['Why did it fail?', 'لماذا فشلت؟']]];
export function Practice({ id = '' }: { id?: string }) {
  const due = store.due().filter((x) => questions.some((q) => q.id === x)).length;
  return <main class="practice"><header class="head"><h1>{tr('Practice', 'تدريب')}</h1></header>
    <nav class="subnav" aria-label={tr('Practice', 'تدريب')}>{TABS.map(([k, n]) => <a href={href('practice', k || undefined)} aria-current={k === id ? 'page' : undefined}>{L(n)}{k === 'review' && due > 0 && <i>{due}</i>}</a>)}</nav>
    {id === 'addresses' ? <Game /> : id === 'review' ? <Review /> : id === 'commands' ? <Commands /> : id === 'failures' ? <Failures /> : <Shop />}</main>;
}
const LEVEL: Bi[] = [['Warm-up', 'إحماء'], ['Medium', 'متوسط'], ['Tricky', 'صعب']];
function Shop() {
  return <><p class="lead">{tr('Each network is broken on purpose. Find out why, then fix it. This is what the job feels like.', 'كل شبكة معطّلة عن قصد. اكتشف السبب ثم أصلحه. هكذا يبدو العمل الحقيقي.')}</p>
    <ul class="jobs">{data.repair.map((r) => <li><a href={href('repair', r.id)} class={store.p.repairs[r.id] ? 'done' : ''}><span class={`level l${r.level}`}>{L(LEVEL[r.level - 1])}</span><b>{L(r.title)}</b><span><T t={r.story} /></span>{store.p.repairs[r.id] && <em><Icon name="check" size={16} />{tr('Repaired', 'أُصلحت')}</em>}</a></li>)}</ul></>;
}
export function Repair({ id }: { id: string }) {
  const at = data.repair.findIndex((r) => r.id === id), r = data.repair[at];
  const [round, setRound] = useState(0), [hint, setHint] = useState(0), [ok, setOk] = useState<boolean[]>([]);
  const net = useMemo(() => (r ? build(r.start) : null), [id, round]);
  if (!r || !net) { go('practice'); return null; }
  const fixed = ok.length > 0 && ok.every(Boolean), next = data.repair[at + 1];
  const check = () => { const n = r.goals.map((g) => passes(net, g.check)); if (n.every(Boolean) && !fixed) { beep('win'); store.repair(id, hint > 0); } setOk(n); };
  return <main class="mission wide" key={id}><div class="mbar"><a class="round" href={href('practice')} aria-label={tr('Back to the repair shop', 'العودة إلى ورشة الإصلاح')}><Icon name="x" /></a><span class={`level l${r.level}`}>{L(LEVEL[r.level - 1])}</span></div>
    <article class="card"><h1>{L(r.title)}</h1><p class="lead"><T t={r.story} /></p>
      <ol class="goals">{r.goals.map((g, i) => <li class={ok[i] ? 'done' : ''}><i>{ok[i] ? <Icon name="check" size={16} /> : i + 1}</i><span><T t={g.say} /></span></li>)}</ol>
      {fixed && <div class="solved" role="status"><Courier size={90} wave /><div><b>{tr('It works again!', 'عادت تعمل!')}</b><p><T t={r.why} /></p>{next ? <a class="btn go small" href={href('repair', next.id)}>{tr('Next job', 'المهمة التالية')}</a> : <a class="btn go small" href={href('practice')}>{tr('Back to the shop', 'العودة إلى الورشة')}</a>}</div></div>}
      <Sim key={round} net={net} log={[]} onChange={check} />
      <div class="hints">{r.hints.slice(0, hint).map((h) => <p class="hint"><T t={h} /></p>)}{hint < r.hints.length && !fixed && <button type="button" class="btn small" onClick={() => setHint(hint + 1)}><Icon name="help" size={17} />{hint ? tr('Another hint', 'تلميح آخر') : tr('Give me a hint', 'أعطني تلميحًا')}</button>}<button type="button" class="link" onClick={() => { setRound(round + 1); setOk([]); }}><Icon name="undo" size={16} />{tr('Break it again', 'أعد العطل')}</button></div>
    </article></main>;
}

// ---- Address game ---------------------------------------------------------
const rnd = (a: number, b: number) => a + Math.floor(Math.random() * (b - a + 1));
export function makeQuestion(level: number) {
  const len = level < 1 ? 24 : level < 2 ? rnd(25, 28) : rnd(18, 30), base = [[10, rnd(0, 255)], [172, rnd(16, 31)], [192, 168]][rnd(0, 2)];
  const ip = ((base[0] << 24 | base[1] << 16 | rnd(0, 255) << 8 | rnd(1, 254)) >>> 0), m = int(maskOf(len)), size = 2 ** (32 - len);
  const net = (ip & m) >>> 0, last = net + size - 1, a = `${toIp(ip)}/${len}`, kind = rnd(0, level < 1 ? 3 : 5);
  const octet = Math.min(3, Math.floor(len / 8)), block = 2 ** (8 - (len - octet * 8));
  const step: Bi = [`The mask is ${maskOf(len)}. In number ${octet + 1} the networks start every ${block === 256 ? 'single step, because all of it belongs to the device' : block}. So this one runs from ${toIp(net)} to ${toIp(last)}.`, `القناع هو ${maskOf(len)}. في الرقم ${octet + 1} ${block === 256 ? 'كل القيم للجهاز' : `تبدأ الشبكات كل ${block}`}. فهذه الشبكة تمتد من ${toIp(net)} إلى ${toIp(last)}.`];
  const near = (v: number) => [v + size, v - size, v + 1, v - 1, v + size * 2, v + 2].filter((x) => x > 0 && x < 2 ** 32 && x !== v).map(toIp);
  const make = (ask: Bi, right: string, wrong: string[]) => ({ ask, options: [right, ...[...new Set(wrong)].filter((x) => x !== right).slice(0, 3)], answer: 0, why: step });
  if (kind === 0) return make([`Which network does \`${a}\` belong to?`, `إلى أي شبكة ينتمي \`${a}\`؟`], toIp(net), near(net));
  if (kind === 1) return make([`What is the broadcast address of \`${a}\`?`, `ما عنوان البث لشبكة \`${a}\`؟`], toIp(last), near(last));
  if (kind === 2) return make([`How is \`/${len}\` written as a mask?`, `كيف يُكتب \`/${len}\` كقناع؟`], maskOf(len), [len - 1, len + 1, len + 2, len - 2].filter((x) => x > 7 && x < 31).map(maskOf));
  if (kind === 3) return make([`What is the first address a device can use in \`${toIp(net)}/${len}\`?`, `ما أول عنوان يستطيع جهاز استخدامه في \`${toIp(net)}/${len}\`؟`], toIp(net + 1), [toIp(net), toIp(net + 2), toIp(last), toIp(last - 1)]);
  if (kind === 4) return make([`How many devices fit in a \`/${len}\`?`, `كم جهازًا تتسع له شبكة \`/${len}\`؟`], String(size - 2), [size, size / 2 - 2, size * 2 - 2, size - 1].filter((x) => x > 0).map(String));
  const good = toIp(net + rnd(1, size - 2));
  return make([`Which address is a neighbour of \`${a}\`?`, `أي عنوان هو جار لـ \`${a}\`؟`], good === toIp(ip) ? toIp(ip === net + 1 ? net + 2 : net + 1) : good, [toIp(last + 1 + rnd(1, size - 2)), toIp(net - rnd(2, size - 1)), toIp(last + size + 1)]);
}
function Game() {
  const [streak, setStreak] = useState(0), [n, setN] = useState(0), [done, setDone] = useState(false);
  const q = useMemo(() => makeQuestion(streak < 3 ? 0 : streak < 7 ? 1 : 2), [n]);
  return <section class="card game"><div class="scorebar"><span><Icon name="flame" size={22} /><b>{streak}</b> {tr('in a row', 'متتالية')}</span><span>{tr('Best', 'الأفضل')} <b>{store.p.game.best}</b></span></div>
    <h2><T t={q.ask} /></h2><Choose key={n} q={q} onAnswer={(right, first) => { if (right) { const s = first ? streak + 1 : 0; setStreak(s); setDone(true); store.score(s, first ? 1 : 0); } else setStreak(0); }} />
    {done && <button type="button" class="btn go" onClick={() => { setN(n + 1); setDone(false); }}>{tr('Next question', 'السؤال التالي')}</button>}
    <p class="quiet">{tr('It gets harder after 3 and after 7 in a row.', 'تزداد الصعوبة بعد 3 ثم بعد 7 إجابات متتالية.')}</p></section>;
}
function Review() {
  const list = useMemo(() => { const due = new Set(store.due()); return questions.filter((q) => due.has(q.id)).slice(0, 10); }, []);
  const [at, setAt] = useState(0), [ok, setOk] = useState(false);
  const q = list[at];
  if (!q) return <section class="card center"><Courier size={130} wave /><h2>{at ? tr('Review done!', 'انتهت المراجعة!') : tr('Nothing to review today', 'لا شيء للمراجعة اليوم')}</h2><p>{tr('Questions from your missions come back here after 1, 3, 7, 16 and 35 days. A wrong answer comes back at once.', 'تعود أسئلة مهماتك إلى هنا بعد 1 و3 و7 و16 و35 يومًا. والإجابة الخاطئة تعود فورًا.')}</p><a class="btn go" href="#/">{tr('To the map', 'إلى الخريطة')}</a></section>;
  return <section class="card game"><div class="scorebar"><span>{at + 1}/{list.length}</span></div><h2><T t={q.ask} /></h2><Choose key={at} q={q} onAnswer={(right, first) => { if (first) store.answer(q.id, right); if (right) setOk(true); }} />{ok && <button type="button" class="btn go" onClick={() => { setAt(at + 1); setOk(false); }}>{tr('Continue', 'متابعة')}</button>}</section>;
}
function Commands() {
  const [f, setF] = useState('');
  const rows = useMemo(() => { const seen = new Set<string>(); return COMMANDS.filter((c) => { const k = c.path + c.modes; if (seen.has(k)) return false; seen.add(k); return true; }); }, []);
  const words = f.toLowerCase().trim(), hit = rows.filter((c) => !words || c.path.includes(words) || c.help[0].toLowerCase().includes(words) || c.help[1].includes(f.trim()));
  const nice = (p: string) => p.replace(/<(\w+)>/g, (_, w) => `<${({ n: 'number', word: 'name', ip: 'address', if: 'port', rest: 'text', wild: 'wildcard' } as Record<string, string>)[w] ?? w}>`);
  const groups = new Map<string, typeof hit>();
  for (const c of hit) { const k = Array.isArray(c.modes) ? c.modes.at(-1)! : c.modes; groups.set(k, [...(groups.get(k) ?? []), c]); }
  return <><label class="find"><span>{tr('Find a command', 'ابحث عن أمر')}</span><input type="search" value={f} onInput={(e) => setF(e.currentTarget.value)} placeholder={tr('vlan, route, password…', 'vlan أو route أو كلمة مرور…')} /></label>
    <p class="quiet" role="status">{count(hit.length, ['command', 'commands'], ['أمر واحد', 'أمران', 'أوامر', 'أمرًا'])}. {tr('All of them work in the simulator.', 'كلها تعمل في المحاكي.')}</p>
    {[...groups].map(([k, list]) => <section class="cmds"><h2>{L((MODE_NAMES as unknown as Record<string, Bi>)[k] ?? k)}</h2><ul>{list.map((c) => <li><code dir="ltr">{nice(c.path)}</code><span>{L(c.help as Bi)}{c.only && <small> · {c.only === 'router' ? tr('router only', 'للموجّه فقط') : tr('switch only', 'للمبدّل فقط')}</small>}</span></li>)}</ul></section>)}</>;
}
function Failures() {
  return <><p class="lead">{tr('Every reason the simulator can give when a packet is lost, and what to do about it.', 'كل الأسباب التي قد يذكرها المحاكي عند ضياع حزمة، وما الذي تفعله حيالها.')}</p><ul class="fails" key={lang.value}>{REASONS.map((w) => { const s = sample(w); return <li><b><T t={s.what} /></b><span><T t={s.fix} /></span></li>; })}</ul></>;
}
