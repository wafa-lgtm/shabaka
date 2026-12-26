// The simulator on the page: a board to build on, a player that shows every packet, and the panel of the chosen device.
import { useEffect, useMemo, useReducer, useRef, useState } from 'preact/hooks';
import { L, lang, tr, type Bi } from '../i18n';
import { Cli, setAddress } from '../net/cli';
import { lines, perform as performLab } from '../net/lab';
import { shortName } from '../net/names';
import type { Drop, Event, Kind, Net } from '../net/net';
import * as show from '../net/show';
import { LABEL, sayDrop, sayHop, sort, type Sort } from '../smart/explain';
import { store } from '../store';
import { Device, Courier, Icon, Portrait, type Mood } from './art';
import { beep } from './sound';
import { T } from './text';

const U = 104, V = 96;
type Point = [number, number];
interface Term { cli: Cli; lines: { text: string; kind: 'in' | 'out' | 'tip'; tip?: Bi }[]; past: string[] }
interface Film { events: Event[]; ticks: number[]; ok?: boolean; title: string }
export interface SimApi { perform(g: { on?: string; run?: string; exec?: string }): void; send(a: string, b: string, kind?: string): void }
export const NAMES: Record<Kind, Bi> = { pc: ['PC', 'حاسوب'], server: ['Server', 'خادم'], switch: ['Switch', 'مبدّل'], router: ['Router', 'موجّه'] };

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const film = (net: Net, title: string, ok?: boolean): Film => {
  const events = net.trace.slice(0, 260);
  return { events, ticks: [...new Set(events.filter((e) => e.hop).map((e) => e.t))].sort((a, b) => a - b).slice(0, 80), ok, title };
};

function curve(net: Net, i: number) {
  const c = net.cables[i], a = net.dev(c.a), b = net.dev(c.b);
  const same = net.cables.filter((x) => (x.a === c.a && x.b === c.b) || (x.a === c.b && x.b === c.a));
  const p: Point = [a.x * U, a.y * V], q: Point = [b.x * U, b.y * V];
  const n = same.indexOf(c), len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const bend = (same.length > 1 ? (n - (same.length - 1) / 2) * 60 : 0) * (c.a < c.b ? 1 : -1);
  const m: Point = [(p[0] + q[0]) / 2 - ((q[1] - p[1]) / len) * bend, (p[1] + q[1]) / 2 + ((q[0] - p[0]) / len) * bend];
  const at = (t: number): Point => [0, 1].map((k) => (1 - t) ** 2 * p[k] + 2 * t * (1 - t) * m[k] + t * t * q[k]) as Point;
  return { d: `M${p}Q${m} ${q}`, at, len };
}

/** The packets of one moment, moving along their cables. */
function Packets({ net, film: f, tick, playing, onEnd }: { net: Net; film: Film; tick: number; playing: boolean; onEnd(): void }) {
  const [p, setP] = useState(0);
  const end = useRef(onEnd);
  end.current = onEnd;
  useEffect(() => {
    setP(still() ? .55 : 0);
    let raf = 0, start = 0;
    const span = (store.p.settings.slow ? 1700 : 850) * (f.ticks.length > 24 ? .4 : 1);
    const run = (now: number) => {
      start ||= now;
      const x = Math.min(1, (now - start) / span);
      if (!still()) setP(x);
      if (x < 1) raf = requestAnimationFrame(run); else if (playing) end.current();
    };
    raf = requestAnimationFrame(run);
    return () => cancelAnimationFrame(raf);
  }, [f, tick, playing]);
  const t = f.ticks[tick];
  return <g class="packets">{f.events.map((e, i) => {
    if (!e.hop || e.t !== t || !net.cables[e.cable]) return null;
    const c = net.cables[e.cable], [x, y] = curve(net, e.cable).at(c.a === e.from ? p : 1 - p), s = sort(e.frame);
    return <g key={i} class={`packet ${s}`} transform={`translate(${x} ${y})`}><rect x="-22" y="-14" width="44" height="28" rx="7" /><path d="m-20 -11 20 13 20 -13" /><text y="10">{LABEL[s]}</text>{e.frame.tag != null && <g transform="translate(20 -16)"><circle r="12" class="tag" /><text y="4">{e.frame.tag}</text></g>}</g>;
  })}</g>;
}

