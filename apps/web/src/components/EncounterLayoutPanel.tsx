import { missionProgress, taskInTime } from "@dnd/rules-engine";
import { Fragment, useLayoutEffect, useRef, useState } from "react";
import type { Combatant, CombatState } from "@dnd/shared";
import { SPELLS, encounterDestinations, encounterIllumination, gearName, isDifficultArea, zoneDarkness, zoneObscured } from "@dnd/rules-engine";
import type { CombatTargetPreview } from "./CombatActionsPanel";
import CombatantToken from "./CombatantToken";
import FieldMark from "./FieldMark";

type Layout = NonNullable<CombatState["layout"]>;
type Zone = Layout["zones"][number];
type CharacterLabel = (combatant: Combatant) => string;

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

function ZoneNotes({ combat, zone, targets, characterLabel }: {
  combat: CombatState; zone: Zone; targets?: CombatTargetPreview; characterLabel: CharacterLabel;
}) {
  const occupants = combat.combatants.filter(({ zoneId, withdrawn }) => zoneId === zone.id && !withdrawn);
  const darkness = zoneDarkness(combat, zone.id);
  const illumination = encounterIllumination(combat, zone.id);
  const spells = [...new Set(combat.spellAreas?.filter(({ zoneIds }) => zoneIds.includes(zone.id)).map(({ spell }) => spell))];
  const terrain = [
    zone.exit && "Exit",
    coverLabel(zone),
    zoneObscured(combat, zone.id) && "Heavily obscured",
    darkness === "magical" ? "Magical darkness" : illumination ? `${illumination} light` : darkness && "Natural darkness",
    ...spells.map((key) => SPELLS[key].name),
    zone.snowy && "Snow",
    zone.sunlight && "Sunlight",
    zone.underwater && "Underwater",
    zone.rocky && "Rocky",
    isDifficultArea(combat, zone.id) && "Difficult terrain",
  ].filter(Boolean);
  return (
    <>
      <strong><FieldMark kind={zoneMark(combat, zone)} />{zone.name}</strong>
      {terrain.length > 0 && <p className="muted small">{terrain.join(" · ")}</p>}
      {combat.layout?.tasks?.filter(task => task.zoneId === zone.id).map(task =>
        <p key={task.id} className="small">{task.name}{task.completed ? " (completed)" : !taskInTime(combat,task.id) ? " (too late)" : ""}</p>)}
      {combat.combatants.map(actor => actor.pactWeaponDrop?.zoneId === zone.id &&
        <p key={actor.id} className="small">{characterLabel(actor)}’s dropped pact weapon: {gearName(actor.pactWeaponDrop.weapon)}</p>)}
      {targets?.kind === "creature" || targets?.kind === "area" ? <ZoneTokens occupants={occupants} targets={targets} characterLabel={characterLabel} /> : occupants.length ? (
        <ul className="zone-occupant-list" role="list">{occupants.map((combatant) => (
          <li key={combatant.id}><CombatantToken combatant={combatant} />{characterLabel(combatant)}{combatant.hp <= 0 && " (down)"}</li>
        ))}</ul>
      ) : <p className="small">Empty</p>}
    </>
  );
}

function zoneMark(combat: CombatState, zone: Zone) {
  return zone.exit ? "exit" : coverLabel(zone) ? "cover" : zone.underwater ? "water"
    : zone.rocky || isDifficultArea(combat, zone.id) ? "rough" : "place";
}

function ZoneTokens({ occupants, targets, characterLabel }: {
  occupants: Combatant[]; targets?: CombatTargetPreview; characterLabel: CharacterLabel;
}) {
  if (!occupants.length) return <span className="small muted">Empty</span>;
  return <ul className="encounter-tokens" role="list">{occupants.map((occupant) => (
    <li key={occupant.id} data-piece={occupant.id} data-affected={targets?.areaIds?.includes(occupant.id) || undefined}>
      {targets?.targetIds?.includes(occupant.id) ? (
        <button type="button" className="encounter-token" aria-pressed={targets.selectedId === occupant.id}
          aria-label={`Target ${characterLabel(occupant)}`} onClick={() => targets.choose(occupant.id)}>
          <CombatantToken combatant={occupant} />{characterLabel(occupant)}
        </button>
      ) : <span className="encounter-token"><CombatantToken combatant={occupant} />{characterLabel(occupant)}</span>}
      {targets?.areaIds?.includes(occupant.id) && <small>In spell area</small>}
    </li>
  ))}</ul>;
}

