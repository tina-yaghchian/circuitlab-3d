// Runs a circuit through time. Each step asks the solver for the state of the circuit
// a tiny moment later, given what the capacitors and inductors remember.
// Along the way it records what the panels, the 3D scene and the oscilloscope show.
import type { Circuit } from './circuit';
import type { Net } from './netlist';
import type { PartReading, PreparedCircuit, SimulationError, SimulationResult, Solution, Warning } from './simulate';
import { emptyMemory, findWarnings, prepare, solveCircuit } from './simulate';

// How fast simulated time runs: 1 is real time, 0.001 is a thousand times slower.
export const SPEEDS = [1, 0.1, 0.01, 0.001];

// The oscilloscope shows the last 5 seconds you watched. In slow motion that is
// less simulated time: at 0.001 it is 5 milliseconds.
const SCOPE_SECONDS = 5;
const SAMPLES_ON_SCREEN = 1000;

const STEPS_PER_SECOND = 2000; // per second that you watch, whatever the speed
const STEPS_PER_PERIOD = 200; // at least this many for every swing of an AC source
const MAX_STEPS_PER_FRAME = 400; // more would make the page stutter

// The lowest and highest value of a signal during one short slice of time.
export type Range = { low: number; high: number };
export type Sample = { time: number; signals: Map<string, Range> }; // signal name -> range

export type Quantity = 'voltage' | 'current';

// The name of a signal, for example "C1.voltage".
export function signalName(partId: string, quantity: Quantity): string {
  return `${partId}.${quantity}`;
}

// Your eye cannot follow 50 swings per second: it sees the average. So does the picture.
export type Average = { netVoltages: Map<string, number>; parts: PartReading[] };

// Everything the app shows about one moment.
export type Snapshot = {
  time: number; // simulated seconds since Run
  result: SimulationResult; // the readings at this exact moment, for the panels
  average: Average | null; // averaged since the previous snapshot, for the 3D picture
  samples: Sample[]; // the recent past, for the oscilloscope
  window: number; // how many simulated seconds the oscilloscope shows
};

// The length of one time step.
export function stepSize(circuit: Circuit, speed: number): number {
  const fastest = Math.max(0, ...circuit.components.map((c) => c.frequency ?? 0));
  const fromSpeed = speed / STEPS_PER_SECOND;
  return fastest === 0 ? fromSpeed : Math.min(fromSpeed, 1 / (fastest * STEPS_PER_PERIOD));
}

export class Transient {
  private time = 0;
  private memory = emptyMemory();
  private leftover = 0; // simulated seconds that were too short for a whole step

  private circuit: Circuit | null = null;
  private prepared: PreparedCircuit | SimulationError | null = null;
  private speed = 1;
  private dt = 1 / STEPS_PER_SECOND;

  private latest: Solution | SimulationError | null = null;
  private samples: Sample[] = [];
  private openSample: Sample | null = null; // the sample that is still being filled...
  private stepsInSample = 0; // ...and how many steps are in it
  private totals = new Map<string, number>(); // sums since the previous snapshot, by name...
  private stepsInTotals = 0; // ...and how many steps they add up
  private warnings = new Map<string, Warning>(); // the worst one of every part

  // Call this when the circuit or the speed changes. Time and charge carry on.
  setCircuit(circuit: Circuit, nets: Net[], speed: number): void {
    if (circuit !== this.circuit) {
      this.circuit = circuit;
      this.prepared = prepare(circuit, nets, true);
      this.warnings.clear();
      // Forget parts that were removed, so a new C1 does not start with the old one's charge.
      const ids = new Set(circuit.components.map((c) => c.id));
      for (const map of [this.memory.capacitorVolts, this.memory.inductorAmps]) {
        for (const id of map.keys()) if (!ids.has(id)) map.delete(id);
      }
    }
    this.speed = speed;
    this.dt = stepSize(circuit, speed);
    this.clearTotals();
    // Look one step ahead without taking it: the readings are right even while paused.
    this.latest = this.solveNext();
  }

