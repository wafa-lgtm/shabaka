import { useState } from 'preact/hooks';
import worlds from 'virtual:worlds';
import { L, tr } from '../i18n';
import { href } from '../router';
import { stars } from '../smart/badges';
import { store } from '../store';
import { Courier, Icon } from '../ui/art';
import { Place } from '../ui/places';
import { T } from '../ui/text';
import { Stars } from './Mission';

const all = worlds.flatMap((w) => w.missions);
export function Home() {
  const p = store.p, next = all.find((m) => !p.missions[m.id]) ?? all[0], begun = Object.keys(p.missions).length > 0 || Object.keys(p.steps).length > 0;
  const here = worlds.findIndex((w) => w.missions.some((m) => m.id === next.id));
  const [open, setOpen] = useState<string | null>(null);
  return <main class="home">
    <section class="hero"><div class="hero-in"><div><h1>{begun ? tr('Your next delivery is ready.', 'توصيلتك التالية جاهزة.') : tr('Build a real network, one cable at a time.', 'ابنِ شبكة حقيقية، كابلًا بعد كابل.')}</h1>
      <p>{begun ? <T t={next.goal} /> : tr('Short missions. No long reading. You plug, type and send, and you see every packet travel.', 'مهمات قصيرة بلا قراءة طويلة. توصّل وتكتب وترسل، وترى كل حزمة وهي تتنقل.')}</p>
      <a class="btn go big" href={href('mission', next.id)}>{begun ? L(next.title) : tr('Start the first mission', 'ابدأ المهمة الأولى')}<Icon name="next" /></a></div>
      <div class="hero-art"><span class="cloud a" /><span class="cloud b" /><Courier size={210} wave /></div></div></section>
    <div class="town">{worlds.map((w, i) => {
      const got = w.missions.filter((m) => p.missions[m.id]).length, full = got === w.missions.length;
      const show = i <= here + 1 || got > 0 || open === w.id;
      return <section class={`world${full ? ' full' : ''}${i === here ? ' here' : ''}${show ? '' : ' far'}`} style={{ '--world': w.color }} id={w.id}>
        <div class="pic"><Place id={w.id} />{full && <span class="flag"><Icon name="check" size={26} /></span>}</div>
        <div class="stops"><h2>{L(w.name)}</h2><p><T t={w.about} /></p>
          {show ? <ol>{w.missions.map((m) => { const d = p.missions[m.id], now = m.id === next.id; return <li><a href={href('mission', m.id)} class={d ? 'done' : now ? 'now' : ''} aria-current={now ? 'step' : undefined}><i>{d ? <Icon name="check" size={20} /> : now ? <Icon name="play" size={18} /> : null}</i><span><b>{L(m.title)}</b><small>{d ? <Stars n={d.stars} size={15} /> : <>{m.minutes} {tr('min', 'دقائق')}{m.official && <> · {tr('uses a Cisco example', 'فيها مثال من Cisco')}</>}</>}</small></span></a></li>; })}</ol>
            : <button type="button" class="btn small" onClick={() => setOpen(w.id)}>{tr(`Look inside: ${w.missions.length} missions`, `ألقِ نظرة: ${w.missions.length} مهمات`)}</button>}</div></section>;
    })}</div>
    <p class="total">{Object.keys(p.missions).length}/{all.length} {tr('missions', 'مهمة')} · {stars()}/{all.length * 3} {tr('stars', 'نجمة')}</p>
  </main>;
}
