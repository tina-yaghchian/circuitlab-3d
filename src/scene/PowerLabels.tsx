// A small label at every part that turns electricity into heat or light. It says how much power it uses.
// Html from drei puts a normal HTML element at a position in the 3D scene.
import { Html } from '@react-three/drei';
import type { Breadboard } from '../model/breadboard';
import type { Circuit } from '../model/circuit';
import type { ComponentKind } from '../model/components';
import { rotateOffset } from '../model/components';
import type { PartReading } from '../model/simulate';
import { formatReading, RESISTOR_MAX_POWER } from '../model/simulate';
import { BOARD } from './boardSize';

// Where the label floats. dx is the middle of the part, measured from its first leg.
// front moves the label towards the front of the board, so a resistor's label sits in
// front of its body and not on top of it. Batteries and AC sources deliver power, and
// capacitors and inductors only store it, so they have no label.
const LABEL_SPOT: Partial<Record<ComponentKind, { dx: number; y: number; front: number }>> = {
  resistor: { dx: 2, y: 1, front: 2 },
  led: { dx: 0.5, y: 6.5, front: 0 },
  diode: { dx: 2, y: 1, front: 2 },
  transistor: { dx: 1, y: 5.5, front: 0 },
};

type Props = {
  board: Breadboard;
  circuit: Circuit;
  parts: PartReading[];
};

export function PowerLabels({ board, circuit, parts }: Props) {
  const readingById = new Map(parts.map((p) => [p.id, p]));
  return (
    <group position={[-BOARD.centerX, 0, -BOARD.centerZ]}>
      {circuit.components.map((component) => {
        const spot = LABEL_SPOT[component.kind];
        const power = readingById.get(component.id)?.power;
        if (!spot || !power || power < 1e-6) return null;
        const hole = board.holeById.get(component.holeId)!;
        const offset = rotateOffset(spot.dx, 0, component.rotation);
        const tooHot = component.kind === 'resistor' && power > RESISTOR_MAX_POWER;
        return (
          <Html
            key={component.id}
            position={[hole.x + offset.dx, spot.y, hole.z + offset.dz + spot.front]}
            center
            zIndexRange={[10, 0]}
            style={{ pointerEvents: 'none' }}
          >
            <div className={tooHot ? 'power-label hot' : 'power-label'}>{formatReading(power, 'W')}</div>
          </Html>
        );
      })}
    </group>
  );
}