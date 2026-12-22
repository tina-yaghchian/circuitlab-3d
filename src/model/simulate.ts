// The circuit solver. Given the circuit and its netlist, it works out the
// voltage of every net and the current through every part, the way a
// multimeter would measure them once the circuit has settled (DC analysis).
// It uses modified nodal analysis (MNA), the method inside SPICE and most
// other circuit simulators. Like the rest of src/model, it has no 3D code.
import type { Circuit, PlacedComponent } from './circuit';
import type { ComponentKind } from './components';
import { COMPONENT_DEFS, formatValue } from './components';
import { solveLinear } from './linearSolve';
import type { Net } from './netlist';
import { UnionFind } from './netlist';

// A simple model of a red LED: below 1.8 volts it lets no current through.
// Above that it acts like a 1.8 volt drop plus a 10 ohm resistor, so at
// 20 mA it drops 1.8 + 0.02 * 10 = 2.0 volts, close to a real red LED.
export const LED_TURN_ON = 1.8; // volts
export const LED_RESISTANCE = 10; // ohms

// Limits of standard hobby parts. Above them a real part gets hot or burns out.
export const LED_MAX_CURRENT = 0.02; // amps (20 mA)
export const RESISTOR_MAX_POWER = 0.25; // watts (a quarter-watt resistor)

// LEDs can switch on and off between rounds (see simulate). A sensible circuit
// settles in a few rounds; this stops a strange one from looping forever.
const MAX_ROUNDS = 20;

// What the simulator measured on one part. null means "cannot be measured":
// the part (or one of its legs) is not connected to the battery.
export type PartReading = {
  id: string;
  kind: ComponentKind;
  voltage: number | null; // first leg minus second leg, in volts
  // In amps. For most parts: from the first leg through the part to the second.
  // For a battery: what it pushes out of its + leg into the circuit.
  current: number | null;
  // In watts, voltage times current: what a part uses, or what a battery delivers.
  power: number | null;
  resistance: number | null; // in ohms: a resistor's value, or V / I for a lit LED; null for the others
  lit: boolean; // true for an LED that is on
};

export type SimulationResult =
  | {
      ok: true;
      netVoltages: Map<string, number>; // net name -> volts; nets not connected to the battery are left out
      parts: PartReading[];
      warnings: string[];
    }
  | {
      ok: false;
      error: string;
      shortedBattery?: string; // the id of the battery, when the error is a short circuit
    };

// A part with its two legs looked up in the netlist: a is the net of the
// first leg, b the net of the second. Every part we have has exactly two legs.
type TwoLeg = { component: PlacedComponent; a: string; b: string };

// Does current flow through this part, given which LEDs are on?
// A capacitor is a gap between two plates: once it has charged, no current
// flows through it, so in DC analysis it never conducts.
function conducts(part: TwoLeg, ledsOn: Set<string>): boolean {
  switch (part.component.kind) {
    case 'resistor':
    case 'battery':
      return true;
    case 'led':
      return ledsOn.has(part.component.id);
    case 'capacitor':
      return false;
  }
}

type Solution = {
  voltage: (net: string) => number | null; // null for a net not connected to the battery
  batteryCurrent: Map<string, number>; // battery id -> amps flowing out of its + leg
};

