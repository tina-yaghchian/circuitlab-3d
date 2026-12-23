// The parts you can put on the breadboard: what kinds exist, where their legs
// (pins) are, and which values they can have. Like breadboard.ts, this file has
// no 3D code in it, so it can be tested on its own.

export type ComponentKind =
  | 'resistor'
  | 'capacitor'
  | 'inductor'
  | 'diode'
  | 'led'
  | 'transistor'
  | 'switch'
  | 'battery'
  | 'acSource';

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
  frequencies?: number[]; // in hertz: only an AC source has a frequency to choose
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
    values: [100, 220, 330, 470, 1000, 2200, 4700, 10000, 47000, 100000],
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
    inductor: {
    label: 'Inductor',
    prefix: 'L',
    pins: [
      { name: '1', dx: 0, dz: 0 },
      { name: '2', dx: 4, dz: 0 },
    ],
    unit: 'H',
    values: [0.01, 0.1, 1, 10],
    defaultValue: 1,
  },
  diode: {
    label: 'Diode',
    prefix: 'D',
    pins: [
      { name: 'anode', dx: 0, dz: 0 },
      { name: 'cathode', dx: 4, dz: 0 }, // the end with the silver band
    ],
    unit: '',
    values: [],
    defaultValue: null,
  },
  transistor: {
    label: 'Transistor (NPN)',
    prefix: 'Q',
    // the legs of a 2N3904, seen from its flat side
    pins: [
      { name: 'emitter', dx: 0, dz: 0 },
      { name: 'base', dx: 1, dz: 0 },
      { name: 'collector', dx: 2, dz: 0 },
    ],
    unit: '',
    values: [],
    defaultValue: null,
  },
  switch: {
    label: 'Switch',
    prefix: 'S',
    // a slide switch: the middle leg is connected to a or to b, never to both
    pins: [
      { name: 'a', dx: 0, dz: 0 },
      { name: 'common', dx: 1, dz: 0 },
      { name: 'b', dx: 2, dz: 0 },
    ],
    unit: '',
    values: [],
    defaultValue: 0, // the slider's position: 0 connects a, 1 connects b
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
  acSource: {
    label: 'AC source',
    prefix: 'V',
    pins: [
      { name: '+', dx: 0, dz: 0 },
      { name: '-', dx: 0, dz: 1 },
    ],
    unit: 'V',
    values: [1, 3, 5, 9, 12], // the peak voltage: 5 means it swings between +5 V and -5 V
    defaultValue: 5,
    frequencies: [1, 10, 50, 100, 1000],
  },
};

// The parts that power a circuit. They stand on the desk beside the board.
export function isSource(kind: ComponentKind): boolean {
  return kind === 'battery' || kind === 'acSource';
}

// A battery or AC source lies on the desk next to the board. This rectangle is its
// outline, in the same local units as the pins. The 3D model uses the same
// numbers, so the picture and the rules can never disagree.
export const BATTERY_BODY = { minDx: -5.2, maxDx: 5.2, minDz: -21.5, maxDz: -2.5 };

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
  // Round to 3 digits first, so that 0.9999 counts as 1 and not as 1000 thousandths.
  const rounded = Number(value.toPrecision(3));
  // pick the largest prefix that still leaves a number of at least 1
  const prefix = PREFIXES.find((p) => Math.abs(rounded) >= p.factor) ?? PREFIXES[PREFIXES.length - 1];
  // toPrecision(3) removes tiny rounding errors such as 99.99999999999999
  const scaled = Number((rounded / prefix.factor).toPrecision(3));
  return `${scaled} ${prefix.symbol}${unit}`;
}