import { WIRE_COLORS } from '../model/circuit';
import type { WireColor } from '../model/circuit';
import { WIRE_HEX } from '../scene/parts/palette';

type Props = {
  value: WireColor;
  onChange: (color: WireColor) => void;
};

// A row of square color swatches. The chosen one gets an outline.
export function WireColorPicker({ value, onChange }: Props) {
  return (
    <div className="swatches">
      {WIRE_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          className={color === value ? 'swatch chosen' : 'swatch'}
          style={{ background: WIRE_HEX[color] }}
          title={color}
          aria-label={`${color} wire`}
          onClick={() => onChange(color)}
        />
      ))}
    </div>
  );
}