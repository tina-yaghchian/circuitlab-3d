// The circuit solver. Given the circuit and its netlist, it works out the
// voltage of every net and the current through every part.
// It uses modified nodal analysis (MNA), the method inside SPICE and most
// other circuit simulators. Like the rest of src/model, it has no 3D code.
//
// It answers two questions with the same code:
// - DC analysis: what does the circuit do once it has settled? (simulate)
// - One time step: what does it do a tiny moment from now, given what every
//   capacitor and inductor remembers? (prepare, then solveCircuit many times)
import type { Circuit, PlacedComponent } from './circuit';
import type { ComponentKind } from './components';
import { COMPONENT_DEFS, formatValue, isSource } from './components';
import { solveLinear } from './linearSolve';
import type { Net } from './netlist';
import { UnionFind } from './netlist';

// A junction is a one-way valve for current. Below its turn-on voltage it blocks.
// Above it, it acts like that fixed voltage drop plus a small resistor.
type Junction = { turnOn: number; resistance: number }; // volts, ohms

// A red LED: at 20 mA it drops 1.8 + 0.02 * 10 = 2.0 volts.
const LED: Junction = { turnOn: 1.8, resistance: 10 };
// A silicon diode such as the 1N4001.
const DIODE: Junction = { turnOn: 0.7, resistance: 0.1 };
// A transistor is made of two junctions that share the base.
const BASE_EMITTER: Junction = { turnOn: 0.65, resistance: 1 };
const BASE_COLLECTOR: Junction = { turnOn: 0.5, resistance: 1 };

// How many times larger the collector current is than the base current.
export const TRANSISTOR_GAIN = 100;
// The share of the emitter current that comes from the collector: 100 of every 101 parts.
const FORWARD_SHARE = TRANSISTOR_GAIN / (TRANSISTOR_GAIN + 1);
// The same when the transistor is used backwards. It is much worse at that.
const REVERSE_SHARE = 0.5;

// Even a blocking junction lets a trace of current through: 1 nanoamp per volt.
const LEAKAGE = 1e-9; // siemens (1 / ohms)
const MEASURABLE = 1e-6; // a millionth of an amp, volt or watt: less is noise or leakage
const SWITCH_RESISTANCE = 0.01; // ohms, for the closed contact of a switch
const COIL_RESISTANCE = 0.001; // ohms, for an inductor in DC analysis

// Limits of standard hobby parts. Above them a real part gets hot or burns out.
export const LED_MAX_CURRENT = 0.02; // amps (20 mA)
export const RESISTOR_MAX_POWER = 0.25; // watts (a quarter-watt resistor)
const DIODE_MAX_CURRENT = 1; // amps
const TRANSISTOR_MAX_CURRENT = 0.2; // amps
const CAPACITOR_MAX_REVERSE = 1; // volts

// Junctions can switch on and off between rounds (see solveCircuit).
const FAST_ROUNDS = 20;
const MAX_ROUNDS = 500;

// What the circuit remembers from one moment to the next.
export type Memory = {
  capacitorVolts: Map<string, number>; // capacitor id -> volts between its plates
  inductorAmps: Map<string, number>; // inductor id -> amps through it
  junctionsOn: Set<string>; // the junctions that conduct, a good first guess for the next step
};

export function emptyMemory(): Memory {
  return { capacitorVolts: new Map(), inductorAmps: new Map(), junctionsOn: new Set() };
}

// A step in time: from the moment in memory to a moment dt seconds later.
export type TimeStep = {
  time: number; // seconds since the start, at the end of the step
  dt: number; // seconds
  memory: Memory;
};

// What the simulator measured on one part. null means "cannot be measured":
// the part (or one of its legs) is not connected to the power source.
export type PartReading = {
  id: string;
  kind: ComponentKind;
  // In volts. Two legs: first minus second. Transistor: collector minus emitter.
  // Switch: the connected side (a or b) minus common.
  voltage: number | null;
  // In amps. For most parts: from the first leg through the part to the second.
  // For a source: what it pushes out of its + leg into the circuit.
  // For a transistor: into its collector. For a switch: from a or b to common.
  current: number | null;
  // In watts: what a part uses, or what a source delivers. Negative for a capacitor
  // or inductor that gives its stored energy back.
  power: number | null;
  resistance: number | null; // in ohms: a resistor's value, or V / I for a conducting diode or LED; null for the others
  lit: boolean; // true for an LED that is on
  legCurrents: number[]; // in amps, for each leg: what flows from the board into the part
};

