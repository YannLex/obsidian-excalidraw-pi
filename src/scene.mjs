import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { randomBytes } from 'node:crypto';

const types = new Set(['rectangle', 'ellipse', 'diamond', 'text', 'line', 'arrow', 'freedraw', 'frame']);
export function validateScene(elements) {
  if (!Array.isArray(elements) || !elements.length || elements.length > 800) throw Error('草稿必须包含 1–800 个图形元素');
  const ids = new Set();
  for (const e of elements) {
    if (!e || typeof e.id !== 'string' || !e.id || ids.has(e.id)) throw Error('草稿元素 ID 无效或重复');
    ids.add(e.id);
    if (!types.has(e.type)) throw Error('不支持的草稿元素类型');
    for (const key of ['x', 'y', 'width', 'height']) if (!Number.isFinite(e[key]) || Math.abs(e[key]) > 100000) throw Error('草稿图形坐标无效');
    if (e.width < 0 || e.height < 0) throw Error('草稿图形尺寸无效');
    if (e.type === 'text' && (typeof e.text !== 'string' || e.text.length > 10000)) throw Error('草稿文字无效');
    if (['arrow', 'line', 'freedraw'].includes(e.type) && (!Array.isArray(e.points) || e.points.length < 2 || e.points.some(p => !Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite)))) throw Error('草稿线条坐标无效');
  }
  for (const e of elements) {
    const refs = [e.containerId, e.frameId, e.startBinding?.elementId, e.endBinding?.elementId, ...(e.boundElements ?? []).map(b => b.id)].filter(Boolean);
    if (refs.some(id => !ids.has(id))) throw Error('草稿图形引用了不存在的元素');
  }
  return elements;
}

export function prepareScene(elements, origin, existingIds = []) {
  const used = new Set(existingIds), ids = new Map(), groups = new Map();
  const fresh = () => { let id; do { id = randomBytes(4).toString('hex'); } while (used.has(id)); used.add(id); return id; };
  for (const e of elements) ids.set(e.id, fresh());
  const left = Math.min(...elements.map(e => e.x)), top = Math.min(...elements.map(e => e.y));
  return elements.map(source => {
    const e = JSON.parse(JSON.stringify(source));
    e.id = ids.get(source.id);
    e.x += origin.x - left; e.y += origin.y - top;
    e.isDeleted = false;
    e.groupIds = (e.groupIds ?? []).map(id => { if (!groups.has(id)) groups.set(id, fresh()); return groups.get(id); });
    for (const key of ['containerId', 'frameId']) if (e[key]) e[key] = ids.get(e[key]);
    if (e.boundElements) e.boundElements = e.boundElements.map(b => ({ ...b, id: ids.get(b.id) }));
    for (const key of ['startBinding', 'endBinding']) if (e[key]) e[key].elementId = ids.get(e[key].elementId);
    return e;
  });
}

export async function loadScene(plan, draftDir) {
  if (plan.kind !== 'scene') return plan;
  if (plan.elements) return { ...plan, elements: validateScene(plan.elements) };
  const base = await realpath(draftDir);
  let file;
  try { file = await realpath(resolve(draftDir, plan.scenePath)); } catch { throw Error('无法读取指定的草稿文件'); }
  if (!file.startsWith(base + sep) || (await stat(file)).size > 2 * 1024 * 1024) throw Error('草稿文件路径无效或文件过大');
  const scene = JSON.parse(await readFile(file, 'utf8'));
  return { ...plan, scenePath: file, elements: validateScene(scene.elements) };
}
