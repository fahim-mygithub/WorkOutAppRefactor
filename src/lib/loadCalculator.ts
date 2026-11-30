// Load calculator: what to put on the bar, which dumbbells to grab, which
// bands to loop — for one set's target weight. Pure functions, no React.
//
// Conventions (checked against the rest of the app):
// - A set stores ONE `weight` number plus `unit` ('lbs' | 'kg'; missing = lbs).
// - For barbell / smith / plate-loaded work that number is the TOTAL load
//   (bar included).
// - For dumbbells it is PER DUMBBELL: `incrementStep('dumbbell')` in
//   src/lib/oneRepMax.ts is commented "per-dumbbell" (5 lb jumps, i.e. one
//   rack step), and the Build wizard labels the DB bench marker "Per dumbbell".
//   Sets have no per-hand field, so we read `weight` as the weight of each bell.
// - Bands: the weight is the target resistance; bands are approximate.

export type LoadUnit = 'lbs' | 'kg';
export type LoadKind = 'barbell' | 'dumbbell' | 'band';
export type BarId = 'olympic' | 'womens' | 'ez' | 'trap' | 'ssb' | 'smith' | 'none';

export interface BarSpec {
  id: BarId;
  label: string;
  short: string;
}

/** Bars in the order the selector shows them. */
export const BARS: readonly BarSpec[] = [
  { id: 'olympic', label: 'Olympic bar', short: 'Olympic' },
  { id: 'womens', label: "Women's bar", short: "Women's" },
  { id: 'ez', label: 'EZ curl bar', short: 'EZ curl' },
  { id: 'trap', label: 'Trap / hex bar', short: 'Trap' },
  { id: 'ssb', label: 'Safety squat bar', short: 'Safety squat' },
  { id: 'smith', label: 'Smith machine bar', short: 'Smith' },
  { id: 'none', label: 'No bar / plate-loaded machine', short: 'No bar' },
];

/** Default bar weights. Smith bars vary a lot (counterbalanced or not), so the
 *  lifter can set their own; kg values are the usual metric equivalents. */
export const DEFAULT_BAR_WEIGHTS: Readonly<Record<LoadUnit, Readonly<Record<BarId, number>>>> = {
  lbs: { olympic: 45, womens: 35, ez: 25, trap: 55, ssb: 65, smith: 25, none: 0 },
  kg: { olympic: 20, womens: 15, ez: 10, trap: 25, ssb: 30, smith: 10, none: 0 },
};

/** Every plate denomination the inventory editor offers, heaviest first. */
export const ALL_PLATES: Readonly<Record<LoadUnit, readonly number[]>> = {
  lbs: [45, 35, 25, 10, 5, 2.5, 1.25],
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
};

/** Plates a typical gym has (1.25 lb change plates are optional, off by default). */
export const DEFAULT_PLATES: Readonly<Record<LoadUnit, readonly number[]>> = {
  lbs: [45, 35, 25, 10, 5, 2.5],
  kg: [25, 20, 15, 10, 5, 2.5, 1.25],
};

export const unitLabel = (unit: LoadUnit): string => (unit === 'kg' ? 'kg' : 'lb');

/** "2.5", "45", "1.25" — no float noise, no trailing zeros. */
export function fmtWeight(n: number): string {
  return String(Math.round(n * 100) / 100);
}

// --- integer helpers (hundredths, so 1.25 and 2.5 are exact) -----------------

const SCALE = 100;
const toInt = (n: number): number => Math.round(n * SCALE);
const fromInt = (n: number): number => n / SCALE;
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

function cleanPlates(plates: readonly number[]): number[] {
  const set = new Set<number>();
  for (const p of plates) {
    if (Number.isFinite(p) && p > 0) set.add(toInt(p));
  }
  return [...set].sort((a, b) => b - a);
}

/** Greedy from heaviest; returns the plates (ints) and what is left over. */
function greedyInts(target: number, plates: number[]): { picked: number[]; left: number } {
  const picked: number[] = [];
  let left = target;
  for (const p of plates) {
    while (left >= p) {
      picked.push(p);
      left -= p;
    }
  }
  return { picked, left };
}

/**
 * Every per-side sum reachable with the owned plates (unlimited pairs of each),
 * up to `limit`. For each reachable sum keep the fewest-plates breakdown,
 * preferring heavier plates on ties — so the answer reads like a greedy load.
 */
