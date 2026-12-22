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

// The two snap terminals of the battery, and the leads from them to the pins.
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

// The routes through a part, each in the direction that a positive current flows.
function partCurves(kind: ComponentKind, place: (points: Point[]) => Point[]): THREE.Curve<THREE.Vector3>[] {
  switch (kind) {
    case 'resistor':
      // up the first leg, through the body, down the second leg
      return [straightCurve(place([[0, -0.5, 0], [0, 1, 0], [4, 1, 0], [4, -0.5, 0]]))];
    case 'led':
      // up the anode, across inside the plastic, down the cathode
      return [straightCurve(place([[0, -0.5, 0], [0, 1.6, 0], [1, 1.6, 0], [1, -0.5, 0]]))];
    case 'battery':
      // out of the + terminal to the first pin, and from the second pin back to the - terminal
      return [smoothCurve(place(PLUS_LEAD)), smoothCurve(place([...MINUS_LEAD].reverse()))];
    case 'capacitor':
      // no current flows through a charged capacitor
      return [];
  }
}

// One route with the current through it.
export type Flow = {
  key: string;
  curve: THREE.Curve<THREE.Vector3>;
  length: number; // in pitches
  current: number; // amps; negative means against the direction of the curve
};

// Every route in the circuit that carries current.
export function circuitFlows(
  board: Breadboard,
  circuit: Circuit,
  parts: PartReading[],
  wires: Map<string, WireReading>,
): Flow[] {
  const flows: Flow[] = [];
  const add = (key: string, curve: THREE.Curve<THREE.Vector3>, current: number) => {
    flows.push({ key, curve, length: curve.getLength(), current });
  };

  for (const wire of circuit.wires) {
    const current = wires.get(wire.id)?.current ?? 0;
    const from = board.holeById.get(wire.from)!;
    const to = board.holeById.get(wire.to)!;
    add(wire.id, smoothCurve(wirePoints(from, to)), current);
  }

  const readingById = new Map(parts.map((p) => [p.id, p]));
  for (const component of circuit.components) {
    const current = readingById.get(component.id)?.current ?? 0;
    const hole = board.holeById.get(component.holeId)!;
    const place = (points: Point[]) => placePoints(points, hole.x, hole.z, component.rotation);
    partCurves(component.kind, place).forEach((curve, i) => add(`${component.id}-${i}`, curve, current));
  }
  return flows;
}