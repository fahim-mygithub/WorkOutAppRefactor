import { describe, it, expect } from 'vitest';
import {
  ALL_PLATES,
  DEFAULT_MACHINE,
  DEFAULT_PLATES,
  calculateBand,
  calculateBarbell,
  calculateDumbbell,
  calculatePlateMachine,
  calculateStack,
  dumbbellCount,
  dumbbellRack,
  fmtWeight,
  guessBar,
  guessLoad,
  guessLoadKind,
  guessMachineType,
  normalizeMachine,
  stackPins,
} from './loadCalculator';

const LB = [...DEFAULT_PLATES.lbs];
const KG = [...DEFAULT_PLATES.kg];

describe('calculateBarbell (lb)', () => {
  it('225 on a 45 bar is two 45s a side', () => {
    const r = calculateBarbell({ target: 225, bar: 45, plates: LB, unit: 'lbs' });
    expect(r.status).toBe('exact');
    expect(r.perSide).toEqual([45, 45]);
    expect(r.achieved).toBe(225);
    expect(r.shortfall).toBe(0);
  });

  it('135 on a 45 bar is one 45 a side', () => {
    expect(calculateBarbell({ target: 135, bar: 45, plates: LB, unit: 'lbs' }).perSide).toEqual([45]);
  });

  it('190 on a 45 bar is 45 + 25 + 2.5 a side (the real greedy answer)', () => {
    const r = calculateBarbell({ target: 190, bar: 45, plates: LB, unit: 'lbs' });
    expect(r.status).toBe('exact');
    expect(r.perSide).toEqual([45, 25, 2.5]);
  });

  it('a target equal to the bar is the empty bar', () => {
    const r = calculateBarbell({ target: 45, bar: 45, plates: LB, unit: 'lbs' });
    expect(r.status).toBe('exact');
    expect(r.perSide).toEqual([]);
  });

  it('a target below the bar says so', () => {
    const r = calculateBarbell({ target: 40, bar: 45, plates: LB, unit: 'lbs' });
    expect(r.status).toBe('below-bar');
    expect(r.achieved).toBe(45);
  });

  it('no weight is no-target', () => {
    expect(calculateBarbell({ target: 0, bar: 45, plates: LB, unit: 'lbs' }).status).toBe('no-target');
  });

  it('an unreachable target gives the nearest below and above', () => {
    // 187.5 needs 71.25 a side; without 1.25s the closest are 70 and 72.5.
    const r = calculateBarbell({ target: 187.5, bar: 45, plates: LB, unit: 'lbs' });
    expect(r.status).toBe('nearest');
    expect(r.below).toEqual({ perSide: [45, 25], total: 185 });
    expect(r.above).toEqual({ perSide: [45, 25, 2.5], total: 190 });
    expect(r.perSide).toEqual([45, 25]);
    expect(r.shortfall).toBe(2.5);
  });

  it('owning 1.25s makes 187.5 exact', () => {
    const r = calculateBarbell({ target: 187.5, bar: 45, plates: [...ALL_PLATES.lbs], unit: 'lbs' });
    expect(r.status).toBe('exact');
    expect(r.perSide).toEqual([45, 25, 1.25]);
  });

  it('a missing plate changes the answer', () => {
    const no45 = LB.filter((p) => p !== 45);
    expect(calculateBarbell({ target: 225, bar: 45, plates: no45, unit: 'lbs' }).perSide).toEqual([35, 35, 10, 10]);

    const no2_5 = LB.filter((p) => p !== 2.5);
    const r = calculateBarbell({ target: 190, bar: 45, plates: no2_5, unit: 'lbs' });
    expect(r.status).toBe('nearest');
    expect(r.below?.total).toBe(185);
    expect(r.above?.total).toBe(195);
  });

  it('finds an exact load greedy would miss in a gappy inventory', () => {
    // Only 45/35/25: 60 a side is 35 + 25, which heaviest-first greedy misses.
    const r = calculateBarbell({ target: 165, bar: 45, plates: [45, 35, 25], unit: 'lbs' });
    expect(r.status).toBe('exact');
    expect(r.perSide).toEqual([35, 25]);
  });

  it('with no plates the nearest is the bar alone', () => {
    const r = calculateBarbell({ target: 135, bar: 45, plates: [], unit: 'lbs' });
    expect(r.status).toBe('nearest');
    expect(r.below?.total).toBe(45);
    expect(r.above).toBeUndefined();
  });

  it('a plate-loaded machine (no bar) splits the whole load', () => {
    expect(calculateBarbell({ target: 180, bar: 0, plates: LB, unit: 'lbs' }).perSide).toEqual([45, 45]);
  });
});

