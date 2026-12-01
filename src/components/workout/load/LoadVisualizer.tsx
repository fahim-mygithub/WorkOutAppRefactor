// SVG visualizers for the load calculator: a side-on barbell (or a
// plate-loaded machine's horns), a pin-loaded stack, a pair (or one) of
// dumbbells, and bands stretched from an anchor.
//
// Each one builds up in stages (stagedBuild.ts): the bar / stack / sled
// first, then each plate heaviest first (mirrored on both sleeves), the pin
// down to its hole, the add-on, each dumbbell, each band. A running total
// counts in step above the drawing and a note labels the newest element.
// Only what changed animates. With `reduced` (prefers-reduced-motion)
// everything renders as plain SVG at its final state and the total is shown
// directly. The answer text in the sheet stays the source of truth.
import { useId } from 'react';
import { AnimatePresence, motion as fmotion, type Variants } from 'framer-motion';
import {
  bandRange,
  fmtWeight,
  unitLabel,
  type BandId,
  type LoadUnit,
  type PinChoice,
} from '@/lib/loadCalculator';
import { BAND_COLOR, plateFill, plateLook } from './plateStyle';
import { StageFrame, StageNotes, useStagedBuild } from './StagedFrame';
import {
  STAGE,
  dropVariants,
  settleVariants,
  slideVariants,
  stretchVariants,
  type BuildPlan,
  type BuildStage,
} from './stagedBuild';

const steel = 'hsl(var(--bar-steel))';
const sleeve = 'hsl(var(--bar-sleeve))';
const edge = 'hsl(var(--plate-edge))';
const ink = 'hsl(var(--ink))';
const selected = 'hsl(var(--stack-selected))';
const idle = 'hsl(var(--stack-idle))';

/** Motion props for one staged element. */
function staged(plan: BuildPlan, key: string, variants: Variants) {
  return {
    variants,
    custom: plan.delays[key] ?? 0,
    initial: 'hidden',
    animate: 'shown',
    exit: 'gone',
    'data-stage': key,
    'data-delay': plan.delays[key] ?? 0,
  } as const;
}

// --- barbell / plate-loaded machine -----------------------------------------------

const CY = 64;
const SLEEVE_LEN = 74;
const LEFT_COLLAR = 84;
const RIGHT_COLLAR = 276;

interface PlacedPlate {
  key: string;
  stage: string;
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
    return {
      key: `${side}-${i}-${plate}`,
      stage: `p${i}:${plate}`,
      plate,
      x,
      w,
      h: look.h,
      fill: plateFill(look.color),
    };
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
  /** Plate-loaded machine: draw the horns and sled, no bar between them. */
  noBar?: boolean;
  /** Plate-loaded machine: plates on both horns (2, default) or one (1). */
  sides?: 1 | 2;
  reduced: boolean;
}

export function barbellStages(p: Pick<BarbellVisualizerProps, 'perSide' | 'unit' | 'barWeight' | 'noBar' | 'sides'>): BuildStage[] {
  const sides = p.sides ?? 2;
  const base: BuildStage = {
    key: p.noBar ? `sled:${p.barWeight}:${sides}` : `bar:${p.barWeight}`,
    delta: p.barWeight,
    note: p.noBar ? (p.barWeight > 0 ? `Sled ${fmtWeight(p.barWeight)}` : '') : `Bar ${fmtWeight(p.barWeight)}`,
    anchor: { x: 180, y: CY - 14 },
  };
  const right = placePlates(p.perSide, p.unit, 'right');
  return [
    base,
    ...right.map((pl) => ({
      key: pl.stage,
      delta: pl.plate * sides,
      note: sides === 2 ? `+${fmtWeight(pl.plate)} each side` : `+${fmtWeight(pl.plate)}`,
      anchor: { x: Math.min(pl.x + pl.w / 2, 318), y: CY - pl.h / 2 - 5 },
    })),
  ];
}

