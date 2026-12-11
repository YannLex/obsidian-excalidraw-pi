import { build } from 'esbuild';
import { mkdir, copyFile } from 'node:fs/promises';
await mkdir('dist', { recursive: true });
await build({ entryPoints: ['src/main.mjs'], bundle: true, platform: 'node', target: 'node18', format: 'cjs', external: ['obsidian', 'electron'], outfile: 'dist/main.js', sourcemap: false });
for (const file of ['manifest.json', 'styles.css']) await copyFile(file, 'dist/' + file);