describe('calculateBarbell (kg)', () => {
  it('100 kg on a 20 kg bar is 25 + 15 a side', () => {
    const r = calculateBarbell({ target: 100, bar: 20, plates: KG, unit: 'kg' });
    expect(r.status).toBe('exact');
    expect(r.unit).toBe('kg');
    expect(r.perSide).toEqual([25, 15]);
  });

  it('62.5 kg on a 20 kg bar is 20 + 1.25 a side', () => {
    expect(calculateBarbell({ target: 62.5, bar: 20, plates: KG, unit: 'kg' }).perSide).toEqual([20, 1.25]);
  });

  it('kg target below a 15 kg bar', () => {
    expect(calculateBarbell({ target: 10, bar: 15, plates: KG, unit: 'kg' }).status).toBe('below-bar');
  });

  it('61 kg is unreachable: nearest 60 and 62.5', () => {
    const r = calculateBarbell({ target: 61, bar: 20, plates: KG, unit: 'kg' });
    expect(r.status).toBe('nearest');
    expect(r.below?.total).toBe(60);
    expect(r.above?.total).toBe(62.5);
  });
});

describe('calculateDumbbell', () => {
  it('rack: 5s to 100 then 10s (lb), 2.5s (kg)', () => {
    const lb = dumbbellRack('lbs');
    expect(lb.slice(0, 3)).toEqual([5, 10, 15]);
    expect(lb).toContain(100);
    expect(lb).not.toContain(105);
    expect(lb).toContain(110);
    expect(dumbbellRack('kg').slice(0, 3)).toEqual([2.5, 5, 7.5]);
  });

  it('an exact rack weight', () => {
    expect(calculateDumbbell({ target: 50, unit: 'lbs' })).toMatchObject({ status: 'exact', perDumbbell: 50 });
  });

  it('rounds to the nearest bells either side', () => {
    expect(calculateDumbbell({ target: 52.5, unit: 'lbs' })).toMatchObject({
      status: 'nearest',
      perDumbbell: 50,
      below: 50,
      above: 55,
    });
    expect(calculateDumbbell({ target: 105, unit: 'lbs' })).toMatchObject({ below: 100, above: 110 });
    expect(calculateDumbbell({ target: 21, unit: 'kg' })).toMatchObject({ below: 20, above: 22.5 });
  });

  it('beyond the rack ends', () => {
    expect(calculateDumbbell({ target: 200, unit: 'lbs' })).toMatchObject({ perDumbbell: 150, below: 150 });
    expect(calculateDumbbell({ target: 200, unit: 'lbs' }).above).toBeUndefined();
    expect(calculateDumbbell({ target: 2, unit: 'lbs' })).toMatchObject({ perDumbbell: 5, above: 5 });
  });

  it('no weight', () => {
    expect(calculateDumbbell({ target: 0, unit: 'lbs' }).status).toBe('no-target');
  });

  it('single-arm movements use one bell', () => {
    expect(dumbbellCount('Single-Arm Dumbbell Row')).toBe(1);
    expect(dumbbellCount('Dumbbell Bench Press')).toBe(2);
  });
});

describe('calculateBand', () => {
  it('picks the single band nearest the target', () => {
    // red ≈ 25, blue ≈ 45 (midpoints).
    expect(calculateBand({ target: 25, unit: 'lbs' })).toMatchObject({ status: 'match', bands: ['red'] });
    expect(calculateBand({ target: 45, unit: 'lbs' }).bands).toEqual(['blue']);
  });

  it('doubles or combines bands for heavier targets', () => {
    // black ≈ 105 + black ≈ 105 = 210.
    expect(calculateBand({ target: 210, unit: 'lbs' }).bands).toEqual(['black', 'black']);
    const r = calculateBand({ target: 130, unit: 'lbs' });
    expect(r.bands.length).toBe(2);
  });

  it('beyond every combination says add the rest to the bar or bodyweight', () => {
    const r = calculateBand({ target: 400, unit: 'lbs' });
    expect(r.status).toBe('over-range');
    expect(r.bands).toEqual(['black', 'black']);
    expect(r.remainder).toBe(400 - 210);
  });

  it('works in kg', () => {
    const r = calculateBand({ target: 11, unit: 'kg' });
    expect(r.unit).toBe('kg');
    expect(r.bands).toEqual(['red']);
  });

  it('no target', () => {
    expect(calculateBand({ target: 0, unit: 'lbs' }).status).toBe('no-target');
  });
});

