// Turns electrical quantities into numbers for the picture: how fast, how bright,
// how hot. The rules live here, away from the 3D code, so they can be tested and
// every effect on screen can be traced back to a calculated value.
import { LED_MAX_CURRENT, RESISTOR_MAX_POWER } from './simulate';

// Currents below a microamp are rounding noise: no movement and no glow.
const MIN_CURRENT = 1e-6; // amps

const SPEED_AT_20_MA = 8; // pitches per second
const MIN_SPEED = 1;
const MAX_SPEED = 20;

// 0 for no current, 1 at 20 mA. The square root squeezes the range: 100 times
// less current gives 10 times less, so small currents stay visible.
export function currentLevel(amps: number): number {
  const size = Math.abs(amps);
  return size < MIN_CURRENT ? 0 : Math.sqrt(size / LED_MAX_CURRENT);
}

// How fast the dots move along a wire, in pitches per second. A negative current
// gives a negative speed: the dots move the other way.
export function flowSpeed(amps: number): number {
  const level = currentLevel(amps);
  if (level === 0) return 0;
  const speed = Math.min(Math.max(level * SPEED_AT_20_MA, MIN_SPEED), MAX_SPEED);
  return Math.sign(amps) * speed;
}

// How brightly a wire glows, from 0 to 1. It is full at 20 mA.
export function wireGlow(amps: number): number {
  return Math.min(currentLevel(amps), 1);
}

// How hot a resistor looks, from 0 to 1. It is full at 0.25 W, the most a
// standard resistor can take.
export function heatLevel(watts: number): number {
  return Math.min(Math.max(watts / RESISTOR_MAX_POWER, 0), 1);
}

// The lowest and highest voltage in the circuit: the two ends of the color scale.
export function voltageRange(netVoltages: Map<string, number>): { low: number; high: number } {
  const volts = [...netVoltages.values()];
  return { low: Math.min(0, ...volts), high: Math.max(0, ...volts) };
}

// Where a voltage sits between low and high: 0 is the lowest, 1 the highest.
export function voltageFraction(volts: number, range: { low: number; high: number }): number {
  if (range.high === range.low) return 0;
  return (volts - range.low) / (range.high - range.low);
}