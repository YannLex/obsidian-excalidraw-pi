import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const id = 'excalidraw-pi-assistant';
const files = Object.fromEntries(['manifest.json', 'main.js', 'styles.css'].map(name => [name, readFileSync(new URL('./dist/' + name, import.meta.url), 'utf8')]));
const code = `(async()=>{const id=${JSON.stringify(id)},files=${JSON.stringify(files)};const dir=app.vault.configDir+'/plugins/'+id;await app.vault.adapter.mkdir(dir);for(const [name,content] of Object.entries(files))await app.vault.adapter.write(dir+'/'+name,content);await app.plugins.loadManifests();return JSON.stringify({vault:app.vault.getName(),directory:dir,version:app.plugins.manifests[id]?.version});})()`;
console.log(execFileSync('obsidian', ['eval', 'code=' + code], { encoding: 'utf8', maxBuffer: 1024 * 1024 }));
console.log(execFileSync('obsidian', ['plugin:enable', 'id=' + id], { encoding: 'utf8' }));
