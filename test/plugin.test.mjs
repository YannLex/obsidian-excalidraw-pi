import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
const require = createRequire(import.meta.url);
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
await build({ entryPoints: [new URL('../src/main.mjs', import.meta.url).pathname], bundle: true, platform: 'node', target: 'node18', format: 'cjs', external: ['obsidian', 'electron'], outfile: new URL('../artifacts/test-plugin.cjs', import.meta.url).pathname });
const source = await readFile(new URL('../artifacts/test-plugin.cjs', import.meta.url), 'utf8');
await build({ entryPoints: [new URL('../src/panel.mjs', import.meta.url).pathname], bundle: true, platform: 'node', target: 'node18', format: 'cjs', external: ['obsidian', 'electron'], outfile: new URL('../artifacts/test-panel.cjs', import.meta.url).pathname });
const panelSource = await readFile(new URL('../artifacts/test-panel.cjs', import.meta.url), 'utf8');
class Plugin {
  constructor(app) { this.app = app; this.tabs = []; this.commands = []; }
  async loadData() { return null; }
  async saveData(data) { this.saved = data; }
  addSettingTab(tab) { this.tabs.push(tab); }
  addCommand(command) { this.commands.push(command); }
  registerEvent() {}
}
class PluginSettingTab {
  constructor(app) { this.app = app; this.containerEl = { rows: [], empty() { this.rows = []; }, createEl() {} }; }
}
class Setting {
  constructor(container) { container.rows.push(this); }
  setName(name) { this.name = name; return this; }
  setDesc() { return this; }
  add(type, callback) {
    this.control = { setValue() { return this; }, addOption() { return this; }, setLimits() { return this; }, setDynamicTooltip() { return this; }, setPlaceholder() { return this; }, setButtonText() { return this; }, onChange(cb) { this.change = cb; return this; }, onClick(cb) { this.click = cb; return this; } };
    callback(this.control);return this;
  }
  addDropdown(cb) { return this.add('dropdown', cb); }
  addToggle(cb) { return this.add('toggle', cb); }
  addSlider(cb) { return this.add('slider', cb); }
  addTextArea(cb) { return this.add('textarea', cb); }
  addText(cb) { return this.add('text', cb); }
  addButton(cb) { return this.add('button', cb); }
}
async function setup(saved = null) {
  const module = { exports: {} };
  const obsidian = { getLanguage:()=>'zh', Plugin, PluginSettingTab, Setting, Notice: class {}, setIcon() {} };
  runInNewContext(source, { module, exports: module.exports, require: s => s === 'obsidian' ? obsidian : s === 'electron' ? {clipboard:{writeText(){}}} : require(s), process, console, setTimeout, clearTimeout });
  const app = { workspace: { on() {}, onLayoutReady() {}, getLeavesOfType: () => [] } };
  const plugin = new module.exports.default(app);
  plugin.loadData = async () => saved;
  await plugin.onload();
  const tab = plugin.tabs[0];tab.display();
  let reconnects = 0;
  const view = {};
  function panel() { return { updateAppearance() {}, dispose() {}, reconnect() { if (++reconnects > 4) throw Error('重复重连：遍历了新建的面板');plugin.panels.delete(view);plugin.panels.set(view,panel()); } }; }
  plugin.panels.set(view,panel());
  return { plugin, tab, row: name => tab.containerEl.rows.find(row => row.name === name), count: () => reconnects };
}
test('settings reconnect replaces each panel once, without revisiting newly created panels', async () => {
  const s = await setup();s.row('连接 Pi').control.click();assert.equal(s.count(),1);
});
test('disabling Pi persists the setting and reconnects each panel once', async () => {
  const s = await setup();await s.row('Pi').control.change(false);assert.equal(s.count(),1);assert.equal(s.plugin.saved.settings.piEnabled,false);
});
test('transparency updates open panels and survives saved-data roundtrip', async () => {
  const s = await setup();await s.row('背景透明度').control.change(37);assert.equal(s.plugin.saved.settings.transparency,37);assert.equal(s.count(),0);s.plugin.onunload();assert.equal(s.plugin.panels.size,0);
});
test('switching files parks a running panel and reattaches the same Pi task on return',async()=>{
 const {plugin}=await setup();plugin.panels.clear();
 const original={file:{path:'a.excalidraw.md'}},returned={file:{path:'a.excalidraw.md'},contentEl:{}};
 let disposed=0,detached=0,attached=0;
 const panel={path:original.file.path,view:original,busy:true,session:{},root:{isConnected:false},
  dispose(){disposed++},detach(){detached++},attach(view){attached++;this.view=view;this.root.isConnected=true;},updateTabActivity(){},acknowledge(){},flushPendingOutput(){}};
 plugin.panels.set(original,panel);plugin.app.workspace.getLeavesOfType=()=>[];
 plugin.syncPanels();assert.equal(disposed,0);assert.equal(detached,1);assert.equal(plugin.backgroundPanels.get(panel.path),panel);
 plugin.app.workspace.getLeavesOfType=()=>[{view:returned}];plugin.syncPanels();
 assert.equal(plugin.panels.get(returned),panel);assert.equal(attached,1);assert.equal(plugin.backgroundPanels.size,0);
 plugin.onunload();assert.equal(disposed,1);
});
test('Excalidraw rebuilding its content does not restart an idle or connecting Pi',async()=>{
 const {plugin}=await setup();plugin.panels.clear();const view={file:{path:'a.excalidraw.md'}};
 let attached=0;const panel={path:view.file.path,session:{},root:{isConnected:false},attach(){attached++},dispose(){assert.fail('must not dispose a panel for the same open canvas')},acknowledge(){},updateTabActivity(){},flushPendingOutput(){}};
 plugin.panels.set(view,panel);plugin.app.workspace.getLeavesOfType=()=>[{view}];plugin.syncPanels();
 assert.equal(attached,1);assert.equal(plugin.panels.get(view),panel);
});
test('opening the same running canvas in another tab moves its UI without starting a second Pi',async()=>{
 const {plugin}=await setup();plugin.panels.clear();
 const first={file:{path:'a.excalidraw.md'},contentEl:{}},second={file:{path:first.file.path},contentEl:{}};
 let active=first,moves=0;const panel={path:first.file.path,view:first,busy:true,session:{},root:{isConnected:true},
  detach(){},attach(view){moves++;this.view=view},dispose(){assert.fail('running Pi must survive duplicate tabs')},acknowledge(){},updateTabActivity(){},flushPendingOutput(){}};
 plugin.panels.set(first,panel);plugin.app.workspace.getLeavesOfType=()=>[{view:first},{view:second}];plugin.app.workspace.getMostRecentLeaf=()=>({view:active});
 active=second;plugin.syncPanels();assert.equal(plugin.panels.get(second),panel);assert.equal(moves,1);
 plugin.syncPanels();assert.equal(moves,1);assert.equal(plugin.panels.size,1);
 active=first;plugin.syncPanels();assert.equal(plugin.panels.get(first),panel);assert.equal(moves,2);
});

