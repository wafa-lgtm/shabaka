// Says in plain words what each hop and each drop of a recording means.
import type { Bi } from '../i18n';
import { shortName } from '../net/names';
import type { Drop, Event, Frame, Reason } from '../net/net';

const PORT: Record<number, Bi> = { 80: ['web page', 'صفحة ويب'], 22: ['SSH', 'SSH'], 23: ['Telnet', 'Telnet'] };
export type Sort = 'arp' | 'ping' | 'dhcp' | 'dns' | 'tcp' | 'error';
export function sort(f: Frame): Sort {
  const k = f.pkt;
  if (f.arp || !k) return 'arp';
  if (k.dhcp) return 'dhcp';
  if (k.proto === 'udp') return 'dns';
  if (k.proto === 'tcp') return 'tcp';
  return k.type === 'echo' || k.type === 'reply' ? 'ping' : 'error';
}
export const LABEL: Record<Sort, string> = { arp: 'ARP', ping: 'PING', dhcp: 'DHCP', dns: 'DNS', tcp: 'TCP', error: 'ICMP' };

export function sayHop(e: Extract<Event, { hop: true }>): Bi {
  const { from: a, to: b, frame: f } = e, k = f.pkt;
  if (f.arp) return f.arp.op === 'ask' ? [`${a} → ${b}: “Who has ${f.arp.target}? Tell me your MAC address.”`, `${a}\u200f ← \u200f${b}: «من لديه ${f.arp.target}؟ أخبرني بعنوان MAC لديك.»`]
    : [`${a} → ${b}: “${f.arp.ip} is here, and this is its MAC address.”`, `${a}\u200f ← \u200f${b}: «${f.arp.ip} هنا، وهذا عنوان MAC الخاص به.»`];
  if (!k) return ['', ''];
  if (k.dhcp) {
    const t: Record<string, Bi> = { DISCOVER: ['“Is there a server that can give me an address?”', '«هل يوجد خادم يمنحني عنوانًا؟»'], OFFER: [`“You could have ${k.dhcp.ip}.”`, `«يمكنك أخذ ${k.dhcp.ip}.»`], REQUEST: [`“Yes please, I take ${k.dhcp.ip}.”`, `«نعم، سآخذ ${k.dhcp.ip}.»`], ACK: [`“Done. ${k.dhcp.ip} is yours.”`, `«تم. ${k.dhcp.ip} أصبح لك.»`] };
    return [`${a} → ${b}: ${t[k.dhcp.op][0]}`, `${a}\u200f ← \u200f${b}: ${t[k.dhcp.op][1]}`];
  }
  if (k.dns) return k.dport === 53 ? [`${a} → ${b}: “What is the address of ${k.dns.name}?”`, `${a}\u200f ← \u200f${b}: «ما عنوان ${k.dns.name}؟»`] : [`${a} → ${b}: “${k.dns.name} is ${k.dns.ip ?? 'unknown'}.”`, `${a}\u200f ← \u200f${b}: «${k.dns.name} هو ${k.dns.ip ?? 'غير معروف'}.»`];
  if (k.proto === 'tcp') {
    const what = PORT[k.dport!] ?? PORT[k.sport!] ?? [`port ${k.dport}`, `المنفذ ${k.dport}`];
    const t: Record<string, Bi> = { SYN: [`“Can we talk about a ${what[0]}?”`, `«هل يمكننا التحدث بشأن ${what[1]}؟»`], 'SYN-ACK': ['“Yes. Can you hear me?”', '«نعم. هل تسمعني؟»'], ACK: ['“I hear you. We are connected.”', '«أسمعك. نحن متصلان.»'], GET: ['“Send me the page, please.”', '«أرسل لي الصفحة من فضلك.»'], DATA: ['“Here is the page.”', '«ها هي الصفحة.»'], RST: ['“Nobody listens on this port.”', '«لا أحد يستمع على هذا المنفذ.»'] };
    const x = t[k.flags!] ?? ['', ''];
    return [`${a} → ${b}: ${x[0]}`, `${a}\u200f ← \u200f${b}: ${x[1]}`];
  }
  if (k.type === 'echo') return [`${a} → ${b}: a ping for ${k.dst}`, `${a}\u200f ← \u200f${b}: رسالة ping إلى ${k.dst}`];
  if (k.type === 'reply') return [`${a} → ${b}: the answer returns to ${k.dst}`, `${a}\u200f ← \u200f${b}: الرد يعود إلى ${k.dst}`];
  return [`${a} → ${b}: bad news for ${k.dst}, the packet did not arrive`, `${a}\u200f ← \u200f${b}: خبر سيئ إلى ${k.dst}، لم تصل الحزمة`];
}

