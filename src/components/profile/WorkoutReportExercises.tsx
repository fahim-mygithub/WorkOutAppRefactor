import { StickyNote } from 'lucide-react';
import type { Exercise } from '../../types/exercise';
import type { ReportExercise } from '../../lib/workoutReport';
import { cn } from '../../lib/utils';
import { ExerciseThumbnail } from '../ExerciseThumbnail';
import { EmphasisChip } from '../plan/EmphasisChip';

const NO_CLIP = { videoLinks: [] as string[] } as Exercise;

/** Every exercise of a finished session with its note and a row per set. */
export function WorkoutReportExercises({
  exercises,
  database,
}: {
  exercises: readonly ReportExercise[];
  database: readonly Exercise[];
}) {
  return (
    <ul className="flex flex-col gap-8">
      {exercises.map((ex) => (
        <li key={ex.key}>
          <div className="flex items-center gap-3">
            <div aria-hidden="true" className="shrink-0">
              <ExerciseThumbnail
                exercise={database.find((d) => d.id === ex.exerciseId) ?? NO_CLIP}
                showPlayButton={false}
                className="aspect-square h-14 w-14 cursor-default rounded-full"
              />
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="break-words text-body font-semibold text-ink">{ex.name}</h4>
              <EmphasisChip emphasis={ex.emphasis} className="mt-1" />
            </div>
            {ex.volume > 0 && (
              <div className="shrink-0 text-right">
                <span className="block font-num font-tabular text-body font-semibold text-ink">
                  {ex.volume.toLocaleString()}
                </span>
                <span className="block text-caption text-ink-muted">volume</span>
              </div>
            )}
          </div>

          {ex.notes && (
            <p className="mt-3 flex gap-2 text-body-sm text-ink-muted">
              <StickyNote className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="min-w-0 whitespace-pre-line break-words">{ex.notes}</span>
            </p>
          )}

          {ex.sets.length > 0 ? (
            <table className="mt-3 w-full border-separate border-spacing-0 text-left" aria-label={`${ex.name} sets`}>
              <thead>
                <tr className="text-caption text-ink-muted">
                  <th scope="col" className="w-14 pb-1 text-center font-medium">Set</th>
                  <th scope="col" className="pb-1 pl-3 font-medium">{ex.setsLabel}</th>
                </tr>
              </thead>
              <tbody className="font-num font-tabular text-body text-ink">
                {ex.sets.map((set, i) => (
                  <tr key={i} className={cn(i % 2 === 1 && 'bg-surface-raised')}>
                    <td className="rounded-l-xl py-2.5 text-center font-bold">{i + 1}</td>
                    <td className="rounded-r-xl py-2.5 pl-3">{set}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="mt-2 text-body-sm text-ink-muted">{ex.totals}</p>
          )}
        </li>
      ))}
    </ul>
  );
}
