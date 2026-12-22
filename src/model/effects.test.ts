import { describe, expect, it } from 'vitest';
import { flowSpeed, heatLevel, voltageFraction, voltageRange, wireGlow } from './effects';

describe('flowSpeed', () => {
  it('stands still without current', () => {
    expect(flowSpeed(0)).toBe(0);
    expect(flowSpeed(1e-9)).toBe(0);
  });

  it('is 8 pitches per second at 20 mA and half that at a quarter of the current', () => {
    expect(flowSpeed(0.02)).toBeCloseTo(8);
    expect(flowSpeed(0.005)).toBeCloseTo(4);
  });

  it('turns around with the current', () => {
    expect(flowSpeed(-0.02)).toBeCloseTo(-8);
  });

  it('stays between 1 and 20 pitches per second', () => {
    expect(flowSpeed(0.00001)).toBe(1);
    expect(flowSpeed(5)).toBe(20);
  });
});

describe('wireGlow and heatLevel', () => {
  it('are full at the limits of the parts and never go past 1', () => {
    expect(wireGlow(0)).toBe(0);
    expect(wireGlow(0.02)).toBeCloseTo(1);
    expect(wireGlow(0.5)).toBe(1);
    expect(heatLevel(0.125)).toBeCloseTo(0.5);
    expect(heatLevel(0.81)).toBe(1);
  });
});

describe('voltage scale', () => {
  it('runs from the lowest to the highest voltage', () => {
    const range = voltageRange(new Map([['N1', 9], ['N2', 0], ['N3', 6]]));
    expect(range).toEqual({ low: 0, high: 9 });
    expect(voltageFraction(0, range)).toBe(0);
    expect(voltageFraction(9, range)).toBe(1);
    expect(voltageFraction(6, range)).toBeCloseTo(2 / 3);
  });

  it('includes voltages below ground', () => {
    const range = voltageRange(new Map([['N1', 9], ['N2', 0], ['N3', -3]]));
    expect(range).toEqual({ low: -3, high: 9 });
    expect(voltageFraction(0, range)).toBeCloseTo(0.25);
  });
});