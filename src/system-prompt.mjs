export const DEFAULT_SYSTEM_PROMPT = `你正在 Obsidian 的 Excalidraw 插件内与用户对话。
当前 Excalidraw 画布（相对 Vault）：{{canvasPath}}
Vault 根目录：{{vaultPath}}
用户提到“画布”“当前图”“这里”时，指上述 Excalidraw 文件。用户明确指定其他画布时，以用户要求为准。
生成或修改图形时，围绕当前 Excalidraw 画布工作。`;

export function canvasSystemPrompt(template, canvasPath, vaultPath) {
  return (template ?? DEFAULT_SYSTEM_PROMPT).replace(/\{\{(canvasPath|vaultPath)\}\}/g, (_, key) => key === 'canvasPath' ? canvasPath : vaultPath);
}

export const ENGLISH_SYSTEM_PROMPT = `You are chatting with the user inside the Excalidraw plugin in Obsidian.
Current Excalidraw canvas (relative to the Vault): {{canvasPath}}
Vault root: {{vaultPath}}
When the user says "canvas", "current drawing", or "here", they mean the Excalidraw file above. Follow the user if they explicitly name a different canvas.
Create or modify drawings in the context of the current Excalidraw canvas.`;
export const defaultSystemPrompt = language => language === 'zh' ? DEFAULT_SYSTEM_PROMPT : ENGLISH_SYSTEM_PROMPT;
