import { useState } from "react";
import { combatantReadiness, type Character, type Combatant, type CombatState } from "@dnd/shared";
import {
  canLocateCombatant,
  canSenseInvisibleCreature,
  canUseBlindsense,
  combatEnemyActions,
  encounterDestinations,
  encounterDistance,
  isCombatTarget,
  opportunityAttackers,
  partySide,
  placeCombatant,
  characterSpells,
} from "@dnd/rules-engine";

interface Props {
  character: Character;
  combat: CombatState;
  actor: Combatant;
  enemyLabels: ReadonlyMap<string, string>;
  disabled: boolean;
  onChoose: (action: string, enemyId: string) => void;
  onMove: (zoneId: string) => void;
}

export function combatEnemyLabels(combat: CombatState): Map<string, string> {
  const byName = new Map<string, string[]>();
   for (const actor of combat.combatants) {
     if (partySide(actor)) continue;
     const { id, name } = actor;
    const group = byName.get(name) ?? [];
    group.push(id);
    byName.set(name, group);
  }
  const labels = new Map<string, string>();
  for (const [name, ids] of byName) {
    ids.forEach((id, index) => labels.set(id, ids.length > 1 ? `${name} ${index + 1}` : name));
  }
  return labels;
}

export default function CombatEnemyOptions({ character, combat, actor, enemyLabels, disabled, onChoose, onMove }: Props) {
  const [expanded, setExpanded] = useState("");
  const enemies = combat.combatants.filter((enemy) =>
     !partySide(enemy) && isCombatTarget(enemy) && canLocateCombatant(combat, actor, enemy),
  );
  if (!enemies.length) return null;

  const selected = enemies.find(({ id }) => id === expanded);
  return (
    <section className="combat-enemy-options" aria-label="Enemy options">
      <strong>Enemies</strong>
      <ul className="combat-enemy-list">
        {enemies.map((enemy) => {
          const zone = combat.layout?.zones.find(({ id }) => id === enemy.zoneId);
          const distance = encounterDistance(combat, actor, enemy);
          const distanceLabel = distance === 0 ? "Same zone"
            : distance !== null && Number.isFinite(distance) ? `${distance} ft away` : "Distance unknown";
          const open = selected?.id === enemy.id;
          return (
            <li key={enemy.id}>
              <button className="ghost-button combat-enemy-toggle" type="button" aria-expanded={open}
                onClick={() => setExpanded(open ? "" : enemy.id)}>
                <strong>{enemyLabels.get(enemy.id)}</strong>
                 <span className="muted small">
                   {combatantReadiness(enemy)} · {zone && `${zone.name} · `}{distanceLabel}
                   {canUseBlindsense(combat, actor, enemy) && " · Sensed by Blindsense"}
                   {canSenseInvisibleCreature(combat, actor, enemy) && " · Located by Feral Senses"}
                 </span>
              </button>
              {open && (
                <EnemyDetails character={character} combat={combat} actor={actor} enemy={enemy}
                  enemyLabels={enemyLabels} disabled={disabled} onChoose={onChoose} onMove={onMove} />
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function EnemyDetails({ character, combat, actor, enemy, enemyLabels, disabled, onChoose, onMove }:
  Props & { enemy: Combatant }) {
  const actions = combatEnemyActions(combat, character, actor, enemy);
  const descriptions = new Map<string, string>(characterSpells(character).map(({ key, description }) => [key, description]));
  const available = actions.filter(({ blocker }) => !blocker);
  const blocked = actions.filter(({ blocker }) => blocker);
  const approaches = blocked.length ? encounterDestinations(combat, actor).flatMap((path) => {
    const afterMove = placeCombatant(combat, actor, path.zoneId);
    const opened = combatEnemyActions(afterMove, character, { ...actor, zoneId: path.zoneId }, enemy)
      .filter(({ key, blocker }) => !blocker && blocked.some((action) => action.key === key));
    return opened.length ? [{ ...path, opened }] : [];
  }).sort((a, b) => a.moveCost - b.moveCost) : [];

  return (
    <div className="combat-enemy-details">
      <strong>Available now</strong>
      {available.length === 0 && <p className="muted small">No attacks or spells available against this enemy right now.</p>}
      {available.length > 0 && (
        <ul>
          {available.map(({ key, name, cost, note }) => (
            <li key={key}>
              <button className="ghost-button" type="button" disabled={disabled}
                onClick={() => onChoose(key, enemy.id)}>
                Choose {name}
              </button>
              <span className="muted small"> · {cost}{note && ` · ${note}`}</span>
              {descriptions.has(key) && <p className="combat-action-detail small">{descriptions.get(key)}</p>}
            </li>
          ))}
        </ul>
      )}
      {blocked.length > 0 && (
        <>
          <strong>Unavailable</strong>
          <ul className="muted small">
            {blocked.map(({ key, name, blocker }) => <li key={key}>{name} · {blocker}</li>)}
          </ul>
        </>
      )}
      {approaches.length > 0 && (
        <>
          <strong>Get into range or find a clear shot</strong>
          <ul>
            {approaches.map(({ zoneId, name, feet, moveCost, movement, climb, swim, opened }) => {
              const threats = opportunityAttackers(combat, actor, zoneId).map(({ enemy: attacker }) =>
                canLocateCombatant(combat, actor, attacker) ? enemyLabels.get(attacker.id) ?? attacker.name : "a hidden enemy");
              return (
                <li key={zoneId}>
                  <button className="ghost-button" type="button" disabled={disabled || moveCost > movement}
                    onClick={() => onMove(zoneId)}>
                    {climb ? "Climb to" : swim ? "Swim to" : "Move to"} {name} · {feet} ft{moveCost > feet && ` (${moveCost} ft movement)`}
                  </button>
                  <div className="muted small">
                    Opens up {opened.map((action) => action.name).join(", ")}.
                    {moveCost > movement && ` Needs ${moveCost - movement} ft more movement.`}
                    {threats.length > 0 && ` Provokes opportunity attacks from ${threats.join(", ")}.`}
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
