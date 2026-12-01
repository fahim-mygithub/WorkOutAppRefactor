// React side of the staged build (see stagedBuild.ts): the hook that keeps the
// previous snapshot, the running-total counter, the notes layer and the frame
// that puts the counter above a visualizer.
import * as React from 'react';
import { AnimatePresence, animate, motion as fmotion } from 'framer-motion';
import { fmtWeight, unitLabel, type LoadUnit } from '@/lib/loadCalculator';
import {
  noteVariants,
  planBuild,
  snapshotOf,
  stagesId,
  type BuildPlan,
  type BuildSnapshot,
  type BuildStage,
} from './stagedBuild';

/**
 * The plan for the current stages, relative to what was on screen before.
 * Re-planned only when the stages change; unrelated re-renders keep the plan
 * (and so never restart the build).
 */
export function useStagedBuild(stages: readonly BuildStage[]): BuildPlan {
  const id = stagesId(stages);
  const [memo, setMemo] = React.useState<{ id: string; snap: BuildSnapshot; plan: BuildPlan }>(() => ({
    id,
    snap: snapshotOf(stages),
    plan: planBuild(null, stages),
  }));
  if (memo.id === id) return memo.plan;
  // Stages changed: plan from the previous snapshot (React's "adjust state
  // while rendering" pattern; the re-render happens before paint).
  const plan = planBuild(memo.snap, stages);
  setMemo({ id, snap: snapshotOf(stages), plan });
  return plan;
}

function formatTotal(v: number, unit: LoadUnit, approx: boolean, final: boolean): string {
  // In between, whole numbers; the final value exactly (e.g. 187.5).
  return `${approx ? '≈ ' : ''}${fmtWeight(final ? v : Math.round(v))} ${unitLabel(unit)}`;
}

/** The running total: counts through the plan's keyframes, in step with the build. */
export function LoadCounter({
  plan,
  unit,
  reduced,
  approx = false,
}: {
  plan: BuildPlan;
  unit: LoadUnit;
  reduced: boolean;
  approx?: boolean;
}) {
  const ref = React.useRef<HTMLSpanElement>(null);
  const shown = React.useRef<number | null>(null);
  const { values, times, duration } = plan.counter;

  // The text is owned here, not by React children, so the per-frame writes
  // never fight reconciliation. Layout effect: the right number before paint.
  React.useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const settle = () => {
      shown.current = plan.total;
      node.textContent = formatTotal(plan.total, unit, approx, true);
    };
    if (reduced || duration <= 0 || values.length < 2) {
      settle();
      return;
    }
    // Start from what is on screen if a previous build was interrupted.
    const from = shown.current ?? values[0];
    node.textContent = formatTotal(from, unit, approx, from === values[0]);
    const controls = animate(from, [from, ...values.slice(1)], {
      duration,
      times,
      ease: 'easeOut',
      onUpdate: (v) => {
        shown.current = v;
        node.textContent = formatTotal(v, unit, approx, false);
      },
      onComplete: settle,
    });
    return () => controls.stop();
  }, [plan, unit, approx, reduced, values, times, duration]);

  return (
    <span
      ref={ref}
      data-testid="load-counter"
      data-final={plan.total}
      className="font-num font-tabular text-body font-bold text-ink"
    />
  );
}

/** Notes beside the newest element (SVG layer). Nothing under reduced motion. */
export function StageNotes({ plan, reduced }: { plan: BuildPlan; reduced: boolean }) {
  if (reduced) return null;
  return (
    <g aria-hidden="true" data-notes="">
      <AnimatePresence>
        {plan.notes.map((n) => (
          <fmotion.text
            key={`${plan.id}#${n.key}`}
            data-note={n.key}
            x={n.anchor.x}
            y={n.anchor.y}
            textAnchor="middle"
            className="font-num"
            style={{ fill: 'hsl(var(--ink))', fontSize: 11, fontWeight: 700 }}
            variants={noteVariants}
            custom={n}
            initial="hidden"
            animate="shown"
            exit="gone"
          >
            {n.note}
          </fmotion.text>
        ))}
      </AnimatePresence>
    </g>
  );
}

/** Caption + running total above a visualizer. */
export function StageFrame({
  caption,
  plan,
  unit,
  reduced,
  approx,
  children,
}: {
  caption: string;
  plan: BuildPlan;
  unit: LoadUnit;
  reduced: boolean;
  approx?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      {/* Decorative: the answer below is the real text. */}
      <div aria-hidden="true" className="flex items-baseline justify-between gap-2 px-2">
        <span className="text-caption font-semibold uppercase tracking-wide text-ink-subtle">{caption}</span>
        <LoadCounter plan={plan} unit={unit} reduced={reduced} approx={approx} />
      </div>
      {children}
    </div>
  );
}
