import { describe, expect, it } from 'vitest';
import { createBreadboard } from './breadboard';
import type { Circuit } from './circuit';
import { EMPTY_CIRCUIT } from './circuit';
import { buildNetlist } from './netlist';
import type { PartReading } from './simulate';
import { formatReading, simulate } from './simulate';

const board = createBreadboard();

// Builds the netlist and runs the simulation, like the app does.
function run(circuit: Circuit) {
  return simulate(circuit, buildNetlist(board, circuit));
}

// The reading of one part. Fails the test if the simulation failed.
function part(circuit: Circuit, id: string): PartReading {
  const result = run(circuit);
  if (!result.ok) throw new Error(result.error);
  return result.parts.find((p) => p.id === id)!;
}

// A voltage divider: 9 V across 1 kΩ and 2 kΩ in series.
//   W1 from T+3 to a10, R1 from c10 to c14, R2 from d14 to d18, W2 from a18 to T-10
const divider: Circuit = {
  components: [
    { id: 'B1', kind: 'battery', holeId: 'T+5', rotation: 0, value: 9 },
    { id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 1000 },
    { id: 'R2', kind: 'resistor', holeId: 'd14', rotation: 0, value: 2000 },
  ],
  wires: [
    { id: 'W1', from: 'T+3', to: 'a10', color: 'red' },
    { id: 'W2', from: 'a18', to: 'T-10', color: 'black' },
  ],
};

// The LED circuit from netlist.test.ts: battery, 220 Ω resistor, LED.
const ledCircuit: Circuit = {
  components: [
    { id: 'B1', kind: 'battery', holeId: 'T+5', rotation: 0, value: 9 },
    { id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 220 },
    { id: 'D1', kind: 'led', holeId: 'e14', rotation: 0, value: null },
  ],
  wires: [
    { id: 'W1', from: 'T+3', to: 'a10', color: 'red' },
    { id: 'W2', from: 'a15', to: 'T-10', color: 'black' },
  ],
};

// The same circuit with a 470 Ω resistor.
const safeLedCircuit: Circuit = {
  ...ledCircuit,
  components: ledCircuit.components.map((c) => (c.id === 'R1' ? { ...c, value: 470 } : c)),
};

describe('voltage divider', () => {
  it('splits 9 V into 3 V and 6 V', () => {
    expect(part(divider, 'R1').voltage).toBeCloseTo(3);
    expect(part(divider, 'R2').voltage).toBeCloseTo(6);
  });

  it('has the same 3 mA everywhere in the loop', () => {
    expect(part(divider, 'R1').current).toBeCloseTo(0.003);
    expect(part(divider, 'R2').current).toBeCloseTo(0.003);
    expect(part(divider, 'B1').current).toBeCloseTo(0.003);
  });

  it('gives every net a voltage measured from the battery -', () => {
    const result = run(divider);
    if (!result.ok) throw new Error(result.error);
    // N1: B1.+ and R1.1, N2: B1.- and R2.2, N3: R1.2 and R2.1
    expect(result.netVoltages.get('N1')).toBeCloseTo(9);
    expect(result.netVoltages.get('N2')).toBe(0);
    expect(result.netVoltages.get('N3')).toBeCloseTo(6);
  });
});

