import { describe, expect, it } from 'vitest';
import { createBreadboard } from './breadboard';
import type { Circuit, PlacedComponent, Wire } from './circuit';
import { toggleSwitch } from './circuit';
import { buildNetlist } from './netlist';
import type { PartReading } from './simulate';
import { simulate } from './simulate';
import type { Snapshot } from './transient';
import { signalName, stepSize, Transient } from './transient';

const board = createBreadboard();

const battery: PlacedComponent = { id: 'B1', kind: 'battery', holeId: 'T+5', rotation: 0, value: 9 };
const plusWire: Wire = { id: 'W1', from: 'T+3', to: 'a10', color: 'red' };
const minusWire = (from: string): Wire => ({ id: 'W2', from, to: 'T-10', color: 'black' });

// Starts a simulation of the circuit at one tenth of the normal speed.
function start(circuit: Circuit, speed = 0.1): Transient {
  const transient = new Transient();
  transient.setCircuit(circuit, buildNetlist(board, circuit), speed);
  return transient;
}

// Lets this many simulated seconds pass, in frames of 1/60 second like the app does.
function run(transient: Transient, simulatedSeconds: number, speed = 0.1): Snapshot {
  const frames = Math.round((simulatedSeconds / speed) * 60);
  for (let i = 0; i < frames; i++) transient.advance(1 / 60);
  return transient.snapshot()!;
}

function part(snapshot: Snapshot, id: string): PartReading {
  if (!snapshot.result.ok) throw new Error(snapshot.result.error);
  return snapshot.result.parts.find((p) => p.id === id)!;
}

// 9 V, 1 kΩ in c10-c14 and 100 µF in d14-d15: the time constant is 1000 * 0.0001 = 0.1 s.
const rc: Circuit = {
  components: [
    battery,
    { id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 1000 },
    { id: 'C1', kind: 'capacitor', holeId: 'd14', rotation: 0, value: 0.0001 },
  ],
  wires: [plusWire, minusWire('a15')],
};

describe('a capacitor charging through a resistor', () => {
  it('starts empty, with the full 9 mA', () => {
    const snapshot = start(rc).snapshot()!;
    expect(snapshot.time).toBe(0);
    expect(part(snapshot, 'C1').voltage).toBeCloseTo(0, 1);
    expect(part(snapshot, 'C1').current).toBeCloseTo(0.009, 4);
  });

  it('reaches 63.2% after one time constant and 86.5% after two', () => {
    const transient = start(rc);
    expect(part(run(transient, 0.1), 'C1').voltage).toBeCloseTo(9 * 0.632, 2);
    expect(part(run(transient, 0.1), 'C1').voltage).toBeCloseTo(9 * 0.865, 2);
  });

  it('ends where the DC analysis says it should', () => {
    const settled = simulate(rc, buildNetlist(board, rc));
    if (!settled.ok) throw new Error(settled.error);
    const expected = settled.parts.find((p) => p.id === 'C1')!.voltage!;
    expect(part(run(start(rc), 2), 'C1').voltage).toBeCloseTo(expected, 3);
  });

  it('keeps its charge while the rest of the circuit changes', () => {
    const transient = start(rc);
    run(transient, 0.1);
    const unplugged: Circuit = { ...rc, wires: [rc.wires[1]] };
    transient.setCircuit(unplugged, buildNetlist(board, unplugged), 0.1);
    expect(part(run(transient, 0.5), 'C1').voltage).toBeCloseTo(9 * 0.632, 2);
  });
});

describe('a switch', () => {
  // a in e16 goes to +, common in e17 to R1 (c17-c21), b in e18 to -. C1 in d21-d22.
  const circuit: Circuit = {
    components: [
      battery,
      { id: 'S1', kind: 'switch', holeId: 'e16', rotation: 0, value: 0 },
      { id: 'R1', kind: 'resistor', holeId: 'c17', rotation: 0, value: 1000 },
      { id: 'C1', kind: 'capacitor', holeId: 'd21', rotation: 0, value: 0.0001 },
    ],
    wires: [
      { id: 'W1', from: 'T+3', to: 'a16', color: 'red' },
      { id: 'W2', from: 'a18', to: 'T-10', color: 'black' },
      { id: 'W3', from: 'a22', to: 'T-15', color: 'black' },
    ],
  };

  it('charges the capacitor on one side and discharges it on the other', () => {
    const transient = start(circuit);
    expect(part(run(transient, 1), 'C1').voltage).toBeCloseTo(9, 2);
    const flipped = toggleSwitch(circuit, 'S1');
    transient.setCircuit(flipped, buildNetlist(board, flipped), 0.1);
    const snapshot = run(transient, 0.1);
    // One time constant later, 36.8% is left and the current flows backwards
    expect(part(snapshot, 'C1').voltage).toBeCloseTo(9 * 0.368, 1);
    expect(part(snapshot, 'C1').current).toBeLessThan(-0.003);
  });
});

