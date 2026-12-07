import React from 'react';

interface QrCodeVisualProps {
  value: string;
  size?: number;
}

/**
 * Deterministic visual QR matrix generated purely from `value` so it renders
 * crisply with zero external image requests and zero SSR hydration mismatches.
 */
export function QrCodeVisual({ value, size = 104 }: QrCodeVisualProps) {
  const grid = 15;
  const cells: boolean[][] = [];

  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const isFinderCell = (r: number, c: number) => {
    const inTopLeft = r < 5 && c < 5;
    const inTopRight = r < 5 && c >= grid - 5;
    const inBottomLeft = r >= grid - 5 && c < 5;
    if (!inTopLeft && !inTopRight && !inBottomLeft) return null;

    const lr = r >= grid - 5 ? r - (grid - 5) : r;
    const lc = c >= grid - 5 ? c - (grid - 5) : c;
    if (lr === 0 || lr === 4 || lc === 0 || lc === 4) return true;
    if (lr === 2 && lc === 2) return true;
    return false;
  };

  for (let r = 0; r < grid; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < grid; c++) {
      const finder = isFinderCell(r, c);
      if (finder !== null) {
        row.push(finder);
      } else {
        const bitSeed = (hash ^ (r * 31 + c * 17)) >>> 0;
        row.push(bitSeed % 3 !== 0);
      }
    }
    cells.push(row);
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${grid} ${grid}`}
      className="rounded-lg bg-white p-1.5 border border-slate-200 shrink-0"
      role="img"
      aria-label={`Verification QR code for ${value}`}
    >
      {cells.map((row, r) =>
        row.map((filled, c) =>
          filled ? (
            <rect
              key={`${r}-${c}`}
              x={c}
              y={r}
              width={0.92}
              height={0.92}
              rx={0.18}
              fill="#0f172a"
            />
          ) : null
        )
      )}
    </svg>
  );
}
