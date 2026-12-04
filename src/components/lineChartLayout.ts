/** Pure geometry for LineChart. Kept apart from the component so it can be tested without rendering. */

export interface Padding {
   left: number;
   right: number;
   top: number;
   bottom: number;
}

export interface ChartDatum {
   t: number;
   v: number;
}

export interface PlottedPoint extends ChartDatum {
   x: number;
   y: number;
}

export interface LineLayout {
   min: number;
   max: number;
   points: PlottedPoint[];
}

/**
 * The value domain for a series. A flat series is widened by 10% of its value (or 1 at zero).
 * A varying series gets 8% headroom. Series that start at zero or above never go below zero.
 */
export function yDomain(values: number[]): { min: number; max: number } {
   if (values.length === 0) return { min: 0, max: 1 };
   let lo = values[0];
   let hi = values[0];
   for (const v of values) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
   }
   const nonNegative = lo >= 0;
   let min: number;
   let max: number;
   if (lo === hi) {
      const delta = lo === 0 ? 1 : Math.abs(lo) * 0.1;
      min = lo - delta;
      max = hi + delta;
   } else {
      const headroom = (hi - lo) * 0.08;
      min = lo - headroom;
      max = hi + headroom;
   }
   if (nonNegative && min < 0) min = 0;
   return { min, max };
}

/** Maps data into the plot area. Higher values draw higher. Equal timestamps are centred. */
export function layoutLine(data: ChartDatum[], width: number, height: number, pad: Padding): LineLayout {
   const innerW = Math.max(0, width - pad.left - pad.right);
   const innerH = Math.max(0, height - pad.top - pad.bottom);
   const { min, max } = yDomain(data.map((p) => p.v));

   let tMin = Infinity;
   let tMax = -Infinity;
   for (const p of data) {
      if (p.t < tMin) tMin = p.t;
      if (p.t > tMax) tMax = p.t;
   }

   const xOf = (t: number) =>
      tMin === tMax ? pad.left + innerW / 2 : pad.left + ((t - tMin) / (tMax - tMin)) * innerW;
   const yOf = (v: number) => (max === min ? pad.top + innerH / 2 : pad.top + (1 - (v - min) / (max - min)) * innerH);

   return {
      min,
      max,
      points: data.map((p) => ({ t: p.t, v: p.v, x: xOf(p.t), y: yOf(p.v) })),
   };
}

export function linePath(points: { x: number; y: number }[]): string {
   return points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
}

/** Total length of the polyline through the points. 0 for none or one point. */
export function polylineLength(points: { x: number; y: number }[]): number {
   let total = 0;
   for (let i = 1; i < points.length; i++) {
      total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
   }
   return total;
}
