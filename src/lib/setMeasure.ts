/**
 * How an exercise's sets are measured: what you count (reps or seconds held)
 * and what loads it (a weight, a resistance-band tension number, or nothing).
 *
 *   Bench press      → reps · weight      "8×135"
 *   Plank            → time · bodyweight  "30s"
 *   DB head-grip hold→ time · weight      "30s×25"
 *   Band pull-apart  → reps · band        "12×B3"
 *
 * The choice lives on the exercise as an optional, possibly partial
 * `measure`; anything unset is inferred from the sets (a set with `time`
 * is timed, one with `band` is band-loaded) and then from the movement's
 * name and equipment, so older workouts keep reading as reps × weight.
 */

export type SetMetric = 'reps' | 'time';
export type SetLoad = 'weight' | 'band' | 'bodyweight';

export interface SetMeasure {
  metric: SetMetric;
  load: SetLoad;
}

export const DEFAULT_MEASURE: SetMeasure = { metric: 'reps', load: 'weight' };

/** Default target for a timed set with no seconds of its own. */
export const DEFAULT_HOLD_SECONDS = 30;
/**
 * Target seconds for a timed set: its own seconds, else its rep target read as
 * seconds (a hold written as "2x15-20" means 15-20 s; the parser's placeholder
 * count of 1 doesn't qualify), else DEFAULT_HOLD_SECONDS.
 */
export function holdSeconds(
  set: { time?: number | null; reps?: number | { min: number; max: number } | null; repMin?: number | null } | null | undefined,
): number {
  if (!set) return DEFAULT_HOLD_SECONDS;
  if ((set.time ?? 0) > 0) return set.time!;
  const reps = typeof set.reps === 'object' && set.reps ? set.reps.min : set.repMin ?? set.reps;
  return typeof reps === 'number' && reps > 1 ? reps : DEFAULT_HOLD_SECONDS;
}

/** Default tension for a band set with no level of its own. */
export const DEFAULT_BAND_LEVEL = 1;

const METRICS: readonly SetMetric[] = ['reps', 'time'];
const LOADS: readonly SetLoad[] = ['weight', 'band', 'bodyweight'];

export const isSetMetric = (v: unknown): v is SetMetric => METRICS.includes(v as SetMetric);
export const isSetLoad = (v: unknown): v is SetLoad => LOADS.includes(v as SetLoad);

/** Keeps only the valid fields of a stored measure (Firestore data is untyped). */
export function cleanMeasure(raw: unknown): Partial<SetMeasure> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  const out: Partial<SetMeasure> = {};
  if (isSetMetric(r.metric)) out.metric = r.metric;
  if (isSetLoad(r.load)) out.load = r.load;
  return out.metric || out.load ? out : undefined;
}

const TIMED_NAME = /\b(plank|planks|hold|holds|hang|hangs|wall[\s-]?sit|l[\s-]?sit|hollow[\s-]?body|isometric)\b/i;
// Olympic "hang" lifts are reps, not hangs.
const HANG_LIFT = /\bhang\s+(power\s+|squat\s+)?(clean|snatch|pull|high\s+pull)/i;
const BAND_WORD = /\b(band|bands|banded)\b/i;
const BODYWEIGHT_EQUIPMENT = /\b(body\s?weight|none|no equipment)\b/i;
const LOADED_WORD = /\b(dumbbell|dumbbells|db|kettlebell|kettlebells|kb|barbell|plate|plates|weighted|cable|machine|trap bar|ez bar)\b/i;

/** Best guess from the movement alone: "Plank" → time, "Band Pull Apart" → band. */
export function inferMeasureFromName(name: string, equipment = ''): SetMeasure {
  const text = `${name} ${equipment}`;
  const metric: SetMetric = TIMED_NAME.test(name) && !HANG_LIFT.test(name) ? 'time' : 'reps';
  let load: SetLoad = 'weight';
  if (BAND_WORD.test(text)) load = 'band';
  // Only timed movements default to bodyweight: a reps exercise keeps its
  // weight field (0 = bodyweight), so "Pull-up" can still be weighted.
  else if (metric === 'time' && (BODYWEIGHT_EQUIPMENT.test(equipment) || !LOADED_WORD.test(text))) {
    load = 'bodyweight';
  }
  return { metric, load };
}

interface MeasuredSetLike {
  time?: number | null;
  band?: number | null;
  weight?: number | null;
}

