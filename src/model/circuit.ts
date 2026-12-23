// The circuit the user builds: which parts sit in which holes, and which
// jumper wires connect which holes. Every function here is "pure": it never
// changes the circuit it gets, it returns a new one. React needs that to notice changes,
// and it makes every function easy to test.
import type { Breadboard, Hole } from './breadboard';
import { nearestHole } from './breadboard';
import type { ComponentKind, Rotation } from './components';
import { BATTERY_BODY, COMPONENT_DEFS, isSource, pinPositions, rotateOffset } from './components';

export type PlacedComponent = {
  id: string; // for example "R1"
  kind: ComponentKind;
  holeId: string; // the hole the first leg is in
  rotation: Rotation;
  // ohms, farads, henries or volts, the position of a switch, or null for a part without a value
  value: number | null;
  frequency?: number; // in hertz, only for an AC source
};

export const WIRE_COLORS = ['red', 'black', 'blue', 'green', 'yellow', 'orange', 'white'] as const;
export type WireColor = (typeof WIRE_COLORS)[number];

export type Wire = {
  id: string; // for example "W1"
  from: string; // hole id
  to: string; // hole id
  color: WireColor;
};

export type Circuit = {
  components: PlacedComponent[];
  wires: Wire[];
};

export const EMPTY_CIRCUIT: Circuit = { components: [], wires: [] };

// The holes a part's legs go into, in pin order.
// A pin that lands outside the board (or over the center channel) gives undefined.
export function componentHoles(
  board: Breadboard,
  kind: ComponentKind,
  holeId: string,
  rotation: Rotation,
): (Hole | undefined)[] {
  const first = board.holeById.get(holeId);
  if (!first) return [];
  return pinPositions(kind, first.x, first.z, rotation).map((pin) => nearestHole(board, pin.x, pin.z));
}

// Every hole that already has a leg or a wire end in it.
// ignoreId leaves one item out, so a part that is being moved does not block itself.
export function occupiedHoles(board: Breadboard, circuit: Circuit, ignoreId?: string): Set<string> {
  const taken = new Set<string>();
  for (const c of circuit.components) {
    if (c.id === ignoreId) continue;
    for (const hole of componentHoles(board, c.kind, c.holeId, c.rotation)) {
      if (hole) taken.add(hole.id);
    }
  }
  for (const w of circuit.wires) {
    if (w.id === ignoreId) continue;
    taken.add(w.from);
    taken.add(w.to);
  }
  return taken;
}

// A battery or AC source lies on the desk, so its body must not cover the board.
// We check that no hole lies under it or within 2 pitches of it
// (the board's plastic reaches at most 2 pitches past the outermost holes).
function sourceBodyIsOffBoard(board: Breadboard, holeId: string, rotation: Rotation): boolean {
  const first = board.holeById.get(holeId);
  if (!first) return false;
  const a = rotateOffset(BATTERY_BODY.minDx, BATTERY_BODY.minDz, rotation);
  const b = rotateOffset(BATTERY_BODY.maxDx, BATTERY_BODY.maxDz, rotation);
  const margin = 2;
  const minX = first.x + Math.min(a.dx, b.dx) - margin;
  const maxX = first.x + Math.max(a.dx, b.dx) + margin;
  const minZ = first.z + Math.min(a.dz, b.dz) - margin;
  const maxZ = first.z + Math.max(a.dz, b.dz) + margin;
  return !board.holes.some((h) => h.x > minX && h.x < maxX && h.z > minZ && h.z < maxZ);
}

// Can this part go here? Every leg needs a hole of its own that nothing else uses.
export function canPlace(
  board: Breadboard,
  circuit: Circuit,
  kind: ComponentKind,
  holeId: string,
  rotation: Rotation,
  ignoreId?: string,
): boolean {
  const holes = componentHoles(board, kind, holeId, rotation);
  if (holes.length === 0) return false;
  const taken = occupiedHoles(board, circuit, ignoreId);
  for (const hole of holes) {
    if (!hole || taken.has(hole.id)) return false;
  }
    if (isSource(kind) && !sourceBodyIsOffBoard(board, holeId, rotation)) return false;
  return true;
}

// The next free id with this prefix: R1, R2, R3... A deleted number is reused.
export function nextId(circuit: Circuit, prefix: string): string {
  const used = new Set([...circuit.components, ...circuit.wires].map((item) => item.id));
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

// The functions below return the circuit unchanged when the change is not allowed.

export function addComponent(
  board: Breadboard,
  circuit: Circuit,
  kind: ComponentKind,
  holeId: string,
  rotation: Rotation,
): Circuit {
  if (!canPlace(board, circuit, kind, holeId, rotation)) return circuit;
  const def = COMPONENT_DEFS[kind];
  const component: PlacedComponent = {
    id: nextId(circuit, def.prefix),
    kind,
    holeId,
    rotation,
    value: def.defaultValue,
    frequency: def.frequencies?.[0],
  };
  return { ...circuit, components: [...circuit.components, component] };
}

export function moveComponent(
  board: Breadboard,
  circuit: Circuit,
  id: string,
  holeId: string,
  rotation: Rotation,
): Circuit {
  const component = circuit.components.find((c) => c.id === id);
  if (!component) return circuit;
  if (!canPlace(board, circuit, component.kind, holeId, rotation, id)) return circuit;
  return {
    ...circuit,
    components: circuit.components.map((c) => (c.id === id ? { ...c, holeId, rotation } : c)),
  };
}

// One quarter turn clockwise around the first leg.
export function nextRotation(rotation: Rotation): Rotation {
  return ((rotation + 1) % 4) as Rotation;
}

export function rotateComponent(board: Breadboard, circuit: Circuit, id: string): Circuit {
  const component = circuit.components.find((c) => c.id === id);
  if (!component) return circuit;
  return moveComponent(board, circuit, id, component.holeId, nextRotation(component.rotation));
}

export function setComponentValue(circuit: Circuit, id: string, value: number): Circuit {
  return {
    ...circuit,
    components: circuit.components.map((c) => (c.id === id ? { ...c, value } : c)),
  };
}

export function setComponentFrequency(circuit: Circuit, id: string, frequency: number): Circuit {
  return {
    ...circuit,
    components: circuit.components.map((c) => (c.id === id ? { ...c, frequency } : c)),
  };
}

// Slides a switch to its other side.
export function toggleSwitch(circuit: Circuit, id: string): Circuit {
  const component = circuit.components.find((c) => c.id === id);
  if (component?.kind !== 'switch') return circuit;
  return setComponentValue(circuit, id, component.value === 0 ? 1 : 0);
}

export function addWire(board: Breadboard, circuit: Circuit, from: string, to: string, color: WireColor): Circuit {
  if (from === to) return circuit;
  if (!board.holeById.has(from) || !board.holeById.has(to)) return circuit;
  const taken = occupiedHoles(board, circuit);
  if (taken.has(from) || taken.has(to)) return circuit;
  const wire: Wire = { id: nextId(circuit, 'W'), from, to, color };
  return { ...circuit, wires: [...circuit.wires, wire] };
}

export function setWireColor(circuit: Circuit, id: string, color: WireColor): Circuit {
  return { ...circuit, wires: circuit.wires.map((w) => (w.id === id ? { ...w, color } : w)) };
}

// Removes a part or a wire.
export function removeItem(circuit: Circuit, id: string): Circuit {
  return {
    components: circuit.components.filter((c) => c.id !== id),
    wires: circuit.wires.filter((w) => w.id !== id),
  };
}