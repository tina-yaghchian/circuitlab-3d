// Draws everything the user has put on the board: parts, wires, the selection,
// and the green or red preview while placing a part or drawing a wire.
import { memo } from 'react';
import type { ReactNode } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Breadboard } from '../model/breadboard';
import type { Circuit, PlacedComponent, Wire, WireColor } from '../model/circuit';
import { componentHoles } from '../model/circuit';
import type { ComponentKind, Rotation } from '../model/components';
import { BOARD } from './boardSize';
import { PartModel } from './parts/PartModels';
import { TintContext, WIRE_HEX } from './parts/palette';
import { Wire3D } from './parts/Wire3D';

// The flat surface of the board, y = 0, as a mathematical plane.
const BOARD_SURFACE = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

const VALID = '#3ccf7a';
const INVALID = '#e5484d';
const SELECTED = '#2bb3a6';

// What the preview should show while a part is being dragged.
export type GhostPart = {
  kind: ComponentKind;
  value: number | null;
  x: number; // where the first leg would go
  z: number;
  rotation: Rotation;
  valid: boolean;
};

// What the preview should show while a wire is being drawn.
export type GhostWire = {
  from: { x: number; z: number };
  to: { x: number; z: number };
  color: WireColor;
  valid: boolean;
};

// How a wire looks while the simulation runs.
export type WireLook = { color: string; glow: number };

type Props = {
  board: Breadboard;
  circuit: Circuit;
  selectedId: string | null;
  ghostPart: GhostPart | null;
  ghostWire: GhostWire | null;
  ledGlow: Map<string, number>; // LED id -> brightness from 0 to 1, for the LEDs that are lit
  resistorHeat: Map<string, number>; // resistor id -> heat from 0 to 1
  capacitorCharge: Map<string, number>; // capacitor id -> how full it is, from 0 to 1
  wireLooks: Map<string, WireLook>; // wire id -> its look; a wire that is not in the map keeps its own color
  onPressComponent: (component: PlacedComponent, grabX: number, grabZ: number) => void;
  onPressWire: (wire: Wire) => void;
};

// Places a model at a board position and turns it. A positive rotation turns
// clockwise seen from above, which in Three.js is a negative angle around y.
function Placed({ x, z, rotation, children }: { x: number; z: number; rotation: Rotation; children: ReactNode }) {
  return (
    <group position={[x, 0, z]} rotation={[0, (-rotation * Math.PI) / 2, 0]}>
      {children}
    </group>
  );
}

// memo: React skips re-drawing a part whose props did not change. Without it,
// every time the pointer moves to a new grid cell (which re-renders App), every
// part and wire would be rebuilt.
const ComponentView = memo(function ComponentView({
  component,
  board,
  glow,
  heat,
  charge,
  onPress,
}: {
  component: PlacedComponent;
  board: Breadboard;
  glow: number;
  heat: number;
  charge: number;
  onPress: Props['onPressComponent'];
}) {
  const hole = board.holeById.get(component.holeId)!;
  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    // event.point is on the part, which stands above the board. To know which board
    // position is under the pointer, follow the pointer's ray down to the board surface.
    const hit = event.ray.intersectPlane(BOARD_SURFACE, new THREE.Vector3());
    if (!hit) return;
    onPress(component, Math.round(hit.x + BOARD.centerX), Math.round(hit.z + BOARD.centerZ));
  };
  return (
    <group onPointerDown={handlePointerDown}>
      <Placed x={hole.x} z={hole.z} rotation={component.rotation}>
        <PartModel kind={component.kind} value={component.value} glow={glow} heat={heat} charge={charge} />
      </Placed>
    </group>
  );
});

const WireView = memo(function WireView({
  wire,
  board,
  color,
  glow,
  onPress,
}: {
  wire: Wire;
  board: Breadboard;
  color: string;
  glow: number;
  onPress: Props['onPressWire'];
}) {
  const from = board.holeById.get(wire.from)!;
  const to = board.holeById.get(wire.to)!;
  const handlePointerDown = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    onPress(wire);
  };
  return (
    <group onPointerDown={handlePointerDown}>
      <Wire3D from={from} to={to} color={color} glow={glow} />
    </group>
  );
});

// A flat ring around a hole: used to mark the holes of the selected item.
function HoleRing({ x, z, color }: { x: number; z: number; color: string }) {
  return (
    <mesh position={[x, 0.02, z]} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.42, 0.62, 24]} />
      <meshBasicMaterial color={color} />
    </mesh>
  );
}

export function CircuitLayer({
  board,
  circuit,
  selectedId,
  ghostPart,
  ghostWire,
  ledGlow,
  resistorHeat,
  capacitorCharge,
  wireLooks,
  onPressComponent,
  onPressWire,
}: Props) {
  // The holes to ring: the legs of the selected part, or both ends of the selected wire.
  const selectedHoles: { x: number; z: number }[] = [];
  const selectedComponent = circuit.components.find((c) => c.id === selectedId);
  const selectedWire = circuit.wires.find((w) => w.id === selectedId);
  if (selectedComponent) {
    const holes = componentHoles(board, selectedComponent.kind, selectedComponent.holeId, selectedComponent.rotation);
    for (const hole of holes) if (hole) selectedHoles.push(hole);
  }
  if (selectedWire) {
    selectedHoles.push(board.holeById.get(selectedWire.from)!, board.holeById.get(selectedWire.to)!);
  }

  return (
    <group position={[-BOARD.centerX, 0, -BOARD.centerZ]}>
      {circuit.components.map((c) => (
                <ComponentView
          key={c.id}
          component={c}
          board={board}
          glow={ledGlow.get(c.id) ?? 0}
          heat={resistorHeat.get(c.id) ?? 0}
          charge={capacitorCharge.get(c.id) ?? 0}
          onPress={onPressComponent}
        />
      ))}

      {circuit.wires.map((w) => (
          <WireView
          key={w.id}
          wire={w}
          board={board}
          color={wireLooks.get(w.id)?.color ?? WIRE_HEX[w.color]}
          glow={wireLooks.get(w.id)?.glow ?? 0}
          onPress={onPressWire}
        />
      ))}

      {selectedHoles.map((h, i) => (
        <HoleRing key={i} x={h.x} z={h.z} color={SELECTED} />
      ))}

      {/* The previews have no event handlers, so the pointer "sees through" them */}
      {ghostPart && (
        <TintContext.Provider value={ghostPart.valid ? VALID : INVALID}>
          <Placed x={ghostPart.x} z={ghostPart.z} rotation={ghostPart.rotation}>
            <PartModel kind={ghostPart.kind} value={ghostPart.value} />
          </Placed>
        </TintContext.Provider>
      )}
      {ghostWire && (
        <TintContext.Provider value={ghostWire.valid ? VALID : INVALID}>
        <Wire3D from={ghostWire.from} to={ghostWire.to} color={WIRE_HEX[ghostWire.color]} />
        </TintContext.Provider>
      )}
    </group>
  );
}