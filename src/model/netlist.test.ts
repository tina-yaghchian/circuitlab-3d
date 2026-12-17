import { describe, expect, it } from 'vitest';
import { createBreadboard } from './breadboard';
import type { Circuit } from './circuit';
import { EMPTY_CIRCUIT } from './circuit';
import { buildNetlist, connectedHolesInCircuit, UnionFind } from './netlist';

const board = createBreadboard();

// A classic first circuit: battery -> resistor -> LED -> back to the battery.
//   B1 + in T+5, B1 - in T-5
//   W1 from T+3 to a10 (the + rail to column 10)
//   R1 from c10 to c14
//   D1 anode in e14 (same strip as R1's second leg), cathode in e15
//   W2 from a15 to T-10 (column 15 back to the - rail)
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

describe('union-find', () => {
  it('joins groups, also through a chain', () => {
    const groups = new UnionFind();
    groups.union('a', 'b');
    groups.union('b', 'c');
    expect(groups.find('a')).toBe(groups.find('c'));
    expect(groups.find('a')).not.toBe(groups.find('d'));
  });
});

describe('netlist', () => {
  it('finds the 3 nets of the LED circuit', () => {
    expect(buildNetlist(board, ledCircuit)).toEqual([
      { name: 'N1', pins: ['B1.+', 'R1.1'] },
      { name: 'N2', pins: ['B1.-', 'D1.cathode'] },
      { name: 'N3', pins: ['R1.2', 'D1.anode'] },
    ]);
  });

  it('gives each leg its own net when nothing is connected', () => {
    const circuit: Circuit = {
      components: [{ id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 220 }],
      wires: [],
    };
    expect(buildNetlist(board, circuit)).toEqual([
      { name: 'N1', pins: ['R1.1'] },
      { name: 'N2', pins: ['R1.2'] },
    ]);
  });

  it('notices a short circuit: a wire straight from + to -', () => {
    const shorted: Circuit = {
      ...ledCircuit,
      wires: [...ledCircuit.wires, { id: 'W3', from: 'T+40', to: 'T-40', color: 'yellow' }],
    };
    const nets = buildNetlist(board, shorted);
    expect(nets[0].pins).toContain('B1.+');
    expect(nets[0].pins).toContain('B1.-');
  });

  it('is empty for an empty circuit', () => {
    expect(buildNetlist(board, EMPTY_CIRCUIT)).toEqual([]);
  });
});

describe('connected holes through wires', () => {
  it('includes the holes on the other side of a wire', () => {
    const holes = connectedHolesInCircuit(board, ledCircuit, 'b10');
    expect(holes).toContain('e10'); // same strip
    expect(holes).toContain('T+50'); // through W1 to the + rail
    expect(holes.length).toBe(55); // 5 strip holes + 50 rail holes
  });

  it('is just the strip when no wire touches it', () => {
    expect(connectedHolesInCircuit(board, EMPTY_CIRCUIT, 'h40').length).toBe(5);
  });
});