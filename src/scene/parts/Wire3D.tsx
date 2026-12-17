// A jumper wire between two holes, drawn as an arc.
import type { WireColor } from '../../model/circuit';
import { WIRE_HEX } from './palette';
import { Cable } from './shapes';

type Props = {
  from: { x: number; z: number };
  to: { x: number; z: number };
  color: WireColor;
};

export function Wire3D({ from, to, color }: Props) {
  // Longer wires arc higher, so they do not cut through parts.
  const length = Math.hypot(to.x - from.x, to.z - from.z);
  const height = Math.min(1.2 + length * 0.12, 5);
  const midX = (from.x + to.x) / 2;
  const midZ = (from.z + to.z) / 2;
  return (
    <Cable
      color={WIRE_HEX[color]}
      points={[
        [from.x, -0.5, from.z], // inside the first hole
        [from.x, 0.6, from.z], // straight up out of it
        [midX, height, midZ], // the top of the arc
        [to.x, 0.6, to.z], // straight down...
        [to.x, -0.5, to.z], // ...into the second hole
      ]}
    />
  );
}