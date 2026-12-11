export function fitWindow(window, host) {
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const maxWidth = Math.max(1, host.width - 24), maxHeight = Math.max(1, host.height - 24);
  const width = Math.min(maxWidth, Math.max(280, number(window.width, 380)));
  const height = Math.min(maxHeight, Math.max(320, number(window.height, 440)));
  const x = Math.max(12, Math.min(host.width - width - 12, number(window.x, 12)));
  const y = Math.max(12, Math.min(host.height - height - 12, number(window.y, 12)));
  return { x, y, width, height };
}

export const resizeWindow = start => start;
