import type { ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei';

type Props = {
  children: ReactNode; // the breadboard and the circuit, drawn by App
  cameraEnabled: boolean; // false while dragging a part, so the camera stays still
};

export function Workspace({ children, cameraEnabled }: Props) {
  return (
    <Canvas shadows="percentage" camera={{ position: [0, 70, 76], fov: 40, near: 0.5, far: 1000 }}>
      {/* Background color of the 3D scene */}
      <color attach="background" args={['#0f1216']} />

      {/* Lights: a soft overall light, plus one "sun" that casts shadows */}
      <hemisphereLight args={['#dfe8ff', '#1a1d22', 1.2]} />
      <directionalLight
        position={[25, 60, 30]}
        intensity={2.4}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-45}
        shadow-camera-right={45}
        shadow-camera-top={35}
        shadow-camera-bottom={-35}
      />

      {children}

      {/* A soft shadow under the board, and a technical grid on the "desk" */}
      <ContactShadows position={[0, -3.01, 0]} scale={120} blur={2.5} opacity={0.6} far={10} />
      <Grid
        position={[0, -3.02, 0]}
        infiniteGrid
        cellSize={2}
        sectionSize={10}
        cellColor="#1c2129"
        sectionColor="#2a313c"
        fadeDistance={220}
      />

      {/* Mouse / trackpad camera controls: rotate, zoom, pan */}
      <OrbitControls
        makeDefault
        enabled={cameraEnabled}
        enableDamping
        minDistance={12}
        maxDistance={160}
        maxPolarAngle={Math.PI / 2.1}
      />
    </Canvas>
  );
}