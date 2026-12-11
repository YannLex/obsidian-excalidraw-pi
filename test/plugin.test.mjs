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
    this.control = { setValue() { return this; }, setLimits() { return this; }, setDynamicTooltip() { return this; }, setPlaceholder() { return this; }, setButtonText() { return this; }, onChange(cb) { this.change = cb; return this; }, onClick(cb) { this.click = cb; return this; } };
    callback(this.control);return this;
  }
  addToggle(cb) { return this.add('toggle', cb); }
  addSlider(cb) { return this.add('slider', cb); }
  addText(cb) { return this.add('text', cb); }
  addButton(cb) { return this.add('button', cb); }
}
async function setup() {
  const module = { exports: {} };
  const obsidian = { Plugin, PluginSettingTab, Setting, Notice: class {}, setIcon() {} };
  runInNewContext(source, { module, exports: module.exports, require: s => s === 'obsidian' ? obsidian : s === 'electron' ? {clipboard:{writeText(){}}} : require(s), process, console, setTimeout, clearTimeout });
  const app = { workspace: { on() {}, onLayoutReady() {}, getLeavesOfType: () => [] } };
  const plugin = new module.exports.default(app);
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

function sessionPanel(result = {}) {
  const module = { exports: {} };
  const clipboardWrites=[];
  runInNewContext(panelSource, { module, exports: module.exports, require: s => s === 'obsidian' ? { setIcon() {} } : s === 'electron' ? {clipboard:{writeText(text){clipboardWrites.push(text)}}} : require(s), process, console, setTimeout, clearTimeout });
  const panel = Object.create(module.exports.ChatPanel.prototype);
  const old = { messages: [{ role: 'user', text: 'old conversation' }], sessionFile: 'old.jsonl', window: {x:20,y:30,width:380,height:440}, lastResult: {ids:['old-drawing']} };
  const calls = [];
  Object.assign(panel, {
    path: 'canvas', session: old, messages: old.messages, lastResult: old.lastResult,
    client: { closed: false, async request(type) { calls.push(type); return result; } },
    plugin: { settings: {piEnabled:true}, data: {sessions:{canvas:old}}, async persist() {} },
    status:{textContent:''}, history:{replaceChildren(){}}, input:{value:'draft',focus(){}},
    setBusy() {}, updateUsage() {}, el() {}, renderConversation() {}, renderSessionList() {},
    async refreshConfiguration() { this.session.sessionFile='new.jsonl'; }, async refreshUsage() {},
  });
  return {panel,old,calls,clipboardWrites};
}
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
 panel.history={querySelector(){return null}};panel.renderMessage=()=>({text:{textContent:''},row:{classList:{add(){}}}});
 panel.plugin.app={workspace:{getLeavesOfType:()=>[{view:panel.view}]}};
 panel.view={file:{path:'canvas'},getViewType:()=> 'excalidraw',excalidrawAPI:{getSceneElements:()=>[],getAppState:()=>({selectedElementIds:{}})}};
 panel.connect=async()=>{};panel.client.prompt=async message=>{sent.push(message);return '收到'};panel.client.toolEvents=[];
 panel.importOutput=async()=>null;panel.plugin.persist=async()=>{};
 await panel.send();assert.deepEqual(sent,['  只回复收到\n']);assert.equal(panel.messages.at(-1).text,'收到');
});
test('each message exposes a copy button that copies the live message body without its receipt',async()=>{
 const {panel,clipboardWrites}=sessionPanel();
 panel.el=(tag,className='',parent,text)=>{
  const el={tag,className,textContent:text??'',children:[],events:{},attributes:{},addEventListener(name,fn){this.events[name]=fn},setAttribute(name,value){this.attributes[name]=value}};
  parent?.children?.push(el);return el;
 };
 const rendered=panel.renderMessage({role:'assistant',text:'原始回复\n第二行',receipt:'✓ 已导入'});
 const copy=rendered.row.children.find(el=>el.className.includes('edpi-copy'));
 assert.ok(copy,'message must have its own copy control');
 rendered.text.textContent='流式更新后的回复\n第二行';await copy.events.click();
 assert.deepEqual(clipboardWrites,['流式更新后的回复\n第二行']);assert.equal(copy.attributes['aria-label'],'已复制');
 copy.events.pointerleave();assert.equal(copy.attributes['aria-label'],'复制消息');
});