type Why = (e: Drop) => { what: Bi; fix: Bi };
const p = (e: Drop) => (e.port ? shortName(e.port) : '');
const WHY: Record<Reason, Why> = {
  'no-ip': (e) => ({ what: [`${e.dev} has no IP address, so it cannot send.`, `${e.dev} بلا عنوان IP، فلا يستطيع الإرسال.`], fix: ['Give it an address and a mask, then try again.', 'امنحه عنوانًا وقناعًا، ثم حاول مجددًا.'] }),
  'no-gateway': (e) => ({ what: [`${e.ip} is in another network, and ${e.dev} does not know the way out.`, `${e.ip} في شبكة أخرى، و${e.dev} لا يعرف طريق الخروج.`], fix: ['Set its default gateway to the router’s address in the same network. If both should be neighbours, check their addresses and masks.', 'اضبط البوابة الافتراضية على عنوان الموجّه في الشبكة نفسها. وإن كان يفترض أنهما جاران فراجع العناوين والأقنعة.'] }),
  'gateway-outside': (e) => ({ what: [`The gateway of ${e.dev} is not in its own network.`, `بوابة ${e.dev} ليست ضمن شبكته.`], fix: ['The gateway must be a neighbour. Compare its first numbers with the PC’s address.', 'يجب أن تكون البوابة جارة. قارن أرقامها الأولى بعنوان الحاسوب.'] }),
  'no-route': (e) => ({ what: [`${e.dev} has no route to ${e.ip}, so it threw the packet away.`, `لا يملك ${e.dev} مسارًا إلى ${e.ip}، فتخلّص من الحزمة.`], fix: [`Look at show ip route on ${e.dev}. Add a route, and remember that the answer needs a way back too.`, `انظر إلى show ip route على ${e.dev}. أضف مسارًا، وتذكّر أن الرد يحتاج إلى طريق عودة أيضًا.`] }),
  arp: (e) => ({ what: [`${e.dev} asked “Who has ${e.ip}?” and nobody answered.`, `سأل ${e.dev}: «من لديه ${e.ip}؟» ولم يُجب أحد.`], fix: ['Check that this address exists, that its port is on, and that both sides are in the same VLAN.', 'تأكد من وجود هذا العنوان، ومن أن منفذه يعمل، ومن أن الطرفين في VLAN نفسها.'] }),
  ttl: (e) => ({ what: [`The packet passed too many routers, and ${e.dev} stopped it.`, `مرّت الحزمة بموجّهات كثيرة جدًا، فأوقفها ${e.dev}.`], fix: ['Two routers probably send it back and forth. Compare their routes.', 'على الأغلب يتبادلها موجّهان ذهابًا وإيابًا. قارن مساراتهما.'] }),
  acl: (e) => ({ what: [`Access list ${e.name} on ${e.dev} ${p(e)} stopped this packet.`, `أوقفت قائمة الوصول ${e.name} على ${e.dev} ${p(e)} هذه الحزمة.`], fix: ['Rules are read from top to bottom, and the end always says no. Check the order.', 'تُقرأ القواعد من الأعلى إلى الأسفل، ونهايتها دائمًا منع. راجع الترتيب.'] }),
  'port-down': (e) => ({ what: [`Port ${p(e)} of ${e.dev} is down.`, `المنفذ ${p(e)} على ${e.dev} متوقف.`], fix: ['Check the cable, then type no shutdown on both ends.', 'افحص الكابل، ثم اكتب no shutdown على الطرفين.'] }),
  nowhere: (e) => ({ what: [`${e.dev} has no other port in VLAN ${e.vlan}.`, `لا يوجد على ${e.dev} منفذ آخر في VLAN ${e.vlan}.`], fix: ['Put the other device in the same VLAN, or let the VLAN cross the trunk.', 'ضع الجهاز الآخر في VLAN نفسها، أو اسمح لها بعبور الجذع.'] }),
  'vlan-missing': (e) => ({ what: [`VLAN ${e.vlan} does not exist on ${e.dev}.`, `الشبكة VLAN ${e.vlan} غير موجودة على ${e.dev}.`], fix: [`Create it there with: vlan ${e.vlan}`, `أنشئها هناك بكتابة: vlan ${e.vlan}`] }),
  tag: (e) => ({ what: [`${e.dev} did not accept ${e.vlan == null ? 'this frame' : `VLAN ${e.vlan}`} on port ${p(e)}.`, `لم يقبل ${e.dev} ${e.vlan == null ? 'هذا الإطار' : `الشبكة VLAN ${e.vlan}`} على المنفذ ${p(e)}.`], fix: ['Compare both ends of the link: access or trunk, and which VLANs are allowed.', 'قارن طرفي الرابط: access أم trunk، وما الشبكات المسموح بها.'] }),
  'host-forward': (e) => ({ what: [`${e.dev} received a packet for ${e.ip}, but it is not a router.`, `استلم ${e.dev} حزمة إلى ${e.ip}، لكنه ليس موجّهًا.`], fix: ['The gateway address probably points at the wrong device.', 'عنوان البوابة يشير على الأغلب إلى جهاز خاطئ.'] }),
  closed: (e) => ({ what: [`${e.dev} is there, but nothing listens on port ${e.name}.`, `${e.dev} موجود، لكن لا شيء يستمع على المنفذ ${e.name}.`], fix: ['Start the service on that device.', 'شغّل الخدمة على ذلك الجهاز.'] }),
  secure: (e) => ({ what: [`${e.dev} does not know this device on ${p(e)}, so port security stepped in.`, `لا يعرف ${e.dev} هذا الجهاز على ${p(e)}، فتدخلت حماية المنفذ.`], fix: ['Connect the known device again, then use shutdown and no shutdown on the port.', 'أعد توصيل الجهاز المعروف، ثم استخدم shutdown وبعده no shutdown على المنفذ.'] }),
  storm: () => ({ what: ['A broadcast storm! The same frames run in circles and never stop.', 'عاصفة بث! الإطارات نفسها تدور بلا توقف.'], fix: ['Turn spanning tree back on, or remove one cable of the loop.', 'أعد تشغيل الشجرة الممتدة، أو أزل كابلًا من الحلقة.'] }),
  'no-pool': (e) => ({ what: [`${e.dev} heard the request but has no address pool for this network.`, `سمع ${e.dev} الطلب لكن ليس لديه مجموعة عناوين لهذه الشبكة.`], fix: ['Check the network line of the DHCP pool, or add ip helper-address.', 'راجع سطر network في مجموعة DHCP، أو أضف ip helper-address.'] }),
  'pool-empty': (e) => ({ what: [`Every address of pool ${e.name} is taken or excluded.`, `كل عناوين المجموعة ${e.name} مستخدمة أو مستثناة.`], fix: ['Exclude fewer addresses or use a bigger network.', 'استثنِ عناوين أقل أو استخدم شبكة أكبر.'] }),
  'no-dns': (e) => ({ what: [`${e.dev} does not know any DNS server.`, `لا يعرف ${e.dev} أي خادم DNS.`], fix: ['Set the DNS server in its address settings.', 'حدّد خادم DNS في إعدادات العنوان.'] }),
  name: (e) => ({ what: [`The DNS server has no record for ${e.name}.`, `لا يملك خادم DNS سجلًا للاسم ${e.name}.`], fix: ['Check the spelling, or add the name on the server.', 'راجع كتابة الاسم، أو أضفه على الخادم.'] }),
  'no-lease': (e) => ({ what: [`${e.dev} got no address, so it made up one that starts with 169.254.`, `لم يحصل ${e.dev} على عنوان، فاخترع واحدًا يبدأ بـ 169.254.`], fix: ['The DHCP server did not hear it. Check the way between them.', 'لم يسمعه خادم DHCP. افحص الطريق بينهما.'] }),
};
export const sayDrop = (e: Drop) => WHY[e.why](e);
export const REASONS = Object.keys(WHY) as Reason[];
/** One example of each reason, for the "why did it fail?" page. */
export const sample = (why: Reason) => WHY[why]({ t: 0, hop: false, dev: why === 'no-ip' || why.startsWith('no-g') || why.startsWith('gate') || why === 'no-dns' || why === 'no-lease' ? 'PC1' : ['nowhere', 'vlan-missing', 'secure', 'tag'].includes(why) ? 'SW1' : why === 'closed' ? 'Server1' : 'R1', why, ip: '10.0.0.5', port: 'GigabitEthernet0/1', vlan: 10, name: why === 'acl' ? '101' : why === 'closed' ? '80' : why === 'pool-empty' ? 'LAN' : 'www.shop.test' });
