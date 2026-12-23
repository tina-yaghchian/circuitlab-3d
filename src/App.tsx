import { useCallback, useEffect, useMemo, useState } from 'react';
import { createBreadboard, nearestHole } from './model/breadboard';
import type { Circuit, PlacedComponent, Wire, WireColor } from './model/circuit';
import {
  addComponent,
  addWire,
  canPlace,
  EMPTY_CIRCUIT,
  moveComponent,
  nextRotation,
  occupiedHoles,
  removeItem,
  rotateComponent,
  setComponentFrequency,
  setComponentValue,
  setWireColor,
  toggleSwitch,
} from './model/circuit';
import type { ComponentKind, Rotation } from './model/components';
import { COMPONENT_DEFS, rotateOffset } from './model/components';
import { chargeLevel, heatLevel, voltageFraction, voltageRange, wireGlow } from './model/effects';
import { buildNetlist, connectedHolesInCircuit } from './model/netlist';
import { formatReading, LED_MAX_CURRENT } from './model/simulate';
import { SPEEDS } from './model/transient';
import { shortCircuitWires, wireReadings } from './model/wireReadings';
import { Breadboard3D } from './scene/Breadboard3D';
import type { GhostPart, GhostWire, WireLook } from './scene/CircuitLayer';
import { CircuitLayer } from './scene/CircuitLayer';
import { CurrentFlow } from './scene/CurrentFlow';
import { circuitFlows, circuitRoutes } from './scene/flowPaths';
import { WIRE_HEX } from './scene/parts/palette';
import type { Cell } from './scene/PointerPlane';
import { PointerPlane } from './scene/PointerPlane';
import { PowerLabels } from './scene/PowerLabels';
import { NO_VOLTAGE, SHORT_CIRCUIT, voltageColor } from './scene/voltageColor';
import { Workspace } from './scene/Workspace';
import { NetlistPanel } from './ui/NetlistPanel';
import type { Channels } from './ui/Oscilloscope';
import { Oscilloscope } from './ui/Oscilloscope';
import { PartsPanel } from './ui/PartsPanel';
import { SelectionPanel } from './ui/SelectionPanel';
import { SimulationPanel } from './ui/SimulationPanel';
import type { ViewOptions } from './ui/ViewPanel';
import { ViewPanel } from './ui/ViewPanel';
import type { SimMode } from './useSimulation';
import { useSimulation } from './useSimulation';

const STATUS: Record<SimMode, string> = {
  off: 'Simulation off',
  running: 'Running',
  paused: 'Paused',
};

// 1 becomes "Real time", 0.01 becomes "100x slower".
function speedLabel(speed: number): string {
  return speed === 1 ? 'Real time' : `${Math.round(1 / speed)}x slower`;
}

// A part that is being dragged: either a new one from the parts panel (movingId null)
// or one that is already on the board (movingId is its id).
// offsetX and offsetZ are the distance from the pointer to the part's first leg,
// so a part does not jump when you grab it by its middle.
type Drag = {
  kind: ComponentKind;
  value: number | null;
  rotation: Rotation;
  movingId: string | null;
  offsetX: number;
  offsetZ: number;
};