export type Warning = {
  partId: string;
  level: number; // how many times over the limit
  text: string;
};

export type SimulationError = {
  ok: false;
  error: string;
  shortedBattery?: string; // the id of the battery or AC source, when the error is a short circuit
};

export type Solution = {
  ok: true;
  netVoltages: Map<string, number>; // net name -> volts; nets not connected to the source are left out
  parts: PartReading[];
  memory: Memory; // what the circuit remembers after this step
};

export type SimulationResult = (Solution & { warnings: Warning[] }) | SimulationError;

// A part with the net of each of its legs looked up in the netlist.
type ConnectedPart = { component: PlacedComponent; nets: string[] };

// A junction inside a part, between two nets.
type PlacedJunction = Junction & {
  id: string; // "D1", or "Q1.be" and "Q1.bc" for the two inside a transistor
  from: string; // the net current flows out of: the anode side
  to: string;
  // Only inside a transistor: which net shares in the current, and how much of it.
  helper?: { net: string; share: number };
};

// Everything about a circuit that stays the same from step to step.
export type PreparedCircuit = {
  ok: true;
  parts: ConnectedPart[];
  junctions: PlacedJunction[];
  sources: ConnectedPart[]; // batteries and AC sources
  ground: string;
  nodes: string[]; // the nets whose voltage has to be found
  index: Map<string, number>; // net -> its row and column in the equations
  dynamic: boolean; // true for time steps, false for DC analysis
};

// The two nets a switch connects: its common leg and the side its slider is on.
function closedContact({ component, nets }: ConnectedPart): [string, string] {
  return [nets[1], component.value === 0 ? nets[0] : nets[2]];
}

function junctionsOf({ component, nets }: ConnectedPart): PlacedJunction[] {
  const { id, kind } = component;
  if (kind === 'led') return [{ ...LED, id, from: nets[0], to: nets[1] }];
  if (kind === 'diode') return [{ ...DIODE, id, from: nets[0], to: nets[1] }];
  if (kind === 'transistor') {
    const [emitter, base, collector] = nets;
    return [
      { ...BASE_EMITTER, id: `${id}.be`, from: base, to: emitter, helper: { net: collector, share: FORWARD_SHARE } },
      { ...BASE_COLLECTOR, id: `${id}.bc`, from: base, to: collector, helper: { net: emitter, share: REVERSE_SHARE } },
    ];
  }
  return [];
}

// Looks up every leg, finds problems, and numbers the unknowns.
export function prepare(circuit: Circuit, nets: Net[], dynamic: boolean): PreparedCircuit | SimulationError {
  // Which net each leg is in: "R1.2" -> "N3".
  const netOfPin = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins) netOfPin.set(pin, net.name);
  }

  // A part with a leg off the board is skipped.
  const parts: ConnectedPart[] = [];
  for (const component of circuit.components) {
    const legs = COMPONENT_DEFS[component.kind].pins.map((pin) => netOfPin.get(`${component.id}.${pin.name}`));
    if (legs.every((net) => net !== undefined)) parts.push({ component, nets: legs });
  }

  const allSources = parts.filter((p) => isSource(p.component.kind));
  if (allSources.length === 0) {
    return { ok: false, error: 'There is no battery or AC source. Add one to power the circuit.' };
  }
  // A wire straight from + to - would need an endless current.
  for (const { component, nets: legs } of allSources) {
    if (legs[0] === legs[1]) {
      return {
        ok: false,
        error: `Short circuit: the + and - of ${component.id} are connected directly. Remove the wire that joins them.`,
        shortedBattery: component.id,
      };
    }
  }

  // Ground: the net of the first source's - leg. Every voltage is measured from it,
  // like the black probe of a multimeter.
  const ground = allSources[0].nets[1];
  const junctions = parts.flatMap(junctionsOf);

  // Which nets are connected to ground through parts? Union-find again.
  // A net outside ground's group has no defined voltage, so it gets no equation.
  const groups = new UnionFind();
  for (const part of parts) {
    const { kind } = part.component;
    if (kind === 'switch') groups.union(...closedContact(part));
    // In DC analysis a charged capacitor is a gap that no current crosses.
    else if (kind !== 'capacitor' || dynamic) {
      for (const net of part.nets) groups.union(part.nets[0], net);
    }
  }
  const groundRoot = groups.find(ground);
  const connected = (net: string) => groups.find(net) === groundRoot;

  const nodes = nets.map((net) => net.name).filter((net) => net !== ground && connected(net));
  const index = new Map(nodes.map((net, i) => [net, i]));
  const sources = allSources.filter((p) => connected(p.nets[0]));
  return { ok: true, parts, junctions, sources, ground, nodes, index, dynamic };
}

