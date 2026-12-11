import { readFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { validateVersions, validateRelease } from './release-checks.mjs';
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const manifest = read('manifest.json');
const tag = process.env.RELEASE_TAG;
validateVersions(manifest, read('package.json'), read('package-lock.json'), tag);
for (const path of ['README.md', 'INSTALL.md', 'LICENSE', 'dist/main.js', 'dist/manifest.json', 'dist/styles.css']) if (!existsSync(path)) throw Error('Missing required file: ' + path);
if (readFileSync('manifest.json', 'utf8') !== readFileSync('dist/manifest.json', 'utf8')) throw Error('Build manifest is stale; run npm run build.');
if (readFileSync('styles.css', 'utf8').includes('!important')) throw Error('CSS must avoid !important; use selector specificity.');
if (process.argv.includes('--remote') || process.argv.includes('--published')) {
  const repo = 'YannLex/obsidian-excalidraw-pi';
  const api = path => JSON.parse(execFileSync('gh', ['api', path], { encoding: 'utf8', timeout: 30000 }));
  const root = api(`repos/${repo}/contents/manifest.json`);
  if (JSON.parse(Buffer.from(root.content, 'base64')).version !== manifest.version) throw Error('Default branch manifest does not match this release.');
  if (!process.argv.includes('--published')) {
    if (api(`repos/${repo}/commits/main`).sha !== execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()) throw Error('Release source must be the current main branch HEAD.');
    console.log('Default branch version and release source match.');
  } else {
  const release = api(`repos/${repo}/releases/tags/${manifest.version}`);
  validateRelease(manifest, release);
  for (const name of ['main.js', 'manifest.json', 'styles.css']) {
    const asset = release.assets.find(a => a.name === name);
    const response = await fetch(asset.browser_download_url, { signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw Error('Cannot download published asset: ' + name);
    const remote = Buffer.from(await response.arrayBuffer());
    const local = readFileSync('dist/' + name);
    if (!remote.equals(local)) throw Error('Published asset does not match build: ' + name);
    if (asset.digest && asset.digest !== 'sha256:' + createHash('sha256').update(local).digest('hex')) throw Error('Release checksum mismatch: ' + name);
  }
  }
}
console.log(`Release ${manifest.version}: checks passed.`);
