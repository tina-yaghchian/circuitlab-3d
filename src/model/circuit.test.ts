import { describe, expect, it } from 'vitest';
import { createBreadboard } from './breadboard';
import {
  addComponent,
  addWire,
  canPlace,
  EMPTY_CIRCUIT,
  moveComponent,
  occupiedHoles,
  removeItem,
  rotateComponent,
  setWireColor,
} from './circuit';

const board = createBreadboard();

describe('placing parts', () => {
  it('places a resistor with its legs in two holes and gives it the next id', () => {
    const circuit = addComponent(board, EMPTY_CIRCUIT, 'resistor', 'c10', 0);
    expect(circuit.components).toEqual([
      { id: 'R1', kind: 'resistor', holeId: 'c10', rotation: 0, value: 220 },
    ]);
    expect([...occupiedHoles(board, circuit)].sort()).toEqual(['c10', 'c14']);
    expect(addComponent(board, circuit, 'resistor', 'a20', 0).components[1].id).toBe('R2');
  });

  it('refuses a leg that would land off the board or in the center channel', () => {
    expect(canPlace(board, EMPTY_CIRCUIT, 'resistor', 'c61', 0)).toBe(false); // column 65 does not exist
    expect(canPlace(board, EMPTY_CIRCUIT, 'resistor', 'c10', 1)).toBe(false); // lands in the channel
    expect(canPlace(board, EMPTY_CIRCUIT, 'resistor', 'a10', 1)).toBe(true); // a10 to f10, across the channel
  });

  it('refuses a hole that is already taken', () => {
    const circuit = addComponent(board, EMPTY_CIRCUIT, 'resistor', 'c10', 0);
    expect(canPlace(board, circuit, 'led', 'c14', 0)).toBe(false);
    expect(addComponent(board, circuit, 'led', 'c14', 0)).toBe(circuit); // unchanged
  });

  it('lets the battery sit beside the board with its leads in the power rails', () => {
    expect(canPlace(board, EMPTY_CIRCUIT, 'battery', 'T+5', 0)).toBe(true); // + in T+5, - in T-5
    expect(canPlace(board, EMPTY_CIRCUIT, 'battery', 'B+5', 2)).toBe(true); // turned around, + in B+5, - in B-5
    expect(canPlace(board, EMPTY_CIRCUIT, 'battery', 'a30', 0)).toBe(false); // its body would cover the board
  });
});

describe('moving, rotating and deleting', () => {
  const start = addComponent(board, EMPTY_CIRCUIT, 'resistor', 'c10', 0);

  it('moves a part to free holes', () => {
    const moved = moveComponent(board, start, 'R1', 'h30', 0);
    expect(moved.components[0].holeId).toBe('h30');
  });

  it('can move a part onto holes it already uses itself', () => {
    const moved = moveComponent(board, start, 'R1', 'c11', 0); // c11 to c15 overlaps c10 to c14
    expect(moved.components[0].holeId).toBe('c11');
  });

  it('rotates a part a quarter turn around its first leg, if the new holes are free', () => {
    const atTop = addComponent(board, EMPTY_CIRCUIT, 'resistor', 'a10', 0);
    const rotated = rotateComponent(board, atTop, 'R1');
    expect(rotated.components[0].rotation).toBe(1);
    // c10 cannot turn: its second leg would land in the center channel
    expect(rotateComponent(board, start, 'R1')).toBe(start);
  });

  it('deletes a part and frees its holes', () => {
    const removed = removeItem(start, 'R1');
    expect(removed.components).toEqual([]);
    expect(occupiedHoles(board, removed).size).toBe(0);
  });
});

describe('wires', () => {
  it('connects two free holes', () => {
    const circuit = addWire(board, EMPTY_CIRCUIT, 'T+3', 'a5', 'red');
    expect(circuit.wires).toEqual([{ id: 'W1', from: 'T+3', to: 'a5', color: 'red' }]);
  });

  it('refuses the same hole twice, unknown holes and taken holes', () => {
    const withResistor = addComponent(board, EMPTY_CIRCUIT, 'resistor', 'c10', 0);
    expect(addWire(board, EMPTY_CIRCUIT, 'a5', 'a5', 'red')).toBe(EMPTY_CIRCUIT);
    expect(addWire(board, EMPTY_CIRCUIT, 'a5', 'z99', 'red')).toBe(EMPTY_CIRCUIT);
    expect(addWire(board, withResistor, 'c10', 'a20', 'red')).toBe(withResistor);
  });

  it('changes a wire color', () => {
    const circuit = addWire(board, EMPTY_CIRCUIT, 'a1', 'a5', 'red');
    expect(setWireColor(circuit, 'W1', 'blue').wires[0].color).toBe('blue');
  });
});