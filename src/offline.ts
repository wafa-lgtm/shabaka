// Saves every file of the site for use without a network.
import { signal } from '@preact/signals';
import data from 'virtual:data';
type State = { state: 'none' | 'idle' | 'busy' | 'ready' | 'fail'; done: number; all: number };
const can = 'serviceWorker' in navigator && isSecureContext && import.meta.env.PROD;
let kept = false;
try { kept = localStorage.getItem('shabaka.offline') === '1'; } catch { /* no storage */ }
export const offline = signal<State>({ state: can ? (kept ? 'ready' : 'idle') : 'none', done: 0, all: 0 });
if (can) navigator.serviceWorker.register('./sw.js').then(() => { if (kept && navigator.onLine) fill(true); }).catch(() => { offline.value = { state: 'none', done: 0, all: 0 }; });
export const saveAll = () => fill(false);
async function fill(quiet: boolean) {
  try {
    await navigator.serviceWorker.ready;
    const cache = await caches.open('shabaka');
    const files = ['./', './icon.svg', './manifest.webmanifest', './licenses.txt', ...Object.values(data.photos).map((p) => `./photos/${p.file}`), ...((await (await fetch('./offline.json')).json()) as string[]).map((f) => `./${f}`)];
    let done = 0;
    if (!quiet) offline.value = { state: 'busy', done, all: files.length };
    const todo = [...files];
    await Promise.all(Array.from({ length: 6 }, async () => { for (let f = todo.shift(); f; f = todo.shift()) { if (!(quiet && f.startsWith('./assets/') && (await cache.match(f)))) await cache.add(f); done++; if (!quiet) offline.value = { state: 'busy', done, all: files.length }; } }));
    // Files of older releases have other names and are not needed any more.
    const keep = new Set(files.map((f) => new URL(f, location.href).href));
    for (const r of await cache.keys()) if (r.url.includes('/assets/') && !keep.has(r.url)) await cache.delete(r);
    localStorage.setItem('shabaka.offline', '1');
    offline.value = { state: 'ready', done, all: files.length };
  } catch { if (!quiet) offline.value = { state: 'fail', done: 0, all: 0 }; }
}
