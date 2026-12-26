import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import { contentPlugin } from './build/content.ts';

/** offline.json lists the built files, so the site can keep every mission for use without a network. licenses.txt credits the libraries. */
const extras = (): Plugin => ({
  name: 'extras', apply: 'build',
  generateBundle(_, bundle) {
    this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify(Object.keys(bundle).filter((f) => /\.(js|css)$|-(latin|arabic)-wght.*woff2$/.test(f))) });
    const names = Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies).concat('@preact/signals-core').sort();
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: names.map((n) => `${n}\n${'='.repeat(n.length)}\n\n${readFileSync(`node_modules/${n}/LICENSE`, 'utf8').trim()}\n`).join('\n\n') });
  },
});

// Relative addresses and hash routes: the site runs from any folder of any static host.
export default defineConfig({
  base: './',
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  optimizeDeps: { rolldownOptions: { transform: { jsx: { runtime: 'automatic', importSource: 'preact' } } } },
  plugins: [contentPlugin(), extras()],
  build: { target: 'es2023' },
});
