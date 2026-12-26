type Pair = [en: string, ar: string];
type Txt = Pair | string;
interface Goal { do: Pair; on?: string; run?: string; exec?: string; check: Record<string, string | string[]>; tip?: Pair }
interface Spec { devices: Record<string, { kind: 'pc' | 'server' | 'switch' | 'router'; at: [number, number]; config?: string }>; cables?: string[] }
interface Scene { type: string; [key: string]: any }
interface Step {
  title?: Pair; say?: Pair; scene?: Scene;
  ask?: Pair; options?: Txt[]; answer?: number; why?: Pair;
  match?: Pair; pairs?: [Txt, Txt][]; order?: Pair; items?: Txt[];
  net?: Pair; start?: Spec | 'keep'; goals?: Goal[]; build?: boolean;
  watch?: Pair; send?: string; after?: Pair;
  official?: { title: string; url: string; text: Pair };
  pt?: Pair[]; byte?: number; mask?: number; split?: number;
}
interface Mission { id: string; title: Pair; goal: Pair; minutes: number; steps: Step[] }
interface World { id: string; color: string; name: Pair; about: Pair; missions: { id: string; title: Pair; goal: Pair; minutes: number; official: boolean }[] }
interface Ask { id: string; mission: string; ask: Pair; options: Txt[]; answer: number; why: Pair }
interface Photo { file: string; alt: Pair; by: string; license: string; url: string; link: string }
interface Repair { id: string; level: number; title: Pair; story: Pair; start: Spec; goals: { check: Goal['check']; say: Pair }[]; hints: Pair[]; fix: { on?: string; run?: string }[]; why: Pair }
interface Data {
  repair: Repair[];
  examples: { id: string; name: Pair; about: Pair; net: Spec }[];
  photos: Record<string, Photo>;
  resources: { checked: string; exams: any[]; courses: any[]; tools: any[]; official: any[] };
  work: any;
}
declare module 'virtual:worlds' { const w: World[]; export default w }
declare module 'virtual:missions' { const m: Record<string, () => Promise<{ default: Mission }>>; export default m }
declare module 'virtual:questions' { const q: Ask[]; export default q }
declare module 'virtual:data' { const d: Data; export default d }
