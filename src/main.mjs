import { Plugin, PluginSettingTab, Setting, Notice } from 'obsidian';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SYSTEM_PROMPT } from './system-prompt.mjs';
import { ChatPanel } from './panel.mjs';

export default class ExcalidrawPiAssistant extends Plugin {
  async onload() {
    const preferred = join(homedir(), 'bin', 'pi');
    this.data = { settings: { transparency: 12, piEnabled: true, piCommand: existsSync(preferred) ? preferred : 'pi', model: '', thinking: '', systemPrompt: DEFAULT_SYSTEM_PROMPT }, sessions: {} };
    const saved = await this.loadData();
    this.data.settings = { ...this.data.settings, ...saved?.settings };
    const oldDefault = DEFAULT_SYSTEM_PROMPT.replace('用户明确指定其他画布时', '此工作界面是 Obsidian Excalidraw；不要把它识别为 tldraw。用户明确指定其他画布时');
    if (this.data.settings.systemPrompt === oldDefault) this.data.settings.systemPrompt = DEFAULT_SYSTEM_PROMPT;
    this.data.sessions = saved?.sessions ?? {};
    this.panels = new Map();
    this.saveQueue = Promise.resolve();
    this.addSettingTab(new AssistantSettings(this.app, this));
    this.addCommand({ id: 'toggle-chat', name: '切换当前画布的 Pi 绘图聊天', callback: () => {
      this.syncPanels();
      const view = this.app.workspace.getMostRecentLeaf()?.view;
      const panel = this.panels.get(view);
      if (panel) panel.setCollapsed(!panel.collapsed);
      else new Notice('请先打开 Excalidraw 画布');
    } });
    this.registerEvent(this.app.workspace.on('layout-change', () => this.syncPanels()));
    this.registerEvent(this.app.workspace.on('file-open', () => this.syncPanels()));
    this.app.workspace.onLayoutReady(() => this.syncPanels());
  }
  get settings() { return this.data.settings; }
  persist() {
    const snapshot = JSON.parse(JSON.stringify(this.data));
    this.saveQueue = this.saveQueue.catch(() => {}).then(() => this.saveData(snapshot));
    return this.saveQueue;
  }
  syncPanels() {
    if (this.unloading) return;
    const views = new Set(this.app.workspace.getLeavesOfType('excalidraw').map(l => l.view));
    for (const [view, panel] of this.panels) {
      if (!views.has(view) || view.file?.path !== panel.path || !panel.root.isConnected) { panel.dispose(); this.panels.delete(view); }
    }
    for (const view of views) {
      if (view.file && view.contentEl && !this.panels.has(view)) {
        const panel = new ChatPanel(this, view);
        this.panels.set(view, panel);
      }
    }
  }
  createEA(view) {
    const ea = view.containerEl.ownerDocument.defaultView.ExcalidrawAutomate;
    const plugin = this.app.plugins.getPlugin('obsidian-excalidraw-plugin');
    if (!ea || !plugin) throw Error('请先启用 Excalidraw 插件');
    return new ea.constructor(plugin, view);
  }
  openSettings() {
    this.app.setting.open();
    this.app.setting.openTabById(this.manifest.id);
  }
  onunload() {
    this.unloading = true;
    for (const panel of this.panels.values()) panel.dispose();
    this.panels.clear();
  }
}

class AssistantSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl, plugin } = this;
    containerEl.empty();
    containerEl.createEl('h2', { text: 'Excalidraw Pi 绘图助手' });
    new Setting(containerEl).setName('背景透明度').setDesc('只调整画布内聊天面板的背景，文字与控件保持清晰。0% 为不透明。').addSlider(slider => slider.setLimits(0, 100, 1).setValue(plugin.settings.transparency).setDynamicTooltip().onChange(async value => {
      plugin.settings.transparency = value;
      for (const panel of plugin.panels.values()) panel.updateAppearance();
      await plugin.persist();
    }));
    containerEl.createEl('h3', { text: 'AI Agents' });
    new Setting(containerEl).setName('Pi').setDesc('直接使用本机 Pi 及其自身配置。支持 Pi 1.5+。').addToggle(toggle => toggle.setValue(plugin.settings.piEnabled).onChange(async value => {
      plugin.settings.piEnabled = value;
      await plugin.persist();
      for (const panel of [...plugin.panels.values()]) panel.reconnect();
    }));
    new Setting(containerEl).setName('Pi 可执行文件').setDesc('填写可执行文件路径或 PATH 中的命令名；不包含命令行参数。修改后点击重新连接。').addText(text => text.setPlaceholder('pi').setValue(plugin.settings.piCommand).onChange(async value => {
      plugin.settings.piCommand = value.trim() || 'pi';
      await plugin.persist();
    }));
    new Setting(containerEl).setName('System prompt').setDesc('追加到本地 Pi 的系统提示词。支持 {{canvasPath}} 和 {{vaultPath}}；留空禁用。修改后点击重新连接，勿在任务执行中重连。').addTextArea(text => text.setValue(plugin.settings.systemPrompt).onChange(async value => {
      plugin.settings.systemPrompt = value;
      await plugin.persist();
    }));
    new Setting(containerEl).setName('默认提示词').addButton(button => button.setButtonText('恢复默认').onClick(async () => {
      plugin.settings.systemPrompt = DEFAULT_SYSTEM_PROMPT;
      await plugin.persist();
      this.display();
    }));
    new Setting(containerEl).setName('连接 Pi').setDesc('重新连接并刷新可用模型和 thinking levels。').addButton(button => button.setButtonText('重新连接').onClick(() => {
      for (const panel of [...plugin.panels.values()]) panel.reconnect();
    }));
  }
}
