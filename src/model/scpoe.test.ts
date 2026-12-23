import { describe, expect, it } from 'vitest';
import type { TracePoint } from './scope';
import { measure, traceOf, unitsPerDivision } from './scope';

// 1000 points of a sine wave, spread over `seconds`.
function sine(frequency: number, amplitude: number, seconds: number): TracePoint[] {
  return Array.from({ length: 1000 }, (_, i) => {
    const time = (i / 1000) * seconds;
    const value = amplitude * Math.sin(2 * Math.PI * frequency * time);
    return { time, low: value, high: value };
  });
}

describe('unitsPerDivision', () => {
  it('fits the largest value into 4 divisions, in easy numbers', () => {
    expect(unitsPerDivision([{ time: 0, low: 0, high: 9 }])).toBeCloseTo(2.5);
    expect(unitsPerDivision([{ time: 0, low: -5, high: 5 }])).toBeCloseTo(2);
    expect(unitsPerDivision([{ time: 0, low: 0, high: 0.009 }])).toBeCloseTo(0.0025);
    expect(unitsPerDivision([{ time: 0, low: -180, high: 0 }])).toBeCloseTo(50);
  });
});

describe('measure', () => {
  it('finds the height and the frequency of a sine wave', () => {
    const result = measure(sine(50, 5, 0.1))!;
    expect(result.low).toBeCloseTo(-5, 2);
    expect(result.high).toBeCloseTo(5, 2);
    expect(result.frequency).toBeCloseTo(50, 0);
  });

  it('gives no frequency for a signal that does not repeat', () => {
    const charging = Array.from({ length: 1000 }, (_, i) => {
      const value = 9 * (1 - Math.exp(-i / 200));
      return { time: i / 1000, low: value, high: value };
    });
    expect(measure(charging)!.frequency).toBeNull();
  });

  it('gives no frequency when the signal is too fast for the screen', () => {
    const band = Array.from({ length: 1000 }, (_, i) => ({ time: i / 200, low: -5, high: 5 }));
    expect(measure(band)!.frequency).toBeNull();
  });
});

describe('traceOf', () => {
  it('picks one signal and skips the moments without a reading', () => {
    const samples = [
      { time: 0, signals: new Map([['C1.voltage', { low: 1, high: 2 }]]) },
      { time: 1, signals: new Map() },
    ];
    expect(traceOf(samples, 'C1.voltage')).toEqual([{ time: 0, low: 1, high: 2 }]);
  });
});