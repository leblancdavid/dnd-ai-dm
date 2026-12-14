import { useState } from "react";
import type { Character, Combatant, CombatState, CombatActionInput } from "@dnd/shared";
import { abilityModifier, breathWeaponDice, breathWeaponOptions, draconicAncestry } from "@dnd/rules-engine";

export default function BreathWeaponControl({ combat, actor, character, disabled, onBreathe }: {
  combat: CombatState;
  actor: Combatant;
  character: Character;
  disabled: boolean;
  onBreathe: (aim: Extract<CombatActionInput, { kind: "breath-weapon" }>["aim"]) => void;
}) {
  const [choice, setChoice] = useState("");
  const ancestry = draconicAncestry(character.lineage);
  if (!ancestry || actor.wildShape) return null;
  const options = breathWeaponOptions(combat, actor);
  const selected = options.find(({ id }) => id === choice) ?? options[0];
  const spent = character.supplies?.breathWeaponSpent;
  const dice = breathWeaponDice(character.level);
  const dc = 8 + character.proficiencyBonus + abilityModifier(character.abilities.con);
  const area = ancestry.shape === "line" ? "30 ft line" : "15 ft cone";

  return (
    <fieldset disabled={disabled || spent || !selected}>
      <legend>Breath Weapon</legend>
      <p className="small">{dice}d6 {ancestry.damageType} · {area} · DC {dc} {ancestry.save.toUpperCase()} save for half</p>
      <label className="field">
        <span>{combat.layout ? "Direction" : "Target"}</span>
        <select value={selected?.id ?? ""} onChange={(event) => setChoice(event.target.value)}>
          {!selected && <option value="">No target in range</option>}
          {options.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
        </select>
      </label>
      {selected?.zones.length ? (
        <p className="small">Affects all creatures in {combat.layout?.zones.filter(({ id }) => selected.zones.includes(id)).map(({ name }) => name).join(", ")}.</p>
      ) : null}
      <button type="button" className="ghost-button" onClick={() => selected && onBreathe(selected.aim)}>
        {spent ? "Breath Weapon (rest to restore)" : "Use Breath Weapon (action)"}
      </button>
    </fieldset>
  );
}
