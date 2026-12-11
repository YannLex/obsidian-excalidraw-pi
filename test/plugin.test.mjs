import { test } from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { runInNewContext } from 'node:vm';
const require = createRequire(import.meta.url);
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
await build({ entryPoints: [new URL('../src/main.mjs', import.meta.url).pathname], bundle: true, platform: 'node', target: 'node18', format: 'cjs', external: ['obsidian'], outfile: new URL('../artifacts/test-plugin.cjs', import.meta.url).pathname });
const source = await readFile(new URL('../artifacts/test-plugin.cjs', import.meta.url), 'utf8');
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
  runInNewContext(source, { module, exports: module.exports, require: s => s === 'obsidian' ? obsidian : require(s), process, console, setTimeout, clearTimeout });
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
