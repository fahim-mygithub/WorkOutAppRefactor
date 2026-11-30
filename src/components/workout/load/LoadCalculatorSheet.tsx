// LoadCalculatorSheet — "what do I put on the bar?" for one exercise. Read-only
// with respect to the workout: it receives each set's displayed weight and
// never touches set data. The only writes are to the lifter's load inventory
// (owned plates, bar weights, last bar/type per exercise).
//
// Layout (phone-first, 390px): title + set navigator (← Set 2 of 4 · 185 lbs →,
// also ArrowLeft/ArrowRight), type switch (Barbell / Dumbbell / Band), bar
// chips, the SVG visualizer, the answer as real text, then an editable
// "Your plates & bars" panel.
import * as React from 'react';
import { useReducedMotion } from 'framer-motion';
import { ChevronLeft, ChevronRight, Settings2 } from 'lucide-react';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import {
  ALL_PLATES,
  BANDS,
  BARS,
  bandRange,
  calculateBand,
  calculateBarbell,
  calculateDumbbell,
  dumbbellCount,
  dumbbellRack,
  fmtWeight,
  guessLoad,
  unitLabel,
  type BarId,
  type LoadKind,
  type LoadUnit,
} from '@/lib/loadCalculator';
import type { WorkoutExercise } from '../../../types/exercise';
import {
  barWeightSet,
  inventoryReset,
  lastBarChosen,
  lastKindChosen,
  loadExerciseKey,
  plateToggled,
} from '../../../store/slices/loadInventorySlice';
import { useLoadInventory } from './useLoadInventory';
import { BandVisualizer, BarbellVisualizer, DumbbellVisualizer } from './LoadVisualizer';
import './load.css';

export interface LoadCalculatorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exercise: WorkoutExercise | null;
  /** The weight shown for each set, same order as `exercise.sets`. */
  setWeights: number[];
  /** Set to open on (e.g. the current set). */
  initialSetIndex?: number;
  /** Shown under the set navigator, e.g. where the weights come from. */
  weightNote?: string;
}

const KINDS: Array<{ id: LoadKind; label: string }> = [
  { id: 'barbell', label: 'Barbell' },
  { id: 'dumbbell', label: 'Dumbbell' },
  { id: 'band', label: 'Band' },
];

const BAND_LABEL = Object.fromEntries(BANDS.map((b) => [b.id, b.label])) as Record<string, string>;

/** Display name used for the title and for guessing the bar. */
export function loadExerciseTitle(ex: WorkoutExercise): string {
  return ex.customTitle || ex.exercise.name;
}

/** Whether an exercise gets the load calculator button (see guessLoad). */
export function showLoadCalculator(ex: WorkoutExercise): boolean {
  const hasWeight = (ex.sets ?? []).some((s) => (s.weight ?? 0) > 0);
  return guessLoad(guessInput(ex), hasWeight) !== null;
}

function guessInput(ex: WorkoutExercise) {
  const name = [ex.customTitle, ex.exercise?.name].filter(Boolean).join(' ');
  return { name, equipment: ex.exercise?.equipment };
}

function Chip({
  pressed,
  onClick,
  children,
  label,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={label}
      onClick={onClick}
      className={cn(
        'inline-flex min-h-9 shrink-0 items-center gap-1 rounded-full px-3 text-body-sm font-semibold transition-colors duration-snap',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
        pressed ? 'bg-accent text-accent-fg' : 'bg-surface-raised text-ink-muted hover:text-ink',
      )}
    >
      {children}
    </button>
  );
}

function BarWeightField({
  label,
  value,
  unit,
  onCommit,
}: {
  label: string;
  value: number;
  unit: LoadUnit;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = React.useState(fmtWeight(value));
  React.useEffect(() => setDraft(fmtWeight(value)), [value]);
  const id = React.useId();
  return (
    <div className="flex items-center justify-between gap-3">
      <label htmlFor={id} className="text-body-sm text-ink-muted">
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <Input
          id={id}
          size="sm"
          type="number"
          inputMode="decimal"
          min={0}
          step="any"
          className="w-20 text-right"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            const n = Number.parseFloat(e.target.value);
            if (Number.isFinite(n) && n >= 0) onCommit(n);
          }}
          onBlur={() => setDraft(fmtWeight(value))}
        />
        <span className="w-5 text-caption text-ink-subtle">{unitLabel(unit)}</span>
      </div>
    </div>
  );
}

