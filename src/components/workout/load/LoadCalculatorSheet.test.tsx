import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, within, fireEvent, waitFor } from '@testing-library/react';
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

describe('LoadCalculatorSheet: machines', () => {
  const answer = () => screen.getByTestId('load-answer');

  it('switching to Machine shows the stack and the pin answer', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([125]));
    await user.click(within(screen.getByRole('group', { name: 'Equipment' })).getByRole('button', { name: 'Machine' }));

    const svg = screen.getByRole('img', { name: /weight stack diagram/i });
    expect(svg).toHaveAccessibleName(/30 plates, 10 lb each, pin at plate 12/);
    expect(screen.getByRole('button', { name: 'Pin stack' })).toHaveAttribute('aria-pressed', 'true');
    expect(answer()).toHaveTextContent('Pin at 12 = 120 lb');
    expect(answer()).toHaveTextContent("Can't set 125 lb exactly on this stack. Closest below: pin 12 = 120 lb. Closest above: pin 13 = 130 lb.");

    // A 5 lb magnet plate makes it exact.
    await user.click(screen.getByRole('button', { name: /this machine/i }));
    await user.click(screen.getByRole('button', { name: '5 lb add-on' }));
    expect(answer()).toHaveTextContent('Pin at 12 + 5 lb add-on = 125 lb');
    expect(answer()).not.toHaveTextContent("Can't set");
  });

  it('says when the set is beyond the stack', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([350], { name: 'Chest Press', equipment: 'Machine' }));
    expect(screen.getByRole('button', { name: 'Machine' })).toHaveAttribute('aria-pressed', 'true');
    expect(answer()).toHaveTextContent('350 lb is beyond the stack: it tops out at 300 lb.');
    expect(answer()).toHaveTextContent('Pin at 30 = 300 lb');
    // A taller stack in "This machine".
    await user.click(screen.getByRole('button', { name: /this machine/i }));
    const field = screen.getByLabelText('Whole stack');
    await user.clear(field);
    await user.type(field, '400');
    expect(answer()).toHaveTextContent('Pin at 35 = 350 lb');
  });

  it('opens a Cables exercise directly on the Machine view', () => {
    renderSheet(makeExercise([90], { name: 'Lat Pulldown', equipment: 'Cables' }));
    expect(within(screen.getByRole('group', { name: 'Equipment' })).getByRole('button', { name: 'Machine' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Pin stack' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('img', { name: /weight stack diagram/i })).toBeInTheDocument();
    expect(answer()).toHaveTextContent('Pin at 9 = 90 lb');
  });

  it('dual-cable stacks split the weight per side', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([120], { name: 'Cable Crossover', equipment: 'Cables' }));
    await user.click(screen.getByRole('button', { name: /this machine/i }));
    await user.click(screen.getByRole('checkbox', { name: /two stacks/i }));
    expect(answer()).toHaveTextContent('Pin at 6 = 60 lb on each stack');
    expect(answer()).toHaveTextContent('2 × 60 = 120 lb');
  });

  it('plate-loaded machines load plates over the sled, on one horn or both', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([270], { name: 'Leg Press', equipment: 'Machine' }));
    expect(screen.getByRole('button', { name: 'Plate-loaded' })).toHaveAttribute('aria-pressed', 'true');
    expect(platesText()).toEqual(['45 lb', '45 lb', '45 lb']);

    await user.click(screen.getByRole('button', { name: /this machine/i }));
    expect(screen.getByText(/varies by machine/i)).toBeInTheDocument();
    const sled = screen.getByLabelText('Sled / starting weight');
    await user.clear(sled);
    await user.type(sled, '90');
    expect(platesText()).toEqual(['45 lb', '45 lb']);
    expect(answer()).toHaveTextContent('Sled 90 + 2 × 90 = 270 lb');

    await user.click(screen.getByRole('button', { name: 'One horn' }));
    const horn = within(screen.getByRole('list', { name: 'Plates on the horn' }))
      .getAllByRole('listitem')
      .map((li) => li.textContent);
    expect(horn).toEqual(['45 lb', '45 lb', '45 lb', '45 lb']);
    expect(screen.getByRole('img', { name: /plate-loaded machine diagram/i })).toHaveAccessibleName(/on the horn/);
  });

  it('remembers "This machine" per exercise in the store', async () => {
    const user = userEvent.setup();
    const store = configureStore({ reducer: { loadInventory: loadInventoryReducer } });
    const pulldown = makeExercise([90], { name: 'Lat Pulldown', equipment: 'Cables' });
    const { unmount } = render(
      <Provider store={store}>
        <LoadCalculatorSheet open onOpenChange={vi.fn()} exercise={pulldown} setWeights={[90]} />
      </Provider>,
    );
    expect(answer()).toHaveTextContent('Pin at 9 = 90 lb');
    await user.click(screen.getByRole('button', { name: /this machine/i }));
    await user.click(screen.getByRole('button', { name: '7.5 lb per pin' }));
    expect(answer()).toHaveTextContent('Pin at 12 = 90 lb');
    expect(store.getState().loadInventory.machineByExercise['x-lat-pulldown'].lbs?.step).toBe(7.5);
    unmount();

    // Same exercise again: still 7.5 per pin.
    const again = render(
      <Provider store={store}>
        <LoadCalculatorSheet open onOpenChange={vi.fn()} exercise={pulldown} setWeights={[90]} />
      </Provider>,
    );
    expect(answer()).toHaveTextContent('Pin at 12 = 90 lb');
    again.unmount();

    // A different machine keeps the default 10 lb step.
    render(
      <Provider store={store}>
        <LoadCalculatorSheet
          open
          onOpenChange={vi.fn()}
          exercise={makeExercise([90], { name: 'Seated Row', equipment: 'Cables', id: 'we-2' })}
          setWeights={[90]}
        />
      </Provider>,
    );
    expect(answer()).toHaveTextContent('Pin at 9 = 90 lb');
  });
});

