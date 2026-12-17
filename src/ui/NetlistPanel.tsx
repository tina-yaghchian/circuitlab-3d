import type { Net } from '../model/netlist';

export function NetlistPanel({ nets }: { nets: Net[] }) {
  return (
    <section>
      <h2>Netlist</h2>
      {nets.length === 0 ? (
        <p className="hint">Place parts to see which legs are connected.</p>
      ) : (
        <table className="netlist">
          <tbody>
            {nets.map((net) => (
              <tr key={net.name}>
                <th>{net.name}</th>
                <td>
                  {net.pins.join(', ')}
                  {/* A net with only one leg goes nowhere: the leg is not connected yet */}
                  {net.pins.length === 1 && <span className="dim"> (open)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}