export function BarbellVisualizer({ perSide, unit, barLabel, barWeight, noBar, sides = 2, reduced }: BarbellVisualizerProps) {
  const id = useId();
  const u = unitLabel(unit);
  const stages = barbellStages({ perSide, unit, barWeight, noBar, sides });
  const plan = useStagedBuild(stages);
  const left = sides === 2 ? placePlates(perSide, unit, 'left') : [];
  const right = placePlates(perSide, unit, 'right');
  const where = sides === 2 ? 'on each side' : 'on the horn';
  const what = noBar ? `${barLabel}${barWeight > 0 ? ` (sled ${fmtWeight(barWeight)} ${u})` : ''}` : `${barLabel} (${fmtWeight(barWeight)} ${u})`;
  const desc = perSide.length
    ? `${what} with ${perSide.map(fmtWeight).join(', ')} ${u} ${where}.`
    : `${what} with no plates.`;
  const baseKey = stages[0].key;

  const frame = (
    <g>
      {noBar ? (
        // Sled / carriage between the horns (dim when it adds nothing).
        <rect x={140} y={CY - 20} width={80} height={40} rx={6} style={{ fill: steel, opacity: barWeight > 0 ? 0.9 : 0.3 }} />
      ) : (
        <rect x={90} y={CY - 3} width={180} height={6} rx={3} style={{ fill: steel }} />
      )}
      {sides === 2 && <rect x={6} y={CY - 5} width={78} height={10} rx={2} style={{ fill: sleeve }} />}
      <rect x={276} y={CY - 5} width={78} height={10} rx={2} style={{ fill: sleeve }} />
      {sides === 2 && <rect x={LEFT_COLLAR} y={CY - 9} width={6} height={18} rx={1.5} style={{ fill: steel }} />}
      <rect x={270} y={CY - 9} width={6} height={18} rx={1.5} style={{ fill: steel }} />
    </g>
  );

  const renderSide = (plates: PlacedPlate[], dir: 1 | -1, lead: boolean) =>
    reduced ? (
      plates.map((p) => (
        <g key={p.key} data-plate={p.plate}>
          <PlateRect p={p} />
        </g>
      ))
    ) : (
      <AnimatePresence>
        {plates.map((p) => {
          const props = staged(plan, p.stage, slideVariants(dir));
          return (
            <fmotion.g
              key={p.key}
              data-plate={p.plate}
              {...props}
              // The left sleeve mirrors the right one at the same moment.
              {...(lead ? {} : { 'data-stage': undefined, 'data-mirror': p.stage })}
            >
              <PlateRect p={p} />
            </fmotion.g>
          );
        })}
      </AnimatePresence>
    );

  return (
    <StageFrame caption={noBar ? 'On the machine' : 'On the bar'} plan={plan} unit={unit} reduced={reduced}>
      <svg
        viewBox="0 0 360 128"
        role="img"
        aria-labelledby={`${id}-t ${id}-d`}
        data-motion={reduced ? 'reduced' : 'full'}
        className="h-auto w-full"
      >
        <title id={`${id}-t`}>{noBar ? 'Plate-loaded machine diagram' : 'Barbell loading diagram'}</title>
        <desc id={`${id}-d`}>{desc}</desc>
        {reduced ? (
          <g data-stage={baseKey}>{frame}</g>
        ) : (
          <AnimatePresence initial>
            <fmotion.g key={baseKey} {...staged(plan, baseKey, settleVariants)} style={{ originX: 0.5, originY: 0.5 }}>
              {frame}
            </fmotion.g>
          </AnimatePresence>
        )}
        {renderSide(left, -1, false)}
        {renderSide(right, 1, true)}
        <StageNotes plan={plan} reduced={reduced} />
      </svg>
    </StageFrame>
  );
}

// --- pin-loaded stack ---------------------------------------------------------------

