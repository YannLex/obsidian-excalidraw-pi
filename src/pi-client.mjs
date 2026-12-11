import { spawn as nodeSpawn } from 'node:child_process';
import { delimiter, dirname, join } from 'node:path';
import { homedir } from 'node:os';

export class PiClient {
  constructor(options) {
    this.options = options;
    this.pending = new Map();
    this.sequence = 0;
    this.closed = false;
    this.buffer = '';
    this.toolEvents = [];
  }
  t(key, values = {}) { return this.options.translate?.(key, values) ?? key.replace(/\{(\w+)\}/g, (match, name) => values[name] ?? match); }
  start() {
    if (this.child) return;
    const o = this.options;
    const args = ['--mode', 'rpc'];
    if (o.systemPrompt?.trim()) args.push('--append-system-prompt', o.systemPrompt);
    if (o.sessionFile) args.push('--session', o.sessionFile);
    const paths = [dirname(o.command), join(homedir(), 'bin'), join(homedir(), '.local', 'bin'), '/opt/homebrew/bin', '/usr/local/bin', process.env.PATH ?? ''];
    this.child = (o.spawn ?? nodeSpawn)(o.command, args, { cwd: o.cwd, env: { ...process.env, PATH: paths.join(delimiter) }, stdio: ['pipe', 'pipe', 'pipe'], shell: false });
    this.child.stdout.setEncoding('utf8');
    this.child.stdout.on('data', data => this.read(data));
    // Diagnostics may include provider details; do not persist or print stderr.
    this.child.stderr.on('data', () => {});
    this.child.on('error', error => this.fail(error));
    this.child.on('exit', (code, signal) => this.fail(Error(this.t('Pi 进程已关闭 ({reason})', { reason: signal ?? code }))));
    this.child.stdin.on('error', error => this.fail(error));
  }
  request(type, payload = {}, timeout = this.options.timeout ?? 30000) {
    if (this.closed) throw Error(this.t('Pi 连接已关闭'));
    this.start();
    const id = 'expi-' + (++this.sequence);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(Error(this.t('Pi {type} 超时', { type }))); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.child.stdin.write(JSON.stringify({ ...payload, id, type }) + '\n', error => {
        if (error) this.fail(error);
      });
    });
  }
  read(data) {
    this.buffer += data;
    if (this.buffer.length > 4 * 1024 * 1024) { this.fail(Error(this.t('Pi 响应过大'))); return; }
    let end;
    while ((end = this.buffer.indexOf('\n')) >= 0) {
      const line = this.buffer.slice(0, end).trim();
      this.buffer = this.buffer.slice(end + 1);
      if (!line) continue;
      let event;
      try { event = JSON.parse(line); } catch { this.fail(Error(this.t('Pi 返回了无效 JSONL'))); return; }
      if (event.type === 'response') {
        const pending = this.pending.get(event.id);
        if (!pending) continue;
        this.pending.delete(event.id);
        clearTimeout(pending.timer);
        if (event.success) pending.resolve(event.data);
        else pending.reject(Error(event.error || this.t('Pi 命令失败')));
      }
      const turn = this.turn;
      if (!turn) continue;
      if (event.type !== 'response') turn.onProgress?.(event);
      if (event.type === 'tool_execution_start') {
        const tool = { name: event.toolName, ...(typeof event.args?.path === 'string' ? { path: event.args.path } : {}) };
        this.toolEvents.push(tool);
        this.options.onTool?.(tool);
      }
      if (event.type === 'message_update' && event.assistantMessageEvent?.type === 'text_delta') turn.onDelta?.(event.assistantMessageEvent.delta);
      if (event.type === 'message_end' && event.message?.role === 'assistant') {
        turn.text = (event.message.content ?? []).filter(c => c.type === 'text').map(c => c.text).join('\n');
        turn.error = event.message.errorMessage || (event.message.stopReason === 'error' ? this.t('Pi 模型请求失败') : null);
      }
      // Pi 1.5 may retry or compact after agent_end. Only settled is final.
      if (event.type === 'agent_settled') {
        const error = event.aborted ? Error(this.t('已取消')) : turn.error ? Error(turn.error) : !turn.text ? Error(this.t('Pi 未返回回复')) : null;
        this.finishTurn(error, turn.text);
      }
    }
  }
  prompt(message, onDelta, onProgress) {
    if (this.turn) return Promise.reject(Error(this.t('Pi 正在处理上一条消息')));
    this.toolEvents = [];
    let resolve, reject;
    const result = new Promise((yes, no) => { resolve = yes; reject = no; });
    const timer = setTimeout(() => { this.finishTurn(Error(this.t('Pi 绘图请求超时'))); this.dispose(); }, this.options.turnTimeout ?? 240000);
    this.turn = { resolve, reject, onDelta, onProgress, timer, text: '' };
    try {
      this.request('prompt', { message }).then(data => {
        if (data?.disposition === 'handled') this.finishTurn(Error(this.t('Pi 未启动绘图，请重试')));
      }).catch(error => this.finishTurn(error));
    } catch (error) { this.finishTurn(error); }
    return result;
  }
  finishTurn(error, text) {
    const turn = this.turn;
    if (!turn) return;
    this.turn = null;
    clearTimeout(turn.timer);
    if (error) turn.reject(error); else turn.resolve(text);
  }
  fail(error) {
    this.closed = true;
    for (const pending of this.pending.values()) { clearTimeout(pending.timer); pending.reject(error); }
    this.pending.clear();
    this.finishTurn(error);
  }
  async abort() { if (!this.closed) await this.request('abort'); }
  dispose() {
    this.fail(Error(this.t('Pi 连接已关闭')));
    if (!this.child) return;
    this.child.stdin.end();
    this.child.kill('SIGTERM');
    const timer = setTimeout(() => { if (this.child.exitCode === null) this.child.kill('SIGKILL'); }, 3000);
    timer.unref?.();
  }
}
