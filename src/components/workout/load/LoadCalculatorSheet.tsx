// LoadCalculatorSheet — "what do I put on the bar?" for one exercise. Read-only
// with respect to the workout: it receives each set's displayed weight and
// never touches set data. The only writes are to the lifter's load inventory
// (owned plates, bar weights, last bar/type per exercise).
//
// Layout (phone-first, 390px): title + set navigator (← Set 2 of 4 · 185 lbs →,
// also ArrowLeft/ArrowRight), type switch (Barbell / Dumbbell / Band /
// Machine), bar chips (or the machine type), the SVG visualizer, the answer as
// real text, a "This machine" settings panel for machines, then an editable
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
  DEFAULT_MACHINE,
  STACK_ADD_ONS,
  STACK_STEPS,
  bandRange,
  calculateBand,
  calculateBarbell,
  calculateDumbbell,
  calculatePlateMachine,
  calculateStack,
  dumbbellCount,
  dumbbellRack,
  fmtWeight,
  guessLoad,
  guessLoadKind,
  guessMachineType,
  normalizeMachine,
  unitLabel,
  type BarId,
  type LoadKind,
  type LoadUnit,
  type MachineSettings,
  type PinChoice,
} from '@/lib/loadCalculator';
import type { WorkoutExercise } from '../../../types/exercise';
import {
  barWeightSet,
  inventoryReset,
  lastBarChosen,
  lastKindChosen,
  loadExerciseKey,
  machineSettingsChanged,
  machineSettingsCleared,
  plateToggled,
} from '../../../store/slices/loadInventorySlice';
import { useLoadInventory } from './useLoadInventory';
import { BandVisualizer, BarbellVisualizer, DumbbellVisualizer, StackVisualizer } from './LoadVisualizer';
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
  { id: 'machine', label: 'Machine' },
];

const BAND_LABEL = Object.fromEntries(BANDS.map((b) => [b.id, b.label])) as Record<string, string>;

/** Display name used for the title and for guessing the bar. */
export function loadExerciseTitle(ex: WorkoutExercise): string {
  return ex.customTitle || ex.exercise.name;
}