export interface StackVisualizerProps {
  /** Plates in the stack. */
  pins: number;
  step: number;
  start: number;
  /** Where the pin goes (null: no target, no pin). */
  choice: PinChoice | null;
  /** Two stacks (dual cable): both get the same pin. */
  dual: boolean;
  unit: LoadUnit;
  reduced: boolean;
}

const STACK_TOP = 26;
const STACK_H = 104;
const PLATE_W = 64;

/** Plate height and gap so any stack (up to 60+ plates) fits the column. */
function stackGeometry(pins: number) {
  const n = Math.max(pins, 1);
  const pitch = STACK_H / n;
  const gap = pitch > 4 ? 1 : 0.4;
  return { pitch, ph: Math.max(pitch - gap, 0.6) };
}

export function stackStages(p: Omit<StackVisualizerProps, 'reduced'>): BuildStage[] {
  const sides = p.dual ? 2 : 1;
  const columns = p.dual ? [110, 250] : [180];
  const { pitch } = stackGeometry(p.pins);
  const stages: BuildStage[] = [
    {
      key: `stack:${p.pins}:${p.step}:${p.start}:${sides}`,
      delta: p.start * sides,
      note: p.start > 0 ? `Start ${fmtWeight(p.start)}` : `${p.pins} × ${fmtWeight(p.step)}`,
      anchor: { x: columns[0], y: STACK_TOP - 8 },
    },
  ];
  if (p.choice) {
    const holeY = STACK_TOP + (p.choice.pin - 0.5) * pitch;
    stages.push({
      key: 'pin',
      sig: String(p.choice.pin),
      delta: p.choice.pin * p.step * sides,
      note: `Pin ${p.choice.pin}${p.dual ? ' each' : ''}`,
      anchor: { x: columns[columns.length - 1] + PLATE_W / 2 + 26, y: Math.min(Math.max(holeY + 4, 40), 140) },
    });
    if (p.choice.addOn > 0) {
      stages.push({
        key: `addon:${p.choice.addOn}`,
        delta: p.choice.addOn * sides,
        note: `+${fmtWeight(p.choice.addOn)} add-on`,
        anchor: { x: columns[0], y: STACK_TOP - 8 },
      });
    }
  }
  return stages;
}

