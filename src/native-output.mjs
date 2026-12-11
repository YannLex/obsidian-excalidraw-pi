import { resolve } from 'node:path';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

export function drawingPaths(text, tools, cwd) {
  const paths = [];
  for (const pattern of [/\]\(<?([^\n)]+?\.excalidraw(?:\.md)?)>?\)/g, /\[\[([^\]|]+\.excalidraw(?:\.md)?)(?:\|[^\]]*)?\]\]/g, /`([^`\n]+\.excalidraw(?:\.md)?)`/g]) {
    for (const match of text.matchAll(pattern)) paths.push(match[1]);
  }
  for (const tool of tools) if (['write', 'edit'].includes(tool.name) && /\.excalidraw(?:\.md)?$/.test(tool.path ?? '')) paths.push(tool.path);
  return [...new Set(paths.map(path => {
    if (path.startsWith('file://')) return fileURLToPath(path);
    try { path = decodeURIComponent(path); } catch { /* Keep literal filenames containing percent signs. */ }
    return resolve(cwd, path.startsWith('~/') ? resolve(homedir(), path.slice(2)) : path);
  }))];
}
