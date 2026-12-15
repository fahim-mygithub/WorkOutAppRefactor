import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Exercise, WorkoutExercise } from '../../../types/exercise';
import { ExercisePlayCard } from './ExercisePlayCard';

const ex = {
  id: 'e1',
  exercise: { id: 'x-bench', name: 'Bench Press' } as Exercise,
  sets: [0, 1, 2].map((k) => ({ id: `s${k}`, reps: 5, weight: 225, unit: 'lbs', completed: false })),
} as WorkoutExercise;

function renderCard(extra: Partial<React.ComponentProps<typeof ExercisePlayCard>> = {}) {
  return render(
    <ExercisePlayCard
      exercise={ex}
      currentSetIndex={0}
      currentSet={ex.sets[0]}
      supersetPartners={[]}
      previousPerformance={null}
      onEditSets={vi.fn()}
      onCompleteSet={vi.fn()}
      onUncompleteSet={vi.fn()}
      onJumpToSet={vi.fn()}
      {...extra}
    />,
  );
}

describe('ExercisePlayCard Ask coach link', () => {
  it('shows an Ask coach link under the set input when wired', async () => {
    const onAskCoachGeneral = vi.fn();
    renderCard({ onAskCoachGeneral });
    await userEvent.setup().click(screen.getByRole('button', { name: /ask coach/i }));
    expect(onAskCoachGeneral).toHaveBeenCalledOnce();
  });

  it('pads the link hit area to the 44px touch minimum without changing layout', () => {
    renderCard({ onAskCoachGeneral: vi.fn() });
    const link = screen.getByRole('button', { name: /ask coach/i });
    // 12px × 1.4 caption + py-1 ≈ 24.8px; 8px above (the gap to the set input, so no overlap) + 12px below → ≈ 44.8px.
    expect(link).toHaveClass('relative', 'after:absolute', 'after:-top-2', 'after:-bottom-3', "after:content-['']");
  });

  it('has no Ask coach link without the handler', () => {
    renderCard();
    expect(screen.queryByRole('button', { name: /ask coach/i })).not.toBeInTheDocument();
  });

  it('threads onAskCoach into the in-session suggestion', async () => {
    const onAskCoach = vi.fn();
    renderCard({
      suggestion: { action: 'reduce', suggestedWeight: 205, message: 'Missed by 2' },
      onApplySuggestion: vi.fn(),
      onKeepSuggestion: vi.fn(),
      onAskCoach,
    });
    await userEvent.setup().click(screen.getByRole('button', { name: /ask coach/i }));
    expect(onAskCoach).toHaveBeenCalledOnce();
  });

  it('shows one Ask coach (the suggestion chip) while a suggestion is up', () => {
    renderCard({
      suggestion: { action: 'reduce', suggestedWeight: 205, message: 'Missed by 2' },
      onApplySuggestion: vi.fn(),
      onKeepSuggestion: vi.fn(),
      onAskCoach: vi.fn(),
      onAskCoachGeneral: vi.fn(),
    });
    expect(screen.getAllByRole('button', { name: /ask coach/i })).toHaveLength(1);
  });
});

describe('ExercisePlayCard load calculator', () => {
  const squat = {
    id: 'e2',
    exercise: { id: 'x-squat', name: 'Back Squat', equipment: 'Barbell' } as Exercise,
    sets: [
      { id: 'q0', reps: 5, weight: 135, unit: 'lbs', completed: true },
      { id: 'q1', reps: 5, weight: 185, unit: 'lbs', completed: false },
      { id: 'q2', reps: 5, weight: 225, unit: 'lbs', completed: false },
    ],
  } as WorkoutExercise;

  const plates = () =>
    within(within(screen.getByRole('dialog')).getByRole('list', { name: 'Plates per side' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);

  it('shows the Loading button in the card header and opens on the current set', async () => {
    const user = userEvent.setup();
    const onCompleteSet = vi.fn();
    const onUncompleteSet = vi.fn();
    const onJumpToSet = vi.fn();
    renderCard({ exercise: squat, currentSetIndex: 1, currentSet: squat.sets[1], onCompleteSet, onUncompleteSet, onJumpToSet });

    await user.click(screen.getByRole('button', { name: 'Loading for Back Squat' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Back Squat' })).toBeInTheDocument();
    expect(within(dialog).getByText('Set 2 of 3 · 185 lbs')).toBeInTheDocument();
    expect(within(dialog).getByText(/stepper changes you haven't logged/i)).toBeInTheDocument();
    expect(plates()).toEqual(['45 lb', '25 lb']);

    await user.keyboard('{ArrowRight}');
    expect(within(dialog).getByText('Set 3 of 3 · 225 lbs')).toBeInTheDocument();
    expect(plates()).toEqual(['45 lb', '45 lb']);

    await user.click(within(dialog).getByRole('button', { name: 'Previous set' }));
    await user.click(within(dialog).getByRole('button', { name: 'Previous set' }));
    expect(within(dialog).getByText('Set 1 of 3 · 135 lbs')).toBeInTheDocument();

    // Read-only: nothing about the sets changed.
    expect(onCompleteSet).not.toHaveBeenCalled();
    expect(onUncompleteSet).not.toHaveBeenCalled();
    expect(onJumpToSet).not.toHaveBeenCalled();
  });

  it('the current set reads the applied load the input starts from', async () => {
    const user = userEvent.setup();
    renderCard({ exercise: squat, currentSetIndex: 1, currentSet: squat.sets[1], overrideWeight: 165 });
    await user.click(screen.getByRole('button', { name: 'Loading for Back Squat' }));
    expect(within(screen.getByRole('dialog')).getByText('Set 2 of 3 · 165 lbs')).toBeInTheDocument();
    expect(plates()).toEqual(['45 lb', '10 lb', '5 lb']);
  });

  it('shows for a cable exercise', () => {
    const cable = {
      ...squat,
      exercise: { id: 'x-row', name: 'Seated Cable Row', equipment: 'Cables' } as Exercise,
    } as WorkoutExercise;
    renderCard({ exercise: cable, currentSet: cable.sets[0] });
    expect(screen.getByRole('button', { name: 'Loading for Seated Cable Row' })).toBeInTheDocument();
  });

  it('shows for a machine exercise', () => {
    const machine = {
      ...squat,
      exercise: { id: 'x-press', name: 'Chest Press', equipment: 'Machine' } as Exercise,
    } as WorkoutExercise;
    renderCard({ exercise: machine, currentSet: machine.sets[0] });
    expect(screen.getByRole('button', { name: 'Loading for Chest Press' })).toBeInTheDocument();
  });

  it('is hidden for a bodyweight exercise', () => {
    const bodyweight = {
      ...squat,
      exercise: { id: 'x-plank', name: 'Plank', equipment: 'Bodyweight' } as Exercise,
      sets: [{ id: 'bw-1', reps: 0, weight: 0, time: 30, completed: false }],
    } as WorkoutExercise;
    renderCard({ exercise: bodyweight, currentSet: bodyweight.sets[0] });
    expect(screen.queryByRole('button', { name: /^Loading for/ })).not.toBeInTheDocument();
  });
});

describe('ExercisePlayCard warm-up', () => {
  it('builds up to the weight about to be lifted', () => {
    renderCard({ overrideWeight: 235 });
    const items = within(screen.getByRole('list', { name: 'Warm-up sets' })).getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual(['135 lb × 5', '185 lb × 3', '215 lb × 1']);
  });

  it('is skipped when the lift is already warmed up', () => {
    renderCard({ warmedUp: true });
    expect(screen.queryByRole('list', { name: 'Warm-up sets' })).not.toBeInTheDocument();
  });
});
