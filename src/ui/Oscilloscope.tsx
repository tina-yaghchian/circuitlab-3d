// The oscilloscope: two signals drawn against time, newest on the right.
import { useEffect, useMemo, useRef } from 'react';
import type { PlacedComponent } from '../model/circuit';
import type { TracePoint } from '../model/scope';
import { DIVISIONS_X, DIVISIONS_Y, measure, traceOf, unitsPerDivision } from '../model/scope';
import { formatReading } from '../model/simulate';
import type { Quantity, Snapshot } from '../model/transient';
import { signalName } from '../model/transient';

export type Channels = [string, string]; // the signal on each channel, or '' for none

const CHANNEL_COLORS = ['#f0b03a', '#5aa9ff'];
const GRID = '#1f262e';
const AXIS = '#3a4450';

const QUANTITIES: Quantity[] = ['voltage', 'current'];

type Trace = { points: TracePoint[]; perDivision: number; color: string };

// Draws the whole screen again. That sounds wasteful, but it takes under a millisecond.
function drawScreen(canvas: HTMLCanvasElement, traces: Trace[], endTime: number, window: number): void {
  // A canvas has its own number of pixels, apart from its size on the page. Matching the
  // two, times the pixel density of the display, keeps the lines sharp.
  const density = globalThis.devicePixelRatio;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(density, density);

  ctx.lineWidth = 1;
  const line = (x1: number, y1: number, x2: number, y2: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  };
  for (let i = 1; i < DIVISIONS_X; i++) line((i / DIVISIONS_X) * width, 0, (i / DIVISIONS_X) * width, height, GRID);
  for (let i = 1; i < DIVISIONS_Y; i++) line(0, (i / DIVISIONS_Y) * height, width, (i / DIVISIONS_Y) * height, GRID);
  line(0, height / 2, width, height / 2, AXIS); // zero

  const startTime = endTime - window;
  for (const { points, perDivision, color } of traces) {
    const x = (time: number) => ((time - startTime) / window) * width;
    const y = (value: number) => height / 2 - (value / perDivision) * (height / DIVISIONS_Y);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.75;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    let before = 0;
    for (const { time, low, high } of points) {
      // Draw the whole range of the sample, in the direction the signal is going.
      const rising = low + high >= before;
      before = low + high;
      ctx.lineTo(x(time), y(rising ? low : high));
      ctx.lineTo(x(time), y(rising ? high : low));
    }
    ctx.stroke();
  }
}

type Props = {
  components: PlacedComponent[];
  snapshot: Snapshot | null;
  channels: Channels;
  onChange: (channels: Channels) => void;
};

export function Oscilloscope({ components, snapshot, channels, onChange }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const traces = useMemo(
    () =>
      channels.map((signal, i): Trace => {
        const points = snapshot ? traceOf(snapshot.samples, signal) : [];
        return { points, perDivision: unitsPerDivision(points), color: CHANNEL_COLORS[i] };
      }),
    [snapshot, channels],
  );

  useEffect(() => {
    drawScreen(canvasRef.current!, traces, snapshot?.time ?? 0, snapshot?.window ?? 1);
  }, [traces, snapshot]);

  const choose = (channel: number, signal: string) => {
    onChange(channel === 0 ? [signal, channels[1]] : [channels[0], signal]);
  };

  return (
    <section className="scope">
      <div className="scope-channels">
        {channels.map((signal, i) => {
          const unit = signal.endsWith('current') ? 'A' : 'V';
          const { points, perDivision, color } = traces[i];
          const result = measure(points);
          return (
            <div key={i} className="scope-channel" style={{ borderColor: color }}>
              <label>
                Channel {i + 1}
                <select value={signal} onChange={(event) => choose(i, event.target.value)}>
                  <option value="">Off</option>
                  {components.map(({ id }) => (
                    <optgroup key={id} label={id}>
                      {QUANTITIES.map((quantity) => (
                        <option key={quantity} value={signalName(id, quantity)}>
                          {id} {quantity}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              {result && (
                <dl>
                  <dt>Scale</dt>
                  <dd>{formatReading(perDivision, unit)}/div</dd>
                  <dt>Low</dt>
                  <dd>{formatReading(result.low, unit)}</dd>
                  <dt>High</dt>
                  <dd>{formatReading(result.high, unit)}</dd>
                  <dt>Swing</dt>
                  <dd>{formatReading(result.high - result.low, unit)}</dd>
                  <dt>Frequency</dt>
                  <dd>{result.frequency === null ? '-' : formatReading(result.frequency, 'Hz')}</dd>
                </dl>
              )}
            </div>
          );
        })}
      </div>
      <div className="scope-screen">
        <canvas ref={canvasRef} />
        <span className="scope-time">
          {snapshot ? `${formatReading(snapshot.window / DIVISIONS_X, 's')}/div` : 'Press Run to record'}
        </span>
      </div>
    </section>
  );
}