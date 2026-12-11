const limit = value => String(value ?? '').slice(0, 16000);
const output = result => limit((result?.content ?? []).filter(c => c.type === 'text').map(c => c.text).join('\n'));

export function updateProgress(steps, event) {
  const delta = event.assistantMessageEvent;
  if (event.type === 'message_start' && event.message?.role === 'assistant') {
    for (const step of steps) if (step.kind === 'thinking' && step.state === 'running') step.state = 'done';
  }
  if (event.type === 'message_update' && ['thinking_delta', 'thinking_end'].includes(delta?.type)) {
    let step = steps.findLast(s => s.kind === 'thinking' && s.index === delta.contentIndex && s.state === 'running');
    if (!step) { step = { kind: 'thinking', index: delta.contentIndex, title: '思考', text: '', state: 'running' }; steps.push(step); }
    step.text = limit(delta.type === 'thinking_end' ? delta.content : step.text + delta.delta);
    if (delta.type === 'thinking_end') step.state = 'done';
  }
  if (event.type.startsWith('tool_execution_')) {
    let step = steps.find(s => s.kind === 'tool' && s.id === event.toolCallId);
    if (!step) { step = { kind: 'tool', id: event.toolCallId, title: event.toolName, state: 'running', args: limit(JSON.stringify(event.args ?? {}, null, 2)), text: '' }; steps.push(step); }
    if (event.type === 'tool_execution_update') step.text = output(event.partialResult);
    if (event.type === 'tool_execution_end') { step.text = output(event.result); step.state = event.isError ? 'error' : 'done'; }
  }
  if (['auto_retry_start', 'auto_compaction_start'].includes(event.type)) steps.push({ kind: 'status', title: event.type === 'auto_retry_start' ? 'Pi 自动重试' : 'Pi 压缩上下文', text: limit(event.errorMessage), state: 'done' });
}

export function finishProgress(steps, interrupted = false) {
  for (const step of steps) if (step.state === 'running') step.state = interrupted ? 'interrupted' : 'done';
}
