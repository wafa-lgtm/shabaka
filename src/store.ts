// Everything the site remembers about the learner, kept in this browser only.
// For many users, replace `load` and `save` with calls to a server.
import { signal } from '@preact/signals';
import type { Saved } from './net/net.ts';

export interface Profile {
  version: 1;
  missions: Record<string, { stars: number; at: number }>;
  steps: Record<string, number>;
  repairs: Record<string, { at: number; help: boolean }>;
  cards: Record<string, { box: number; due: number }>;
  game: { best: number; right: number };
  days: string[];
  seen: string[];
  nets: Record<string, Saved>;
  settings: { lang?: 'en' | 'ar'; theme?: 'light' | 'dark'; sound?: boolean; slow?: boolean };
}
const KEY = 'shabaka.profile';
const empty = (): Profile => ({ version: 1, missions: {}, steps: {}, repairs: {}, cards: {}, game: { best: 0, right: 0 }, days: [], seen: [], nets: {}, settings: {} });
const load = (): Partial<Profile> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}'); } catch { return {}; } };
const save = (p: Profile) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* Private window or full: keep going in memory. */ } };
const profile = signal<Profile>({ ...empty(), ...load() });
const DAY = 86_400_000, WAIT = [0, 1, 3, 7, 16, 35];
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function set(patch: Partial<Profile>, study = true) {
  const next = { ...profile.value, ...patch }, today = localDay();
  if (study && next.days.at(-1) !== today) next.days = [...next.days.slice(-400), today];
  profile.value = next;
  save(next);
}
export const store = {
  get p() { return profile.value; },
  setting(patch: Profile['settings']) { set({ settings: { ...profile.value.settings, ...patch } }, false); },
  step(mission: string, at: number) { set({ steps: { ...profile.value.steps, [mission]: at } }, false); },
  finish(mission: string, stars: number) {
    const { [mission]: _, ...steps } = profile.value.steps;
    set({ missions: { ...profile.value.missions, [mission]: { stars: Math.max(stars, profile.value.missions[mission]?.stars ?? 0), at: Date.now() } }, steps });
  },
  repair(id: string, help: boolean) { const old = profile.value.repairs[id]; set({ repairs: { ...profile.value.repairs, [id]: { at: Date.now(), help: old ? old.help && help : help } } }); },
  answer(id: string, right: boolean) {
    const box = right ? Math.min((profile.value.cards[id]?.box ?? 0) + 1, WAIT.length - 1) : 0;
    set({ cards: { ...profile.value.cards, [id]: { box, due: Date.now() + WAIT[box] * DAY } } });
  },
  due() { const now = Date.now(); return Object.entries(profile.value.cards).filter(([, c]) => c.due <= now).map(([id]) => id); },
  score(streak: number, right: number) { const g = profile.value.game; set({ game: { best: Math.max(g.best, streak), right: g.right + right } }); },
  see(badge: string) { set({ seen: [...profile.value.seen, badge] }, false); },
  net(key: string, net: Saved | null) { const nets = { ...profile.value.nets }; if (net) nets[key] = net; else delete nets[key]; set({ nets }, false); },
  streak() {
    const days = new Set(profile.value.days), d = new Date();
    if (!days.has(localDay(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (days.has(localDay(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  },
  export: () => JSON.stringify(profile.value),
  import(text: string) { const d = JSON.parse(text); if (d?.version !== 1 || typeof d.missions !== 'object') throw new Error('Not a progress file'); profile.value = { ...empty(), ...d }; save(profile.value); },
  reset() { profile.value = { ...empty(), settings: profile.value.settings }; save(profile.value); },
};
