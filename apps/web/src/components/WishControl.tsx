import { useState } from "react";
import type { Character, CombatActionInput, Combatant, CombatState } from "@dnd/shared";
import { combatActionTargets, combatSpellSlotLevels, combatTargetBlocker, combatTurn, encounterEffectDistance, SPELLS,
  spellAreaOrigins, spellAreaTargets, spellRangeFeet, spellTargetCount, spellUsesZones, spendCombatAction,
  validateSpellGroupTargets, wishCanDuplicate } from "@dnd/rules-engine";

const choices = Object.values(SPELLS).filter(wishCanDuplicate).sort((a, b) => a.name.localeCompare(b.name));

export default function WishControl({ character, actor, combat, disabled, onAction }: {
  character: Character;
  actor: Combatant;
  combat: CombatState;
  disabled: boolean;
  onAction: (input: CombatActionInput) => void;
}) {
  const [choice, setChoice] = useState("");
  const [selection, setSelection] = useState<string[]>([]);
  const [zone, setZone] = useState("");
  const turn = combatTurn(combat);
  const spell = choices.find(({ key }) => key === choice);
  const zoned = spellUsesZones(spell);
  const group = spell?.group;
  const origins = spell && zoned ? spellAreaOrigins(combat, actor, spell) : [];
  const origin = origins.find(({ id }) => id === zone);
  const targets = !spell ? [] : zoned
    ? group && origin ? spellAreaTargets(combat, origin.id, spell, spell.level)
      .filter((creature) => !combatTargetBlocker(combat, actor, creature, spell)) : []
    : combatActionTargets(combat, spell).filter((creature) =>
      (encounterEffectDistance(combat, actor, creature) ?? 0) <= (spellRangeFeet(spell) ?? 0));
  const targetIds = selection.filter((id) => targets.some((creature) => creature.id === id));
  const repeatTarget = group?.kind === "darts" || group?.kind === "rays";
  const recipients = spell && repeatTarget && targetIds.length
    ? Array<string>(spellTargetCount(spell, character.level, spell.level)).fill(targetIds[0]) : targetIds;
  const groupError = spell && group && validateSpellGroupTargets(combat, character, spell, spell.level, recipients, origin?.id);
  const valid = spell && (!zoned || origin) && (group ? !groupError : zoned || targetIds.length > 0);
  const slots = combatSpellSlotLevels(character, SPELLS.wish);
  return <fieldset className="combat-action-fields" disabled={disabled || !spendCombatAction(turn, SPELLS.wish).ok || !slots.includes(9)}>
    <legend>Wish · duplicate a spell</legend>
    <label className="field"><span>Duplicate spell</span><select value={choice} onChange={(event) => {
      setChoice(event.target.value); setSelection([]); setZone("");
    }}><option value="">Choose a spell</option>{choices.map(({ key, name, level }) =>
      <option key={key} value={key}>{name} (level {level})</option>)}</select></label>
    {zoned && <label className="field"><span>Encounter zone</span><select value={zone} onChange={(event) => {
      setZone(event.target.value); setSelection([]);
    }}>
      <option value="">Choose a zone</option>{origins.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>}
    {targets.length > 0 && <label className="field"><span>{group && !repeatTarget ? "Creatures (use Ctrl or Command to select multiple)" : "Creature"}</span>
      <select multiple={Boolean(group && !repeatTarget)}
        value={group && !repeatTarget ? targetIds : targetIds[0] ?? ""}
        onChange={(event) => setSelection(Array.from(event.target.selectedOptions, ({ value }) => value).filter(Boolean))}>
        {(!group || repeatTarget) && <option value="">Choose a creature</option>}
        {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    {groupError && targetIds.length > 0 && <p className="small">{groupError}</p>}
    <button type="button" className="ghost-button" disabled={!valid} onClick={() => spell && onAction({
      kind: "wish-duplicate", spell: spell.key, turnId: turn.id,
      zoneId: zoned ? zone : undefined, targetId: !group ? targetIds[0] : undefined,
      targetIds: group ? recipients : undefined,
    })}>Cast Wish</button>
  </fieldset>;
}
