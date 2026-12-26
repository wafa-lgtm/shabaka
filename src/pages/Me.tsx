import { useState } from 'preact/hooks';
import data from 'virtual:data';
import { L, count, lang, tr } from '../i18n';
import { saveAll, offline } from '../offline';
import { BADGES, points, stars } from '../smart/badges';
import { store } from '../store';
import { beep } from '../ui/sound';

export function Me() {
  const s = store.p.settings, [note, setNote] = useState(''), [sure, setSure] = useState(false);
  const streak = store.streak();
  const pick = async (f?: File) => { if (!f) return; try { store.import(await f.text()); setNote(tr('Your progress is back.', 'عاد تقدمك.')); } catch { setNote(tr('This file does not hold progress from this site.', 'هذا الملف لا يحتوي على تقدم من هذا الموقع.')); } };
  return <main class="me"><header class="head"><h1>{tr('You', 'أنت')}</h1></header>
    <ul class="numbers"><li><b>{points()}</b>{tr('points', 'نقطة')}</li><li><b>{stars()}</b>{tr('stars', 'نجمة')}</li><li><b>{streak}</b>{tr(streak === 1 ? 'day in a row' : 'days in a row', 'أيام متتالية')}</li></ul>
    <section><h2>{tr('Badges', 'الأوسمة')} <small>{BADGES.filter((b) => b.got()).length}/{BADGES.length}</small></h2><ul class="badges">{BADGES.map((b) => <li class={b.got() ? 'got' : ''}><i aria-hidden="true">{b.icon}</i><b>{L(b.name)}</b><small>{L(b.how)}</small></li>)}</ul></section>
    <section class="set"><h2>{tr('Settings', 'الإعدادات')}</h2>
      <div class="opt"><span>{tr('Language', 'اللغة')}</span><div class="seg"><button type="button" aria-pressed={lang.value === 'en'} onClick={() => store.setting({ lang: 'en' })}>English</button><button type="button" aria-pressed={lang.value === 'ar'} onClick={() => store.setting({ lang: 'ar' })}>العربية</button></div></div>
      <div class="opt"><span>{tr('Colours', 'الألوان')}</span><div class="seg">{([[undefined, tr('Like my device', 'مثل جهازي')], ['light', tr('Light', 'فاتح')], ['dark', tr('Dark', 'داكن')]] as const).map(([k, n]) => <button type="button" aria-pressed={s.theme === k} onClick={() => store.setting({ theme: k })}>{n}</button>)}</div></div>
      <div class="opt"><span>{tr('Sounds', 'الأصوات')}</span><div class="seg"><button type="button" aria-pressed={!!s.sound} onClick={() => { store.setting({ sound: true }); beep('win'); }}>{tr('On', 'تشغيل')}</button><button type="button" aria-pressed={!s.sound} onClick={() => store.setting({ sound: false })}>{tr('Off', 'إيقاف')}</button></div></div>
      <div class="opt"><span>{tr('Packet speed', 'سرعة الحزم')}</span><div class="seg"><button type="button" aria-pressed={!s.slow} onClick={() => store.setting({ slow: false })}>{tr('Normal', 'عادية')}</button><button type="button" aria-pressed={!!s.slow} onClick={() => store.setting({ slow: true })}>{tr('Slow', 'بطيئة')}</button></div></div>
    </section>
    <section><h2>{tr('Learn without internet', 'تعلّم بلا إنترنت')}</h2><p>{tr('Save the whole site on this device: missions, simulator and photos.', 'احفظ الموقع كله على هذا الجهاز: المهمات والمحاكي والصور.')}</p><button type="button" class="btn" disabled={offline.value.state === 'busy' || offline.value.state === 'none'} onClick={saveAll}>{offline.value.state === 'busy' ? `${offline.value.done}/${offline.value.all}` : tr('Save everything', 'احفظ كل شيء')}</button> <span role="status">{offline.value.state === 'ready' ? tr('Ready. It opens without internet now.', 'جاهز. يعمل الآن بلا إنترنت.') : offline.value.state === 'fail' ? tr('Something did not load. Try again.', 'لم يُحمّل شيء ما. حاول مجددًا.') : offline.value.state === 'none' ? tr('This browser cannot do that here.', 'لا يستطيع هذا المتصفح ذلك هنا.') : ''}</span></section>
    <section><h2>{tr('Your progress', 'تقدمك')}</h2><p>{tr('It stays in this browser. Take a copy to move it to another device.', 'يبقى في هذا المتصفح. خذ نسخة لنقله إلى جهاز آخر.')}</p>
      <div class="row"><button type="button" class="btn" onClick={() => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([store.export()], { type: 'application/json' })); a.download = 'shabaka-progress.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }}>{tr('Download a copy', 'نزّل نسخة')}</button><label class="btn">{tr('Open a copy', 'افتح نسخة')}<input type="file" accept=".json,application/json" hidden onChange={(e) => { pick(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
        {sure ? <><button type="button" class="btn danger" onClick={() => { store.reset(); setSure(false); setNote(tr('Everything was erased.', 'مُسح كل شيء.')); }}>{tr('Yes, erase it all', 'نعم، امسح كل شيء')}</button><button type="button" class="btn" onClick={() => setSure(false)}>{tr('Keep it', 'أبقه')}</button></> : <button type="button" class="btn" onClick={() => setSure(true)}>{tr('Start from zero', 'ابدأ من الصفر')}</button>}</div>{note && <p role="status">{note}</p>}</section>
    <section class="credits"><h2>{tr('About', 'عن الموقع')}</h2><p>{tr('Shabaka is an independent learning site. It is not made, approved or sponsored by Cisco. Cisco, CCNA and Packet Tracer are trademarks of Cisco Systems, Inc.', 'شبكة موقع تعليمي مستقل. ليس من صنع Cisco ولا معتمدًا أو مدعومًا منها. Cisco وCCNA وPacket Tracer علامات تجارية لشركة Cisco Systems, Inc.')}</p>
      <details><summary>{count(Object.keys(data.photos).length, ['photo', 'photos'], ['صورة واحدة', 'صورتان', 'صور', 'صورة'])} {tr('and who took them', 'ومن التقطها')}</summary><ul>{Object.values(data.photos).map((p) => <li><a href={p.link} target="_blank" rel="noopener">{L(p.alt)}</a>: <bdi>{p.by}</bdi>, <a href={p.url} target="_blank" rel="noopener"><bdi>{p.license}</bdi></a></li>)}</ul></details><p><a href="./licenses.txt" target="_blank">{tr('Libraries used', 'المكتبات المستخدمة')}</a></p></section>
  </main>;
}