function LoadCalculatorBody({
  exercise,
  setWeights,
  initialSetIndex = 0,
  weightNote,
}: Omit<LoadCalculatorSheetProps, 'open' | 'onOpenChange' | 'exercise'> & { exercise: WorkoutExercise }) {
  const reduced = useReducedMotion() ?? false;
  const { inventory, dispatch } = useLoadInventory();
  const sets = exercise.sets ?? [];
  const total = sets.length;
  const title = loadExerciseTitle(exercise);
  const key = loadExerciseKey(exercise.exercise ?? { name: title });
  const guess = guessLoad(guessInput(exercise), setWeights.some((w) => w > 0));

  const [setIndex, setSetIndex] = React.useState(() =>
    Math.min(Math.max(initialSetIndex, 0), Math.max(total - 1, 0)),
  );
  const [showInventory, setShowInventory] = React.useState(false);

  const kind: LoadKind = inventory.lastKindByExercise[key] ?? guess?.kind ?? 'barbell';
  const barId: BarId = inventory.lastBarByExercise[key] ?? guess?.bar ?? 'olympic';

  const set = sets[setIndex];
  const unit: LoadUnit = set?.unit === 'kg' ? 'kg' : 'lbs';
  const u = unitLabel(unit);
  const target = setWeights[setIndex] ?? set?.weight ?? 0;

  const step = (d: -1 | 1) =>
    setSetIndex((i) => Math.min(Math.max(i + d, 0), Math.max(total - 1, 0)));

  // ArrowLeft / ArrowRight step sets while the sheet is open. Listened for on
  // the window (not the panel) because stepping onto the first/last set
  // disables that arrow button, which drops focus to <body>.
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = e.target instanceof Element ? e.target : null;
      if (t?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const d = e.key === 'ArrowLeft' ? -1 : 1;
      setSetIndex((i) => Math.min(Math.max(i + d, 0), Math.max(total - 1, 0)));
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [total]);

  const chooseKind = (k: LoadKind) => dispatch(lastKindChosen({ exerciseKey: key, kind: k }));
  const chooseBar = (b: BarId) => dispatch(lastBarChosen({ exerciseKey: key, bar: b }));

  const barWeight = inventory.barWeights[unit][barId] ?? 0;
  const barSpec = BARS.find((b) => b.id === barId) ?? BARS[0];
  const ownedPlates = inventory.plates[unit];

  const setLabel = total
    ? `Set ${setIndex + 1} of ${total} · ${target > 0 ? `${fmtWeight(target)} ${unit}` : 'no weight'}`
    : 'No sets';

  return (
    <div className="flex flex-col gap-4">
      <div>
        <SheetTitle className="text-title leading-tight">{title}</SheetTitle>
        <SheetDescription>Loading calculator</SheetDescription>
      </div>

      {/* Set navigator */}
      <div className="flex items-center justify-between gap-2 rounded-2xl bg-surface p-1.5">
        <IconButton
          variant="secondary"
          size="md"
          aria-label="Previous set"
          onClick={() => step(-1)}
          disabled={setIndex <= 0}
        >
          <ChevronLeft size={20} />
        </IconButton>
        <p aria-live="polite" className="min-w-0 truncate text-center font-num font-tabular text-body font-bold text-ink">
          {setLabel}
        </p>
        <IconButton
          variant="secondary"
          size="md"
          aria-label="Next set"
          onClick={() => step(1)}
          disabled={setIndex >= total - 1}
        >
          <ChevronRight size={20} />
        </IconButton>
      </div>
      {weightNote && <p className="-mt-2 text-caption text-ink-subtle">{weightNote}</p>}

      {/* Type switch — when the equipment guess is wrong */}
      <div role="group" aria-label="Equipment" className="grid grid-cols-3 gap-1 rounded-full bg-surface p-1">
        {KINDS.map((k) => (
          <button
            key={k.id}
            type="button"
            aria-pressed={kind === k.id}
            onClick={() => chooseKind(k.id)}
            className={cn(
              'min-h-9 rounded-full text-body-sm font-semibold transition-colors duration-snap',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              kind === k.id ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink',
            )}
          >
            {k.label}
          </button>
        ))}
      </div>

      {kind === 'barbell' && (
        <BarbellPanel
          target={target}
          unit={unit}
          barId={barId}
          barLabel={barSpec.label}
          barWeight={barWeight}
          barWeights={inventory.barWeights[unit]}
          plates={ownedPlates}
          reduced={reduced}
          onChooseBar={chooseBar}
        />
      )}
      {kind === 'dumbbell' && (
        <DumbbellPanel target={target} unit={unit} count={dumbbellCount(title)} reduced={reduced} />
      )}
      {kind === 'band' && (
        <BandPanel target={target} unit={unit} reduced={reduced} animKey={`${setIndex}`} />
      )}

      {/* Inventory editor */}
      <div className="rounded-2xl bg-surface">
        <button
          type="button"
          aria-expanded={showInventory}
          onClick={() => setShowInventory((v) => !v)}
          className="flex min-h-touch-min w-full items-center gap-2 rounded-2xl px-4 text-left text-body-sm font-semibold text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Settings2 size={16} aria-hidden="true" />
          Your plates & bars ({u})
        </button>
        {showInventory && (
          <div className="space-y-4 px-4 pb-4">
            <div>
              <p className="mb-2 text-caption font-semibold uppercase tracking-wide text-ink-subtle">Plates you have</p>
              <div className="flex flex-wrap gap-1.5">
                {ALL_PLATES[unit].map((p) => (
                  <Chip
                    key={p}
                    pressed={ownedPlates.includes(p)}
                    label={`${fmtWeight(p)} ${u} plate`}
                    onClick={() => dispatch(plateToggled({ unit, plate: p }))}
                  >
                    {fmtWeight(p)}
                  </Chip>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <p className="text-caption font-semibold uppercase tracking-wide text-ink-subtle">Bar weights</p>
              {BARS.filter((b) => b.id !== 'none').map((b) => (
                <BarWeightField
                  key={`${unit}-${b.id}`}
                  label={b.label}
                  unit={unit}
                  value={inventory.barWeights[unit][b.id]}
                  onCommit={(n) => dispatch(barWeightSet({ unit, bar: b.id, weight: n }))}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => dispatch(inventoryReset())}
              className="text-caption font-semibold text-ink-muted underline-offset-2 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Reset to a standard gym
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function PlateList({ perSide, u }: { perSide: number[]; u: string }) {
  return (
    <ul aria-label="Plates per side" className="flex flex-wrap gap-1.5">
      {perSide.map((p, i) => (
        <li
          key={`${i}-${p}`}
          className="rounded-full bg-surface-raised px-2.5 py-1 font-num font-tabular text-body-sm font-bold text-ink"
        >
          {fmtWeight(p)} {u}
        </li>
      ))}
    </ul>
  );
}

function BarbellPanel({
  target,
  unit,
  barId,
  barLabel,
  barWeight,
  barWeights,
  plates,
  reduced,
  onChooseBar,
}: {
  target: number;
  unit: LoadUnit;
  barId: BarId;
  barLabel: string;
  barWeight: number;
  barWeights: Record<BarId, number>;
  plates: number[];
  reduced: boolean;
  onChooseBar: (b: BarId) => void;
}) {
  const u = unitLabel(unit);
  const r = calculateBarbell({ target, bar: barWeight, plates, unit });
  const noBar = barId === 'none';
  const plateSum = (list: number[]) => list.map(fmtWeight).join(' + ');

  return (
    <>
      <div role="group" aria-label="Bar" className="-mx-6 flex gap-1.5 overflow-x-auto px-6 [scrollbar-width:none]">
        {BARS.map((b) => (
          <Chip key={b.id} pressed={b.id === barId} onClick={() => onChooseBar(b.id)} label={`${b.label}${b.id === 'none' ? '' : `, ${fmtWeight(barWeights[b.id])} ${u}`}`}>
            {b.short}
            {b.id !== 'none' && <span className="font-num font-tabular opacity-70">{fmtWeight(barWeights[b.id])}</span>}
          </Chip>
        ))}
      </div>

      <div className="rounded-2xl bg-surface px-2 py-3">
        <BarbellVisualizer
          perSide={r.perSide}
          unit={unit}
          barLabel={barLabel}
          barWeight={barWeight}
          noBar={noBar}
          reduced={reduced}
        />
      </div>

      <div className="space-y-2" data-testid="load-answer">
        {r.status === 'no-target' && <p className="text-body-sm text-ink-muted">No weight on this set yet.</p>}
        {r.status === 'below-bar' && (
          <p className="text-body-sm text-warning">
            {fmtWeight(target)} {u} is lighter than the {fmtWeight(barWeight)} {u} {barLabel.toLowerCase()}. Pick a
            lighter bar, or use dumbbells.
          </p>
        )}
        {r.status === 'nearest' && (
          <p className="text-body-sm text-warning">
            Can't make {fmtWeight(target)} {u} exactly with your plates.
            {r.below && ` Closest below: ${fmtWeight(r.below.total)} ${u}${r.shortfall > 0 ? ` (${fmtWeight(r.shortfall)} ${u} short)` : ''}.`}
            {r.above && ` Closest above: ${fmtWeight(r.above.total)} ${u} (${plateSum(r.above.perSide)} a side).`}
          </p>
        )}
        {(r.status === 'exact' || r.status === 'nearest') && (
          <>
            <p className="text-caption font-semibold uppercase tracking-wide text-ink-subtle">
              {r.status === 'nearest' ? `Load for ${fmtWeight(r.achieved)} ${u}, each side` : 'Each side'}
            </p>
            {r.perSide.length > 0 ? (
              <PlateList perSide={r.perSide} u={u} />
            ) : (
              <p className="text-body-sm text-ink">{noBar ? 'Nothing to load.' : 'Just the bar.'}</p>
            )}
            <p className="font-num font-tabular text-body-sm text-ink-muted">
              {noBar
                ? `2 × ${fmtWeight(r.perSide.reduce((s, p) => s + p, 0))} = ${fmtWeight(r.achieved)} ${u}`
                : `Bar ${fmtWeight(barWeight)} + 2 × ${fmtWeight(r.perSide.reduce((s, p) => s + p, 0))} = ${fmtWeight(r.achieved)} ${u}`}
            </p>
          </>
        )}
      </div>
    </>
  );
}

function DumbbellPanel({ target, unit, count, reduced }: { target: number; unit: LoadUnit; count: 1 | 2; reduced: boolean }) {
  const u = unitLabel(unit);
  const rack = dumbbellRack(unit);
  const r = calculateDumbbell({ target, unit, rack });
  return (
    <>
      <div className="rounded-2xl bg-surface px-2 py-3">
        <DumbbellVisualizer weight={r.perDumbbell} count={count} unit={unit} rackMax={rack[rack.length - 1]} reduced={reduced} />
      </div>
      <div className="space-y-1" data-testid="load-answer">
        {r.status === 'no-target' ? (
          <p className="text-body-sm text-ink-muted">No weight on this set yet.</p>
        ) : (
          <>
            <p className="text-body font-semibold text-ink">
              Grab {count === 2 ? '2 × ' : 'one '}
              <span className="font-num font-tabular">
                {fmtWeight(r.perDumbbell)} {u}
              </span>{' '}
              dumbbell{count === 2 ? 's' : ''}
            </p>
            {r.status === 'nearest' && (
              <p className="text-body-sm text-warning">
                {fmtWeight(target)} {u} isn't on a standard rack. Closest:{' '}
                {[r.below, r.above].filter((w): w is number => w !== undefined).map((w) => `${fmtWeight(w)} ${u}`).join(' or ')}.
              </p>
            )}
            <p className="text-caption text-ink-subtle">The set's weight is per dumbbell.</p>
          </>
        )}
      </div>
    </>
  );
}

function BandPanel({ target, unit, reduced, animKey }: { target: number; unit: LoadUnit; reduced: boolean; animKey: string }) {
  const u = unitLabel(unit);
  const r = calculateBand({ target, unit });
  const names = r.bands.map((b) => BAND_LABEL[b]).join(' + ');
  return (
    <>
      <div className="rounded-2xl bg-surface px-2 py-3">
        <BandVisualizer bands={r.bands} animKey={animKey} reduced={reduced} />
      </div>
      <div className="space-y-2" data-testid="load-answer">
        {r.status === 'no-target' ? (
          <p className="text-body-sm text-ink-muted">No weight on this set; pick a band by feel.</p>
        ) : (
          <>
            <p className="text-body font-semibold text-ink">
              {names}{' '}
              <span className="font-num font-tabular text-ink-muted">
                ≈ {fmtWeight(r.approx)} {u} ({fmtWeight(r.range.min)}–{fmtWeight(r.range.max)} {u})
              </span>
            </p>
            {r.status === 'over-range' && (
              <p className="text-body-sm text-warning">
                That's past what bands give. Add about {fmtWeight(r.remainder)} {u} with a bar or bodyweight.
              </p>
            )}
            {r.status === 'under-range' && (
              <p className="text-body-sm text-warning">That's lighter than the lightest band.</p>
            )}
          </>
        )}
        <p className="text-caption text-ink-subtle">Band resistance is approximate and varies by brand.</p>
        <ul aria-label="Band chart (approximate)" className="grid grid-cols-2 gap-x-4 gap-y-1">
          {BANDS.map((b) => {
            const range = bandRange(b.id, unit);
            return (
              <li key={b.id} className="flex justify-between text-caption text-ink-muted">
                <span>{b.label}</span>
                <span className="font-num font-tabular">
                  {fmtWeight(range.min)}–{fmtWeight(range.max)} {u}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </>
  );
}

export function LoadCalculatorSheet({ open, onOpenChange, exercise, ...rest }: LoadCalculatorSheetProps) {
  return (
    <Sheet open={open && exercise !== null} onOpenChange={onOpenChange}>
      <SheetContent className="load-calc mx-auto max-w-[480px]">
        {exercise && <LoadCalculatorBody key={exercise.id} exercise={exercise} {...rest} />}
      </SheetContent>
    </Sheet>
  );
}
