// The cast: every device has a face. Drawn here so that nothing depends on a vendor's icons.
import type { Kind } from '../net/net';
export type Mood = 'happy' | 'sleep' | 'sad';
const INK = '#1b1f4b';
function Face({ x, y, mood, s = 1 }: { x: number; y: number; mood: Mood; s?: number }) {
  const line = { fill: 'none', stroke: INK, 'stroke-width': 2.6 * s, 'stroke-linecap': 'round' } as const;
  return <g transform={`translate(${x} ${y})`}>
    {mood === 'sleep' ? <><path d={`M${-10 * s} 0q${3 * s} ${3 * s} ${6 * s} 0M${4 * s} 0q${3 * s} ${3 * s} ${6 * s} 0`} {...line} /></>
      : <g class="blink"><circle cx={-7 * s} cy="0" r={2.9 * s} fill={INK} /><circle cx={7 * s} cy="0" r={2.9 * s} fill={INK} /></g>}
    <path d={mood === 'sad' ? `M${-4 * s} ${8 * s}q${4 * s} ${-4 * s} ${8 * s} 0` : mood === 'sleep' ? `M${-2 * s} ${6 * s}h${4 * s}` : `M${-5 * s} ${5 * s}q${5 * s} ${5.5 * s} ${10 * s} 0`} {...line} />
  </g>;
}
/** Draws a device around the point 0,0 in a box of about 72 by 64. */
export function Device({ kind, mood = 'happy' }: { kind: Kind; mood?: Mood }) {
  const o = { stroke: INK, 'stroke-width': 3, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const;
  if (kind === 'pc') return <g><path d="M-10 18h20l4 10h-28z" fill="#b8d3ff" {...o} /><rect x="-31" y="-28" width="62" height="46" rx="8" fill="#2f7bff" {...o} /><rect x="-24" y="-21" width="48" height="32" rx="4" fill={mood === 'sleep' ? '#9fb4d8' : '#e9f2ff'} {...o} stroke-width="2" /><Face x={0} y={-8} mood={mood} /></g>;
  if (kind === 'server') return <g><rect x="-22" y="-32" width="44" height="62" rx="8" fill="#8a5cff" {...o} /><path d="M-13 -21h26M-13 -13h14" {...o} stroke="#fff" /><circle cx="11" cy="-13" r="3" fill={mood === 'sleep' ? '#d9ccff' : '#5dffb0'} /><rect x="-16" y="-4" width="32" height="26" rx="5" fill="#efe8ff" {...o} stroke-width="2" /><Face x={0} y={6} mood={mood} s={.9} /></g>;
  if (kind === 'switch') return <g><rect x="-38" y="-20" width="76" height="40" rx="9" fill="#17b26a" {...o} /><Face x={0} y={-8} mood={mood} s={.9} /><g fill="#fff" stroke={INK} stroke-width="2">{[-30, -18, -6, 6, 18].map((x) => <path d={`M${x} 8h3v-3h6v3h3v8h-12z`} />)}</g></g>;
  return <g><path d="M-34 -10v18c0 9 15 15 34 15s34-6 34-15v-18z" fill="#ff7a45" {...o} /><ellipse cx="0" cy="-11" rx="34" ry="15" fill="#ffb089" {...o} /><g {...o} stroke="#fff" fill="none" stroke-width="3.4"><path d="M-7 -11h-14m4 -3.500-4 3.500 4 3.500M7 -11h14m-4 -3.500 4 3.500-4 3.500M0 -15v-6m-3.500 3 3.500-3 3.500 3M0 -7v6m-3.500-3 3.500 3 3.500-3" /></g><Face x={0} y={8} mood={mood} s={.9} /></g>;
}
/** Sa'i, the courier who carries every packet. */
export function Courier({ size = 96, mood = 'happy', wave = false }: { size?: number; mood?: Mood; wave?: boolean }) {
  const o = { stroke: INK, 'stroke-width': 3.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' } as const;
  return <svg class="courier" width={size} height={size} viewBox="-54 -52 108 104" aria-hidden="true">
    <g class="limb" fill="none" {...o}><path d="M-12 26v12h-7" /><path d="M12 26v12h7" /></g>
    <path class="limb" d="M34 2q10 4 9 14" fill="none" {...o} /><path class={`limb${wave ? ' arm' : ''}`} d={wave ? 'M-34 2q-12 -4 -13 -16' : 'M-34 2q-10 4 -9 14'} fill="none" {...o} />
    <rect x="-35" y="-22" width="70" height="49" rx="9" fill="#ffc61a" {...o} /><path d="m-33 -18 33 22 33 -22" fill="#ffe48a" {...o} />
    <Face x={0} y={12} mood={mood} s={1.05} />
    <path d="M-20 -24q2 -16 20 -16t20 16z" fill="#ff4f64" {...o} /><path d="M-26 -24h46" {...o} /><circle cx="0" cy="-31" r="3.500" fill="#fff" />
  </svg>;
}
export const Portrait = ({ kind, size = 88, mood }: { kind: Kind; size?: number; mood?: Mood }) => <svg width={size} height={size * .88} viewBox="-42 -36 84 74" aria-hidden="true"><Device kind={kind} mood={mood} /></svg>;

const P: Record<string, string> = {
  next: 'm9 5 7 7-7 7', back: 'm15 5-7 7 7 7', x: 'M6 6l12 12M18 6 6 18', check: 'm5 12.500 4.500 4.500L19 7.500', play: 'M8 5v14l11-7z', pause: 'M8 5v14M16 5v14', menu: 'M4 7h16M4 12h16M4 17h16', cable: 'M4 8v3a5 5 0 0 0 5 5h6a5 5 0 0 1 5 5M4 3v5M2 3h4M20 21v0',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13', send: 'M4 6h16v12H4zM4 7l8 6 8-6', help: 'M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2M12 18h.01', undo: 'M4 9h10a5 5 0 0 1 0 10H8M8 5 4 9l4 4', sound: 'M4 9v6h4l5 4V5L8 9zM16.500 9a4 4 0 0 1 0 6M19 6.500a8 8 0 0 1 0 11', mute: 'M4 9v6h4l5 4V5L8 9zM17 9l5 6M22 9l-5 6', star: 'm12 3 2.700 5.700 6.300.8-4.600 4.300 1.200 6.200-5.600-3-5.600 3 1.200-6.200L3 9.500l6.300-.8z', gear: 'M12 8.500a3.500 3.500 0 1 0 0 7 3.500 3.500 0 0 0 0-7M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100', open: 'M14 4h6v6M20 4l-9 9M18 14v6H4V6h6', flame: 'M12 3c1 4 5 5.500 5 10.500a5 5 0 0 1-10 0c0-2 1-3 2-4 .5 1.500 1.500 2 2 2 .5-3-.5-5.500 1-8.500z', lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3', save: 'M12 4v11M7 11l5 5 5-5M5 20h14', sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
};
const FILLED = new Set(['play', 'star', 'flame']), FLIP = new Set(['next', 'back', 'undo', 'play']);
export const Icon = ({ name, size = 20 }: { name: string; size?: number }) => <svg class={`icon${FLIP.has(name) ? ' flip' : ''}`} width={size} height={size} viewBox="0 0 24 24" fill={FILLED.has(name) ? 'currentColor' : 'none'} stroke="currentColor" stroke-width={FILLED.has(name) ? 1 : 2.4} stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={P[name]} /></svg>;
