import { describe, it, expect } from 'vitest';
import { barbellStages, stackStages } from './LoadVisualizer';
import { STAGE, planBuild, slideVariants, snapshotOf, stageStep } from './stagedBuild';

const bar225 = barbellStages({ perSide: [45, 45], unit: 'lbs', barWeight: 45 });

describe('planBuild', () => {
  it('builds a full load in narrative order: bar, then plates heaviest first', () => {
    const plan = planBuild(null, barbellStages({ perSide: [45, 25, 10], unit: 'lbs', barWeight: 45 }));
    expect(plan.order).toEqual(['bar:45', 'p0:45', 'p1:25', 'p2:10']);
    const delays = plan.order.map((k) => plan.delays[k]);
    expect(delays[0]).toBe(0);
    expect(delays).toEqual([...delays].sort((a, b) => a - b));
    expect(new Set(delays).size).toBe(delays.length);
    expect(plan.total).toBe(205);
  });

  it('the running total counts with each element: 0 → 45 → 135 → 225', () => {
    const plan = planBuild(null, bar225);
    expect(plan.counter.values).toEqual([0, 45, 135, 225]);
    expect(plan.counter.times[0]).toBe(0);
    expect(plan.counter.times[plan.counter.times.length - 1]).toBe(1);
    expect(plan.counter.times).toEqual([...plan.counter.times].sort((a, b) => a - b));
  });

  it('annotates each new element, the newest one settling', () => {
    const plan = planBuild(null, bar225);
    expect(plan.notes.map((n) => n.note)).toEqual(['Bar 45', '+45 each side', '+45 each side']);
    expect(plan.notes.map((n) => n.last)).toEqual([false, false, true]);
  });

  it('a full load lands in about 1.2 s, however many plates', () => {
    const heavy = barbellStages({ perSide: [45, 45, 45, 45, 45, 45, 45, 25, 10, 5, 2.5], unit: 'lbs', barWeight: 45 });
    const plan = planBuild(null, heavy);
    expect(plan.counter.duration).toBeLessThanOrEqual(1.2);
    expect(stageStep(1)).toBe(0);
    expect(stageStep(3)).toBe(STAGE.maxStep);
  });

  it('animates only the difference when one plate changes', () => {
    const prev = snapshotOf(bar225);
    const next = barbellStages({ perSide: [45, 45, 10], unit: 'lbs', barWeight: 45 });
    const plan = planBuild(prev, next);
    expect(plan.order).toEqual(['p2:10']);
    expect(plan.delays).toEqual({ 'p2:10': 0 });
    expect(plan.counter.values).toEqual([225, 245]);
    expect(plan.counter.duration).toBe(STAGE.enter);
    expect(plan.notes).toEqual([expect.objectContaining({ note: '+10 each side', last: true })]);
  });

  it('removing plates just counts down', () => {
    const plan = planBuild(snapshotOf(bar225), barbellStages({ perSide: [45], unit: 'lbs', barWeight: 45 }));
    expect(plan.order).toEqual([]);
    expect(plan.counter.values).toEqual([225, 135]);
    expect(plan.notes).toEqual([]);
  });

  it('a stack builds stack → pin → add-on, and the pin moves (not re-enters) on change', () => {
    const stages = stackStages({ pins: 30, step: 10, start: 0, choice: { pin: 12, addOn: 5, weight: 125 }, dual: false, unit: 'lbs' });
    const plan = planBuild(null, stages);
    expect(plan.order).toEqual(['stack:30:10:0:1', 'pin', 'addon:5']);
    expect(plan.counter.values).toEqual([0, 0, 120, 125]);
    expect(plan.notes.map((n) => n.note)).toEqual(['30 × 10', 'Pin 12', '+5 add-on']);
    // The add-on waits for the pin to arrive.
    expect(plan.delays['addon:5']).toBeGreaterThanOrEqual(plan.delays.pin + STAGE.travel - 0.001);

    const moved = planBuild(
      snapshotOf(stages),
      stackStages({ pins: 30, step: 10, start: 0, choice: { pin: 13, addOn: 5, weight: 135 }, dual: false, unit: 'lbs' }),
    );
    expect(moved.order).toEqual(['pin']);
    expect(moved.counter.values).toEqual([125, 135]);
  });

  it('plates slide in from the open end of their sleeve, with the planned delay', () => {
    const v = slideVariants(1);
    expect(v.hidden).toMatchObject({ opacity: 0, x: 48 });
    expect(v.shown(0.28)).toMatchObject({ opacity: 1, x: 0, transition: { delay: 0.28 } });
    expect(slideVariants(-1).hidden).toMatchObject({ x: -48 });
  });
});
