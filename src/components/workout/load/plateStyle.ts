// Visual spec for plates and bands: SVG height/thickness and colour variable
// (variables live in load.css, derived from Tempo tokens — no raw colours).
import type { BandId, LoadUnit } from '@/lib/loadCalculator';

export type PlateColor = 'red' | 'blue' | 'yellow' | 'green' | 'white' | 'black' | 'chrome';

export interface PlateLook {
  /** Height in SVG units (100 = full-size bumper). */
  h: number;
  /** Thickness in SVG units. */
  w: number;
  color: PlateColor;
}

const LOOKS: Record<LoadUnit, Record<string, PlateLook>> = {
  lbs: {
    '45': { h: 100, w: 14, color: 'blue' },
    '35': { h: 88, w: 12, color: 'yellow' },
    '25': { h: 74, w: 10, color: 'green' },
    '10': { h: 54, w: 8, color: 'white' },
    '5': { h: 44, w: 7, color: 'black' },
    '2.5': { h: 36, w: 6, color: 'red' },
    '1.25': { h: 30, w: 5, color: 'chrome' },
  },
  kg: {
    '25': { h: 100, w: 16, color: 'red' },
    '20': { h: 100, w: 14, color: 'blue' },
    '15': { h: 88, w: 12, color: 'yellow' },
    '10': { h: 74, w: 10, color: 'green' },
    '5': { h: 54, w: 8, color: 'white' },
    '2.5': { h: 42, w: 7, color: 'red' },
    '1.25': { h: 34, w: 6, color: 'chrome' },
  },
};

export function plateLook(plate: number, unit: LoadUnit): PlateLook {
  return LOOKS[unit][String(plate)] ?? { h: 40, w: 6, color: 'chrome' };
}

export const plateFill = (c: PlateColor): string => `hsl(var(--plate-${c}))`;

export const BAND_COLOR: Record<BandId, PlateColor> = {
  yellow: 'yellow',
  red: 'red',
  blue: 'blue',
  green: 'green',
  black: 'black',
};
