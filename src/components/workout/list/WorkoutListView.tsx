import React, { useState } from 'react';
import { Check, Replace, Pencil, BookOpen, MessageCircle, Minus, Plus } from 'lucide-react';
import { effectiveEmphasis, type WorkoutExercise, type ActiveWorkout } from '../../../types/exercise';
import type { ExerciseHistory } from '../../../types/exerciseHistory';
import type { InSessionDecision } from '@/types/progression';
import { IconButton } from '@/components/ui/icon-button';
import { Modal, ModalContent, ModalTitle, ModalDescription } from '@/components/ui/modal';
import { EmphasisChip } from '../../plan/EmphasisChip';
import { prescribedFloor } from '@/lib/progression/setPrescription';
import { LoadCalculatorButton } from '../load/LoadCalculatorButton';
import { LoadCalculatorSheet, showLoadCalculator } from '../load/LoadCalculatorSheet';
import {
  groupWorkoutCards,
  getExerciseTag,
  exerciseNote,
  WEIGHT_STEP,
  nudgeWeight,
  nudgeReps,
  nudgeTime,
} from './workoutCardUtils';
import './ledger.css';
import { WarmupLine } from '../WarmupLine';
import { isRepeatLift, warmupSets } from '@/lib/warmup';
import { cn } from '@/lib/utils';
import type { SetExtras } from '../../SetInput';
import {
  DEFAULT_BAND_LEVEL,
  holdSeconds,
  measureOf,
  type SetLoad,
} from '@/lib/setMeasure';

/** One ledger stepper: − value + with a small unit caption. */
function LineStepper({
  noun,
  value,
  unit,
  accent = false,
  onNudge,
}: {
  noun: string;
  value: number;
  unit: string;
  accent?: boolean;
  onNudge: (dir: 1 | -1) => void;
}) {
  const btn =
    'h-[42px] w-[42px] rounded-[10px] bg-surface-raised text-ink hover:bg-surface-raised/80 flex items-center justify-center cursor-pointer transition-transform active:scale-95 border-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent';
  return (
    <div className="flex-1 flex items-center justify-between bg-surface-subtle rounded-xl p-1">
      <button type="button" aria-label={`Decrease ${noun}`} onClick={() => onNudge(-1)} className={btn}>
        <Minus size={16} strokeWidth={2.6} aria-hidden="true" />
      </button>
      <div className="text-center">
        <div
          className={cn(
            'text-[20px] font-extrabold font-num font-tabular leading-none',
            accent ? 'text-accent-2' : 'text-ink',
          )}
        >
          {value}
        </div>
        <div className="text-[10px] font-semibold text-ink-muted uppercase mt-0.5">{unit}</div>
      </div>
      <button type="button" aria-label={`Increase ${noun}`} onClick={() => onNudge(1)} className={btn}>
        <Plus size={16} strokeWidth={2.6} aria-hidden="true" />
      </button>
    </div>
  );
}

export interface WorkoutListViewProps {
  workout: ActiveWorkout;
  previousPerformances?: Record<string, ExerciseHistory | null>;
  appliedWeights?: Record<string, number>;
  suggestion?: {
    exerciseIndex: number;
    setIndex: number;
    decision: InSessionDecision;
  } | null;
  onCompleteSet: (
    exerciseIndex: number,
    setIndex: number,
    reps: number,
    weight: number,
    rir?: number,
    extras?: SetExtras,
  ) => void;
  onUncompleteSet: (exerciseIndex: number, setIndex: number) => void;
  onUpdateSet?: (
    exerciseIndex: number,
    setIndex: number,
    reps: number,
    weight: number,
    time?: number,
    band?: number,
  ) => void;
  onApplySuggestion?: (weight: number, exerciseId: string) => void;
  onKeepSuggestion?: () => void;
  onEditSets?: (exercise: WorkoutExercise) => void;
  onChangeExercise?: (exercise: WorkoutExercise) => void;
  onAskCoach?: (exercise: WorkoutExercise) => void;
  onFocusExercise?: (exerciseIndex: number) => void;
  recommendations?: Record<string, { recommendedWeight?: number; recommendedReps?: number }>;
}

