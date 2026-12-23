import type { Breadboard } from '../model/breadboard';
import type { Circuit, WireColor } from '../model/circuit';
import { componentHoles } from '../model/circuit';
import { COMPONENT_DEFS, formatValue } from '../model/components';
import { formatReading } from '../model/simulate';
import type { WireReading } from '../model/wireReadings';
import { WireColorPicker } from './WireColorPicker';

type Props = {
  board: Breadboard;
  circuit: Circuit;
  selectedId: string | null;
  wireReading?: WireReading; // the selected wire's voltage and current, while the simulation runs
  onRotate: () => void;
  onDelete: () => void;
  onValueChange: (value: number) => void;
  onFrequencyChange: (frequency: number) => void;
  onFlipSwitch: () => void;
  onWireColorChange: (color: WireColor) => void;
};

export function SelectionPanel({
  board,
  circuit,
  selectedId,
  wireReading,
  onRotate,
  onDelete,
  onValueChange,
  onFrequencyChange,
  onFlipSwitch,
  onWireColorChange,
}: Props) {
  const component = circuit.components.find((c) => c.id === selectedId);
  const wire = circuit.wires.find((w) => w.id === selectedId);

  if (component) {
    const def = COMPONENT_DEFS[component.kind];
    const holes = componentHoles(board, component.kind, component.holeId, component.rotation);
    return (
      <section>
        <h2>Selected: {component.id}</h2>
        <dl>
          <dt>Part</dt>
          <dd>{def.label}</dd>
          {def.values.length > 0 && component.value !== null && (
            <>
              <dt>{component.kind === 'acSource' ? 'Peak voltage' : 'Value'}</dt>
              <dd>
                <select value={component.value} onChange={(e) => onValueChange(Number(e.target.value))}>
                  {def.values.map((v) => (
                    <option key={v} value={v}>
                      {formatValue(v, def.unit)}
                    </option>
                  ))}
                </select>
              </dd>
            </>
          )}
          {def.frequencies && (
            <>
              <dt>Frequency</dt>
              <dd>
                <select value={component.frequency} onChange={(e) => onFrequencyChange(Number(e.target.value))}>
                  {def.frequencies.map((f) => (
                    <option key={f} value={f}>
                      {formatValue(f, 'Hz')}
                    </option>
                  ))}
                </select>
              </dd>
            </>
          )}
          {component.kind === 'switch' && (
            <>
              <dt>Position</dt>
              <dd>common to {component.value === 0 ? 'a' : 'b'}</dd>
            </>
          )}
          <dt>Legs</dt>
          {def.pins.map((pin, i) => (
            <dd key={pin.name}>
              {pin.name} in {holes[i]?.id}
            </dd>
          ))}
        </dl>
        <div className="actions">
          {component.kind === 'switch' && (
            <button type="button" onClick={onFlipSwitch}>Flip (S)</button>
          )}
          <button type="button" onClick={onRotate}>Rotate (R)</button>
          <button type="button" onClick={onDelete}>Delete (Del)</button>
        </div>
      </section>
    );
  }

  if (wire) {
    return (
      <section>
        <h2>Selected: {wire.id}</h2>
        <dl>
          <dt>Jumper wire</dt>
          <dd>
            {wire.from} to {wire.to}
          </dd>
          {wireReading && (
            <>
              <dt>Voltage</dt>
              <dd>{wireReading.voltage === null ? '-' : formatReading(wireReading.voltage, 'V')}</dd>
              <dt>Current</dt>
              <dd>{formatReading(Math.abs(wireReading.current), 'A')}</dd>
            </>
          )}
          <dt>Color</dt>
        </dl>
        <WireColorPicker value={wire.color} onChange={onWireColorChange} />
        <div className="actions">
          <button type="button" onClick={onDelete}>Delete (Del)</button>
        </div>
      </section>
    );
  }

  return (
    <section>
      <h2>Selection</h2>
      <p className="hint">Click a part or a wire to select it. Drag a part to move it.</p>
    </section>
  );
}