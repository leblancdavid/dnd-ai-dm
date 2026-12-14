import { Fragment, useState } from "react";
import type { CombatState } from "@dnd/shared";
import { encounterDestinations, encounterIllumination, isDifficultArea } from "@dnd/rules-engine";
import type { CombatTargetPreview } from "./CombatActionsPanel";
import CombatantToken from "./CombatantToken";

type Layout = NonNullable<CombatState["layout"]>;
type Zone = Layout["zones"][number];

// A short, unbranched route can be drawn without crossing paths in the sidebar.
function sketchRoute({ zones, paths }: Layout) {
  if (zones.length > 6 || paths.length !== zones.length - 1) return [];
  const neighbors = (id: string) => paths.filter(({ from, to }) => from === id || to === id);
  const ends = zones.filter(({ id }) => neighbors(id).length === 1);
  if (ends.length !== 2) return [];
  const start = ends.find(({ exit }) => exit) ?? ends[0];
  const route: { zone: Zone; link?: Layout["paths"][number] }[] = [{ zone: start }];
  const seen = new Set([start.id]);
  while (route.length < zones.length) {
    const here = route[route.length - 1].zone.id;
    const choices = neighbors(here).filter(({ from, to }) => !seen.has(from === here ? to : from));
    if (choices.length !== 1) return [];
    const link = choices[0];
    const next = zones.find(({ id }) => id === (link.from === here ? link.to : link.from));
    if (!next) return [];
    seen.add(next.id);
    route.push({ zone: next, link });
  }
  return route;
}

function coverLabel(zone: Zone) {
  return zone.threeQuartersCover ? "Three-quarters cover" : zone.halfCover ? "Half cover" : "";
}

function ZoneNotes({ combat, zone }: { combat: CombatState; zone: Zone }) {
  const occupants = combat.combatants.filter(({ zoneId, withdrawn }) => zoneId === zone.id && !withdrawn);
  const illumination = zone.darkness && encounterIllumination(combat, zone.id);
  const terrain = [
    zone.exit && "Exit",
    coverLabel(zone),
    zone.obscured && "Heavily obscured",
    illumination ? `${illumination} light` : zone.darkness && `${zone.darkness} darkness`,
    zone.snowy && "Snow",
    zone.sunlight && "Sunlight",
    zone.underwater && "Underwater",
    zone.rocky && "Rocky",
    isDifficultArea(combat, zone.id) && "Difficult terrain",
  ].filter(Boolean);
  return (
    <>
      <strong>{zone.name}</strong>
      {terrain.length > 0 && <p className="muted small">{terrain.join(" · ")}</p>}
      {occupants.length ? (
        <ul className="zone-occupant-list" role="list">{occupants.map((combatant) => (
          <li key={combatant.id}><CombatantToken combatant={combatant} />{combatant.name}{combatant.hp <= 0 && " (down)"}</li>
        ))}</ul>
      ) : <p className="small">Empty</p>}
    </>
  );
}