function sessionPanel(result = {}) {
  const module = { exports: {} };
  const clipboardWrites=[];
  class Component { load() {} unload() { this.unloaded=true; } }
  const markdownCalls=[];
  const MarkdownRenderer={async render(app,markdown,el,path,component){markdownCalls.push({markdown,path,component});if(result.markdownRender)await result.markdownRender(markdown);el.textContent='rendered:'+markdown;}};
  runInNewContext(panelSource, { module, exports: module.exports, require: s => s === 'obsidian' ? { setIcon() {}, Component, MarkdownRenderer, getLanguage:()=>'zh' } : s === 'electron' ? {clipboard:{writeText(text){clipboardWrites.push(text)}}} : require(s), process, console, setTimeout, clearTimeout });
  const panel = Object.create(module.exports.ChatPanel.prototype);
  const old = { messages: [{ role: 'user', text: 'old conversation' }], sessionFile: 'old.jsonl', window: {x:20,y:30,width:380,height:440}, lastResult: {ids:['old-drawing']} };
  const calls = [];
  Object.assign(panel, {
    path: 'canvas', session: old, messages: old.messages, lastResult: old.lastResult,
    client: { closed: false, async request(type) { calls.push(type); return result; } },
    plugin: { settings: {piEnabled:true}, data: {sessions:{canvas:old}}, async persist() {} },
    status:{textContent:'',setAttribute(){}}, history:{replaceChildren(){}}, input:{value:'draft',focus(){}},
    setBusy() {}, updateUsage() {}, el() {}, renderConversation() {}, renderSessionList() {},
    async refreshConfiguration() { this.session.sessionFile='new.jsonl'; }, async refreshUsage() {},
  });
  return {panel,old,calls,clipboardWrites,markdownCalls};
}
test('minimized moved panels return to the canvas anchor and restore their saved window without resetting the session', () => {
  const {panel,old,calls}=sessionPanel();
  const geometry={...old.window},messages=panel.messages,client=panel.client;
  panel.root={style:{left:'700px',top:'480px',right:'auto',bottom:'auto',width:'380px',height:'440px'},classList:{remove(){}}};
  panel.chat={hidden:false};panel.restore={hidden:true};
  let restored;
  panel.applyWindow=()=>{restored={...panel.session.window};};
  panel.setCollapsed(true);
  assert.equal(panel.chat.hidden,true);assert.equal(panel.restore.hidden,false);
  for(const property of ['left','top','right','bottom','width','height'])assert.equal(panel.root.style[property],'',property+' must not retain expanded-window geometry');
  assert.deepEqual(panel.session.window,geometry);
  panel.setCollapsed(false);
  assert.equal(panel.chat.hidden,false);assert.equal(panel.restore.hidden,true);
  assert.deepEqual(restored,geometry);assert.equal(panel.messages,messages);assert.equal(panel.client,client);assert.equal(panel.input.value,'draft');assert.deepEqual(calls,[]);
});
test('a drawing returned after navigation is deferred instead of written into the other file',async()=>{
 const {panel}=sessionPanel();const other={file:{path:'other.excalidraw.md'},excalidrawAPI:{}};
 panel.view=other;panel.plugin.app={vault:{adapter:{getBasePath:()=>'/vault'}},workspace:{getLeavesOfType:()=>[{view:other}]}};
 const raw=JSON.stringify({kind:'drawing',nodes:[{id:'a',label:'Original canvas'}]});
 const snapshot={path:'canvas',elements:[]};
 assert.equal(await panel.importOutput(raw,snapshot,123),null);
 assert.equal(panel.session.pendingOutput.raw,raw);assert.equal(panel.session.pendingOutput.snapshot.path,'canvas');
});
test('new session resets Pi and chat while preserving window geometry and prior history', async () => {
  const {panel,old,calls}=sessionPanel();await panel.newSession();
  assert.deepEqual(calls,['new_session']);assert.equal(panel.messages.length,0);assert.equal(panel.session.sessionFile,'new.jsonl');
  assert.deepEqual(panel.session.window,old.window);assert.equal(panel.plugin.data.sessions.canvas,panel.session);
  assert.equal(panel.session.previousSessions.at(-1).sessionFile,'old.jsonl');assert.deepEqual(panel.session.previousSessions.at(-1).messages,old.messages);
  assert.equal(panel.lastResult,undefined);assert.equal(panel.input.value,'');
});
test('canceled native new-session operation leaves existing chat intact', async () => {
  const {panel,old}=sessionPanel({cancelled:true});await panel.newSession();assert.equal(panel.session,old);assert.equal(panel.messages,old.messages);
});
test('does not start a new session while a drawing or configuration is running', async () => {
  const {panel,calls}=sessionPanel();panel.busy=true;await panel.newSession();panel.busy=false;panel.configuring=true;await panel.newSession();assert.equal(calls.length,0);
});
test('switching history resumes the native Pi session and swaps saved transcripts without losing the active one',async()=>{
 const {panel,old,calls}=sessionPanel();const target={sessionFile:'archived.jsonl',messages:[{role:'user',text:'previous discussion'}],lastResult:{ids:['saved']}};
 old.previousSessions=[target];panel.sessionList={hidden:false};panel.renderMessage=()=>{};
 await panel.switchSession(0);
 assert.deepEqual(calls,['switch_session']);assert.equal(panel.messages,target.messages);assert.equal(panel.session.previousSessions.length,1);
 assert.equal(panel.session.previousSessions[0].sessionFile,'old.jsonl');assert.deepEqual(panel.session.previousSessions[0].messages,old.messages);
 assert.deepEqual(panel.session.window,old.window);assert.equal(panel.plugin.data.sessions.canvas,panel.session);assert.equal(panel.input.value,'');
});
test('failed or canceled history switching preserves the current native-session record',async()=>{
 const {panel,old}=sessionPanel({cancelled:true});old.previousSessions=[{sessionFile:'archive',messages:[]}];await panel.switchSession(0);assert.equal(panel.session,old);assert.equal(panel.messages,old.messages);
});
test('chat forwards ordinary user text once without selecting skills or asking for JSON',async()=>{
 const {panel}=sessionPanel();const sent=[];panel.input.value='  只回复收到\n';panel.configuring=false;panel.busy=false;
 panel.history={querySelector(){return null}};panel.renderMessage=()=>({renderText:async()=>{},text:{textContent:''},row:{classList:{add(){}}}});
 panel.plugin.app={workspace:{getLeavesOfType:()=>[{view:panel.view}]}};
 panel.view={file:{path:'canvas'},getViewType:()=> 'excalidraw',excalidrawAPI:{getSceneElements:()=>[],getAppState:()=>({selectedElementIds:{}})}};
 panel.connect=async()=>{};panel.client.prompt=async message=>{sent.push(message);return '收到'};panel.client.toolEvents=[];
 panel.importOutput=async()=>null;panel.plugin.persist=async()=>{};
 await panel.send();assert.deepEqual(sent,['  只回复收到\n']);assert.equal(panel.messages.at(-1).text,'收到');
});
test('tab activity belongs to its canvas, updates its language, and is removed when idle or disposed',()=>{
 const {panel}=sessionPanel();delete panel.setBusy;
 const container={children:[],append(el){this.children.push(el);el.parentElement=this;}};
 panel.view={file:{path:panel.path},leaf:{tabHeaderEl:{querySelector:selector=>{assert.equal(selector,'.workspace-tab-header-status-container');return container;}}},contentEl:{classList:{remove(){}}}};
 panel.el=()=>({attributes:{},setAttribute(k,v){this.attributes[k]=v},remove(){this.parentElement.children=this.parentElement.children.filter(el=>el!==this);this.parentElement=null;}});
 for(const key of ['sendButton','stopButton','model','thinking','newSessionButton','historyButton'])panel[key]={options:[]};
 panel.setBusy(true);panel.setBusy(true);
 assert.equal(container.children.length,1);
 assert.equal(panel.tabActivity.attributes['aria-label'],'Pi 正在工作…');
 panel.plugin.language='en';panel.updateTabActivity();assert.equal(panel.tabActivity.title,'Pi is working…');
 panel.setBusy(false);assert.equal(container.children.length,0);
 panel.session.unread=true;panel.updateTabActivity();
 assert.match(panel.tabActivity.className,/edpi-tab-unread/);assert.equal(panel.tabActivity.title,'Pi finished · Unread');
 panel.plugin.app={workspace:{getMostRecentLeaf:()=>({view:{}}),getLeavesOfType:type=>type==='excalidraw'?[{view:panel.view}]:[]}};panel.acknowledge();assert.equal(panel.session.unread,true);
 panel.plugin.app.workspace.getMostRecentLeaf=()=>({view:panel.view});panel.acknowledge();assert.equal(panel.session.unread,false);assert.equal(container.children.length,0);
 panel.setBusy(true);panel.root={remove(){}};panel.client.dispose=()=>{};panel.clearMessageRenders=()=>{};
 panel.dispose();assert.equal(container.children.length,0);
 panel.setBusy(true);assert.equal(container.children.length,0);
});
test('file activity reaches duplicate tabs, the filename header and file explorer while detached',()=>{
 const {panel}=sessionPanel();
 const container=()=>({children:[],append(el){this.children.push(el);el.parentElement=this;}});
 const first=container(),second=container(),heading=container(),row=container();row.getAttribute=()=>panel.path;
 const otherRow=container();otherRow.getAttribute=()=> 'other.excalidraw.md';
 const view=(tab,title)=>({file:{path:panel.path},leaf:{tabHeaderEl:{querySelector:()=>tab}},containerEl:{querySelector:()=>title}});
 panel.view=view(first,heading);
 const duplicate=view(second,null),explorer={containerEl:{querySelectorAll:()=>[row,otherRow]}};
 let visibleRows=[row,otherRow];explorer.containerEl.querySelectorAll=()=>visibleRows;
 panel.plugin.app={workspace:{getLeavesOfType:type=>type==='excalidraw'?[{view:panel.view},{view:duplicate}]:[{view:explorer}]}};
 panel.el=()=>({setAttribute(){},remove(){this.parentElement.children=this.parentElement.children.filter(e=>e!==this);this.parentElement=null;}});
 panel.busy=true;panel.updateTabActivity();
 for(const el of [first,second,heading,row])assert.equal(el.children.length,1);
 assert.equal(otherRow.children.length,0);panel.updateTabActivity();assert.equal(row.children.length,1);
 panel.detached=true;panel.view.file={path:'other.excalidraw.md'};panel.updateTabActivity();
 assert.equal(first.children.length,0);assert.equal(row.children.length,1,'file list must still show background work');
 const replacement=container();replacement.getAttribute=()=>panel.path;visibleRows=[replacement];panel.updateTabActivity();
 assert.equal(row.children.length,0);assert.equal(replacement.children.length,1,'recycled file rows must regain the badge');
 panel.busy=false;panel.session.unread=true;panel.updateTabActivity();assert.match(replacement.children[0].className,/edpi-tab-unread/);
 panel.destroyed=true;panel.updateTabActivity();for(const el of [first,second,heading,row,replacement])assert.equal(el.children.length,0);
});
test('file explorer redraws refresh badges without reacting to their own insertion',async()=>{
 const {plugin}=await setup();let callback,refreshes=0,disconnected=false;
 const root={ownerDocument:{defaultView:{MutationObserver:class{
  constructor(fn){callback=fn}observe(){}disconnect(){disconnected=true}
 }}}};
 plugin.app.workspace.getLeavesOfType=type=>type==='file-explorer'?[{view:{containerEl:root}}]:[];
 for(const p of plugin.panels.values())p.updateTabActivity=()=>refreshes++;
 plugin.observeFileActivity();plugin.observeFileActivity();assert.equal(plugin.activityObservers.size,1);
 callback([{type:'childList',addedNodes:[{classList:{contains:()=>true}}],removedNodes:[]}]);assert.equal(refreshes,0);
 callback([{type:'childList',addedNodes:[{classList:{contains:()=>false}}],removedNodes:[]}]);assert.equal(refreshes,1);
 callback([{type:'attributes'}]);assert.equal(refreshes,2);
 plugin.onunload();assert.equal(disconnected,true);assert.equal(plugin.activityObservers.size,0);
});
test('deferred results are applied only to the reopened original canvas',async()=>{
 const {panel}=sessionPanel();let elements=[],saved=0,commits=0;
 const target={file:{path:'canvas'},excalidrawAPI:{getSceneElements:()=>elements},save:async()=>{saved++}};
 const other={file:{path:'other'},excalidrawAPI:{getSceneElements:()=>[],updateScene:()=>assert.fail('must not write into the other file')}};
 const ea={setView(view){assert.equal(view,target)},setStyle(){},copyViewElementsToEAforEditing(){},addText(){return 'new'},getElements:()=>[{id:'new'}],async addElementsToView(){commits++;elements=[{id:'new'}];return true},destroy(){}};
 panel.plugin.createEA=()=>ea;
 let leaves=[{view:other}];
 panel.plugin.app={vault:{adapter:{getBasePath:()=>'/vault'}},workspace:{getLeavesOfType:()=>leaves}};
 const raw=JSON.stringify({kind:'drawing',nodes:[{id:'a',label:'Original canvas'}]});
 panel.view=other;await panel.importOutput(raw,{path:'canvas',elements:[]},123);assert.equal(commits,0);
 panel.view=target;leaves=[{view:other},{view:target}];await panel.flushPendingOutput();
 assert.equal(commits,1);assert.equal(saved,1);assert.equal(panel.session.pendingOutput,undefined);assert.equal(panel.session.lastResult.path,'canvas');
 await panel.flushPendingOutput();assert.equal(commits,1,'repeated layout changes must not import twice');
});
for(const outcome of ['success','failure','stop'])test('chat clears its busy state after '+outcome,async()=>{
 const {panel}=sessionPanel(),states=[];
 panel.setBusy=value=>{panel.busy=value;states.push(value);};
 panel.history={querySelector:()=>null};panel.connect=async()=>{};
 panel.view={file:{path:'canvas'},getViewType:()=> 'excalidraw',excalidrawAPI:{getSceneElements:()=>[],getAppState:()=>({selectedElementIds:{}})}};
 panel.renderMessage=()=>({renderText:async()=>{},row:{classList:{add(){}}}});
 panel.importOutput=async()=>null;
 panel.client.abort=async()=>{};
 panel.client.prompt=async()=>{
  assert.equal(panel.busy,true);
  if(outcome==='stop')await panel.stop();
  if(outcome==='failure')throw Error('request failed');
  return 'done';
 };
 await panel.send();assert.deepEqual(states,[true,false]);assert.equal(panel.busy,false);
});
function messageElements(panel) {
 panel.el=(tag,className='',parent,text)=>{
  const el={tag,className,textContent:text??'',children:[],events:{},attributes:{},addEventListener(name,fn){this.events[name]=fn},setAttribute(name,value){this.attributes[name]=value}};
  el.replaceChildren=(...nodes)=>{el.children=nodes;el.textContent=nodes.map(n=>n.textContent??'').join('')};
  el.insertBefore=(child,before)=>{el.children=el.children.filter(n=>n!==child);el.children.splice(el.children.indexOf(before),0,child)};
  Object.defineProperty(el,'childNodes',{get:()=>[{textContent:el.textContent}]});
  panel.doc={createElement:()=>panel.el('div')};
  parent?.children?.push(el);return el;
 };
}
test('each message exposes a copy button that copies the live message body without its receipt',async()=>{
 const {panel,clipboardWrites,markdownCalls}=sessionPanel();
 messageElements(panel);
 const rendered=panel.renderMessage({role:'assistant',text:'原始回复\n第二行',receipt:'✓ 已导入',progress:[{title:'bash',state:'done',args:'pwd',text:'/vault'}]});
 const copy=rendered.row.children.find(el=>el.className.includes('edpi-copy'));
 assert.ok(copy,'message must have its own copy control');
 assert.ok(rendered.row.children.findIndex(el=>el.className==='edpi-progress')<rendered.row.children.indexOf(rendered.text));
 await rendered.renderText('流式更新后的回复\n第二行');await copy.events.click();
 assert.deepEqual(clipboardWrites,['流式更新后的回复\n第二行']);assert.equal(copy.attributes['aria-label'],'已复制');
 assert.equal(markdownCalls.at(-1).markdown,'流式更新后的回复\n第二行');assert.equal(markdownCalls.at(-1).path,'canvas');
 panel.clearMessageRenders();assert.ok(markdownCalls.at(-1).component.unloaded);
 copy.events.pointerleave();assert.equal(copy.attributes['aria-label'],'复制消息');
});
test('new sessions apply the last manually selected model before its supported thinking level',async()=>{
 const {panel,calls}=sessionPanel();
 panel.plugin.settings.newSessionDefaults={model:'provider/model/with/slashes',thinking:'high'};
 panel.models=[{provider:'provider',id:'model/with/slashes'}];
 const requests=[];panel.client.request=async(type,data)=>{calls.push(type);requests.push([type,data]);return type==='get_available_thinking_levels'?{levels:['off','medium','high']}:{};};
 await panel.newSession();
 assert.deepEqual(calls,['new_session','set_model','get_available_thinking_levels','set_thinking_level']);
 assert.deepEqual(JSON.parse(JSON.stringify(requests[1][1])),{provider:'provider',modelId:'model/with/slashes'});assert.equal(requests[3][1].level,'high');
});
test('does not apply an unsupported default thinking level or an unavailable model',async()=>{
 const {panel,calls}=sessionPanel();panel.models=[{provider:'p',id:'m'}];
 panel.client.request=async type=>{calls.push(type);return type==='get_available_thinking_levels'?{levels:['off']}:{};};
 await panel.applyNewSessionDefaults({model:'p/m',thinking:'high'});assert.deepEqual(calls,['set_model','get_available_thinking_levels']);
 calls.length=0;await panel.applyNewSessionDefaults({model:'removed/model',thinking:'high'});assert.deepEqual(calls,[]);
});
test('manual selection persists confirmed model and thinking as new-session defaults',async()=>{
 const {panel}=sessionPanel();panel.models=[{provider:'p',id:'m'}];panel.model={value:'p/m'};panel.thinking={value:'high'};
 panel.refreshConfiguration=async()=>{panel.thinking.value='medium';};
 await panel.configure('model');assert.deepEqual(JSON.parse(JSON.stringify(panel.plugin.settings.newSessionDefaults)),{model:'p/m',thinking:'medium'});
});
test('history restoration preserves remembered defaults and does not reapply them to the old session',async()=>{
 const {panel,calls}=sessionPanel();const preferences={model:'p/latest',thinking:'high'};panel.plugin.settings.newSessionDefaults=preferences;
 panel.session.previousSessions=[{messages:[{role:'user',text:'old'}],sessionFile:'old-native.jsonl',model:'p/old',thinking:'off'}];
 await panel.switchSession(0);assert.deepEqual(calls,['switch_session']);assert.equal(panel.plugin.settings.newSessionDefaults,preferences);
});
test('custom canvas prompt persists without reconnecting an active panel',async()=>{
 const s=await setup();assert.match(s.plugin.settings.systemPrompt,/Excalidraw/);
 await s.row('System prompt').control.change('My {{canvasPath}}');assert.equal(s.plugin.saved.settings.systemPrompt,'My {{canvasPath}}');assert.equal(s.count(),0);
 await s.row('默认提示词').control.click();assert.match(s.plugin.saved.settings.systemPrompt,/Obsidian/);assert.equal(s.count(),0);
});

