import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { connectedHoles, nearestHole } from '../model/breadboard';
import type { Breadboard } from '../model/breadboard';
import { BOARD } from './boardSize';
import { createBoardTexture } from './boardTexture';

type Props = {
  board: Breadboard;
  hoveredHoleId: string | null;
  onHoverHole: (holeId: string | null) => void;
};

const PLASTIC = '#eceae4';
const HOLE_COLOR = new THREE.Color('#25282e');
const CONNECTED_COLOR = new THREE.Color('#2bb3a6');
const HOVERED_COLOR = new THREE.Color('#e8fffb');

export function Breadboard3D({ board, hoveredHoleId, onHoverHole }: Props) {
  const holesRef = useRef<THREE.InstancedMesh>(null);
  const texture = useMemo(() => createBoardTexture(), []);

  // Place one small dark box in every hole. An InstancedMesh draws all 830
  // of them in a single draw call, which is much faster than 830 separate meshes.
  useEffect(() => {
    const mesh = holesRef.current!;
    const matrix = new THREE.Matrix4();
    board.holes.forEach((hole, i) => {
      matrix.setPosition(hole.x, -0.14, hole.z);
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, HOLE_COLOR);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor!.needsUpdate = true;
  }, [board]);

  // Recolor the holes whenever the hovered hole changes:
  // the hovered hole is bright, the holes connected to it are teal, the rest are dark.
  useEffect(() => {
    const mesh = holesRef.current!;
    const connected = new Set(hoveredHoleId ? connectedHoles(board, hoveredHoleId) : []);
    board.holes.forEach((hole, i) => {
      let color = HOLE_COLOR;
      if (hole.id === hoveredHoleId) color = HOVERED_COLOR;
      else if (connected.has(hole.id)) color = CONNECTED_COLOR;
      mesh.setColorAt(i, color);
    });
    mesh.instanceColor!.needsUpdate = true;
  }, [board, hoveredHoleId]);

  // The pointer position arrives in world coordinates. The board group is shifted
  // so the board is centered on the origin, so we shift the point back.
  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    event.stopPropagation();
    const x = event.point.x + BOARD.centerX;
    const z = event.point.z + BOARD.centerZ;
    onHoverHole(nearestHole(board, x, z)?.id ?? null);
  };

  const topHalfDepth = BOARD.channelMinZ - BOARD.minZ;
  const bottomHalfDepth = BOARD.maxZ - BOARD.channelMaxZ;

  return (
    <group
      position={[-BOARD.centerX, 0, -BOARD.centerZ]}
      onPointerMove={handlePointerMove}
      onPointerLeave={() => onHoverHole(null)}
    >
      {/* Body: the lower part of the board, which is also the floor of the center channel */}
      <mesh
        position={[BOARD.centerX, -BOARD.topHeight - BOARD.bodyHeight / 2, BOARD.centerZ]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[BOARD.width, BOARD.bodyHeight, BOARD.depth]} />
        <meshStandardMaterial color={PLASTIC} roughness={0.7} />
      </mesh>

      {/* Raised top layer above the channel (rails + rows a to e) */}
      <mesh position={[BOARD.centerX, -BOARD.topHeight / 2, BOARD.minZ + topHalfDepth / 2]} castShadow receiveShadow>
        <boxGeometry args={[BOARD.width, BOARD.topHeight, topHalfDepth]} />
        <meshStandardMaterial color={PLASTIC} roughness={0.7} />
      </mesh>

      {/* Raised top layer below the channel (rows f to j + rails) */}
      <mesh position={[BOARD.centerX, -BOARD.topHeight / 2, BOARD.channelMaxZ + bottomHalfDepth / 2]} castShadow receiveShadow>
        <boxGeometry args={[BOARD.width, BOARD.topHeight, bottomHalfDepth]} />
        <meshStandardMaterial color={PLASTIC} roughness={0.7} />
      </mesh>

      {/* Printed markings, drawn on a transparent plane just above the surface */}
      <mesh position={[BOARD.centerX, 0.002, BOARD.centerZ]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[BOARD.width, BOARD.depth]} />
        <meshStandardMaterial map={texture} transparent roughness={0.8} />
      </mesh>

      {/* All 830 holes */}
      <instancedMesh ref={holesRef} args={[undefined, undefined, board.holes.length]}>
        <boxGeometry args={[0.6, 0.3, 0.6]} />
        <meshStandardMaterial roughness={0.9} />
      </instancedMesh>
    </group>
  );
}