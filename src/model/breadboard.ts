// The breadboard's electrical model.
// It knows where every hole is and which holes are connected inside the board.
// It has no 3D code in it, so it can be tested on its own.

// A standard full-size breadboard has 63 numbered columns.
export const COLUMNS = 63;

// Rows a to e sit above the center channel, rows f to j sit below it.
export const ROWS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j'];

// The four power rails: two along the top edge (T+ and T-),
// two along the bottom edge (B- and B+).
export const RAILS = ['T+', 'T-', 'B-', 'B+'];

// Each rail has 50 holes, laid out in 10 groups of 5.
export const RAIL_GROUPS = 10;
export const HOLES_PER_GROUP = 5;

// Positions are measured in "pitch" units. One pitch is 2.54 mm,
// the standard distance between two neighbouring holes.
// x grows from column 1 to column 63. z grows from the top edge to the bottom edge.
const ROW_Z: Record<string, number> = {
  a: 0, b: 1, c: 2, d: 3, e: 4,
  // the center channel is 3 pitches wide, so f starts at 7, not 5
  f: 7, g: 8, h: 9, i: 10, j: 11,
};

const RAIL_Z: Record<string, number> = {
  'T+': -3,
  'T-': -2,
  'B-': 13,
  'B+': 14,
};

export type Hole = {
  id: string; // for example "c12" or "T+7"
  kind: 'terminal' | 'rail';
  x: number;
  z: number;
  netId: string; // holes with the same netId are electrically connected
};

export type Breadboard = {
  holes: Hole[];
  holeById: Map<string, Hole>;
  holeByPosition: Map<string, Hole>;
  nets: Map<string, string[]>; // netId -> ids of every hole in that net
};

// Rail holes come in groups of 5 with a one-hole gap between groups.
// Hole 1 sits above column 3, hole 5 above column 7, hole 6 above column 9, and so on.
export function railHoleX(index: number): number {
  const group = Math.floor((index - 1) / HOLES_PER_GROUP);
  const positionInGroup = (index - 1) % HOLES_PER_GROUP;
  return 2 + group * (HOLES_PER_GROUP + 1) + positionInGroup;
}

function positionKey(x: number, z: number): string {
  return `${x},${z}`;
}

export function createBreadboard(): Breadboard {
  const holes: Hole[] = [];

  // 1. Terminal holes. Every column has two strips of 5 connected holes.
  for (let column = 1; column <= COLUMNS; column++) {
    for (const row of ROWS) {
      const isUpperHalf = ROW_Z[row] < 5;
      holes.push({
        id: `${row}${column}`,
        kind: 'terminal',
        x: column - 1,
        z: ROW_Z[row],
        netId: isUpperHalf ? `strip-${column}-top` : `strip-${column}-bottom`,
      });
    }
  }

  // 2. Rail holes. Every hole on one rail shares the same net.
  const holesPerRail = RAIL_GROUPS * HOLES_PER_GROUP;
  for (const rail of RAILS) {
    for (let index = 1; index <= holesPerRail; index++) {
      holes.push({
        id: `${rail}${index}`,
        kind: 'rail',
        x: railHoleX(index),
        z: RAIL_Z[rail],
        netId: `rail-${rail}`,
      });
    }
  }

  // 3. Lookup tables, so later code can find a hole or a net instantly.
  const holeById = new Map<string, Hole>();
  const holeByPosition = new Map<string, Hole>();
  const nets = new Map<string, string[]>();
  for (const hole of holes) {
    holeById.set(hole.id, hole);
    holeByPosition.set(positionKey(hole.x, hole.z), hole);
    const members = nets.get(hole.netId) ?? [];
    members.push(hole.id);
    nets.set(hole.netId, members);
  }

  return { holes, holeById, holeByPosition, nets };
}

// True when the board's metal clips connect hole a to hole b.
export function areConnected(board: Breadboard, a: string, b: string): boolean {
  const holeA = board.holeById.get(a);
  const holeB = board.holeById.get(b);
  if (!holeA || !holeB) return false;
  return holeA.netId === holeB.netId;
}

// Every hole that is connected to the given hole, including itself.
export function connectedHoles(board: Breadboard, holeId: string): string[] {
  const hole = board.holeById.get(holeId);
  if (!hole) return [];
  return board.nets.get(hole.netId) ?? [];
}

// The hole closest to a point on the board, or undefined if the point
// is not over a hole (for example over the center channel).
export function nearestHole(board: Breadboard, x: number, z: number): Hole | undefined {
  const hole = board.holeByPosition.get(positionKey(Math.round(x), Math.round(z)));
  if (!hole) return undefined;
  const distance = Math.hypot(hole.x - x, hole.z - z);
  return distance <= 0.5 ? hole : undefined;
}