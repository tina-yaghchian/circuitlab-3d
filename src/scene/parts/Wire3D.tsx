// A jumper wire between two holes, drawn as an arc.
import { useMemo } from 'react';
import { wirePoints } from '../flowPaths';
import { Cable } from './shapes';

type Props = {
  from: { x: number; z: number };
  to: { x: number; z: number };
  color: string; // a CSS color, for example "#d12f2f"
  glow?: number; // 0 is off, 1 is full
};

export function Wire3D({ from, to, color, glow = 0 }: Props) {
  const points = useMemo(() => wirePoints(from, to), [from, to]);
  return <Cable color={color} glow={glow} points={points} />;
}