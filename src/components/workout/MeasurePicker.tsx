// MeasurePicker — how an exercise's sets are recorded: count reps or seconds
// held, loaded by weight, a band's tension number, or nothing. Two small
// segmented controls in the same style as the Volume | Strength toggle.
import React from 'react';
import { cn } from '@/lib/utils';
import {
  LOAD_LABEL,
  METRIC_LABEL,
  type SetLoad,
  type SetMeasure,
  type SetMetric,
} from '@/lib/setMeasure';

interface MeasurePickerProps {
  measure: SetMeasure;
  onChange: (measure: SetMeasure) => void;
  /** Names the controls for screen readers ("Plank count", "Plank load"). */
  exerciseName?: string;
  className?: string;
}

const METRICS: SetMetric[] = ['reps', 'time'];
const LOADS: SetLoad[] = ['weight', 'band', 'bodyweight'];

function Segmented<T extends string>({
  label,
  options,
  value,
  labels,
  onPick,
  ariaLabel,
}: {
  label: string;
  options: T[];
  value: T;
  labels: Record<T, string>;
  onPick: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-12 shrink-0 text-caption leading-tight text-ink-muted">{label}</span>
      <div
        role="group"
        aria-label={ariaLabel}
        className={cn(
          'grid flex-1 gap-1 rounded-full bg-surface-subtle p-1',
          options.length === 3 ? 'grid-cols-3' : 'grid-cols-2',
        )}
      >
        {options.map((opt) => {
          const selected = value === opt;
          return (
            <button
              key={opt}
              type="button"
              aria-pressed={selected}
              onClick={() => onPick(opt)}
              className={cn(
                'min-h-touch-min rounded-full px-2 text-body-sm font-semibold transition-colors duration-snap',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                selected ? 'bg-ink text-ink-inverse' : 'text-ink-muted hover:text-ink',
              )}
            >
              {labels[opt]}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export const MeasurePicker: React.FC<MeasurePickerProps> = ({ measure, onChange, exerciseName, className }) => {
  const prefix = exerciseName ? `${exerciseName} ` : '';
  return (
    <div className={cn('space-y-2', className)}>
      <Segmented
        label="Count"
        ariaLabel={`${prefix}count`}
        options={METRICS}
        value={measure.metric}
        labels={METRIC_LABEL}
        onPick={(metric) => onChange({ ...measure, metric })}
      />
      <Segmented
        label="Load"
        ariaLabel={`${prefix}load`}
        options={LOADS}
        value={measure.load}
        labels={LOAD_LABEL}
        onPick={(load) => onChange({ ...measure, load })}
      />
    </div>
  );
};
