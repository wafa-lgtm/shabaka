// IPv4 arithmetic. Addresses travel as text ("10.0.0.1") and are numbers only while calculating.
export const toInt = (s: string): number | null => {
  const p = s.split('.');
  if (p.length !== 4 || p.some((x) => !/^\d{1,3}$/.test(x) || +x > 255)) return null;
  return p.reduce((n, x) => n * 256 + +x, 0);
};
export const int = (s: string) => toInt(s) ?? 0;
export const toIp = (n: number) => [24, 16, 8, 0].map((b) => Math.floor(n / 2 ** b) % 256).join('.');
export const maskOf = (len: number) => toIp(len === 0 ? 0 : 2 ** 32 - 2 ** (32 - len));
/** 255.255.255.0 → 24, or null when the ones are not in one block. */
export const lenOf = (mask: string): number | null => {
  const n = toInt(mask);
  if (n == null) return null;
  const bits = n.toString(2).padStart(32, '0');
  return /^1*0*$/.test(bits) ? bits.lastIndexOf('1') + 1 : null;
};
export const wildcard = (mask: string) => toIp(2 ** 32 - 1 - int(mask));
export const netOf = (ip: string, len: number) => { const size = 2 ** (32 - len); return toIp(Math.floor(int(ip) / size) * size); };
export const broadcastOf = (ip: string, len: number) => toIp(int(netOf(ip, len)) + 2 ** (32 - len) - 1);
export const inNet = (ip: string, net: string, len: number) => netOf(ip, len) === netOf(net, len);
/** Wildcard match, as access lists and OSPF use it: a 0 bit must match, a 1 bit is ignored. */
export const wildMatch = (ip: string, base: string, wild: string) => {
  const w = ~int(wild);
  return ((int(ip) & w) >>> 0) === ((int(base) & w) >>> 0);
};
