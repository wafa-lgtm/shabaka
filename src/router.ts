// Hash routes such as #/mission/first-cable work on any static host.
import { signal } from '@preact/signals';
const plain = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
const parse = () => { const [page = '', id] = location.hash.replace(/^#\/?/, '').split('/').map(plain); return { page, id }; };
export const route = signal(parse());
window.addEventListener('hashchange', () => { route.value = parse(); });
export const href = (page = '', id?: string) => `#/${page}${id ? `/${encodeURIComponent(id)}` : ''}`;
export const go = (page = '', id?: string) => { location.hash = href(page, id); };