describe('guessLoad / guessBar', () => {
  it('maps the exercise library equipment', () => {
    expect(guessLoad({ name: 'Barbell Bench Press', equipment: 'Barbell' })).toEqual({ kind: 'barbell', bar: 'olympic' });
    expect(guessLoad({ name: 'EZ Bar Curl', equipment: 'Barbell' })).toEqual({ kind: 'barbell', bar: 'ez' });
    expect(guessLoad({ name: 'Trap Bar Deadlift', equipment: 'Barbell' })?.bar).toBe('trap');
    expect(guessLoad({ name: 'Squat', equipment: 'Smith-Machine' })).toEqual({ kind: 'barbell', bar: 'smith' });
    expect(guessLoad({ name: 'Leg Press', equipment: 'Plate' })).toEqual({ kind: 'barbell', bar: 'none' });
    expect(guessLoad({ name: 'Curl', equipment: 'Dumbbells' })?.kind).toBe('dumbbell');
    expect(guessLoad({ name: 'Pull Apart', equipment: 'Band' })?.kind).toBe('band');
  });

  it('returns null for stacks, kettlebells, and bodyweight', () => {
    expect(guessLoad({ name: 'Lat Pulldown', equipment: 'Cables' }, true)).toBeNull();
    expect(guessLoad({ name: 'Chest Press', equipment: 'Machine' }, true)).toBeNull();
    expect(guessLoad({ name: 'Plank', equipment: 'Bodyweight' })).toBeNull();
    expect(guessLoad({ name: 'Swing', equipment: 'Kettlebells' }, true)).toBeNull();
  });

  it('falls back to the name, then to weight', () => {
    expect(guessLoad({ name: 'Incline DB Press', equipment: '' })?.kind).toBe('dumbbell');
    expect(guessLoad({ name: 'Bench Press' }, true)).toEqual({ kind: 'barbell', bar: 'olympic' });
    expect(guessLoad({ name: 'Bench Press' }, false)).toBeNull();
    expect(guessBar('Safety Squat Bar Squat')).toBe('ssb');
  });

  it('formats weights without float noise', () => {
    expect(fmtWeight(2.5)).toBe('2.5');
    expect(fmtWeight(0.1 + 0.2)).toBe('0.3');
    expect(fmtWeight(45)).toBe('45');
  });
});

describe('calculateStack (pin-loaded machines)', () => {
  it('125 with a 10 lb step: pin 12 = 120, nearest above pin 13 = 130', () => {
    const r = calculateStack({ target: 125, unit: 'lbs', settings: { step: 10 } });
    expect(r.status).toBe('nearest');
    expect(r.choice).toEqual({ pin: 12, addOn: 0, weight: 120 });
    expect(r.below).toEqual({ pin: 12, addOn: 0, weight: 120 });
    expect(r.above).toEqual({ pin: 13, addOn: 0, weight: 130 });
    expect(r.achieved).toBe(120);
    expect(r.shortfall).toBe(5);
    expect(r.pins).toBe(30);
  });

  it('a 5 lb add-on makes 125 exact: pin 12 + add-on', () => {
    const r = calculateStack({ target: 125, unit: 'lbs', settings: { step: 10, addOn: 5 } });
    expect(r.status).toBe('exact');
    expect(r.choice).toEqual({ pin: 12, addOn: 5, weight: 125 });
    expect(r.achieved).toBe(125);
  });

  it('uses the add-on only when it gets nearer', () => {
    expect(calculateStack({ target: 120, unit: 'lbs', settings: { addOn: 5 } }).choice).toEqual({ pin: 12, addOn: 0, weight: 120 });
    // 123: 122.5 (pin 12 + 2.5) is the closest at/below.
    const r = calculateStack({ target: 123, unit: 'lbs', settings: { addOn: 2.5 } });
    expect(r.choice).toEqual({ pin: 12, addOn: 2.5, weight: 122.5 });
    expect(r.above).toEqual({ pin: 13, addOn: 0, weight: 130 });
  });

  it('a start weight shifts every pin', () => {
    // Start 15, step 10: pin n = 15 + 10n, so 125 = pin 11.
    const r = calculateStack({ target: 125, unit: 'lbs', settings: { step: 10, start: 15, max: 315 } });
    expect(r.status).toBe('exact');
    expect(r.choice?.pin).toBe(11);
    expect(r.pins).toBe(30);
  });

  it('below the first pin offers the top plate', () => {
    const r = calculateStack({ target: 5, unit: 'lbs', settings: { step: 10 } });
    expect(r.status).toBe('nearest');
    expect(r.below).toBeUndefined();
    expect(r.choice).toEqual({ pin: 1, addOn: 0, weight: 10 });
    expect(r.shortfall).toBe(-5);
  });

  it('beyond the stack: the whole stack, and how much it falls short', () => {
    const r = calculateStack({ target: 350, unit: 'lbs', settings: { step: 10, max: 300 } });
    expect(r.status).toBe('beyond-stack');
    expect(r.choice).toEqual({ pin: 30, addOn: 0, weight: 300 });
    expect(r.heaviest).toBe(300);
    expect(r.shortfall).toBe(50);
    // With an add-on the very bottom is 305.
    const a = calculateStack({ target: 310, unit: 'lbs', settings: { addOn: 5 } });
    expect(a.status).toBe('beyond-stack');
    expect(a.choice).toEqual({ pin: 30, addOn: 5, weight: 305 });
  });

  it('defaults: 10 lb / 5 kg steps, 300 lb stack', () => {
    expect(calculateStack({ target: 120, unit: 'lbs' }).choice?.pin).toBe(12);
    expect(calculateStack({ target: 40, unit: 'kg' }).choice).toEqual({ pin: 8, addOn: 0, weight: 40 });
    expect(stackPins(DEFAULT_MACHINE.lbs)).toBe(30);
  });

  it('odd steps (7.5, 12.5) stay exact', () => {
    expect(calculateStack({ target: 90, unit: 'lbs', settings: { step: 7.5 } }).choice).toEqual({ pin: 12, addOn: 0, weight: 90 });
    expect(calculateStack({ target: 100, unit: 'lbs', settings: { step: 12.5 } }).choice?.pin).toBe(8);
  });

  it('two stacks split the set weight per side', () => {
    const r = calculateStack({ target: 120, unit: 'lbs', settings: { dual: true } });
    expect(r.perStack).toBe(60);
    expect(r.choice).toEqual({ pin: 6, addOn: 0, weight: 60 });
    expect(r.achieved).toBe(120);
    expect(r.heaviest).toBe(600);
  });

  it('no weight is no-target', () => {
    expect(calculateStack({ target: 0, unit: 'lbs' })).toMatchObject({ status: 'no-target', choice: null });
  });
});