// The voltage between the + and - of a source at a moment in time.
function sourceVolts({ component }: ConnectedPart, time: number): number {
  if (component.kind === 'acSource') {
    return component.value! * Math.sin(2 * Math.PI * component.frequency! * time);
  }
  return component.value!;
}

type NetVoltage = (net: string) => number | null; // null for a net not connected to the source

type Round = {
  voltage: NetVoltage;
  sourceCurrent: Map<string, number>; // source id -> amps flowing out of its + leg
};

// One round of modified nodal analysis, with the junctions in junctionsOn conducting.
function solveRound(prepared: PreparedCircuit, junctionsOn: Set<string>, step?: TimeStep): Round | null {
  const { parts, junctions, sources, ground, nodes, index } = prepared;

  // The unknowns: first the voltage of each node, then the current through each source.
  // Ground is not an unknown: it is 0 volts by definition.
  const size = nodes.length + sources.length;
  const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const z = new Array<number>(size).fill(0);

  // A current that leaves net `from` and enters net `to`, and follows this rule:
  //   amps = g * (voltage of plus - voltage of minus) + fixed
  // Every part except a source can be written this way. g goes into the matrix, and
  // the fixed part, which does not depend on any voltage, moves to the right-hand side.
  // Ground and nets that are not connected have no row, so index.get gives undefined.
  const addCurrent = (from: string, to: string, plus: string, minus: string, g: number, fixed: number) => {
    const [f, t, p, m] = [index.get(from), index.get(to), index.get(plus), index.get(minus)];
    if (f !== undefined) {
      if (p !== undefined) A[f][p] += g;
      if (m !== undefined) A[f][m] -= g;
      z[f] -= fixed;
    }
    if (t !== undefined) {
      if (p !== undefined) A[t][p] -= g;
      if (m !== undefined) A[t][m] += g;
      z[t] += fixed;
    }
  };
  // The usual case: the current through a part depends on the voltage across it.
  const addPart = (a: string, b: string, g: number, fixed = 0) => addCurrent(a, b, a, b, g, fixed);

  for (const part of parts) {
    const { component } = part;
    const [a, b] = part.nets;
    switch (component.kind) {
      case 'resistor':
        addPart(a, b, 1 / component.value!);
        break;
      case 'capacitor':
        // I = C * (V - V before) / dt
        if (step) {
          const g = component.value! / step.dt;
          addPart(a, b, g, -g * (step.memory.capacitorVolts.get(component.id) ?? 0));
        }
        break;
      case 'inductor':
        // I = I before + V * dt / L
        if (step) addPart(a, b, step.dt / component.value!, step.memory.inductorAmps.get(component.id) ?? 0);
        else addPart(a, b, 1 / COIL_RESISTANCE);
        break;
      case 'switch': {
        const [common, side] = closedContact(part);
        addPart(common, side, 1 / SWITCH_RESISTANCE);
        break;
      }
    }
  }

  for (const { id, from, to, turnOn, resistance, helper } of junctions) {
    // I = leakage * V, and when it conducts also (V - turnOn) / resistance
    const on = junctionsOn.has(id);
    const g = LEAKAGE + (on ? 1 / resistance : 0);
    const fixed = on ? -turnOn / resistance : 0;
    addPart(from, to, g, fixed);
    // In a transistor, most of that current does not come from the base: the third
    // leg supplies its share of it.
    if (helper) addCurrent(helper.net, from, from, to, helper.share * g, helper.share * fixed);
  }

  // The "modified" part of MNA: a source fixes the voltage between its legs, whatever
  // current that takes. Its current becomes an extra unknown, with an extra equation
  // that says V(+) - V(-) = the source's voltage.
  sources.forEach((part, k) => {
    const row = nodes.length + k;
    const plus = index.get(part.nets[0]);
    const minus = index.get(part.nets[1]);
    // The unknown current flows from the circuit into the + leg, through the
    // source and out of the - leg.
    if (plus !== undefined) {
      A[plus][row] += 1;
      A[row][plus] += 1;
    }
    if (minus !== undefined) {
      A[minus][row] -= 1;
      A[row][minus] -= 1;
    }
    z[row] = sourceVolts(part, step?.time ?? 0);
  });

  const x = solveLinear(A, z);
  if (!x) return null;

  const sourceCurrent = new Map<string, number>();
  sources.forEach((part, k) => {
    // The unknown is the current flowing into +. What the source pushes out of + is minus that.
    sourceCurrent.set(part.component.id, -x[nodes.length + k]);
  });
  return {
    voltage: (net) => {
      if (net === ground) return 0;
      const row = index.get(net);
      return row === undefined ? null : x[row];
    },
    sourceCurrent,
  };
}

