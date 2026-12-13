import { useId } from 'react';
import { Minus, Plus } from 'lucide-react';
import { Button } from '../ui/button';
import { IconButton } from '../ui/icon-button';
import { Input } from '../ui/input';
import { DEFAULT_MEASURE, type SetMeasure } from '../../lib/setMeasure';

export interface EditableSetRow {
  id: string;
  reps: number;
  weight: number;
  unit: 'lbs' | 'kg';
  /** Seconds held (timed sets). */
  time?: number;
  /** Band tension number (band sets). */
  band?: number;
}

/** An edited row as history fields: holds save 0 reps plus `time`; band sets save 0 lb plus `band`. */
export function performedFieldsFromRow(set: EditableSetRow, measure: SetMeasure) {
  const timed = measure.metric === 'time';
  return {
    targetReps: timed ? 0 : set.reps,
    actualReps: timed ? 0 : set.reps,
    weight: measure.load === 'weight' ? set.weight : 0,
    unit: set.unit,
    ...(timed && { time: set.time || 0 }),
    ...(measure.load === 'band' && { band: set.band ?? 0 }),
  };
}

interface SetListEditorProps {
  sets: EditableSetRow[];
  onAdd: () => void;
  onRemove: (id: string) => void;
  onUpdate: <K extends keyof EditableSetRow>(id: string, field: K, value: EditableSetRow[K]) => void;
  /** Which columns to show: reps or seconds; weight, band or none. */
  measure?: SetMeasure;
}

/**
 * SetListEditor — the sets block shared by the manual logger and the history
 * entry editor (Tempo). One compact row per set: index, the count (reps or
 * seconds), the load (weight with a lbs/kg pill, or a band tension number),
 * then remove. Column labels sit once above the rows so each row stays narrow
 * enough for a 390px sheet.
 */
export function SetListEditor({ sets, onAdd, onRemove, onUpdate, measure = DEFAULT_MEASURE }: SetListEditorProps) {
  const headingId = useId();
  const timed = measure.metric === 'time';
  const load = measure.load;
  return (
    <div role="group" aria-labelledby={headingId} className="flex flex-col gap-2">
      <div className="mb-1 flex items-center justify-between">
        <span id={headingId} className="text-body-sm font-semibold text-ink">
          Sets
        </span>
        <Button type="button" variant="ghost" size="sm" onClick={onAdd}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add set
        </Button>
      </div>

      <div className="flex items-center gap-2 px-1 text-caption text-ink-muted" aria-hidden="true">
        <span className="w-6">Set</span>
        <span className="flex-1">{timed ? 'Seconds' : 'Reps'}</span>
        {load === 'weight' && <span className="flex-1">Weight</span>}
        {load === 'band' && <span className="flex-1">Band</span>}
        {load === 'weight' && <span className="w-14" />}
        <span className="w-11" />
      </div>

      <ol className="flex flex-col gap-2">
        {sets.map((set, index) => {
          const n = index + 1;
          return (
            <li key={set.id} className="flex items-center gap-2">
              <span className="w-6 text-center font-num font-tabular text-body-sm font-semibold text-ink-muted">
                {n}
              </span>
              {timed ? (
                <Input
                  type="number"
                  inputMode="numeric"
                  aria-label={`Set ${n} seconds`}
                  placeholder="Seconds"
                  value={set.time || ''}
                  onChange={(e) => onUpdate(set.id, 'time', parseInt(e.target.value) || 0)}
                  min="1"
                  max="3600"
                  className="min-w-0 flex-1"
                  required
                />
              ) : (
                <Input
                  type="number"
                  inputMode="numeric"
                  aria-label={`Set ${n} reps`}
                  placeholder="Reps"
                  value={set.reps || ''}
                  onChange={(e) => onUpdate(set.id, 'reps', parseInt(e.target.value) || 0)}
                  min="1"
                  max="999"
                  className="min-w-0 flex-1"
                  required
                />
              )}
              {load === 'weight' && (
                <>
                  <Input
                    type="number"
                    inputMode="decimal"
                    aria-label={`Set ${n} weight`}
                    placeholder="0"
                    value={set.weight || ''}
                    onChange={(e) => onUpdate(set.id, 'weight', parseFloat(e.target.value) || 0)}
                    min="0"
                    step="0.5"
                    className="min-w-0 flex-1"
                    required={!timed}
                  />
                  <button
                    type="button"
                    onClick={() => onUpdate(set.id, 'unit', set.unit === 'lbs' ? 'kg' : 'lbs')}
                    aria-label={`Set ${n} unit: ${set.unit}. Switch to ${set.unit === 'lbs' ? 'kg' : 'lbs'}`}
                    className="min-h-touch-min w-14 shrink-0 rounded-full bg-surface-raised text-body-sm font-semibold text-ink transition-colors duration-snap hover:bg-surface-raised/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-surface-subtle"
                  >
                    {set.unit}
                  </button>
                </>
              )}
              {load === 'band' && (
                <Input
                  type="number"
                  inputMode="decimal"
                  aria-label={`Set ${n} band tension`}
                  placeholder="1"
                  value={set.band ?? ''}
                  onChange={(e) => onUpdate(set.id, 'band', parseFloat(e.target.value) || 0)}
                  min="0"
                  step="0.5"
                  className="min-w-0 flex-1"
                  required
                />
              )}
              {sets.length > 1 ? (
                <IconButton
                  type="button"
                  variant="ghost"
                  aria-label={`Remove set ${n}`}
                  onClick={() => onRemove(set.id)}
                  className="shrink-0 hover:text-danger"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </IconButton>
              ) : (
                <span className="w-11 shrink-0" aria-hidden="true" />
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}
