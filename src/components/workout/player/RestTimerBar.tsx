// RestTimerBar — the rest timer (Tempo). Idle it's one quiet bar at the bottom
// of the player: tap to start the default rest, or the chevron for presets + a
// custom timer. While a rest runs it has two layouts the lifter swipes between:
//   - expanded: takes over the player — a large amber ring counting down,
//     -15s / +15s / Skip, and an "Up next" card. Swipe down (or the chevron)
//     to dock it.
//   - docked: a compact bar in the idle bar's slot (time left, a thin progress
//     line, -15s / +15s / Skip) so the workout stays visible and usable above
//     it. Swipe up (or the chevron) to expand it.
// The last choice lives in redux (`restTimerDocked`) so the next rest opens the
// same way; default is expanded. (The player column must be `relative`.)
//
// This component also OWNS the countdown engine (the 1s tick, background-resume
// reconciliation, beeps, and auto-advance on completion) — ported verbatim from
// the old <RestTimer> widget — so exactly one engine runs on the workout page.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Plus, Minus, X, Timer } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useAppDispatch, useAppSelector } from '../../../store/hooks';
import {
  updateRestTimer,
  stopRestTimer,
  startRestTimer,
  setRestTimerDocked,
  adjustRestTimer,
  nextSet,
  advanceToNextSupersetRound,
  setShowCompletionModal,
  updateExercise,
} from '../../../store/slices/workoutSlice';
import { remainingSeconds, isElapsed } from '../../../lib/restTimer';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { formatRepRange } from '@/lib/progression/setPrescription';
import { formatSetCompact, isStandardMeasure, measureOf } from '@/lib/setMeasure';
import { cn } from '@/lib/utils';
import { motion as motionTokens } from '@/lib/motion';

const PRESETS: Array<{ label: string; seconds: number }> = [
  { label: '30s', seconds: 30 },
  { label: '1m', seconds: 60 },
  { label: '1.5m', seconds: 90 },
  { label: '2m', seconds: 120 },
  { label: '3m', seconds: 180 },
  { label: '5m', seconds: 300 },
];

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

// --- sound helpers (ported from RestTimer) ---
function playBeep() {
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.frequency.setValueAtTime(800, ctx.currentTime);
  gain.gain.setValueAtTime(0.3, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.1);
  osc.start(ctx.currentTime);
  osc.stop(ctx.currentTime + 0.1);
}
function playCompletionSound() {
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  [523, 659, 784].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.setValueAtTime(freq, ctx.currentTime + i * 0.15);
    gain.gain.setValueAtTime(0.3, ctx.currentTime + i * 0.15);
    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + i * 0.15 + 0.2);
    osc.start(ctx.currentTime + i * 0.15);
    osc.stop(ctx.currentTime + i * 0.15 + 0.2);
  });
}

// --- vertical swipe (dock / expand) ---
// Pointer-event gesture, vertical only. Nothing happens until the pointer
// travels DRAG_SLOP px, so taps on the buttons inside stay plain clicks; once a
// drag starts, the click that follows it is swallowed so releasing over Skip
// can't skip. A drag counts when it travels SWIPE_DISTANCE px in the swipe
// direction, or SWIPE_MIN_DISTANCE px as a quick flick (>= SWIPE_VELOCITY).
const DRAG_SLOP = 8; // px
const SWIPE_DISTANCE = 64; // px
const SWIPE_MIN_DISTANCE = 24; // px
const SWIPE_VELOCITY = 0.5; // px per ms

