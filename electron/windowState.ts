export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowSize {
  width: number;
  height: number;
}

export interface WindowState {
  isCompact: boolean;
  previousBounds: WindowBounds | null;
}

export interface ToggleCompactResult {
  nextState: WindowState;
  bounds: WindowBounds;
}

export const MIN_WINDOW_WIDTH = 420;
export const MIN_WINDOW_HEIGHT = 420;
export const DEFAULT_EXPANDED_SIZE: WindowSize = { width: 1280, height: 820 };
export const DEFAULT_COMPACT_SIZE: WindowSize = { width: 480, height: 520 };
export const DEFAULT_COMPACT_MARGIN = 16;

export function clampWindowBounds(
  bounds: WindowBounds,
  workArea: WindowBounds,
  minSize: WindowSize = { width: MIN_WINDOW_WIDTH, height: MIN_WINDOW_HEIGHT }
): WindowBounds {
  const effectiveMinW = Math.min(minSize.width, workArea.width);
  const effectiveMinH = Math.min(minSize.height, workArea.height);

  const width = Math.min(workArea.width, Math.max(effectiveMinW, Math.round(bounds.width)));
  const height = Math.min(workArea.height, Math.max(effectiveMinH, Math.round(bounds.height)));

  const minX = workArea.x;
  const maxX = workArea.x + workArea.width - width;
  const minY = workArea.y;
  const maxY = workArea.y + workArea.height - height;

  const x = Math.min(maxX, Math.max(minX, Math.round(bounds.x)));
  const y = Math.min(maxY, Math.max(minY, Math.round(bounds.y)));

  return { x, y, width, height };
}

export function computeCompactBounds(
  workArea: WindowBounds,
  size: WindowSize = DEFAULT_COMPACT_SIZE,
  margin: number = DEFAULT_COMPACT_MARGIN
): WindowBounds {
  const width = Math.min(size.width, workArea.width);
  const height = Math.min(size.height, workArea.height);

  const raw: WindowBounds = {
    x: workArea.x + workArea.width - width - margin,
    y: workArea.y + workArea.height - height - margin,
    width,
    height,
  };

  return clampWindowBounds(raw, workArea, {
    width: Math.min(MIN_WINDOW_WIDTH, width),
    height: Math.min(MIN_WINDOW_HEIGHT, height),
  });
}

export function toggleCompactState(
  currentState: WindowState,
  currentBounds: WindowBounds,
  workArea: WindowBounds,
  compactSize: WindowSize = DEFAULT_COMPACT_SIZE,
  margin: number = DEFAULT_COMPACT_MARGIN
): ToggleCompactResult {
  if (!currentState.isCompact) {
    return {
      nextState: {
        isCompact: true,
        previousBounds: { ...currentBounds },
      },
      bounds: computeCompactBounds(workArea, compactSize, margin),
    };
  }

  const fallbackBounds: WindowBounds = {
    x: workArea.x + (workArea.width - DEFAULT_EXPANDED_SIZE.width) / 2,
    y: workArea.y + (workArea.height - DEFAULT_EXPANDED_SIZE.height) / 2,
    width: DEFAULT_EXPANDED_SIZE.width,
    height: DEFAULT_EXPANDED_SIZE.height,
  };

  const restoreTarget = currentState.previousBounds ?? fallbackBounds;
  return {
    nextState: {
      isCompact: false,
      previousBounds: null,
    },
    bounds: clampWindowBounds(restoreTarget, workArea),
  };
}
