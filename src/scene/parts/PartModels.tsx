// The 3D models of the parts, in pitch units. Every model is drawn with its
// first leg at 0, 0, 0 and points along +x, exactly like the pin offsets in
// components.ts. The board surface is at y = 0, so legs go down to y = -0.5,
// into the holes.
import * as THREE from 'three';
import { BATTERY_BODY, resistorBands } from '../../model/components';
import type { ComponentKind } from '../../model/components';
import { BATTERY_MINUS, BATTERY_PLUS, MINUS_LEAD, PLUS_LEAD } from '../flowPaths';
import { AcSource3D, Diode3D, Inductor3D, Switch3D, Transistor3D } from './MorePartModels';
import { BAND_HEX } from './palette';
import { Cable, Mat, Rod } from './shapes';

const LEG = '#c8ccd2';
const LEG_RADIUS = 0.12; // a 0.6 mm wire

const COLD_BODY = new THREE.Color('#d8c29d'); // the tan of a resistor's body
const HOT_BODY = new THREE.Color('#e0441a');

// heat is how hot the resistor looks: 0 is cold, 1 is at its limit of 0.25 W.
export function Resistor3D({ ohms, heat }: { ohms: number; heat: number }) {
  const bands = resistorBands(ohms);
  const bandX = [1.25, 1.6, 1.95, 2.7]; // the tolerance band sits apart from the others
  // Mix the two colors: all tan when cold, mostly red-orange at the limit.
  // clone() makes a copy, because lerp changes the color it is called on.
  const bodyColor = `#${COLD_BODY.clone().lerp(HOT_BODY, heat * 0.8).getHexString()}`;
  return (
    <group>
      {/* Legs: down into both holes, and across to the body */}
      <Rod from={[0, -0.5, 0]} to={[0, 1, 0]} radius={LEG_RADIUS} color={LEG} />
      <Rod from={[0, 1, 0]} to={[4, 1, 0]} radius={LEG_RADIUS} color={LEG} />
      <Rod from={[4, 1, 0]} to={[4, -0.5, 0]} radius={LEG_RADIUS} color={LEG} />

      {/* Body: a capsule lying along x, 2.5 pitches long */}
      <mesh position={[2, 1, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <capsuleGeometry args={[0.45, 1.6, 6, 16]} />
        <Mat color={bodyColor} roughness={0.7} emissive="#ff3a0a" emissiveIntensity={heat * 0.4} />
      </mesh>

      {/* Color bands: thin rings slightly wider than the body */}
      {bands.map((band, i) => (
        <mesh key={i} position={[bandX[i], 1, 0]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.47, 0.47, 0.18, 16]} />
          <Mat color={BAND_HEX[band]} roughness={0.6} />
        </mesh>
      ))}
    </group>
  );
}

// glow is how brightly the LED shines: 0 is off, 1 is full brightness (20 mA).
export function Led3D({ glow }: { glow: number }) {
  // A lit LED gives off its own red light. Even a dim LED is clearly on,
  // so the intensity starts at 0.3 rather than at 0.
  const emissiveIntensity = glow > 0 ? 0.3 + 0.7 * glow : 0;
  return (
    <group>
      <Rod from={[0, -0.5, 0]} to={[0, 1.2, 0]} radius={LEG_RADIUS} color={LEG} />
      <Rod from={[1, -0.5, 0]} to={[1, 1.2, 0]} radius={LEG_RADIUS} color={LEG} />

      {/* The rim at the bottom of a 5 mm LED */}
      <mesh position={[0.5, 1.35, 0]} castShadow>
        <cylinderGeometry args={[1.15, 1.15, 0.3, 24]} />
        <Mat color="#e0302a" roughness={0.2} opacity={0.85} emissive="#ff1500" emissiveIntensity={emissiveIntensity} />
      </mesh>
      {/* The body and its round top (the upper half of a sphere) */}
      <mesh position={[0.5, 2.55, 0]} castShadow>
        <cylinderGeometry args={[1, 1, 2.1, 24]} />
        <Mat color="#e0302a" roughness={0.2} opacity={0.85} emissive="#ff1500" emissiveIntensity={emissiveIntensity} />
      </mesh>
      <mesh position={[0.5, 3.6, 0]} castShadow>
        <sphereGeometry args={[1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
        <Mat color="#e0302a" roughness={0.2} opacity={0.85} emissive="#ff1500" emissiveIntensity={emissiveIntensity} />
      </mesh>
      {/* The light a lit LED throws on the board and the parts around it. The lamp is always
          there, at intensity 0 when the LED is off: adding or removing a lamp makes Three.js
          rebuild every material, which would stutter when an LED blinks. */}
      <pointLight position={[0.5, 5.2, 0]} color="#ff2a12" intensity={60 * glow} distance={14} />
    </group>
  );
}

const CAN_BOTTOM = 0.6;
const CAN_HEIGHT = 4.3;

// charge is how full the capacitor is: 0 is empty, 1 is charged to the full voltage.
export function Capacitor3D({ charge }: { charge: number }) {
  return (
    <group>
      <Rod from={[0, -0.5, 0]} to={[0, 0.6, 0]} radius={LEG_RADIUS} color={LEG} />
      <Rod from={[1, -0.5, 0]} to={[1, 0.6, 0]} radius={LEG_RADIUS} color={LEG} />

      {/* The can: 6.3 mm wide, 11 mm tall */}
      <mesh position={[0.5, 2.75, 0]} castShadow>
        <cylinderGeometry args={[1.25, 1.25, 4.3, 32]} />
        <Mat color="#1f3d6b" roughness={0.45} />
      </mesh>
      {/* The aluminium top */}
      <mesh position={[0.5, 4.91, 0]}>
        <cylinderGeometry args={[1.18, 1.18, 0.02, 32]} />
        <Mat color="#b9bec6" roughness={0.3} metalness={0.8} />
      </mesh>
      {/* The light stripe marks the - leg, which is on the +x side.
          thetaStart and thetaLength draw only a slice of the cylinder's side. */}
      <mesh position={[0.5, 2.75, 0]}>
        <cylinderGeometry args={[1.27, 1.27, 4.3, 16, 1, true, Math.PI / 2 - 0.5, 1]} />
        <Mat color="#c9ced6" roughness={0.5} />
      </mesh>

      {/* The charge: a glowing sleeve that rises around the can. Changing the scale of a
          cylinder of height 1 is cheaper than building a new one for every height. */}
      {charge > 0.005 && (
        <mesh position={[0.5, CAN_BOTTOM + (CAN_HEIGHT * charge) / 2, 0]} scale={[1, CAN_HEIGHT * charge, 1]}>
          <cylinderGeometry args={[1.32, 1.32, 1, 32, 1, true]} />
          <Mat color="#2bb3a6" opacity={0.6} emissive="#2bb3a6" emissiveIntensity={0.7} />
        </mesh>
      )}
    </group>
  );
}

// The battery lies flat on the desk (y = -3) beside the board, with its two
// snap terminals facing the board. Its size comes from BATTERY_BODY.
export function Battery3D() {
  const { minDx, maxDx, minDz, maxDz } = BATTERY_BODY;
  const width = maxDx - minDx;
  const capLength = 2;
  const caseLength = maxDz - minDz - capLength;
  const height = 6.9;
  const centerY = -3 + height / 2;

  return (
    <group>
      {/* The case */}
      <mesh position={[0, centerY, minDz + caseLength / 2]} castShadow receiveShadow>
        <boxGeometry args={[width, height, caseLength]} />
        <Mat color="#26292e" roughness={0.55} />
      </mesh>
      {/* The metal end with the terminals */}
      <mesh position={[0, centerY, maxDz - capLength / 2]} castShadow>
        <boxGeometry args={[width, height, capLength]} />
        <Mat color="#9aa0a8" roughness={0.35} metalness={0.7} />
      </mesh>
      {/* The two snap terminals */}
      <Rod from={[BATTERY_PLUS[0], BATTERY_PLUS[1], maxDz]} to={BATTERY_PLUS} radius={0.45} color="#c0c4ca" />
      <Rod from={[BATTERY_MINUS[0], BATTERY_MINUS[1], maxDz]} to={BATTERY_MINUS} radius={0.6} color="#c0c4ca" />

      {/* The leads: red from + to the first pin, black from - to the second pin */}
      <Cable color="#d12f2f" points={PLUS_LEAD} />
      <Cable color="#1d1f23" points={MINUS_LEAD} />
    </group>
  );
}

type PartModelProps = {
  kind: ComponentKind;
  value: number | null;
  glow?: number; // only used by the LED
  heat?: number; // only used by the resistor
  charge?: number; // only used by the capacitor
};

// Picks the right model for a part.
export function PartModel({ kind, value, glow = 0, heat = 0, charge = 0 }: PartModelProps) {
  switch (kind) {
    case 'resistor':
      return <Resistor3D ohms={value ?? 220} heat={heat} />;
    case 'led':
      return <Led3D glow={glow} />;
    case 'capacitor':
      return <Capacitor3D charge={charge} />;
    case 'inductor':
      return <Inductor3D />;
    case 'diode':
      return <Diode3D />;
    case 'transistor':
      return <Transistor3D />;
    case 'switch':
      return <Switch3D position={value === 1 ? 1 : 0} />;
    case 'battery':
      return <Battery3D />;
    case 'acSource':
      return <AcSource3D />;
  }
}