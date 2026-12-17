// The parts you can put on the breadboard: what kinds exist, where their legs
// (pins) are, and which values they can have. Like breadboard.ts, this file has
// no 3D code in it, so it can be tested on its own.

export type ComponentKind = 'resistor' | 'led' | 'capacitor' | 'battery';

// A pin is one leg of a part. dx and dz say where the leg sits, in pitch units,
// measured from the part's first leg. The first leg is always at 0, 0.
export type PinDef = {
  name: string;
  dx: number;
  dz: number;
};

export type ComponentDef = {
  label: string;
  prefix: string; // the letter in front of the part's id: R1, D1, C1, B1
  pins: PinDef[];
  unit: string; // 'Ω', 'F', 'V', or '' when the part has no value to choose
  values: number[]; // the values the user can pick from
  defaultValue: number | null;
};

export const COMPONENT_DEFS: Record<ComponentKind, ComponentDef> = {
  resistor: {
    label: 'Resistor',
    prefix: 'R',
    // an axial resistor with its legs bent 4 holes apart
    pins: [
      { name: '1', dx: 0, dz: 0 },
      { name: '2', dx: 4, dz: 0 },
    ],
    unit: 'Ω',
    values: [100, 220, 330, 470, 1000, 2200, 4700, 10000],
    defaultValue: 220,
  },
  led: {
    label: 'LED',
    prefix: 'D', // D for diode: an LED is a light-emitting diode
    pins: [
      { name: 'anode', dx: 0, dz: 0 }, // the long leg, goes towards +
      { name: 'cathode', dx: 1, dz: 0 }, // the short leg, goes towards -
    ],
    unit: '',
    values: [],
    defaultValue: null,
  },
  capacitor: {
    label: 'Capacitor',
    prefix: 'C',
    pins: [
      { name: '+', dx: 0, dz: 0 },
      { name: '-', dx: 1, dz: 0 },
    ],
    unit: 'F',
    values: [0.00001, 0.0001, 0.00047, 0.001],
    defaultValue: 0.0001,
  },
  battery: {
    label: 'Battery',
    prefix: 'B',
    // the two leads of a battery clip, plugged into neighbouring rows,
    // which is exactly the spacing between a + rail and its - rail
    pins: [
      { name: '+', dx: 0, dz: 0 },
      { name: '-', dx: 0, dz: 1 },
    ],
    unit: 'V',
    values: [1.5, 3, 4.5, 6, 9],
    defaultValue: 9,
  },
};

// The battery body lies on the desk next to the board. This rectangle is its
// outline, in the same local units as the pins. The 3D model uses the same
// numbers, so the picture and the rules can never disagree.
export const BATTERY_BODY = { minDx: -5.2, maxDx: 5.2, minDz: -21.5, maxDz: -2.5 };

// A part can be turned in steps of a quarter turn: 0, 1, 2 or 3 quarter turns clockwise
// (seen from above).
export type Rotation = 0 | 1 | 2 | 3;

// Turns an offset by a number of quarter turns.
// One quarter turn clockwise moves "right" (1, 0) to "towards you" (0, 1).
export function rotateOffset(dx: number, dz: number, rotation: Rotation): { dx: number; dz: number } {
  let x = dx;
  let z = dz;
  for (let i = 0; i < rotation; i++) {
    const turnedX = -z;
    const turnedZ = x;
    x = turnedX;
    z = turnedZ;
  }
  // + 0 turns -0 into 0, so tests can compare with toEqual
  return { dx: x + 0, dz: z + 0 };
}

// Where each pin of a part lands, given the position of its first leg and its rotation.
export function pinPositions(
  kind: ComponentKind,
  x: number,
  z: number,
  rotation: Rotation,
): { name: string; x: number; z: number }[] {
  return COMPONENT_DEFS[kind].pins.map((pin) => {
    const offset = rotateOffset(pin.dx, pin.dz, rotation);
    return { name: pin.name, x: x + offset.dx, z: z + offset.dz };
  });
}

// The color code printed on resistors.
export const BAND_COLORS = [
  'black', 'brown', 'red', 'orange', 'yellow',
  'green', 'blue', 'violet', 'grey', 'white',
];

// The 4 bands of a resistor: first digit, second digit, multiplier, tolerance.
// 4700 ohm is 4, 7 and two zeros: yellow, violet, red, then gold for 5% tolerance.
export function resistorBands(ohms: number): string[] {
  let digits = ohms;
  let zeros = 0;
  while (digits >= 100) {
    digits = digits / 10;
    zeros++;
  }
  digits = Math.round(digits);
  const first = Math.floor(digits / 10);
  const second = digits % 10;
  return [BAND_COLORS[first], BAND_COLORS[second], BAND_COLORS[zeros], 'gold'];
}

// Writes a value the way it is printed in parts catalogues: 4700 ohm becomes
// "4.7 kΩ" and 0.0001 farad becomes "100 µF".
const PREFIXES = [
  { factor: 1e6, symbol: 'M' },
  { factor: 1e3, symbol: 'k' },
  { factor: 1, symbol: '' },
  { factor: 1e-3, symbol: 'm' },
  { factor: 1e-6, symbol: 'µ' },
  { factor: 1e-9, symbol: 'n' },
];

export function formatValue(value: number, unit: string): string {
  // pick the largest prefix that still leaves a number of at least 1
  const prefix = PREFIXES.find((p) => Math.abs(value) >= p.factor) ?? PREFIXES[PREFIXES.length - 1];
  // toPrecision(3) removes tiny rounding errors such as 99.99999999999999
  const scaled = Number((value / prefix.factor).toPrecision(3));
  return `${scaled} ${prefix.symbol}${unit}`;
}