// Checks the content: both languages, short cards, valid answers, and that every goal fails before and passes after its solution.
import { readFileSync } from 'node:fs';
import { loadData, loadMission, loadWorlds, missionFiles, missionIds } from '../build/content.ts';
import { build, passes, perform } from '../src/net/lab.ts';
import { Net } from '../src/net/net.ts';

const bad = [], say = (where, what) => bad.push(`${where}: ${what}`);
const arabic = /[\u0600-\u06ff]/, plain = (s) => s.replace(/[`*]/g, '');
const pair = (where, v, max = 60) => {
  if (!Array.isArray(v) || v.length !== 2 || v.some((x) => typeof x !== 'string' || !x)) return say(where, `needs English and Arabic: ${JSON.stringify(v)?.slice(0, 90)}`);
  if (arabic.test(v[0])) say(where, 'Arabic letters in the English text');
  if (v[0] !== v[1] && !arabic.test(v[1]) && /[a-z]{3}/i.test(plain(v[0]))) say(where, `no Arabic: ${v[1]}`);
  if (v[0].split(/\s+/).length > max) say(where, `too long: ${v[0].split(/\s+/).length} words`);
  for (const [i, t] of v.entries()) if ((t.match(/`/g) ?? []).length % 2 || (t.match(/\*\*/g) ?? []).length % 2) say(where, `open mark in ${i ? 'ar' : 'en'}`);
};
const text = (where, v, max) => (typeof v === 'string' ? undefined : pair(where, v, max));
const closeups = loadData().closeups, drawn = readFileSync(new URL('../src/ui/closeups.tsx', import.meta.url), 'utf8');
const SCENES = ['courier', 'cast', 'closeup', 'ladder', 'layers', 'stairs', 'bits', 'mask', 'split', 'wifi', 'ip6', 'model', 'flips', 'code', 'address', 'table', 'plug', 'board'];

function scene(w, s) {
  if (!SCENES.includes(s.type)) say(w, `unknown scene ${s.type}`);
  if (s.text) pair(w, s.text);
  if (s.type === 'closeup' && !closeups[s.id]) say(w, `no picture ${s.id}`);
  for (const x of s.items ?? []) { if (x.name) text(w, x.name); if (x.front) text(w, x.front); if (x.back) pair(w, x.back); if (x.note) pair(w, x.note); }
  for (const x of s.rows ?? []) for (const c of Array.isArray(x) ? x : [x.say]) text(w, c);
  for (const x of s.head ?? []) pair(w, x);
  for (const x of s.lines ?? []) if (x.say) pair(w, x.say);
  if (s.type === 'board') build(s.net);
}
const failed = (out) => out.find((o) => /^\s*\^|^% (?!Access VLAN|Gen|The key|Name)|not a valid|not recognized/m.test(o));

