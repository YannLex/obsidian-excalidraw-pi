import { Plugin, PluginSettingTab, Setting, Notice, getLanguage } from 'obsidian';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { DEFAULT_SYSTEM_PROMPT, ENGLISH_SYSTEM_PROMPT, defaultSystemPrompt } from './system-prompt.mjs';
import { translate, resolveLanguage } from './i18n.mjs';
import { ChatPanel } from './panel.mjs';

export default class ExcalidrawPiAssistant extends Plugin {
  async onload() {
    const preferred = join(homedir(), 'bin', 'pi');
    this.data = { settings: { language: 'auto', transparency: 12, piEnabled: true, piCommand: existsSync(preferred) ? preferred : 'pi', model: '', thinking: '', systemPrompt: DEFAULT_SYSTEM_PROMPT }, sessions: {} };
    const saved = await this.loadData();
    this.data.settings = { ...this.data.settings, ...saved?.settings };
    const oldDefault = DEFAULT_SYSTEM_PROMPT.replace('用户明确指定其他画布时', '此工作界面是 Obsidian Excalidraw；不要把它识别为 tldraw。用户明确指定其他画布时');
    if ([oldDefault, DEFAULT_SYSTEM_PROMPT, ENGLISH_SYSTEM_PROMPT].includes(this.data.settings.systemPrompt)) this.data.settings.systemPrompt = defaultSystemPrompt(this.language);
    this.data.sessions = saved?.sessions ?? {};
    this.panels = new Map();
    this.backgroundPanels = new Map();
    this.activityObservers = new Map();
    this.saveQueue = Promise.resolve();
    this.addSettingTab(new AssistantSettings(this.app, this));
    this.addCommand({ id: 'toggle-chat', name: this.t('切换当前画布的 Pi 绘图聊天'), callback: () => {
      this.syncPanels();
      const view = this.app.workspace.getMostRecentLeaf()?.view;
      const panel = this.panels.get(view);
      if (panel) panel.setCollapsed(!panel.collapsed);
      else new Notice(this.t('请先打开 Excalidraw 画布'));
    } });
    this.registerEvent(this.app.workspace.on('layout-change', () => this.syncPanels()));
    this.registerEvent(this.app.workspace.on('file-open', () => this.syncPanels()));
    this.registerEvent(this.app.workspace.on('active-leaf-change', () => this.syncPanels()));
    this.app.workspace.onLayoutReady(() => this.syncPanels());
  }
  get language() { return resolveLanguage(this.settings.language, getLanguage?.() ?? 'en'); }
  t(key, values) { return translate(this.language, key, values); }
  get settings() { return this.data.settings; }
  allPanels() { return new Set([...this.panels.values(), ...this.backgroundPanels.values()]); }
  persist() {
    const snapshot = JSON.parse(JSON.stringify(this.data));
    this.saveQueue = this.saveQueue.catch(() => {}).then(() => this.saveData(snapshot));
    return this.saveQueue;
  }
  syncPanels() {
    if (this.unloading) return;
    this.observeFileActivity();
    const active = this.app.workspace.getMostRecentLeaf?.()?.view;
    const byPath = new Map();
    for (const { view } of this.app.workspace.getLeavesOfType('excalidraw')) {
      if (!view.file) continue;
      const previous = byPath.get(view.file.path);
      if (!previous || view === active || (previous !== active && this.panels.has(view))) byPath.set(view.file.path, view);
    }
    const views = new Set(byPath.values());
    for (const [view, panel] of this.panels) {
      if (views.has(view) && view.file?.path === panel.path) {
        if (!panel.root.isConnected) panel.attach(view);
      } else {
        if (panel.busy || panel.importing || panel.session.pendingOutput || panel.session.unread) {
          panel.detach();
          this.backgroundPanels.set(panel.path, panel);
        } else panel.dispose();
        this.panels.delete(view);
      }
    }
    for (const view of views) {
      if (view.file && view.contentEl && !this.panels.has(view)) {
        let panel = this.backgroundPanels.get(view.file.path);
        if (panel) { this.backgroundPanels.delete(view.file.path); panel.attach(view); }
        else panel = new ChatPanel(this, view);
        this.panels.set(view, panel);
      }
    }
    for (const panel of this.panels.values()) {
      panel.acknowledge();
      panel.updateTabActivity();
      void panel.flushPendingOutput();
    }
    for (const [path, panel] of this.backgroundPanels) {
      panel.updateTabActivity();
      if (!panel.busy && !panel.importing && !panel.session.unread && !panel.session.pendingOutput) {
        panel.dispose(); this.backgroundPanels.delete(path);
      }
    }
  }
  observeFileActivity() {
    const roots = new Set(this.app.workspace.getLeavesOfType('file-explorer').map(leaf => leaf.view.containerEl).filter(Boolean));
    for (const [root, observer] of this.activityObservers) if (!roots.has(root)) {
      observer.disconnect(); this.activityObservers.delete(root);
    }
    for (const root of roots) if (!this.activityObservers.has(root)) {
      const observer = new root.ownerDocument.defaultView.MutationObserver(records => {
        if (this.unloading) return;
        const changed = records.some(record => record.type === 'attributes' || [...record.addedNodes, ...record.removedNodes].some(node => !node.classList?.contains('edpi-tab-activity')));
        if (changed) for (const panel of this.allPanels()) panel.updateTabActivity();
      });
      observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-path'] });
      this.activityObservers.set(root, observer);
    }
  }
  createEA(view) {
    const ea = view.containerEl.ownerDocument.defaultView.ExcalidrawAutomate;
    const plugin = this.app.plugins.getPlugin('obsidian-excalidraw-plugin');
    if (!ea || !plugin) throw Error(this.t('请先启用 Excalidraw 插件'));
    return new ea.constructor(plugin, view);
  }
  openSettings() {
    this.app.setting.open();
    this.app.setting.openTabById(this.manifest.id);
  }
  onunload() {
    this.unloading = true;
    for (const observer of this.activityObservers.values()) observer.disconnect();
    this.activityObservers.clear();
    for (const panel of this.panels.values()) panel.dispose();
    for (const panel of this.backgroundPanels.values()) panel.dispose();
    this.panels.clear();
    this.backgroundPanels.clear();
  }
}

