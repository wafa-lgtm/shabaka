// Small sounds made on the spot. They stay quiet until the learner turns them on.
import { store } from '../store';
let ctx: AudioContext | undefined;
export function beep(kind: 'tap' | 'good' | 'bad' | 'win') {
  if (!store.p.settings.sound) return;
  ctx ??= new AudioContext();
  const notes = { tap: [520], good: [620, 830], bad: [240, 190], win: [520, 660, 780, 1040] }[kind];
  notes.forEach((f, i) => {
    const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * .09;
    o.type = kind === 'bad' ? 'triangle' : 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(.12, t + .015); g.gain.exponentialRampToValueAtTime(.0001, t + .16);
    o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + .18);
  });
}
/** Reads a text aloud with the voice of the device. */
export function speak(text: string, lang: string) {
  if (!('speechSynthesis' in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text.replace(/[`*]/g, ''));
  u.lang = lang === 'ar' ? 'ar-SA' : 'en-US'; u.rate = .95;
  speechSynthesis.speak(u);
}