export function Sim({ net, log, onChange, build = false, open, api, watch }: { net: Net; log: string[]; onChange?(): void; build?: boolean; open?: string; api?: { current: SimApi | null }; watch?: boolean }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const [mode, setMode] = useState<'pick' | 'cable' | 'send'>('pick');
  const [first, setFirst] = useState<string | null>(null);
  const [plug, setPlug] = useState<{ a: string; b: string; ap: string; bp: string } | null>(null);
  const [chosen, setChosen] = useState<string | null>(open ?? null);
  const [wire, setWire] = useState<number | null>(null);
  const [tab, setTab] = useState('main');
  const [movie, setMovie] = useState<Film | null>(null);
  const [tick, setTick] = useState(0);
  const [playing, setPlaying] = useState(false);
  const terms = useRef(new Map<string, Term>());
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{ id: string; x: number; y: number; moved: boolean } | null>(null);
  const ids = [...net.devices.keys()].join();
  const box = useMemo(() => {
    const d = [...net.devices.values()];
    if (!d.length) return [-U * .7, -V * .7, U * 6.4, V * 3.6];
    const x0 = Math.min(...d.map((v) => v.x)), x1 = Math.max(...d.map((v) => v.x)), y0 = Math.min(...d.map((v) => v.y)), y1 = Math.max(...d.map((v) => v.y));
    const w = Math.max(x1 - x0 + (build ? 2.4 : 1.5), build ? 7.4 : 4.2), h = Math.max(y1 - y0 + (build ? 2 : 1.55), build ? 3.6 : 2.2);
    return [((x0 + x1) / 2 - w / 2) * U, ((y0 + y1) / 2 - h / 2 + .08) * V, w * U, h * V];
  }, [net, ids, build]);
  const changed = () => { redraw(0); onChange?.(); };
  const term = (id: string): Term => { let t = terms.current.get(id); if (!t || t.cli.net !== net) terms.current.set(id, t = { cli: new Cli(net, id), lines: [], past: [] }); return t; };
  const roll = (f: Film) => { setMovie(f); setTick(0); setPlaying(f.ticks.length > 0); };
  const choose = (id: string) => { setChosen(id); setWire(null); setTab('main'); };

  const send = (a: string, b: string, kind = 'ping') => {
    const to = net.dev(b), ip = net.l3(to)[0]?.ip;
    if (kind === 'dhcp') { const ok = net.renew(a); roll(film(net, `${a}: DHCP`, ok)); log.push(`${a} ip dhcp`); }
    else if (kind === 'web') { const r = net.web(a, b.includes('.') ? b : ip ?? ''); roll(film(net, `${a} → ${b}`, r.state === 'open')); log.push(`${a} curl`); }
    else if (!ip) { setMovie({ events: [{ t: 0, hop: false, dev: b, why: 'no-ip' }], ticks: [], ok: false, title: `${a} → ${b}` }); setPlaying(false); beep('bad'); }
    else { const r = net.ping(a, ip); roll(film(net, `${a} → ${b}`, r.ok)); log.push(`${a} ping ${ip}`); }
    changed();
  };
  const play = (id: string, line: string) => {
    const t = term(id), prompt = t.cli.prompt, hidden = t.cli.hidden, before = net.trace;
    const r = t.cli.exec(line);
    t.lines.push({ kind: 'in', text: prompt + (hidden ? '' : line) });
    if (r.out) t.lines.push({ kind: 'out', text: r.out });
    if (r.tip) t.lines.push({ kind: 'tip', text: '', tip: r.tip });
    if (line.trim() && !hidden) t.past.push(line);
    if (t.cli.last) log.push(`${id} ${t.cli.last}`); else if (t.cli.far?.last) log.push(`${t.cli.far.id} ${t.cli.far.last}`);
    if (net.trace !== before && net.trace.length) roll(film(net, `${id}: ${line.trim()}`));
    return r;
  };
  if (api) api.current = {
    send: (a, b, kind) => (kind === 'web' && !net.devices.has(b) ? (() => { const r = net.web(a, b); roll(film(net, `${a} → ${b}`, r.state === 'open')); changed(); })() : send(a, b, kind)),
    perform(g) {
      if (!g.on) performLab(net, g, log);
      else {
        choose(g.on); setTab('cli');
        const t = term(g.on);
        t.cli = new Cli(net, g.on);
        if (t.cli.ios) t.cli.mode = g.exec ? 'exec' : 'config';
        for (const l of lines(g)) play(g.on, l);
      }
      changed();
    },
  };

  const point = (e: PointerEvent): Point => { const m = svg.current!.getScreenCTM()!.inverse(), p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m); return [p.x / U, p.y / V]; };
  const touch = (id: string) => {
    beep('tap');
    if (mode === 'pick') return choose(id);
    if (!first || first === id) { setFirst(first === id ? null : id); return; }
    if (mode === 'send') { send(first, id); setFirst(null); setMode('pick'); return; }
    const a = net.freePorts(first)[0], b = net.freePorts(id)[0];
    if (a && b) setPlug({ a: first, b: id, ap: a, bp: b });
    setFirst(null); setMode('pick');
  };
  const down = (e: PointerEvent, id: string) => { (e.currentTarget as Element).setPointerCapture(e.pointerId); drag.current = { id, x: e.clientX, y: e.clientY, moved: false }; };
  const move = (e: PointerEvent) => {
    const g = drag.current;
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 6) return;
    g.moved = true;
    const [x, y] = point(e), d = net.dev(g.id);
    d.x = Math.max(box[0] / U + .45, Math.min((box[0] + box[2]) / U - .45, x)); d.y = Math.max(box[1] / V + .4, Math.min((box[1] + box[3]) / V - .6, y));
    redraw(0);
  };
  const up = () => { const g = drag.current; drag.current = null; if (!g) return; if (g.moved) changed(); else touch(g.id); };
  const add = (kind: Kind) => { // Computers go above and below, switches and routers in the middle.
    const taken = (a: number, b: number) => [...net.devices.values()].some((d) => Math.abs(d.x - a) < .85 && Math.abs(d.y - b) < .7);
    const middle = kind === 'switch' || kind === 'router', spots = (middle ? [1.3, 3.9, 5.2] : [0, 2.6, 3.9, 5.2]).flatMap((y) => [0, 1, 2, 3, 4, 5].map((i) => [i * 2 + (middle ? 1 : 0), y] as const));
    const [x, y] = spots.find(([a, b]) => !taken(a, b)) ?? [0, 0], d = net.add(kind, x, y); choose(d.id); changed(); };

  const over = movie && (!movie.ticks.length || (tick === movie.ticks.length - 1 && !playing));
  const now = movie?.ticks[tick];
  const hops = movie?.events.filter((e): e is Extract<Event, { hop: true }> => e.hop && e.t === now) ?? [];
  const main = hops.find((e) => { const d = net.devices.get(e.to); return d && (e.frame.arp ? net.l3(d).some((p) => p.ip === e.frame.arp!.target) : net.l3(d).some((p) => p.mac === e.frame.dst)); }) ?? hops[0];
  const cause: Drop | undefined = over && movie.ok !== true ? (movie.events === net.trace || movie.events.length ? pickCause(movie.events, net) : undefined) : undefined;
  const failed = over && (movie.ok === false || (movie.ok == null && !!cause && !/ip route|show/.test(movie.title)));
  const dropsNow = movie ? movie.events.filter((e): e is Drop => !e.hop && (over ? e === cause : false)) : [];
  const mood = (id: string): Mood => { const d = net.dev(id); if (dropsNow.some((e) => e.dev === id)) return 'sad'; const on = net.cables.some((c) => (c.a === id && net.isUp(d, c.ap)) || (c.b === id && net.isUp(d, c.bp))); return on ? 'happy' : 'sleep'; };
  useEffect(() => { if (over && movie.ok != null) beep(movie.ok ? 'good' : 'bad'); }, [over]);

  const device = chosen ? net.devices.get(chosen) : undefined;
  const cable = wire != null ? net.cables[wire] : undefined;
  return <div class={`sim${build ? ' big' : ''}${watch ? ' watching' : ''}`}>
    {!watch && <div class="tools" role="toolbar" aria-label={tr('Tools', 'الأدوات')}>
      {build && (['pc', 'server', 'switch', 'router'] as Kind[]).map((k) => <button type="button" class="add" onClick={() => add(k)} title={tr(`Add a ${L(NAMES[k]).toLowerCase()}`, `أضف ${L(NAMES[k])}`)}><Portrait kind={k} size={34} />{L(NAMES[k])}</button>)}
      <button type="button" aria-pressed={mode === 'cable'} onClick={() => { setMode(mode === 'cable' ? 'pick' : 'cable'); setFirst(null); }}><Icon name="cable" />{tr('Cable', 'كابل')}</button>
      <button type="button" aria-pressed={mode === 'send'} onClick={() => { setMode(mode === 'send' ? 'pick' : 'send'); setFirst(null); }}><Icon name="send" />{tr('Send a ping', 'أرسل ping')}</button>
      {mode !== 'pick' && <span class="toolhint" role="status">{first ? tr(`Now tap the other device (from ${first})`, `الآن اضغط الجهاز الآخر (من ${first})`) : tr('Tap the first device', 'اضغط الجهاز الأول')}</span>}
    </div>}
    <div class="board">
      <svg ref={svg} viewBox={box.join(' ')} class={mode} role="group" aria-label={tr('Network board', 'لوحة الشبكة')}>
        {net.cables.map((c, i) => {
          const k = curve(net, i), a = net.dev(c.a), b = net.dev(c.b);
          const live = net.isUp(a, c.ap);
          const blocked = (d: typeof a, p: string) => d.kind === 'switch' && Object.keys(d.cfg.vlans).some((v) => net.isBlocked(d, p, +v));
          // Labels keep clear of the name and address under a device, and stand beside steep cables.
          const end = (d: typeof a, from: number) => { const [x, y] = k.at(from), [u, v] = k.at(1 - from), steep = Math.abs(v - y) > Math.abs(u - x) * .7, far = steep && v > y ? (d.kind === 'pc' || d.kind === 'server' ? 80 : 66) : 56, t = Math.min(.42, far / k.len), n = Math.min(.46, (far + (steep ? 6 : 18)) / k.len), side = u - x < 0 === v > y ? 1 : -1; return { t: Math.abs(from - t), n: Math.abs(from - n), dx: steep ? 12 * side : 0, dy: steep ? 4 : from && k.len < 230 ? 24 : -9, anchor: steep ? (side > 0 ? 'start' : 'end') : 'middle' }; };
          return <g key={`${c.a}${c.ap}${c.b}${c.bp}`} class={`wire${live ? ' live' : ''}${wire === i ? ' on' : ''}`} onClick={() => { if (!watch) { setWire(i); setChosen(null); } }}>
            <path d={k.d} class="hit" /><path d={k.d} class="case" /><path d={k.d} class="core" />
            {([[a, c.ap, 0], [b, c.bp, 1]] as const).map(([d, p, from]) => { const e = end(d, from), [x, y] = k.at(e.t), [nx, ny] = k.at(e.n); return <g><circle cx={x} cy={y} r="6" class={!live ? 'down' : blocked(d, p) ? 'hold' : 'up'}><title>{`${d.id} ${p}`}</title></circle>{(d.kind === 'router' || d.kind === 'switch') && <text x={nx + e.dx} y={ny + e.dy} text-anchor={e.anchor} class="port">{shortName(p)}</text>}</g>; })}
          </g>;
        })}
        {[...net.devices.values()].map((d) => { const ip = d.kind === 'pc' || d.kind === 'server' ? d.cfg.ports.Ethernet0.ip : undefined; return <g key={d.id} transform={`translate(${d.x * U} ${d.y * V})`} class={`device${chosen === d.id ? ' on' : ''}${first === d.id ? ' first' : ''}`} tabindex={watch ? -1 : 0} role="button" aria-label={`${L(NAMES[d.kind])} ${d.id}${ip ? ` ${ip}` : ''}`}
          onPointerDown={(e) => { if (!watch) down(e, d.id); }} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); touch(d.id); } }}>
          <ellipse cy="26" rx="40" ry="9" class="shade" /><rect x="-46" y="-40" width="92" height="110" rx="14" class="halo" />
          <Device kind={d.kind} mood={mood(d.id)} />
          <text y="46" class="name">{d.id}</text>{ip && <text y="61" class="ip">{ip}</text>}
          {dropsNow.some((e) => e.dev === d.id) && <g class="boom" transform="translate(30 -30)"><circle r="14" /><path d="m-5 -5 10 10m0-10-10 10" /></g>}
        </g>; })}
        {movie && !over && now != null && <Packets net={net} film={movie} tick={tick} playing={playing} onEnd={() => { if (tick < movie.ticks.length - 1) setTick(tick + 1); else setPlaying(false); }} />}
      </svg>
      {!net.devices.size && <p class="empty-board">{tr('Your board is empty. Add a device from the bar above.', 'لوحتك فارغة. أضف جهازًا من الشريط أعلاه.')}</p>}
    </div>
    {plug && <form class="plug" onSubmit={(e) => { e.preventDefault(); net.connect(plug.a, plug.b, plug.ap, plug.bp); setPlug(null); beep('good'); changed(); }}>
      {([['a', 'ap'], ['b', 'bp']] as const).map(([d, p]) => <label>{plug[d]}<select value={plug[p]} onChange={(e) => setPlug({ ...plug, [p]: e.currentTarget.value })}>{net.freePorts(plug[d]).map((x) => <option value={x}>{shortName(x)}</option>)}</select></label>)}
      <button class="btn go small">{tr('Plug in', 'وصّل')}</button><button type="button" class="btn quiet small" onClick={() => setPlug(null)}>{tr('Cancel', 'إلغاء')}</button>
    </form>}
    {movie && <div class={`film${over ? (movie.ok ? ' yes' : failed ? ' no' : '') : ''}`}>
      <div class="film-bar">
        <button type="button" class="round" aria-label={playing ? tr('Pause', 'إيقاف مؤقت') : tr('Play', 'تشغيل')} onClick={() => { if (over) { setTick(0); setPlaying(movie.ticks.length > 0); } else setPlaying(!playing); }}><Icon name={playing ? 'pause' : 'play'} size={18} /></button>
        <button type="button" class="round" aria-label={tr('One step back', 'خطوة للخلف')} disabled={!tick} onClick={() => { setPlaying(false); setTick(tick - 1); }}><Icon name="back" size={18} /></button>
        <button type="button" class="round" aria-label={tr('One step forward', 'خطوة للأمام')} disabled={tick >= movie.ticks.length - 1} onClick={() => { setPlaying(false); setTick(tick + 1); }}><Icon name="next" size={18} /></button>
        <strong dir="ltr">{movie.title}</strong>
        {movie.ticks.length > 0 && <span class="film-count" dir="ltr">{tick + 1}/{movie.ticks.length}</span>}
        <button type="button" class="slow" aria-pressed={!!store.p.settings.slow} onClick={() => { store.setting({ slow: !store.p.settings.slow }); redraw(0); }}>{tr('Slow', 'بطيء')}</button>
        <button type="button" class="round" aria-label={tr('Close', 'إغلاق')} onClick={() => setMovie(null)}><Icon name="x" size={18} /></button>
      </div>
      <div class="film-say" role="status">{over && movie.ok ? <p><b>{tr('It arrived!', 'وصلت!')}</b> {tr('The answer came back.', 'وعاد الرد.')}</p> : cause ? <><p><b><T t={sayDrop(cause).what} /></b></p><p><T t={sayDrop(cause).fix} /></p></> : main ? <p><T t={sayHop(main)} /></p> : over ? <p>{tr('Finished.', 'انتهى.')}</p> : null}
        {main && !cause && !(over && movie.ok) && <Envelope e={main} />}</div>
    </div>}
    {cable && !watch && <div class="panel"><header><b dir="ltr">{cable.a} {shortName(cable.ap)} ↔ {cable.b} {shortName(cable.bp)}</b><button type="button" class="round" aria-label={tr('Close', 'إغلاق')} onClick={() => setWire(null)}><Icon name="x" size={18} /></button></header>
      <p class="pad"><button type="button" class="btn small" onClick={() => { net.disconnect(wire!); setWire(null); changed(); }}><Icon name="trash" size={17} />{tr('Unplug this cable', 'افصل هذا الكابل')}</button></p></div>}
    {device && !watch && <div class="panel" key={device.id}>
      <header><Portrait kind={device.kind} size={40} mood={mood(device.id)} /><b>{device.id}</b>
        <div class="tabs" role="tablist">{(device.kind === 'pc' || device.kind === 'server' ? [['main', tr('Address', 'العنوان')], ['cli', tr('Command prompt', 'موجه الأوامر')]] : [['main', tr('Command line', 'سطر الأوامر')], ['ports', tr('Ports', 'المنافذ')], ['tables', tr('Memory', 'الذاكرة')]]).map(([k, n]) => <button type="button" role="tab" aria-selected={tab === k || (tab === 'cli' && k === 'main' && device.kind !== 'pc' && device.kind !== 'server')} onClick={() => setTab(k)}>{n}</button>)}</div>
        {build && <button type="button" class="round" aria-label={tr(`Remove ${device.id}`, `احذف ${device.id}`)} title={tr('Remove', 'حذف')} onClick={() => { net.remove(device.id); terms.current.delete(device.id); setChosen(null); setMovie(null); changed(); }}><Icon name="trash" size={18} /></button>}
        <button type="button" class="round" aria-label={tr('Close', 'إغلاق')} onClick={() => setChosen(null)}><Icon name="x" size={18} /></button></header>
      {(device.kind === 'pc' || device.kind === 'server') && tab === 'main' ? <Address net={net} id={device.id} onDone={changed} onDhcp={() => send(device.id, device.id, 'dhcp')} />
        : tab === 'ports' ? <Ports net={net} id={device.id} /> : tab === 'tables' ? <div class="pad" dir="ltr">{device.kind === 'switch' && <pre class="dump">{show.macTable(device)}</pre>}{device.kind === 'router' || device.cfg.routing ? <pre class="dump">{show.routeTable(net, device)}</pre> : null}<pre class="dump">{show.arpTable(device)}</pre></div>
          : <Terminal t={term(device.id)} onRun={(line) => { play(device.id, line); changed(); }} />}
    </div>}
  </div>;
}
function pickCause(events: Event[], net: Net) { const old = net.trace; net.trace = events; const c = net.cause(); net.trace = old; return c; }

