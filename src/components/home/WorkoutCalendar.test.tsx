import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import plannedWorkoutsReducer, { planAdded } from '../../store/slices/plannedWorkoutsSlice';
import scheduleReducer from '../../store/slices/scheduleSlice';
import { WorkoutCalendar } from './WorkoutCalendar';
import type { CalendarMonth, WorkoutCalendarDay } from '../../utils/statsCalculator';
import type { PlannedDay } from '../../types/schedule';
import { toDateKey } from '../../lib/dateKey';

function createTestStore() {
  return configureStore({
    reducer: {
      plannedWorkouts: plannedWorkoutsReducer,
      schedule: scheduleReducer,
    },
  });
}

// One week starting today (all days today-or-future, so 'planned' can show).
function makeWeek(planned: Record<number, PlannedDay | null> = {}): CalendarMonth {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const start = new Date(today);
  start.setDate(today.getDate() - today.getDay()); // Sunday of this week
  const days: WorkoutCalendarDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = new Date(start);
    date.setDate(start.getDate() + i);
    const isToday = date.getTime() === today.getTime();
    days.push({
      date,
      workouts: [],
      isToday,
      isPast: date.getTime() < today.getTime(),
      isCurrentMonth: true,
      dayNumber: date.getDate(),
      planned: planned[i] ?? null,
    });
  }
  return { year: today.getFullYear(), month: today.getMonth(), monthName: 'Test', days };
}

function programDay(dateKey: string): PlannedDay {
  return {
    dateKey,
    templateId: 'charlie-split',
    dayType: 'push',
    cycleIndex: 0,
    cycleOrdinal: 1,
    variantLabel: 'Push A',
    status: 'planned',
    preview: [],
  } as PlannedDay;
}

function renderCalendar(store: ReturnType<typeof createTestStore>, data: CalendarMonth) {
  return render(
    <Provider store={store}>
      <WorkoutCalendar
        calendarData={data}
        isLoading={false}
        onDayClick={() => {}}
        onNavigateMonth={() => {}}
        onResetToCurrentMonth={() => {}}
      />
    </Provider>,
  );
}

// Pick a future (or today) slot in the week so the planned state is reachable.
function futureIndex(data: CalendarMonth, skip: number[] = []): number {
  const i = data.days.findIndex((d, idx) => !d.isPast && !skip.includes(idx));
  if (i < 0) throw new Error('no future day');
  return i;
}

function cellFor(day: WorkoutCalendarDay): HTMLElement {
  return screen.getByRole('button', {
    name: new RegExp(`^\\w{3} ${day.date.toDateString()}`),
  });
}

describe('WorkoutCalendar — custom plans on program rest days', () => {
  it('draws a program rest day holding a custom planned workout as planned, with its name', () => {
    const store = createTestStore();
    const data = makeWeek();
    const i = futureIndex(data);
    const day = data.days[i];
    store.dispatch(
      planAdded({ dateKey: toDateKey(day.date), name: 'Connector Arms', exercises: [] }),
    );
    renderCalendar(store, data);
    const cell = cellFor(day);
    expect(cell.getAttribute('aria-label')).toContain('planned Connector Arms');
    expect(cell.getAttribute('aria-label')).not.toContain('rest day');
    expect(cell.querySelector('.border-dashed')).not.toBeNull();
  });

  it('a custom plan wins over the program day on the same date', () => {
    const store = createTestStore();
    const base = makeWeek();
    const i = futureIndex(base);
    const day = base.days[i];
    const data = makeWeek({ [i]: programDay(toDateKey(day.date)) });
    store.dispatch(
      planAdded({ dateKey: toDateKey(day.date), name: 'Assistant Legs', exercises: [] }),
    );
    renderCalendar(store, data);
    expect(cellFor(data.days[i]).getAttribute('aria-label')).toContain('planned Assistant Legs');
  });

  it('ignores done/skipped custom plans on a rest day', () => {
    const store = createTestStore();
    const data = makeWeek();
    const i = futureIndex(data);
    const day = data.days[i];
    store.dispatch(
      planAdded({
        dateKey: toDateKey(day.date),
        name: 'Skipped Thing',
        exercises: [],
        status: 'skipped',
      }),
    );
    renderCalendar(store, data);
    const label = cellFor(day).getAttribute('aria-label') ?? '';
    expect(label).not.toContain('Skipped Thing');
    expect(label).toMatch(/, (rest day|today)$/);
  });

  it('a program rest day without a custom plan still renders as rest', () => {
    const store = createTestStore();
    const data = makeWeek();
    const i = futureIndex(data);
    const day = data.days[i];
    renderCalendar(store, data);
    const cell = cellFor(day);
    expect(cell.getAttribute('aria-label')).toMatch(/, (rest day|today)$/);
    expect(cell.querySelector('.border-dashed')).toBeNull();
  });

  it('a program training day still renders as before', () => {
    const store = createTestStore();
    const base = makeWeek();
    const i = futureIndex(base);
    const data = makeWeek({ [i]: programDay(toDateKey(base.days[i].date)) });
    renderCalendar(store, data);
    const cell = cellFor(data.days[i]);
    expect(cell.getAttribute('aria-label')).toMatch(/, planned push$/);
    expect(cell.getAttribute('title')).toBe('Planned: Push A');
    expect(cell.querySelector('.border-dashed.border-muscle-push')).not.toBeNull();
  });
});