describe('LED circuit', () => {
  it('lights the LED when it points the right way', () => {
    const led = part(safeLedCircuit, 'D1');
    expect(led.lit).toBe(true);
    // (9 V - 1.8 V) / (470 Ω + 10 Ω) = 15 mA
    expect(led.current).toBeCloseTo(0.015, 4);
    expect(led.voltage).toBeCloseTo(1.95, 2);
  });

  it('warns when the resistor is too small for the LED', () => {
    const result = run(ledCircuit);
    if (!result.ok) throw new Error(result.error);
    // (9 - 1.8) / (220 + 10) = 31.3 mA
    expect(result.parts.find((p) => p.id === 'D1')!.current).toBeCloseTo(0.0313, 4);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain('D1 carries 31.3 mA');
    expect(run(safeLedCircuit)).toMatchObject({ warnings: [] });
  });

  it('keeps the LED dark when it is turned around', () => {
    // Two quarter turns: the anode is now in e15, the cathode in e14.
    const reversed: Circuit = {
      ...safeLedCircuit,
      components: safeLedCircuit.components.map((c) =>
        c.id === 'D1' ? { ...c, holeId: 'e15', rotation: 2 } : c,
      ),
    };
    const led = part(reversed, 'D1');
    expect(led.lit).toBe(false);
    expect(led.current).toBe(0);
    // No current, so no voltage across the resistor: the LED gets the full -9 V
    expect(part(reversed, 'R1').voltage).toBeCloseTo(0);
    expect(led.voltage).toBeCloseTo(-9);
  });

  it('delivers exactly the power the parts use', () => {
    const result = run(safeLedCircuit);
    if (!result.ok) throw new Error(result.error);
    const battery = result.parts.find((p) => p.kind === 'battery')!;
    const used = result.parts.filter((p) => p.kind !== 'battery').reduce((sum, p) => sum + p.power!, 0);
    expect(battery.power).toBeCloseTo(used, 9);
  });
});

describe('capacitor', () => {
  it('blocks current once it has charged', () => {
    // The divider with C1 between R1 and R2: R1 in c10-c14, C1 in d14-d15, R2 in e15-e19
    const circuit: Circuit = {
      components: [
        { id: 'B1', kind: 'battery', holeId: 'T+5', rotation: 0, value: 9 },
        { id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 1000 },
        { id: 'C1', kind: 'capacitor', holeId: 'd14', rotation: 0, value: 0.0001 },
        { id: 'R2', kind: 'resistor', holeId: 'e15', rotation: 0, value: 2000 },
      ],
      wires: [
        { id: 'W1', from: 'T+3', to: 'a10', color: 'red' },
        { id: 'W2', from: 'a19', to: 'T-10', color: 'black' },
      ],
    };
    expect(part(circuit, 'R1').current).toBeCloseTo(0);
    expect(part(circuit, 'C1').current).toBe(0);
    // With no current, the capacitor holds the whole 9 V
    expect(part(circuit, 'C1').voltage).toBeCloseTo(9);
  });
});

describe('problems', () => {
  it('needs a battery', () => {
    expect(run(EMPTY_CIRCUIT)).toEqual({ ok: false, error: 'There is no battery. Add one to power the circuit.' });
  });

  it('refuses a short circuit', () => {
    const shorted: Circuit = {
      ...divider,
      wires: [...divider.wires, { id: 'W3', from: 'T+40', to: 'T-40', color: 'yellow' }],
    };
    const result = run(shorted);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('Short circuit');
  });

  it('cannot measure a part that is not connected to the battery', () => {
    const circuit: Circuit = {
      ...divider,
      components: [...divider.components, { id: 'R3', kind: 'resistor', holeId: 'h40', rotation: 0, value: 220 }],
    };
    expect(part(circuit, 'R3').voltage).toBeNull();
    expect(part(circuit, 'R1').voltage).toBeCloseTo(3);
  });

  it('warns when a resistor gets too hot', () => {
    // 9 V straight across 100 Ω is 0.81 W
    const circuit: Circuit = {
      components: [
        { id: 'B1', kind: 'battery', holeId: 'T+5', rotation: 0, value: 9 },
        { id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 100 },
      ],
      wires: [
        { id: 'W1', from: 'T+3', to: 'a10', color: 'red' },
        { id: 'W2', from: 'a14', to: 'T-10', color: 'black' },
      ],
    };
    const result = run(circuit);
    expect(result).toMatchObject({ ok: true, warnings: [expect.stringContaining('R1 turns 810 mW into heat')] });
  });
});

describe('formatReading', () => {
  it('shows tiny values as 0', () => {
    expect(formatReading(0, 'A')).toBe('0 A');
    expect(formatReading(3e-12, 'V')).toBe('0 V');
    expect(formatReading(0.0313, 'A')).toBe('31.3 mA');
  });
});