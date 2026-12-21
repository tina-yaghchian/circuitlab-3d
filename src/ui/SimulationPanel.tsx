import type { SimulationResult } from '../model/simulate';
import { formatReading } from '../model/simulate';

type Props = {
  result: SimulationResult | null; // null while the simulation is not running
  selectedId: string | null;
};

// A value, or a dash when it cannot be measured.
function show(value: number | null, unit: string): string {
  return value === null ? '-' : formatReading(value, unit);
}

export function SimulationPanel({ result, selectedId }: Props) {
  if (!result) {
    return (
      <section>
        <h2>Simulation</h2>
        <p className="hint">Press Run to power the circuit and measure every part.</p>
      </section>
    );
  }

  if (!result.ok) {
    return (
      <section>
        <h2>Simulation</h2>
        <p className="sim-error">{result.error}</p>
      </section>
    );
  }

  return (
    <section>
      <h2>Simulation</h2>
      <table className="readings">
        <thead>
          <tr>
            <th>Part</th>
            <th>Voltage</th>
            <th>Current</th>
            <th>Resist.</th>
            <th>Power</th>
          </tr>
        </thead>
        <tbody>
          {result.parts.map((p) => (
            <tr key={p.id} className={p.id === selectedId ? 'selected' : undefined}>
              <th>{p.id}</th>
              <td>{show(p.voltage, 'V')}</td>
              <td>{show(p.current, 'A')}</td>
              <td>
                {/* A battery has no resistance to show. A capacitor, or an LED that is off,
                    lets no current through: it is an open circuit. */}
                {p.resistance !== null ? formatReading(p.resistance, 'Ω') : p.kind === 'battery' ? '-' : 'open'}
              </td>
              <td>{show(p.power, 'W')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="hint">
        Voltages are measured from the battery's - leg. A battery's current and power are what it delivers.
      </p>
      {result.warnings.length > 0 && (
        <ul className="warnings">
          {result.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </section>
  );
}