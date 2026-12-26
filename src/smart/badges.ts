import worlds from 'virtual:worlds';
import data from 'virtual:data';
import type { Bi } from '../i18n';
import { store } from '../store';

export interface Badge { id: string; icon: string; name: Bi; how: Bi; got(): boolean }
const done = () => Object.keys(store.p.missions).length, fixed = () => Object.keys(store.p.repairs).length;
export const BADGES: Badge[] = [
  { id: 'first', icon: '✉️', name: ['First delivery', 'أول توصيلة'], how: ['Finish one mission', 'أنهِ مهمة واحدة'], got: () => done() >= 1 },
  ...worlds.map((w) => ({ id: `world-${w.id}`, icon: ({ home: '🏠', floor: '🔀', street: '📮', desk: '⌨️', tower: '🏢', city: '🌆', internet: '🌍', job: '💼' } as Record<string, string>)[w.id] ?? '⭐', name: w.name, how: ['Finish every mission of this place', 'أنهِ كل مهمات هذا المكان'] as Bi, got: () => w.missions.every((m) => store.p.missions[m.id]) })),
  { id: 'fix1', icon: '🔧', name: ['First repair', 'أول إصلاح'], how: ['Repair one broken network', 'أصلح شبكة واحدة معطّلة'], got: () => fixed() >= 1 },
  { id: 'fixall', icon: '🚒', name: ['On call', 'تحت الطلب'], how: ['Repair every broken network', 'أصلح كل الشبكات المعطّلة'], got: () => fixed() >= data.repair.length },
  { id: 'pure', icon: '🧠', name: ['No help needed', 'بلا مساعدة'], how: ['Repair 5 networks without opening a hint', 'أصلح 5 شبكات بلا فتح أي تلميح'], got: () => Object.values(store.p.repairs).filter((r) => !r.help).length >= 5 },
  { id: 'stars', icon: '🌟', name: ['Thirty stars', 'ثلاثون نجمة'], how: ['Collect 30 stars', 'اجمع 30 نجمة'], got: () => stars() >= 30 },
  { id: 'split', icon: '🍰', name: ['Cake cutter', 'قاطع الكعكة'], how: ['10 right in a row in the address game', '10 إجابات صحيحة متتالية في لعبة العناوين'], got: () => store.p.game.best >= 10 },
  { id: 'days3', icon: '🔥', name: ['Three days', 'ثلاثة أيام'], how: ['Learn three days in a row', 'تعلّم ثلاثة أيام متتالية'], got: () => store.streak() >= 3 },
  { id: 'days7', icon: '🏆', name: ['A whole week', 'أسبوع كامل'], how: ['Learn seven days in a row', 'تعلّم سبعة أيام متتالية'], got: () => store.streak() >= 7 },
];
export const stars = () => Object.values(store.p.missions).reduce((n, m) => n + m.stars, 0);
export const points = () => stars() * 10 + fixed() * 25 + store.p.game.right * 2;
/** Badges that were earned but not shown yet. */
export const fresh = () => BADGES.filter((b) => !store.p.seen.includes(b.id) && b.got());
