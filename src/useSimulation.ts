// Connects the simulation to React. The simulation lives outside React's state, because
// it changes thousands of times per second. 30 times per second this hook takes a
// snapshot of it and hands that to the app.
import { useEffect, useRef, useState } from 'react';
import type { Circuit } from './model/circuit';
import type { Net } from './model/netlist';
import type { Snapshot } from './model/transient';
import { Transient } from './model/transient';

// The simulation is in exactly one of these three states.
export type SimMode = 'off' | 'running' | 'paused';

const SNAPSHOT_INTERVAL = 33; // milliseconds: about 30 per second
const LONGEST_FRAME = 0.1; // seconds

export function useSimulation(circuit: Circuit, nets: Net[], mode: SimMode, speed: number): Snapshot | null {
  const transient = useRef<Transient | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);

  useEffect(() => {
    if (mode === 'off') {
      // Reset: throw the simulation away. The next Run starts at 0 seconds, uncharged.
      transient.current = null;
      return;
    }

    transient.current ??= new Transient();
    const simulation = transient.current;
    simulation.setCircuit(circuit, nets, speed);
    setSnapshot(simulation.snapshot());
    if (mode === 'paused') return;

    let previous = performance.now();
    let lastSnapshot = previous;
    let request = 0;
    const tick = () => {
      const now = performance.now();
      // In a background tab the browser stops calling us. Do not try to catch up afterwards.
      simulation.advance(Math.min((now - previous) / 1000, LONGEST_FRAME));
      previous = now;
      if (now - lastSnapshot >= SNAPSHOT_INTERVAL) {
        lastSnapshot = now;
        setSnapshot(simulation.snapshot());
      }
      request = requestAnimationFrame(tick);
    };
    request = requestAnimationFrame(tick);
    // React calls this before the effect runs again: it stops the old loop.
    return () => cancelAnimationFrame(request);
  }, [circuit, nets, mode, speed]);

  // After a reset the last snapshot is still in the state, but nobody should see it.
  return mode === 'off' ? null : snapshot;
}