class AssistantSettings extends PluginSettingTab {
  constructor(app, plugin) { super(app, plugin); this.plugin = plugin; }
  display() {
    const { containerEl, plugin } = this;
    const t = (key, values) => plugin.t(key, values);
    containerEl.empty();
    containerEl.createEl('h2', { text: t('Excalidraw Pi 绘图助手') });
    new Setting(containerEl).setName(t('语言')).setDesc(t('界面语言立即生效，不影响正在运行的 Pi 会话。')).addDropdown(dropdown => dropdown.addOption('auto', t('跟随 Obsidian')).addOption('en', 'English').addOption('zh', '简体中文').setValue(plugin.settings.language).onChange(async value => {
      const usesDefaultPrompt = [DEFAULT_SYSTEM_PROMPT, ENGLISH_SYSTEM_PROMPT].includes(plugin.settings.systemPrompt);
      plugin.settings.language = value;
      if (usesDefaultPrompt) plugin.settings.systemPrompt = defaultSystemPrompt(plugin.language);
      await plugin.persist();
      for (const panel of plugin.allPanels()) panel.updateLanguage();
      this.display();
    }));
    new Setting(containerEl).setName(t('背景透明度')).setDesc(t('只调整画布内聊天面板的背景，文字与控件保持清晰。0% 为不透明。')).addSlider(slider => slider.setLimits(0, 100, 1).setValue(plugin.settings.transparency).setDynamicTooltip().onChange(async value => {
      plugin.settings.transparency = value;
      for (const panel of plugin.allPanels()) panel.updateAppearance();
      await plugin.persist();
    }));
    containerEl.createEl('h3', { text: t('AI Agents') });
    new Setting(containerEl).setName(t('Pi')).setDesc(t('直接使用本机 Pi 及其自身配置。')).addToggle(toggle => toggle.setValue(plugin.settings.piEnabled).onChange(async value => {
      plugin.settings.piEnabled = value;
      await plugin.persist();
      for (const panel of plugin.allPanels()) panel.reconnect();
    }));
    new Setting(containerEl).setName(t('Pi 可执行文件')).setDesc(t('填写可执行文件路径或 PATH 中的命令名；不包含命令行参数。修改后点击重新连接。')).addText(text => text.setPlaceholder('pi').setValue(plugin.settings.piCommand).onChange(async value => {
      plugin.settings.piCommand = value.trim() || 'pi';
      await plugin.persist();
    }));
    new Setting(containerEl).setName(t('System prompt')).setDesc(t('追加到本地 Pi 的系统提示词。支持 {{canvasPath}} 和 {{vaultPath}}；留空禁用。修改后点击重新连接，勿在任务执行中重连。')).addTextArea(text => text.setValue(plugin.settings.systemPrompt).onChange(async value => {
      plugin.settings.systemPrompt = value;
      await plugin.persist();
    }));
    new Setting(containerEl).setName(t('默认提示词')).addButton(button => button.setButtonText(t('恢复默认')).onClick(async () => {
      plugin.settings.systemPrompt = defaultSystemPrompt(plugin.language);
      await plugin.persist();
      this.display();
    }));
    new Setting(containerEl).setName(t('连接 Pi')).setDesc(t('重新连接并刷新可用模型和 thinking levels。')).addButton(button => button.setButtonText(t('重新连接')).onClick(() => {
      for (const panel of plugin.allPanels()) panel.reconnect();
    }));
  }
}