export const WorkoutListView: React.FC<WorkoutListViewProps> = ({
  workout,
  appliedWeights,
  onCompleteSet,
  onUncompleteSet,
  onUpdateSet,
  onEditSets,
  onChangeExercise,
  onAskCoach,
  onFocusExercise,
  recommendations,
}) => {
  // Key of the currently open line for editing: `${cardId}-${lineIndex}`
  const [openLineKey, setOpenLineKey] = useState<string | null>(null);

  // Per-line edits: key -> { reps: number; weight: number; time?: number; band?: number }
  const [lineEdits, setLineEdits] = useState<
    Record<string, { reps: number; weight: number; time?: number; band?: number }>
  >({});

  // Instructions modal target exercise
  const [selectedInstructions, setSelectedInstructions] = useState<WorkoutExercise | null>(null);
  // Exercises whose notes are expanded past the 2-line preview.
  const [openNotes, setOpenNotes] = useState<Set<string>>(() => new Set());
  const toggleNote = (key: string) =>
    setOpenNotes((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Load calculator target (kept after close so the sheet can animate out).
  const [loadTarget, setLoadTarget] = useState<number | null>(null);
  const [loadOpen, setLoadOpen] = useState(false);

  const exercises = workout.exercises ?? [];
  const cardGroups = groupWorkoutCards(exercises);

  // The weight each line shows (including in-progress stepper edits), per
  // exercise and set, filled while the lines are built below so the load
  // calculator reads exactly what the list displays. Read-only.
  const shownWeights: Record<number, number[]> = {};

  return (
    <>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-28 pt-2 space-y-3 [scrollbar-width:none]">
        {cardGroups.map((card, cardIndex) => {
          // Flatten lines: interleave sets across exercises in this card
          const maxSets = Math.max(
            ...card.exercises.map((e) => e.sets?.length ?? 0),
            0,
          );

          const lines: Array<{
            exercise: WorkoutExercise;
            exerciseIndex: number;
            setIndex: number;
            set: WorkoutExercise['sets'][number];
            side: number;
            tag: string;
            lineKey: string;
            currentReps: number;
            currentWeight: number;
            currentTime: number;
            currentBand: number;
            unit: string;
            isTimed: boolean;
            load: SetLoad;
            isCompleted: boolean;
          }> = [];

          for (let round = 0; round < maxSets; round++) {
            card.exercises.forEach((ex, exInCardIdx) => {
              const set = ex.sets?.[round];
              if (!set) return;

              const exerciseIndex = card.exerciseIndices[exInCardIdx];
              const lineKey = `${ex.id || exerciseIndex}-s-${set.id || round}`;
              const measure = measureOf(ex);
              const isTimed = measure.metric === 'time';

              // A single exercise-level recommendation/applied weight must not flatten
              // sets the user (or plan) deliberately made different (e.g. 12/11/10).
              const sets = ex.sets ?? [];
              const repsVary = sets.some((s) => s.reps !== sets[0].reps);
              const weightsVary = sets.some((s) => (s.weight ?? 0) !== (sets[0].weight ?? 0));

              // Resolve initial weight & reps
              let defaultWeight = 0;
              if (set.completed && set.weight !== undefined) {
                defaultWeight = set.weight;
              } else if (weightsVary && set.weight && set.weight > 0) {
                defaultWeight = set.weight;
              } else if (appliedWeights?.[ex.exercise.id] !== undefined) {
                defaultWeight = appliedWeights[ex.exercise.id];
              } else if (set.weight && set.weight > 0) {
                defaultWeight = set.weight;
              } else if (recommendations?.[ex.exercise.id]?.recommendedWeight !== undefined) {
                defaultWeight = recommendations[ex.exercise.id].recommendedWeight!;
              }

              let defaultReps = 8;
              if (isTimed) {
                defaultReps = set.reps ?? 0;
              } else if (set.completed && set.reps !== undefined) {
                defaultReps = set.reps;
              } else if (repsVary && set.reps !== undefined && set.reps > 0) {
                defaultReps = prescribedFloor(set);
              } else if (recommendations?.[ex.exercise.id]?.recommendedReps !== undefined) {
                defaultReps = recommendations[ex.exercise.id].recommendedReps!;
              } else if (set.reps !== undefined && set.reps > 0) {
                defaultReps = prescribedFloor(set);
              }

              const defaultTime = (set.time ?? 0) > 0 ? set.time! : isTimed ? holdSeconds(set) : 0;
              const defaultBand = set.band ?? DEFAULT_BAND_LEVEL;
              // Band and no-load sets carry no pounds.
              if (measure.load !== 'weight') defaultWeight = 0;

              const edited = lineEdits[lineKey];
              const currentReps = edited?.reps ?? defaultReps;
              const currentWeight = edited?.weight ?? defaultWeight;
              const currentTime = edited?.time ?? defaultTime;
              const currentBand = edited?.band ?? defaultBand;
              (shownWeights[exerciseIndex] ??= [])[round] = currentWeight;

              lines.push({
                exercise: ex,
                exerciseIndex,
                setIndex: round,
                set,
                side: exInCardIdx === 0 ? 0 : 1,
                tag: getExerciseTag(exInCardIdx),
                lineKey,
                currentReps,
                currentWeight,
                currentTime,
                currentBand,
                unit: set.unit || 'lbs',
                isTimed,
                load: measure.load,
                isCompleted: Boolean(set.completed),
              });
            });
          }

          const isCardDone = lines.length > 0 && lines.every((l) => l.isCompleted);

          const handleToggleLine = (lineKey: string) => {
            setOpenLineKey((prev) => (prev === lineKey ? null : lineKey));
          };

          /** The seconds / band a line logs with, per its exercise's measure. */
          const extrasOf = (ln: (typeof lines)[number], time = ln.currentTime, band = ln.currentBand) => {
            if (!ln.isTimed && ln.load !== 'band') return undefined;
            const extras: SetExtras = {};
            if (ln.isTimed) extras.time = time;
            if (ln.load === 'band') extras.band = band;
            return extras;
          };

          const handleUpdateLine = (
            ln: (typeof lines)[number],
            patch: { reps?: number; weight?: number; time?: number; band?: number },
          ) => {
            const reps = patch.reps ?? ln.currentReps;
            const weight = patch.weight ?? ln.currentWeight;
            const extras = extrasOf(ln, patch.time ?? ln.currentTime, patch.band ?? ln.currentBand);
            setLineEdits((prev) => ({ ...prev, [ln.lineKey]: { reps, weight, ...extras } }));

            if (onUpdateSet) {
              if (extras?.band !== undefined) {
                onUpdateSet(ln.exerciseIndex, ln.setIndex, reps, weight, extras.time, extras.band);
              } else {
                onUpdateSet(ln.exerciseIndex, ln.setIndex, reps, weight, extras?.time);
              }
            } else if (ln.isCompleted) {
              if (extras) onCompleteSet(ln.exerciseIndex, ln.setIndex, reps, weight, undefined, extras);
              else onCompleteSet(ln.exerciseIndex, ln.setIndex, reps, weight, undefined);
            }
          };

          const handleLogCard = () => {
            if (lines.length === 0) return;
            setOpenLineKey(null);
            if (isCardDone) {
              // Undo all sets in this card
              lines.forEach((line) => {
                onUncompleteSet(line.exerciseIndex, line.setIndex);
              });
            } else {
              // Complete all not-yet-completed sets in this card in order
              lines.forEach((line) => {
                if (!line.isCompleted) {
                  const extras = extrasOf(line);
                  if (extras) {
                    onCompleteSet(
                      line.exerciseIndex,
                      line.setIndex,
                      line.isTimed ? 0 : line.currentReps,
                      line.currentWeight,
                      undefined,
                      extras,
                    );
                  } else {
                    onCompleteSet(
                      line.exerciseIndex,
                      line.setIndex,
                      line.currentReps,
                      line.currentWeight,
                      undefined,
                    );
                  }
                }
              });
            }
          };

          return (
            <section
              key={card.id || cardIndex}
              id={`workout-card-${cardIndex}`}
              data-exercise-index={card.firstExerciseIndex}
              onPointerDownCapture={() => onFocusExercise?.(card.firstExerciseIndex)}
              onFocusCapture={() => onFocusExercise?.(card.firstExerciseIndex)}
              className={cn(
                'shrink-0 rounded-[22px] p-4 transition-colors duration-smooth',
                isCardDone
                  ? 'bg-surface/50 border border-accent-2/20'
                  : 'bg-surface-subtle border border-hairline/20',
              )}
            >
              {/* Card Header: title(s) + compact action buttons */}
              <div className="flex flex-col gap-1.5 pb-2.5 px-0.5">
                {card.exercises.map((ex, exInCardIdx) => {
                  const exTitle = ex.customTitle || ex.exercise.name;
                  const exerciseIndex = card.exerciseIndices[exInCardIdx];
                  const shapeClass = exInCardIdx === 0 ? 'rounded-full' : 'rounded-[3px]';
                  const note = exerciseNote(ex.notes);
                  const noteKey = ex.id || String(exerciseIndex);
                  const noteOpen = openNotes.has(noteKey);
                  const warmup = isRepeatLift(exercises, exerciseIndex)
                    ? []
                    : warmupSets(ex, shownWeights[exerciseIndex]?.[0] ?? 0);

                  return (
                    <div
                      key={ex.id || exerciseIndex}
                      id={`workout-exercise-${exerciseIndex}`}
                      className="flex flex-col gap-1"
                    >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                        {card.isSuperset && (
                          <span
                            className={cn('shrink-0 w-2.5 h-2.5 bg-accent-2', shapeClass)}
                            aria-hidden="true"
                          />
                        )}
                        <h2
                          className={cn(
                            'text-[17px] font-extrabold font-display leading-tight line-clamp-2',
                            isCardDone ? 'text-accent-2' : 'text-ink',
                          )}
                        >
                          {exTitle}
                        </h2>
                        <EmphasisChip emphasis={effectiveEmphasis(ex)} />
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        {ex.exercise.instructions && ex.exercise.instructions.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setSelectedInstructions(ex)}
                            className="inline-flex items-center gap-1 text-caption font-semibold text-ink-muted hover:text-ink px-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                            aria-label={`How to perform ${exTitle}`}
                          >
                            <BookOpen size={13} aria-hidden="true" />
                            How to
                          </button>
                        )}
                        {measureOf(ex).load === 'weight' && showLoadCalculator(ex) && (
                          <LoadCalculatorButton
                            exerciseTitle={exTitle}
                            onClick={() => {
                              setLoadTarget(exerciseIndex);
                              setLoadOpen(true);
                            }}
                          />
                        )}
                        {onAskCoach && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`Ask coach about ${exTitle}`}
                            onClick={() => {
                              onFocusExercise?.(exerciseIndex);
                              onAskCoach(ex);
                            }}
                          >
                            <MessageCircle size={15} />
                          </IconButton>
                        )}
                        {onChangeExercise && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`Change exercise ${exTitle}`}
                            onClick={() => {
                              onFocusExercise?.(exerciseIndex);
                              onChangeExercise(ex);
                            }}
                          >
                            <Replace size={15} />
                          </IconButton>
                        )}
                        {onEditSets && (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            aria-label={`Edit sets for ${exTitle}`}
                            onClick={() => {
                              onFocusExercise?.(exerciseIndex);
                              onEditSets(ex);
                            }}
                          >
                            <Pencil size={15} />
                          </IconButton>
                        )}
                      </div>
                    </div>
                    {note && (
                      <button
                        type="button"
                        onClick={() => toggleNote(noteKey)}
                        aria-expanded={noteOpen}
                        aria-label={`${noteOpen ? 'Collapse' : 'Show all of'} the notes for ${exTitle}: ${note}`}
                        className="text-left text-[13px] leading-snug text-ink-muted rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                      >
                        <span className={cn('whitespace-pre-line', !noteOpen && 'line-clamp-2')}>{note}</span>
                      </button>
                    )}
                    <WarmupLine sets={warmup} />
                    </div>
                  );
                })}
              </div>

              {/* Ledger Lines */}
              <div className="space-y-0">
                {lines.map((ln, lineIdx) => {
                  const isOpen = openLineKey === ln.lineKey;
                  const showRail = lineIdx < lines.length - 1;
                  const setNumber = ln.setIndex + 1;
                  const isWeighted = ln.load === 'weight' && ln.currentWeight > 0;
                  const isBand = ln.load === 'band';
                  const exTitle = ln.exercise.customTitle || ln.exercise.exercise.name;

                  // Label for accessibility (includes Information + tag in supersets)
                  const tagPrefix = card.isSuperset ? `${ln.tag} (${exTitle}): ` : '';
                  const countText = ln.isTimed ? `${ln.currentTime} seconds` : `${ln.currentReps} reps`;
                  const loadText = isBand
                    ? `, band ${ln.currentBand}`
                    : isWeighted
                      ? `, ${ln.currentWeight} ${ln.unit}`
                      : '';
                  const accessibleLabel = `${tagPrefix}Set ${setNumber}: ${countText}${loadText}. Tap to edit.`;
                  const loadValue = isBand ? ln.currentBand : ln.currentWeight;
                  const loadUnit = isBand ? 'band' : ln.unit;

                  const nodeShape = ln.side === 0 ? 'rounded-full' : 'rounded-[4px]';

                  return (
                    <div key={ln.lineKey}>
                      <div className="flex items-stretch">
                        {/* Rail + Node */}
                        <div
                          className="shrink-0 w-[30px] flex flex-col items-center select-none"
                          aria-hidden="true"
                        >
                          <span
                            className={cn(
                              'mt-[15px] w-[18px] h-[18px] box-border flex items-center justify-center shrink-0 relative z-10 transition-colors duration-snap',
                              nodeShape,
                              ln.isCompleted
                                ? 'bg-accent-2 border-2 border-accent-2 text-surface'
                                : isOpen
                                  ? 'bg-surface-subtle border-2 border-accent ring-4 ring-accent/20'
                                  : 'bg-surface-subtle border-2 border-ink-subtle/50',
                            )}
                          >
                            {ln.isCompleted && (
                              <Check className="w-2.5 h-2.5 stroke-[4]" aria-hidden="true" />
                            )}
                          </span>
                          {showRail && (
                            <span
                              className={cn(
                                'flex-1 w-[2px] min-h-[8px] -mb-[15px] transition-colors duration-smooth',
                                isCardDone ? 'bg-accent-2/50' : 'bg-surface-raised',
                              )}
                            />
                          )}
                        </div>

                        {/* Line Button */}
                        <div className="flex-1 min-w-0">
                          <button
                            type="button"
                            aria-label={accessibleLabel}
                            aria-expanded={isOpen}
                            onClick={() => {
                              onFocusExercise?.(ln.exerciseIndex);
                              handleToggleLine(ln.lineKey);
                            }}
                            className={cn(
                              'w-full min-h-[48px] flex items-baseline border-0 bg-transparent py-3 text-left cursor-pointer transition-transform active:scale-[0.985]',
                              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg',
                            )}
                          >
                            {card.isSuperset && (
                              <span className="shrink-0 w-6 text-caption font-bold text-ink-subtle truncate mr-1.5">
                                {ln.tag}
                              </span>
                            )}

                            {ln.isTimed ? (
                              <span
                                className={cn(
                                  'shrink-0 flex items-baseline gap-1',
                                  isCardDone ? 'text-accent-2' : 'text-ink',
                                )}
                              >
                                <span className="text-[22px] font-extrabold font-num font-tabular tracking-tight leading-none">
                                  {ln.currentTime}
                                </span>
                                <span className="text-[13px] font-semibold opacity-70">Sec</span>
                              </span>
                            ) : (
                              <span
                                className={cn(
                                  'shrink-0 flex items-baseline gap-1',
                                  isCardDone ? 'text-accent-2' : 'text-ink',
                                )}
                              >
                                <span className="text-[22px] font-extrabold font-num font-tabular tracking-tight leading-none">
                                  {ln.currentReps}
                                </span>
                                <span className="text-[13px] font-semibold opacity-70">Reps</span>
                              </span>
                            )}

                            {(isWeighted || isBand) && (
                              <>
                                <span
                                  className={cn(
                                    'flex-1 h-0 mx-2.5 border-b-2 border-dotted',
                                    isCardDone ? 'border-accent-2/35' : 'border-surface-raised',
                                  )}
                                />
                                <span
                                  className={cn(
                                    'shrink-0 flex items-baseline gap-1',
                                    isCardDone ? 'text-accent-2' : 'text-ink',
                                  )}
                                >
                                  {isBand && (
                                    <span className="text-[13px] font-semibold opacity-70">Band</span>
                                  )}
                                  <span className="text-[22px] font-extrabold font-num font-tabular tracking-tight leading-none">
                                    {loadValue}
                                  </span>
                                  {!isBand && (
                                    <span className="text-[13px] font-semibold opacity-70">
                                      {loadUnit}
                                    </span>
                                  )}
                                </span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Inline Stepper Editor */}
                      {isOpen && (
                        <div className="pl-[30px] pb-2">
                          <div className="ledger-reveal motion-reduce:animate-none flex gap-2 bg-surface rounded-2xl p-2 mb-2">
                            {/* Load first (weight or band; none for bodyweight), then the count (reps or seconds). */}
                            {ln.load === 'weight' && (
                              <LineStepper
                                noun="weight"
                                value={ln.currentWeight}
                                unit={ln.unit}
                                onNudge={(dir) =>
                                  handleUpdateLine(ln, { weight: nudgeWeight(ln.currentWeight, dir, WEIGHT_STEP) })
                                }
                              />
                            )}
                            {isBand && (
                              <LineStepper
                                noun="band"
                                value={ln.currentBand}
                                unit="band"
                                onNudge={(dir) => handleUpdateLine(ln, { band: nudgeReps(ln.currentBand, dir) })}
                              />
                            )}
                            {ln.isTimed ? (
                              <LineStepper
                                noun="time"
                                value={ln.currentTime}
                                unit="sec"
                                accent
                                onNudge={(dir) => handleUpdateLine(ln, { time: nudgeTime(ln.currentTime, dir) })}
                              />
                            ) : (
                              <LineStepper
                                noun="reps"
                                value={ln.currentReps}
                                unit="reps"
                                accent
                                onNudge={(dir) => handleUpdateLine(ln, { reps: nudgeReps(ln.currentReps, dir) })}
                              />
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Bottom Button: Log workout / Logged. Tap to undo */}
              <div className="pt-2">
                <button
                  type="button"
                  onClick={handleLogCard}
                  disabled={lines.length === 0}
                  className={cn(
                    'w-full min-h-[50px] rounded-[15px] font-extrabold text-[15px] cursor-pointer transition-transform active:scale-[0.985]',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface',
                    'disabled:pointer-events-none disabled:opacity-50 disabled:cursor-not-allowed',
                    isCardDone
                      ? 'border-2 border-accent-2/60 bg-transparent text-accent-2 hover:bg-accent-2/10'
                      : 'border-0 bg-accent text-accent-fg hover:bg-accent/90',
                  )}
                >
                  {isCardDone ? 'Logged. Tap to undo' : 'Log workout'}
                </button>
              </div>
            </section>
          );
        })}
      </div>

      {/* Load calculator (read-only: never edits sets) */}
      {(() => {
        const target = loadTarget !== null ? exercises[loadTarget] ?? null : null;
        const sets = target?.sets ?? [];
        const firstOpen = sets.findIndex((s) => !s.completed);
        return (
          <LoadCalculatorSheet
            open={loadOpen}
            onOpenChange={setLoadOpen}
            exercise={target}
            setWeights={loadTarget !== null ? shownWeights[loadTarget] ?? [] : []}
            initialSetIndex={firstOpen >= 0 ? firstOpen : 0}
          />
        );
      })()}

      {/* Instructions Modal */}
      {selectedInstructions && (
        <Modal open={true} onOpenChange={(open) => !open && setSelectedInstructions(null)}>
          <ModalContent>
            <div className="px-5 pb-2 pt-5">
              <ModalTitle className="text-title">
                {selectedInstructions.customTitle || selectedInstructions.exercise.name}
              </ModalTitle>
              <ModalDescription>How to perform this exercise</ModalDescription>
            </div>
            <div className="space-y-4 overflow-y-auto px-5 pb-5 pt-2">
              <ol className="space-y-3">
                {selectedInstructions.exercise.instructions?.map((step, i) => (
                  <li key={i} className="flex gap-3 text-body-sm text-ink-muted">
                    <span className="font-num font-tabular font-bold text-accent-2">{i + 1}</span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </ModalContent>
        </Modal>
      )}
    </>
  );
};
