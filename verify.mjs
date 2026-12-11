import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const code = `(async()=>{
 const plugin=app.plugins.plugins['excalidraw-pi-assistant'];
 if(!plugin)throw Error('Plugin is not loaded');
 const panel=[...plugin.panels.values()].find(p=>p.path===app.workspace.getActiveFile()?.path)??[...plugin.panels.values()][0];
 if(!panel)throw Error('No Excalidraw canvas is open');
 await panel.connect();
 const state=await panel.client.request('get_state');
 const stats=await panel.client.request('get_session_stats');
 const archivedResult=panel.session.previousSessions?.slice().reverse().find(s=>s.lastResult)?.lastResult;
 const result=panel.lastResult??panel.session.lastResult??archivedResult;
 if(!result)throw Error('No verified drawing exists for this canvas');
 const scene=await ExcalidrawAutomate.getSceneFromFile(panel.view.file);
 const live=panel.view.excalidrawAPI.getSceneElements().filter(e=>!e.isDeleted);
 const before=plugin.acceptance?.before;
 return JSON.stringify({
  version:plugin.manifest.version,path:panel.path,
  model:state.model?.id,modelControl:panel.model.value,thinking:state.thinkingLevel,thinkingControl:panel.thinking.value,
  context:stats.contextUsage,displayedContext:panel.usage,
  savedIds:result.ids.filter(id=>scene.elements.some(e=>e.id===id)).length,expectedIds:result.ids.length,expectedEdges:result.edges,nativeScene:!!result.scenePath,
  addedTexts:scene.elements.filter(e=>result.ids.includes(e.id)&&e.type==='text').map(e=>e.text),
  arrows:scene.elements.filter(e=>result.ids.includes(e.id)&&e.type==='arrow').map(e=>({start:!!e.startBinding,end:!!e.endBinding})),
  sceneEdges:scene.elements.filter(e=>result.ids.includes(e.id)&&['arrow','line'].includes(e.type)).length,
  acceptanceDiagram:scene.elements.filter(e=>e.type==='text'&&e.text?.startsWith('Pi 绘图验收·')).map(e=>e.text),
  edit:plugin.editAcceptance?{before:plugin.editAcceptance.before.length,after:live.length,changedIds:plugin.editAcceptance.before.filter(e=>JSON.stringify(e)!==JSON.stringify(live.find(n=>n.id===e.id))).map(e=>e.id)}:null,
  messages:panel.messages.length,nativeSession:!!panel.session.sessionFile,previousSessions:panel.session.previousSessions?.length??0,window:panel.session.window,
  hasTransparencyInChat:!!panel.root.querySelector('input[type=range]'),
  transparency:plugin.settings.transparency,panels:document.querySelectorAll('.edpi-root').length,
  original:before?{count:before.length,retained:before.filter(e=>live.some(n=>n.id===e.id)).length,changed:before.filter(e=>JSON.stringify(e)!==JSON.stringify(live.find(n=>n.id===e.id))).length}:null,
  installedFiles:await Promise.all(['main.js','manifest.json','styles.css'].map(name=>app.vault.adapter.read(plugin.manifest.dir+'/'+name)))
 });
})()`;
const raw = execFileSync('obsidian', ['eval', 'code=' + code], { encoding: 'utf8', maxBuffer: 2 * 1024 * 1024 });
const report = JSON.parse(raw.slice(raw.indexOf('=> ') + 3));
assert.equal(report.savedIds, report.expectedIds);
assert.ok(report.expectedIds >= 1);
assert.equal(report.thinking, report.thinkingControl);
assert.ok(report.modelControl.endsWith('/' + report.model));
assert.ok(report.nativeSession && (report.messages >= 2 || report.previousSessions >= 1));
assert.equal(report.hasTransparencyInChat, false);
assert.ok(report.sceneEdges >= report.expectedEdges);
if (!report.nativeScene) assert.ok(report.arrows.every(e => e.start && e.end));
assert.equal(report.context.tokens, report.displayedContext.tokens);
assert.equal(report.context.contextWindow, report.displayedContext.window);
for (const [index, name] of ['main.js', 'manifest.json', 'styles.css'].entries()) assert.equal(report.installedFiles[index], readFileSync(new URL('./dist/' + name, import.meta.url), 'utf8'));
delete report.installedFiles;
mkdirSync(new URL('./artifacts/', import.meta.url), { recursive: true });
writeFileSync(new URL('./artifacts/installed-verification.json', import.meta.url), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
