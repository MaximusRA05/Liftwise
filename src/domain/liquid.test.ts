import { stretchFrame } from './liquid';

describe('stretchFrame', () => {
  it('rests at from at t=0 and at to at t=1', () => {
    expect(stretchFrame(0, 100, 80, 0)).toEqual({ left: 0, width: 80, scaleY: 1 });
    const end = stretchFrame(0, 100, 80, 1);
    expect(end.left).toBeCloseTo(100);
    expect(end.width).toBeCloseTo(80);
    expect(end.scaleY).toBeCloseTo(1);
  });

  it('leading edge reaches the target by t=0.45 when moving right', () => {
    const f = stretchFrame(0, 100, 80, 0.45);
    expect(f.left + f.width).toBeCloseTo(180);
    expect(f.left).toBeLessThan(100);
  });

  it('mirrors when moving left: left edge leads', () => {
    const f = stretchFrame(100, 0, 80, 0.45);
    expect(f.left).toBeCloseTo(0);
    expect(f.left + f.width).toBeGreaterThan(80);
  });

  it('thins to 0.78 at the midpoint', () => {
    expect(stretchFrame(0, 100, 80, 0.5).scaleY).toBeCloseTo(0.78);
  });

  it('never gets narrower than the pill', () => {
    for (let t = 0; t <= 1; t += 0.05) expect(stretchFrame(0, 300, 80, t).width).toBeGreaterThanOrEqual(80 - 1e-9);
  });

  it('stays still when from === to', () => {
    expect(stretchFrame(40, 40, 80, 0.5)).toEqual({ left: 40, width: 80, scaleY: 1 });
  });

  it('clamps t outside 0..1', () => {
    expect(stretchFrame(0, 100, 80, -0.2)).toEqual(stretchFrame(0, 100, 80, 0));
    expect(stretchFrame(0, 100, 80, 1.3)).toEqual(stretchFrame(0, 100, 80, 1));
  });

  it('retargets mid-stretch without a jump: a new move starts from the current stretched shape', () => {
    const mid = stretchFrame(0, 200, 80, 0.4); // stretched, moving right
    const start = stretchFrame(mid.left, 0, 80, 0, mid.width); // tap back to the first slot
    expect(start.left).toBeCloseTo(mid.left);
    expect(start.width).toBeCloseTo(mid.width);
    const end = stretchFrame(mid.left, 0, 80, 1, mid.width);
    expect(end.left).toBeCloseTo(0);
    expect(end.width).toBeCloseTo(80);
  });
});