export function StackVisualizer(props: StackVisualizerProps) {
  const { pins, step, choice, dual, unit, reduced } = props;
  const id = useId();
  const u = unitLabel(unit);
  const stages = stackStages(props);
  const plan = useStagedBuild(stages);
  const columns = dual ? [110, 250] : [180];
  const { pitch, ph } = stackGeometry(pins);
  const pin = choice?.pin ?? 0;
  const holeY = STACK_TOP + (pin - 0.5) * pitch;
  const liftH = pin * pitch;
  const stackKey = stages[0].key;
  const addOnKey = stages.find((s) => s.key.startsWith('addon:'))?.key;
  const pinDelay = plan.delays.pin ?? 0;
  const pinTravel = { duration: STAGE.travel, ease: STAGE.ease, delay: pinDelay };

  const desc = choice
    ? `${dual ? 'Two stacks' : 'Weight stack'} of ${pins} plates, ${fmtWeight(step)} ${u} each, pin at plate ${choice.pin}${
        choice.addOn > 0 ? ` plus a ${fmtWeight(choice.addOn)} ${u} add-on` : ''
      }${dual ? ' on both' : ''}.`
    : `${dual ? 'Two stacks' : 'Weight stack'} of ${pins} plates, no pin set.`;

  const column = (cx: number) => (
    <g key={cx}>
      {/* Guide rods */}
      <rect x={cx - PLATE_W / 2 - 6} y={STACK_TOP - 14} width={3} height={STACK_H + 20} rx={1.5} style={{ fill: steel }} />
      <rect x={cx + PLATE_W / 2 + 3} y={STACK_TOP - 14} width={3} height={STACK_H + 20} rx={1.5} style={{ fill: steel }} />
      {Array.from({ length: pins }, (_, i) => (
        <rect
          key={i}
          x={cx - PLATE_W / 2}
          y={STACK_TOP + i * pitch}
          width={PLATE_W}
          height={ph}
          rx={Math.min(1.5, ph / 2)}
          style={{ fill: idle }}
        />
      ))}
    </g>
  );

  // What the pin lifts (plates above and including it), drawn over the stack.
  const lift = (cx: number) =>
    reduced ? (
      <rect key={`lift-${cx}`} x={cx - PLATE_W / 2} y={STACK_TOP} width={PLATE_W} height={liftH} rx={1.5} style={{ fill: selected, opacity: 0.85 }} />
    ) : (
      <fmotion.rect
        key={`lift-${cx}`}
        x={cx - PLATE_W / 2}
        y={STACK_TOP}
        width={PLATE_W}
        rx={1.5}
        style={{ fill: selected, opacity: 0.85 }}
        initial={{ height: 0 }}
        animate={{ height: liftH }}
        transition={pinTravel}
      />
    );

  const pinShape = (cx: number) => (
    <g key={`pin-${cx}`}>
      <rect x={cx - PLATE_W / 2 - 4} y={-1.5} width={PLATE_W + 22} height={3} rx={1.5} style={{ fill: ink }} />
      <circle cx={cx + PLATE_W / 2 + 20} cy={0} r={5} style={{ fill: 'hsl(var(--accent))' }} />
    </g>
  );

  const addOn = (
    <rect x={columns[0] - 14} y={STACK_TOP - 9} width={28} height={6} rx={2} style={{ fill: 'hsl(var(--accent))' }} />
  );

  return (
    <StageFrame caption={dual ? 'Both stacks' : 'Selected'} plan={plan} unit={unit} reduced={reduced}>
      <svg
        viewBox="0 0 360 150"
        role="img"
        aria-labelledby={`${id}-t ${id}-d`}
        data-motion={reduced ? 'reduced' : 'full'}
        className="h-auto w-full"
      >
        <title id={`${id}-t`}>Weight stack diagram</title>
        <desc id={`${id}-d`}>{desc}</desc>
        {reduced ? (
          <>
            <g data-stage={stackKey}>{columns.map(column)}</g>
            {pin > 0 && columns.map(lift)}
            {pin > 0 && (
              <g data-stage="pin" data-pin={pin} transform={`translate(0 ${holeY})`}>
                {columns.map(pinShape)}
              </g>
            )}
            {addOnKey && <g data-stage={addOnKey}>{addOn}</g>}
          </>
        ) : (
          <>
            <AnimatePresence initial>
              <fmotion.g key={stackKey} {...staged(plan, stackKey, settleVariants)} style={{ originX: 0.5, originY: 0.5 }}>
                {columns.map(column)}
              </fmotion.g>
            </AnimatePresence>
            {pin > 0 && columns.map(lift)}
            <AnimatePresence>
              {pin > 0 && (
                // The pin travels from above the stack down to its hole.
                <fmotion.g
                  key="pin"
                  data-stage="pin"
                  data-delay={pinDelay}
                  data-pin={pin}
                  initial={{ y: STACK_TOP - 16, opacity: 0 }}
                  animate={{ y: holeY, opacity: 1 }}
                  exit={{ opacity: 0, transition: { duration: STAGE.exit } }}
                  transition={pinTravel}
                >
                  {columns.map(pinShape)}
                </fmotion.g>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {addOnKey && (
                <fmotion.g key={addOnKey} {...staged(plan, addOnKey, dropVariants)}>
                  {addOn}
                </fmotion.g>
              )}
            </AnimatePresence>
          </>
        )}
        <StageNotes plan={plan} reduced={reduced} />
      </svg>
    </StageFrame>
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

export function dumbbellStages(weight: number, count: 1 | 2): BuildStage[] {
  if (weight <= 0) return [];
  const centers = count === 1 ? [180] : [110, 250];
  return centers.map((cx, i) => ({
    key: `db${i}:${weight}`,
    delta: weight,
    note: `+${fmtWeight(weight)}`,
    anchor: { x: cx, y: 8 },
  }));
}

export function DumbbellVisualizer({ weight, count, unit, rackMax, reduced }: DumbbellVisualizerProps) {
  const id = useId();
  const u = unitLabel(unit);
  const f = rackMax > 0 ? Math.min(Math.max(weight / rackMax, 0), 1) : 0;
  const centers = count === 1 ? [180] : [110, 250];
  const label = weight > 0 ? `${fmtWeight(weight)} ${u}` : '—';
  const stages = dumbbellStages(weight, count);
  const plan = useStagedBuild(stages);
  return (
    <StageFrame caption="In hand" plan={plan} unit={unit} reduced={reduced}>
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
        {weight <= 0 ? (
          <g>
            <Dumbbell cx={180} f={0} label={label} />
          </g>
        ) : reduced ? (
          centers.map((cx, i) => (
            <g key={cx} data-stage={stages[i].key}>
              <Dumbbell cx={cx} f={f} label={label} />
            </g>
          ))
        ) : (
          <AnimatePresence>
            {centers.map((cx, i) => (
              <fmotion.g key={stages[i].key} {...staged(plan, stages[i].key, dropVariants)}>
                <Dumbbell cx={cx} f={f} label={label} />
              </fmotion.g>
            ))}
          </AnimatePresence>
        )}
        <StageNotes plan={plan} reduced={reduced} />
      </svg>
    </StageFrame>
  );
}

// --- bands -------------------------------------------------------------------

export interface BandVisualizerProps {
  bands: BandId[];
  unit: LoadUnit;
  reduced: boolean;
}

const BAND_ORDER: BandId[] = ['yellow', 'red', 'blue', 'green', 'black'];
const BAND_GAP = 34;

export function bandStages(bands: BandId[], unit: LoadUnit): BuildStage[] {
  const start = 180 - ((bands.length - 1) * BAND_GAP) / 2;
  return bands.map((b, i) => {
    const mid = bandRange(b, unit).mid;
    return {
      key: `${b}-${i}`,
      delta: mid,
      note: `+${fmtWeight(mid)}`,
      anchor: { x: start + i * BAND_GAP + (bands.length > 1 ? (i === 0 ? -30 : 30) : 34), y: 74 },
    };
  });
}

function BandLoop({ band, x }: { band: BandId; x: number }) {
  return (
    <rect
      x={x - 10}
      y={14}
      width={20}
      height={112}
      rx={10}
      style={{
        fill: 'none',
        stroke: plateFill(BAND_COLOR[band]),
        strokeWidth: 3 + BAND_ORDER.indexOf(band) * 1.5,
      }}
    />
  );
}

export function BandVisualizer({ bands, unit, reduced }: BandVisualizerProps) {
  const id = useId();
  const start = 180 - ((bands.length - 1) * BAND_GAP) / 2;
  const stages = bandStages(bands, unit);
  const plan = useStagedBuild(stages);
  return (
    <StageFrame caption="Resistance" plan={plan} unit={unit} reduced={reduced} approx>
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
        {reduced ? (
          bands.map((b, i) => (
            <g key={stages[i].key} data-band={b} data-stage={stages[i].key}>
              <BandLoop band={b} x={start + i * BAND_GAP} />
            </g>
          ))
        ) : (
          <AnimatePresence>
            {bands.map((b, i) => (
              <fmotion.g
                key={stages[i].key}
                data-band={b}
                {...staged(plan, stages[i].key, stretchVariants)}
                style={{ originY: 0 }}
              >
                <BandLoop band={b} x={start + i * BAND_GAP} />
              </fmotion.g>
            ))}
          </AnimatePresence>
        )}
        <StageNotes plan={plan} reduced={reduced} />
      </svg>
    </StageFrame>
  );
}
