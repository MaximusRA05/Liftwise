/** Distance (fraction of sheet height) past which a released drag closes the sheet. */
export const SHEET_CLOSE_FRACTION = 0.25;
/** Downward flick speed (px/s) that closes the sheet regardless of distance. */
export const SHEET_CLOSE_VELOCITY = 900;

/** Whether a released downward drag of the bottom sheet should close it. */
export function sheetShouldClose(dragPx: number, velocityY: number, sheetHeight: number): boolean {
  'worklet';
  if (velocityY > SHEET_CLOSE_VELOCITY) return dragPx > 0;
  if (velocityY < -SHEET_CLOSE_VELOCITY) return false;
  return dragPx > sheetHeight * SHEET_CLOSE_FRACTION;
}
