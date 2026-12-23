// The routes that current takes through wires and parts, as curves in board units.
// The 3D models of the wires and the battery leads use the same points, so the
// moving dots always sit exactly on the wire you see.
import * as THREE from 'three';
import type { Breadboard } from '../model/breadboard';
import type { Circuit } from '../model/circuit';
import type { ComponentKind, Rotation } from '../model/components';
import { BATTERY_BODY, rotateOffset } from '../model/components';
import type { PartReading } from '../model/simulate';
import type { WireReading } from '../model/wireReadings';

export type Point = [number, number, number];

// A jumper wire from one hole to another, as an arc.
export function wirePoints(from: { x: number; z: number }, to: { x: number; z: number }): Point[] {
  // Longer wires arc higher, so they do not cut through parts.
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const height = Math.min(1.2 + length * 0.12, 5);
  return [
    [from.x, -0.5, from.z], // inside the first hole
    [from.x, 0.6, from.z], // straight up out of it
    [(from.x + to.x) / 2, height, (from.z + to.z) / 2], // the top of the arc
    [to.x, 0.6, to.z], // straight down...
    [to.x, -0.5, to.z], // ...into the second hole
  ];
}

// The two terminals of a battery or AC source, and the leads from them to the pins.
export const BATTERY_PLUS: Point = [-1.3, 1.6, BATTERY_BODY.maxDz + 0.8];
export const BATTERY_MINUS: Point = [1.3, 1.6, BATTERY_BODY.maxDz + 0.8];
export const PLUS_LEAD: Point[] = [BATTERY_PLUS, [BATTERY_PLUS[0] * 0.5, 2.2, -1.2], [0, 1.4, 0], [0, -0.5, 0]];
export const MINUS_LEAD: Point[] = [BATTERY_MINUS, [BATTERY_MINUS[0] * 0.5, 2.6, -0.6], [0, 1.6, 1], [0, -0.5, 1]];

// A smooth curve through the points: the shape of a flexible wire.
export function smoothCurve(points: Point[]): THREE.Curve<THREE.Vector3> {
  return new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
}

// Straight lines from point to point: the shape of a bent metal leg.
function straightCurve(points: Point[]): THREE.Curve<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>();
  for (let i = 1; i < points.length; i++) {
    path.add(new THREE.LineCurve3(new THREE.Vector3(...points[i - 1]), new THREE.Vector3(...points[i])));
  }
  return path;
}

// Moves points from a part's own coordinates to where the part stands on the board.
function placePoints(points: Point[], x: number, z: number, rotation: Rotation): Point[] {
  return points.map(([px, py, pz]) => {
    const offset = rotateOffset(px, pz, rotation);
    return [x + offset.dx, py, z + offset.dz];
  });
}

// The routes through a part. Each one starts at a leg, given by its number, and runs
// into the part: the direction of a positive leg current.
type PartRoute = { leg: number; curve: THREE.Curve<THREE.Vector3> };

function partRoutes(kind: ComponentKind, place: (points: Point[]) => Point[]): PartRoute[] {
  const straight = (leg: number, points: Point[]) => ({ leg, curve: straightCurve(place(points)) });
  const upLeg = (leg: number, height: number) => straight(leg, [[leg, -0.5, 0], [leg, height, 0]]);
  switch (kind) {
    case 'resistor':
    case 'inductor':
    case 'diode':
      // up the first leg, through the body, down the second leg
      return [straight(0, [[0, -0.5, 0], [0, 1, 0], [4, 1, 0], [4, -0.5, 0]])];
    case 'led':
      // up the anode, across inside the plastic, down the cathode
      return [straight(0, [[0, -0.5, 0], [0, 1.6, 0], [1, 1.6, 0], [1, -0.5, 0]])];
    case 'capacitor':
      // Nothing crosses the gap between the plates: what enters one leg fills one
      // plate, while the same amount leaves the other plate through the other leg.
      return [upLeg(0, 0.6), upLeg(1, 0.6)];
    case 'transistor':
      return [upLeg(0, 1.6), upLeg(1, 1.6), upLeg(2, 1.6)];
    case 'switch':
      return [upLeg(0, 0.4), upLeg(1, 0.4), upLeg(2, 0.4)];
    case 'battery':
    case 'acSource':
      // from each pin along its lead to the terminal
      return [PLUS_LEAD, MINUS_LEAD].map((lead, leg) => ({ leg, curve: smoothCurve(place([...lead].reverse())) }));
  }
}

// A route on the board. It only depends on where things are, not on the current.
export type Route = {
  key: string;
  itemId: string; // the wire or part it belongs to
  leg: number | null; // for a part: which leg current this route shows
  curve: THREE.Curve<THREE.Vector3>;
  length: number; // in pitches
};

export function circuitRoutes(board: Breadboard, circuit: Circuit): Route[] {
  const wires = circuit.wires.map((wire) => {
    const curve = smoothCurve(wirePoints(board.holeById.get(wire.from)!, board.holeById.get(wire.to)!));
    return { key: wire.id, itemId: wire.id, leg: null, curve, length: curve.getLength() };
  });
  const parts = circuit.components.flatMap(({ id, kind, holeId, rotation }) => {
    const hole = board.holeById.get(holeId)!;
    const place = (points: Point[]) => placePoints(points, hole.x, hole.z, rotation);
    return partRoutes(kind, place).map(({ leg, curve }) => ({
      key: `${id}-${leg}`,
      itemId: id,
      leg,
      curve,
      length: curve.getLength(),
    }));
  });
  return [...wires, ...parts];
}

// A route with the current through it.
export type Flow = Route & {
  current: number; // amps; negative means against the direction of the curve
};

export function circuitFlows(routes: Route[], parts: PartReading[], wires: Map<string, WireReading>): Flow[] {
  const partById = new Map(parts.map((p) => [p.id, p]));
  return routes.map((route) => {
    const current =
      route.leg === null ? wires.get(route.itemId)?.current : partById.get(route.itemId)?.legCurrents[route.leg];
    return { ...route, current: current ?? 0 };
  });
}