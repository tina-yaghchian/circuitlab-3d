import { useMemo, useState } from 'react';
import { connectedHoles, createBreadboard } from './model/breadboard';
import { Workspace } from './scene/Workspace';

export default function App() {
  // Build the breadboard model once, when the app starts.
  const board = useMemo(() => createBreadboard(), []);
  const [hoveredHoleId, setHoveredHoleId] = useState<string | null>(null);

  const hovered = hoveredHoleId ? board.holeById.get(hoveredHoleId) : undefined;
  const connected = hoveredHoleId ? connectedHoles(board, hoveredHoleId) : [];

  return (
    <div className="app">
      <header className="toolbar">
        <h1>CircuitLab 3D</h1>
        <span className="subtitle">Breadboard workspace</span>
      </header>

      <main className="viewport">
        <Workspace board={board} hoveredHoleId={hoveredHoleId} onHoverHole={setHoveredHoleId} />
      </main>

      <aside className="panel">
        <h2>Hole inspector</h2>
        {hovered ? (
          <dl>
            <dt>Hole</dt>
            <dd>{hovered.id}</dd>
            <dt>Type</dt>
            <dd>{hovered.kind === 'rail' ? 'Power rail' : 'Terminal strip'}</dd>
            <dt>Net</dt>
            <dd>{hovered.netId}</dd>
            <dt>Connected holes ({connected.length})</dt>
            <dd className="hole-list">
              {connected.map((id) => (
                <span key={id}>{id}</span>
              ))}
            </dd>
          </dl>
        ) : (
          <p className="hint">Point at a hole to see which holes it is connected to.</p>
        )}

        <h2>Controls</h2>
        <ul className="controls">
          <li>Rotate: click and drag</li>
          <li>Zoom: scroll, or pinch on a trackpad</li>
          <li>Pan: hold Shift and drag, or right-drag with a mouse</li>
        </ul>
      </aside>
    </div>
  );
}