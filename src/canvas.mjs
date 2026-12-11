import { prepareScene } from './scene.mjs';

export function captureCanvas(view) {
  if (view.getViewType() !== 'excalidraw' || !view.excalidrawAPI || !view.file) throw Error('当前画布尚未就绪');
  const elements = view.excalidrawAPI.getSceneElements().filter(e => !e.isDeleted);
  const selected = view.excalidrawAPI.getAppState().selectedElementIds ?? {};
  return {
    path: view.file.path,
    elements: elements.map(e => ({ id: e.id, type: e.type, text: e.originalText ?? e.text, x: e.x, y: e.y, width: e.width, height: e.height, version: e.version, versionNonce: e.versionNonce, containerId: e.containerId, boundElements: e.boundElements, selected: !!selected[e.id] })),
  };
}

export async function applyPlan({ app, view, snapshot, plan, createEA }) {
  const assertTarget = () => {
    if (view.file?.path !== snapshot.path || !app.workspace.getLeavesOfType('excalidraw').some(l => l.view === view) || !view.excalidrawAPI) throw Error('目标画布已关闭或切换文件，请在当前画布重新发送');
  };
  assertTarget();
  const live = view.excalidrawAPI.getSceneElements().filter(e => !e.isDeleted);
  const captured = new Map(snapshot.elements.map(e => [e.id, e]));
  const touched = new Set(plan.updates.map(u => u.id));
  for (const edge of plan.edges) for (const id of [edge.from, edge.to]) if (captured.has(id)) touched.add(id);
  const copies = [];
  for (const id of touched) {
    const old = captured.get(id), current = live.find(e => e.id === id);
    if (!old || !current || current.version !== old.version || current.versionNonce !== old.versionNonce) throw Error('目标元素已被修改，请重新发送以读取最新画布');
    copies.push(current);
    for (const b of current.boundElements ?? []) {
      if (b.type === 'text') {
        const text = live.find(e => e.id === b.id), oldText = captured.get(b.id);
        if (!text || !oldText || text.version !== oldText.version || text.versionNonce !== oldText.versionNonce) throw Error('目标文字已被修改，请重新发送以读取最新画布');
        copies.push(text);
      }
    }
  }
  const ea = createEA(view);
  try {
    ea.setView(view);
    ea.setStyle({ fontFamily: 3, fontSize: 20, strokeWidth: 1.5, roughness: 0, strokeColor: '#495057', backgroundColor: 'transparent' });
    ea.copyViewElementsToEAforEditing(copies);
    const originX = live.length ? Math.min(...live.map(e => e.x)) : 0;
    const originY = live.length ? Math.max(...live.map(e => e.y + e.height)) + 140 : 0;
    if (plan.kind === 'scene') {
      const imported = prepareScene(plan.elements, { x: originX, y: originY }, live.map(e => e.id));
      const library = view.containerEl.ownerDocument.defaultView.ExcalidrawLib;
      for (const element of library.restoreElements(imported, null, { refreshDimensions: true, repairBindings: true })) ea.elementsDict[element.id] = element;
    }
    const nodeIds = new Map();
    for (const n of plan.nodes) {
      ea.setStyle({ strokeColor: n.stroke ?? '#495057', backgroundColor: n.fill ?? 'transparent' });
      const box = n.shape === 'text' ? undefined : n.shape === 'rectangle' ? 'box' : n.shape;
      const id = ea.addText(originX + n.x + 20, originY + n.y + 20, n.label, { box, boxPadding: 20, wrapAt: 22, textAlign: 'center', textVerticalAlign: 'middle' });
      nodeIds.set(n.id, id);
    }
    for (const u of plan.updates) {
      const element = ea.getElement(u.id);
      if (u.fill !== undefined) element.backgroundColor = u.fill;
      if (u.stroke !== undefined) element.strokeColor = u.stroke;
      const dx = u.x === undefined ? 0 : u.x - element.x, dy = u.y === undefined ? 0 : u.y - element.y;
      element.x += dx; element.y += dy;
      const text = element.type === 'text' ? element : (element.boundElements ?? []).filter(b => b.type === 'text').map(b => ea.getElement(b.id))[0];
      if (text && text !== element) { text.x += dx; text.y += dy; }
      if (u.label !== undefined) {
        if (!text) throw Error('所选元素没有可修改的文字');
        text.text = u.label; text.originalText = u.label; text.rawText = u.label;
        ea.refreshTextElementSize?.(text.id);
      }
    }
    ea.setStyle({ strokeColor: '#868e96', backgroundColor: 'transparent', fontSize: 16 });
    for (const e of plan.edges) {
      const from = nodeIds.get(e.from) ?? e.from, to = nodeIds.get(e.to) ?? e.to;
      const id = ea.connectObjects(from, null, to, null, { endArrowHead: 'arrow' });
      if (!id) throw Error('无法连接指定元素');
      if (e.label) {
        const a = ea.getElement(from), b = ea.getElement(to);
        ea.addText((a.x + a.width / 2 + b.x + b.width / 2) / 2, (a.y + a.height / 2 + b.y + b.height / 2) / 2 - 30, e.label);
      }
    }
    const ids = ea.getElements().map(e => e.id);
    assertTarget();
    if (!await ea.addElementsToView(false, false, true, false)) throw Error('Excalidraw 写入失败');
    await view.save(false, true);
    assertTarget();
    const readback = view.excalidrawAPI.getSceneElements().filter(e => !e.isDeleted);
    if (!ids.every(id => readback.some(e => e.id === id))) throw Error('写入后的画布回读校验失败');
    const added = readback.filter(e => ids.includes(e.id));
    if (plan.kind === 'scene' || plan.nodes.length || plan.edges.length) {
      try { ea.viewZoomToElements(true, added); } catch { /* Saving does not depend on viewport focus. */ }
    }
    return { ids, path: snapshot.path, nodes: plan.kind === 'scene' ? plan.elements.filter(e => !['text', 'arrow', 'line', 'freedraw'].includes(e.type)).length : plan.nodes.length, edges: plan.kind === 'scene' ? plan.elements.filter(e => ['arrow', 'line'].includes(e.type)).length : plan.edges.length, updates: plan.updates.length, ...(plan.kind === 'scene' ? { scenePath: plan.scenePath } : {}) };
  } finally { ea.destroy(); }
}