interface MeasuredExerciseLike {
  measure?: Partial<SetMeasure> | null;
  sets?: readonly MeasuredSetLike[] | null;
  /** A player exercise names its movement here… */
  exercise?: { name?: string; equipment?: string } | null;
  /** …a parsed/builder exercise directly. */
  name?: string;
  equipment?: string;
  customTitle?: string;
}

/**
 * The effective measure for an exercise: explicit fields first, then what its
 * sets carry, then the name/equipment guess.
 */
export function measureOf(ex: MeasuredExerciseLike | null | undefined): SetMeasure {
  if (!ex) return DEFAULT_MEASURE;
  const explicit = cleanMeasure(ex.measure) ?? {};
  const sets = ex.sets ?? [];
  const name = ex.exercise?.name ?? ex.name ?? ex.customTitle ?? '';
  const equipment = ex.exercise?.equipment ?? ex.equipment ?? '';
  const guess = inferMeasureFromName(name, equipment);

  const metric: SetMetric =
    explicit.metric ?? (sets.some((s) => (s.time ?? 0) > 0) ? 'time' : guess.metric);

  let load: SetLoad | undefined = explicit.load;
  if (!load && sets.some((s) => s.band != null)) load = 'band';
  if (!load && sets.some((s) => (s.weight ?? 0) > 0)) load = 'weight';
  if (!load) {
    // The guess's bodyweight only belongs to timed sets (see inferMeasureFromName).
    load = guess.load === 'bodyweight' && metric !== 'time' ? 'weight' : guess.load;
  }
  return { metric, load };
}

export const isStandardMeasure = (m: SetMeasure): boolean => m.metric === 'reps' && m.load === 'weight';

/**
 * Re-shapes sets for a new measure: timed sets get seconds, band sets get a
 * tension level, and fields the new measure doesn't use are dropped (a band
 * set's weight would otherwise count toward volume and 1RM).
 */
export function applyMeasureToSets<S extends Record<string, any>>(sets: readonly S[], measure: SetMeasure): S[] {
  return sets.map((set, i) => {
    const prev = i > 0 ? sets[i - 1] : undefined;
    const next: Record<string, any> = { ...set };
    if (measure.metric === 'time') {
      next.time = (set.time ?? 0) > 0 ? set.time : (prev?.time ?? 0) > 0 ? prev!.time : DEFAULT_HOLD_SECONDS;
    } else {
      // A hold carries a placeholder count (0 logged, 1 parsed); give it a real one back.
      const wasHold = (set.time ?? 0) > 0;
      delete next.time;
      if (typeof next.reps === 'number' && (next.reps <= 0 || (wasHold && next.reps <= 1))) next.reps = 10;
    }
    if (measure.load === 'band') {
      next.band = set.band ?? prev?.band ?? DEFAULT_BAND_LEVEL;
      delete next.weight;
      delete next.unit;
    } else {
      delete next.band;
      if (measure.load === 'bodyweight') {
        delete next.weight;
        delete next.unit;
      }
    }
    return next as S;
  });
}

const fmtNum = (n: number): string => String(Math.round(n * 100) / 100);

/** "45s", "1:30" — seconds as a hold readout. */
export function formatSeconds(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Compact set readout for chips and lists: "8×135", "30s×25", "12×B3", "45s". */
export function formatSetCompact(
  set: { reps?: number; weight?: number; time?: number; band?: number },
  measure: SetMeasure,
  repsText?: string,
): string {
  const count = measure.metric === 'time' ? formatSeconds(set.time ?? 0) : (repsText ?? fmtNum(set.reps ?? 0));
  if (measure.load === 'band' && set.band != null) return `${count}×B${fmtNum(set.band)}`;
  if (measure.load === 'weight' && (set.weight ?? 0) > 0) return `${count}×${fmtNum(set.weight!)}`;
  return count;
}

/** A logged history set, load first like the "Last time" line: "135×8", "25×30s", "B3×12", "45s". */
export function formatPerformedSet(set: {
  actualReps?: number;
  weight?: number;
  time?: number;
  band?: number;
}): string {
  const count = (set.time ?? 0) > 0 ? formatSeconds(set.time!) : `${set.actualReps ?? 0}`;
  if (set.band != null) return `B${fmtNum(set.band)}×${count}`;
  if ((set.weight ?? 0) > 0) return `${fmtNum(set.weight!)}×${count}`;
  return (set.time ?? 0) > 0 ? count : `${count} reps`;
}

/** Short words for pickers and labels. */
export const METRIC_LABEL: Record<SetMetric, string> = { reps: 'Reps', time: 'Seconds' };
export const LOAD_LABEL: Record<SetLoad, string> = { weight: 'Weight', band: 'Band', bodyweight: 'None' };
