import React, { useState, useEffect } from 'react';
import { Check, Copy, Minus, Plus, Trash2, RotateCcw } from 'lucide-react';
import { WorkoutExercise, WorkoutSet } from '../types/exercise';
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetDescription,
} from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';
import { applyMeasureToSets, measureOf, type SetMeasure } from '@/lib/setMeasure';
import { MeasurePicker } from './workout/MeasurePicker';

interface ExerciseEditModalProps {
  isOpen: boolean;
  exercise: WorkoutExercise | null;
  onClose: () => void;
  onSave: (exerciseId: string, updatedSets: WorkoutSet[], restTime: number, measure: SetMeasure) => void;
}

export const ExerciseEditModal: React.FC<ExerciseEditModalProps> = ({
  isOpen,
  exercise,
  onClose,
  onSave,
}) => {
  const [sets, setSets] = useState<WorkoutSet[]>([]);
  const [restTime, setRestTime] = useState(120);
  const [measure, setMeasure] = useState<SetMeasure>(() => measureOf(exercise));
  const [hasChanges, setHasChanges] = useState(false);
  // Raw text of a number field while it is being typed, keyed `${setIndex}:reps`,
  // `${setIndex}:weight` or `rest`. A blank or partial entry ("", "22.") lives
  // here, so the field can be empty without the value snapping back to 0 and
  // without a leading zero appearing ("025"). Cleared on blur.
  const [drafts, setDrafts] = useState<Record<string, string>>({});

  // Initialize state when exercise changes
  useEffect(() => {
    if (exercise) {
      setSets([...exercise.sets]); // Create a copy
      setRestTime(exercise.restTime || 120);
      setMeasure(measureOf(exercise));
      setHasChanges(false);
      setDrafts({});
    }
  }, [exercise]);

  // Track changes
  useEffect(() => {
    if (exercise) {
      const originalSetsJson = JSON.stringify(exercise.sets);
      const currentSetsJson = JSON.stringify(sets);
      const originalRestTime = exercise.restTime || 120;
      const originalMeasure = measureOf(exercise);

      setHasChanges(
        originalSetsJson !== currentSetsJson ||
        originalRestTime !== restTime ||
        originalMeasure.metric !== measure.metric ||
        originalMeasure.load !== measure.load
      );
    }
  }, [sets, restTime, measure, exercise]);

  const changeMeasure = (next: SetMeasure) => {
    setMeasure(next);
    setSets((prev) => applyMeasureToSets(prev, next));
    setDrafts({});
  };

  const timed = measure.metric === 'time';
  const loadCol = measure.load === 'bodyweight' ? null : measure.load;
  const gridCols = loadCol
    ? 'grid-cols-[2.75rem_1fr_1fr_2.75rem_2.75rem]'
    : 'grid-cols-[2.75rem_1fr_2.75rem_2.75rem]';

  const handleClose = () => {
    if (hasChanges) {
      if (confirm('You have unsaved changes. Are you sure you want to close?')) {
        onClose();
      }
    } else {
      onClose();
    }
  };

  const handleSave = () => {
    if (exercise) {
      onSave(exercise.id, sets, restTime, measure);
      setHasChanges(false);
      onClose();
    }
  };

  const handleReset = () => {
    if (exercise && confirm('Reset all changes to original values?')) {
      setSets([...exercise.sets]);
      setRestTime(exercise.restTime || 120);
      setMeasure(measureOf(exercise));
      setDrafts({});
    }
  };

  // Typed number text: only digits (plus one decimal point for weight) get through.
  // A blank or lone "." is kept as draft text but not committed, so the field keeps
  // its previous value until a number is typed. Blur drops the draft and shows the value.
  const NUMBER_PATTERN = {
    reps: /^\d*$/,
    weight: /^\d*\.?\d*$/,
    rest: /^\d*$/,
    time: /^\d*$/,
    band: /^\d*\.?\d*$/,
  } as const;

  const typeNumber = (
    key: string,
    kind: keyof typeof NUMBER_PATTERN,
    raw: string,
    commit: (value: number) => void,
  ) => {
    if (!NUMBER_PATTERN[kind].test(raw)) return;
    setDrafts((prev) => ({ ...prev, [key]: raw }));
    const value = kind === 'weight' || kind === 'band' ? parseFloat(raw) : parseInt(raw, 10);
    if (Number.isFinite(value)) commit(value);
  };

  const blurNumber = (key: string) => {
    setDrafts((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const updateSet = (index: number, field: keyof WorkoutSet, value: any) => {
    const newSets = [...sets];
    newSets[index] = { ...newSets[index], [field]: value };
    setSets(newSets);
  };

  const addSet = () => {
    const last = sets.length > 0 ? sets[sets.length - 1] : undefined;
    const newSet: WorkoutSet = {
      id: `set-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      reps: last ? last.reps : 10,
      weight: last ? last.weight : 0,
      ...((last?.time ?? 0) > 0 && { time: last!.time }),
      ...(last?.band != null && { band: last.band }),
      completed: false,
    };
    setSets(applyMeasureToSets([...sets, newSet], measure));
  };

  const removeSet = (index: number) => {
    if (sets.length > 1 && confirm('Remove this set?')) {
      setSets(sets.filter((_, i) => i !== index));
    }
  };

  const duplicateSet = (index: number) => {
    const setToDuplicate = sets[index];
    const newSet: WorkoutSet = {
      ...setToDuplicate,
      id: `set-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      completed: false,
    };
    const newSets = [...sets];
    newSets.splice(index + 1, 0, newSet);
    setSets(newSets);
  };

  if (!exercise) return null;

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) handleClose();
      }}
    >
      <SheetContent className="mx-auto max-w-lg">
        {/* Header */}
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <SheetTitle className="text-title">Edit exercise</SheetTitle>
            <SheetDescription className="truncate">{exercise.exercise.name}</SheetDescription>
          </div>
          {hasChanges && (
            <IconButton
              aria-label="Reset changes"
              variant="ghost"
              onClick={handleReset}
            >
              <RotateCcw className="h-5 w-5" aria-hidden="true" />
            </IconButton>
          )}
        </div>

        <div className="space-y-6">
          {/* Rest time: a stepper, with the clock readout as the number */}
          <div>
            <Label htmlFor="rest-time-input" className="text-ink-muted">Rest between sets (seconds)</Label>
            <div className="mt-2 flex items-center gap-3">
              <IconButton
                variant="secondary"
                aria-label="Fifteen seconds less rest"
                onClick={() => setRestTime((t) => Math.max(0, t - 15))}
              >
                <Minus className="h-4 w-4" aria-hidden="true" />
              </IconButton>
              <Input
                id="rest-time-input"
                type="text"
                inputMode="numeric"
                value={drafts.rest ?? String(restTime)}
                onChange={(e) =>
                  typeNumber('rest', 'rest', e.target.value, setRestTime)
                }
                onBlur={() => blurNumber('rest')}
                className="w-24 text-center"
                aria-describedby="rest-time-clock"
              />
              <IconButton
                variant="secondary"
                aria-label="Fifteen seconds more rest"
                onClick={() => setRestTime((t) => t + 15)}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
              </IconButton>
              <span id="rest-time-clock" className="ml-auto text-right">
                <span className="block font-display font-tabular text-title text-ink">
                  {Math.floor(restTime / 60)}:{(restTime % 60).toString().padStart(2, '0')}
                </span>
                <span className="block text-caption text-ink-muted">minutes</span>
              </span>
            </div>
          </div>

          {/* How sets are recorded: reps or seconds; weight, band or none. */}
          <div>
            <h4 className="mb-2 text-body-sm font-semibold text-ink">Record as</h4>
            <MeasurePicker measure={measure} onChange={changeMeasure} exerciseName={exercise.exercise.name} />
          </div>

          {/* Sets: one row each. Tap the set number to mark it done. */}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <h4 className="text-body-sm font-semibold text-ink">Sets</h4>
              <Button variant="ghost" size="sm" onClick={addSet}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Add set</span>
              </Button>
            </div>

            <div
              aria-hidden="true"
              className={cn('grid gap-2 pb-1 text-caption text-ink-subtle', gridCols)}
            >
              <span className="text-center">Set</span>
              <span>{timed ? 'Seconds' : 'Reps'}</span>
              {loadCol === 'weight' && <span>Weight (lb)</span>}
              {loadCol === 'band' && <span>Band</span>}
            </div>

            <ul className="divide-y divide-hairline">
              {sets.map((set, index) => (
                <li
                  key={set.id}
                  className={cn('grid items-center gap-2 py-2', gridCols)}
                >
                  <button
                    type="button"
                    aria-pressed={!!set.completed}
                    aria-label={`Set ${index + 1}, ${set.completed ? 'done' : 'not done'}. Toggle done`}
                    onClick={() => updateSet(index, 'completed', !set.completed)}
                    className={cn(
                      'flex h-touch-min w-touch-min items-center justify-center rounded-full font-num font-tabular text-body-sm font-bold transition-colors duration-snap',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-subtle',
                      set.completed
                        ? 'bg-accent-2 text-accent-2-fg'
                        : 'bg-surface-raised text-ink-muted hover:text-ink',
                    )}
                  >
                    {set.completed ? <Check className="h-4 w-4" strokeWidth={3} aria-hidden="true" /> : index + 1}
                  </button>
                  {timed ? (
                    <Input
                      id={`time-${set.id}`}
                      aria-label={`Set ${index + 1} seconds`}
                      type="text"
                      inputMode="numeric"
                      value={drafts[`${index}:time`] ?? String(set.time ?? '')}
                      onChange={(e) =>
                        typeNumber(`${index}:time`, 'time', e.target.value, (v) => updateSet(index, 'time', v))
                      }
                      onBlur={() => blurNumber(`${index}:time`)}
                      className="min-w-0 px-3"
                    />
                  ) : (
                    <Input
                      id={`reps-${set.id}`}
                      aria-label={`Set ${index + 1} reps`}
                      type="text"
                      inputMode="numeric"
                      value={drafts[`${index}:reps`] ?? String(set.reps ?? '')}
                      onChange={(e) =>
                        typeNumber(`${index}:reps`, 'reps', e.target.value, (v) => updateSet(index, 'reps', v))
                      }
                      onBlur={() => blurNumber(`${index}:reps`)}
                      className="min-w-0 px-3"
                    />
                  )}
                  {loadCol === 'weight' && (
                    <Input
                      id={`weight-${set.id}`}
                      aria-label={`Set ${index + 1} weight in pounds`}
                      type="text"
                      inputMode="decimal"
                      value={drafts[`${index}:weight`] ?? String(set.weight || 0)}
                      onChange={(e) =>
                        typeNumber(`${index}:weight`, 'weight', e.target.value, (v) => updateSet(index, 'weight', v))
                      }
                      onBlur={() => blurNumber(`${index}:weight`)}
                      className="min-w-0 px-3"
                    />
                  )}
                  {loadCol === 'band' && (
                    <Input
                      id={`band-${set.id}`}
                      aria-label={`Set ${index + 1} band tension`}
                      type="text"
                      inputMode="decimal"
                      value={drafts[`${index}:band`] ?? String(set.band ?? '')}
                      onChange={(e) =>
                        typeNumber(`${index}:band`, 'band', e.target.value, (v) => updateSet(index, 'band', v))
                      }
                      onBlur={() => blurNumber(`${index}:band`)}
                      className="min-w-0 px-3"
                    />
                  )}
                  <IconButton
                    aria-label={`Duplicate set ${index + 1}`}
                    title="Duplicate set"
                    variant="ghost"
                    onClick={() => duplicateSet(index)}
                  >
                    <Copy className="h-4 w-4" aria-hidden="true" />
                  </IconButton>
                  {sets.length > 1 ? (
                    <IconButton
                      aria-label={`Remove set ${index + 1}`}
                      variant="ghost"
                      className="hover:text-danger"
                      onClick={() => removeSet(index)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </IconButton>
                  ) : (
                    <span aria-hidden="true" />
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Footer: one primary */}
        <div className="mt-6 flex flex-col gap-2">
          <Button size="xl" onClick={handleSave} disabled={!hasChanges}>
            Save changes
          </Button>
          <Button variant="ghost" onClick={handleClose}>
            {hasChanges ? 'Cancel' : 'Close'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
};
