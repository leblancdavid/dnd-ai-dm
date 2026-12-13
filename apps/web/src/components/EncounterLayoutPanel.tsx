import type { CombatState } from "@dnd/shared";
import { encounterIllumination, isDifficultArea } from "@dnd/rules-engine";

export default function EncounterLayoutPanel({ combat }: { combat: CombatState }) {
  const { layout } = combat;
  if (!layout) return null;
  const zones = new Map(layout.zones.map(({ id, name }) => [id, name]));
  return (
    <section className="panel encounter-layout">
      <header className="panel-head"><h2>Encounter positions</h2></header>
      <ul>
        {layout.zones.map((zone) => {
          const occupants = combat.combatants.filter(({ zoneId, withdrawn }) => zoneId === zone.id && !withdrawn);
          const illumination = zone.darkness && encounterIllumination(combat, zone.id);
          const illusions = combat.combatants.flatMap(({ minorIllusion }) =>
            minorIllusion?.zoneId === zone.id && minorIllusion.expiresRound > combat.round ? [minorIllusion] : []);
          return (
            <li key={zone.id}>
              <strong>
                {zone.name}{zone.threeQuartersCover ? " (three-quarters cover)" : zone.halfCover ? " (half cover)" : ""}
                {zone.obscured ? " · heavily obscured" : ""}
                {illumination ? ` · ${illumination} light` : zone.darkness ? ` · ${zone.darkness} darkness` : ""}
                {zone.snowy ? " · snow" : ""}
                {zone.sunlight ? " · sunlight" : ""}
                {zone.underwater ? " · underwater" : ""}
                {zone.rocky ? " · rocky" : ""}
                {isDifficultArea(combat, zone.id) ? " · difficult terrain" : ""}:
              </strong>{" "}
               {occupants.map(({ name, hp }) => `${name}${hp <= 0 ? " (down)" : ""}`).join(", ") || "Empty"}
               {illusions.map(({ id, kind, description }) => (
                 <p className="muted small" key={id}>{kind === "sound" ? "Sound" : "Image"}: {description}</p>
               ))}
            </li>
          );
        })}
      </ul>
      <details>
        <summary>Paths and distances</summary>
        <ul>
          {layout.paths.map(({ from, to, feet, difficult, climb, swim, fly, burrow, blocksLineOfEffect }, index) => (
            <li key={index}>{zones.get(from)} ↔ {zones.get(to)} · {feet} ft
              {climb ? " · climb" : ""}
              {swim ? " · swim" : ""}
              {fly ? " · flight only" : ""}
              {burrow ? " · burrow only" : ""}
              {difficult || isDifficultArea(combat, from) || isDifficultArea(combat, to) ? " · difficult terrain" : ""}
              {blocksLineOfEffect || burrow ? " · blocks direct attacks and spells" : ""}</li>
          ))}
        </ul>
        <p className="muted small">Use Retreat at an exit to leave the encounter. Moving out of reach can provoke an opportunity attack.</p>
      </details>
    </section>
  );
}