/** Whether an exercise gets the load calculator button (see guessLoadKind). */
export function showLoadCalculator(ex: WorkoutExercise): boolean {
  const hasWeight = (ex.sets ?? []).some((s) => (s.weight ?? 0) > 0);
  return guessLoadKind(guessInput(ex), hasWeight) !== null;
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
  const hasWeight = setWeights.some((w) => w > 0);
  const guess = guessLoad(guessInput(exercise), hasWeight);

  const [setIndex, setSetIndex] = React.useState(() =>
    Math.min(Math.max(initialSetIndex, 0), Math.max(total - 1, 0)),
  );
  const [showInventory, setShowInventory] = React.useState(false);

  const kind: LoadKind = inventory.lastKindByExercise[key] ?? guessLoadKind(guessInput(exercise), hasWeight) ?? 'barbell';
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

  // "This machine": stored per exercise and unit, else defaults with the
  // machine type guessed from the equipment / name.
  const machineBase: MachineSettings = { ...DEFAULT_MACHINE[unit], type: guessMachineType(guessInput(exercise)) };
  const machine = normalizeMachine(unit, inventory.machineByExercise[key]?.[unit] ?? machineBase);
  const changeMachine = (patch: Partial<MachineSettings>) =>
    dispatch(machineSettingsChanged({ exerciseKey: key, unit, patch, base: machineBase }));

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
      <div role="group" aria-label="Equipment" className="grid grid-cols-4 gap-1 rounded-full bg-surface p-1">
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
        <BandPanel target={target} unit={unit} reduced={reduced} />
      )}
      {kind === 'machine' && (
        <MachinePanel
          target={target}
          unit={unit}
          settings={machine}
          plates={ownedPlates}
          reduced={reduced}
          onChange={changeMachine}
          onReset={() => dispatch(machineSettingsCleared({ exerciseKey: key, unit }))}
        />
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

function PlateList({ perSide, u, label = 'Plates per side' }: { perSide: number[]; u: string; label?: string }) {
  return (
    <ul aria-label={label} className="flex flex-wrap gap-1.5">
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

function BandPanel({ target, unit, reduced }: { target: number; unit: LoadUnit; reduced: boolean }) {
  const u = unitLabel(unit);
  const r = calculateBand({ target, unit });
  const names = r.bands.map((b) => BAND_LABEL[b]).join(' + ');
  return (
    <>
      <div className="rounded-2xl bg-surface px-2 py-3">
        <BandVisualizer bands={r.bands} unit={unit} reduced={reduced} />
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

// --- machines ------------------------------------------------------------------

const pinText = (c: PinChoice, u: string) =>
  `pin ${c.pin}${c.addOn > 0 ? ` + ${fmtWeight(c.addOn)} ${u} add-on` : ''} = ${fmtWeight(c.weight)} ${u}`;

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ id: T; label: string }>;
  onChange: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-full bg-surface p-1">
      {options.map((o) => (
        <button
          key={String(o.id)}
          type="button"
          aria-pressed={value === o.id}
          onClick={() => onChange(o.id)}
          className={cn(
            'min-h-9 rounded-full px-2 text-body-sm font-semibold transition-colors duration-snap',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
            value === o.id ? 'bg-surface-raised text-ink' : 'text-ink-muted hover:text-ink',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function MachinePanel({
  target,
  unit,
  settings,
  plates,
  reduced,
  onChange,
  onReset,
}: {
  target: number;
  unit: LoadUnit;
  settings: MachineSettings;
  plates: number[];
  reduced: boolean;
  onChange: (patch: Partial<MachineSettings>) => void;
  onReset: () => void;
}) {
  const u = unitLabel(unit);
  const [showSettings, setShowSettings] = React.useState(false);
  return (
    <>
      <Segmented<MachineSettings['type']>
        label="Machine type"
        value={settings.type}
        options={[
          { id: 'stack', label: 'Pin stack' },
          { id: 'plate', label: 'Plate-loaded' },
        ]}
        onChange={(type) => onChange({ type })}
      />
      {settings.type === 'stack' ? (
        <StackAnswer target={target} unit={unit} settings={settings} reduced={reduced} />
      ) : (
        <PlateMachineAnswer target={target} unit={unit} settings={settings} plates={plates} reduced={reduced} />
      )}

      <div className="rounded-2xl bg-surface">
        <button
          type="button"
          aria-expanded={showSettings}
          onClick={() => setShowSettings((v) => !v)}
          className="flex min-h-touch-min w-full items-center gap-2 rounded-2xl px-4 text-left text-body-sm font-semibold text-ink-muted hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
        >
          <Settings2 size={16} aria-hidden="true" />
          This machine ({u})
        </button>
        {showSettings && (
          <div className="space-y-4 px-4 pb-4">
            {settings.type === 'stack' ? (
              <>
                <div>
                  <p className="mb-2 text-caption font-semibold uppercase tracking-wide text-ink-subtle">Each pin adds</p>
                  <div role="group" aria-label="Pin step" className="flex flex-wrap gap-1.5">
                    {STACK_STEPS[unit].map((st) => (
                      <Chip
                        key={st}
                        pressed={settings.step === st}
                        label={`${fmtWeight(st)} ${u} per pin`}
                        onClick={() => onChange({ step: st })}
                      >
                        {fmtWeight(st)}
                      </Chip>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <BarWeightField
                    label="Pin step"
                    unit={unit}
                    value={settings.step}
                    onCommit={(n) => {
                      if (n > 0) onChange({ step: n });
                    }}
                  />
                  <BarWeightField label="Start weight" unit={unit} value={settings.start} onCommit={(n) => onChange({ start: n })} />
                  <BarWeightField
                    label="Whole stack"
                    unit={unit}
                    value={settings.max}
                    onCommit={(n) => {
                      if (n > 0) onChange({ max: n });
                    }}
                  />
                </div>
                <div>
                  <p className="mb-2 text-caption font-semibold uppercase tracking-wide text-ink-subtle">Add-on plate</p>
                  <div role="group" aria-label="Add-on plate" className="flex flex-wrap gap-1.5">
                    {STACK_ADD_ONS[unit].map((a) => (
                      <Chip
                        key={a}
                        pressed={settings.addOn === a}
                        label={a === 0 ? 'No add-on' : `${fmtWeight(a)} ${u} add-on`}
                        onClick={() => onChange({ addOn: a })}
                      >
                        {a === 0 ? 'None' : fmtWeight(a)}
                      </Chip>
                    ))}
                  </div>
                </div>
                <label className="flex min-h-9 items-center justify-between gap-3 text-body-sm text-ink-muted">
                  <span>
                    Two stacks (dual cable)
                    <span className="block text-caption text-ink-subtle">The set&apos;s weight is split per side.</span>
                  </span>
                  <input
                    type="checkbox"
                    className="size-5 accent-accent"
                    checked={settings.dual}
                    onChange={(e) => onChange({ dual: e.target.checked })}
                  />
                </label>
              </>
            ) : (
              <>
                <div className="space-y-1">
                  <BarWeightField label="Sled / starting weight" unit={unit} value={settings.sled} onCommit={(n) => onChange({ sled: n })} />
                  <p className="text-caption text-ink-subtle">
                    Varies by machine (a leg press sled is often 75–118 lb). Check its label and set it here.
                  </p>
                </div>
                <Segmented<1 | 2>
                  label="Horns"
                  value={settings.sides}
                  options={[
                    { id: 2, label: 'Both sides' },
                    { id: 1, label: 'One horn' },
                  ]}
                  onChange={(sides) => onChange({ sides })}
                />
              </>
            )}
            <button
              type="button"
              onClick={onReset}
              className="text-caption font-semibold text-ink-muted underline-offset-2 hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Reset this machine
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function StackAnswer({
  target,
  unit,
  settings,
  reduced,
}: {
  target: number;
  unit: LoadUnit;
  settings: MachineSettings;
  reduced: boolean;
}) {
  const u = unitLabel(unit);
  const r = calculateStack({ target, unit, settings });
  const each = settings.dual ? ' on each stack' : '';
  return (
    <>
      <div className="rounded-2xl bg-surface px-2 py-3">
        <StackVisualizer
          pins={r.pins}
          step={settings.step}
          start={settings.start}
          choice={r.choice}
          dual={settings.dual}
          unit={unit}
          reduced={reduced}
        />
      </div>
      <div className="space-y-1" data-testid="load-answer">
        {!r.choice ? (
          <p className="text-body-sm text-ink-muted">
            {r.pins === 0 ? 'Set up the stack under "This machine".' : 'No weight on this set yet.'}
          </p>
        ) : (
          <>
            {r.status === 'nearest' && (
              <p className="text-body-sm text-warning">
                Can&apos;t set {fmtWeight(target)} {u} exactly on this stack.
                {r.below && ` Closest below: ${pinText(r.below, u)}${each}.`}
                {r.above && ` Closest above: ${pinText(r.above, u)}${each}.`}
              </p>
            )}
            {r.status === 'beyond-stack' && (
              <p className="text-body-sm text-warning">
                {fmtWeight(target)} {u} is beyond the stack: it tops out at {fmtWeight(r.heaviest)} {u}. Use the whole
                stack, or a heavier machine.
              </p>
            )}
            <p className="text-body font-semibold text-ink">
              <span className="font-num font-tabular">Pin at {pinText(r.choice, u).replace(/^pin /, '')}</span>
              {each}
            </p>
            <p className="font-num font-tabular text-body-sm text-ink-muted">
              {settings.dual
                ? `2 × ${fmtWeight(r.choice.weight)} = ${fmtWeight(r.achieved)} ${u}`
                : `Plate ${r.choice.pin} from the top${settings.start > 0 ? `, ${fmtWeight(settings.start)} ${u} start` : ''}`}
              {r.shortfall > 0 && ` · ${fmtWeight(r.shortfall)} ${u} short`}
              {r.shortfall < 0 && ` · ${fmtWeight(-r.shortfall)} ${u} over`}
            </p>
          </>
        )}
      </div>
    </>
  );
}

function PlateMachineAnswer({
  target,
  unit,
  settings,
  plates,
  reduced,
}: {
  target: number;
  unit: LoadUnit;
  settings: MachineSettings;
  plates: number[];
  reduced: boolean;
}) {
  const u = unitLabel(unit);
  const r = calculatePlateMachine({ target, sled: settings.sled, plates, unit, sides: settings.sides });
  const two = settings.sides === 2;
  const sum = r.perSide.reduce((s, p) => s + p, 0);
  const plateSum = (list: number[]) => list.map(fmtWeight).join(' + ');
  const where = two ? 'a side' : 'on the horn';
  return (
    <>
      <div className="rounded-2xl bg-surface px-2 py-3">
        <BarbellVisualizer
          perSide={r.perSide}
          unit={unit}
          barLabel="Plate-loaded machine"
          barWeight={settings.sled}
          noBar
          sides={settings.sides}
          reduced={reduced}
        />
      </div>
      <div className="space-y-2" data-testid="load-answer">
        {r.status === 'no-target' && <p className="text-body-sm text-ink-muted">No weight on this set yet.</p>}
        {r.status === 'below-sled' && (
          <p className="text-body-sm text-warning">
            {fmtWeight(target)} {u} is lighter than the {fmtWeight(settings.sled)} {u} sled.
          </p>
        )}
        {r.status === 'nearest' && (
          <p className="text-body-sm text-warning">
            Can&apos;t make {fmtWeight(target)} {u} exactly with your plates.
            {r.below && ` Closest below: ${fmtWeight(r.below.total)} ${u}${r.shortfall > 0 ? ` (${fmtWeight(r.shortfall)} ${u} short)` : ''}.`}
            {r.above && ` Closest above: ${fmtWeight(r.above.total)} ${u} (${plateSum(r.above.perSide)} ${where}).`}
          </p>
        )}
        {(r.status === 'exact' || r.status === 'nearest') && (
          <>
            <p className="text-caption font-semibold uppercase tracking-wide text-ink-subtle">
              {r.status === 'nearest' ? `Load for ${fmtWeight(r.achieved)} ${u}, ` : ''}
              {two ? 'each side' : 'on the horn'}
            </p>
            {r.perSide.length > 0 ? (
              <PlateList perSide={r.perSide} u={u} label={two ? 'Plates per side' : 'Plates on the horn'} />
            ) : (
              <p className="text-body-sm text-ink">Nothing to load.</p>
            )}
            <p className="font-num font-tabular text-body-sm text-ink-muted">
              {`${settings.sled > 0 ? `Sled ${fmtWeight(settings.sled)} + ` : ''}${two ? '2 × ' : ''}${fmtWeight(sum)} = ${fmtWeight(r.achieved)} ${u}`}
            </p>
          </>
        )}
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