test('old default canvas prompt migrates while custom prompts remain unchanged',async()=>{
 const current=(await setup()).plugin.settings.systemPrompt;
 const old=current.replace('用户明确指定其他画布时', '此工作界面是 Obsidian Excalidraw；不要把它识别为 tldraw。用户明确指定其他画布时');
 assert.ok(!current.includes('tldraw'));
 assert.equal((await setup({settings:{systemPrompt:old}})).plugin.settings.systemPrompt,current);
 assert.equal((await setup({settings:{systemPrompt:'custom tldraw instructions'}})).plugin.settings.systemPrompt,'custom tldraw instructions');
});

test('late Markdown renders cannot overwrite newer text or survive history cleanup',async()=>{
 const waits=new Map();const {panel,markdownCalls}=sessionPanel({markdownRender:source=>new Promise(resolve=>waits.set(source,resolve))});messageElements(panel);
 const rendered=panel.renderMessage({role:'assistant',text:'first'});
 const latest=rendered.renderText('second');waits.get('second')();await latest;
 assert.equal(rendered.text.textContent,'rendered:second');waits.get('first')();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(rendered.text.textContent,'rendered:second');assert.equal(markdownCalls[0].component.unloaded,true);
 const pending=rendered.renderText('third');panel.clearMessageRenders();waits.get('third')();await pending;
 assert.equal(rendered.text.textContent,'rendered:second');assert.equal(markdownCalls.at(-1).component.unloaded,true);
});
test('streaming Markdown updates retain the latest source and final text cancels scheduled rendering',async()=>{
 const {panel,markdownCalls}=sessionPanel();messageElements(panel);const message={role:'assistant',text:''};const rendered=panel.renderMessage(message);
 await rendered.renderText('**partial',true);await rendered.renderText('**partial**',true);
 assert.equal(message.text,'**partial**');await new Promise(resolve=>setTimeout(resolve,100));assert.equal(markdownCalls.at(-1).markdown,'**partial**');
 await rendered.renderText('stale',true);await rendered.renderText('final');await new Promise(resolve=>setTimeout(resolve,100));assert.equal(markdownCalls.at(-1).markdown,'final');panel.clearMessageRenders();
});