function reachable(limit: number, plates: number[]): { step: number; count: Int32Array; pick: Int32Array } {
  const step = plates.reduce((g, p) => gcd(g, p), 0) || 1;
  const n = Math.floor(limit / step);
  const count = new Int32Array(n + 1).fill(-1);
  const pick = new Int32Array(n + 1).fill(0);
  count[0] = 0;
  for (let i = 1; i <= n; i++) {
    let best = -1;
    let bestPlate = 0;
    for (const p of plates) {
      // `plates` is heaviest first, so the first plate reaching the minimum wins ties.
      const j = i - p / step;
      if (j < 0 || count[j] < 0) continue;
      const c = count[j] + 1;
      if (best < 0 || c < best) {
        best = c;
        bestPlate = p;
      }
    }
    count[i] = best;
    pick[i] = bestPlate;
  }
  return { step, count, pick };
}

function rebuild(sumIdx: number, r: { step: number; pick: Int32Array }): number[] {
  const out: number[] = [];
  let i = sumIdx;
  while (i > 0) {
    const p = r.pick[i];
    out.push(p);
    i -= p / r.step;
  }
  return out.sort((a, b) => b - a);
}

// --- barbell -----------------------------------------------------------------

export interface PlateLoad {
  /** Plates on ONE side, heaviest first (closest to the collar first). */
  perSide: number[];
  /** Bar + both sides. */
  total: number;
}

export type BarbellStatus = 'exact' | 'nearest' | 'below-bar' | 'no-target';

export interface BarbellResult {
  status: BarbellStatus;
  target: number;
  unit: LoadUnit;
  bar: number;
  /** What to load: the exact answer, or the nearest achievable at/below the target. */
  perSide: number[];
  achieved: number;
  /** target − achieved (0 when exact). */
  shortfall: number;
  /** Nearest achievable totals either side of an unreachable target. */
  below?: PlateLoad;
  above?: PlateLoad;
}

export function calculateBarbell(input: {
  target: number;
  bar: number;
  plates: readonly number[];
  unit: LoadUnit;
}): BarbellResult {
  const { unit } = input;
  const bar = Number.isFinite(input.bar) && input.bar > 0 ? input.bar : 0;
  const target = Number.isFinite(input.target) ? input.target : 0;
  const base = { target, unit, bar };
  const emptyBar = { perSide: [] as number[], achieved: bar, shortfall: 0 };

  if (target <= 0) return { ...base, status: 'no-target', ...emptyBar };
  if (toInt(target) < toInt(bar)) return { ...base, status: 'below-bar', ...emptyBar };

  const plates = cleanPlates(input.plates);
  // Per side in hundredths (×2 avoids halving errors on odd totals).
  const sideTwice = toInt(target) - toInt(bar);
  const side = sideTwice / 2;
  const toLoad = (ints: number[]): PlateLoad => {
    const perSide = ints.map(fromInt);
    return { perSide, total: fromInt(toInt(bar) + 2 * ints.reduce((s, p) => s + p, 0)) };
  };

  if (sideTwice === 0) return { ...base, status: 'exact', ...emptyBar };

  // The plain greedy answer, when it lands exactly, is the answer.
  if (Number.isInteger(side) && plates.length > 0) {
    const g = greedyInts(side, plates);
    if (g.left === 0) {
      const load = toLoad(g.picked);
      return { ...base, status: 'exact', perSide: load.perSide, achieved: load.total, shortfall: 0 };
    }
  }

  if (plates.length === 0) {
    return {
      ...base,
      status: 'nearest',
      perSide: [],
      achieved: bar,
      shortfall: fromInt(toInt(target) - toInt(bar)),
      below: { perSide: [], total: bar },
    };
  }

  // Greedy missed (or the inventory has gaps): search the reachable sums.
  const limit = Math.ceil(side) + plates[0];
  const r = reachable(limit, plates);
  const lowIdx = Math.floor(side / r.step);
  let belowIdx = -1;
  for (let i = Math.min(lowIdx, r.count.length - 1); i >= 0; i--) {
    if (r.count[i] >= 0) {
      belowIdx = i;
      break;
    }
  }
  let aboveIdx = -1;
  for (let i = Math.ceil(side / r.step); i < r.count.length; i++) {
    if (r.count[i] >= 0) {
      aboveIdx = i;
      break;
    }
  }

  if (belowIdx >= 0 && belowIdx * r.step === side) {
    const load = toLoad(rebuild(belowIdx, r));
    return { ...base, status: 'exact', perSide: load.perSide, achieved: load.total, shortfall: 0 };
  }

  const below = toLoad(belowIdx >= 0 ? rebuild(belowIdx, r) : []);
  const above = aboveIdx >= 0 ? toLoad(rebuild(aboveIdx, r)) : undefined;
  return {
    ...base,
    status: 'nearest',
    perSide: below.perSide,
    achieved: below.total,
    shortfall: fromInt(toInt(target) - toInt(below.total)),
    below,
    ...(above ? { above } : {}),
  };
}

