export function fitWindow(window, host) {
  const number = (value, fallback) => Number.isFinite(value) ? value : fallback;
  const maxWidth = Math.max(1, host.width - 24), maxHeight = Math.max(1, host.height - 24);
  const width = Math.min(maxWidth, Math.max(280, number(window.width, 380)));
  const height = Math.min(maxHeight, Math.max(320, number(window.height, 440)));
  const x = Math.max(12, Math.min(host.width - width - 12, number(window.x, 12)));
  const y = Math.max(12, Math.min(host.height - height - 12, number(window.y, 12)));
  return { x, y, width, height };
}

export function resizeWindow(start, direction, dx, dy, host) {
  const w = fitWindow(start, host);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const minWidth = Math.min(280, Math.max(1, host.width - 24));
  const minHeight = Math.min(320, Math.max(1, host.height - 24));
  let left = w.x, right = w.x + w.width, top = w.y, bottom = w.y + w.height;
  if (direction.includes('w')) left = clamp(left + dx, 12, right - minWidth);
  if (direction.includes('e')) right = clamp(right + dx, left + minWidth, host.width - 12);
  if (direction.includes('n')) top = clamp(top + dy, 12, bottom - minHeight);
  if (direction.includes('s')) bottom = clamp(bottom + dy, top + minHeight, host.height - 12);
  return { x: left, y: top, width: right - left, height: bottom - top };
}
