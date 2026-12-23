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
    expect(result.warnings[0].text).toContain('D1 carries 31.3 mA');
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

describe('two LEDs in a row', () => {
  it('lights both, although neither is connected to both sides of the battery', () => {
    // R1 in c10-c14, D1 in e14-e15, D2 in d15-d16
    const circuit: Circuit = {
      components: [
        ...safeLedCircuit.components,
        { id: 'D2', kind: 'led', holeId: 'd15', rotation: 0, value: null },
      ],
      wires: [safeLedCircuit.wires[0], { id: 'W2', from: 'a16', to: 'T-10', color: 'black' }],
    };
    // (9 V - 1.8 V - 1.8 V) / (470 + 10 + 10) = 11 mA
    expect(part(circuit, 'D1').current).toBeCloseTo(0.011, 4);
    expect(part(circuit, 'D2').lit).toBe(true);
  });
});

describe('transistor', () => {
  // R1 feeds the base: b10-b14, then a wire to b21. The LED and its resistor R2 are in the
  // collector's path: R2 in c26-c30, D1 in d30-d31, then a wire from 31 to the collector
  // in column 22. The emitter in column 20 goes to -.
  const amplifier = (baseOhms: number): Circuit => ({
    components: [
      { id: 'B1', kind: 'battery', holeId: 'T+5', rotation: 0, value: 9 },
      { id: 'R1', kind: 'resistor', holeId: 'b10', rotation: 0, value: baseOhms },
      { id: 'Q1', kind: 'transistor', holeId: 'e20', rotation: 0, value: null },
      { id: 'R2', kind: 'resistor', holeId: 'c26', rotation: 0, value: 470 },
      { id: 'D1', kind: 'led', holeId: 'd30', rotation: 0, value: null },
    ],
    wires: [
      { id: 'W1', from: 'T+3', to: 'a10', color: 'red' },
      { id: 'W2', from: 'a14', to: 'a21', color: 'yellow' },
      { id: 'W3', from: 'a20', to: 'T-15', color: 'black' },
      { id: 'W4', from: 'T+22', to: 'a26', color: 'red' },
      { id: 'W5', from: 'a31', to: 'a22', color: 'blue' },
    ],
  });

  it('lets 100 times the base current through its collector', () => {
    const circuit = amplifier(100000);
    // (9 V - 0.65 V) / 100 kΩ = 83.5 µA into the base
    const [emitter, base, collector] = part(circuit, 'Q1').legCurrents;
    expect(base).toBeCloseTo(0.0000835, 6);
    expect(collector / base).toBeCloseTo(100, 1);
    expect(emitter + base + collector).toBeCloseTo(0, 12);
    expect(part(circuit, 'D1').current).toBeCloseTo(0.00834, 4);
  });

  it('acts like a closed switch when the base gets plenty', () => {
    const q = part(amplifier(10000), 'Q1');
    // 100 times the base current would be 83 mA, but R2 does not let that much through
    expect(q.current).toBeCloseTo(0.0147, 4);
    expect(q.voltage).toBeLessThan(0.2);
  });

  it('blocks when the base is not connected', () => {
    const circuit = amplifier(10000);
    const open = { ...circuit, wires: circuit.wires.filter((w) => w.id !== 'W2') };
    // Only the leakage is left: less than a microamp
    expect(part(open, 'Q1').current).toBeLessThan(1e-6);
    expect(part(open, 'D1').lit).toBe(false);
  });

  it('uses exactly the power that the battery delivers', () => {
    const result = run(amplifier(10000));
    if (!result.ok) throw new Error(result.error);
    const delivered = result.parts.find((p) => p.kind === 'battery')!.power!;
    const used = result.parts.filter((p) => p.kind !== 'battery').reduce((sum, p) => sum + p.power!, 0);
    expect(used).toBeCloseTo(delivered, 9);
  });
});

describe('problems', () => {
  it('needs a battery', () => {
       expect(run(EMPTY_CIRCUIT)).toEqual({
      ok: false,
      error: 'There is no battery or AC source. Add one to power the circuit.',
    });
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
      expect(result).toMatchObject({
      ok: true,
      warnings: [{ partId: 'R1', text: expect.stringContaining('R1 turns 810 mW into heat') }],
    });
  });
});

describe('formatReading', () => {
  it('shows tiny values as 0', () => {
    expect(formatReading(0, 'A')).toBe('0 A');
    expect(formatReading(3e-12, 'V')).toBe('0 V');
    expect(formatReading(0.0313, 'A')).toBe('31.3 mA');
  });
});