test('language changes refresh UI without reconnecting Pi or replacing custom prompts',async()=>{
 const s=await setup();let refreshed=0;for(const p of s.plugin.panels.values())p.updateLanguage=()=>refreshed++;
 await s.row('System prompt').control.change('user-authored instructions');await s.row('语言').control.change('en');
 assert.equal(s.plugin.language,'en');assert.ok(s.row('Background transparency'));assert.equal(refreshed,1);assert.equal(s.count(),0);assert.equal(s.plugin.settings.systemPrompt,'user-authored instructions');
 await s.row('Default prompt').control.click();assert.match(s.plugin.settings.systemPrompt,/You are chatting/);
});
test('English renders progress and copy labels but preserves original message Markdown',async()=>{
 const {panel}=sessionPanel();panel.plugin.language='en';messageElements(panel);const message={role:'assistant',text:'**发送**',progress:[{kind:'thinking',title:'思考',state:'done',text:'原文保留'}]};
 const rendered=panel.renderMessage(message);await rendered.renderText(message.text);
 assert.equal(message.text,'**发送**');assert.equal(rendered.row.children.find(el=>el.className.includes('edpi-copy')).attributes['aria-label'],'Copy message');
 const progress=rendered.row.children.find(el=>el.className==='edpi-progress');assert.equal(progress.children[0].textContent,'Work process · 1');assert.equal(progress.children[1].children[0].textContent,'Thinking · Done');panel.clearMessageRenders();
});
