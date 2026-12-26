// A mission: one card at a time. A card shows something, asks something, or gives the learner a network to work on.
import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import missions from 'virtual:missions';
import worlds from 'virtual:worlds';
import { L, lang, tr, type Bi } from '../i18n';
import { build, passes, perform } from '../net/lab';
import { Net } from '../net/net';
import { href } from '../router';
import { store } from '../store';
import { Courier, Icon } from '../ui/art';
import { Bits, Mask, SceneView, Split } from '../ui/scenes';
import { Sim, type SimApi } from '../ui/Sim';
import { beep, speak } from '../ui/sound';
import { T } from '../ui/text';

export const Stars = ({ n, size = 20 }: { n: number; size?: number }) => <span class="stars" role="img" aria-label={tr(`${n} of 3 stars`, `${n} من 3 نجوم`)}>{[1, 2, 3].map((i) => <span class={i <= n ? 'on' : ''}><Icon name="star" size={size} /></span>)}</span>;
const order = worlds.flatMap((w) => w.missions.map((m) => ({ ...m, world: w })));
const shuffle = <V,>(a: V[]) => { const r = [...a]; for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; } return r; };

/** The network of a step: the last one that was set up, with every goal up to this step done. */
export function netAt(steps: Step[], at: number) {
  let from = at;
  while (from > 0 && (!steps[from].start || steps[from].start === 'keep')) from--;
  const start = steps[from].start;
  const net = start && start !== 'keep' ? build(start) : new Net();
  for (let i = from; i < at; i++) for (const g of steps[i].goals ?? []) perform(net, g);
  net.trace = [];
  return net;
}