function useVerticalSwipe(direction: 'up' | 'down', onSwipe: () => void) {
  const startRef = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const draggingRef = useRef(false);
  const suppressClickRef = useRef(false);
  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);

  const reset = () => {
    startRef.current = null;
    draggingRef.current = false;
    setDragging(false);
    setOffset(0);
  };

  const handlers = {
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      suppressClickRef.current = false;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      startRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now() };
      draggingRef.current = false;
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const start = startRef.current;
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!draggingRef.current) {
        if (Math.abs(dx) < DRAG_SLOP && Math.abs(dy) < DRAG_SLOP) return;
        if (Math.abs(dx) > Math.abs(dy)) {
          // Horizontal — not ours.
          startRef.current = null;
          return;
        }
        draggingRef.current = true;
        setDragging(true);
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
      // Follow the finger in the swipe direction only (half-speed when docked
      // so the compact bar doesn't fly off over the list).
      setOffset(direction === 'down' ? Math.max(0, dy) : Math.min(0, dy) / 2);
    },
    onPointerUp: (e: React.PointerEvent<HTMLElement>) => {
      const start = startRef.current;
      if (!start || e.pointerId !== start.id) return;
      if (draggingRef.current) {
        suppressClickRef.current = true;
        const dy = e.clientY - start.y;
        const distance = direction === 'down' ? dy : -dy;
        const elapsed = Math.max(1, performance.now() - start.t);
        if (
          distance >= SWIPE_DISTANCE ||
          (distance >= SWIPE_MIN_DISTANCE && distance / elapsed >= SWIPE_VELOCITY)
        ) {
          onSwipe();
        }
      }
      reset();
    },
    onPointerCancel: () => reset(),
    onClickCapture: (e: React.MouseEvent<HTMLElement>) => {
      if (suppressClickRef.current) {
        suppressClickRef.current = false;
        e.stopPropagation();
        e.preventDefault();
      }
    },
  };

  return { handlers, offset, dragging };
}

