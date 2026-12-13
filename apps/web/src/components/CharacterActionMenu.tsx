import { useState } from "react";
import { SKILL_LABELS, type Character } from "@dnd/shared";
import { characterSpells, characterWeapon, remainingSlots, spellSlotsFor } from "@dnd/rules-engine";

interface Props {
  character: Character;
  disabled: boolean;
  onChoose: (action: string) => void;
}

export default function CharacterActionMenu({ character, disabled, onChoose }: Props) {
  const [action, setAction] = useState("");
  const spells = characterSpells(character).filter(({ key, castingTime }) => key !== "message" && castingTime !== "reaction");
  const slotLevels = spellSlotsFor(character.className, character.level)
    .flatMap((_, index) => remainingSlots(character, index + 1) > 0 ? [index + 1] : []);
  const weapon = characterWeapon(character);

  return (
    <details className="character-action-menu">
      <summary>Character actions</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        const selection = new FormData(event.currentTarget).get("action");
        if (!disabled && typeof selection === "string" && selection) onChoose(selection);
      }}>
        <label className="field">
          <span>Choose an action for {character.name}</span>
          <select name="action" disabled={disabled} value={action} onChange={(event) => setAction(event.target.value)}>
            <option value="">Choose a spell, skill, or weapon…</option>
            {spells.length > 0 && (
              <optgroup label="Cast a spell">
                {spells.map((spell) => {
                  const slot = slotLevels.find((level) => level >= spell.level);
                  const unavailable = spell.level > 0 && slot === undefined;
                  const slotText = spell.level === 0 ? "cantrip" : unavailable ? "no slots left" : `level ${slot} slot`;
                  const casting = spell.level > 0 && slot !== undefined ? ` using a level ${slot} slot` : "";
                  return (
                    <option key={spell.key} disabled={unavailable} value={`I cast ${spell.name}${casting}.`}>
                      {spell.name} ({slotText})
                    </option>
                  );
                })}
              </optgroup>
            )}
            {character.skills.length > 0 && (
              <optgroup label="Use a proficient skill">
                {character.skills.map((skill) => (
                  <option key={skill} value={`I use ${SKILL_LABELS[skill]}.`}>{SKILL_LABELS[skill]}</option>
                ))}
              </optgroup>
            )}
            <optgroup label="Use equipment">
              <option value={`I use my ${weapon.name.toLowerCase()}.`}>{weapon.name}</option>
            </optgroup>
          </select>
        </label>
        <button className="ghost-button" type="submit" disabled={disabled || !action}>Draft action</button>
      </form>
    </details>
  );
}
