// The math behind the oscilloscope screen: picking one signal out of the recording,
// choosing a scale that fits, and measuring the waveform.
import type { Range, Sample } from './transient';

export type TracePoint = Range & { time: number };

// The screen is 10 divisions wide and 8 high, like a real oscilloscope.
export const DIVISIONS_X = 10;
export const DIVISIONS_Y = 8;

// One signal, without the moments at which it could not be measured.
export function traceOf(samples: Sample[], signal: string): TracePoint[] {
  const points: TracePoint[] = [];
  for (const { time, signals } of samples) {
    const range = signals.get(signal);
    if (range) points.push({ time, low: range.low, high: range.high });
  }
  return points;
}

// How much one vertical division stands for. Zero is in the middle of the screen, so
// 4 divisions must be enough for the largest value. Rounded up to 1, 2, 2.5 or 5
// with zeros, because those are easy to count in.
export function unitsPerDivision(points: TracePoint[]): number {
  const largest = Math.max(1e-6, ...points.map((p) => Math.max(Math.abs(p.low), Math.abs(p.high))));
  const exact = largest / (DIVISIONS_Y / 2);
  const power = 10 ** Math.floor(Math.log10(exact));
  const step = [1, 2, 2.5, 5, 10].find((s) => s * power >= exact * 0.999) ?? 10;
  return step * power;
}

export type Measurement = {
  low: number;
  high: number;
  frequency: number | null; // in hertz; null when the signal does not repeat on the screen
};

export function measure(points: TracePoint[]): Measurement | null {
  if (points.length === 0) return null;
  const low = Math.min(...points.map((p) => p.low));
  const high = Math.max(...points.map((p) => p.high));
  return { low, high, frequency: findFrequency(points, low, high) };
}

// Counts how often the signal climbs through its middle. The time between the first
// and the last climb, divided by the number of swings in between, is one period.
function findFrequency(points: TracePoint[], low: number, high: number): number | null {
  const height = high - low;
  if (height < 1e-6) return null;
  // If a single sample holds a large part of the swing, the signal is too fast to count.
  if (points.filter((p) => p.high - p.low > height / 2).length > points.length / 4) return null;

  // The signal must first drop well below the middle before the next climb counts.
  // Otherwise a small wobble around the middle would count as many swings.
  const middle = (low + high) / 2;
  const margin = height * 0.1;
  const climbs: number[] = [];
  let armed = false;
  for (const { time, low: bottom, high: top } of points) {
    if (bottom < middle - margin) armed = true;
    else if (armed && top > middle + margin) {
      climbs.push(time);
      armed = false;
    }
  }
  if (climbs.length < 2) return null;
  return (climbs.length - 1) / (climbs[climbs.length - 1] - climbs[0]);
}