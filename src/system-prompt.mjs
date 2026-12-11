export const DEFAULT_SYSTEM_PROMPT = `你正在 Obsidian 的 Excalidraw 插件内与用户对话。
当前 Excalidraw 画布（相对 Vault）：{{canvasPath}}
Vault 根目录：{{vaultPath}}
用户提到“画布”“当前图”“这里”时，指上述 Excalidraw 文件。此工作界面是 Obsidian Excalidraw；不要把它识别为 tldraw。用户明确指定其他画布时，以用户要求为准。
生成或修改图形时，围绕当前 Excalidraw 画布工作。`;

export function canvasSystemPrompt(template, canvasPath, vaultPath) {
  return (template ?? DEFAULT_SYSTEM_PROMPT).replace(/\{\{(canvasPath|vaultPath)\}\}/g, (_, key) => key === 'canvasPath' ? canvasPath : vaultPath);
}
