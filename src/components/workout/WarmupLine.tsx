// WarmupLine — the sets to do before the first working set of a compound lift.
// Read-only guidance shared by the list view and the player card. The unit is
// spelled out so "135 lb × 5" can't be mistaken for the reps-first set chips.
import React from 'react';
import { Flame } from 'lucide-react';
import { fmtWeight, unitLabel } from '@/lib/loadCalculator';
import type { WarmupSet } from '@/lib/warmup';
import { cn } from '@/lib/utils';

export const WarmupLine: React.FC<{ sets: WarmupSet[]; className?: string }> = ({ sets, className }) => {
  if (sets.length === 0) return null;
  return (
    <div className={cn('flex items-start gap-2 text-[13px] leading-snug text-ink-muted', className)}>
      <span className="inline-flex shrink-0 items-center gap-1 font-semibold">
        <Flame size={13} aria-hidden="true" className="text-accent" />
        Warm up
      </span>
      <ul aria-label="Warm-up sets" className="flex min-w-0 flex-wrap gap-x-3 gap-y-0.5">
        {sets.map((s) => (
          <li key={s.weight} className="whitespace-nowrap font-num font-tabular text-ink">
            {s.weight > 0 ? `${fmtWeight(s.weight)} ${unitLabel(s.unit)}` : 'Bodyweight'} × {s.reps}
          </li>
        ))}
      </ul>
    </div>
  );
};
