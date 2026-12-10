import type { CombatState } from "@dnd/shared";

export default function EncounterLayoutPanel({ combat }: { combat: CombatState }) {
  const { layout } = combat;
  if (!layout) return null;
  const zones = new Map(layout.zones.map(({ id, name }) => [id, name]));
  return (
    <section className="panel encounter-layout">
      <header className="panel-head"><h2>Encounter positions</h2></header>
      <ul>
        {layout.zones.map((zone) => {
          const occupants = combat.combatants.filter(({ zoneId }) => zoneId === zone.id);
          return (
            <li key={zone.id}>
              <strong>{zone.name}:</strong>{" "}
              {occupants.map(({ name, hp }) => `${name}${hp <= 0 ? " (down)" : ""}`).join(", ") || "Empty"}
            </li>
          );
        })}
      </ul>
      <details>
        <summary>Paths and distances</summary>
        <ul>
          {layout.paths.map(({ from, to, feet }, index) => (
            <li key={index}>{zones.get(from)} ↔ {zones.get(to)} · {feet} ft</li>
          ))}
        </ul>
        <p className="muted small">Reaching an exit does not end combat. Ask the host to adjudicate retreat.</p>
      </details>
    </section>
  );
}