/** What is written on the packet, layer by layer. */
function Envelope({ e }: { e: Extract<Event, { hop: true }> }) {
  const f = e.frame, k = f.pkt, owner: Sort = sort(f);
  const mac = (m: string) => (m === 'ffffffffffff' ? tr('everyone', 'الجميع') : m.slice(-4));
  return <dl class={`envelope ${owner}`} dir="ltr"><div><dt>MAC</dt><dd><bdi>{mac(f.src)}</bdi> → <bdi>{mac(f.dst)}</bdi></dd></div>{f.tag != null && <div><dt>VLAN</dt><dd>{f.tag}</dd></div>}{k && <div><dt>IP</dt><dd>{k.src} → {k.dst}</dd></div>}{k?.proto === 'tcp' && <div><dt>TCP</dt><dd>{k.flags} :{k.dport}</dd></div>}{k && <div><dt>TTL</dt><dd>{k.ttl}</dd></div>}</dl>;
}

function Address({ net, id, onDone, onDhcp }: { net: Net; id: string; onDone(): void; onDhcp(): void }) {
  const d = net.dev(id), p = d.cfg.ports.Ethernet0;
  const now = { ip: p.ip ?? '', mask: p.mask ?? '255.255.255.0', gw: d.cfg.gateway ?? '', dns: d.cfg.dns ?? '' };
  const [v, setV] = useState(now), [note, setNote] = useState<{ bad: boolean; text: string } | null>(null);
  const key = JSON.stringify(now);
  useEffect(() => setV(now), [key]);
  const save = () => {
    const clean = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim()])) as typeof v;
    const e = setAddress(net, d, clean.ip, clean.mask, clean.gw) ?? (clean.dns && !/^(\d{1,3}\.){3}\d{1,3}$/.test(clean.dns) ? 'dns' : undefined);
    if (e) { beep('bad'); setNote({ bad: true, text: /valid IP/.test(e) && !/gateway/.test(e) ? tr('An IP address needs four numbers from 0 to 255, such as 192.168.1.10', 'يحتاج عنوان IP إلى أربعة أرقام من 0 إلى 255، مثل 192.168.1.10') : /mask/.test(e) ? tr('This mask does not work. Try 255.255.255.0', 'هذا القناع غير صالح. جرّب 255.255.255.0') : /first or last/.test(e) ? tr('This is the first or last address of the network. Pick one in between.', 'هذا أول عنوان في الشبكة أو آخرها. اختر عنوانًا بينهما.') : e === 'dns' ? tr('The DNS server needs an IP address.', 'خادم DNS يحتاج إلى عنوان IP.') : tr('The gateway needs an IP address.', 'البوابة تحتاج إلى عنوان IP.') }); return; }
    d.cfg.dns = clean.dns || undefined;
    beep('good'); setNote({ bad: false, text: tr('Saved.', 'حُفظ.') }); onDone();
  };
  const field = (k: keyof typeof v, label: string, hint: string) => <label>{label}<input name={k} dir="ltr" inputMode="decimal" autoComplete="off" value={v[k]} placeholder={hint} onInput={(e) => { setV({ ...v, [k]: e.currentTarget.value }); setNote(null); }} /></label>;
  return <form class="address" onSubmit={(e) => { e.preventDefault(); save(); }}>
    {field('ip', tr('IP address', 'عنوان IP'), '192.168.1.10')}{field('mask', tr('Subnet mask', 'قناع الشبكة'), '255.255.255.0')}{field('gw', tr('Default gateway', 'البوابة الافتراضية'), tr('router address', 'عنوان الموجّه'))}{field('dns', tr('DNS server', 'خادم DNS'), tr('optional', 'اختياري'))}
    <div class="row"><button class="btn go small">{tr('Save', 'حفظ')}</button><button type="button" class="btn small" onClick={onDhcp}>{tr('Get it automatically (DHCP)', 'احصل عليه تلقائيًا (DHCP)')}</button>{note && <span role="status" class={note.bad ? 'bad' : 'good'}>{note.text}</span>}</div>
    {d.kind === 'server' && <p class="quiet">{d.cfg.http != null ? tr('Web server: on', 'خادم الويب: يعمل') : tr('Web server: off', 'خادم الويب: متوقف')}{Object.keys(d.cfg.records).length > 0 && <> · DNS: <bdi>{Object.entries(d.cfg.records).map(([n, ip]) => `${n} = ${ip}`).join(', ')}</bdi></>}</p>}
  </form>;
}
function Ports({ net, id }: { net: Net; id: string }) {
  const d = net.dev(id);
  const list = Object.values(d.cfg.ports).filter((p) => d.kind === 'router' || p.ip || net.link(id, p.name) || p.mode === 'trunk' || p.vlan !== 1);
  return <ul class="ports">{list.map((p) => { const up = net.isUp(d, p.name), l = net.link(id, p.name); return <li class={p.err ? 'err' : up ? 'up' : 'down'}><i /><b dir="ltr">{shortName(p.name)}</b><span dir="ltr">{p.ip ? `${p.ip} ${p.mask}` : p.mode === 'trunk' ? 'trunk' : d.kind === 'switch' ? `VLAN ${p.vlan}` : '-'}</span><small>{p.err ? tr('closed by security', 'أغلقته الحماية') : !p.on ? tr('turned off', 'موقوف') : up ? tr('working', 'يعمل') : tr('no link', 'بلا اتصال')}{l && <> · <bdi>{l.id}</bdi></>}</small></li>; })}{!list.length && <li>{tr('Nothing is plugged in yet.', 'لا شيء موصول بعد.')}</li>}</ul>;
}
function Terminal({ t, onRun }: { t: Term; onRun(line: string): void }) {
  const [text, setText] = useState(''), [at, setAt] = useState(-1);
  const end = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null);
  useEffect(() => { const e = end.current; if (e) e.scrollTop = e.scrollHeight; }, [t.lines.length, text === '?']);
  const run = (line: string) => { onRun(line); setText(''); setAt(-1); };
  const help = (line: string) => { t.lines.push({ kind: 'in', text: `${t.cli.prompt}${line}?` }, ...(t.cli.help(line).length ? t.cli.help(line).slice(0, 40).map((h) => ({ kind: 'out' as const, text: `  ${h.word.padEnd(22)}`, tip: h.help as Bi })) : [{ kind: 'out' as const, text: '% Unrecognized command' }])); setText(line + ' '); setText(line); };
  const past = (d: number) => { const n = Math.min(t.past.length - 1, Math.max(-1, at + d)); setAt(n); setText(n < 0 ? '' : t.past[t.past.length - 1 - n]); };
  const key = (e: KeyboardEvent) => {
    if (e.key === '?' && !t.cli.hidden) { e.preventDefault(); help(text); } else if (e.key === 'Tab' && !e.shiftKey && text) { e.preventDefault(); setText(t.cli.complete(text)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); past(1); } else if (e.key === 'ArrowDown') { e.preventDefault(); past(-1); }
    else if (e.key === 'z' && e.ctrlKey && t.cli.ios) { e.preventDefault(); run('end'); }
  };
  return <div class="terminal" onClick={(e) => { if (!getSelection()?.toString() && !(e.target as Element).closest('button')) input.current?.focus({ preventScroll: true }); }}>
    <div class="screen" ref={end} dir="ltr" tabIndex={0} aria-label={tr('Output', 'المخرجات')}>
      {!t.lines.length && <p class="hello" dir="auto">{t.cli.ios ? tr('Type a command and press Enter. Type ? at any time to see what is possible.', 'اكتب أمرًا واضغط Enter. اكتب ? في أي وقت لترى الأوامر الممكنة.') : tr('Try ping, ipconfig or help.', 'جرّب ping أو ipconfig أو help.')}</p>}
      {t.lines.slice(-240).map((l, i) => l.kind === 'tip' ? <div key={i} class="tipline" dir={lang.value === 'ar' ? 'rtl' : 'ltr'}><Courier size={38} /><span><T t={l.tip!} /></span></div> : <pre key={i} class={l.kind}>{l.text}{l.tip && <span class="about">{L(l.tip)}</span>}</pre>)}
      <form onSubmit={(e) => { e.preventDefault(); run(text); }}><label><span>{t.cli.prompt}</span><input ref={input} type={(t.cli.hidden ? 'password' : 'text') as 'text'} value={text} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={key} spellcheck={false} autoComplete="off" autoCapitalize="off" autocorrect="off" enterKeyHint="send" aria-label={tr('Command', 'الأمر')} /></label></form>
    </div>
    <div class="keys" dir="ltr"><button type="button" onClick={() => { help(text); input.current?.focus(); }}>?</button><button type="button" onClick={() => { setText(t.cli.complete(text)); input.current?.focus(); }}>Tab</button><button type="button" aria-label={tr('Previous command', 'الأمر السابق')} onClick={() => past(1)}>↑</button>{t.cli.ios && <><button type="button" onClick={() => run('end')}>end</button><button type="button" onClick={() => run('exit')}>exit</button></>}<button type="button" class="enter" onClick={() => run(text)}>Enter ⏎</button></div>
  </div>;
}
