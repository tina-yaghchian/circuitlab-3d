// The 3D models of the parts that arrive in Milestone 5. The same rules as in
// PartModels.tsx: first leg at 0, 0, 0, pointing along +x, board surface at y = 0.
import { BATTERY_BODY } from '../../model/components';
import type { Point } from '../flowPaths';
import { BATTERY_MINUS, BATTERY_PLUS, MINUS_LEAD, PLUS_LEAD, smoothCurve } from '../flowPaths';
import { Cable, Mat, Rod } from './shapes';

const LEG = '#c8ccd2';
const LEG_RADIUS = 0.12;

// The bent legs that a resistor, an inductor and a diode have in common.
function AxialLegs() {
  return (
    <>
      <Rod from={[0, -0.5, 0]} to={[0, 1, 0]} radius={LEG_RADIUS} color={LEG} />
      <Rod from={[0, 1, 0]} to={[4, 1, 0]} radius={LEG_RADIUS} color={LEG} />
      <Rod from={[4, 1, 0]} to={[4, -0.5, 0]} radius={LEG_RADIUS} color={LEG} />
    </>
  );
}

// The copper wire of the coil: a helix around the x axis. Going around in y and z while
// moving along x gives a spiral.
const TURNS = 9;
const POINTS_PER_TURN = 12;
const COIL = smoothCurve(
  Array.from({ length: TURNS * POINTS_PER_TURN + 1 }, (_, i): Point => {
    const angle = (i / POINTS_PER_TURN) * Math.PI * 2;
    const x = 0.9 + (2.2 * i) / (TURNS * POINTS_PER_TURN);
    return [x, 1 + 0.55 * Math.cos(angle), 0.55 * Math.sin(angle)];
  }),
);

export function Inductor3D() {
  return (
    <group>
      <AxialLegs />
      {/* The dark ferrite core, with the copper wound around it */}
      <mesh position={[2, 1, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.45, 0.45, 2.6, 20]} />
        <Mat color="#2b2d31" roughness={0.8} />
      </mesh>
      <mesh castShadow>
        <tubeGeometry args={[COIL, 260, 0.11, 6, false]} />
        <Mat color="#c77a3a" roughness={0.35} metalness={0.6} />
      </mesh>
    </group>
  );
}

export function Diode3D() {
  return (
    <group>
      <AxialLegs />
      <mesh position={[2, 1, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.5, 0.5, 1.9, 20]} />
        <Mat color="#1c1d20" roughness={0.5} />
      </mesh>
      {/* The silver band marks the cathode, the end the current comes out of */}
      <mesh position={[2.6, 1, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.52, 0.52, 0.28, 20]} />
        <Mat color="#d5d8dd" roughness={0.4} />
      </mesh>
    </group>
  );
}

// A small black case with a round back and a flat front. Seen from the flat side the
// legs are emitter, base, collector.
export function Transistor3D() {
  return (
    <group>
      {[0, 1, 2].map((x) => (
        <Rod key={x} from={[x, -0.5, 0]} to={[x, 1.6, 0]} radius={LEG_RADIUS} color={LEG} />
      ))}
      {/* Half a cylinder: from a quarter turn to three quarters, so it bulges to the back */}
      <mesh position={[1, 2.7, 0.35]} castShadow>
        <cylinderGeometry args={[1.35, 1.35, 2.4, 24, 1, false, Math.PI / 2, Math.PI]} />
        <Mat color="#1c1d20" roughness={0.6} />
      </mesh>
      <mesh position={[1, 2.7, 0.35]}>
        <boxGeometry args={[2.7, 2.4, 0.06]} />
        <Mat color="#2a2c30" roughness={0.6} />
      </mesh>
    </group>
  );
}

// position 0: the slider is at leg a. position 1: at leg b.
export function Switch3D({ position }: { position: 0 | 1 }) {
  return (
    <group>
      {[0, 1, 2].map((x) => (
        <Rod key={x} from={[x, -0.5, 0]} to={[x, 0.4, 0]} radius={LEG_RADIUS} color={LEG} />
      ))}
      <mesh position={[1, 1.05, 0]} castShadow>
        <boxGeometry args={[3.4, 1.3, 1.5]} />
        <Mat color="#9aa0a8" roughness={0.35} metalness={0.6} />
      </mesh>
      {/* The slot, and the slider that sticks out of it */}
      <mesh position={[1, 1.71, 0]}>
        <boxGeometry args={[2.4, 0.04, 0.8]} />
        <Mat color="#141518" roughness={0.8} />
      </mesh>
      <mesh position={[position === 0 ? 0.4 : 1.6, 2.1, 0]} castShadow>
        <boxGeometry args={[1.1, 0.9, 0.7]} />
        <Mat color="#24262a" roughness={0.6} />
      </mesh>
    </group>
  );
}

// The picture on the screen of the AC source: two swings of a sine wave.
const SCREEN_WAVE = Array.from({ length: 33 }, (_, i): Point => {
  const x = -3.2 + (i / 32) * 6.4;
  return [x, 3.98, -14 - 1.8 * Math.sin((i / 32) * Math.PI * 4)];
});

// A bench signal generator. It takes the same space as the battery and has the same leads.
export function AcSource3D() {
  const { minDx, maxDx, minDz, maxDz } = BATTERY_BODY;
  const height = 6.9;
  return (
    <group>
      <mesh position={[0, -3 + height / 2, (minDz + maxDz) / 2]} castShadow receiveShadow>
        <boxGeometry args={[maxDx - minDx, height, maxDz - minDz]} />
        <Mat color="#3a4048" roughness={0.6} />
      </mesh>
      {/* The screen and two knobs on top */}
      <mesh position={[0, 3.92, -14]}>
        <boxGeometry args={[8, 0.06, 6]} />
        <Mat color="#0d1a1c" roughness={0.3} />
      </mesh>
      <Cable points={SCREEN_WAVE} color="#2bb3a6" radius={0.12} glow={1} />
      {[-2, 2].map((x) => (
        <mesh key={x} position={[x, 4.3, -7]} castShadow>
          <cylinderGeometry args={[1, 1.1, 0.8, 24]} />
          <Mat color="#c0c4ca" roughness={0.4} metalness={0.5} />
        </mesh>
      ))}
      {/* The two terminals and their leads */}
      <Rod from={[BATTERY_PLUS[0], BATTERY_PLUS[1], maxDz]} to={BATTERY_PLUS} radius={0.5} color="#d12f2f" metalness={0} />
      <Rod from={[BATTERY_MINUS[0], BATTERY_MINUS[1], maxDz]} to={BATTERY_MINUS} radius={0.5} color="#1d1f23" metalness={0} />
      <Cable color="#d12f2f" points={PLUS_LEAD} />
      <Cable color="#1d1f23" points={MINUS_LEAD} />
    </group>
  );
}