let goals = 0, asks = 0;
const listed = missionIds();
for (const f of missionFiles()) if (!listed.includes(f)) say(f, 'not on the map');
for (const w of loadWorlds()) { pair(w.id, w.name); pair(w.id, w.about); }
for (const id of listed) {
  const m = loadMission(id);
  pair(id, m.title); pair(id, m.goal);
  if (!m.minutes) say(id, 'no minutes');
  let net = new Net();
  m.steps.forEach((s, i) => {
    const w = `${id}/${i}`;
    if (!['title', 'say', 'ask', 'match', 'order', 'net', 'watch'].some((k) => s[k])) say(w, 'no text');
    for (const k of ['title', 'say', 'ask', 'match', 'order', 'net', 'watch', 'after', 'why']) if (s[k]) pair(`${w}.${k}`, s[k], 45);
    const known = ['title', 'say', 'scene', 'ask', 'options', 'answer', 'why', 'match', 'pairs', 'order', 'items', 'net', 'start', 'goals', 'build', 'watch', 'send', 'after', 'official', 'pt', 'byte', 'mask', 'split'];
    for (const k of Object.keys(s)) if (!known.includes(k)) say(w, `unknown key ${k}`);
    if (s.scene) scene(w, s.scene);
    if (s.ask) { asks++; if (!s.why) say(w, 'no why'); if (!(s.answer in s.options)) say(w, 'bad answer'); s.options.forEach((o) => text(w, o)); }
    if (s.pairs) s.pairs.forEach((p) => { if (p.length !== 2) say(w, 'bad pair'); p.forEach((x) => text(w, x)); });
    if (s.items) s.items.forEach((x) => text(w, x));
    for (const p of s.pt ?? []) pair(`${w}.pt`, p);
    if (s.official) { pair(`${w}.official`, s.official.text); if (!s.official.url.startsWith('https://www.cisco.com/')) say(w, 'official link must go to cisco.com'); }
    try {
      if (s.start && s.start !== 'keep') net = build(s.start);
      if (s.send) { const [a, b, kind] = s.send.split(/\s+/); if (!net.devices.has(a)) say(w, `no device ${a}`); if (kind === 'web' ? net.web(a, b).state !== 'open' : false) say(w, 'the page does not open'); }
      const log = [];
      for (const [k, g] of (s.goals ?? []).entries()) {
        goals++;
        pair(`${w} goal ${k + 1}`, g.do, 35); if (g.tip) pair(`${w} tip ${k + 1}`, g.tip, 35);
        if (passes(net, g.check, log)) say(w, `goal ${k + 1} is already reached`);
        const err = failed(perform(net, g, log));
        if (err) say(w, `goal ${k + 1}: ${err.trim().slice(0, 120)}`);
        if (!passes(net, g.check, log)) say(w, `goal ${k + 1} does not pass after its solution`);
      }
    } catch (e) { say(w, e.message.slice(0, 200)); }
  });
}
const d = loadData();
for (const r of d.repair) {
  for (const k of ['title', 'story', 'why']) pair(`repair ${r.id}.${k}`, r[k]);
  r.hints.forEach((h) => pair(`repair ${r.id}`, h));
  try {
    const net = build(r.start);
    r.goals.forEach((g) => pair(`repair ${r.id}`, g.say));
    if (r.goals.every((g) => passes(net, g.check))) say(`repair ${r.id}`, 'is not broken');
    for (const f of r.fix) { const err = failed(perform(net, f)); if (err) say(`repair ${r.id}`, err.trim().slice(0, 120)); }
    r.goals.forEach((g, i) => { if (!passes(net, g.check)) say(`repair ${r.id}`, `goal ${i + 1} still fails`); });
  } catch (e) { say(`repair ${r.id}`, e.message.slice(0, 200)); }
}
for (const x of d.examples) { pair(x.id, x.name); pair(x.id, x.about); try { build(x.net); } catch (e) { say(`example ${x.id}`, e.message); } }
for (const [k, p] of Object.entries(closeups)) { pair(`picture ${k}`, p.alt); p.spots.forEach((x) => pair(`picture ${k}`, x.say, 30)); if (!new RegExp(`^  ${k}: `, 'm').test(drawn)) say(`picture ${k}`, 'is not drawn'); }
// Resources and work: every list of two texts is a pair; every link is https.
const walk = (w, v) => {
  if (Array.isArray(v)) { if (v.length === 2 && v.every((x) => typeof x === 'string')) pair(w, v); else v.forEach((x, i) => walk(`${w}.${i}`, x)); }
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { if (k === 'u' && !String(x).startsWith('https://')) say(w, `link ${x}`); if (k === 'mission' && !listed.includes(x)) say(w, `no mission ${x}`); walk(`${w}.${k}`, x); }
};
walk('resources', d.resources); walk('work', d.work);
if (bad.length) { console.log(bad.join('\n')); console.log(`${bad.length} problems`); process.exit(1); }
console.log(`${listed.length} missions, ${goals} goals, ${asks} questions, ${d.repair.length} repairs: all good.`);