describe('an inductor', () => {
  // 9 V, 1 kΩ and 1 H in d14-d18: the time constant is 1 / 1000 = 1 ms.
  const rl: Circuit = {
    components: [
      battery,
      { id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 1000 },
      { id: 'L1', kind: 'inductor', holeId: 'd14', rotation: 0, value: 1 },
    ],
    wires: [plusWire, minusWire('a18')],
  };

  it('lets the current build up slowly', () => {
    const transient = start(rl, 0.001);
    const first = transient.snapshot()!;
    expect(part(first, 'L1').current).toBeCloseTo(0, 4);
    expect(part(first, 'L1').voltage).toBeCloseTo(9, 1);
    // 63.2% of the final 9 mA after one time constant
    expect(part(run(transient, 0.001, 0.001), 'L1').current).toBeCloseTo(0.009 * 0.632, 5);
  });

  it('is just a wire once the current is steady', () => {
    const settled = part(run(start(rl, 0.001), 0.02, 0.001), 'L1');
    expect(settled.current).toBeCloseTo(0.009, 6);
    expect(settled.voltage).toBeCloseTo(0, 4);
  });
});

describe('an AC source', () => {
  // 5 V at 1 Hz, a diode in b10-b14 and a 1 kΩ resistor in c14-c18
  const rectifier: Circuit = {
    components: [
      { id: 'V1', kind: 'acSource', holeId: 'T+5', rotation: 0, value: 5, frequency: 1 },
      { id: 'D1', kind: 'diode', holeId: 'b10', rotation: 0, value: null },
      { id: 'R1', kind: 'resistor', holeId: 'c14', rotation: 0, value: 1000 },
    ],
    wires: [plusWire, minusWire('a18')],
  };

  it('follows a sine wave', () => {
    const transient = start(rectifier, 1);
    expect(part(run(transient, 0.25, 1), 'V1').voltage).toBeCloseTo(5, 2);
    expect(part(run(transient, 0.5, 1), 'V1').voltage).toBeCloseTo(-5, 2);
  });

  it('gets only its positive half through a diode', () => {
    const transient = start(rectifier, 1);
    expect(part(run(transient, 0.25, 1), 'R1').voltage).toBeCloseTo(4.3, 2);
    expect(part(run(transient, 0.5, 1), 'R1').voltage).toBeCloseTo(0, 3);
  });

  it('takes small enough steps for its frequency', () => {
    const fast: Circuit = {
      ...rectifier,
      components: rectifier.components.map((c) => (c.id === 'V1' ? { ...c, frequency: 1000 } : c)),
    };
    expect(stepSize(rectifier, 1)).toBeCloseTo(0.0005, 9);
    expect(stepSize(fast, 1)).toBeCloseTo(0.000005, 9);
  });
});

describe('recording', () => {
  it('keeps the last 5 seconds you watched', () => {
    const { samples, time, window } = run(start(rc), 1.2);
    expect(window).toBeCloseTo(0.5);
    expect(samples.length).toBeGreaterThan(900);
    expect(samples[0].time).toBeGreaterThanOrEqual(time - window - 0.001);
    expect(samples[samples.length - 1].signals.get(signalName('C1', 'voltage'))!.high).toBeCloseTo(9, 2);
  });

  it('stops the clock on a short circuit and carries on when it is fixed', () => {
    const transient = start(rc);
    run(transient, 0.1);
    const shorted: Circuit = { ...rc, wires: [...rc.wires, { id: 'W3', from: 'T+40', to: 'T-40', color: 'blue' }] };
    transient.setCircuit(shorted, buildNetlist(board, shorted), 0.1);
    const snapshot = run(transient, 0.1);
    expect(snapshot.result.ok).toBe(false);
    expect(snapshot.time).toBeCloseTo(0.1, 3);
    transient.setCircuit(rc, buildNetlist(board, rc), 0.1);
    expect(part(run(transient, 0.1), 'C1').voltage).toBeCloseTo(9 * 0.865, 2);
  });
});