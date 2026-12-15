/**
 * Ramped loads for compound lifts. A workout written from one target weight
 * ("Hip Thrust 3x10 @285") would otherwise repeat that weight on every set.
 * Compounds instead build up to it and past it:
 *   set 1  target − 5%   (270)
 *   set 2  target        (285)
 *   set 3  target + 5%   (300)
 *   set 4+ stay at the top weight
 * Accessories (curls, raises, extensions, machines for one joint) keep
 * straight sets.
 *
 * Kept in step with worker/src/data/compoundRamp.ts — the worker can't import
 * from src.
 */

/** Single-joint and carry/hold work: never ramped, even when a compound word appears ("Leg Press Calf Raise"). */
const ACCESSORY =
  /\b(curls?|extensions?|raises?|fly|flyes|flys|pushdowns?|push-downs?|kickbacks?|crossovers?|pec deck|calf|calves|wrist|shrugs?|abduct\w*|adduct\w*|crunch\w*|sit-?ups?|pallof|face pulls?|holds?|planks?|rollouts?|pullovers?|carry|carries)\b/i;

/** Multi-joint lifts loaded with a bar, dumbbells or a machine. */
const COMPOUND =
  /\b(squats?|deadlifts?|rdls?|romanian|good mornings?|hip thrusts?|glute bridges?|leg press|hack squat|lunges?|step-?ups?|bench press|chest press|floor press|incline press|decline press|overhead press|shoulder press|military press|push press|ohp|rows?|pulldowns?|pull-?ups?|chin-?ups?|dips?|cleans?|snatch(es)?|jerks?|thrusters?)\b/i;

export function isCompoundExercise(name: string): boolean {
  return !ACCESSORY.test(name) && COMPOUND.test(name);
}

const STEP = { lbs: 5, kg: 2.5 } as const;

const snap = (w: number, step: number) => Math.round(w / step) * step;

/**
 * Per-set weights for `sets` working sets around `target`. Flat weights when
 * there is nothing to ramp (one set, no load).
 */
export function rampedWeights(target: number, sets: number, unit: 'lbs' | 'kg' = 'lbs'): number[] {
  if (!(target > 0) || sets < 2) return Array.from({ length: Math.max(sets, 0) }, () => target);
  const step = STEP[unit];
  const lighter = Math.min(target, Math.max(step, snap(target * 0.95, step)));
  const heavier = snap(target * 1.05, step);
  return Array.from({ length: sets }, (_, i) => (i === 0 ? lighter : i === 1 ? target : heavier));
}

/**
 * The target weight behind a ramp written by rampedWeights (its 2nd set), so
 * one-line summaries ("3x10 Hip Thrust @285lbs") name the working weight, not
 * the lighter opener. Otherwise the first set's weight.
 */
export function summaryWeight(
  weights: ReadonlyArray<number | undefined>,
  unit: 'lbs' | 'kg' = 'lbs',
): number | undefined {
  const target = weights[1];
  if (target === undefined || weights.some((w) => w === undefined)) return weights[0];
  const ramp = rampedWeights(target, weights.length, unit);
  return ramp.every((w, i) => w === weights[i]) ? target : weights[0];
}
