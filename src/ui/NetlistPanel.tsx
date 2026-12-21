import type { Net } from '../model/netlist';
import { formatReading } from '../model/simulate';

type Props = {
  nets: Net[];
  // The voltage of each net while the simulation runs. Left out when it is not running.
  voltages?: Map<string, number>;
};

export function NetlistPanel({ nets, voltages }: Props) {
  return (
    <section>
      <h2>Netlist</h2>
      {nets.length === 0 ? (
        <p className="hint">Place parts to see which legs are connected.</p>
      ) : (
        <table className="netlist">
          <tbody>
            {nets.map((net) => {
              const volts = voltages?.get(net.name);
              return (
                <tr key={net.name}>
                  <th>{net.name}</th>
                  <td>
                    {net.pins.join(', ')}
                    {/* A net with only one leg goes nowhere: the leg is not connected yet */}
                    {net.pins.length === 1 && <span className="dim"> (open)</span>}
                  </td>
                  <td className="net-voltage">{volts !== undefined && formatReading(volts, 'V')}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}