// Solves the circuit once: its settled state, or its state after one time step.
export function solveCircuit(prepared: PreparedCircuit, step?: TimeStep): Solution | SimulationError {
  // Junctions are not linear: they block or they conduct. Guess which ones conduct,
  // solve, and check the guess: a junction should conduct exactly when it sees more
  // than its turn-on voltage. Correct the wrong ones and solve again until all are right.
  const junctionsOn = new Set(step?.memory.junctionsOn);
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const solved = solveRound(prepared, junctionsOn, step);
    if (!solved) {
      return {
        ok: false,
        error: 'The circuit has no single answer. Are two sources connected directly to each other?',
      };
    }
    let wrong = prepared.junctions.filter(({ id, from, to, turnOn }) => {
      const vFrom = solved.voltage(from);
      const vTo = solved.voltage(to);
      const shouldConduct = vFrom !== null && vTo !== null && vFrom - vTo > turnOn;
      return shouldConduct !== junctionsOn.has(id);
    });
    if (wrong.length === 0) return readings(prepared, solved, junctionsOn, step);
    // Correcting all of them at once is fast, but can go round in circles. If it has not
    // settled after a while, correct only the first one each round, which is slow but sure.
    if (round >= FAST_ROUNDS) wrong = wrong.slice(0, 1);
    for (const { id } of wrong) {
      if (!junctionsOn.delete(id)) junctionsOn.add(id);
    }
  }
  return { ok: false, error: 'The simulation did not settle. Try removing parts until it does.' };
}

// Turns the voltages of a round into a reading per part, and into the memory
// for the next step.
function readings(prepared: PreparedCircuit, solved: Round, junctionsOn: Set<string>, step?: TimeStep): Solution {
  const netVoltages = new Map<string, number>([[prepared.ground, 0]]);
  for (const net of prepared.nodes) netVoltages.set(net, solved.voltage(net)!);

  // The current through a junction, from its anode side to the other. The leakage of
  // a blocking one is too small to measure, so it reads as exactly 0.
  const junctionCurrent = (id: string, volts: number, { turnOn, resistance }: Junction) =>
    junctionsOn.has(id) ? LEAKAGE * volts + (volts - turnOn) / resistance : 0;

  const memory: Memory = { capacitorVolts: new Map(), inductorAmps: new Map(), junctionsOn };

  const parts = prepared.parts.map((part): PartReading => {
    const { component, nets } = part;
    const { id, kind } = component;
    const volts = nets.map((net) => solved.voltage(net));
    const between = (a: number | null, b: number | null) => (a !== null && b !== null ? a - b : null);

    let voltage = between(volts[0], volts[1]);
    let current: number | null = null;
    let resistance: number | null = null;
    let legCurrents: number[] | null = null;

    switch (kind) {
      case 'resistor':
        // Ohm's law: I = V / R
        resistance = component.value;
        if (voltage !== null) current = voltage / component.value!;
        break;
      case 'capacitor': {
        const before = step?.memory.capacitorVolts.get(id) ?? 0;
        if (voltage !== null) current = step ? (component.value! * (voltage - before)) / step.dt : 0;
        // A capacitor that is not connected keeps its charge.
        memory.capacitorVolts.set(id, voltage ?? before);
        break;
      }
      case 'inductor': {
        const before = step?.memory.inductorAmps.get(id) ?? 0;
        if (voltage !== null) {
          current = step ? before + (voltage * step.dt) / component.value! : voltage / COIL_RESISTANCE;
        }
        memory.inductorAmps.set(id, current ?? 0);
        break;
      }
      case 'diode':
      case 'led':
        if (voltage !== null) current = junctionCurrent(id, voltage, kind === 'led' ? LED : DIODE);
        // The resistance of a diode depends on the current, so work it out: R = V / I.
        if (voltage !== null && current !== null && current > MEASURABLE) resistance = voltage / current;
        break;
      case 'transistor': {
        const [emitter, base, collector] = volts;
        voltage = between(collector, emitter);
        if (emitter === null || base === null || collector === null) break;
        const forward = junctionCurrent(`${id}.be`, base - emitter, BASE_EMITTER);
        const reverse = junctionCurrent(`${id}.bc`, base - collector, BASE_COLLECTOR);
        const intoCollector = FORWARD_SHARE * forward - reverse;
        const intoEmitter = REVERSE_SHARE * reverse - forward;
        current = intoCollector;
        // What flows in must flow out, so the three legs add up to 0.
        legCurrents = [intoEmitter, -intoEmitter - intoCollector, intoCollector];
        break;
      }
      case 'switch': {
        const [common, side] = closedContact(part).map((net) => solved.voltage(net));
        voltage = between(side, common);
        if (voltage === null) break;
        current = voltage / SWITCH_RESISTANCE;
        legCurrents = component.value === 0 ? [current, -current, 0] : [0, -current, current];
        break;
      }
      case 'battery':
      case 'acSource':
        current = solved.sourceCurrent.get(id) ?? null;
        // A source works the other way around: it pushes current out of its first leg.
        if (current !== null) legCurrents = [-current, current];
        break;
    }

    // In at the first leg, out at the second: true for every part not handled above.
    legCurrents ??= nets.length === 2 && current !== null ? [current, -current] : nets.map(() => 0);

    // Power is voltage times current. A transistor has a second current: the one that
    // enters the base and also drops from the base voltage to the emitter voltage.
    let power = voltage !== null && current !== null ? voltage * current : null;
    if (kind === 'transistor' && power !== null) power += (volts[1]! - volts[0]!) * legCurrents[1];

    const lit = kind === 'led' && current !== null && current > MEASURABLE;
    return { id, kind, voltage, current, power, resistance, lit, legCurrents };
  });

  return { ok: true, netVoltages, parts, memory };
}

