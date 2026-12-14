import { setIcon, MarkdownRenderer, Component } from 'obsidian';
import { clipboard } from 'electron';
import { dirname, relative, resolve, isAbsolute } from 'node:path';
import { existsSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { canvasSystemPrompt } from './system-prompt.mjs';
import { updateProgress, finishProgress } from './progress.mjs';
import { PiClient } from './pi-client.mjs';
import { parsePlan, contextUsage } from './plan.mjs';
import { captureCanvas, applyPlan } from './canvas.mjs';
import { translate } from './i18n.mjs';
import { fitWindow, resizeWindow } from './window-geometry.mjs';
import { loadScene } from './scene.mjs';
import { drawingPaths } from './native-output.mjs';

export class ChatPanel {
  constructor(plugin, view) {
    this.plugin = plugin;
    this.view = view;
    this.path = view.file.path;
    this.doc = view.contentEl.ownerDocument;
    this.session = plugin.data.sessions[this.path] ?? { messages: [] };
    plugin.data.sessions[this.path] = this.session;
    this.messages = this.session.messages;
    this.collapsed = false;
    this.root = this.el('div', 'edpi-root');
    this.localize(this.root, 'Excalidraw Pi 绘图助手', 'aria-label');
    this.root.addEventListener('keydown', event => event.stopPropagation());
    this.root.addEventListener('pointerdown', event => event.stopPropagation());
    view.contentEl.classList.add('edpi-host');
    view.contentEl.append(this.root);
    this.restore = this.button(this.root, '✦ 绘图 · Pi', () => this.setCollapsed(false), 'edpi-restore');
    this.restore.hidden = true;
    this.chat = this.el('section', 'edpi-chat', this.root);
    this.localize(this.chat, 'Pi 绘图聊天', 'aria-label');
    const head = this.el('div', 'edpi-head', this.chat);
    this.el('span', 'edpi-accent', head, '✦');
    this.ui('strong', '', head, '绘图助手');
    this.el('span', 'edpi-agent', head, 'Pi');
    this.newSessionButton = this.iconButton(head, 'plus', '新会话', () => this.newSession());
    this.historyButton = this.iconButton(head, 'history', '历史会话', () => this.toggleSessionList());
    this.historyButton.setAttribute('aria-expanded', 'false');
    this.iconButton(head, 'settings-2', '打开插件设置', () => plugin.openSettings());
    this.iconButton(head, 'minus', '收起聊天', () => this.setCollapsed(true));
    this.localize(head, '拖动标题栏移动窗口', 'title');
    head.addEventListener('pointerdown', event => {
      if (!event.target.closest('button, input, select, textarea')) this.startGesture(event, 'move');
    });
    this.ui('div', 'edpi-target', this.chat, '当前画布 · {name}', { name: view.file.basename });
    this.sessionList = this.el('div', 'edpi-session-list', this.chat);
    this.localize(this.sessionList, '当前画布的历史会话', 'aria-label');
    this.sessionList.hidden = true;
    this.history = this.el('div', 'edpi-messages', this.chat);
    this.localize(this.history, '聊天记录', 'aria-label');
    this.history.setAttribute('role', 'log');
    this.renderConversation();
    const composer = this.el('div', 'edpi-composer', this.chat);
    this.input = this.el('textarea', '', composer);
    this.localize(this.input, '描述要画或调整的内容…', 'placeholder');
    this.localize(this.input, '绘图聊天输入', 'aria-label');
    this.input.value = this.session.draft ?? '';
    this.input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); this.send(); }
    });
    const actions = this.el('div', 'edpi-actions', composer);
    this.status = this.ui('span', 'edpi-status', actions, '正在连接 Pi…');
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.sendButton = this.button(actions, '发送', () => this.send(), 'edpi-send');
    this.stopButton = this.button(actions, '停止', () => this.stop(), 'edpi-stop');
    this.stopButton.hidden = true;
    const meta = this.el('div', 'edpi-meta', this.chat);
    this.model = this.el('select', 'edpi-model', meta);
    this.localize(this.model, '当前 Pi 模型', 'aria-label');
    this.localize(this.el('option', '', this.model), '加载模型…');
    this.model.addEventListener('change', () => this.configure('model'));
    this.thinking = this.el('select', 'edpi-thinking', meta);
    this.localize(this.thinking, 'Thinking level', 'aria-label');
    this.localize(this.el('option', '', this.thinking), 'Thinking…');
    this.thinking.addEventListener('change', () => this.configure('thinking'));
    this.usageButton = this.button(meta, '', () => { this.usageDetails.hidden = !this.usageDetails.hidden; this.usageButton.setAttribute('aria-expanded', String(!this.usageDetails.hidden)); }, 'edpi-usage');
    this.usageButton.setAttribute('aria-expanded', 'false');
    this.ring = this.el('span', 'edpi-ring', this.usageButton);
    this.ringText = this.el('span', '', this.ring, '—');
    const usageLabel = this.el('span', 'edpi-usage-label', this.usageButton);
    this.usageCount = this.ui('span', '', usageLabel, '待更新');
    this.ui('span', 'edpi-muted', usageLabel, 'Context');
    this.usageDetails = this.el('div', 'edpi-context-detail', this.chat);
    this.usageDetails.hidden = true;
    for (const [direction, label] of Object.entries({ n: '上', e: '右', s: '下', w: '左', nw: '左上', ne: '右上', sw: '左下', se: '右下' })) {
      const resize = this.button(this.chat, '', () => {}, 'edpi-resize edpi-resize-' + direction);
      this.localize(resize, '调整聊天窗口大小 · {direction}', 'aria-label', { direction: label });
      this.localize(resize, '拖动以调整窗口大小', 'title');
      if (direction === 'se') setIcon(resize, 'grip');
      resize.addEventListener('pointerdown', event => this.startGesture(event, direction));
    }
    this.windowObserver = new this.doc.defaultView.ResizeObserver(() => { if (!this.gestureCleanup) this.applyWindow(); });
    this.windowObserver.observe(view.contentEl);
    this.applyWindow();
    this.updateUsage(null);
    this.updateAppearance();
    this.setBusy(false);
    this.connect().catch(error => this.connectionError(error));
  }
  t(key, values) { return translate(this.plugin.language ?? 'zh', key, values); }
  localize(element, key, slot = 'text', values = {}) {
    this.uiEntries ??= new WeakMap();
    const entries = this.uiEntries.get(element) ?? {};
    entries[slot] = { key, values };
    this.uiEntries.set(element, entries);
    element.setAttribute('data-edpi-' + slot, '');
    const displayValues = Object.fromEntries(Object.entries(values).map(([name, value]) => [name, ['direction', 'running', 'title', 'state'].includes(name) ? this.t(String(value)) : value]));
    const value = this.t(key, displayValues);
    if (slot === 'text') element.textContent = value;
    else if (slot === 'aria-label') element.setAttribute(slot, value);
    else element[slot] = value;
    return element;
  }
  ui(tag, className, parent, key, values) { return this.localize(this.el(tag, className, parent), key, 'text', values); }
  setStatus(key, values) { this.localize(this.status, key, 'text', values); }
  updateLanguage() {
    for (const slot of ['text', 'title', 'aria-label', 'placeholder']) {
      const attribute = 'data-edpi-' + slot;
      const nodes = [...this.root.querySelectorAll('[' + attribute + ']')];
      if (this.root.hasAttribute(attribute)) nodes.push(this.root);
      for (const node of nodes) {
        const entry = this.uiEntries?.get(node)?.[slot];
        if (entry) this.localize(node, entry.key, slot, entry.values);
      }
    }
    this.updateUsage(this.usage);
    this.updateTabActivity();
  }
  el(tag, className = '', parent, text) {
    const element = this.doc.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    parent?.append(element);
    return element;
  }
  button(parent, text, action, className) {
    const button = this.el('button', className, parent);
    if (text) this.localize(button, text);
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }
  iconButton(parent, icon, label, action) {
    const button = this.button(parent, '', action, 'edpi-icon');
    this.localize(button, label, 'aria-label');
    this.localize(button, label, 'title');
    setIcon(button, icon);
    return button;
  }
  option(select, value, label) {
    const option = this.el('option', '', select, label);
    option.value = value;
  }
  setCollapsed(value) {
    this.collapsed = value;
    this.chat.hidden = value;
    this.restore.hidden = !value;
    if (value) {
      Object.assign(this.root.style, { left: '', top: '', right: '', bottom: '', width: '', height: '' });
      this.root.classList.remove('edpi-sized');
    } else this.applyWindow();
    if (!value) { this.input.focus(); this.history.scrollTop = this.history.scrollHeight; }
  }
  applyWindow() {
    if (this.destroyed || this.collapsed || !this.session.window) return;
    const host = this.view.contentEl.getBoundingClientRect();
    if (!host.width || !host.height) return;
    const geometry = fitWindow(this.session.window, host);
    this.session.window = geometry;
    Object.assign(this.root.style, { left: geometry.x + 'px', top: geometry.y + 'px', right: 'auto', bottom: 'auto', width: geometry.width + 'px', height: geometry.height + 'px' });
    this.root.classList.add('edpi-sized');
  }
  startGesture(event, mode) {
    if (event.button !== 0 || this.gestureCleanup) return;
    event.preventDefault();
    event.stopPropagation();
    const host = this.view.contentEl.getBoundingClientRect(), rect = this.root.getBoundingClientRect();
    const start = { x: rect.left - host.left, y: rect.top - host.top, width: rect.width, height: rect.height };
    const pointer = event.pointerId, startX = event.clientX, startY = event.clientY;
    const move = e => {
      if (e.pointerId !== pointer) return;
      e.preventDefault();
      e.stopPropagation();
      const bounds = this.view.contentEl.getBoundingClientRect();
      const dx = e.clientX - startX, dy = e.clientY - startY;
      this.session.window = mode === 'move' ? fitWindow({ ...start, x: start.x + dx, y: start.y + dy }, bounds) : resizeWindow(start, mode, dx, dy, bounds);
      this.applyWindow();
    };
    const finish = e => {
      if (e && e.type !== 'blur' && e.pointerId !== pointer) return;
      e?.stopPropagation();
      this.gestureCleanup();
      this.plugin.persist().catch(error => this.connectionError(error));
    };
    this.gestureCleanup = () => {
      this.doc.removeEventListener('pointermove', move, true);
      this.doc.removeEventListener('pointerup', finish, true);
      this.doc.removeEventListener('pointercancel', finish, true);
      this.doc.defaultView.removeEventListener('blur', finish);
      this.root.classList.remove('edpi-moving');
      this.gestureCleanup = null;
    };
    this.root.classList.add('edpi-moving');
    this.doc.addEventListener('pointermove', move, true);
    this.doc.addEventListener('pointerup', finish, true);
    this.doc.addEventListener('pointercancel', finish, true);
    this.doc.defaultView.addEventListener('blur', finish);
  }
  updateAppearance() {
    const opacity = 100 - Math.min(100, Math.max(0, Number(this.plugin.settings.transparency) || 0));
    this.root.style.setProperty('--edpi-opacity', opacity + '%');
  }
  setBusy(value) {
    this.busy = value;
    this.updateTabActivity();
    this.sendButton.hidden = value;
    this.stopButton.hidden = !value;
    this.sendButton.disabled = !this.client || this.client.closed || !this.plugin.settings.piEnabled || this.configuring;
    this.model.disabled = value || this.configuring || !this.client || this.client.closed;
    this.thinking.disabled = this.model.disabled || this.thinking.options.length <= 1;
    this.newSessionButton.disabled = value || this.configuring || !this.client || this.client.closed || !this.plugin.settings.piEnabled;
    this.historyButton.disabled = value || this.configuring || !this.client || this.client.closed;
  }
  updateTabActivity() {
    this.activityIcons ??= new Map();
    const containers = new Set(), workspace = this.plugin.app?.workspace;
    if ((this.busy || this.session.unread) && !this.destroyed) {
      const views = workspace?.getLeavesOfType('excalidraw').map(leaf => leaf.view) ?? [this.view];
      for (const view of views) if (view.file?.path === this.path) {
        const tab = view.leaf?.tabHeaderEl?.querySelector('.workspace-tab-header-status-container');
        const heading = view.containerEl?.querySelector('.view-header-title-container');
        if (tab) containers.add(tab);
        if (heading) containers.add(heading);
      }
      for (const { view } of workspace?.getLeavesOfType('file-explorer') ?? []) {
        for (const row of view.containerEl?.querySelectorAll('.nav-file-title[data-path]') ?? []) {
          if (row.getAttribute('data-path') === this.path) containers.add(row);
        }
      }
    }
    for (const [container, icon] of this.activityIcons) if (!containers.has(container)) {
      icon.remove(); this.activityIcons.delete(container);
    }
    const label = this.busy ? 'Pi 正在工作…' : 'Pi 已完成 · 尚未查看';
    for (const container of containers) {
      let icon = this.activityIcons.get(container);
      if (!icon) { icon = this.el('span', '', container); this.activityIcons.set(container, icon); }
      icon.className = this.busy ? 'edpi-tab-activity' : 'edpi-tab-activity edpi-tab-unread';
      if (icon.parentElement !== container) container.append(icon);
      icon.setAttribute('role', 'img');
      this.localize(icon, label, 'aria-label');
      this.localize(icon, label, 'title');
    }
    const current = this.view.leaf?.tabHeaderEl?.querySelector('.workspace-tab-header-status-container');
    this.tabActivity = this.activityIcons.get(current) ?? null;
  }
  isViewed() {
    return !this.detached && this.view.file?.path === this.path && this.plugin.app?.workspace.getMostRecentLeaf?.()?.view === this.view;
  }
  acknowledge() {
    if (!this.busy && this.session.unread && this.isViewed()) {
      this.session.unread = false;
      this.updateTabActivity();
      void this.plugin.persist();
    }
  }
  detach() {
    this.session.draft = this.input.value;
    this.detached = true;
    this.gestureCleanup?.();
    this.windowObserver?.disconnect();
    this.root.remove();
    this.view.contentEl.classList.remove('edpi-host');
    this.updateTabActivity();
  }
  attach(view) {
    this.view = view;
    this.doc = view.contentEl.ownerDocument;
    this.detached = false;
    view.contentEl.classList.add('edpi-host');
    view.contentEl.append(this.root);
    this.windowObserver?.observe(view.contentEl);
    this.applyWindow();
    this.updateTabActivity();
  }
  sessionRecord() {
    return { messages: this.messages, sessionFile: this.session.sessionFile, lastResult: this.session.lastResult, draft: this.input.value, model: this.session.model, thinking: this.session.thinking };
  }
  renderConversation() {
    if (this.sessionList) this.sessionList.hidden = true;
    this.historyButton?.setAttribute('aria-expanded', 'false');
    this.history.hidden = false;
    this.clearMessageRenders();
    this.history.replaceChildren();
    for (const message of this.messages) this.renderMessage(message);
    if (!this.messages.length) this.ui('p', 'edpi-welcome', this.history, '直接与本机 Pi 对话。它生成的绘图文件会连接到当前画布。');
  }
  toggleSessionList() {
    if (!this.sessionList.hidden) { this.renderConversation(); return; }
    this.renderSessionList();
    this.history.hidden = true;
    this.sessionList.hidden = false;
    this.historyButton.setAttribute('aria-expanded', 'true');
  }
  renderSessionList() {
    this.sessionList.replaceChildren();
    this.ui('strong', 'edpi-session-heading', this.sessionList, '历史会话');
    const row = (record, index, current = false) => {
      const title = record.messages?.find(m => m.role === 'user')?.text.replace(/\s+/g, ' ').slice(0, 90) || this.t('新会话');
      const button = this.button(this.sessionList, '', () => current ? this.renderConversation() : this.switchSession(index), 'edpi-session-row');
      if (record.messages?.some(m => m.role === 'user')) this.el('span', 'edpi-session-title', button, title);
      else this.ui('span', 'edpi-session-title', button, '新会话');
      this.ui('span', 'edpi-muted', button, current ? '当前 · {count} 条消息' : '{count} 条消息', { count: record.messages?.length ?? 0 });
      button.title = title;
      if (current) button.setAttribute('aria-current', 'true');
    };
    row(this.session, -1, true);
    const archives = this.session.previousSessions ?? [];
    for (let i = archives.length - 1; i >= 0; i--) row(archives[i], i);
    if (!archives.length) this.ui('p', 'edpi-muted', this.sessionList, '暂无历史会话。点击「＋」开始新的会话。');
  }
  async switchSession(index) {
    if (this.busy || this.importing || this.session.pendingOutput || this.configuring || this.destroyed || !this.client || this.client.closed) return;
    const archives = this.session.previousSessions ?? [], target = archives[index];
    if (!target) return;
    this.configuring = true;
    this.setBusy(false);
    this.setStatus('正在恢复历史会话…');
    try {
      const result = !target.messages?.length && !existsSync(target.sessionFile ?? '') ? await this.client.request('new_session') : await this.client.request('switch_session', { sessionPath: target.sessionFile });
      if (result?.cancelled) throw Error('Pi 取消了会话切换');
      if (this.destroyed) return;
      this.session = { ...target, window: this.session.window, previousSessions: [...archives.filter((_, i) => i !== index), this.sessionRecord()] };
      this.plugin.data.sessions[this.path] = this.session;
      this.messages = this.session.messages ?? [];
      this.lastResult = this.session.lastResult;
      this.input.value = this.session.draft ?? '';
      this.renderConversation();
      await this.refreshConfiguration();
      await this.refreshUsage();
      await this.plugin.persist();
      this.setStatus('历史会话已恢复');
    } catch (error) {
      if (!this.destroyed) this.setStatus('会话切换失败：{error}', { error: this.t(error.message) });
    } finally {
      this.configuring = false;
      if (!this.destroyed) this.setBusy(false);
    }
  }
  async newSession() {
    if (this.busy || this.importing || this.session.pendingOutput || this.configuring || this.destroyed || !this.client || this.client.closed || !this.plugin.settings.piEnabled) return;
    this.configuring = true;
    this.setBusy(false);
    this.setStatus('正在创建新会话…');
    try {
      const preferences = this.plugin.settings.newSessionDefaults ?? { model: this.model?.value, thinking: this.thinking?.value };
      const result = await this.client.request('new_session');
      if (result?.cancelled) throw Error('Pi 取消了新会话操作');
      if (this.destroyed) return;
      const previous = this.session;
      this.session = { messages: [], window: previous.window, previousSessions: [...(previous.previousSessions ?? []), this.sessionRecord()] };
      this.plugin.data.sessions[this.path] = this.session;
      this.messages = this.session.messages;
      this.lastResult = undefined;
      this.renderConversation();
      this.input.value = '';
      this.updateUsage(null);
      await this.applyNewSessionDefaults(preferences);
      await this.refreshConfiguration();
      await this.refreshUsage();
      await this.plugin.persist();
      this.setStatus('新会话已就绪');
      this.input.focus();
    } catch (error) {
      if (!this.destroyed) this.setStatus('新会话创建失败：{error}', { error: this.t(error.message) });
    } finally {
      this.configuring = false;
      if (!this.destroyed) this.setBusy(false);
    }
  }
  async applyNewSessionDefaults(preferences, client = this.client) {
    const model = this.models?.find(m => m.provider + '/' + m.id === preferences?.model);
    if (!model) return;
    await client.request('set_model', { provider: model.provider, modelId: model.id });
    const supported = await client.request('get_available_thinking_levels');
    if (supported.levels?.includes(preferences.thinking)) await client.request('set_thinking_level', { level: preferences.thinking });
  }
  async connect() {
    if (this.connecting) return this.connecting;
    if (!this.plugin.settings.piEnabled) { this.setStatus('请在插件设置中启用 Pi'); return; }
    if (this.client && !this.client.closed) return;
    this.configuring = true;
    const task = (async () => {
      const base = this.plugin.app.vault.adapter.getBasePath();
      const sessionFile = this.session.sessionFile && existsSync(this.session.sessionFile) ? this.session.sessionFile : undefined;
      const client = new PiClient({ command: this.plugin.settings.piCommand, translate: (key, values) => this.t(key, values), cwd: base, sessionFile, systemPrompt: canvasSystemPrompt(this.plugin.settings.systemPrompt, this.path, base), onTool: tool => { if (!this.destroyed) this.setStatus('Pi 正在执行 {tool}…', { tool: tool.name }); } });
      this.client = client;
      client.start();
      const [state, catalog] = await Promise.all([client.request('get_state'), client.request('get_available_models')]);
      if (this.destroyed || this.client !== client) return;
      this.models = catalog.models ?? [];
      this.model.replaceChildren();
      for (const m of this.models) this.option(this.model, m.provider + '/' + m.id, m.name ?? m.id);
      if (state.model) this.model.value = state.model.provider + '/' + state.model.id;
      if (!sessionFile) await this.applyNewSessionDefaults(this.plugin.settings.newSessionDefaults, client);
      await this.refreshConfiguration(client);
      await this.refreshUsage(client);
      if (this.destroyed || this.client !== client) return;
      this.setStatus('Pi 已就绪');
    })();
    this.connecting = task;
    try { await task; }
    catch (error) { this.client?.dispose(); throw error; }
    finally { this.connecting = null; this.configuring = false; if (!this.destroyed) this.setBusy(!!this.busy); }
  }
  async refreshConfiguration(client = this.client) {
    const [state, supported] = await Promise.all([client.request('get_state'), client.request('get_available_thinking_levels')]);
    if (this.destroyed || this.client !== client) return;
    if (state.model) this.model.value = state.model.provider + '/' + state.model.id;
    this.model.title = this.model.value;
    this.thinking.replaceChildren();
    for (const level of supported.levels ?? ['off']) this.option(this.thinking, level, level);
    this.thinking.value = state.thinkingLevel ?? 'off';
    this.thinking.title = 'Thinking level · ' + this.thinking.value;
    if (state.sessionFile) this.session.sessionFile = state.sessionFile;
    this.session.model = this.model.value;
    this.session.thinking = this.thinking.value;
    await this.plugin.persist();
  }
  async configure(kind) {
    if (this.busy || this.configuring || !this.client || this.client.closed) return;
    this.configuring = true;
    this.setBusy(false);
    try {
      if (kind === 'model') {
        const m = this.models.find(m => m.provider + '/' + m.id === this.model.value);
        if (!m) throw Error('请选择有效模型');
        await this.client.request('set_model', { provider: m.provider, modelId: m.id });
      } else await this.client.request('set_thinking_level', { level: this.thinking.value });
      await this.refreshConfiguration();
      await this.refreshUsage();
      this.plugin.settings.newSessionDefaults = { model: this.model.value, thinking: this.thinking.value };
      await this.plugin.persist();
      this.setStatus('Pi 已就绪');
    } catch (error) {
      this.connectionError(error);
      await this.refreshConfiguration().catch(() => {});
    } finally { this.configuring = false; this.setBusy(false); }
  }
  async refreshUsage(client = this.client) {
    try {
      const stats = await client.request('get_session_stats');
      if (!this.destroyed && this.client === client) this.updateUsage(contextUsage(stats));
    } catch { if (!this.destroyed) this.updateUsage(null); }
  }
  updateUsage(usage) {
    this.usage = usage;
    const percent = usage?.percent;
    this.ring.style.setProperty('--edpi-context-used', (percent ?? 0) + '%');
    this.ringText.textContent = percent === null || percent === undefined ? '—' : Math.round(percent) + '%';
    const compact = n => n >= 1000 ? (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k' : String(n);
    this.usageCount.textContent = usage ? `${usage.tokens === null ? this.t('待更新') : compact(usage.tokens)} / ${compact(usage.window)}` : this.t('待更新');
    const description = usage ? this.t('Pi 当前上下文：{tokens} / {window} tokens。', { tokens: usage.tokens === null ? this.t('待更新') : usage.tokens.toLocaleString(this.plugin.language), window: usage.window.toLocaleString(this.plugin.language) }) : this.t('当前上下文用量暂不可用，首条回复后更新。');
    this.usageButton.setAttribute('aria-label', description);
    this.usageButton.title = description;
    this.usageDetails.textContent = description;
  }
  clearMessageRenders() {
    for (const cleanup of this.messageCleanups ?? []) cleanup();
    this.messageCleanups?.clear();
  }
  renderMessage(message) {
    const row = this.el('div', 'edpi-message edpi-' + message.role, this.history);
    const text = this.el('div', 'edpi-message-text markdown-rendered', row, message.text);
    let component, timer, revision = 0, disposed = false;
    const pending = new Set();
    const renderText = async (value, streaming = false) => {
      message.text = value;
      const current = ++revision;
      if (disposed) return;
      if (streaming) {
        if (!timer) timer = setTimeout(() => { timer = null; void renderText(message.text); }, 80);
        return;
      }
      clearTimeout(timer);
      timer = null;
      const next = new Component();
      next.load();
      pending.add(next);
      const container = this.doc.createElement('div');
      try {
        await MarkdownRenderer.render(this.plugin.app, value, container, this.path, next);
        if (disposed || current !== revision) { next.unload(); return; }
        component?.unload();
        component = next;
        text.replaceChildren(...container.childNodes);
      } catch {
        next.unload();
        if (!disposed && current === revision) { component?.unload(); component = null; text.textContent = value; }
      } finally { pending.delete(next); }
    };
    this.messageCleanups ??= new Set();
    this.messageCleanups.add(() => {
      disposed = true;
      ++revision;
      clearTimeout(timer);
      component?.unload();
      for (const active of pending) active.unload();
    });
    void renderText(message.text ?? '');
    const copy = this.button(row, '', async () => {
      try {
        await clipboard.writeText(message.text ?? '');
        setIcon(copy, 'check');
        this.localize(copy, '已复制', 'aria-label');
        this.localize(copy, '已复制', 'title');
      } catch {
        this.localize(copy, '复制失败，请重试', 'aria-label');
        this.localize(copy, '复制失败，请重试', 'title');
      }
    }, 'edpi-icon edpi-copy');
    const resetCopy = () => {
      setIcon(copy, 'copy');
      this.localize(copy, '复制消息', 'aria-label');
      this.localize(copy, '复制消息', 'title');
    };
    resetCopy();
    copy.addEventListener('pointerleave', resetCopy);
    copy.addEventListener('blur', resetCopy);
    if (message.receipt) this.ui('div', 'edpi-receipt', row, message.receiptKey ?? message.receipt, message.receiptValues);
    this.history.scrollTop = this.history.scrollHeight;
    let progress, summary;
    const nodes = new Map();
    const renderProgress = (running = false) => {
      if (!message.progress?.length) return;
      if (!progress) {
        progress = this.el('details', 'edpi-progress', row);
        row.insertBefore(progress, text);
        summary = this.el('summary', '', progress);
        progress.open = running;
      }
      this.localize(summary, '工作过程 · {count} 项{running}', 'text', { count: message.progress.length, running: running ? ' · 执行中' : '' });
      for (const step of message.progress) {
        let node = nodes.get(step);
        if (!node) {
          const detail = this.el('details', 'edpi-step', progress);
          node = { title: this.el('summary', '', detail), body: this.el('pre', '', detail) };
          nodes.set(step, node);
        }
        const state = { running: '进行中', done: '完成', error: '失败', interrupted: '已中断' }[step.state];
        this.localize(node.title, '{title} · {state}', 'text', { title: step.title, state });
        node.body.textContent = [step.args, step.text].filter(Boolean).join('\n\n');
      }
    };
    renderProgress();
    return { row, text, renderText, renderProgress };
  }
  async send() {
    const message = this.input.value;
    if (!message.trim() || this.busy || this.session.pendingOutput || this.importing || this.destroyed || this.configuring || !this.plugin.settings.piEnabled) return;
    this.cancelled = false;
    this.session.unread = false;
    this.setBusy(true);
    let answer, rendered;
    try {
      const snapshot = captureCanvas(this.view);
      const startedAt = Date.now();
      await this.connect();
      if (this.destroyed || this.cancelled) throw Error('已取消');
      this.input.value = '';
      this.history.querySelector('.edpi-welcome')?.remove();
      this.messages.push({ role: 'user', text: message });
      this.renderMessage(this.messages.at(-1));
      answer = { role: 'assistant', text: '', progress: [] };
      this.messages.push(answer);
      rendered = this.renderMessage(answer);
      this.setStatus('Pi 正在思考…');
      let streamed = '';
      const raw = await this.client.prompt(message, delta => {
        if (!this.destroyed) { streamed += delta; rendered.renderText(streamed, true); this.history.scrollTop = this.history.scrollHeight; }
      }, event => {
        if (this.destroyed) return;
        updateProgress(answer.progress, event);
        rendered.renderProgress?.(true);
      });
      if (this.destroyed || this.cancelled) throw Error('已取消');
      answer.text = raw;
      await rendered.renderText(raw);
      this.setStatus('Pi 已回复');
      let result;
      try { result = await this.importOutput(raw, snapshot, startedAt); }
      catch (error) { this.setStatus('Pi 已回复 · 图形导入失败：{error}', { error: this.t(error.message) }); }
      if (result) {
        this.recordResult(result, answer);
        this.ui('div', 'edpi-receipt', rendered.row, answer.receiptKey, answer.receiptValues);
        this.setStatus('绘制完成');
      }
      this.session.unread = !this.isViewed();
    } catch (error) {
      if (this.destroyed) return;
      const text = this.cancelled ? this.t('已取消。') : this.t('Pi 请求失败：{error}', { error: this.t(error.message) });
      if (answer?.progress) finishProgress(answer.progress, true);
      this.setStatus(this.cancelled ? '已停止' : '请求失败');
      if (rendered) { answer.text = text; await rendered.renderText(text); rendered.row.classList.add('edpi-error'); }
      else { answer = { role: 'assistant', text }; this.renderMessage(answer); }
    } finally {
      if (!this.destroyed) {
        if (answer?.progress) { finishProgress(answer.progress); rendered?.renderProgress?.(); }
        if (answer && !this.messages.includes(answer)) this.messages.push(answer);
        this.session.messages = this.messages = this.messages.slice(-60);
        try {
          await this.plugin.persist();
          if (this.client && !this.client.closed) { await this.refreshConfiguration().catch(() => {}); await this.refreshUsage(); }
        } finally {
          this.setBusy(false);
          this.history.scrollTop = this.history.scrollHeight;
          this.plugin.syncPanels?.();
        }
      }
    }
  }
  async importOutput(raw, snapshot, startedAt) {
    const app = this.plugin.app, base = app.vault.adapter.getBasePath();
    const view = app.workspace.getLeavesOfType('excalidraw').map(leaf => leaf.view).find(view => view.file?.path === snapshot.path && view.excalidrawAPI);
    const defer = () => {
      this.session.pendingOutput = { raw, snapshot, startedAt };
      this.setStatus('Pi 已回复 · 返回原画布后导入');
      return null;
    };
    let structured;
    try { structured = parsePlan(raw, snapshot.elements); } catch { /* Native Pi replies need no output schema. */ }
    if (structured && structured.kind !== 'clarification') {
      if (!view) return defer();
      if (structured.scenePath) structured.scenePath = resolve(base, structured.scenePath);
      const plan = await loadScene(structured, structured.scenePath ? dirname(structured.scenePath) : base);
      return applyPlan({ app, view, snapshot, plan, createEA: view => this.plugin.createEA(view) });
    }
    for (const path of drawingPaths(raw, this.client.toolEvents, base)) {
      let info;
      try { info = await stat(path); } catch { continue; }
      if (!info.isFile() || info.mtimeMs < startedAt) continue;
      if (this.destroyed || this.cancelled) throw Error('已取消');
      let plan;
      const rel = relative(base, path);
      if (path.endsWith('.excalidraw.md')) {
        const file = !rel.startsWith('..') && !isAbsolute(rel) ? app.vault.getAbstractFileByPath(rel) : null;
        if (!file) continue;
        const scene = await this.doc.defaultView.ExcalidrawAutomate.getSceneFromFile(file);
        if (!scene?.elements) continue;
        if (rel === snapshot.path) {
          const before = new Map(snapshot.elements.map(e => [e.id, e]));
          const ids = scene.elements.filter(e => !before.has(e.id) || before.get(e.id).version !== e.version).map(e => e.id);
          if (view?.file?.path === snapshot.path) view.excalidrawAPI.updateScene({ elements: scene.elements });
          return { ids, path: snapshot.path, nodes: 0, edges: 0, updates: ids.length, direct: true };
        }
        plan = { kind: 'scene', elements: scene.elements, scenePath: path, nodes: [], edges: [], updates: [] };
      } else plan = await loadScene({ kind: 'scene', scenePath: path, nodes: [], edges: [], updates: [] }, dirname(path));
      if (!view) return defer();
      return applyPlan({ app, view, snapshot, plan, createEA: view => this.plugin.createEA(view) });
    }
    return null;
  }
  recordResult(result, answer) {
    this.session.lastResult = this.lastResult = result;
    if (!answer) return;
    answer.receiptKey = result.direct ? '✓ 当前画布文件已更新' : '✓ 已导入并保存 · {count} 个元素';
    answer.receiptValues = { count: result.ids.length };
    answer.receipt = this.t(answer.receiptKey, answer.receiptValues);
  }
  async flushPendingOutput() {
    const pending = this.session.pendingOutput;
    if (!pending || this.busy || this.detached || this.importing || this.destroyed || !this.view.excalidrawAPI || this.view.file?.path !== pending.snapshot.path) return;
    this.importing = true;
    try {
      const result = await this.importOutput(pending.raw, pending.snapshot, pending.startedAt);
      if (result) {
        const answer = this.messages.findLast(message => message.role === 'assistant');
        this.recordResult(result, answer);
        this.setStatus('绘制完成');
      }
      delete this.session.pendingOutput;
      this.renderConversation();
    } catch (error) {
      if (this.detached || this.view.file?.path !== pending.snapshot.path) this.setStatus('Pi 已回复 · 返回原画布后导入');
      else {
        delete this.session.pendingOutput;
        this.setStatus('Pi 已回复 · 图形导入失败：{error}', { error: this.t(error.message) });
      }
    } finally {
      this.importing = false;
      await this.plugin.persist();
    }
  }
  async stop() {
    this.cancelled = true;
    this.setStatus('正在停止…');
    await this.client?.abort().catch(error => this.connectionError(error));
  }
  connectionError(error) {
    if (this.destroyed) return;
    this.setStatus('Pi 连接失败：{error}', { error: this.t(error.message) });
    this.status.title = this.status.textContent;
    this.setBusy(!!this.busy);
  }
  reconnect() {
    this.dispose();
    if (this.plugin.panels.get(this.view) === this) this.plugin.panels.delete(this.view);
    if (this.plugin.backgroundPanels.get(this.path) === this) this.plugin.backgroundPanels.delete(this.path);
    this.plugin.syncPanels();
  }
  dispose() {
    this.session.draft = this.input.value;
    this.destroyed = true;
    this.updateTabActivity();
    this.clearMessageRenders();
    this.gestureCleanup?.();
    this.windowObserver?.disconnect();
    this.client?.dispose();
    this.root.remove();
    this.view.contentEl.classList.remove('edpi-host');
  }
}
