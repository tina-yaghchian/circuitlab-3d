// The netlist: which component legs are electrically connected.
// The breadboard already groups its holes into nets (strips and rails).
// Jumper wires join two of those nets into one. A part's legs then belong
// to whatever net their hole ends up in. This is the input the circuit
// solver needs in Milestone 3.
import type { Breadboard } from './breadboard';
import type { Circuit } from './circuit';
import { componentHoles } from './circuit';
import { COMPONENT_DEFS } from './components';

// Union-find: a small, classic data structure for "which groups are joined?".
// Every net starts as its own group. union(a, b) joins two groups.
// find(a) returns one representative net id for a's whole group, so two nets
// are joined exactly when find gives the same answer for both.
export class UnionFind {
  private parent = new Map<string, string>();

  find(id: string): string {
    let root = id;
    while (this.parent.has(root)) root = this.parent.get(root)!;
    // Path compression: point every net we passed straight at the root,
    // so the next find is faster.
    let current = id;
    while (current !== root) {
      const next = this.parent.get(current)!;
      this.parent.set(current, root);
      current = next;
    }
    return root;
  }

  union(a: string, b: string): void {
    const rootA = this.find(a);
    const rootB = this.find(b);
    if (rootA !== rootB) this.parent.set(rootA, rootB);
  }
}

// Joins the breadboard nets that the wires connect.
export function joinNetsByWires(board: Breadboard, circuit: Circuit): UnionFind {
  const groups = new UnionFind();
  for (const wire of circuit.wires) {
    const from = board.holeById.get(wire.from);
    const to = board.holeById.get(wire.to);
    if (from && to) groups.union(from.netId, to.netId);
  }
  return groups;
}

// Every hole connected to the given hole through the board's clips and the wires,
// including the hole itself.
export function connectedHolesInCircuit(board: Breadboard, circuit: Circuit, holeId: string): string[] {
  const hole = board.holeById.get(holeId);
  if (!hole) return [];
  const groups = joinNetsByWires(board, circuit);
  const root = groups.find(hole.netId);
  return board.holes.filter((h) => groups.find(h.netId) === root).map((h) => h.id);
}

export type Net = {
  name: string; // N1, N2, ...
  pins: string[]; // for example ["R1.2", "D1.anode"]
};

// Builds the netlist. Only nets that at least one leg touches are listed.
// Nets are numbered in the order their first leg appears, so the same circuit
// always gives the same names.
export function buildNetlist(board: Breadboard, circuit: Circuit): Net[] {
  const groups = joinNetsByWires(board, circuit);
  const netByRoot = new Map<string, Net>();
  const nets: Net[] = [];
  for (const component of circuit.components) {
    const holes = componentHoles(board, component.kind, component.holeId, component.rotation);
    const pins = COMPONENT_DEFS[component.kind].pins;
    holes.forEach((hole, i) => {
      if (!hole) return;
      const root = groups.find(hole.netId);
      let net = netByRoot.get(root);
      if (!net) {
        net = { name: `N${nets.length + 1}`, pins: [] };
        netByRoot.set(root, net);
        nets.push(net);
      }
      net.pins.push(`${component.id}.${pins[i].name}`);
    });
  }
  return nets;
}