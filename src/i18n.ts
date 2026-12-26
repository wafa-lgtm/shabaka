import { computed, effect } from '@preact/signals';
import { store } from './store';
export type Bi = [en: string, ar: string];
export const lang = computed(() => store.p.settings.lang ?? (navigator.language?.startsWith('ar') ? 'ar' : 'en'));
/** The text of a pair in the current language. */
export const L = (b: Bi | string) => (typeof b === 'string' ? b : b[lang.value === 'ar' ? 1 : 0]);
export const tr = (en: string, ar: string) => (lang.value === 'ar' ? ar : en);
effect(() => { document.documentElement.lang = lang.value; document.documentElement.dir = lang.value === 'ar' ? 'rtl' : 'ltr'; });
effect(() => { const t = store.p.settings.theme; if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; });
/** Arabic counts: one, two, few and many need different words. */
export const count = (n: number, en: [string, string], ar: [one: string, two: string, few: string, many: string]) =>
  lang.value === 'ar' ? (n === 1 ? ar[0] : n === 2 ? ar[1] : n % 100 >= 3 && n % 100 <= 10 ? `${n} ${ar[2]}` : `${n} ${ar[3]}`) : `${n} ${n === 1 ? en[0] : en[1]}`;
