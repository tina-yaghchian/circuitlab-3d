import { formatReading } from '../model/simulate';
import { VOLTAGE_GRADIENT } from '../scene/voltageColor';

// Which effects are switched on.
export type ViewOptions = {
  currentFlow: boolean;
  voltageColors: boolean;
  powerLabels: boolean;
};

const OPTIONS: { key: keyof ViewOptions; label: string }[] = [
  { key: 'currentFlow', label: 'Current flow' },
  { key: 'voltageColors', label: 'Color wires by voltage' },
  { key: 'powerLabels', label: 'Power labels' },
];

type Props = {
  view: ViewOptions;
  onChange: (view: ViewOptions) => void;
  range: { low: number; high: number } | null; // null while there is nothing to show
};

export function ViewPanel({ view, onChange, range }: Props) {
  return (
    <section>
      <h2>View</h2>
      {OPTIONS.map(({ key, label }) => (
        <label key={key} className="check">
          <input
            type="checkbox"
            checked={view[key]}
            onChange={(event) => onChange({ ...view, [key]: event.target.checked })}
          />
          {label}
        </label>
      ))}
      {range && view.voltageColors && (
        <div className="voltage-legend">
          <div className="voltage-bar" style={{ background: VOLTAGE_GRADIENT }} />
          <span>{formatReading(range.low, 'V')}</span>
          <span>{formatReading(range.high, 'V')}</span>
        </div>
      )}
    </section>
  );
}