export const RestTimerBar: React.FC = () => {
  const dispatch = useAppDispatch();
  const { restTimer, activeWorkout } = useAppSelector((s) => s.workout);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(2);
  const [customSeconds, setCustomSeconds] = useState(0);
  const reduced = useReducedMotion() ?? false;
  const docked = useAppSelector((s) => s.workout.restTimerDocked);
  const dock = useCallback(() => dispatch(setRestTimerDocked(true)), [dispatch]);
  const expand = useCallback(() => dispatch(setRestTimerDocked(false)), [dispatch]);
  // When the chevron itself is used, hand focus to the opposite chevron (the
  // pressed one unmounts) so keyboard users can toggle straight back.
  const dockButtonRef = useRef<HTMLButtonElement>(null);
  const expandButtonRef = useRef<HTMLButtonElement>(null);
  const moveFocusRef = useRef(false);
  useEffect(() => {
    if (!moveFocusRef.current) return;
    moveFocusRef.current = false;
    (docked ? expandButtonRef : dockButtonRef).current?.focus();
  }, [docked]);
  const expandedSwipe = useVerticalSwipe('down', dock);
  const dockedSwipe = useVerticalSwipe('up', expand);

  const currentExercise = activeWorkout?.exercises[activeWorkout.currentExerciseIndex];
  const defaultDuration = currentExercise?.restTime || 120;

  // --- countdown engine (ported from RestTimer) ---
  const activeWorkoutRef = useRef(activeWorkout);
  activeWorkoutRef.current = activeWorkout;
  const restTimerRef = useRef(restTimer);
  restTimerRef.current = restTimer;
  const completedForRef = useRef<number | null>(null);
  const lastBeepSecondRef = useRef<number | null>(null);

  const handleCompletion = useCallback(() => {
    playCompletionSound();
    setTimeout(() => {
      const workout = activeWorkoutRef.current;
      if (workout) {
        const exercise = workout.exercises[workout.currentExerciseIndex];
        const totalSets = workout.exercises.reduce((t, ex) => t + ex.sets.length, 0);
        const completedSets = workout.exercises.reduce(
          (t, ex) => t + ex.sets.filter((set) => set.completed).length,
          0,
        );
        // Cursor-independent: list mode logs cards out of order, so a finished
        // rest on a fully logged workout opens the modal wherever the cursor sits.
        if (completedSets === totalSets) {
          dispatch(setShowCompletionModal(true));
        } else if (exercise.isSuperset && exercise.supersetId) {
          dispatch(advanceToNextSupersetRound());
        } else {
          dispatch(nextSet());
        }
      } else {
        dispatch(nextSet());
      }
    }, 1000);
  }, [dispatch]);

  const syncFromTargetEndTime = useCallback(() => {
    const { isActive, targetEndTime } = restTimerRef.current;
    if (!isActive || targetEndTime == null) return;
    const now = Date.now();
    const remaining = remainingSeconds(targetEndTime, now);
    dispatch(updateRestTimer(remaining));
    if (remaining <= 3 && remaining > 0 && lastBeepSecondRef.current !== remaining) {
      lastBeepSecondRef.current = remaining;
      playBeep();
    }
    if (isElapsed(targetEndTime, now) && completedForRef.current !== targetEndTime) {
      completedForRef.current = targetEndTime;
      handleCompletion();
    }
  }, [dispatch, handleCompletion]);

  useEffect(() => {
    if (!restTimer.isActive || restTimer.targetEndTime == null) {
      lastBeepSecondRef.current = null;
      return;
    }
    syncFromTargetEndTime();
    const interval = setInterval(syncFromTargetEndTime, 1000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') syncFromTargetEndTime();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [restTimer.isActive, restTimer.targetEndTime, syncFromTargetEndTime]);

  // --- controls ---
  const startDuration = useCallback(
    (duration: number, saveDefault = true) => {
      dispatch(startRestTimer({ duration }));
      if (saveDefault && currentExercise && activeWorkout) {
        dispatch(
          updateExercise({
            exerciseId: currentExercise.id,
            sets: currentExercise.sets,
            restTime: duration,
          }),
        );
      }
    },
    [dispatch, currentExercise, activeWorkout],
  );

  const handleSkip = useCallback(() => {
    dispatch(stopRestTimer());
    const workout = activeWorkoutRef.current;
    if (workout) {
      const exercise = workout.exercises[workout.currentExerciseIndex];
      if (exercise.isSuperset && exercise.supersetId) dispatch(advanceToNextSupersetRound());
      else dispatch(nextSet());
    } else {
      dispatch(nextSet());
    }
  }, [dispatch]);

  const adjustCustom = (dm: number, ds: number) => {
    setCustomMinutes((m) => Math.max(0, m + dm));
    setCustomSeconds((s) => Math.max(0, Math.min(59, s + ds)));
  };

  const active = restTimer.isActive;
  const remaining = restTimer.timeRemaining;
  const allLogged =
    !!activeWorkout &&
    activeWorkout.exercises.every((ex) => ex.sets.every((set) => set.completed));
  const remainingFraction =
    active && restTimer.duration > 0 ? Math.max(0, Math.min(1, remaining / restTimer.duration)) : 1;

  // "Up next" — the next NOT-completed set across the workout (skips already-logged
  // sets and cards, handling list mode out-of-order logging and Cards mode).
  // Supersets advance by round (first round partner A, then B; then round 2 A, B...).
  const upNext = (() => {
    if (!activeWorkout) return null;

    type SetCandidate = {
      exerciseIndex: number;
      setIndex: number;
      set: (typeof activeWorkout.exercises)[number]['sets'][number];
    };

    const orderedCandidates: SetCandidate[] = [];
    const visitedExercises = new Set<number>();

    for (let i = 0; i < activeWorkout.exercises.length; i++) {
      if (visitedExercises.has(i)) continue;
      const ex = activeWorkout.exercises[i];

      if (ex.isSuperset && ex.supersetId) {
        const partnerIndices: number[] = [];
        activeWorkout.exercises.forEach((candidate, idx) => {
          if (candidate.isSuperset && candidate.supersetId === ex.supersetId) {
            partnerIndices.push(idx);
            visitedExercises.add(idx);
          }
        });

        const maxSets = Math.max(
          ...partnerIndices.map((idx) => activeWorkout.exercises[idx].sets.length),
        );
        for (let round = 0; round < maxSets; round++) {
          partnerIndices.forEach((idx) => {
            const partnerSet = activeWorkout.exercises[idx].sets[round];
            if (partnerSet) {
              orderedCandidates.push({
                exerciseIndex: idx,
                setIndex: round,
                set: partnerSet,
              });
            }
          });
        }
      } else {
        visitedExercises.add(i);
        ex.sets.forEach((set, sIdx) => {
          orderedCandidates.push({
            exerciseIndex: i,
            setIndex: sIdx,
            set,
          });
        });
      }
    }

    const currentIndex = orderedCandidates.findIndex(
      (c) =>
        c.exerciseIndex === activeWorkout.currentExerciseIndex &&
        c.setIndex === activeWorkout.currentSetIndex,
    );

    let nextCandidate: SetCandidate | undefined;
    if (currentIndex !== -1) {
      for (let offset = 1; offset < orderedCandidates.length; offset++) {
        const candidate = orderedCandidates[(currentIndex + offset) % orderedCandidates.length];
        if (!candidate.set.completed) {
          nextCandidate = candidate;
          break;
        }
      }
    }

    if (!nextCandidate) {
      nextCandidate = orderedCandidates.find((c) => !c.set.completed);
    }

    if (!nextCandidate) return null;

    const nextExercise = activeWorkout.exercises[nextCandidate.exerciseIndex];
    return {
      name: nextExercise.customTitle || nextExercise.exercise.name,
      setLabel: `set ${nextCandidate.setIndex + 1}`,
      set: nextCandidate.set,
      measure: measureOf(nextExercise),
    };
  })();

  return (
    <>
      {/* Idle: one quiet bar at the bottom of the player. */}
      {!active && (
        <div className="shrink-0 px-3 pb-3 pt-2">
          <div className="flex items-center gap-2">
            {allLogged ? (
              <Button
                variant="primary"
                size="lg"
                onClick={() => dispatch(setShowCompletionModal(true))}
                className="flex-1"
              >
                Finish workout
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="lg"
                onClick={() => startDuration(defaultDuration)}
                className="relative flex-1 justify-start pl-5"
              >
                <Timer size={18} aria-hidden="true" className="text-ink-muted" />
                <span>Start rest</span>
                <span className="ml-auto pr-1 font-num font-tabular text-ink-muted">
                  {formatTime(defaultDuration)}
                </span>
              </Button>
            )}
            <IconButton
              variant="secondary"
              size="lg"
              onClick={() => setSheetOpen(true)}
              aria-label="Rest timer options"
            >
              <ChevronUp size={20} />
            </IconButton>
          </div>
        </div>
      )}

      {/* Resting, docked: a compact bar in the idle bar's slot. It stays in the
          column's flow (shrink-0), so the list/deck above just gets shorter and
          nothing above it is covered. */}
      {active && docked && (
        <motion.section
          key="rest-docked"
          aria-label="Rest timer, docked"
          initial={reduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: reduced ? motionTokens.duration.snap : motionTokens.duration.smooth, ease: motionTokens.ease.springSoft }}
          className="shrink-0 px-3 pb-3 pt-2"
        >
          <div
            {...dockedSwipe.handlers}
            data-testid="rest-timer-docked-surface"
            style={{
              transform: dockedSwipe.offset ? `translateY(${dockedSwipe.offset}px)` : undefined,
              transition: dockedSwipe.dragging || reduced ? 'none' : `transform ${motionTokens.duration.smooth}s cubic-bezier(${motionTokens.ease.springSoft.join(',')})`,
            }}
            className="touch-none select-none rounded-3xl bg-surface-subtle px-3 pb-3 pt-1.5"
          >
            <div aria-hidden="true" className="mx-auto mb-1.5 h-1 w-10 rounded-full bg-hairline" />
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1" aria-live="off">
                <span
                  role="timer"
                  aria-label={`${formatTime(remaining)} of rest left`}
                  className="block font-display font-tabular text-title leading-none text-ink"
                >
                  {formatTime(remaining)}
                </span>
                <span className="text-caption text-ink-muted">rest</span>
              </div>
              <Button variant="secondary" size="md" className="px-3" onClick={() => dispatch(adjustRestTimer(-15))}>
                −15s
              </Button>
              <Button variant="secondary" size="md" className="px-3" onClick={() => dispatch(adjustRestTimer(15))}>
                +15s
              </Button>
              <Button
                variant="ghost"
                size="md"
                className="border-2 border-accent px-3 text-accent hover:bg-accent/10 hover:text-accent"
                onClick={handleSkip}
              >
                Skip
              </Button>
              <IconButton
                ref={expandButtonRef}
                variant="secondary"
                onClick={() => {
                  moveFocusRef.current = true;
                  expand();
                }}
                aria-label="Expand rest timer"
              >
                <ChevronUp size={20} />
              </IconButton>
            </div>
            <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-surface-raised" aria-hidden="true">
              <div
                className="h-full rounded-full bg-accent"
                style={{
                  width: `${remainingFraction * 100}%`,
                  transition: reduced ? 'none' : 'width 1s linear',
                }}
              />
            </div>
          </div>
        </motion.section>
      )}

      {/* Resting, expanded: the timer takes over the player. */}
      <AnimatePresence>
        {active && !docked && (
          <motion.section
            key="rest"
            aria-label="Rest timer"
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: 32 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: 32 }}
            transition={{ duration: reduced ? motionTokens.duration.snap : motionTokens.duration.smooth, ease: motionTokens.ease.springSoft }}
            className="absolute inset-0 z-30"
          >
            <div
              {...expandedSwipe.handlers}
              data-testid="rest-timer-expanded-surface"
              style={{
                transform: expandedSwipe.offset ? `translateY(${expandedSwipe.offset}px)` : undefined,
                transition: expandedSwipe.dragging || reduced ? 'none' : `transform ${motionTokens.duration.smooth}s cubic-bezier(${motionTokens.ease.springSoft.join(',')})`,
              }}
              className="flex h-full touch-none select-none flex-col items-center bg-surface px-4 pb-4 pt-2"
            >
              <div aria-hidden="true" className="mb-2 h-1 w-10 shrink-0 rounded-full bg-hairline" />
              <div className="flex w-full items-center justify-between">
                <IconButton
                  ref={dockButtonRef}
                  variant="secondary"
                  onClick={() => {
                    moveFocusRef.current = true;
                    dock();
                  }}
                  aria-label="Dock rest timer"
                >
                  <ChevronDown size={18} />
                </IconButton>
                <p className="text-body-sm font-semibold text-ink-muted">Rest</p>
                <IconButton
                  variant="secondary"
                  onClick={() => dispatch(stopRestTimer())}
                  aria-label="Stop timer and stay on this set"
                >
                  <X size={18} />
                </IconButton>
              </div>
              <div className="relative my-auto aspect-square w-full max-w-[290px]">
                <svg viewBox="0 0 290 290" className="h-full w-full" aria-hidden="true">
                  <circle cx="145" cy="145" r={RING_R} fill="none" strokeWidth="14" className="stroke-surface-raised" />
                  <circle
                    cx="145"
                    cy="145"
                    r={RING_R}
                    fill="none"
                    strokeWidth="14"
                    strokeLinecap="round"
                    strokeDasharray={RING_C}
                    strokeDashoffset={RING_C * (1 - remainingFraction)}
                    transform="rotate(-90 145 145)"
                    className="stroke-accent"
                    style={{ transition: reduced ? 'none' : 'stroke-dashoffset 1s linear' }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center" aria-live="off">
                  <span
                    role="timer"
                    aria-label={`${formatTime(remaining)} of rest left`}
                    className="font-display font-tabular text-[76px] leading-none text-ink"
                  >
                    {formatTime(remaining)}
                  </span>
                  <span className="mt-2 text-body-sm text-ink-muted">
                    of {formatTime(restTimer.duration)} rest
                  </span>
                </div>
              </div>

              <div className="mb-5 flex w-full max-w-[320px] gap-2">
                <Button variant="secondary" size="lg" className="flex-1" onClick={() => dispatch(adjustRestTimer(-15))}>
                  −15s
                </Button>
                <Button variant="secondary" size="lg" className="flex-1" onClick={() => dispatch(adjustRestTimer(15))}>
                  +15s
                </Button>
                <Button
                  variant="ghost"
                  size="lg"
                  className="flex-1 border-2 border-accent text-accent hover:bg-accent/10 hover:text-accent"
                  onClick={handleSkip}
                >
                  Skip
                </Button>
              </div>

              {upNext && (
                <div className="w-full rounded-3xl bg-surface-subtle p-5">
                  <p className="text-caption text-ink-muted">Up next: {upNext.setLabel}</p>
                  <div className="mt-1 flex items-baseline justify-between gap-3">
                    <p className="min-w-0 truncate text-body font-bold text-ink">{upNext.name}</p>
                    <p className="shrink-0 font-display font-tabular text-title text-accent-2">
                      {isStandardMeasure(upNext.measure) ? (
                        <>
                          {upNext.set.weight ? `${upNext.set.weight} × ` : ''}
                          {formatRepRange(upNext.set) ?? upNext.set.reps}
                        </>
                      ) : (
                        formatSetCompact(upNext.set, upNext.measure, formatRepRange(upNext.set) ?? undefined)
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>
          </motion.section>
        )}
      </AnimatePresence>

      {/* Presets + custom timer */}
      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent className="mx-auto max-w-md">
          <SheetTitle>Rest timer</SheetTitle>
          <SheetDescription>Pick a length. It becomes this exercise’s default.</SheetDescription>

          <div className="mt-5 grid grid-cols-3 gap-2">
            {PRESETS.map((p) => {
              const isDefault = currentExercise?.restTime === p.seconds;
              return (
                <button
                  key={p.seconds}
                  type="button"
                  aria-pressed={isDefault}
                  onClick={() => {
                    startDuration(p.seconds);
                    setSheetOpen(false);
                  }}
                  className={cn(
                    'min-h-touch-lg rounded-full font-num font-tabular text-body font-semibold transition-colors duration-snap',
                    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
                    isDefault
                      ? 'bg-accent-2 text-accent-2-fg'
                      : 'bg-surface-raised text-ink hover:bg-surface-raised/70',
                  )}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="mt-6 border-t border-hairline pt-5">
            <p className="mb-3 text-body-sm font-semibold text-ink">Custom</p>
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <IconButton variant="secondary" onClick={() => adjustCustom(-1, 0)} aria-label="Minus one minute">
                  <Minus size={16} />
                </IconButton>
                <span className="w-12 text-center font-num font-tabular text-title text-ink">
                  {customMinutes}m
                </span>
                <IconButton variant="secondary" onClick={() => adjustCustom(1, 0)} aria-label="Plus one minute">
                  <Plus size={16} />
                </IconButton>
              </div>
              <div className="flex items-center gap-2">
                <IconButton variant="secondary" onClick={() => adjustCustom(0, -15)} aria-label="Minus fifteen seconds">
                  <Minus size={16} />
                </IconButton>
                <span className="w-12 text-center font-num font-tabular text-title text-ink">
                  {customSeconds}s
                </span>
                <IconButton variant="secondary" onClick={() => adjustCustom(0, 15)} aria-label="Plus fifteen seconds">
                  <Plus size={16} />
                </IconButton>
              </div>
            </div>
            <Button
              size="xl"
              className="mt-5"
              onClick={() => {
                startDuration(customMinutes * 60 + customSeconds);
                setSheetOpen(false);
              }}
            >
              Start {customMinutes}:{customSeconds.toString().padStart(2, '0')}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
};

const RING_R = 130;
const RING_C = 2 * Math.PI * RING_R;