describe('calculatePlateMachine', () => {
  it('two horns over a sled is the barbell maths with the sled as the bar', () => {
    // 270 on a 90 lb sled: 90 a side = 45 + 45.
    const r = calculatePlateMachine({ target: 270, sled: 90, plates: LB, unit: 'lbs', sides: 2 });
    expect(r.status).toBe('exact');
    expect(r.perSide).toEqual([45, 45]);
    expect(r.achieved).toBe(270);
    expect(r.sled).toBe(90);
  });

  it('a single horn carries the whole load', () => {
    // 100 with no sled on one horn: 45 + 45 + 10.
    const r = calculatePlateMachine({ target: 100, sled: 0, plates: LB, unit: 'lbs', sides: 1 });
    expect(r.status).toBe('exact');
    expect(r.perSide).toEqual([45, 45, 10]);
    expect(r.achieved).toBe(100);
  });

  it('single horn over a sled, with nearest totals in real units', () => {
    // 77.5 over a 25 sled on one horn = 52.5 → 45 + 5 + 2.5.
    expect(calculatePlateMachine({ target: 77.5, sled: 25, plates: LB, unit: 'lbs', sides: 1 }).perSide).toEqual([45, 5, 2.5]);
    // 76 is unreachable (2.5 steps): 75 below, 77.5 above.
    const r = calculatePlateMachine({ target: 76, sled: 25, plates: LB, unit: 'lbs', sides: 1 });
    expect(r.status).toBe('nearest');
    expect(r.below?.total).toBe(75);
    expect(r.above?.total).toBe(77.5);
    expect(r.achieved).toBe(75);
    expect(r.shortfall).toBe(1);
  });

  it('lighter than the sled says so', () => {
    expect(calculatePlateMachine({ target: 50, sled: 90, plates: LB, unit: 'lbs', sides: 2 }).status).toBe('below-sled');
  });
});

describe('machine settings and guesses', () => {
  it('normalizeMachine falls back to defaults for nonsense', () => {
    const m = normalizeMachine('lbs', { step: -1, max: Number.NaN, start: 15, sides: 3 as 1, type: 'x' as 'stack' });
    expect(m).toEqual({ ...DEFAULT_MACHINE.lbs, start: 15 });
  });

  it('guesses plate-loaded from equipment or name', () => {
    expect(guessMachineType({ name: 'Leg Press', equipment: 'Machine' })).toBe('plate');
    expect(guessMachineType({ name: 'Anything', equipment: 'Plate' })).toBe('plate');
    expect(guessMachineType({ name: 'Hack Squat' })).toBe('plate');
    expect(guessMachineType({ name: 'Lat Pulldown', equipment: 'Cables' })).toBe('stack');
  });

  it('stacks open the Machine calculator; everything else keeps its guess', () => {
    expect(guessLoadKind({ name: 'Chest Press', equipment: 'Machine' })).toBe('machine');
    expect(guessLoadKind({ name: 'Lat Pulldown', equipment: 'Cables' })).toBe('machine');
    expect(guessLoadKind({ name: 'Leg Press', equipment: 'Plate' })).toBe('barbell');
    expect(guessLoadKind({ name: 'Curl', equipment: 'Dumbbells' })).toBe('dumbbell');
    expect(guessLoadKind({ name: 'Plank', equipment: 'Bodyweight' })).toBeNull();
  });
});
