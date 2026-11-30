import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import type { Exercise, WorkoutExercise } from '../../../types/exercise';
import loadInventoryReducer from '../../../store/slices/loadInventorySlice';
import { LoadCalculatorSheet, showLoadCalculator } from './LoadCalculatorSheet';

const motionFlag = vi.hoisted(() => ({ reduced: false }));
vi.mock('framer-motion', async (importOriginal) => {
  const actual = await importOriginal<typeof import('framer-motion')>();
  return { ...actual, useReducedMotion: () => motionFlag.reduced };
});

beforeEach(() => {
  motionFlag.reduced = false;
});

function makeExercise(
  weights: number[],
  opts: { name?: string; equipment?: string; unit?: 'lbs' | 'kg'; id?: string } = {},
): WorkoutExercise {
  return {
    id: opts.id ?? 'we-1',
    exercise: {
      id: `x-${(opts.name ?? 'squat').toLowerCase().replace(/\s+/g, '-')}`,
      name: opts.name ?? 'Back Squat',
      equipment: opts.equipment ?? 'Barbell',
    } as Exercise,
    sets: weights.map((w, i) => ({ id: `s${i}`, reps: 5, weight: w, unit: opts.unit ?? 'lbs', completed: false })),
  } as WorkoutExercise;
}

function renderSheet(ex: WorkoutExercise, weights = ex.sets.map((s) => s.weight ?? 0), initialSetIndex = 0) {
  const onOpenChange = vi.fn();
  const utils = render(
    <LoadCalculatorSheet
      open
      onOpenChange={onOpenChange}
      exercise={ex}
      setWeights={weights}
      initialSetIndex={initialSetIndex}
    />,
  );
  return { ...utils, onOpenChange };
}