// One round of modified nodal analysis, with the LEDs in ledsOn switched on.
function solveRound(parts: TwoLeg[], ground: string, allNets: string[], ledsOn: Set<string>): Solution | null {
  // 1. Which nets are connected to ground through parts that conduct?
  //    Union-find again: every conducting part joins the nets of its two legs.
  //    A net outside ground's group has no defined voltage, so it gets no equation.
  const groups = new UnionFind();
  for (const part of parts) {
    if (conducts(part, ledsOn)) groups.union(part.a, part.b);
  }
  const groundRoot = groups.find(ground);
  const nodes = allNets.filter((net) => net !== ground && groups.find(net) === groundRoot);

  // 2. Number the unknowns: first the voltage of each node, then the current
  //    through each battery. Ground is not an unknown: it is 0 volts by definition.
  const index = new Map<string, number>();
  nodes.forEach((net, i) => index.set(net, i));
  // (A battery that is not connected to ground's group is left out: its voltages are unknown.)
  const batteries = parts.filter((p) => p.component.kind === 'battery' && groups.find(p.a) === groundRoot);
  const size = nodes.length + batteries.length;
  const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const z = new Array<number>(size).fill(0);

  // The row and column of a net, or -1 for ground, which has none.
  const at = (net: string) => (net === ground ? -1 : index.get(net)!);

  // A conductance g (1 / resistance) between two nets. Kirchhoff's current law
  // for net a gains g * (Va - Vb), and for net b it gains g * (Vb - Va).
  const addConductance = (a: number, b: number, g: number) => {
    if (a >= 0) A[a][a] += g;
    if (b >= 0) A[b][b] += g;
    if (a >= 0 && b >= 0) {
      A[a][b] -= g;
      A[b][a] -= g;
    }
  };

  // A fixed current pushed into net a and pulled out of net b.
  // Known currents move to the right-hand side of the equations.
  const addCurrent = (a: number, b: number, amps: number) => {
    if (a >= 0) z[a] += amps;
    if (b >= 0) z[b] -= amps;
  };

  // 3. Stamp every part into the equations.
  for (const part of parts) {
    if (!conducts(part, ledsOn) || groups.find(part.a) !== groundRoot) continue;
    const { component } = part;
    const a = at(part.a);
    const b = at(part.b);
    if (component.kind === 'resistor') {
      addConductance(a, b, 1 / component.value!);
    } else if (component.kind === 'led') {
      // An LED that is on: current = (Va - Vb - LED_TURN_ON) / LED_RESISTANCE.
      // That is a conductance plus a fixed current flowing against it.
      const g = 1 / LED_RESISTANCE;
      addConductance(a, b, g);
      addCurrent(a, b, g * LED_TURN_ON);
    }
  }

  // The "modified" part of MNA: a battery fixes the voltage between its legs,
  // whatever current that takes. Its current becomes an extra unknown, with an
  // extra equation that says V(+) - V(-) = the battery's voltage.
  batteries.forEach((part, k) => {
    const row = nodes.length + k;
    const plus = at(part.a);
    const minus = at(part.b);
    // The unknown current flows from the circuit into the + leg, through the
    // battery and out of the - leg.
    if (plus >= 0) {
      A[plus][row] += 1;
      A[row][plus] += 1;
    }
    if (minus >= 0) {
      A[minus][row] -= 1;
      A[row][minus] -= 1;
    }
    z[row] = part.component.value!;
  });

  // 4. Solve all equations at once.
  const x = solveLinear(A, z);
  if (!x) return null;

  const batteryCurrent = new Map<string, number>();
  batteries.forEach((part, k) => {
    // The unknown is the current flowing into +. What the battery pushes out of + is minus that.
    batteryCurrent.set(part.component.id, -x[nodes.length + k]);
  });
  return {
    voltage: (net) => (net === ground ? 0 : index.has(net) ? x[index.get(net)!] : null),
    batteryCurrent,
  };
}

function sameSet(a: Set<string>, b: Set<string>): boolean {
  return a.size === b.size && [...a].every((id) => b.has(id));
}