// --- dumbbell ----------------------------------------------------------------

/** A commercial rack: lb in 5s to 100 then 10s to 150; kg in 2.5s to 60. */
export function dumbbellRack(unit: LoadUnit): number[] {
  const out: number[] = [];
  if (unit === 'kg') {
    for (let w = 2.5; w <= 60; w += 2.5) out.push(w);
    return out;
  }
  for (let w = 5; w <= 100; w += 5) out.push(w);
  for (let w = 110; w <= 150; w += 10) out.push(w);
  return out;
}

export interface DumbbellResult {
  status: 'exact' | 'nearest' | 'no-target';
  target: number;
  unit: LoadUnit;
  /** The bell to grab (exact, else nearest at/below; else the lightest above). */
  perDumbbell: number;
  below?: number;
  above?: number;
}

/** `target` is the weight of EACH dumbbell (see the convention note at the top). */
export function calculateDumbbell(input: { target: number; unit: LoadUnit; rack?: readonly number[] }): DumbbellResult {
  const { unit } = input;
  const target = Number.isFinite(input.target) ? input.target : 0;
  const rack = [...(input.rack ?? dumbbellRack(unit))].sort((a, b) => a - b);
  if (target <= 0 || rack.length === 0) return { status: 'no-target', target, unit, perDumbbell: 0 };
  const t = toInt(target);
  const hit = rack.find((w) => toInt(w) === t);
  if (hit !== undefined) return { status: 'exact', target, unit, perDumbbell: hit };
  const below = [...rack].reverse().find((w) => toInt(w) < t);
  const above = rack.find((w) => toInt(w) > t);
  return {
    status: 'nearest',
    target,
    unit,
    perDumbbell: below ?? above ?? 0,
    ...(below !== undefined ? { below } : {}),
    ...(above !== undefined ? { above } : {}),
  };
}

/** Single-arm work uses one bell; everything else a pair. */
export function dumbbellCount(exerciseName: string): 1 | 2 {
  return /single[- ]arm|one[- ]arm|single[- ]hand|unilateral|\bsingle\b/i.test(exerciseName) ? 1 : 2;
}

// --- bands -------------------------------------------------------------------

export type BandId = 'yellow' | 'red' | 'blue' | 'green' | 'black';

export interface BandSpec {
  id: BandId;
  label: string;
  /** Approximate resistance range in lb at a typical working stretch. */
  minLbs: number;
  maxLbs: number;
}

// ASSUMPTION — approximate, not measured. Band colours and strengths vary by
// brand; these ranges loosely follow common 41" loop "power/pull-up band"
// charts (thin ~1/4" up to ~1-3/4" wide), re-mapped onto the app's own
// light→heavy colour order (BandColor in src/types/progression.ts:
// yellow < red < blue < green < black). The midpoint is used as the nominal
// resistance; combining bands adds their resistances. The UI labels all of
// this "approximate".
export const BANDS: readonly BandSpec[] = [
  { id: 'yellow', label: 'Yellow', minLbs: 5, maxLbs: 15 },
  { id: 'red', label: 'Red', minLbs: 15, maxLbs: 35 },
  { id: 'blue', label: 'Blue', minLbs: 25, maxLbs: 65 },
  { id: 'green', label: 'Green', minLbs: 50, maxLbs: 120 },
  { id: 'black', label: 'Black', minLbs: 60, maxLbs: 150 },
];

const LBS_PER_KG = 2.20462;

export function bandRange(id: BandId, unit: LoadUnit): { min: number; max: number; mid: number } {
  const b = BANDS.find((x) => x.id === id) ?? BANDS[0];
  const k = unit === 'kg' ? 1 / LBS_PER_KG : 1;
  const r = (n: number) => Math.round(n * k * 2) / 2; // to 0.5
  return { min: r(b.minLbs), max: r(b.maxLbs), mid: r(((b.minLbs + b.maxLbs) / 2)) };
}

export interface BandResult {
  status: 'match' | 'over-range' | 'under-range' | 'no-target';
  target: number;
  unit: LoadUnit;
  /** One band, or two (the same colour doubled, or two colours together). */
  bands: BandId[];
  /** Approximate combined resistance (sum of midpoints). */
  approx: number;
  range: { min: number; max: number };
  /** Over range: what is left to add with a bar or bodyweight. */
  remainder: number;
}