const platesText = () =>
  within(screen.getByRole('list', { name: 'Plates per side' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);

describe('LoadCalculatorSheet', () => {
  it('shows the exercise, the set and the plates per side', () => {
    renderSheet(makeExercise([135, 185, 225]));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Back Squat')).toBeInTheDocument();
    expect(within(dialog).getByText('Set 1 of 3 · 135 lbs')).toBeInTheDocument();
    expect(platesText()).toEqual(['45 lb']);
    expect(screen.getByText('Bar 45 + 2 × 45 = 135 lb')).toBeInTheDocument();
  });

  it('arrow buttons step through the sets and update the plates', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([135, 190, 225]));
    expect(screen.getByRole('button', { name: 'Previous set' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Next set' }));
    expect(screen.getByText('Set 2 of 3 · 190 lbs')).toBeInTheDocument();
    expect(platesText()).toEqual(['45 lb', '25 lb', '2.5 lb']);

    await user.click(screen.getByRole('button', { name: 'Next set' }));
    expect(screen.getByText('Set 3 of 3 · 225 lbs')).toBeInTheDocument();
    expect(platesText()).toEqual(['45 lb', '45 lb']);
    expect(screen.getByRole('button', { name: 'Next set' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Previous set' }));
    expect(screen.getByText('Set 2 of 3 · 190 lbs')).toBeInTheDocument();
  });

  it('ArrowLeft / ArrowRight keys step sets', () => {
    renderSheet(makeExercise([135, 225]));
    const dialog = screen.getByRole('dialog');
    fireEvent.keyDown(screen.getByRole('button', { name: 'Next set' }), { key: 'ArrowRight' });
    expect(within(dialog).getByText('Set 2 of 2 · 225 lbs')).toBeInTheDocument();
    expect(platesText()).toEqual(['45 lb', '45 lb']);
    fireEvent.keyDown(screen.getByRole('button', { name: 'Previous set' }), { key: 'ArrowLeft' });
    expect(within(dialog).getByText('Set 1 of 2 · 135 lbs')).toBeInTheDocument();
  });

  it('opens on the requested set and uses the weights it is given (e.g. unsaved list edits)', () => {
    renderSheet(makeExercise([135, 135]), [135, 145], 1);
    expect(screen.getByText('Set 2 of 2 · 145 lbs')).toBeInTheDocument();
    expect(platesText()).toEqual(['45 lb', '5 lb']);
  });

  it('switching the bar changes the plates', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([135]));
    const bars = screen.getByRole('group', { name: 'Bar' });
    expect(within(bars).getByRole('button', { name: 'Olympic bar, 45 lb' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(within(bars).getByRole('button', { name: 'Trap / hex bar, 55 lb' }));
    // 135 on a 55 bar = 40 a side = 35 + 5.
    expect(platesText()).toEqual(['35 lb', '5 lb']);

    await user.click(within(bars).getByRole('button', { name: 'No bar / plate-loaded machine' }));
    expect(platesText()).toEqual(['45 lb', '10 lb', '10 lb', '2.5 lb']);
  });

  it('says when the target is below the bar, and gives nearest below/above when unreachable', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([40, 187.5]));
    expect(screen.getByText(/40 lb is lighter than the 45 lb olympic bar/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Next set' }));
    expect(screen.getByText(/Can't make 187.5 lb exactly/)).toHaveTextContent(
      "Can't make 187.5 lb exactly with your plates. Closest below: 185 lb (2.5 lb short). Closest above: 190 lb (45 + 25 + 2.5 a side).",
    );
    expect(platesText()).toEqual(['45 lb', '25 lb']);
  });

  it('toggling a plate you own changes the answer', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([225]));
    await user.click(screen.getByRole('button', { name: /your plates & bars/i }));
    await user.click(screen.getByRole('button', { name: '45 lb plate' }));
    expect(screen.getByRole('button', { name: '45 lb plate' })).toHaveAttribute('aria-pressed', 'false');
    expect(platesText()).toEqual(['35 lb', '35 lb', '10 lb', '10 lb']);
  });

  it('editing the smith bar weight changes the plates', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([135], { name: 'Smith Squat', equipment: 'Smith-Machine' }));
    // Smith default 25: 55 a side = 45 + 10.
    expect(platesText()).toEqual(['45 lb', '10 lb']);
    await user.click(screen.getByRole('button', { name: /your plates & bars/i }));
    const field = screen.getByLabelText('Smith machine bar');
    await user.clear(field);
    await user.type(field, '15');
    // 15 bar: 60 a side = 45 + 10 + 5.
    expect(platesText()).toEqual(['45 lb', '10 lb', '5 lb']);
  });

  it('kg sets use kg plates and bars', () => {
    renderSheet(makeExercise([100], { unit: 'kg' }));
    expect(screen.getByText('Set 1 of 1 · 100 kg')).toBeInTheDocument();
    expect(platesText()).toEqual(['25 kg', '15 kg']);
  });

  it('dumbbell exercises show the bells to grab and the nearest rack weights', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([50, 52.5], { name: 'Incline Dumbbell Press', equipment: 'Dumbbells' }));
    expect(screen.getByRole('button', { name: 'Dumbbell' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('load-answer')).toHaveTextContent('Grab 2 × 50 lb dumbbells');
    await user.click(screen.getByRole('button', { name: 'Next set' }));
    expect(screen.getByTestId('load-answer')).toHaveTextContent("52.5 lb isn't on a standard rack. Closest: 50 lb or 55 lb.");
    expect(screen.getByRole('img', { name: /dumbbell diagram/i })).toBeInTheDocument();
  });

  it('band exercises pick an approximate band and the type can be switched', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([25], { name: 'Band Pull Apart', equipment: 'Band' }));
    expect(screen.getByTestId('load-answer')).toHaveTextContent('Red ≈ 25 lb');
    expect(screen.getByText(/approximate/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Barbell' }));
    expect(screen.getByText(/25 lb is lighter than the 45 lb olympic bar/i)).toBeInTheDocument();
  });

  it('the SVG is labelled and described', () => {
    renderSheet(makeExercise([135]));
    const svg = screen.getByRole('img', { name: /barbell loading diagram/i });
    expect(svg).toHaveAccessibleName(/45 lb on each side/);
    expect(svg.querySelectorAll('[data-plate]')).toHaveLength(2);
  });

  it('reduced motion renders without animation and swaps plates instantly', async () => {
    motionFlag.reduced = true;
    const user = userEvent.setup();
    renderSheet(makeExercise([135, 225]));
    const svg = screen.getByRole('img', { name: /barbell loading diagram/i });
    expect(svg).toHaveAttribute('data-motion', 'reduced');
    const plates = () => [...svg.querySelectorAll('[data-plate]')];
    expect(plates().every((g) => !(g as SVGElement).style.transform)).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Next set' }));
    // No exit animation holding old plates in the DOM: exactly 2 × 2 now.
    expect(plates()).toHaveLength(4);
    expect(plates().every((g) => !(g as SVGElement).style.transform && !(g as SVGElement).style.opacity)).toBe(true);
  });

  it('full motion renders animated plates', () => {
    renderSheet(makeExercise([135]));
    expect(screen.getByRole('img', { name: /barbell loading diagram/i })).toHaveAttribute('data-motion', 'full');
  });

  it('remembers the bar per exercise in the store', async () => {
    const user = userEvent.setup();
    const store = configureStore({ reducer: { loadInventory: loadInventoryReducer } });
    const ex = makeExercise([135]);
    const { unmount } = render(
      <Provider store={store}>
        <LoadCalculatorSheet open onOpenChange={vi.fn()} exercise={ex} setWeights={[135]} />
      </Provider>,
    );
    await user.click(screen.getByRole('button', { name: /^Women's bar/ }));
    expect(store.getState().loadInventory.lastBarByExercise['x-squat']).toBe('womens');
    unmount();

    render(
      <Provider store={store}>
        <LoadCalculatorSheet open onOpenChange={vi.fn()} exercise={ex} setWeights={[135]} />
      </Provider>,
    );
    expect(screen.getByRole('button', { name: /^Women's bar/ })).toHaveAttribute('aria-pressed', 'true');
    // 135 on 35 = 50 a side = 45 + 5.
    expect(platesText()).toEqual(['45 lb', '5 lb']);
  });
});

describe('showLoadCalculator', () => {
  it('shows for loadable equipment and hides for stacks and bodyweight', () => {
    expect(showLoadCalculator(makeExercise([100]))).toBe(true);
    expect(showLoadCalculator(makeExercise([30], { equipment: 'Dumbbells' }))).toBe(true);
    expect(showLoadCalculator(makeExercise([0], { equipment: 'Band' }))).toBe(true);
    expect(showLoadCalculator(makeExercise([90], { name: 'Lat Pulldown', equipment: 'Cables' }))).toBe(false);
    expect(showLoadCalculator(makeExercise([0], { name: 'Plank', equipment: 'Bodyweight' }))).toBe(false);
  });
});
