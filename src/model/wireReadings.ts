// Works out the voltage and the current of every jumper wire.
// The circuit solver treats a wire as a perfect connection, so wires disappear
// into the nets and the solver never says how much current each one carries.
// This file finds that out afterwards, with Kirchhoff's current law applied
// inside each net: strip by strip, wire by wire.
import type { Breadboard } from './breadboard';
import type { Circuit } from './circuit';
import { componentHoles } from './circuit';
import { COMPONENT_DEFS } from './components';
import { solveLinear } from './linearSolve';
import type { Net } from './netlist';
import { joinNetsByWires } from './netlist';
import type { PartReading } from './simulate';

export type WireReading = {
  voltage: number | null; // volts, measured from ground; null when the wire is not connected to the battery
  current: number; // amps, positive when it flows from the wire's first hole (from) to its second (to)
};

// Given how much current enters each strip from outside (a leg pushing current in
// counts as positive, a leg taking current out as negative), finds the current
// through every wire. A strip is one netId of the breadboard: 5 holes, or a rail.
function solveWires(board: Breadboard, circuit: Circuit, entering: Map<string, number>): Map<string, number> {
  const groups = joinNetsByWires(board, circuit);
  const stripOf = (holeId: string) => board.holeById.get(holeId)!.netId;

  // The unknowns: one tiny voltage for every strip that a wire touches.
  // In each group of connected strips, one strip is the reference and gets 0.
  // Union-find already picked one per group: the strip that is its own root.
  const index = new Map<string, number>();
  for (const wire of circuit.wires) {
    for (const strip of [stripOf(wire.from), stripOf(wire.to)]) {
      if (groups.find(strip) !== strip && !index.has(strip)) index.set(strip, index.size);
    }
  }

  // Kirchhoff's current law for every strip, with each wire as a conductance of 1.
  const size = index.size;
  const A = Array.from({ length: size }, () => new Array<number>(size).fill(0));
  const b = new Array<number>(size).fill(0);
  for (const wire of circuit.wires) {
    const from = index.get(stripOf(wire.from));
    const to = index.get(stripOf(wire.to));
    if (from === to) continue; // both ends in the same strip: the wire changes nothing
    if (from !== undefined) A[from][from] += 1;
    if (to !== undefined) A[to][to] += 1;
    if (from !== undefined && to !== undefined) {
      A[from][to] -= 1;
      A[to][from] -= 1;
    }
  }
  for (const [strip, row] of index) b[row] = entering.get(strip) ?? 0;

  const x = solveLinear(A, b);
  const currents = new Map<string, number>();
  if (!x) return currents;

  // Ohm's law with a conductance of 1: the current is just the voltage difference.
  const level = (strip: string) => {
    const row = index.get(strip);
    return row === undefined ? 0 : x[row];
  };
  for (const wire of circuit.wires) {
    currents.set(wire.id, level(stripOf(wire.from)) - level(stripOf(wire.to)));
  }
  return currents;
}

// The voltage and current of every wire, from the readings of the simulator.
export function wireReadings(
  board: Breadboard,
  circuit: Circuit,
  nets: Net[],
  netVoltages: Map<string, number>,
  parts: PartReading[],
): Map<string, WireReading> {
  const groups = joinNetsByWires(board, circuit);
  const netOfPin = new Map<string, string>();
  for (const net of nets) {
    for (const pin of net.pins) netOfPin.set(pin, net.name);
  }
  const currentOfPart = new Map(parts.map((p) => [p.id, p.current ?? 0]));

  const entering = new Map<string, number>(); // strip -> amps entering it from the legs in it
  const voltageOfGroup = new Map<string, number>(); // root strip -> volts

  for (const component of circuit.components) {
    const holes = componentHoles(board, component.kind, component.holeId, component.rotation);
    const pins = COMPONENT_DEFS[component.kind].pins;
    const current = currentOfPart.get(component.id) ?? 0;
    // A part takes its current out of the strip of its first leg and pushes it into the
    // strip of its second leg. A battery does the opposite: it pushes current out of +.
    const intoFirst = component.kind === 'battery' ? current : -current;
    holes.forEach((hole, i) => {
      if (!hole) return;
      const amps = i === 0 ? intoFirst : -intoFirst;
      entering.set(hole.netId, (entering.get(hole.netId) ?? 0) + amps);
      const volts = netVoltages.get(netOfPin.get(`${component.id}.${pins[i].name}`) ?? '');
      if (volts !== undefined) voltageOfGroup.set(groups.find(hole.netId), volts);
    });
  }

  const currents = solveWires(board, circuit, entering);
  const result = new Map<string, WireReading>();
  for (const wire of circuit.wires) {
    const root = groups.find(board.holeById.get(wire.from)!.netId);
    result.set(wire.id, {
      voltage: voltageOfGroup.get(root) ?? null,
      current: currents.get(wire.id) ?? 0,
    });
  }
  return result;
}

// Which wires join the + and - of a shorted battery? Pretend the battery pushes
// 1 amp into the strip of its + leg and takes it back from the strip of its - leg.
// Every wire that carries some of that current is part of the short circuit.
export function shortCircuitWires(board: Breadboard, circuit: Circuit, batteryId: string): Set<string> {
  const battery = circuit.components.find((c) => c.id === batteryId);
  if (!battery) return new Set();
  const [plus, minus] = componentHoles(board, battery.kind, battery.holeId, battery.rotation);
  if (!plus || !minus) return new Set();
  const entering = new Map([
    [plus.netId, 1],
    [minus.netId, -1],
  ]);
  const currents = solveWires(board, circuit, entering);
  return new Set([...currents].filter(([, amps]) => Math.abs(amps) > 1e-6).map(([id]) => id));
}