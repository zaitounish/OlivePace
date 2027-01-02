export type Rect = { x: number; y: number; width: number; height: number };
type Size = Pick<Rect, "width" | "height">;

function clamp(value: number, min: number, max: number) {
  return Number.isFinite(value) ? Math.max(min, Math.min(Math.round(value), max)) : min;
}

export function clampSize(width: number, height: number, min: Size, max: Size): Size {
  return { width: clamp(width, min.width, max.width), height: clamp(height, min.height, max.height) };
}

function complete(saved: Partial<Rect> | null | undefined): saved is Rect {
  return !!saved && [saved.x, saved.y, saved.width, saved.height].every(Number.isFinite);
}

// Check the strip at the top, not just any visible part of the window.
function reachable(rect: Rect, displays: Rect[]) {
  return displays.some(area =>
    Math.min(rect.x + rect.width, area.x + area.width) - Math.max(rect.x, area.x) >= 80 &&
    rect.y >= area.y && rect.y + 28 <= area.y + area.height);
}

export function clampWindowBounds(
  saved: Partial<Rect> | null | undefined, displays: Rect[], fallback: Rect, min: Size,
): Rect {
  const primary = displays[0];
  const bounds = complete(saved) ? saved : fallback;
  const width = Math.max(min.width, Math.round(bounds.width));
  const height = Math.max(min.height, Math.round(bounds.height));
  const rect = { x: Math.round(bounds.x), y: Math.round(bounds.y), width, height };
  if (!primary || (bounds === saved && reachable(rect, displays))) return rect;
  const size = clampSize(width, height, min, primary);
  return {
    x: primary.x + Math.round((primary.width - size.width) / 2),
    y: primary.y + Math.round((primary.height - size.height) / 2),
    ...size,
  };
}

export function clampFloatingBounds(
  saved: Partial<Rect> | null | undefined, displays: Rect[], min: Size, max: Size, fallback: Rect,
): Rect {
  const primary = displays[0];
  const bounds = complete(saved) ? saved : fallback;
  const size = clampSize(bounds.width, bounds.height, min, max);
  const rect = { x: Math.round(bounds.x), y: Math.round(bounds.y), ...size };
  if (!primary || (bounds === saved && reachable(rect, displays))) return rect;
  return {
    x: clamp(fallback.x, primary.x, primary.x + primary.width - size.width),
    y: clamp(fallback.y, primary.y, primary.y + primary.height - size.height),
    ...size,
  };
}
