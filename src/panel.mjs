import { setIcon } from 'obsidian';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import { PiClient } from './pi-client.mjs';
import { parsePlan, contextUsage, SYSTEM_PROMPT } from './plan.mjs';
import { captureCanvas, applyPlan } from './canvas.mjs';
import { fitWindow } from './window-geometry.mjs';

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
    this.root.setAttribute('aria-label', 'Excalidraw Pi 绘图助手');
    this.root.addEventListener('keydown', event => event.stopPropagation());
    this.root.addEventListener('pointerdown', event => event.stopPropagation());
    view.contentEl.classList.add('edpi-host');
    view.contentEl.append(this.root);
    this.restore = this.button(this.root, '✦ 绘图 · Pi', () => this.setCollapsed(false), 'edpi-restore');
    this.restore.hidden = true;
    this.chat = this.el('section', 'edpi-chat', this.root);
    this.chat.setAttribute('aria-label', 'Pi 绘图聊天');
    const head = this.el('div', 'edpi-head', this.chat);
    this.el('span', 'edpi-accent', head, '✦');
    this.el('strong', '', head, '绘图助手');
    this.el('span', 'edpi-agent', head, 'Pi');
    this.newSessionButton = this.iconButton(head, 'plus', '新会话', () => this.newSession());
    this.iconButton(head, 'settings-2', '打开插件设置', () => plugin.openSettings());
    this.iconButton(head, 'minus', '收起聊天', () => this.setCollapsed(true));
    head.title = '拖动标题栏移动窗口';
    head.addEventListener('pointerdown', event => {
      if (!event.target.closest('button, input, select, textarea')) this.startGesture(event, 'move');
    });
    this.el('div', 'edpi-target', this.chat, '当前画布 · ' + view.file.basename);
    this.history = this.el('div', 'edpi-messages', this.chat);
    this.history.setAttribute('aria-label', '聊天记录');
    this.history.setAttribute('role', 'log');
    for (const message of this.messages) this.renderMessage(message);
    if (!this.messages.length) this.el('p', 'edpi-welcome', this.history, '描述要画的内容，Pi 会在当前画布添加可编辑图形。也可以选中图形后提出修改要求。');
    const composer = this.el('div', 'edpi-composer', this.chat);
    this.input = this.el('textarea', '', composer);
    this.input.placeholder = '描述要画或调整的内容…';
    this.input.setAttribute('aria-label', '绘图聊天输入');
    this.input.addEventListener('keydown', event => {
      if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) { event.preventDefault(); this.send(); }
    });
    const actions = this.el('div', 'edpi-actions', composer);
    this.status = this.el('span', 'edpi-status', actions, '正在连接 Pi…');
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.sendButton = this.button(actions, '发送', () => this.send(), 'edpi-send');
    this.stopButton = this.button(actions, '停止', () => this.stop(), 'edpi-stop');
    this.stopButton.hidden = true;
    const meta = this.el('div', 'edpi-meta', this.chat);
    this.model = this.el('select', 'edpi-model', meta);
    this.model.setAttribute('aria-label', '当前 Pi 模型');
    this.option(this.model, '', '加载模型…');
    this.model.addEventListener('change', () => this.configure('model'));
    this.thinking = this.el('select', 'edpi-thinking', meta);
    this.thinking.setAttribute('aria-label', 'Thinking level');
    this.option(this.thinking, '', 'Thinking…');
    this.thinking.addEventListener('change', () => this.configure('thinking'));
    this.usageButton = this.button(meta, '', () => { this.usageDetails.hidden = !this.usageDetails.hidden; this.usageButton.setAttribute('aria-expanded', String(!this.usageDetails.hidden)); }, 'edpi-usage');
    this.usageButton.setAttribute('aria-expanded', 'false');
    this.ring = this.el('span', 'edpi-ring', this.usageButton);
    this.ringText = this.el('span', '', this.ring, '—');
    const usageLabel = this.el('span', 'edpi-usage-label', this.usageButton);
    this.usageCount = this.el('span', '', usageLabel, '待更新');
    this.el('span', 'edpi-muted', usageLabel, 'Context');
    this.usageDetails = this.el('div', 'edpi-context-detail', this.chat);
    this.usageDetails.hidden = true;
    const resize = this.button(this.chat, '', () => {}, 'edpi-resize');
    resize.setAttribute('aria-label', '调整聊天窗口大小');
    resize.title = '拖动以调整窗口大小';
    setIcon(resize, 'grip');
    resize.addEventListener('pointerdown', event => this.startGesture(event, 'resize'));
    this.windowObserver = new this.doc.defaultView.ResizeObserver(() => { if (!this.gestureCleanup) this.applyWindow(); });
    this.windowObserver.observe(view.contentEl);
    this.applyWindow();
    this.updateUsage(null);
    this.updateAppearance();
    this.setBusy(false);
    this.connect().catch(error => this.connectionError(error));
  }
  el(tag, className = '', parent, text) {
    const element = this.doc.createElement(tag);
    element.className = className;
    if (text !== undefined) element.textContent = text;
    parent?.append(element);
    return element;
  }
  button(parent, text, action, className) {
    const button = this.el('button', className, parent, text);
    button.type = 'button';
    button.addEventListener('click', action);
    return button;
  }
  iconButton(parent, icon, label, action) {
    const button = this.button(parent, '', action, 'edpi-icon');
    button.setAttribute('aria-label', label);
    button.title = label;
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
      this.root.style.width = '';
      this.root.style.height = '';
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
      this.session.window = fitWindow(mode === 'move' ? { ...start, x: start.x + dx, y: start.y + dy } : { ...start, width: Math.min(start.width + dx, bounds.width - start.x - 12), height: Math.min(start.height + dy, bounds.height - start.y - 12) }, bounds);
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
    this.sendButton.hidden = value;
    this.stopButton.hidden = !value;
    this.sendButton.disabled = !this.client || this.client.closed || !this.plugin.settings.piEnabled || this.configuring;
    this.model.disabled = value || this.configuring || !this.client || this.client.closed;
    this.thinking.disabled = this.model.disabled || this.thinking.options.length <= 1;
    this.newSessionButton.disabled = value || this.configuring || !this.client || this.client.closed || !this.plugin.settings.piEnabled;
  }
  async newSession() {
    if (this.busy || this.configuring || this.destroyed || !this.client || this.client.closed || !this.plugin.settings.piEnabled) return;
    this.configuring = true;
    this.setBusy(false);
    this.status.textContent = '正在创建新会话…';
    try {
      const result = await this.client.request('new_session');
      if (result?.cancelled) throw Error('Pi 取消了新会话操作');
      if (this.destroyed) return;
      const previous = this.session;
      this.session = { messages: [], window: previous.window, previousSessions: [...(previous.previousSessions ?? []), { messages: previous.messages, sessionFile: previous.sessionFile, lastResult: previous.lastResult }] };
      this.plugin.data.sessions[this.path] = this.session;
      this.messages = this.session.messages;
      this.lastResult = undefined;
      this.history.replaceChildren();
      this.el('p', 'edpi-welcome', this.history, '新会话已开启。描述要画或调整的内容，当前画布内容会保留。');
      this.input.value = '';
      this.updateUsage(null);
      await this.refreshConfiguration();
      await this.refreshUsage();
      await this.plugin.persist();
      this.status.textContent = '新会话已就绪';
      this.input.focus();
    } catch (error) {
      if (!this.destroyed) this.status.textContent = '新会话创建失败：' + error.message;
    } finally {
      this.configuring = false;
      if (!this.destroyed) this.setBusy(false);
    }
  }
  async connect() {
    if (this.connecting) return this.connecting;
    if (!this.plugin.settings.piEnabled) { this.status.textContent = '请在插件设置中启用 Pi'; return; }
    if (this.client && !this.client.closed) return;
    this.configuring = true;
    const task = (async () => {
      const base = this.plugin.app.vault.adapter.getBasePath();
      const sessionDir = join(base, this.plugin.manifest.dir, 'sessions');
      const client = new PiClient({ command: this.plugin.settings.piCommand, cwd: base, systemPrompt: SYSTEM_PROMPT, sessionDir, sessionFile: this.session.sessionFile && existsSync(this.session.sessionFile) ? this.session.sessionFile : undefined });
      this.client = client;
      client.start();
      const [state, catalog] = await Promise.all([client.request('get_state'), client.request('get_available_models')]);
      if (this.destroyed || this.client !== client) return;
      this.models = catalog.models ?? [];
      this.model.replaceChildren();
      for (const m of this.models) this.option(this.model, m.provider + '/' + m.id, m.name ?? m.id);
      const preferred = this.plugin.settings.model;
      if (preferred && this.models.some(m => m.provider + '/' + m.id === preferred)) {
        const m = this.models.find(m => m.provider + '/' + m.id === preferred);
        await client.request('set_model', { provider: m.provider, modelId: m.id });
      } else if (state.model) this.model.value = state.model.provider + '/' + state.model.id;
      await this.refreshConfiguration(client);
      const level = this.plugin.settings.thinking;
      if (level && [...this.thinking.options].some(o => o.value === level)) {
        await client.request('set_thinking_level', { level });
        await this.refreshConfiguration(client);
      }
      await this.refreshUsage(client);
      if (this.destroyed || this.client !== client) return;
      this.status.textContent = 'Pi 已就绪';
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
      this.plugin.settings.model = this.model.value;
      this.plugin.settings.thinking = this.thinking.value;
      await this.plugin.persist();
      this.status.textContent = 'Pi 已就绪';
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
    this.usageCount.textContent = usage ? `${usage.tokens === null ? '待更新' : compact(usage.tokens)} / ${compact(usage.window)}` : '待更新';
    const description = usage ? `当前上下文：${usage.tokens === null ? '待更新' : usage.tokens.toLocaleString()} / ${usage.window.toLocaleString()} tokens。包含系统提示、当前画布摘要、对话和模型回复。` : '当前上下文用量暂不可用，首条回复后更新。';
    this.usageButton.setAttribute('aria-label', description);
    this.usageButton.title = description;
    this.usageDetails.textContent = description;
  }
  renderMessage(message) {
    const row = this.el('div', 'edpi-message edpi-' + message.role, this.history);
    const text = this.el('div', 'edpi-message-text', row, message.text);
    if (message.receipt) this.el('div', 'edpi-receipt', row, message.receipt);
    this.history.scrollTop = this.history.scrollHeight;
    return { row, text };
  }
  async send() {
    const message = this.input.value.trim();
    if (!message || this.busy || this.destroyed || this.configuring || !this.plugin.settings.piEnabled) return;
    this.cancelled = false;
    this.setBusy(true);
    let answer, rendered;
    try {
      await this.connect();
      if (this.destroyed || this.cancelled) throw Error('已取消');
      const snapshot = captureCanvas(this.view);
      const context = snapshot.elements.slice().sort((a, b) => Number(b.selected) - Number(a.selected)).slice(0, 120);
      this.input.value = '';
      this.history.querySelector('.edpi-welcome')?.remove();
      this.messages.push({ role: 'user', text: message });
      this.renderMessage(this.messages.at(-1));
      answer = { role: 'assistant', text: 'Pi 正在生成绘图…' };
      rendered = this.renderMessage(answer);
      this.status.textContent = 'Pi 正在思考…';
      const prompt = `用户要求：${message}\n目标画布：${snapshot.path}\n当前元素（selected=true 是选中元素；所有新增节点坐标由插件统一放到现有图形下方空白处）：\n${JSON.stringify(context)}`;
      let raw = await this.client.prompt(prompt, () => { if (!this.destroyed) this.status.textContent = 'Pi 正在生成绘图…'; });
      let plan;
      try { plan = parsePlan(raw, context); }
      catch (error) {
        if (this.cancelled || this.destroyed) throw Error('已取消');
        this.status.textContent = '正在纠正绘图格式…';
        raw = await this.client.prompt(`绘图格式校验失败：${error.message}。请重新输出符合系统定义的纯 JSON，必须包含实际绘图操作。原请求：${prompt}`);
        plan = parsePlan(raw, context);
      }
      if (this.destroyed || this.cancelled) throw Error('已取消');
      if (plan.kind === 'clarification') {
        answer.text = plan.message;
        rendered.text.textContent = answer.text;
        this.status.textContent = 'Pi 已回复 · 画布未修改';
      } else {
        this.status.textContent = '正在写入并保存画布…';
        const result = await applyPlan({ app: this.plugin.app, view: this.view, snapshot, plan, createEA: view => this.plugin.createEA(view) });
        this.lastResult = result;
        this.session.lastResult = result;
        answer.text = plan.message;
        answer.receipt = `✓ 已写入并保存 · ${result.nodes} 个节点 · ${result.edges} 条连接${result.updates ? ' · ' + result.updates + ' 处修改' : ''}`;
        rendered.text.textContent = answer.text;
        this.el('div', 'edpi-receipt', rendered.row, answer.receipt);
        this.status.textContent = '绘制完成';
      }
    } catch (error) {
      if (this.destroyed) return;
      const text = this.cancelled ? '已取消，未确认新的绘图结果。' : '未完成绘图：' + error.message;
      this.status.textContent = this.cancelled ? '已停止' : '绘图失败';
      if (rendered) { answer.text = text; rendered.text.textContent = text; rendered.row.classList.add('edpi-error'); }
      else { answer = { role: 'assistant', text }; this.renderMessage(answer); }
    } finally {
      if (!this.destroyed) {
        if (answer) this.messages.push(answer);
        this.session.messages = this.messages = this.messages.slice(-60);
        await this.plugin.persist();
        if (this.client && !this.client.closed) { await this.refreshConfiguration().catch(() => {}); await this.refreshUsage(); }
        this.setBusy(false);
        this.history.scrollTop = this.history.scrollHeight;
      }
    }
  }
  async stop() {
    this.cancelled = true;
    this.status.textContent = '正在停止…';
    await this.client?.abort().catch(error => this.connectionError(error));
  }
  connectionError(error) {
    if (this.destroyed) return;
    this.status.textContent = 'Pi 连接失败：' + error.message;
    this.status.title = this.status.textContent;
    this.setBusy(!!this.busy);
  }
  reconnect() {
    this.client?.dispose();
    this.plugin.syncPanels();
    this.dispose();
    this.plugin.panels.delete(this.view);
    this.plugin.syncPanels();
  }
  dispose() {
    this.destroyed = true;
    this.gestureCleanup?.();
    this.windowObserver?.disconnect();
    this.client?.dispose();
    this.root.remove();
    this.view.contentEl.classList.remove('edpi-host');
  }
}