// Checks every part against what a real one can take.
export function findWarnings(parts: PartReading[]): Warning[] {
  const warnings: Warning[] = [];
  const check = (partId: string, amount: number, limit: number, text: string) => {
    if (amount > limit) warnings.push({ partId, level: amount / limit, text: `${partId} ${text}` });
  };
  for (const { id, kind, voltage, current, power } of parts) {
    if (voltage === null || current === null || power === null) continue;
    const amps = formatReading(current, 'A');
    if (kind === 'led') {
      check(id, current, LED_MAX_CURRENT, `carries ${amps}, more than the 20 mA a standard LED is made for. Use a larger resistor.`);
    }
    if (kind === 'resistor') {
      const watts = formatReading(power, 'W');
      check(id, power, RESISTOR_MAX_POWER, `turns ${watts} into heat, more than the 0.25 W a standard resistor can take.`);
    }
    if (kind === 'diode') {
      check(id, current, DIODE_MAX_CURRENT, `carries ${amps}, more than the 1 A a standard diode can take.`);
    }
    if (kind === 'transistor') {
      check(id, current, TRANSISTOR_MAX_CURRENT, `carries ${amps}, more than the 200 mA a 2N3904 can take.`);
    }
    if (kind === 'capacitor') {
      const volts = formatReading(-voltage, 'V');
      check(id, -voltage, CAPACITOR_MAX_REVERSE, `is charged the wrong way around, to ${volts}. A real one can burst. Turn it around.`);
    }
  }
  return warnings;
}

// DC analysis: the state of the circuit once everything has settled.
// nets is the netlist from buildNetlist.
export function simulate(circuit: Circuit, nets: Net[]): SimulationResult {
  const prepared = prepare(circuit, nets, false);
  if (!prepared.ok) return prepared;
  const solution = solveCircuit(prepared);
  return solution.ok ? { ...solution, warnings: findWarnings(solution.parts) } : solution;
}

// Like formatValue, but for measured values: 0 stays "0 V" instead of "0 nV",
// and anything smaller than a millionth is rounding noise, so it also shows as 0.
export function formatReading(value: number, unit: string): string {
  if (Math.abs(value) < MEASURABLE) return `0 ${unit}`;
  return formatValue(value, unit);
}