// Turns the YAML files under content/ into modules the site can import.
//
//   virtual:worlds     the map: worlds, missions, titles
//   virtual:missions   one lazy loader per mission
//   virtual:questions  every question, for review
//   virtual:data       repair jobs, examples, resources, work page
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import type { Plugin } from 'vite';

export const root = join(import.meta.dirname, '..', 'content');
const read = (...p: string[]) => parse(readFileSync(join(root, ...p), 'utf8'));
export const loadWorlds = (): any[] => read('worlds.yaml');
export const loadMission = (id: string): any => ({ id, ...read('missions', `${id}.yaml`) });
export const missionIds = () => loadWorlds().flatMap((w) => w.missions as string[]);
export const loadData = () => ({ repair: read('repair.yaml'), examples: read('examples.yaml'), resources: read('resources.yaml'), work: read('work.yaml'), closeups: read('closeups.yaml') });
export const missionFiles = () => readdirSync(join(root, 'missions')).map((f) => f.replace('.yaml', ''));

export function contentPlugin(): Plugin {
  const names = ['worlds', 'missions', 'questions', 'data'];
  return {
    name: 'shabaka-content',
    resolveId: (id) => (id.startsWith('virtual:') && (names.includes(id.slice(8)) || id.startsWith('virtual:mission/')) ? '\0' + id : undefined),
    load(id) {
      if (!id.startsWith('\0virtual:')) return;
      const name = id.slice(9);
      const json = (v: unknown) => `export default ${JSON.stringify(v)}`;
      if (name === 'worlds') return json(loadWorlds().map((w) => ({ ...w, missions: w.missions.map((m: string) => { const x = loadMission(m); return { id: m, title: x.title, goal: x.goal, minutes: x.minutes, official: x.steps.some((s: any) => s.official) }; }) })));
      if (name === 'missions') return `export default {${missionIds().map((m) => `${JSON.stringify(m)}: () => import(${JSON.stringify(`virtual:mission/${m}`)})`).join(',')}}`;
      if (name.startsWith('mission/')) return json(loadMission(name.slice(8)));
      if (name === 'questions') return json(missionIds().flatMap((m) => loadMission(m).steps.flatMap((s: any, i: number) => (s.ask ? [{ id: `${m}/${i}`, mission: m, ...s }] : []))));
      if (name === 'data') return json(loadData());
    },
    configureServer(server) {
      server.watcher.add(root);
      server.watcher.on('all', (_e, file) => {
        if (!file.startsWith(root)) return;
        for (const mod of server.moduleGraph.idToModuleMap.values()) if (mod.id?.startsWith('\0virtual:')) server.moduleGraph.invalidateModule(mod);
        server.ws.send({ type: 'full-reload' });
      });
    },
  };
}
