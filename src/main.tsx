import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import '@fontsource-variable/baloo-bhaijaan-2/index.css';
import '@fontsource-variable/rubik/index.css';
import '@fontsource-variable/jetbrains-mono/index.css';
import './style.css';
import { L, lang, tr } from './i18n';
import './offline';
import { Home } from './pages/Home';
import { Lab } from './pages/Lab';
import { Me } from './pages/Me';
import { Mission } from './pages/Mission';
import { Practice, Repair } from './pages/Practice';
import { Tracer } from './pages/Tracer';
import { Work } from './pages/Work';
import { href, route } from './router';
import { fresh, points, type Badge } from './smart/badges';
import { store } from './store';
import { Courier, Icon } from './ui/art';
import { beep } from './ui/sound';

const NAV: [string, () => string, string][] = [
  ['', () => tr('Map', 'الخريطة'), 'M4 6l5-2 6 2 5-2v14l-5 2-6-2-5 2zM9 4v14M15 6v14'],
  ['lab', () => tr('Simulator', 'المحاكي'), 'M4 5h6v5H4zM14 14h6v5h-6zM7 10v6h7'],
  ['tracer', () => 'Packet Tracer', 'M4 5h16v13H4zM4 9h16M8 13h3M14 13l3 2-3 2'],
  ['practice', () => tr('Practice', 'تدريب'), 'M14.500 6a4 4 0 0 0-5 5L4 16.500 7.500 20 13 14.500a4 4 0 0 0 5-5L15.500 12 12 8.500z'],
  ['work', () => tr('Work', 'العمل'), 'M4 8h16v11H4zM9 8V5h6v3M4 13h16'],
];
const TITLE: Record<string, () => string> = { ...Object.fromEntries(NAV.map(([k, n]) => [k, n])), me: () => tr('You', 'أنت'), repair: () => tr('Repair shop', 'ورشة الإصلاح') };

function Toast() {
  const [b, setB] = useState<Badge | null>(null);
  const p = store.p, page = route.value.page;
  useEffect(() => { if (b || page === 'mission' && !p.missions) return; const n = fresh()[0]; if (n) { store.see(n.id); setB(n); beep('win'); } }, [p, b]);
  useEffect(() => { if (!b) return; const t = setTimeout(() => setB(null), 5000); return () => clearTimeout(t); }, [b]);
  return <div class="toasts" role="status">{b && <button type="button" class="toast" onClick={() => setB(null)}><i aria-hidden="true">{b.icon}</i><span><small>{tr('New badge', 'وسام جديد')}</small><b>{L(b.name)}</b></span></button>}</div>;
}
function App() {
  const { page, id } = route.value, first = useRef(true);
  useEffect(() => { document.title = page in TITLE && page ? `${TITLE[page]()} · Shabaka` : tr('Shabaka · Learn networking by building networks', 'شبكة · تعلّم الشبكات ببناء الشبكات'); }, [page, lang.value]);
  useEffect(() => { if (first.current) { first.current = false; if (!page) document.querySelector('.world.here:not(#home)')?.scrollIntoView({ block: 'center' }); return; } scrollTo(0, 0); if (!page) document.querySelector('.world.here:not(#home)')?.scrollIntoView({ block: 'center' }); }, [page, id]);
  const full = page === 'mission' || page === 'repair';
  const body = page === 'mission' ? <Mission id={id ?? ''} /> : page === 'repair' ? <Repair id={id ?? ''} /> : page === 'lab' ? <Lab /> : page === 'tracer' ? <Tracer /> : page === 'practice' ? <Practice id={id} /> : page === 'work' ? <Work id={id} /> : page === 'me' ? <Me /> : <Home />;
  return <div class={full ? 'app full' : 'app'} key={lang.value}>
    {!full && <><a class="skip" href="#app" onClick={(e) => { e.preventDefault(); const m = document.querySelector('main')!; m.tabIndex = -1; m.focus(); }}>{tr('Skip to the content', 'انتقل إلى المحتوى')}</a>
      <header class="top"><a class="logo" href="#/"><Courier size={46} /><b>{tr('Shabaka', 'شبكة')}</b></a>
        <nav aria-label={tr('Main', 'الرئيسية')}>{NAV.map(([k, n, d]) => <a href={href(k)} aria-current={page === k ? 'page' : undefined}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.300" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d={d} /></svg><span>{n()}</span></a>)}</nav>
        <div class="right"><button type="button" class="lang" lang={lang.value === 'ar' ? 'en' : 'ar'} onClick={() => store.setting({ lang: lang.value === 'ar' ? 'en' : 'ar' })}>{lang.value === 'ar' ? 'English' : 'العربية'}</button><a class="me-link" href="#/me" aria-label={tr('You: points, badges and settings', 'أنت: النقاط والأوسمة والإعدادات')}><Icon name="star" size={18} />{points()}<Icon name="gear" size={20} /></a></div></header></>}
    {body}{!full && <footer>{tr('An independent site, not made or endorsed by Cisco.', 'موقع مستقل، ليس من صنع Cisco ولا معتمدًا منها.')} <a href="#/me">{tr('About and credits', 'عن الموقع والحقوق')}</a></footer>}<Toast /></div>;
}
// An open tab asks for files of the release it started with. After an update, load the page anew, once.
addEventListener('vite:preloadError', () => { const t = Number(sessionStorage.getItem('shabaka.reload') ?? 0); if (navigator.onLine && Date.now() - t > 15_000) { sessionStorage.setItem('shabaka.reload', String(Date.now())); location.reload(); } });
render(<App />, document.getElementById('app')!);
