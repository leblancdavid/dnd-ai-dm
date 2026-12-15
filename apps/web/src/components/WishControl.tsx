import { useState } from "react";
import type { Character, CombatActionInput, Combatant, CombatState } from "@dnd/shared";
import { combatActionTargets, combatSpellSlotLevels, combatTurn, encounterEffectDistance, SPELLS, spellAreaOrigins, spellRangeFeet, spellTargetCount,
  spellUsesZones, spendCombatAction, wishCanDuplicate } from "@dnd/rules-engine";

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
  const targets = spell && (!zoned || group) ? combatActionTargets(combat, spell).filter((creature) =>
    Boolean(spell.areaRadiusFeet) || (encounterEffectDistance(combat, actor, creature) ?? 0) <= (spellRangeFeet(spell) ?? 0)) : [];
  const origins = spell && zoned ? spellAreaOrigins(combat, actor, spell) : [];
  const targetIds = selection.filter((id) => targets.some((creature) => creature.id === id));
  const valid = spell && (!zoned || origins.some(({ id }) => id === zone)) && (!group && zoned || targetIds.length);
  const slots = combatSpellSlotLevels(character, SPELLS.wish);
  return <fieldset className="combat-action-fields" disabled={disabled || !spendCombatAction(turn, SPELLS.wish).ok || !slots.includes(9)}>
    <legend>Wish · duplicate a spell</legend>
    <label className="field"><span>Duplicate spell</span><select value={choice} onChange={(event) => {
      setChoice(event.target.value); setSelection([]); setZone("");
    }}><option value="">Choose a spell</option>{choices.map(({ key, name, level }) =>
      <option key={key} value={key}>{name} (level {level})</option>)}</select></label>
    {zoned && <label className="field"><span>Encounter zone</span><select value={zone} onChange={(event) => setZone(event.target.value)}>
      <option value="">Choose a zone</option>{origins.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
    </select></label>}
    {targets.length > 0 && <label className="field"><span>{group ? "Creatures (use Ctrl or Command to select multiple)" : "Creature"}</span>
      <select multiple={Boolean(group && group.kind !== "darts" && group.kind !== "rays")}
        value={group && group.kind !== "darts" && group.kind !== "rays" ? targetIds : targetIds[0] ?? ""}
        onChange={(event) => setSelection(Array.from(event.target.selectedOptions, ({ value }) => value).filter(Boolean))}>
        {!group && <option value="">Choose a creature</option>}
        {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>}
    <button type="button" className="ghost-button" disabled={!valid} onClick={() => spell && onAction({
      kind: "wish-duplicate", spell: spell.key, turnId: turn.id,
      zoneId: zoned ? zone : undefined, targetId: !group ? targetIds[0] : undefined,
      targetIds: group ? group.kind === "darts" || group.kind === "rays"
        ? Array<string>(spellTargetCount(spell, character.level, spell.level)).fill(targetIds[0]) : targetIds : undefined,
    })}>Cast Wish</button>
  </fieldset>;
}
