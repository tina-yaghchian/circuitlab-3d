import { describe, expect, it } from 'vitest';
import { createBreadboard } from './breadboard';
import type { Circuit } from './circuit';
import { buildNetlist } from './netlist';
import { simulate } from './simulate';
import { shortCircuitWires, wireReadings } from './wireReadings';

const board = createBreadboard();

function readWires(circuit: Circuit) {
  const nets = buildNetlist(board, circuit);
  const result = simulate(circuit, nets);
  if (!result.ok) throw new Error(result.error);
  return wireReadings(board, circuit, nets, result.netVoltages, result.parts);
}

// 9 V across 1 kΩ and 2 kΩ in series: 3 mA all the way round.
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

describe('wireReadings', () => {
  it('gives both wires of a loop the current of the loop', () => {
    const wires = readWires(divider);
    expect(wires.get('W1')!.current).toBeCloseTo(0.003, 9);
    expect(wires.get('W2')!.current).toBeCloseTo(0.003, 9);
  });

  it('gives a wire the voltage of its net', () => {
    const wires = readWires(divider);
    expect(wires.get('W1')!.voltage).toBeCloseTo(9);
    expect(wires.get('W2')!.voltage).toBeCloseTo(0);
  });

  it('turns the sign around when the wire was drawn the other way', () => {
    const wires = readWires({
      ...divider,
      wires: [{ id: 'W1', from: 'a10', to: 'T+3', color: 'red' }, divider.wires[1]],
    });
    expect(wires.get('W1')!.current).toBeCloseTo(-0.003, 9);
  });

  it('splits the current where the circuit branches', () => {
    // The divider, plus a wire from strip 14 to strip 30 and a second 2 kΩ
    // resistor from there to the - rail. Two 2 kΩ in parallel are 1 kΩ, so the
    // battery delivers 9 V / 2 kΩ = 4.5 mA and each branch gets half.
    const wires = readWires({
      components: [
        ...divider.components,
        { id: 'R3', kind: 'resistor', holeId: 'c30', rotation: 0, value: 2000 },
      ],
      wires: [
        ...divider.wires,
        { id: 'W3', from: 'a14', to: 'a30', color: 'yellow' },
        { id: 'W4', from: 'a34', to: 'T-30', color: 'black' },
      ],
    });
    expect(wires.get('W1')!.current).toBeCloseTo(0.0045, 9);
    expect(wires.get('W2')!.current).toBeCloseTo(0.00225, 9);
    expect(wires.get('W3')!.current).toBeCloseTo(0.00225, 9);
    expect(wires.get('W4')!.current).toBeCloseTo(0.00225, 9);
  });

  it('shares the current between two wires side by side', () => {
    const wires = readWires({
      ...divider,
      wires: [...divider.wires, { id: 'W3', from: 'T+4', to: 'b10', color: 'red' }],
    });
    expect(wires.get('W1')!.current).toBeCloseTo(0.0015, 9);
    expect(wires.get('W3')!.current).toBeCloseTo(0.0015, 9);
  });

  it('gives no current to a dead end or to a wire inside one strip', () => {
    const wires = readWires({
      ...divider,
      wires: [
        ...divider.wires,
        { id: 'W3', from: 'T+20', to: 'a40', color: 'red' },
        { id: 'W4', from: 'b10', to: 'd10', color: 'blue' },
      ],
    });
    expect(wires.get('W3')!.voltage).toBeCloseTo(9);
    expect(wires.get('W3')!.current).toBeCloseTo(0, 9);
    expect(wires.get('W4')!.current).toBeCloseTo(0, 9);
  });

  it('has no voltage for a wire that is not connected to the battery', () => {
    const wires = readWires({
      ...divider,
      wires: [...divider.wires, { id: 'W3', from: 'j40', to: 'j45', color: 'green' }],
    });
    expect(wires.get('W3')).toEqual({ voltage: null, current: 0 });
  });
});

describe('shortCircuitWires', () => {
  it('finds only the wires that join + to -', () => {
    const shorted: Circuit = {
      ...divider,
      wires: [
        ...divider.wires,
        { id: 'W3', from: 'T+40', to: 'a45', color: 'yellow' },
        { id: 'W4', from: 'b45', to: 'T-40', color: 'yellow' },
      ],
    };
    expect(shortCircuitWires(board, shorted, 'B1')).toEqual(new Set(['W3', 'W4']));
  });
});