describe('LoadCalculatorSheet: staged build', () => {
  const stageOrder = (svg: Element) =>
    [...svg.querySelectorAll('[data-stage]')]
      .map((el) => ({ key: el.getAttribute('data-stage') ?? '', delay: Number(el.getAttribute('data-delay')) }))
      .sort((a, b) => a.delay - b.delay);

  it('builds the bar first, then each plate heaviest first, mirrored on both sides', () => {
    // 240 on a 45 bar: 97.5 a side = 45, 45, 5, 2.5.
    renderSheet(makeExercise([240]));
    const svg = screen.getByRole('img', { name: /barbell loading diagram/i });
    const order = stageOrder(svg);
    expect(order.map((s) => s.key)).toEqual(['bar:45', 'p0:45', 'p1:45', 'p2:5', 'p3:2.5']);
    expect(order[0].delay).toBe(0);
    expect(new Set(order.map((s) => s.delay)).size).toBe(5);
    // The left sleeve gets each plate at the same moment as the right.
    const mirrors = [...svg.querySelectorAll('[data-mirror]')].map((el) => [
      el.getAttribute('data-mirror'),
      Number(el.getAttribute('data-delay')),
    ]);
    expect(mirrors).toEqual(order.slice(1).map((s) => [s.key, s.delay]));
    // Notes for what landed.
    expect([...svg.querySelectorAll('[data-note]')].map((n) => n.textContent)).toEqual([
      'Bar 45',
      '+45 each side',
      '+45 each side',
      '+5 each side',
      '+2.5 each side',
    ]);
  });

  it('a stack builds stack, then the pin, then the add-on', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([125], { name: 'Chest Press', equipment: 'Machine' }));
    await user.click(screen.getByRole('button', { name: /this machine/i }));
    await user.click(screen.getByRole('button', { name: '5 lb add-on' }));
    const svg = screen.getByRole('img', { name: /weight stack diagram/i });
    const keys = stageOrder(svg).map((s) => s.key);
    expect(keys[0]).toMatch(/^stack:/);
    expect(keys.slice(1)).toEqual(['pin', 'addon:5']);
    expect(svg.querySelector('[data-stage="pin"]')).toHaveAttribute('data-pin', '12');
  });

  it('dumbbells and bands appear in turn', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([50], { name: 'Dumbbell Press', equipment: 'Dumbbells' }));
    let order = stageOrder(screen.getByRole('img', { name: /dumbbell diagram/i }));
    expect(order.map((s) => s.key)).toEqual(['db0:50', 'db1:50']);
    expect(order[1].delay).toBeGreaterThan(order[0].delay);
    await user.click(screen.getByRole('button', { name: 'Band' }));
    // 50 lb: two bands (e.g. Red + Red or a pair) or one; whichever, in turn.
    order = stageOrder(screen.getByRole('img', { name: /band diagram/i }));
    expect(order.length).toBeGreaterThan(0);
    expect(order.map((s) => s.delay)).toEqual([...order.map((s) => s.delay)].sort((a, b) => a - b));
  });

  it('the running total counts up to the final load, then to the next set', async () => {
    const user = userEvent.setup();
    renderSheet(makeExercise([225, 245]));
    const counter = screen.getByTestId('load-counter');
    expect(counter).toHaveAttribute('data-final', '225');
    // It starts from nothing and counts up (not the final number at once).
    expect(counter.textContent).toBe('0 lb');
    await waitFor(() => expect(counter).toHaveTextContent('225 lb'), { timeout: 3000 });
    await user.click(screen.getByRole('button', { name: 'Next set' }));
    // Only the new 10s animate: one note (once the old ones have faded out).
    const svg = screen.getByRole('img', { name: /barbell loading diagram/i });
    await waitFor(() => expect(svg.querySelectorAll('[data-note]')).toHaveLength(1));
    expect(svg.querySelector('[data-note]')).toHaveTextContent('+10 each side');
    expect(svg.querySelector('[data-stage="p2:10"]')).toHaveAttribute('data-delay', '0');
    await waitFor(() => expect(screen.getByTestId('load-counter')).toHaveTextContent('245 lb'), { timeout: 3000 });
  });

  it('reduced motion: final state at once, total shown directly, no notes', async () => {
    motionFlag.reduced = true;
    const user = userEvent.setup();
    renderSheet(makeExercise([225]));
    expect(screen.getByTestId('load-counter')).toHaveTextContent('225 lb');
    const svg = screen.getByRole('img', { name: /barbell loading diagram/i });
    expect(svg.querySelectorAll('[data-note]')).toHaveLength(0);

    await user.click(screen.getByRole('button', { name: 'Machine' }));
    const stack = screen.getByRole('img', { name: /weight stack diagram/i });
    expect(stack).toHaveAttribute('data-motion', 'reduced');
    const pin = stack.querySelector('[data-stage="pin"]') as SVGElement;
    // The pin is already in its hole: a plain transform attribute, no motion style.
    expect(pin.getAttribute('transform')).toMatch(/^translate\(0 /);
    expect(pin.style.transform).toBe('');
    expect(screen.getByTestId('load-counter')).toHaveTextContent('220 lb');
  });
});

describe('showLoadCalculator', () => {
  it('shows for loadable equipment, machines, and cables, and hides for bodyweight', () => {
    expect(showLoadCalculator(makeExercise([100]))).toBe(true);
    expect(showLoadCalculator(makeExercise([30], { equipment: 'Dumbbells' }))).toBe(true);
    expect(showLoadCalculator(makeExercise([0], { equipment: 'Band' }))).toBe(true);
    expect(showLoadCalculator(makeExercise([90], { name: 'Lat Pulldown', equipment: 'Cables' }))).toBe(true);
    expect(showLoadCalculator(makeExercise([120], { name: 'Chest Press', equipment: 'Machine' }))).toBe(true);
    expect(showLoadCalculator(makeExercise([0], { name: 'Plank', equipment: 'Bodyweight' }))).toBe(false);
  });
});
