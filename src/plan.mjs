const shapes = new Set(['rectangle', 'ellipse', 'diamond', 'text']);
const colorPattern = /^(#[0-9a-f]{3,8}|transparent)$/i;
function color(value) {
  if (value !== undefined && (typeof value !== 'string' || !colorPattern.test(value))) throw Error('无效颜色');
  return value;
}
function coordinate(value, fallback) {
  const n = value ?? fallback;
  if (!Number.isFinite(n) || Math.abs(n) > 20000) throw Error('图形坐标超出范围');
  return n;
}
function label(value) {
  if (typeof value !== 'string' || !value.trim() || value.length > 500) throw Error('图形文字不能为空或超过 500 字符');
  return value;
}
export function parsePlan(text, existing = []) {
  const source = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let p;
  try { p = JSON.parse(source); } catch { throw Error('Pi 未返回有效绘图 JSON'); }
  if (!p || typeof p !== 'object') throw Error('无效绘图 JSON');
  if (p.kind === 'clarification') return { kind: p.kind, message: label(p.message), nodes: [], edges: [], updates: [] };
  if (p.kind !== 'drawing') throw Error('缺少绘图操作类型');
  const rawNodes = p.nodes ?? [], edges = p.edges ?? [], rawUpdates = p.updates ?? [];
  if (![rawNodes, edges, rawUpdates].every(Array.isArray)) throw Error('图形操作必须是数组');
  if (rawNodes.length > 80 || edges.length > 160 || rawUpdates.length > 80) throw Error('每次最多 80 个节点和 160 条连接');
  if (!rawNodes.length && !rawUpdates.length && !edges.length) throw Error('没有生成图形操作');
  const ids = new Set();
  const nodes = rawNodes.map((n, i) => {
    if (typeof n.id !== 'string' || !/^[\w-]{1,64}$/.test(n.id) || ids.has(n.id)) throw Error('节点 ID 无效或重复');
    ids.add(n.id);
    if (!shapes.has(n.shape ?? 'rectangle')) throw Error('不支持的图形形状');
    return { id: n.id, label: label(n.label), shape: n.shape ?? 'rectangle', x: coordinate(n.x, i * 320), y: coordinate(n.y, 0), fill: color(n.fill), stroke: color(n.stroke) };
  });
  const known = new Set(existing.map(e => e.id));
  const cleanEdges = edges.map(e => {
    if (!(ids.has(e.from) || known.has(e.from)) || !(ids.has(e.to) || known.has(e.to))) throw Error('连接引用了不存在的节点');
    return { from: e.from, to: e.to, ...(e.label ? { label: label(e.label) } : {}) };
  });
  const updatedIds = new Set();
  const updates = rawUpdates.map(u => {
    if (!known.has(u.id) || updatedIds.has(u.id)) throw Error('修改引用了未知或重复的元素');
    updatedIds.add(u.id);
    const clean = { id: u.id };
    if (u.label !== undefined) clean.label = label(u.label);
    if (u.x !== undefined) clean.x = coordinate(u.x, 0);
    if (u.y !== undefined) clean.y = coordinate(u.y, 0);
    if (u.fill !== undefined) clean.fill = color(u.fill);
    if (u.stroke !== undefined) clean.stroke = color(u.stroke);
    return clean;
  });
  return { kind: p.kind, message: typeof p.message === 'string' ? p.message.slice(0, 2000) : '已应用绘图操作。', nodes, edges: cleanEdges, updates };
}

export function contextUsage(stats) {
  const c = stats?.contextUsage;
  if (!c || !Number.isFinite(c.contextWindow) || c.contextWindow <= 0) return null;
  const tokens = Number.isFinite(c.tokens) && c.tokens >= 0 ? c.tokens : null;
  return { tokens, window: c.contextWindow, percent: tokens === null ? null : Math.min(100, Math.max(0, tokens / c.contextWindow * 100)) };
}

export const SYSTEM_PROMPT = `你是 Obsidian Excalidraw 专用绘图助手。用户通过聊天要求你直接修改当前画布。
只输出一个 JSON 对象，不能输出 Markdown、代码、工具调用或绘图建议。
结构：{"kind":"drawing","message":"简短中文说明","nodes":[{"id":"a","label":"节点文字","shape":"rectangle","x":0,"y":0}],"edges":[{"from":"a","to":"b","label":"关系"}],"updates":[]}。
nodes 是新增的可编辑图形，shape 只能是 rectangle、ellipse、diamond、text。坐标相对于新图左上角，推荐横向间距 320，纵向间距 180，避免重叠；长标签换行。节点 ID 必须唯一，只用英文、数字、下划线。
edges 连接新增节点或上下文中已存在的图形 ID。可选 fill、stroke 只能用十六进制颜色。
updates 可修改上下文中已有元素：{"id":"原元素ID","label":"新文字","fill":"#fff","stroke":"#333","x":10,"y":20}，坐标是原画布绝对坐标。尽量保留原图，用户没要求就不要修改已有元素。
如果用户要求画图，必须提供实际 nodes、edges 或 updates，不能只解释。如果必须向用户澄清，或用户在提问而非要求修改，输出 {"kind":"clarification","message":"你的问题或回答"}。
禁止清空、删除或执行任意代码。每次最多 80 节点。message 不要声称已经绘制，插件会在真实写入并保存成功后才确认。`;
