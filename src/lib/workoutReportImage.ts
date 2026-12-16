/**
 * Draws a workout report as a tall PNG for sharing. Plain canvas, in the app's
 * own tokens and typeface. Exercise clips are left out on purpose: they are
 * served from another site, and drawing one would make the canvas unreadable.
 */
import type { ReportExercise } from './workoutReport';
import { exerciseHue } from '../components/ExerciseThumbnail';

export interface ReportImageInput {
  name: string;
  date: string;
  stats: readonly { label: string; value: string }[];
  exercises: readonly ReportExercise[];
  includeNotes: boolean;
}

const WIDTH = 400;
const PAD = 24;
const INNER = WIDTH - PAD * 2;
const ROW = 34;
const SETS_X = PAD + 18;
const LOAD_X = PAD + 64;
/** iOS refuses canvases over ~16.7M pixels, so very long sessions scale down. */
const MAX_PIXELS = 16_000_000;

const FONT = 'Archivo, system-ui, sans-serif';

function token(name: string): string {
  return `hsl(${getComputedStyle(document.documentElement).getPropertyValue(name).trim()})`;
}

/** Word-wraps to `max` px, breaking any single word that is wider than that. */
export function wrapText(measure: (s: string) => number, text: string, max: number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\n+/)) {
    let line = '';
    for (let word of para.split(/\s+/).filter(Boolean)) {
      const joined = line ? `${line} ${word}` : word;
      if (measure(joined) <= max) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      while (measure(word) > max && word.length > 1) {
        let n = word.length - 1;
        while (n > 1 && measure(word.slice(0, n)) > max) n--;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    if (line) lines.push(line);
  }
  return lines;
}

/** Lays the report out top to bottom; returns its height. Paints when `paint`. */
function layout(ctx: CanvasRenderingContext2D, input: ReportImageInput, paint: boolean): number {
  const color = {
    ink: token('--ink'),
    muted: token('--ink-muted'),
    raised: token('--surface-raised'),
    hairline: token('--hairline'),
    accent: token('--accent'),
  };
  const write = (text: string, x: number, y: number, font: string, fill: string, align: CanvasTextAlign = 'left') => {
    if (!paint) return;
    ctx.font = `${font} ${FONT}`;
    ctx.fillStyle = fill;
    ctx.textAlign = align;
    ctx.fillText(text, x, y);
  };
  const wrap = (text: string, font: string, max: number) => {
    ctx.font = `${font} ${FONT}`;
    return wrapText((s) => ctx.measureText(s).width, text, max);
  };

  let y = PAD;
  for (const line of wrap(input.name, '800 28px', INNER)) {
    y += 30;
    write(line, PAD, y, '800 28px', color.ink);
  }
  y += 24;
  write(input.date, PAD, y, '500 14px', color.muted);

  y += 42;
  const col = INNER / input.stats.length;
  input.stats.forEach((s, i) => {
    write(s.value, PAD + col * i, y, '800 20px', color.accent);
    write(s.label, PAD + col * i, y + 19, '500 12px', color.muted);
  });
  y += 40;

  for (const ex of input.exercises) {
    if (paint) {
      ctx.fillStyle = color.hairline;
      ctx.fillRect(PAD, y, INNER, 1);
    }
    y += 12;
    wrap(ex.name, '700 17px', INNER - 22).forEach((line, i) => {
      y += 22;
      if (i === 0 && paint) {
        ctx.fillStyle = token(`--muscle-${exerciseHue(ex.muscleGroup)}`);
        ctx.beginPath();
        ctx.arc(PAD + 5, y - 6, 5, 0, Math.PI * 2);
        ctx.fill();
      }
      write(line, PAD + 22, y, '700 17px', color.ink);
    });
    if (input.includeNotes && ex.notes) {
      y += 4;
      for (const line of wrap(ex.notes, '500 13px', INNER - 22)) {
        y += 18;
        write(line, PAD + 22, y, '500 13px', color.muted);
      }
    }
    if (ex.sets.length === 0) {
      y += 24;
      write(ex.totals, PAD + 22, y, '500 14px', color.muted);
    } else {
      y += 28;
      write('Set', SETS_X, y, '500 12px', color.muted, 'center');
      write(ex.setsLabel, LOAD_X, y, '500 12px', color.muted);
      y += 8;
      ex.sets.forEach((set, i) => {
        if (i % 2 === 1 && paint) {
          ctx.fillStyle = color.raised;
          ctx.beginPath();
          ctx.roundRect(PAD, y, INNER, ROW, 10);
          ctx.fill();
        }
        write(String(i + 1), SETS_X, y + 22, '700 15px', color.ink, 'center');
        write(set, LOAD_X, y + 22, '500 15px', color.ink);
        y += ROW;
      });
    }
    y += 16;
  }
  return y + PAD - 12;
}

export async function renderWorkoutReportImage(input: ReportImageInput): Promise<Blob> {
  // Canvas text falls back silently if the web font isn't in yet.
  await Promise.all(
    ['500 14px', '700 17px', '800 28px'].map((f) => document.fonts?.load(`${f} Archivo`)),
  ).catch(() => undefined);

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  const height = Math.ceil(layout(ctx, input, false));
  const scale = Math.min(2.7, Math.sqrt(MAX_PIXELS / (WIDTH * height)));
  canvas.width = Math.floor(WIDTH * scale);
  canvas.height = Math.floor(height * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = token('--surface-subtle');
  ctx.fillRect(0, 0, WIDTH, height);
  layout(ctx, input, true);

  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the picture'))), 'image/png');
  });
}