function bandCombos(unit: LoadUnit): Array<{ bands: BandId[]; approx: number; min: number; max: number }> {
  const out: Array<{ bands: BandId[]; approx: number; min: number; max: number }> = [];
  BANDS.forEach((a, i) => {
    const ra = bandRange(a.id, unit);
    out.push({ bands: [a.id], approx: ra.mid, min: ra.min, max: ra.max });
    BANDS.slice(i).forEach((b) => {
      const rb = bandRange(b.id, unit);
      // Heavier band first reads better ("Green + Red").
      const pair: BandId[] = [b.id, a.id];
      out.push({ bands: pair, approx: ra.mid + rb.mid, min: ra.min + rb.min, max: ra.max + rb.max });
    });
  });
  return out;
}

export function calculateBand(input: { target: number; unit: LoadUnit }): BandResult {
  const { unit } = input;
  const target = Number.isFinite(input.target) ? input.target : 0;
  const combos = bandCombos(unit);
  if (target <= 0) {
    return { status: 'no-target', target, unit, bands: [], approx: 0, range: { min: 0, max: 0 }, remainder: 0 };
  }
  // Nearest by nominal; on a tie prefer the single band (fewer to set up).
  let best = combos[0];
  for (const c of combos) {
    const d = Math.abs(c.approx - target);
    const bd = Math.abs(best.approx - target);
    if (d < bd || (d === bd && c.bands.length < best.bands.length)) best = c;
  }
  const heaviest = combos.reduce((m, c) => (c.approx > m.approx ? c : m), combos[0]);
  const lightest = combos.reduce((m, c) => (c.approx < m.approx ? c : m), combos[0]);
  let status: BandResult['status'] = 'match';
  let remainder = 0;
  if (target > heaviest.max) {
    status = 'over-range';
    best = heaviest;
    remainder = Math.round((target - heaviest.approx) * 2) / 2;
  } else if (target < lightest.min) {
    status = 'under-range';
    best = lightest;
  }
  return {
    status,
    target,
    unit,
    bands: best.bands,
    approx: best.approx,
    range: { min: best.min, max: best.max },
    remainder,
  };
}

// --- equipment → calculator --------------------------------------------------

const NOT_LOADABLE = new Set([
  'bodyweight',
  'cable',
  'cables',
  'machine',
  'kettlebell',
  'kettlebells',
  'trx',
  'recovery',
  'stretches',
  'cardio',
  'yoga',
  'medicine-ball',
  'medicine ball',
  'bosu-ball',
  'bosu ball',
  'vitruvian',
]);

export interface LoadGuess {
  kind: LoadKind;
  bar: BarId;
}

/** Best bar for a barbell movement, from its name. */
export function guessBar(exerciseName: string): BarId {
  const n = exerciseName.toLowerCase();
  if (/smith/.test(n)) return 'smith';
  if (/\bez\b|ez[- ]?bar|ez[- ]curl/.test(n)) return 'ez';
  if (/trap[- ]?bar|hex[- ]?bar/.test(n)) return 'trap';
  if (/safety[- ]?(squat)?[- ]?bar|\bssb\b/.test(n)) return 'ssb';
  return 'olympic';
}

/**
 * Which calculator an exercise opens with, or null when the button is hidden.
 * Shown for barbell, smith, plate-loaded, dumbbell and band work. Hidden for
 * cable / machine stacks (you pick a pin, there is nothing to calculate),
 * kettlebells, and bodyweight-style equipment. An unknown/empty equipment
 * value falls back to the name, then to "barbell" when a set carries weight.
 */
export function guessLoad(
  exercise: { name?: string; equipment?: string | null },
  hasWeight = false,
): LoadGuess | null {
  const name = exercise.name ?? '';
  const eq = (exercise.equipment ?? '').trim().toLowerCase();
  if (/smith/.test(eq) || /smith/i.test(name)) return { kind: 'barbell', bar: 'smith' };
  if (eq === 'barbell' || eq === 'barbells') return { kind: 'barbell', bar: guessBar(name) };
  if (eq === 'plate' || eq === 'plates' || eq === 'plate-loaded') return { kind: 'barbell', bar: 'none' };
  if (eq === 'dumbbell' || eq === 'dumbbells') return { kind: 'dumbbell', bar: 'olympic' };
  if (eq === 'band' || eq === 'bands') return { kind: 'band', bar: 'olympic' };
  if (eq && NOT_LOADABLE.has(eq)) return null;
  if (/dumbbell|\bdb\b/i.test(name)) return { kind: 'dumbbell', bar: 'olympic' };
  if (/\bband/i.test(name)) return { kind: 'band', bar: 'olympic' };
  if (/barbell|\bbar\b|ez[- ]?bar|trap[- ]?bar|hex[- ]?bar/i.test(name)) return { kind: 'barbell', bar: guessBar(name) };
  if (hasWeight) return { kind: 'barbell', bar: guessBar(name) };
  return null;
}