// Runs the simulation. nets is the netlist from buildNetlist.
export function simulate(circuit: Circuit, nets: Net[]): SimulationResult {
  // Which net each leg is in: "R1.2" -> "N3".
  const netOfPin = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins) netOfPin.set(pin, net.name);
  }

  // Look up both legs of every part. A part with a leg off the board is skipped.
  const parts: TwoLeg[] = [];
  for (const component of circuit.components) {
    const [first, second] = COMPONENT_DEFS[component.kind].pins;
    const a = netOfPin.get(`${component.id}.${first.name}`);
    const b = netOfPin.get(`${component.id}.${second.name}`);
    if (a && b) parts.push({ component, a, b });
  }

  const batteries = parts.filter((p) => p.component.kind === 'battery');
  if (batteries.length === 0) {
    return { ok: false, error: 'There is no battery. Add one to power the circuit.' };
  }
  // A wire straight from + to - would need an endless current.
  for (const battery of batteries) {
    if (battery.a === battery.b) {
      return {
        ok: false,
        error: `Short circuit: the + and - of ${battery.component.id} are connected directly. Remove the wire that joins them.`,
        shortedBattery: battery.component.id,
      };
    }
  }

  // Ground: the net of the first battery's - leg. Every voltage is measured from it,
  // like the black probe of a multimeter.
  const ground = batteries[0].b;
  const allNets = nets.map((net) => net.name);

  // LEDs are not linear: they are either off (no current) or on. We start with
  // every LED off, solve, switch on the LEDs that see more than LED_TURN_ON volts,
  // and solve again, until the set of lit LEDs stops changing.
  let ledsOn = new Set<string>();
  for (let round = 0; round < MAX_ROUNDS; round++) {
    const solution = solveRound(parts, ground, allNets, ledsOn);
    if (!solution) {
      return {
        ok: false,
        error: 'The circuit has no single answer. Are two batteries connected directly to each other?',
      };
    }
    const next = new Set<string>();
    for (const part of parts) {
      if (part.component.kind !== 'led') continue;
      const va = solution.voltage(part.a);
      const vb = solution.voltage(part.b);
      if (va !== null && vb !== null && va - vb > LED_TURN_ON) next.add(part.component.id);
    }
    if (sameSet(next, ledsOn)) return readings(parts, allNets, solution, ledsOn);
    ledsOn = next;
  }
  return { ok: false, error: 'The simulation did not settle. Try removing parts until it does.' };
}

// Turns a solution into a reading per part, plus warnings.
function readings(parts: TwoLeg[], allNets: string[], solution: Solution, ledsOn: Set<string>): SimulationResult {
  const netVoltages = new Map<string, number>();
  for (const net of allNets) {
    const v = solution.voltage(net);
    if (v !== null) netVoltages.set(net, v);
  }

  const warnings: string[] = [];
  const result: PartReading[] = parts.map(({ component, a, b }) => {
    const va = solution.voltage(a);
    const vb = solution.voltage(b);
    const voltage = va !== null && vb !== null ? va - vb : null;
    let current: number | null = null;
    switch (component.kind) {
      case 'resistor':
        // Ohm's law: I = V / R
        current = voltage === null ? null : voltage / component.value!;
        break;
      case 'led':
        current = ledsOn.has(component.id) ? (voltage! - LED_TURN_ON) / LED_RESISTANCE : 0;
        break;
      case 'capacitor':
        current = 0;
        break;
      case 'battery':
        current = solution.batteryCurrent.get(component.id) ?? null;
        break;
    }
    const power = voltage !== null && current !== null ? voltage * current : null;
    // A resistor has its own value. A lit LED's resistance depends on the current,
    // so we work it out with Ohm's law: R = V / I. The others have none to show.
    let resistance: number | null = null;
    if (component.kind === 'resistor') resistance = component.value;
    if (component.kind === 'led' && voltage !== null && current) resistance = voltage / current;

    if (component.kind === 'led' && current !== null && current > LED_MAX_CURRENT) {
      warnings.push(
        `${component.id} carries ${formatReading(current, 'A')}, more than the 20 mA a standard LED is made for. Use a larger resistor.`,
      );
    }
    if (component.kind === 'resistor' && power !== null && power > RESISTOR_MAX_POWER) {
      warnings.push(
        `${component.id} turns ${formatReading(power, 'W')} into heat, more than the 0.25 W a standard resistor can take.`,
      );
    }

    return {
      id: component.id,
      kind: component.kind,
      voltage,
      current,
      power,
      resistance,
      lit: ledsOn.has(component.id),
    };
  });

  return { ok: true, netVoltages, parts: result, warnings };
}

// Like formatValue, but for measured values: 0 stays "0 V" instead of "0 nV",
// and anything smaller than a millionth is rounding noise, so it also shows as 0.
export function formatReading(value: number, unit: string): string {
  if (Math.abs(value) < 1e-6) return `0 ${unit}`;
  return formatValue(value, unit);
}