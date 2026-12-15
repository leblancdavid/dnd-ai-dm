import { useState } from "react";
import type { Character, CombatActionInput, Combatant, CombatState } from "@dnd/shared";
import {
  activeWard, banishableType, canTargetCombatant, combatTurn, encounterEffectDistance, isCombatTarget, isConcentratingOn,
  sphereAround, sphereRollZones, spendCombatAction, spendWeaponAttack, wallPanelTargets, SPELLS,
} from "@dnd/rules-engine";

export default function DefensiveMagicControl({ character, actor, combat, disabled, onAction, wallsOnly }: {
  character: Character;
  actor: Combatant;
  combat: CombatState;
  disabled: boolean;
  wallsOnly: boolean;
  onAction: (input: CombatActionInput) => void;
}) {
  const [choice, setChoice] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const turn = combatTurn(combat);
  if (wallsOnly) {
    const panels = wallPanelTargets(combat, actor, character);
    return panels.length > 0 && <fieldset className="combat-action-fields" disabled={disabled || !spendWeaponAttack(turn, character).ok}>
      <legend>Wall panels</legend>
      {panels.map(({ area, zone, hp, maxHp }) => <button type="button" className="ghost-button" key={`${area.sourceId}:${area.originId}:${zone.id}`}
        onClick={() => onAction({ kind: "defensive-magic", turnId: turn.id,
          use: { kind: "attack-wall", sourceId: area.sourceId, originId: area.originId, zoneId: zone.id },
        })}>Attack panel at {zone.name} ({hp}/{maxHp} HP)</button>)}
    </fieldset>;
  }
  const blocked = disabled || !spendCombatAction(turn).ok || turn.control !== undefined;
  const bond = combat.combatants.some((target) => activeWard(combat, target, "warding_bond")?.sourceId === actor.id);
  const sphere = sphereAround(combat, actor);
  const dispel = isConcentratingOn(actor, "dispel_evil_and_good");
  if (!bond && !sphere && !dispel) return null;
  const zones = sphere ? sphereRollZones(combat, actor) : [];
  const targets = dispel ? combat.combatants.filter((target) => isCombatTarget(target) &&
    canTargetCombatant(combat, actor, target, SPELLS.dispel_magic) && (encounterEffectDistance(combat, actor, target) ?? 0) <= 5) : [];
  const selected = targets.find(({ id }) => id === choice) ?? targets[0];
  return <fieldset className="combat-action-fields" disabled={blocked}>
    <legend>Active defensive magic</legend>
    {bond && <button type="button" className="ghost-button" onClick={() => onAction({
      kind: "defensive-magic", turnId: turn.id, use: { kind: "dismiss-bond" },
    })}>Dismiss Warding Bond (action)</button>}
    {zones.map(({ id, name }) => <button type="button" className="ghost-button" key={id} onClick={() => onAction({
      kind: "defensive-magic", turnId: turn.id, use: { kind: "roll-sphere", zoneId: id },
    })}>Roll sphere to {name} (action)</button>)}
    {selected && <>
      <label className="field"><span>Dispel Evil and Good target</span>
        <select value={selected.id} onChange={(event) => { setChoice(event.target.value); setConfirmed(false); }}>
          {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <button type="button" className="ghost-button" onClick={() => onAction({
        kind: "defensive-magic", turnId: turn.id, use: { kind: "break-enchantment", targetId: selected.id },
      })}>Break enchantment (action)</button>
      {banishableType(selected) && <>
        <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          The DM confirms this creature is away from its home plane.
        </label>
        <button type="button" className="ghost-button" disabled={!confirmed} onClick={() => onAction({
          kind: "defensive-magic", turnId: turn.id, use: { kind: "dismiss-outsider", targetId: selected.id, awayFromHome: true },
        })}>Attempt dismissal (action)</button>
      </>}
    </>}
  </fieldset>;
}
