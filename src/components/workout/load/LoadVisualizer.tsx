// SVG visualizers for the load calculator: a side-on barbell with plates that
// slide on/off the sleeves, a pair (or one) of dumbbells, and bands that
// stretch from an anchor. Motion comes from src/lib/motion.ts presets; with
// `reduced` (prefers-reduced-motion) everything renders as plain SVG with no
// AnimatePresence, so changes are an instant swap.
import { useId } from 'react';
import { AnimatePresence, motion as fmotion } from 'framer-motion';
import { motion as motionTokens } from '@/lib/motion';
import { fmtWeight, unitLabel, type BandId, type LoadUnit } from '@/lib/loadCalculator';
import { BAND_COLOR, plateFill, plateLook } from './plateStyle';

const steel = 'hsl(var(--bar-steel))';
const sleeve = 'hsl(var(--bar-sleeve))';
const edge = 'hsl(var(--plate-edge))';
const ink = 'hsl(var(--ink))';

const slide = {
  duration: motionTokens.duration.smooth,
  ease: motionTokens.ease.springSoft,
};

// --- barbell -----------------------------------------------------------------

const CY = 60;
const SLEEVE_LEN = 74;
const LEFT_COLLAR = 84;
const RIGHT_COLLAR = 276;

interface PlacedPlate {
  key: string;
  plate: number;
  x: number;
  w: number;
  h: number;
  fill: string;
}

function placePlates(perSide: number[], unit: LoadUnit, side: 'left' | 'right'): PlacedPlate[] {
  const looks = perSide.map((p) => plateLook(p, unit));
  const raw = looks.reduce((s, l) => s + l.w, 0) + Math.max(looks.length - 1, 0);
  const k = raw > SLEEVE_LEN ? SLEEVE_LEN / raw : 1;
  let cursor = side === 'right' ? RIGHT_COLLAR + 1 : LEFT_COLLAR - 1;
  return perSide.map((plate, i) => {
    const look = looks[i];
    const w = look.w * k;
    const x = side === 'right' ? cursor : cursor - w;
    cursor = side === 'right' ? cursor + w + k : cursor - w - k;
    return { key: `${side}-${i}-${plate}`, plate, x, w, h: look.h, fill: plateFill(look.color) };
  });
}

function PlateRect({ p }: { p: PlacedPlate }) {
  return (
    <rect
      x={p.x}
      y={CY - p.h / 2}
      width={p.w}
      height={p.h}
      rx={Math.min(2, p.w / 3)}
      style={{ fill: p.fill, stroke: edge, strokeWidth: 0.75 }}
    />
  );
}

export interface BarbellVisualizerProps {
  perSide: number[];
  unit: LoadUnit;
  barLabel: string;
  barWeight: number;
  /** Plate-loaded machine: draw the two horns without a bar between them. */
  noBar?: boolean;
  reduced: boolean;
}

export function BarbellVisualizer({ perSide, unit, barLabel, barWeight, noBar, reduced }: BarbellVisualizerProps) {
  const id = useId();
  const u = unitLabel(unit);
  const left = placePlates(perSide, unit, 'left');
  const right = placePlates(perSide, unit, 'right');
  const desc = perSide.length
    ? `${barLabel}${noBar ? '' : ` (${fmtWeight(barWeight)} ${u})`} with ${perSide.map(fmtWeight).join(', ')} ${u} on each side.`
    : `${barLabel}${noBar ? '' : ` (${fmtWeight(barWeight)} ${u})`} with no plates.`;

  const renderSide = (plates: PlacedPlate[], dir: 1 | -1) =>
    reduced ? (
      plates.map((p) => (
        <g key={p.key} data-plate={p.plate}>
          <PlateRect p={p} />
        </g>
      ))
    ) : (
      <AnimatePresence initial={false}>
        {plates.map((p, i) => (
          <fmotion.g
            key={p.key}
            data-plate={p.plate}
            initial={{ x: dir * 60, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: dir * 60, opacity: 0 }}
            transition={{ ...slide, delay: i * 0.03 }}
          >
            <PlateRect p={p} />
          </fmotion.g>
        ))}
      </AnimatePresence>
    );

  return (
    <svg
      viewBox="0 0 360 120"
      role="img"
      aria-labelledby={`${id}-t ${id}-d`}
      data-motion={reduced ? 'reduced' : 'full'}
      className="h-auto w-full"
    >
      <title id={`${id}-t`}>{noBar ? 'Plate-loaded machine diagram' : 'Barbell loading diagram'}</title>
      <desc id={`${id}-d`}>{desc}</desc>
      {/* Shaft (dimmed for a plate-loaded machine: no bar weight). */}
      <rect x={90} y={CY - 3} width={180} height={6} rx={3} style={{ fill: steel, opacity: noBar ? 0.25 : 1 }} />
      {/* Sleeves + collars */}
      <rect x={6} y={CY - 5} width={78} height={10} rx={2} style={{ fill: sleeve }} />
      <rect x={276} y={CY - 5} width={78} height={10} rx={2} style={{ fill: sleeve }} />
      <rect x={LEFT_COLLAR} y={CY - 9} width={6} height={18} rx={1.5} style={{ fill: steel }} />
      <rect x={270} y={CY - 9} width={6} height={18} rx={1.5} style={{ fill: steel }} />
      {renderSide(left, -1)}
      {renderSide(right, 1)}
    </svg>
  );
}

