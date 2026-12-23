import { describe, expect, it } from 'vitest';
import { formatValue, pinPositions, resistorBands, rotateOffset } from './components';

describe('rotating parts', () => {
  it('turns "right" into "towards you" with one quarter turn', () => {
    expect(rotateOffset(1, 0, 1)).toEqual({ dx: 0, dz: 1 });
  });

  it('comes back to the start after four quarter turns', () => {
    let offset = { dx: 4, dz: 0 };
    for (let i = 0; i < 4; i++) offset = rotateOffset(offset.dx, offset.dz, 1);
    expect(offset).toEqual({ dx: 4, dz: 0 });
  });

  it('puts the second leg of a resistor 4 holes away, in the turned direction', () => {
    expect(pinPositions('resistor', 10, 2, 0)[1]).toEqual({ name: '2', x: 14, z: 2 });
    expect(pinPositions('resistor', 10, 2, 1)[1]).toEqual({ name: '2', x: 10, z: 6 });
    expect(pinPositions('resistor', 10, 2, 2)[1]).toEqual({ name: '2', x: 6, z: 2 });
    expect(pinPositions('resistor', 10, 2, 3)[1]).toEqual({ name: '2', x: 10, z: -2 });
  });
});

describe('resistor color bands', () => {
  it('reads common values correctly', () => {
    expect(resistorBands(220)).toEqual(['red', 'red', 'brown', 'gold']);
    expect(resistorBands(4700)).toEqual(['yellow', 'violet', 'red', 'gold']);
    expect(resistorBands(10000)).toEqual(['brown', 'black', 'orange', 'gold']);
    expect(resistorBands(100)).toEqual(['brown', 'black', 'brown', 'gold']);
  });
});

describe('formatting values', () => {
  it('uses the right prefix', () => {
    expect(formatValue(220, 'Ω')).toBe('220 Ω');
    expect(formatValue(4700, 'Ω')).toBe('4.7 kΩ');
    expect(formatValue(0.0001, 'F')).toBe('100 µF');
    expect(formatValue(0.00047, 'F')).toBe('470 µF');
    expect(formatValue(9, 'V')).toBe('9 V');
    expect(formatValue(1.5, 'V')).toBe('1.5 V');
    expect(formatValue(1000, 'Hz')).toBe('1 kHz');
    expect(formatValue(0.99996, 'Hz')).toBe('1 Hz');
  });
});