export default function EncounterLayoutPanel({ combat, viewerId, showMovement = false, targetPreview }: {
  combat: CombatState;
  viewerId?: string;
  showMovement?: boolean;
  targetPreview?: CombatTargetPreview;
}) {
  const [listView, setListView] = useState(false);
  const [selectedZoneId, setSelectedZoneId] = useState<string>();
  const { layout } = combat;
  if (!layout) return null;
  const route = sketchRoute(layout);
  const showMap = route.length > 0 && !listView;
  const zones = new Map(layout.zones.map(({ id, name }) => [id, name]));
  const illusions = combat.combatants.flatMap(({ minorIllusion }) =>
    minorIllusion && zones.has(minorIllusion.zoneId) && minorIllusion.expiresRound > combat.round ? [minorIllusion] : []);
  const viewer = combat.combatants.find(({ id, withdrawn }) => id === viewerId && !withdrawn);
  const active = combat.combatants[combat.turnIndex];
  const selected = layout.zones.find(({ id }) => id === (selectedZoneId ?? viewer?.zoneId ?? active?.zoneId))
    ?? layout.zones.find(({ id }) => id === layout.partyStart);
  const destinations = viewer && viewer.hp > 0 && showMovement && active?.id === viewer.id
    ? encounterDestinations(combat, viewer)
    : [];
  const reachable = new Map(destinations
    .filter(({ moveCost, movement }) => moveCost <= movement)
    .map(({ zoneId, moveCost }) => [zoneId, moveCost]));
  const targetable = new Set(targetPreview?.zoneIds);
  const targetLabel = targetPreview?.kind === "area" ? "Spell can reach" : "Target in range";

  return (
    <section className="panel encounter-layout">
      <header className="panel-head">
        <h2>Encounter positions</h2>
        {route.length > 0 && (
          <button className="ghost-button encounter-view-toggle" type="button" onClick={() => setListView(!listView)}>
            {showMap ? "List view" : "Map view"}
          </button>
        )}
      </header>
      {showMap ? (
        <>
          <p className="encounter-sketch-key muted small">Zone map · not to scale</p>
          <div className="encounter-sketch" role="group" aria-label="Encounter map">
            {route.map(({ zone, link }, index) => {
              const row = 2 * Math.floor(index / 2) + 1;
              const column = index % 4 === 0 || index % 4 === 3 ? 1 : 3;
              const across = index % 2 === 1;
              const isHere = viewer?.zoneId === zone.id;
              const acting = active?.zoneId === zone.id;
              const moveCost = reachable.get(zone.id);
              const cover = coverLabel(zone);
              const tags = [
                zone.exit && "Retreat point",
                cover,
                acting && "Active turn",
                illusions.some(({ zoneId }) => zoneId === zone.id) && "Illusion",
              ].filter(Boolean);
              const occupants = combat.combatants.filter(({ zoneId, withdrawn }) => zoneId === zone.id && !withdrawn);
              return (
                <Fragment key={zone.id}>
                  {link && (
                    <span className={`encounter-link${across ? " encounter-link-across" : ""}`} role="img"
                      style={{ gridColumn: across ? 2 : column, gridRow: across ? row : row - 1 }}
                      aria-label={`${route[index - 1].zone.name} to ${zone.name}: ${link.feet} feet`}>
                      <span>{link.feet} ft</span>
                    </span>
                  )}
                  <button type="button" className="encounter-zone" style={{ gridColumn: column, gridRow: row }}
                    aria-pressed={zone.id === selected?.id} aria-controls="encounter-zone-notes"
                    data-here={isHere || undefined} data-reachable={moveCost !== undefined || undefined}
                    data-cover={Boolean(cover) || undefined}
                    data-targetable={targetable.has(zone.id) || undefined}
                    onClick={() => setSelectedZoneId(zone.id)}>
                    <strong>{zone.name}</strong>
                    {isHere && <span className="encounter-zone-you">You are here</span>}
                    {tags.length > 0 && <span className="encounter-zone-tags">{tags.join(" · ")}</span>}
                     <span className="encounter-zone-occupants">
                       {occupants.slice(0, 4).map((combatant) => <CombatantToken key={combatant.id} combatant={combatant} />)}
                       {occupants.length === 1 ? occupants[0].name : occupants.length > 0 ? `${occupants.length} present` : "Empty"}
                    </span>
                    {moveCost !== undefined && <span className="encounter-zone-move">Reachable · {moveCost} ft movement</span>}
                    {targetable.has(zone.id) && <span className="encounter-zone-target">{targetLabel}</span>}
                  </button>
                </Fragment>
              );
            })}
          </div>
          {selected && (
            <div className="encounter-zone-notes" id="encounter-zone-notes" aria-live="polite">
              <ZoneNotes combat={combat} zone={selected} />
            </div>
          )}
        </>
      ) : (
        <ul className="encounter-zone-list" aria-label="Zones">
          {layout.zones.map((zone) => <li key={zone.id}>
            <ZoneNotes combat={combat} zone={zone} />
            {viewer?.zoneId === zone.id && <p className="encounter-zone-you">You are here</p>}
            {reachable.has(zone.id) && <p className="small encounter-zone-move">Reachable · {reachable.get(zone.id)} ft movement</p>}
            {targetable.has(zone.id) && <p className="encounter-zone-target">{targetLabel}</p>}
          </li>)}
        </ul>
      )}
      {illusions.map(({ id, zoneId, kind, description }) => (
        <div className="encounter-zone-notes small" key={id}>
          <strong>{zones.get(zoneId)}</strong>
          <p>{kind === "sound" ? "Sound" : "Image"}: {description}</p>
        </div>
      ))}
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
