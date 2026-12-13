import type { ExerciseEmphasis } from '../types/exercise';
import type { SetMeasure } from '../lib/setMeasure';

export interface ParsedSet {
  reps: number | { min: number; max: number };
  weight?: number;
  unit?: 'lbs' | 'kg';
  rpe?: number;
  /** Seconds, for a timed set ("3x30s Plank"). */
  time?: number;
  /** Band tension number ("@band 3"). */
  band?: number;
  distance?: number;
}

export interface ParsedExercise {
  name: string;
  sets: ParsedSet[];
  notes?: string;
  restTime?: number;
  emphasis?: ExerciseEmphasis;
  /** Only what the text states (seconds → time, "@band" → band); the rest is inferred. */
  measure?: Partial<SetMeasure>;
  supersetGroup?: number;
}

export interface ParsedWorkout {
  exercises: ParsedExercise[];
  supersets: ParsedExercise[][];
}

export interface ParseError {
  line: number;
  column: number;
  message: string;
  suggestion?: string;
}

export interface ParseResult {
  success: boolean;
  workout?: ParsedWorkout;
  errors: ParseError[];
  warnings: string[];
}