export default function EncounterLayoutPanel({
  combat, viewerId, showMovement = false, targetPreview, onChoose, setupPreview = false, characterLabel = ({ name }) => name,
}: {
  combat: CombatState;
  viewerId?: string;
  showMovement?: boolean;
  targetPreview?: CombatTargetPreview;
  onChoose?: () => void;
  setupPreview?: boolean;
  characterLabel?: CharacterLabel;
}) {
  const [listView, setListView] = useState(false);
  const map = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, { x: number; y: number; zone: string }>());
  useLayoutEffect(() => {
    const next = new Map<string, { x: number; y: number; zone: string }>();
    const root = map.current;
    if (root && root.offsetWidth) {
      const bounds = root.getBoundingClientRect();
      root.querySelectorAll<HTMLElement>("[data-piece]").forEach(piece => {
        const id = piece.dataset.piece!;
        const zone = piece.closest<HTMLElement>("[data-zone]")!.dataset.zone!;
        const rect = piece.getBoundingClientRect();
        const x = rect.x - bounds.x, y = rect.y - bounds.y;
        const old = positions.current.get(id);
        if (old && old.zone !== zone && !document.documentElement.hasAttribute("data-quiet")
          && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
          piece.animate([{ transform: `translate(${old.x - x}px,${old.y - y}px)` }, { transform: "none" }],
            { duration: 360, easing: "ease-out" });
        }
        next.set(id, { x, y, zone });
      });
    }
    positions.current = next;
  }, [combat, listView]);
  const [selectedZoneId, setSelectedZoneId] = useState<string>();
  const { layout } = combat;
  if (!layout) return null;
  const route = sketchRoute(layout);
  const mission=missionProgress(combat);
  const showMap = route.length > 0 && !listView;
  const zones = new Map(layout.zones.map(({ id, name }) => [id, name]));
  const illusions = combat.combatants.flatMap(({ minorIllusion }) =>
    minorIllusion && zones.has(minorIllusion.zoneId) && minorIllusion.expiresRound > combat.round ? [minorIllusion] : []);
  const viewer = combat.combatants.find(({ id, withdrawn }) => id === viewerId && !withdrawn);
  const active = combat.active ? combat.combatants[combat.turnIndex] : undefined;
  const selected = layout.zones.find(({ id }) => id === (selectedZoneId ?? viewer?.zoneId ?? active?.zoneId))
    ?? layout.zones.find(({ id }) => id === layout.partyStart);
  const destinations = viewer && viewer.hp > 0 && showMovement && active?.id === viewer.id
    ? encounterDestinations(combat, viewer)
    : [];
  const reachable = targetPreview?.moveCosts ?? new Map(destinations
    .filter(({ moveCost, movement }) => moveCost <= movement)
    .map(({ zoneId, moveCost }) => [zoneId, moveCost]));
  const preview = targetPreview && {
    ...targetPreview, choose: (id: string) => {
      targetPreview.choose(id);
      onChoose?.();
    },
  };
  const targetable = new Set(preview?.kind === "move" ? [] : preview?.zoneIds);
  const targetLabel = preview?.kind === "area" ? "Spell can reach" : "Target in range";
  const zoneAction = preview?.kind === "move" ? "Choose destination" : preview?.kind === "area" ? "Aim spell here" : null;
  const canChooseZone = (id: string) => Boolean(zoneAction && preview?.zoneIds.includes(id));
  const selectZone = (id: string) => {
    setSelectedZoneId(id);
    if (canChooseZone(id)) preview?.choose(id);
  };

  return (
    <section className="panel encounter-layout">
      <header className="panel-head">
        <h2>{setupPreview ? "Starting positions" : "Encounter positions"}</h2>
        {route.length > 0 && (
          <button className="ghost-button encounter-view-toggle" type="button" onClick={() => setListView(!listView)}>
            {showMap ? "List view" : "Map view"}
          </button>
        )}
      </header>
      {mission && <div className="encounter-instruction" role="status">
        <strong>{mission.goal}{mission.total>0 && ` · ${mission.done}/${mission.total} tasks`}</strong>
        <p className="small">{mission.result==="saved" ? "All secured. Finish the battle!" :
          !combat.active ? "See the battle outcome in the story." :
          mission.expired ? combat.round===mission.byRound+1 ? "Win this round for a partial rescue." :
            mission.done ? "Time’s up. Your completed tasks saved part." : "Time’s up. You can still win the battle." :
          `For a full rescue, win by the end of round ${mission.byRound}${mission.total ? ` or complete all rescue tasks by then at ${zones.get(layout.partyStart)} (Heal & aid, one action each)` : ""}. A win in round ${mission.byRound+1} still earns a partial rescue.`}</p>
      </div>}
      {setupPreview && <p className="encounter-instruction small">
        The party starts at <strong>{zones.get(layout.partyStart)}</strong>. Initiative hasn’t been rolled.
      </p>}
      {preview && <p className="encounter-instruction small">
        {zoneAction ? `${zoneAction} on the map.` : `Tap a highlighted creature to choose your ${preview.firstTarget ? "first target" : "target"}.`}
        {" "}{preview.planning ? "This updates your plan. Confirm on your turn."
          : preview.firstTarget ? "Set any remaining targets in Action setup." : "Confirm with your turn controls."}
      </p>}
      {showMap ? (
        <>
          <p className="encounter-sketch-key muted small">Zone map · not to scale</p>
          <div className="encounter-sketch" ref={map} role="group" aria-label="Encounter map">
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
                  <div className="encounter-map-zone" data-zone={zone.id} style={{ gridColumn: column, gridRow: row }}
                    data-chosen={Boolean(zoneAction && preview?.selectedId === zone.id) || undefined}>
                   <button type="button" className="encounter-zone"
                    aria-pressed={zone.id === selected?.id} aria-controls="encounter-zone-notes"
                    data-here={isHere || undefined} data-reachable={moveCost !== undefined || undefined}
                    data-cover={Boolean(cover) || undefined}
                    data-targetable={targetable.has(zone.id) || undefined}
                     onClick={() => selectZone(zone.id)}>
                     <svg className="terrain-etching" viewBox="0 0 160 32" aria-hidden="true">
                       <path fill="currentColor" d={zone.underwater
                         ? "M0 18q10-10 20 0t20 0t20 0t20 0t20 0t20 0t20 0t20 0v14H0Z"
                         : zone.rocky || zone.snowy ? "M0 32 30 9l16 13L73 2l28 23 24-17 35 24Z"
                         : cover ? "M0 32V15h9V9h7v6h6V9h7v16h90V9h8v6h6V9h8v6h19v17Z"
                         : "M0 32 10 15H6L16 1l10 14h-4l8 13 11-17 10 16 60-1 9-14 9 14 9-13h-5l10-12 11 12h-5l11 19Z"}/>
                     </svg>
                     <strong><FieldMark kind={zoneMark(combat, zone)} />{zone.name}</strong>
                    {isHere && <span className="encounter-zone-you">You are here</span>}
                    {tags.length > 0 && <span className="encounter-zone-tags">{tags.join(" · ")}</span>}
                     {!occupants.length && <span className="encounter-zone-occupants">Empty</span>}
                     {moveCost !== undefined && <span className="encounter-zone-move">Reachable · {moveCost} ft movement</span>}
                     {targetable.has(zone.id) && <span className="encounter-zone-target">{targetLabel}</span>}
                     {canChooseZone(zone.id) && <span className="encounter-zone-action">{zoneAction}</span>}
                   </button>
                    {occupants.length > 0 && <ZoneTokens occupants={occupants} targets={preview} characterLabel={characterLabel} />}
                  </div>
                </Fragment>
              );
            })}
          </div>
          {selected && (
            <div className="encounter-zone-notes" id="encounter-zone-notes" aria-live="polite">
              <ZoneNotes combat={combat} zone={selected} characterLabel={characterLabel} />
            </div>
          )}
        </>
      ) : (
        <ul className="encounter-zone-list" aria-label="Zones">
          {layout.zones.map((zone) => <li key={zone.id}>
            <ZoneNotes combat={combat} zone={zone} targets={preview} characterLabel={characterLabel} />
            {viewer?.zoneId === zone.id && <p className="encounter-zone-you">You are here</p>}
            {reachable.has(zone.id) && <p className="small encounter-zone-move">Reachable · {reachable.get(zone.id)} ft movement</p>}
            {targetable.has(zone.id) && <p className="encounter-zone-target">{targetLabel}</p>}
            {canChooseZone(zone.id) && <button type="button" className="ghost-button"
              aria-pressed={preview?.selectedId === zone.id} onClick={() => selectZone(zone.id)}>
              {zoneAction}: {zone.name}
            </button>}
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
            {layout.paths.map(({ from, to, feet, difficult, climb, swim, fly, jumpable, jumpHeight, burrow, blocksLineOfEffect }, index) => (
            <li key={index}>{zones.get(from)} ↔ {zones.get(to)} · {feet} ft
              {climb ? " · climb" : ""}
              {swim ? " · swim" : ""}
                {jumpHeight ? ` · ${jumpHeight}-ft high jump or fly` : jumpable ? " · jump or fly" : fly ? " · flight only" : ""}
              {burrow ? " · burrow only" : ""}
              {difficult || isDifficultArea(combat, from) || isDifficultArea(combat, to) ? " · difficult terrain" : ""}
              {blocksLineOfEffect || burrow ? " · blocks direct attacks and spells" : ""}</li>
          ))}
        </ul>
        {!setupPreview && <p className="muted small">Use Retreat at an exit to leave the encounter. Moving out of reach can provoke an opportunity attack.</p>}
      </details>
    </section>
  );
}