// --- dumbbells ---------------------------------------------------------------

export interface DumbbellVisualizerProps {
  weight: number;
  count: 1 | 2;
  unit: LoadUnit;
  rackMax: number;
  reduced: boolean;
}

function Dumbbell({ cx, f, label }: { cx: number; f: number; label: string }) {
  const hw = 10 + 14 * f;
  const hh = 32 + 48 * f;
  const handle = 44;
  const cy = 52;
  return (
    <g>
      <rect x={cx - handle / 2} y={cy - 4} width={handle} height={8} rx={4} style={{ fill: steel }} />
      <rect x={cx - handle / 2 - hw} y={cy - hh / 2} width={hw} height={hh} rx={4} style={{ fill: sleeve, stroke: edge }} />
      <rect x={cx + handle / 2} y={cy - hh / 2} width={hw} height={hh} rx={4} style={{ fill: sleeve, stroke: edge }} />
      <text x={cx} y={112} textAnchor="middle" className="font-num" style={{ fill: ink, fontSize: 13, fontWeight: 700 }}>
        {label}
      </text>
    </g>
  );
}

export function DumbbellVisualizer({ weight, count, unit, rackMax, reduced }: DumbbellVisualizerProps) {
  const id = useId();
  const u = unitLabel(unit);
  const f = rackMax > 0 ? Math.min(Math.max(weight / rackMax, 0), 1) : 0;
  const centers = count === 1 ? [180] : [110, 250];
  const label = weight > 0 ? `${fmtWeight(weight)} ${u}` : '—';
  const bells = centers.map((cx) => <Dumbbell key={cx} cx={cx} f={f} label={label} />);
  return (
    <svg
      viewBox="0 0 360 120"
      role="img"
      aria-labelledby={`${id}-t ${id}-d`}
      data-motion={reduced ? 'reduced' : 'full'}
      className="h-auto w-full"
    >
      <title id={`${id}-t`}>Dumbbell diagram</title>
      <desc id={`${id}-d`}>
        {weight > 0 ? `${count === 2 ? 'Two' : 'One'} ${fmtWeight(weight)} ${u} dumbbell${count === 2 ? 's' : ''}.` : 'No dumbbell picked.'}
      </desc>
      {reduced ? (
        <g>{bells}</g>
      ) : (
        <AnimatePresence mode="popLayout" initial={false}>
          <fmotion.g
            key={`${weight}-${count}`}
            initial={motionTokens.preset.scale.initial}
            animate={motionTokens.preset.scale.animate}
            exit={motionTokens.preset.scale.exit}
            transition={motionTokens.preset.scale.transition}
            style={{ originX: 0.5, originY: 0.5 }}
          >
            {bells}
          </fmotion.g>
        </AnimatePresence>
      )}
    </svg>
  );
}

// --- bands -------------------------------------------------------------------

export interface BandVisualizerProps {
  bands: BandId[];
  /** Changes whenever the set changes so the bands re-stretch. */
  animKey: string;
  reduced: boolean;
}

const BAND_ORDER: BandId[] = ['yellow', 'red', 'blue', 'green', 'black'];

export function BandVisualizer({ bands, animKey, reduced }: BandVisualizerProps) {
  const id = useId();
  const gap = 34;
  const start = 180 - ((bands.length - 1) * gap) / 2;
  return (
    <svg
      viewBox="0 0 360 140"
      role="img"
      aria-labelledby={`${id}-t ${id}-d`}
      data-motion={reduced ? 'reduced' : 'full'}
      className="h-auto w-full"
    >
      <title id={`${id}-t`}>Band diagram</title>
      <desc id={`${id}-d`}>
        {bands.length ? `${bands.join(' and ')} band${bands.length > 1 ? 's' : ''}, stretched.` : 'No band picked.'}
      </desc>
      {/* Anchor rod */}
      <rect x={60} y={10} width={240} height={8} rx={4} style={{ fill: steel }} />
      {bands.map((b, i) => {
        const strength = BAND_ORDER.indexOf(b);
        const loop = (
          <rect
            x={start + i * gap - 10}
            y={14}
            width={20}
            height={112}
            rx={10}
            style={{
              fill: 'none',
              stroke: plateFill(BAND_COLOR[b]),
              strokeWidth: 3 + strength * 1.5,
            }}
          />
        );
        return reduced ? (
          <g key={`${b}-${i}`} data-band={b}>
            {loop}
          </g>
        ) : (
          <fmotion.g
            key={`${animKey}-${b}-${i}`}
            data-band={b}
            initial={{ scaleY: 0.45 }}
            animate={{ scaleY: 1 }}
            transition={{ duration: motionTokens.duration.slow, ease: motionTokens.ease.springBouncy, delay: i * 0.05 }}
            style={{ originY: 0 }}
          >
            {loop}
          </fmotion.g>
        );
      })}
    </svg>
  );
}
