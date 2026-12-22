// Dots that move along every wire and leg that carries current. Their direction is
// the direction of conventional current (from + to -) and their speed follows the
// calculated current. They show a quantity: they are not a picture of electrons.
import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { flowSpeed } from '../model/effects';
import { BOARD } from './boardSize';
import type { Flow } from './flowPaths';

const DOT_SPACING = 2.5; // pitches between two dots
const DOT_RADIUS = 0.32; // a little wider than a wire, so a dot looks like a bead on it

type Props = {
  flows: Flow[];
  moving: boolean; // false while the simulation is paused
};

export function CurrentFlow({ flows, moving }: Props) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  // How far the dots of each route have moved, in pitches. A ref, not state:
  // it changes 60 times per second and must not re-render anything.
  const travelled = useRef(new Map<string, number>());

  // Which routes carry current, how fast, and how many dots fit on them.
  const lanes = useMemo(
    () =>
      flows
        .map((flow) => ({
          ...flow,
          speed: flowSpeed(flow.current),
          dots: Math.max(1, Math.round(flow.length / DOT_SPACING)),
        }))
        .filter((lane) => lane.speed !== 0),
    [flows],
  );
  const dotCount = lanes.reduce((sum, lane) => sum + lane.dots, 0);

  // Runs before every frame. delta is the time since the previous one, in seconds.
  useFrame((_, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    const point = new THREE.Vector3();
    let dot = 0;
    for (const lane of lanes) {
      let distance = travelled.current.get(lane.key) ?? 0;
      if (moving) distance += lane.speed * delta;
      travelled.current.set(lane.key, distance);

      for (let i = 0; i < lane.dots; i++) {
        // The place on the route from 0 (start) to 1 (end). A dot that runs off one
        // end comes back at the other.
        const place = THREE.MathUtils.euclideanModulo(distance / lane.length + i / lane.dots, 1);
        lane.curve.getPointAt(place, point);
        matrix.setPosition(point);
        mesh.setMatrixAt(dot, matrix);
        dot++;
      }
    }
    mesh.instanceMatrix.needsUpdate = true;
  });

  if (dotCount === 0) return null;
  return (
    <group position={[-BOARD.centerX, 0, -BOARD.centerZ]}>
      {/* The key makes React build a new mesh when the number of dots changes:
          an InstancedMesh cannot grow. */}
      <instancedMesh key={dotCount} ref={meshRef} args={[undefined, undefined, dotCount]} frustumCulled={false}>
        <sphereGeometry args={[DOT_RADIUS, 12, 8]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
    </group>
  );
}