export default function App() {
  const board = useMemo(() => createBreadboard(), []);
  const [circuit, setCircuit] = useState<Circuit>(EMPTY_CIRCUIT);
  const [pointer, setPointer] = useState<Cell | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [wireMode, setWireMode] = useState(false);
  const [wireStart, setWireStart] = useState<string | null>(null);
  const [newWireColor, setNewWireColor] = useState<WireColor>('red');
  const [mode, setMode] = useState<SimMode>('off');
  const [view, setView] = useState<ViewOptions>({ currentFlow: true, voltageColors: true, powerLabels: true });
  const [speed, setSpeed] = useState(1);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [channels, setChannels] = useState<Channels>(['', '']);

  // Values worked out from the state. useMemo recalculates the slower ones
  // only when their inputs change.
  const hoveredHoleId = pointer ? (nearestHole(board, pointer.x, pointer.z)?.id ?? null) : null;
  const nets = useMemo(() => buildNetlist(board, circuit), [board, circuit]);
  const connected = useMemo(
    () => (hoveredHoleId ? connectedHolesInCircuit(board, circuit, hoveredHoleId) : []),
    [board, circuit, hoveredHoleId],
  );
  const hovered = hoveredHoleId ? board.holeById.get(hoveredHoleId) : undefined;


  // The simulation: about 30 snapshots per second. The panels show the exact readings
  // (simulation), the 3D picture shows the average since the last snapshot.
  const snapshot = useSimulation(circuit, nets, mode, speed);
  const simulation = snapshot?.result ?? null;
  const average = snapshot?.average ?? null;

  // How brightly each lit LED shines: its current compared with the 20 mA it is made for.
  const ledGlow = useMemo(() => {
    const glow = new Map<string, number>();
    for (const { id, kind, current } of average?.parts ?? []) {
      if (kind === 'led' && current && current > 1e-6) glow.set(id, Math.min(current / LED_MAX_CURRENT, 1));
    }
    return glow;
  }, [average]);

  // How hot each resistor looks: its power compared with the 0.25 W it can take.
  const resistorHeat = useMemo(() => {
    const heat = new Map<string, number>();
    for (const { id, kind, power } of average?.parts ?? []) {
      if (kind === 'resistor' && power) heat.set(id, heatLevel(power));
    }
    return heat;
  }, [average]);

  // The voltage and current of every wire, and the two ends of the voltage color scale.
  const wires = useMemo(
    () => (average ? wireReadings(board, circuit, nets, average.netVoltages, average.parts) : null),
    [board, circuit, nets, average],
  );
  const range = useMemo(
    () => (average ? voltageRange(average.netVoltages, circuit.components) : null),
    [average, circuit],
  );

  // How full each capacitor looks.
  const capacitorCharge = useMemo(() => {
    const charge = new Map<string, number>();
    for (const { id, kind, voltage } of average?.parts ?? []) {
      if (kind === 'capacitor' && voltage && range) charge.set(id, chargeLevel(voltage, range));
    }
    return charge;
  }, [average, range]);

  // The color and glow of every wire while the power is on.
  const wireLooks = useMemo(() => {
    const looks = new Map<string, WireLook>();
    if (simulation && !simulation.ok && simulation.shortedBattery) {
      for (const id of shortCircuitWires(board, circuit, simulation.shortedBattery)) {
        looks.set(id, { color: SHORT_CIRCUIT, glow: 1 });
      }
    }
    if (wires && range) {
      for (const wire of circuit.wires) {
        const { voltage, current } = wires.get(wire.id)!;
        let color: string = WIRE_HEX[wire.color];
        if (view.voltageColors) {
          color = voltage === null ? NO_VOLTAGE : voltageColor(voltageFraction(voltage, range));
        }
        looks.set(wire.id, { color, glow: wireGlow(current) });
      }
    }
    return looks;
  }, [board, circuit, simulation, wires, range, view.voltageColors]);

  // The routes that the moving dots follow. Measuring the curves is slow, so that only
  // happens when the circuit changes. The currents are filled in for every snapshot.
  const routes = useMemo(() => circuitRoutes(board, circuit), [board, circuit]);
  const flows = useMemo(
    () => (average && wires ? circuitFlows(routes, average.parts, wires) : []),
    [routes, average, wires],
  );

  // Where would the dragged part's first leg go, with the pointer at this cell?
  const dropTarget = (cell: Cell | null) => {
    if (!drag || !cell) return null;
    return { x: cell.x + drag.offsetX, z: cell.z + drag.offsetZ };
  };

  // The green or red preview of the dragged part.
  let ghostPart: GhostPart | null = null;
  const target = dropTarget(pointer);
  if (drag && target) {
    const firstHole = nearestHole(board, target.x, target.z);
    const valid =
      firstHole !== undefined &&
      canPlace(board, circuit, drag.kind, firstHole.id, drag.rotation, drag.movingId ?? undefined);
    ghostPart = { kind: drag.kind, value: drag.value, rotation: drag.rotation, x: target.x, z: target.z, valid };
  }

  // The preview of the wire being drawn, from its first hole to the hovered hole.
  let ghostWire: GhostWire | null = null;
  const startHole = wireStart ? board.holeById.get(wireStart) : undefined;
  if (startHole && hovered) {
    const valid = hovered.id !== startHole.id && !occupiedHoles(board, circuit).has(hovered.id);
    ghostWire = { from: startHole, to: hovered, color: newWireColor, valid };
  }

  // --- Following the pointer ---

  // Only store a new cell when the pointer moves to a different cell. Returning the
  // previous value tells React nothing changed, so it skips re-rendering.
  const handlePointerMove = (cell: Cell | null) => {
    setPointer((previous) => {
      if (previous && cell && previous.x === cell.x && previous.z === cell.z) return previous;
      return cell;
    });
  };

  // --- Starting a drag ---

  const startNewPart = (kind: ComponentKind) => {
    setWireMode(false);
    setWireStart(null);
    setDrag({ kind, value: COMPONENT_DEFS[kind].defaultValue, rotation: 0, movingId: null, offsetX: 0, offsetZ: 0 });
  };

  // useCallback keeps the same function between renders, so the memo() parts in
  // CircuitLayer do not re-render on every pointer move. It only changes when wireMode changes.
  const handlePressComponent = useCallback(
    (component: PlacedComponent, grabX: number, grabZ: number) => {
      if (wireMode) return;
      const first = board.holeById.get(component.holeId)!;
      setSelectedId(component.id);
      setDrag({
        kind: component.kind,
        value: component.value,
        rotation: component.rotation,
        movingId: component.id,
        offsetX: first.x - grabX,
        offsetZ: first.z - grabZ,
      });
    },
    [board, wireMode],
  );

  const handlePressWire = useCallback(
    (wire: Wire) => {
      if (!wireMode) setSelectedId(wire.id);
    },
    [wireMode],
  );

  // --- Finishing a drag: the pointer is released over the board ---

  const handleRelease = (cell: Cell) => {
    if (!drag) return;
    const spot = dropTarget(cell);
    const firstHole = spot ? nearestHole(board, spot.x, spot.z) : undefined;
    if (firstHole) {
      if (drag.movingId) {
        setCircuit(moveComponent(board, circuit, drag.movingId, firstHole.id, drag.rotation));
      } else {
        const next = addComponent(board, circuit, drag.kind, firstHole.id, drag.rotation);
        setCircuit(next);
        // addComponent returns the same circuit when the spot is not allowed
        if (next !== circuit) setSelectedId(next.components[next.components.length - 1].id);
      }
    }
    setDrag(null);
  };

  // A release anywhere else (over a panel, or off the board) cancels the drag.
  useEffect(() => {
    const cancel = () => setDrag(null);
    window.addEventListener('pointerup', cancel);
    return () => window.removeEventListener('pointerup', cancel);
  }, []);

  // --- Clicking the board or the desk ---
  // In wire mode a click picks the first hole, then the second, even if a part
  // stands in front of the hole. Otherwise a click on empty space clears the selection.

  const handleClick = (cell: Cell, nothingInFront: boolean) => {
    if (!wireMode) {
      if (nothingInFront) setSelectedId(null);
      return;
    }
    const holeId = nearestHole(board, cell.x, cell.z)?.id;
    if (!holeId) return;
    if (!wireStart) {
      if (!occupiedHoles(board, circuit).has(holeId)) setWireStart(holeId);
      return;
    }
    const next = addWire(board, circuit, wireStart, holeId, newWireColor);
    if (next !== circuit) {
      setCircuit(next);
      setWireStart(null);
    }
  };

  const toggleWireMode = () => {
    setWireMode(!wireMode);
    setWireStart(null);
    setSelectedId(null);
  };

  // --- Changing the selected item ---

  const rotateSelected = () => {
    if (selectedId) setCircuit(rotateComponent(board, circuit, selectedId));
  };

  const flipSelected = () => {
    if (selectedId) setCircuit(toggleSwitch(circuit, selectedId));
  };

  const deleteSelected = () => {
    if (!selectedId) return;
    setCircuit(removeItem(circuit, selectedId));
    setSelectedId(null);
  };

  // --- Keyboard shortcuts ---

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      // Typing in a dropdown should not rotate or delete anything.
      if (event.target instanceof HTMLSelectElement) return;

      if (event.key === 'r' || event.key === 'R') {
        if (drag) {
          // Turn the dragged part around the pointer: the offset turns with it.
          const offset = rotateOffset(drag.offsetX, drag.offsetZ, 1);
          setDrag({ ...drag, rotation: nextRotation(drag.rotation), offsetX: offset.dx, offsetZ: offset.dz });
        } else {
          rotateSelected();
        }
      } else if (event.key === 's' || event.key === 'S') {
        // Cmd + S is the browser's save shortcut, not ours
        if (!event.metaKey && !event.ctrlKey) flipSelected();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        deleteSelected();
      } else if (event.key === 'Escape') {
        setDrag(null);
        if (wireStart) setWireStart(null);
        else if (wireMode) setWireMode(false);
        else setSelectedId(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  return (
    <div className="app">
      <header className="toolbar">
        <h1>CircuitLab 3D</h1>
        <span className="subtitle">
          {circuit.components.length} parts, {circuit.wires.length} wires
        </span>
                <div className="sim-controls">
             <span className={mode === 'running' ? 'sim-status on' : 'sim-status'}>
            {STATUS[mode]}
            {snapshot && `, ${formatReading(snapshot.time, 's')}`}
          </span>
          <select aria-label="Speed" value={speed} onChange={(event) => setSpeed(Number(event.target.value))}>
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {speedLabel(s)}
              </option>
            ))}
          </select>
          <button type="button" className="run" onClick={() => setMode('running')} disabled={mode === 'running'}>
            {mode === 'paused' ? 'Resume' : 'Run'}
          </button>
          <button type="button" onClick={() => setMode('paused')} disabled={mode !== 'running'}>
            Pause
          </button>
          <button type="button" onClick={() => setMode('off')} disabled={mode === 'off'}>
            Reset
          </button>
                    <button
            type="button"
            className={scopeOpen ? 'active' : undefined}
            aria-pressed={scopeOpen}
            onClick={() => setScopeOpen(!scopeOpen)}
          >
            Oscilloscope
          </button>
        </div>
      </header>

      <PartsPanel
        wireMode={wireMode}
        wireColor={newWireColor}
        onStartDrag={startNewPart}
        onToggleWireMode={toggleWireMode}
        onWireColorChange={setNewWireColor}
      />

      <main className={drag ? 'viewport dragging' : 'viewport'}>
        <Workspace cameraEnabled={drag === null}>
          <Breadboard3D board={board} hoveredHoleId={hoveredHoleId} connectedHoleIds={connected} />
          <PointerPlane onMove={handlePointerMove} onRelease={handleRelease} onClick={handleClick} />
          <CircuitLayer
            board={board}
            circuit={circuit}
            selectedId={selectedId}
            ghostPart={ghostPart}
            ghostWire={ghostWire}
            ledGlow={ledGlow}
            resistorHeat={resistorHeat}
            capacitorCharge={capacitorCharge}
            wireLooks={wireLooks}
            onPressComponent={handlePressComponent}
            onPressWire={handlePressWire}
          />
          {view.currentFlow && <CurrentFlow flows={flows} moving={mode === 'running'} />}
          {view.powerLabels && average && (
            <PowerLabels board={board} circuit={circuit} parts={average.parts} />
          )}
        </Workspace>
      </main>

      {scopeOpen && (
        <Oscilloscope
          components={circuit.components}
          snapshot={snapshot}
          channels={channels}
          onChange={setChannels}
        />
      )}

      <aside className="panel">
        <SelectionPanel
          board={board}
          circuit={circuit}
          selectedId={selectedId}
          wireReading={selectedId ? wires?.get(selectedId) : undefined}
          onRotate={rotateSelected}
          onDelete={deleteSelected}
          onValueChange={(value) => selectedId && setCircuit(setComponentValue(circuit, selectedId, value))}
          onFrequencyChange={(f) => selectedId && setCircuit(setComponentFrequency(circuit, selectedId, f))}
          onFlipSwitch={flipSelected}
          onWireColorChange={(color) => selectedId && setCircuit(setWireColor(circuit, selectedId, color))}
        />

        <SimulationPanel result={simulation} selectedId={selectedId} />

        <ViewPanel view={view} onChange={setView} range={range} />
        

        <NetlistPanel nets={nets} voltages={simulation?.ok ? simulation.netVoltages : undefined} />

        <section>
          <h2>Hole</h2>
          {hovered ? (
            <dl>
              <dt>Hole</dt>
              <dd>{hovered.id}</dd>
              <dt>Breadboard net</dt>
              <dd>{hovered.netId}</dd>
              <dt>Connected holes, including wires ({connected.length})</dt>
              <dd className="hole-list">
                {connected.map((id) => (
                  <span key={id}>{id}</span>
                ))}
              </dd>
            </dl>
          ) : (
            <p className="hint">Point at a hole to see which holes it is connected to.</p>
          )}
        </section>

        <section>
          <h2>Controls</h2>
          <ul className="controls">
            <li>Rotate view: click and drag</li>
            <li>Zoom: scroll, or pinch on a trackpad</li>
            <li>Pan: hold Shift and drag, or right-drag with a mouse</li>
            <li>R: rotate the dragged or selected part</li>
            <li>S: flip the selected switch</li>
            <li>Delete or Backspace: delete the selection</li>
            <li>Esc: cancel</li>
          </ul>
        </section>
      </aside>
    </div>
  );
}