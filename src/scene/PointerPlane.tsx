// An invisible floor at the height of the board's surface (y = 0), much larger
// than the board. It is the only object that listens to pointer moves, clicks and
// releases. Because it is flat and at board height, the point where the pointer
// hits it is exactly the board position under the pointer, also next to the board
// and also when a part is in front of it.
import type { ThreeEvent } from '@react-three/fiber';
import { BOARD } from './boardSize';

// A position on the board grid, in whole pitch units.
export type Cell = { x: number; z: number };

type Props = {
  onMove: (cell: Cell | null) => void;
  onRelease: (cell: Cell) => void;
  onClick: (cell: Cell, nothingInFront: boolean) => void;
};

// The hit point is in world coordinates. The board is drawn shifted so that its
// center is at the origin, so we shift the point back, then round to the grid.
function cellOf(event: ThreeEvent<PointerEvent | MouseEvent>): Cell {
  return {
    x: Math.round(event.point.x + BOARD.centerX),
    z: Math.round(event.point.z + BOARD.centerZ),
  };
}

export function PointerPlane({ onMove, onRelease, onClick }: Props) {
  return (
    <mesh
      rotation={[-Math.PI / 2, 0, 0]}
      visible={false}
      onPointerMove={(event) => onMove(cellOf(event))}
      onPointerLeave={() => onMove(null)}
      onPointerUp={(event) => onRelease(cellOf(event))}
      onClick={(event) => {
        // delta is how far the pointer moved between press and release, in pixels.
        // A bigger move was a camera drag, not a click.
        if (event.delta > 4) return;
        // intersections lists everything under the pointer that listens to events,
        // nearest first. When the plane is first, no part or wire is in front of it.
        const nothingInFront = event.intersections[0]?.eventObject === event.eventObject;
        onClick(cellOf(event), nothingInFront);
      }}
    >
      <planeGeometry args={[400, 400]} />
    </mesh>
  );
}