export function Choose({ q, onAnswer, bare }: { q: { ask: Bi; options: (Bi | string)[]; answer: number; why: Bi }; onAnswer(right: boolean, first: boolean): void; bare?: boolean }) {
  const list = useMemo(() => shuffle(q.options.map((o, i) => ({ o, i }))), [q]);
  const [wrong, setWrong] = useState<number[]>([]), [right, setRight] = useState(false);
  const pick = (i: number) => { if (right || wrong.includes(i)) return; const good = i === q.answer; beep(good ? 'good' : 'bad'); if (good) setRight(true); else setWrong([...wrong, i]); onAnswer(good, !wrong.length); };
  return <div class="choose"><ul>{list.map(({ o, i }) => <li><button type="button" class={right && i === q.answer ? 'yes' : wrong.includes(i) ? 'no' : ''} disabled={wrong.includes(i)} onClick={() => pick(i)}>{typeof o === 'string' ? <code dir="ltr">{o}</code> : <span><T t={o} /></span>}{right && i === q.answer && <Icon name="check" />}{wrong.includes(i) && <Icon name="x" />}</button></li>)}</ul>
    <div role="status">{right ? !bare && <p class="why"><T t={q.why} /></p> : wrong.length > 0 && <p class="again">{tr('Not this one. Try another.', 'ليست هذه. جرّب غيرها.')}</p>}</div></div>;
}
function Match({ pairs, onDone, onMiss }: { pairs: [Txt, Txt][]; onDone(): void; onMiss(): void }) {
  const right = useMemo(() => shuffle(pairs.map((_, i) => i)), [pairs]);
  const [a, setA] = useState<number | null>(null), [ok, setOk] = useState<number[]>([]), [bad, setBad] = useState<number | null>(null);
  const word = (t: Txt) => (typeof t === 'string' ? <code dir="ltr">{t}</code> : <span><T t={t} /></span>);
  const pick = (i: number) => { if (a == null) return; if (i === a) { const n = [...ok, i]; setOk(n); setA(null); beep('good'); if (n.length === pairs.length) onDone(); } else { setBad(i); beep('bad'); onMiss(); setTimeout(() => setBad(null), 500); } };
  return <div class="match"><ul>{pairs.map((p, i) => <li><button type="button" class={ok.includes(i) ? 'yes' : a === i ? 'on' : ''} disabled={ok.includes(i)} aria-pressed={a === i} onClick={() => { setA(i); beep('tap'); }}>{word(p[0])}</button></li>)}</ul><ul>{right.map((i) => <li><button type="button" class={ok.includes(i) ? 'yes' : bad === i ? 'no' : ''} disabled={ok.includes(i)} onClick={() => pick(i)}>{word(pairs[i][1])}</button></li>)}</ul>
    <p class="quiet" role="status">{ok.length === pairs.length ? tr('All matched!', 'اكتملت كلها!') : a == null ? tr('Tap one on this side, then its partner.', 'اضغط واحدة من هذا الجانب ثم شريكتها.') : tr('Now tap its partner on the other side.', 'الآن اضغط شريكتها في الجانب الآخر.')}</p></div>;
}
function Order({ items, onDone, onMiss }: { items: Txt[]; onDone(): void; onMiss(): void }) {
  const pool = useMemo(() => shuffle(items.map((_, i) => i)), [items]);
  const [n, setN] = useState(0), [bad, setBad] = useState<number | null>(null);
  const word = (t: Txt) => (typeof t === 'string' ? <code dir="ltr">{t}</code> : <span><T t={t} /></span>);
  const pick = (i: number) => { if (i === n) { beep('good'); setN(n + 1); if (n + 1 === items.length) onDone(); } else { setBad(i); beep('bad'); onMiss(); setTimeout(() => setBad(null), 500); } };
  return <div class="order"><ol>{items.slice(0, n).map((x) => <li>{word(x)}</li>)}</ol><ul>{pool.filter((i) => i >= n).map((i) => <li><button type="button" class={bad === i ? 'no' : ''} onClick={() => pick(i)}>{word(items[i])}</button></li>)}</ul></div>;
}
function Lab({ steps, at, onDone, onHelp }: { steps: Step[]; at: number; onDone(): void; onHelp(): void }) {
  const step = steps[at];
  const [round, setRound] = useState(0);
  const { net, log } = useMemo(() => ({ net: netAt(steps, at), log: [] as string[] }), [at, round]);
  const goals = step.goals!, [ok, setOk] = useState(() => goals.map(() => false)), [ask, setAsk] = useState<number | null>(null);
  const api = useRef<SimApi | null>(null);
  const check = () => {
    // A goal that was reached stays reached: later steps may change it on purpose.
    const next = goals.map((g, i) => ok[i] || passes(net, g.check, log));
    if (next.some((v, i) => v && !ok[i])) { beep('good'); setAsk(null); }
    setOk(next);
    if (next.every(Boolean) && !ok.every(Boolean)) onDone();
  };
  useEffect(() => { setOk(goals.map((g) => passes(net, g.check, log))); }, [net]);
  const now = ok.indexOf(false);
  return <div class="lab"><ol class="goals">{goals.map((g, i) => <li class={ok[i] ? 'done' : i === now ? 'now' : ''}><i>{ok[i] ? <Icon name="check" size={16} /> : i + 1}</i><span><T t={g.do} />{i === now && <span class="goal-help"><button type="button" class="link" aria-expanded={ask === i} onClick={() => { if (ask !== i) onHelp(); setAsk(ask === i ? null : i); }}>{tr('Help me', 'ساعدني')}</button></span>}
    {ask === i && i === now && <span class="hint">{g.tip && <span><T t={g.tip} /></span>}{(g.exec ?? g.run) && <pre dir="ltr">{g.on && <small>{g.on}</small>}{(g.exec ?? g.run)!.trim()}</pre>}<button type="button" class="btn small" onClick={() => api.current?.perform(g)}>{tr('Do it for me', 'نفّذها عني')}</button></span>}</span></li>)}</ol>
    <div><Sim key={round} net={net} log={log} onChange={check} build={step.build} api={api} />
    <button type="button" class="link reset" onClick={() => { setRound(round + 1); setAsk(null); }}><Icon name="undo" size={16} />{tr('Start this network again', 'أعد هذه الشبكة من البداية')}</button></div></div>;
}
function Watch({ steps, at }: { steps: Step[]; at: number }) {
  const net = useMemo(() => netAt(steps, at), [at]), api = useRef<SimApi | null>(null);
  const [n, setN] = useState(0);
  const go = () => { const [a, b, kind] = steps[at].send!.split(/\s+/); api.current?.send(a, b, kind); setN(n + 1); };
  return <div class="watch"><Sim net={net} log={[]} watch api={api} /><p><button type="button" class="btn go" onClick={go}><Icon name="send" />{n ? tr('Send it again', 'أرسلها مجددًا') : tr('Send the packet', 'أرسل الحزمة')}</button></p>{n > 0 && steps[at].after && <p class="why"><T t={steps[at].after!} /></p>}</div>;
}

