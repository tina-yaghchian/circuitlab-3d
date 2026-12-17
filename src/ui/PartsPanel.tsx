import type { ComponentKind } from '../model/components';
import { COMPONENT_DEFS } from '../model/components';
import type { WireColor } from '../model/circuit';
import { WireColorPicker } from './WireColorPicker';

const KINDS: ComponentKind[] = ['resistor', 'led', 'capacitor', 'battery'];

const DESCRIPTIONS: Record<ComponentKind, string> = {
  resistor: 'Limits current. Legs 4 holes apart.',
  led: 'Lights up. Long leg (anode) towards +.',
  capacitor: 'Stores charge. Stripe marks the - leg.',
  battery: 'Sits beside the board. Leads go into a + and - rail.',
};

type Props = {
  wireMode: boolean;
  wireColor: WireColor;
  onStartDrag: (kind: ComponentKind) => void;
  onToggleWireMode: () => void;
  onWireColorChange: (color: WireColor) => void;
};

export function PartsPanel({ wireMode, wireColor, onStartDrag, onToggleWireMode, onWireColorChange }: Props) {
  return (
    <aside className="panel parts">
      <h2>Parts</h2>
      <p className="hint">Press on a part and drag it onto the board.</p>
      {KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          className="part-button"
          // onPointerDown, not onClick: the drag starts the moment the button is pressed
          onPointerDown={(event) => {
            event.preventDefault();
            onStartDrag(kind);
          }}
        >
          <strong>{COMPONENT_DEFS[kind].label}</strong>
          <span>{DESCRIPTIONS[kind]}</span>
        </button>
      ))}

      <h2>Jumper wire</h2>
      <button
        type="button"
        className={wireMode ? 'part-button active' : 'part-button'}
        onClick={onToggleWireMode}
      >
        <strong>{wireMode ? 'Drawing wires' : 'Draw wires'}</strong>
        <span>{wireMode ? 'Click two free holes. Esc to stop.' : 'Then click two free holes.'}</span>
      </button>
      <WireColorPicker value={wireColor} onChange={onWireColorChange} />
    </aside>
  );
}