  // Moves on by this many real seconds.
  advance(seconds: number): void {
    const wanted = (seconds * this.speed + this.leftover) / this.dt;
    const steps = Math.min(Math.floor(wanted), MAX_STEPS_PER_FRAME);
    // What is left over waits for the next frame. When there is too much work, let it go:
    // the simulation then runs slower instead of falling further and further behind.
    this.leftover = steps === MAX_STEPS_PER_FRAME ? 0 : (wanted - steps) * this.dt;
    for (let i = 0; i < steps; i++) {
      this.latest = this.solveNext();
      if (!this.latest.ok) return; // an error such as a short circuit stops the clock
      this.time += this.dt;
      this.memory = this.latest.memory;
      this.record(this.latest);
    }
  }

  snapshot(): Snapshot | null {
    if (!this.latest) return null;
    const shared = { time: this.time, samples: [...this.samples], window: SCOPE_SECONDS * this.speed };
    if (!this.latest.ok) return { ...shared, result: this.latest, average: null };

    const average = this.averageOf(this.latest);
    this.clearTotals();

    // Keep the worst warning of every part, so that a short peak can still be read.
    for (const warning of findWarnings(average.parts)) {
      const before = this.warnings.get(warning.partId);
      if (!before || warning.level > before.level) this.warnings.set(warning.partId, warning);
    }
    return { ...shared, result: { ...this.latest, warnings: [...this.warnings.values()] }, average };
  }

  private solveNext(): Solution | SimulationError {
    if (!this.prepared!.ok) return this.prepared as SimulationError;
    return solveCircuit(this.prepared as PreparedCircuit, {
      time: this.time + this.dt,
      dt: this.dt,
      memory: this.memory,
    });
  }

  // The average of every reading since the previous snapshot. When no step was taken
  // since then, for example while paused, it is just the latest reading.
  private averageOf(latest: Solution): Average {
    const mean = (name: string, now: number) => {
      const total = this.totals.get(name);
      return total === undefined ? now : total / this.stepsInTotals;
    };
    const netVoltages = new Map([...latest.netVoltages].map(([net, volts]) => [net, mean(net, volts)]));
    const parts = latest.parts.map((part) => ({
      ...part,
      current: part.current === null ? null : mean(signalName(part.id, 'current'), part.current),
      power: part.power === null ? null : mean(`${part.id}.power`, part.power),
      legCurrents: part.legCurrents.map((amps, leg) => mean(`${part.id}.${leg}`, amps)),
    }));
    return { netVoltages, parts };
  }

  private add(name: string, value: number): void {
    this.totals.set(name, (this.totals.get(name) ?? 0) + value);
  }

  private clearTotals(): void {
    this.totals.clear();
    this.stepsInTotals = 0;
  }

  private record({ parts, netVoltages }: Solution): void {
    this.stepsInTotals++;
    for (const [net, volts] of netVoltages) this.add(net, volts);
    const window = SCOPE_SECONDS * this.speed;
    this.stepsInSample++;
    this.openSample ??= { time: this.time, signals: new Map() };
    for (const { id, voltage, current, power, legCurrents } of parts) {
      if (voltage === null || current === null || power === null) continue;
      this.add(signalName(id, 'current'), current);
      this.add(`${id}.power`, power);
      legCurrents.forEach((amps, leg) => this.add(`${id}.${leg}`, amps));
      widen(this.openSample.signals, signalName(id, 'voltage'), voltage);
      widen(this.openSample.signals, signalName(id, 'current'), current);
    }
    if (this.stepsInSample >= Math.round(window / SAMPLES_ON_SCREEN / this.dt)) {
      this.samples.push(this.openSample);
      this.openSample = null;
      this.stepsInSample = 0;
      while (this.samples[0].time < this.time - window) this.samples.shift();
    }
  }
}

// Stretches a signal's range so that it includes this value.
function widen(signals: Map<string, Range>, name: string, value: number): void {
  const range = signals.get(name);
  if (!range) {
    signals.set(name, { low: value, high: value });
  } else {
    range.low = Math.min(range.low, value);
    range.high = Math.max(range.high, value);
  }
}