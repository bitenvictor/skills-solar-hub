import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';

const outDir = path.resolve(process.cwd(), 'dist-electron');
fs.mkdirSync(outDir, { recursive: true });

await Promise.all([
  build({
    entryPoints: ['electron/main.ts'],
    outfile: 'dist-electron/main.cjs',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    bundle: true,
    external: ['electron', 'bufferutil', 'utf-8-validate'],
    sourcemap: false,
    logLevel: 'info',
  }),
  build({
    entryPoints: ['electron/preload.ts'],
    outfile: 'dist-electron/preload.cjs',
    platform: 'node',
    format: 'cjs',
    target: 'node20',
    bundle: true,
    external: ['electron'],
    sourcemap: false,
    logLevel: 'info',
  }),
]);

console.log('[build-electron] Bundled dist-electron/main.cjs and dist-electron/preload.cjs');
