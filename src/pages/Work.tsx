import data from 'virtual:data';
import { L, tr, type Bi } from '../i18n';
import { href } from '../router';
import { Icon } from '../ui/art';
import { T } from '../ui/text';

const r = data.resources, w = data.work;
const TABS: [string, Bi][] = [['', ['Certificates', 'الشهادات']], ['learn', ['Courses and tools', 'دورات وأدوات']], ['jobs', ['Jobs', 'وظائف']], ['freelance', ['Make money', 'اكسب المال']], ['cv', ['CV and interview', 'السيرة والمقابلة']]];
const Out = ({ u, t }: { u: string; t: Bi | string }) => <a class="out" href={u} target="_blank" rel="noopener">{typeof t === 'string' ? <bdi>{t}</bdi> : L(t)}<Icon name="open" size={15} /></a>;
export function Work({ id = '' }: { id?: string }) {
  return <main class="work"><header class="head"><h1>{tr('From learner to paid work', 'من متعلّم إلى عمل مدفوع')}</h1></header>
    <nav class="subnav" aria-label={tr('Work', 'العمل')}>{TABS.map(([k, n]) => <a href={href('work', k || undefined)} aria-current={k === id ? 'page' : undefined}>{L(n)}</a>)}</nav>
    {id === 'learn' ? <Learn /> : id === 'jobs' ? <Jobs /> : id === 'freelance' ? <Free /> : id === 'cv' ? <Cv /> : <Certs />}
    <p class="quiet checked">{tr(`Checked ${L(r.checked)}. Prices and dates change, so open the link before you decide.`, `رُوجعت في ${L(r.checked)}. الأسعار والمواعيد تتغير، فافتح الرابط قبل أن تقرر.`)}</p></main>;
}
function Certs() {
  return <><ol class="road">{r.exams.map((x: any, i: number) => <li class={x.free ? 'free' : ''}><i>{i + 1}</i><div><span class={`tag ${x.free ? 'ok' : 'pay'}`}>{L(x.price)}</span><h2><bdi>{L(x.name)}</bdi></h2><p><T t={x.about} /></p>{x.facts && <ul>{x.facts.map((f: Bi) => <li><T t={f} /></li>)}</ul>}<p>{x.links.map((l: any) => <Out u={l.u} t={l.t} />)}</p></div></li>)}</ol>
    <section class="tip"><h2>{tr('Which CCNA version?', 'أي إصدار من CCNA؟')}</h2><p><T t={w.version} /></p><div class="weights">{w.weights.map((v: any) => <div><h3 dir="ltr">{v.name}</h3><ul>{v.parts.map(([n, p]: [Bi, number]) => <li><span>{L(n)}</span><i style={{ inlineSize: `${p * 3}%` }} /><b>{p}%</b></li>)}</ul></div>)}</div><p class="quiet"><T t={w.weightNote} /></p></section></>;
}
function Learn() {
  const Group = ({ t, list }: { t: Bi; list: any[] }) => <section><h2>{L(t)}</h2><ul class="links grid">{list.map((x) => <li><a href={x.u} target="_blank" rel="noopener"><b><bdi>{L(x.t)}</bdi> <Icon name="open" size={16} /></b><span><T t={x.d} /></span><small>{x.tags?.map((g: Bi) => <em>{L(g)}</em>)}</small></a></li>)}</ul></section>;
  return <><Group t={['Free courses', 'دورات مجانية']} list={r.courses} /><Group t={['Free tools', 'أدوات مجانية']} list={r.tools} /><Group t={['Cisco documents used in the missions', 'وثائق Cisco المستخدمة في المهمات']} list={r.official} /></>;
}
function Jobs() {
  return <><p class="lead"><T t={w.jobsLead} /></p><div class="ladderjobs">{w.titles.map((x: any) => <div><b>{L(x.name)}</b><p><T t={x.does} /></p><small><T t={x.needs} /></small></div>)}</div>
    <section class="tip"><p><T t={w.payWarning} /></p></section>
    {w.regions.map((g: any) => <section class="region"><h2>{L(g.name)}</h2><ul>{g.points.map((x: Bi) => <li><T t={x} /></li>)}</ul><p>{tr('Look for jobs:', 'ابحث عن وظائف:')} {g.links.map((l: any) => <Out u={l.u} t={l.t} />)}</p>{g.sources && <p class="quiet">{tr('Pay figures from:', 'أرقام الأجور من:')} {g.sources.map((l: any) => <Out u={l.u} t={l.t} />)}</p>}</section>)}</>;
}
function Free() {
  return <><p class="lead"><T t={w.freeLead} /></p><ul class="services">{w.services.map((x: any) => <li><b>{L(x.name)}</b><p><T t={x.what} /></p><p class="learned">{tr('Learn it in:', 'تتعلمها في:')} <a href={href('mission', x.mission)}>{L(x.where)}</a></p></li>)}</ul>
    <section><h2>{tr('Your first paid job, step by step', 'أول عمل مدفوع لك، خطوة بخطوة')}</h2><ol class="big-steps col">{w.freeSteps.map((x: any) => <li><b>{L(x.t)}</b><span><T t={x.d} /></span></li>)}</ol></section>
    <section class="tip"><h2>{tr('Stay safe and honest', 'اعمل بأمان وأمانة')}</h2><ul>{w.rules.map((x: Bi) => <li><T t={x} /></li>)}</ul></section></>;
}
function Cv() {
  return <><section><h2>{tr('Show what you can do', 'أظهر ما تستطيع فعله')}</h2><ol class="big-steps col">{w.portfolio.map((x: any) => <li><b>{L(x.t)}</b><span><T t={x.d} /></span></li>)}</ol></section>
    <section class="sheet"><h2>{tr('Skills you can write in your CV', 'مهارات تستطيع كتابتها في سيرتك')}</h2><ul>{w.skills.map((x: Bi) => <li><T t={x} /></li>)}</ul><p class="quiet">{tr('Write a line only after you did it yourself, here and in Packet Tracer.', 'اكتب السطر فقط بعد أن تنفّذه بنفسك، هنا وفي Packet Tracer.')}</p></section>
    <section><h2>{tr('Interview questions', 'أسئلة المقابلة')}</h2><p class="quiet">{tr('Answer aloud first, then open.', 'أجب بصوت عالٍ أولًا ثم افتح.')}</p><div class="faq">{w.interview.map((x: any) => <details><summary><T t={x.q} /></summary><p><T t={x.a} /></p></details>)}</div></section></>;
}
