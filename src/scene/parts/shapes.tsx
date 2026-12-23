// Small building blocks shared by every 3D part.
import { useContext, useMemo } from 'react';
import * as THREE from 'three';
import type { Point } from '../flowPaths';
import { smoothCurve } from '../flowPaths';
import { TintContext } from './palette';

type MatProps = {
  color: string;
  roughness?: number;
  metalness?: number;
  opacity?: number;
  emissive?: string; // a color the material gives off itself, even in the dark
  emissiveIntensity?: number; // 0 gives off nothing
};

// A material that follows the tint: use it instead of <meshStandardMaterial>.
export function Mat({
  color,
  roughness = 0.6,
  metalness = 0,
  opacity = 1,
  emissive = '#000000',
  emissiveIntensity = 0,

}: MatProps) {
  
  const tint = useContext(TintContext);
  const isTransparent = tint !== null || opacity < 1;
  return (
    <meshStandardMaterial
      color={tint ?? color}
      roughness={roughness}
      metalness={tint ? 0 : metalness}
      transparent={isTransparent}
      opacity={tint ? 0.55 : opacity}
      emissive={emissive}
      emissiveIntensity={tint ? 0 : emissiveIntensity}
    />
  );
}

const UP = new THREE.Vector3(0, 1, 0);

type RodProps = {
  from: [number, number, number];
  to: [number, number, number];
  radius: number;
  color: string;
  metalness?: number;
};

// A thin cylinder from one point to another: legs, leads, terminals.
// A cylinder is built standing upright along y, so we move it to the midpoint
// and turn "up" towards the direction from -> to.
export function Rod({ from, to, radius, color, metalness = 0.8 }: RodProps) {
  const start = new THREE.Vector3(...from);
  const end = new THREE.Vector3(...to);
  const direction = end.clone().sub(start);
  const length = direction.length();
  const position = start.clone().add(end).multiplyScalar(0.5);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(UP, direction.normalize());

  return (
    <mesh position={position} quaternion={quaternion} castShadow>
      <cylinderGeometry args={[radius, radius, length, 10]} />
      <Mat color={color} roughness={0.35} metalness={metalness} />
    </mesh>
  );
}

type CableProps = {
  points: Point[];
  color: string;
  radius?: number;
  glow?: number; // 0 is off, 1 is full
};

// A flexible insulated wire that runs smoothly through a list of points.
// TubeGeometry wraps a tube around the curve. A glowing cable gives off light
// in its own color.
export function Cable({ points, color, radius = 0.22, glow = 0 }: CableProps) {
  
  // Keep the same curve until the points change. A new curve would make Three.js build
  // a new tube, and the color of a wire now changes 30 times per second.
  const curve = useMemo(() => smoothCurve(points), [points]);
  
  return (
    <mesh castShadow>
      <tubeGeometry args={[curve, 48, radius, 8, false]} />
      <Mat color={color} roughness={0.5} emissive={color} emissiveIntensity={glow * 0.6} />
    </mesh>
  );
}