export function Mission({ id }: { id: string }) {
  const [m, setM] = useState<Mission | null>(null), [lost, setLost] = useState(false);
  const [at, setAt] = useState(0), [solved, setSolved] = useState<number[]>([]), [slipped, setSlipped] = useState(false), [miss, setMiss] = useState(0), [end, setEnd] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { setM(null); setEnd(false); setMiss(0); setSolved([]); setLost(false); if (!missions[id]) { setLost(true); return; } missions[id]().then((x) => { setM(x.default); setAt(Math.min(store.p.steps[id] ?? 0, x.default.steps.length - 1)); }, () => setLost(true)); }, [id]);
  const here = order.findIndex((o) => o.id === id), next = order[here + 1];
  useEffect(() => { if (m) document.title = `${L(m.title)} · Shabaka`; }, [m, lang.value]);
  if (lost) return <main class="mission"><div class="card center"><Courier mood="sad" size={130} /><h1>{tr('This mission did not load', 'لم تُحمّل هذه المهمة')}</h1><p>{tr('Check your connection, then try again.', 'تحقق من اتصالك ثم حاول مجددًا.')}</p><a class="btn go" href="#/">{tr('Back to the map', 'العودة إلى الخريطة')}</a></div></main>;
  if (!m) return <main class="mission" aria-busy="true" />;
  const ready = solved.includes(at);
  const s = m.steps[at], tasks = m.steps.reduce((n, x) => n + (x.goals?.length ?? (x.ask || x.match || x.order || x.byte != null || x.mask != null || x.split != null ? 1 : 0)), 0), stars = miss <= Math.max(1, tasks / 5) ? 3 : miss <= Math.max(3, tasks / 2) ? 2 : 1;
  const task = !!(s.ask || s.match || s.order || s.goals || s.byte != null || s.mask != null || s.split != null);
  const move = (to: number) => { setAt(to); setSlipped(false); store.step(id, to); beep('tap'); window.speechSynthesis?.cancel(); requestAnimationFrame(() => { scrollTo({ top: 0 }); top.current?.focus({ preventScroll: true }); }); };
  const forward = () => { if (at + 1 < m.steps.length) move(at + 1); else { store.finish(id, stars); setEnd(true); beep('win'); scrollTo({ top: 0 }); } };
  const slip = () => { setMiss((x) => x + 1); setSlipped(true); }, done = () => setSolved((x) => [...x, at]);
  const quiz = !!(s.ask || s.match || s.order);
  const title = s.title ?? s.ask ?? s.match ?? s.order ?? s.net ?? s.watch ?? m.title;
  const lead = s.say ?? (s.title ? s.ask ?? s.match ?? s.order ?? s.net ?? s.watch : undefined);
  if (end) return <main class="mission"><div class="card center finish"><div class="confetti" aria-hidden="true">{Array.from({ length: 24 }, (_, i) => <i style={{ '--i': i }} />)}</div><Courier size={150} wave /><h1>{tr('Delivered!', 'تم التوصيل!')}</h1><Stars n={stars} size={46} /><p><T t={m.goal} /></p><p class="gain">+{stars * 10} {tr('points', 'نقطة')}</p>
    <div class="row middle">{next ? <a class="btn go" href={href('mission', next.id)}>{tr('Next:', 'التالية:')} {L(next.title)}</a> : <a class="btn go" href={href('work')}>{tr('Go to work', 'إلى العمل')}</a>}<a class="btn" href="#/">{tr('The map', 'الخريطة')}</a></div>{stars < 3 && <button type="button" class="link" onClick={() => { setEnd(false); setMiss(0); setSolved([]); move(0); }}>{tr('Play again for three stars', 'أعدها لتحصل على ثلاث نجوم')}</button>}</div></main>;
  return <main class={`mission${s.goals || s.watch ? ' wide' : ' mid'}`} style={{ '--world': order[here]?.world.color }}>
    <div class="mbar"><a class="round" href="#/" aria-label={tr('Leave the mission', 'اخرج من المهمة')}><Icon name="x" /></a><div class="progress" role="progressbar" aria-valuemin={0} aria-valuemax={m.steps.length} aria-valuenow={at + 1} aria-label={tr('Progress', 'التقدم')}><i style={{ inlineSize: `${((at + (ready ? 1 : .4)) / m.steps.length) * 100}%` }} /></div><Stars n={stars} /><button type="button" class="round" aria-label={tr('Read this card aloud', 'اقرأ البطاقة بصوت')} onClick={() => speak(`${L(title)}. ${lead ? L(lead) : ''}`, lang.value)}><Icon name="sound" /></button></div>
    <article class="card" key={at}>
      <div class={quiz ? 'asker' : ''}>{quiz && <Courier key={ready ? 1 : 0} size={104} wave={ready} mood={!ready && slipped ? 'sad' : 'happy'} />}<div><h1 ref={top} tabIndex={-1}><T t={title} /></h1>
      {lead && <p class="lead"><T t={lead} /></p>}</div></div>
      {s.scene && <SceneView scene={s.scene} />}
      {s.ask && <Choose bare q={s as any} onAnswer={(right, first) => { if (first) store.answer(`${id}/${at}`, right); if (right) done(); else slip(); }} />}
      {s.pairs && <Match pairs={s.pairs} onDone={done} onMiss={slip} />}
      {s.items && <Order items={s.items} onDone={done} onMiss={slip} />}
      {s.byte != null && <Bits target={s.byte} onDone={done} />}{s.mask != null && <Mask target={s.mask} at={s.mask === 24 ? 16 : 24} onDone={done} />}{s.split != null && <Split target={s.split} onDone={done} />}
      {s.goals && <Lab steps={m.steps} at={at} onDone={done} onHelp={slip} />}
      {s.watch && <Watch steps={m.steps} at={at} />}
      {s.official && <aside class="official"><b>{tr('From Cisco’s own documentation', 'من توثيق Cisco الرسمي')}</b><p><T t={s.official.text} /></p><a href={s.official.url} target="_blank" rel="noopener"><bdi>{s.official.title}</bdi> <Icon name="open" size={16} /></a></aside>}
      {s.pt && <details class="pt"><summary>{tr('Do the same in Packet Tracer', 'نفّذ الشيء نفسه في Packet Tracer')}</summary><ol>{s.pt.map((x) => <li><T t={x} /></li>)}</ol></details>}
    </article>
    <div class={`mfoot${task && ready ? ' yes' : ''}`}><p role="status">{task && ready && <><Icon name="check" /><span><b>{tr('Right!', 'صحيح!')}</b> {(s.ask ? s.why : s.after) && <T t={(s.ask ? s.why : s.after)!} />}</span></>}</p><div>{at > 0 ? <button type="button" class="btn" onClick={() => move(at - 1)}>{tr('Back', 'رجوع')}</button> : <span />}{task && !ready && <button type="button" class="link" onClick={() => { slip(); forward(); }}>{tr('Skip', 'تخطَّ')}</button>}<button type="button" class="btn go" disabled={task && !ready} onClick={forward}>{at + 1 === m.steps.length ? tr('Finish', 'إنهاء') : tr('Continue', 'متابعة')}</button></div></div>
  </main>;
}
