// Cisco Packet Tracer: what it is, how to get it, and a drawn practice window to learn where to click.
import { useState } from 'preact/hooks';
import { L, tr, type Bi } from '../i18n';
import { Courier, Icon, Portrait } from '../ui/art';
import { beep } from '../ui/sound';
import { T } from '../ui/text';

interface Move { at: string; do: Bi; why: Bi }
// Each move names the spot to press. The picture after it follows from the number of moves made.
const WALK: Move[] = [
  { at: 'cat-net', do: ['Open the box with network devices.', 'افتح صندوق أجهزة الشبكة.'], why: ['The bottom left corner holds every device, sorted by kind.', 'الزاوية السفلية اليسرى تضم كل الأجهزة مرتبة حسب النوع.'] },
  { at: 'sub-switch', do: ['Choose the switches.', 'اختر المبدّلات.'], why: ['The small row below the kinds shows routers, switches, hubs and more.', 'الصف الصغير تحت الأنواع يعرض الموجّهات والمبدّلات وغيرها.'] },
  { at: 'item', do: ['Pick the 2960 switch.', 'اختر المبدّل 2960.'], why: ['2960 is the classic model for learning.', 'الطراز 2960 هو الطراز المعتاد للتعلم.'] },
  { at: 'space', do: ['Press the empty workspace to put it down.', 'اضغط مساحة العمل الفارغة لوضعه.'], why: ['You can also drag it there.', 'يمكنك أيضًا سحبه إلى هناك.'] },
  { at: 'cat-end', do: ['Now open the end devices.', 'افتح الآن الأجهزة الطرفية.'], why: ['PCs, laptops, servers, phones and printers live here.', 'هنا الحواسيب والخوادم والهواتف والطابعات.'] },
  { at: 'item', do: ['Pick a PC.', 'اختر حاسوبًا.'], why: ['The program names them PC0, PC1 and so on.', 'يسميها البرنامج PC0 وPC1 وهكذا.'] },
  { at: 'space', do: ['Put two PCs down: press the workspace.', 'ضع حاسوبين: اضغط مساحة العمل.'], why: ['In the real program, pick the PC again for the second one.', 'في البرنامج الحقيقي اختر الحاسوب مرة أخرى للثاني.'] },
  { at: 'cat-wire', do: ['Open the cables. Look for the lightning.', 'افتح الكابلات. ابحث عن علامة البرق.'], why: ['Black line: copper straight-through, for a PC to a switch.', 'الخط الأسود: نحاسي مستقيم، بين حاسوب ومبدّل.'] },
  { at: 'item', do: ['Pick the straight-through cable.', 'اختر الكابل المستقيم.'], why: ['The lightning alone means “choose for me”. It is handy, but pick the ports yourself while you learn.', 'البرق وحده يعني «اختر عني». مفيد، لكن اختر المنافذ بنفسك أثناء التعلم.'] },
  { at: 'pc0', do: ['Press PC0 and choose FastEthernet0.', 'اضغط PC0 واختر FastEthernet0.'], why: ['A small menu with the free ports opens.', 'تظهر قائمة صغيرة بالمنافذ الفارغة.'] },
  { at: 'sw', do: ['Press the switch and choose FastEthernet0/1.', 'اضغط المبدّل واختر FastEthernet0/1.'], why: ['The light is orange at first. After about 30 seconds spanning tree turns it green.', 'يكون الضوء برتقاليًا أولًا. وبعد 30 ثانية تقريبًا تجعله الشجرة الممتدة أخضر.'] },
  { at: 'pc0', do: ['PC1 is wired too. Press PC0 to open it.', 'PC1 موصول أيضًا. اضغط PC0 لفتحه.'], why: ['With the arrow tool, one press opens a device.', 'بأداة السهم، ضغطة واحدة تفتح الجهاز.'] },
  { at: 'tab-desktop', do: ['Go to the Desktop tab.', 'انتقل إلى تبويب Desktop.'], why: ['Physical shows the machine, Config is a form, Desktop holds the programs.', 'يعرض Physical الجهاز نفسه، وConfig نموذجًا، وDesktop البرامج.'] },
  { at: 'app-ip', do: ['Open IP Configuration.', 'افتح IP Configuration.'], why: ['Type 192.168.1.10. The mask fills itself in.', 'اكتب 192.168.1.10. يُملأ القناع وحده.'] },
  { at: 'app-cmd', do: ['Then open the Command Prompt and use ping.', 'ثم افتح Command Prompt واستخدم ping.'], why: ['ping 192.168.1.11, just like in our simulator.', 'اكتب ping 192.168.1.11 تمامًا كما في محاكينا.'] },
  { at: 'sim', do: ['Last one: switch to Simulation, bottom right.', 'الأخيرة: انتقل إلى Simulation أسفل اليمين.'], why: ['Now the packets wait for you. Press Play and open an envelope to read it.', 'الآن تنتظرك الحزم. اضغط Play وافتح مغلفًا لتقرأه.'] },
];
function Mock({ n, onHit }: { n: number; onHit(at: string): void }) {
  const want = WALK[n]?.at;
  const spot = (id: string, cls = '') => ({ type: 'button' as const, class: `${cls}${want === id ? ' want' : ''}`, onClick: (e: Event) => { e.stopPropagation(); onHit(id); } });
  const cat = n >= 8 ? 'wire' : n >= 5 && n < 8 ? 'end' : n >= 1 && n < 5 ? 'net' : '';
  const win = n >= 12 && n < 15;
  return <div class="mock" dir="ltr">
    <div class="mock-menu"><b>Practice copy</b>{['File', 'Edit', 'Options', 'View', 'Tools', 'Window', 'Help'].map((x) => <span>{x}</span>)}</div>
    <div class="mock-tabs"><span class="on">Logical</span><span>Physical</span><i class="arrow" title="Select" /><i class="x" title="Delete" /><i class="mail" title="Add simple PDU" /></div>
    <div class={`mock-space${want === 'space' ? ' want' : ''}`} onClick={() => onHit('space')}>
      {n >= 11 && <svg viewBox="0 0 400 190" preserveAspectRatio="none"><path d="M90 130 200 55" /><path d="M310 130 200 55" />{[[108, 118], [182, 67], [292, 118], [218, 67]].map(([x, y]) => <path class="dot" d={`M${x} ${y}h.01`} />)}</svg>}
      {n >= 4 && <button {...spot('sw', 'dev s')}><Portrait kind="switch" size={62} /><small>2960 Switch0</small></button>}
      {n >= 7 && <><button {...spot('pc0', 'dev a')}><Portrait kind="pc" size={56} /><small>PC0</small></button><span class="dev b"><Portrait kind="pc" size={56} /><small>PC1</small></span></>}
      {n >= 16 && <span class="mock-mail"><Courier size={44} /></span>}
      {win && <div class="mock-win" onClick={(e) => e.stopPropagation()}><header>PC0</header><nav><span>Physical</span><span>Config</span><button {...spot('tab-desktop', n >= 13 ? 'on' : '')}>Desktop</button><span>Programming</span></nav>
        <div>{n === 12 ? <p>Physical device view</p> : <><button {...spot('app-ip', 'app')}><i>IP</i>IP Configuration</button><button {...spot('app-cmd', 'app')}><i>&gt;_</i>Command Prompt</button><span class="app"><i>www</i>Web Browser</span></>}</div></div>}
    </div>
    <div class="mock-foot"><div class="cats"><div>{([['cat-net', 'Network Devices', 'net'], ['cat-end', 'End Devices', 'end'], ['cat-wire', 'Connections', 'wire']] as const).map(([id, t, k]) => <button {...spot(id, cat === k ? 'on' : '')} title={t}>{k === 'wire' ? <span class="bolt">⚡</span> : <Portrait kind={k === 'net' ? 'router' : 'pc'} size={30} />}<small>{t}</small></button>)}</div>
      {cat === 'net' && <div class="subs"><span>Routers</span><button {...spot('sub-switch', n >= 2 ? 'on' : '')}>Switches</button><span>Hubs</span></div>}</div>
      <div class="items">{(cat === 'net' && n >= 2) ? <><button {...spot('item', n === 3 ? 'on' : '')}><Portrait kind="switch" size={40} /><small>2960</small></button><span><Portrait kind="switch" size={40} /><small>3560</small></span></> : cat === 'end' ? <><button {...spot('item', n === 6 ? 'on' : '')}><Portrait kind="pc" size={40} /><small>PC</small></button><span><Portrait kind="server" size={40} /><small>Server</small></span></> : cat === 'wire' ? <><span><b class="bolt">⚡</b><small>Automatic</small></span><button {...spot('item', n >= 9 && n < 11 ? 'on' : '')}><b class="line" /><small>Straight-Through</small></button><span><b class="line dash" /><small>Cross-Over</small></span></> : <em>Choose a kind of device</em>}</div>
      <div class="modes"><span class={n < 16 ? 'on' : ''}>Realtime</span><button {...spot('sim', n >= 16 ? 'on' : '')}>Simulation</button></div></div>
  </div>;
}
const LINKS: { t: string; u: string; d: Bi }[] = [
  { t: 'Getting Started with Cisco Packet Tracer', u: 'https://www.netacad.com/courses/getting-started-cisco-packet-tracer', d: ['Free, about 2 hours. It also gives you the download.', 'مجانية، نحو ساعتين. وفيها رابط التنزيل أيضًا.'] },
  { t: 'Exploring Networking with Cisco Packet Tracer', u: 'https://www.netacad.com/courses/exploring-networking-cisco-packet-tracer', d: ['Free, about 3 hours. Do it after the first two places on the map.', 'مجانية، نحو 3 ساعات. نفّذها بعد أول مكانين في الخريطة.'] },
  { t: 'Cisco Packet Tracer page', u: 'https://www.netacad.com/cisco-packet-tracer', d: ['The official page of the program.', 'الصفحة الرسمية للبرنامج.'] },
];
const FIRST: Bi[] = [
  ['Place one 2960 switch and two PCs.', 'ضع مبدّل 2960 وحاسوبين.'], ['Connect each PC with a straight-through cable. Wait for green lights.', 'وصّل كل حاسوب بكابل مستقيم. انتظر الأضواء الخضراء.'],
  ['PC0: `192.168.1.10`, PC1: `192.168.1.11`, both with mask `255.255.255.0`.', 'PC0: `192.168.1.10` وPC1: `192.168.1.11`، وكلاهما بالقناع `255.255.255.0`.'], ['On PC0, open Command Prompt and type `ping 192.168.1.11`. Four replies: done!', 'على PC0 افتح Command Prompt واكتب `ping 192.168.1.11`. أربعة ردود: نجحت!'],
  ['Change to Simulation, ping again and press Play. Open the envelope to see the layers.', 'انتقل إلى Simulation، أعد ping واضغط Play. افتح المغلف لترى الطبقات.'], ['Save with File, Save. Packet Tracer files end in `.pkt`.', 'احفظ من File ثم Save. ملفات Packet Tracer تنتهي بـ `.pkt`.'],
];
export function Tracer() {
  const [n, setN] = useState(0), [miss, setMiss] = useState(false);
  const w = WALK[n], end = n === WALK.length;
  const hit = (at: string) => { if (end) return; if (at === w.at) { beep('good'); setN(n + 1); setMiss(false); } else { beep('bad'); setMiss(true); } };
  return <main class="tracer"><header class="head"><h1>Cisco Packet Tracer</h1><p>{tr('Cisco’s own free practice program for Windows, macOS and Linux. Here is how to get it and where to click.', 'برنامج التدريب المجاني من Cisco لأنظمة Windows وmacOS وLinux. إليك طريقة الحصول عليه وأين تضغط.')}</p></header>
    <section class="get"><h2>{tr('Get it for free', 'احصل عليه مجانًا')}</h2><ol class="big-steps">
      <li><b>{tr('Make an account', 'أنشئ حسابًا')}</b><span><T t={['Sign up at Cisco Networking Academy. It costs nothing.', 'سجّل في أكاديمية Cisco للشبكات. التسجيل مجاني.']} /></span></li>
      <li><b>{tr('Join the short course', 'انضم إلى الدورة القصيرة')}</b><span><T t={['“Getting Started with Cisco Packet Tracer” takes about 2 hours and links to the download.', 'دورة “Getting Started with Cisco Packet Tracer” تستغرق نحو ساعتين وفيها رابط التنزيل.']} /></span></li>
      <li><b>{tr('Install and sign in', 'ثبّت وسجّل الدخول')}</b><span><T t={['Pick the file for your computer: Windows, macOS or Ubuntu. Then sign in with the same account.', 'اختر الملف المناسب لحاسوبك: Windows أو macOS أو Ubuntu. ثم سجّل الدخول بالحساب نفسه.']} /></span></li></ol>
      <p class="warn"><T t={['Download it only from **netacad.com**. Copies on other sites can carry viruses.', 'نزّله من **netacad.com** فقط. النسخ على مواقع أخرى قد تحمل فيروسات.']} /></p><p><a class="btn go" href={LINKS[0].u} target="_blank" rel="noopener">{tr('Open the free course', 'افتح الدورة المجانية')}<Icon name="open" size={18} /></a></p></section>
    <section class="walk"><h2>{tr('Learn where to click', 'تعلّم أين تضغط')}</h2><p class="quiet">{tr('This is our own simple drawing of the window, for practice. The real one has more buttons.', 'هذا رسم مبسّط من عندنا للنافذة، للتدريب. النافذة الحقيقية فيها أزرار أكثر.')}</p>
      <div class="walk-say" role="status"><Courier size={76} wave={end} mood={miss ? 'sad' : 'happy'} /><div>{end ? <><b>{tr('You know the way around!', 'صرت تعرف المكان!')}</b><p>{tr('Now do the same in the real program.', 'الآن نفّذ الشيء نفسه في البرنامج الحقيقي.')}</p></> : <><b>{n + 1}/{WALK.length}. <T t={w.do} /></b><p>{miss ? tr('Not there. Look for the yellow ring.', 'ليس هناك. ابحث عن الحلقة الصفراء.') : n > 0 ? <T t={WALK[n - 1].why} /> : tr('Press the spot with the yellow ring.', 'اضغط المكان ذا الحلقة الصفراء.')}</p></>}</div></div>
      <Mock n={n} onHit={hit} />
      <div class="row"><button type="button" class="btn small" disabled={!n} onClick={() => { setN(n - 1); setMiss(false); }}>{tr('Back', 'رجوع')}</button>{n > 0 && <button type="button" class="btn small" onClick={() => { setN(0); setMiss(false); }}>{tr('Start again', 'ابدأ من جديد')}</button>}</div></section>
    <section class="twocol"><div><h2>{tr('Your first lab in the real program', 'أول تمرين لك في البرنامج الحقيقي')}</h2><ol class="ticks">{FIRST.map((x) => <li><T t={x} /></li>)}</ol><p class="quiet">{tr('Missions on the map also have a “Do the same in Packet Tracer” list.', 'في مهمات الخريطة أيضًا قائمة «نفّذ الشيء نفسه في Packet Tracer».')}</p></div>
      <div><h2>{tr('Official courses', 'دورات رسمية')}</h2><ul class="links">{LINKS.map((x) => <li><a href={x.u} target="_blank" rel="noopener"><b><bdi>{x.t}</bdi> <Icon name="open" size={16} /></b><span>{L(x.d)}</span></a></li>)}</ul></div></section>
    <section class="differ"><h2>{tr('Small differences from our simulator', 'فروق صغيرة عن محاكينا')}</h2><ul class="ticks">{([['Port names depend on the model. A 2911 router has `GigabitEthernet0/0`, a 4331 has `GigabitEthernet0/0/0`.', 'أسماء المنافذ تعتمد على الطراز. الموجّه 2911 فيه `GigabitEthernet0/0`، و4331 فيه `GigabitEthernet0/0/0`.'], ['When a new router asks about the “initial configuration dialog”, answer `no`.', 'عندما يسألك موجّه جديد عن “initial configuration dialog” أجب `no`.'], ['The first ping often loses one packet while the device learns the address. Send it again.', 'غالبًا يضيع أول ping حزمة واحدة حتى يتعلم الجهاز العنوان. أعد إرساله.'], ['If the program seems stuck, use the fast-forward button next to Realtime.', 'إن بدا البرنامج متوقفًا فاستخدم زر التسريع بجانب Realtime.']] as Bi[]).map((x) => <li><T t={x} /></li>)}</ul></section>
  </main>;
}
