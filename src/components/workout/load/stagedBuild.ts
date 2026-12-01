// Staged "weight being added" build for the load visualizers, in the
// data-explainer style the owner pointed at (Claude Motion): elements enter
// one at a time in narrative order (bar / stack / sled first, then each plate
// heaviest first, the pin down to its hole, then the add-on), a running total
// counts up in step, and a short note annotates what just landed.
//
// The plan is pure: it takes what was on screen before and what should be on
// screen now, and returns a delay for every NEW (or moved) element, the
// counter keyframes and the notes. Kept elements are left alone, so changing
// one plate animates the difference, not the whole load again.
//
// Presets for this build live here (not in src/lib/motion.ts) and are derived
// from the shared tokens.
import { motion as motionTokens } from '@/lib/motion';

export interface BuildStage {
  /** Stable identity of the element on screen. */
  key: string;
  /** Changes when a stable element moves to a new place (e.g. the pin). */
  sig?: string;
  /** Weight it adds to the running total. */
  delta: number;
  /** What the note says once it lands ("+45 each side"); empty = no note. */
  note: string;
  /** Where the note sits, in SVG units. */
  anchor: { x: number; y: number };
}

export const STAGE = {
  /** How long one element takes to land. */
  enter: motionTokens.duration.smooth,
  /** How long the pin takes to travel down the stack. */
  travel: motionTokens.duration.slow,
  /** Gap between elements when there are few. */
  maxStep: 0.14,
  /** The last new element starts by this, so a full load lands within ~1.2 s. */
  budget: 0.9,
  /** How long a note stays before the next one replaces it. */
  noteHold: 0.32,
  ease: motionTokens.ease.springSoft,
  exit: motionTokens.duration.snap,
} as const;

/** Gap between successive new elements: shorter as the load grows. */
export function stageStep(count: number): number {
  return count > 1 ? Math.min(STAGE.maxStep, STAGE.budget / (count - 1)) : 0;
}

export interface BuildSnapshot {
  /** key → sig of what was on screen. */
  sigs: Record<string, string>;
  total: number;
}

export interface BuildNote {
  key: string;
  note: string;
  anchor: { x: number; y: number };
  delay: number;
  /** The newest element's note stays (settles) instead of fading. */
  last: boolean;
}

export interface BuildPlan {
  /** Identity of this plan (changes whenever the stages change). */
  id: string;
  total: number;
  /** New / moved keys in build order. */
  order: string[];
  /** Start delay (s) per new / moved key. Kept keys are absent. */
  delays: Record<string, number>;
  notes: BuildNote[];
  /** Running-total keyframes: values[0] is where the counter starts. */
  counter: { values: number[]; times: number[]; duration: number };
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const sigOf = (s: BuildStage) => s.sig ?? String(s.delta);

export function stagesId(stages: readonly BuildStage[]): string {
  return stages.map((s) => `${s.key}=${sigOf(s)}:${s.delta}`).join('|');
}

export function snapshotOf(stages: readonly BuildStage[]): BuildSnapshot {
  const sigs: Record<string, string> = {};
  for (const s of stages) sigs[s.key] = sigOf(s);
  return { sigs, total: round2(stages.reduce((t, s) => t + s.delta, 0)) };
}

/**
 * Plan the build from `prev` (null = first paint: everything is new) to
 * `stages` (in narrative order).
 */
export function planBuild(prev: BuildSnapshot | null, stages: readonly BuildStage[]): BuildPlan {
  const isNew = (s: BuildStage) => !prev || prev.sigs[s.key] !== sigOf(s);
  const fresh = stages.filter(isNew);
  const kept = stages.filter((s) => !isNew(s));
  const total = round2(stages.reduce((t, s) => t + s.delta, 0));
  const step = stageStep(fresh.length);

  const delays: Record<string, number> = {};
  let t = 0;
  for (const s of fresh) {
    delays[s.key] = round2(t);
    // The pin travels for longer; whatever follows waits for it to arrive.
    t = s.key === 'pin' ? t + STAGE.travel : t + step;
  }

  const start = prev ? prev.total : 0;
  let running = round2(kept.reduce((t, s) => t + s.delta, 0));
  const landsAt = (key: string) => delays[key] + (key === 'pin' ? STAGE.travel : STAGE.enter);

  let values: number[];
  let at: number[];
  if (fresh.length === 0) {
    // Only removals (or nothing): count straight to the new total.
    values = start === total ? [total] : [start, total];
    at = start === total ? [0] : [0, STAGE.enter];
  } else {
    values = [start];
    at = [0];
    for (const s of fresh) {
      running = round2(running + s.delta);
      values.push(running);
      at.push(Math.max(landsAt(s.key), at[at.length - 1]));
    }
  }
  const duration = at[at.length - 1];
  const times = at.map((t) => (duration > 0 ? round2(t / duration) : 0));

  const withNotes = fresh.filter((s) => s.note);
  const notes: BuildNote[] = withNotes.map((s, i) => ({
    key: s.key,
    note: s.note,
    anchor: s.anchor,
    delay: round2(landsAt(s.key) - STAGE.enter / 2),
    last: i === withNotes.length - 1,
  }));

  return {
    id: stagesId(stages),
    total,
    order: fresh.map((s) => s.key),
    delays,
    notes,
    counter: { values, times, duration: round2(duration) },
  };
}

// --- variants ------------------------------------------------------------------
// Each staged element is a motion element with `initial="hidden"`,
// `animate="shown"`, `exit="gone"` and `custom={delay}` from the plan.

type Offset = { x?: number; y?: number; scale?: number; scaleY?: number };

export function enterVariants(from: Offset) {
  const rest = {
    x: 0,
    y: 0,
    ...(from.scale !== undefined ? { scale: 1 } : {}),
    ...(from.scaleY !== undefined ? { scaleY: 1 } : {}),
  };
  return {
    hidden: { opacity: 0, ...from },
    shown: (delay: number = 0) => ({
      opacity: 1,
      ...rest,
      transition: { duration: STAGE.enter, ease: STAGE.ease, delay },
    }),
    gone: { opacity: 0, ...from, transition: { duration: STAGE.exit } },
  };
}

/** Plates slide onto a sleeve from its open end. */
export const slideVariants = (dir: 1 | -1) => enterVariants({ x: dir * 48 });
/** The bar, stack or sled settles into place. */
export const settleVariants = enterVariants({ scale: 0.96 });
/** Dumbbells drop in. */
export const dropVariants = enterVariants({ y: -14 });
/** Bands stretch from the anchor. */
export const stretchVariants = enterVariants({ scaleY: 0.45 });

/** A note fades in beside its element; all but the newest fade back out. */
export const noteVariants = {
  hidden: { opacity: 0, y: 4 },
  shown: (n: Pick<BuildNote, 'delay' | 'last'>) =>
    n.last
      ? { opacity: 1, y: 0, transition: { duration: STAGE.enter, ease: STAGE.ease, delay: n.delay } }
      : {
          opacity: [0, 1, 1, 0],
          y: 0,
          transition: { duration: STAGE.noteHold, times: [0, 0.3, 0.7, 1], delay: n.delay },
        },
  gone: { opacity: 0, transition: { duration: STAGE.exit } },
};
