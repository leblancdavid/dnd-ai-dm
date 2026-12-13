import { useState } from "react";
import { SKILL_LABELS, type Character } from "@dnd/shared";
import { characterSpells, characterWeapon, EXPLORATION_CANTRIP_EFFECTS, remainingSlots, spellSlotsFor,
  type ExplorationCantripEffect } from "@dnd/rules-engine";
import { SpellHelp } from "./RuleHelp";

interface Props {
  character: Character;
  disabled: boolean;
  onChoose: (action: string) => void;
}

export default function CharacterActionMenu({ character, disabled, onChoose }: Props) {
  const [action, setAction] = useState("");
  const [effect, setEffect] = useState<ExplorationCantripEffect>();
  const [detail, setDetail] = useState("");
  const slotLevels = spellSlotsFor(character.className, character.level)
    .flatMap((_, index) => remainingSlots(character, index + 1) > 0 ? [index + 1] : []);
  const spellOptions = characterSpells(character)
    .filter(({ key, castingTime }) => key !== "message" && castingTime !== "reaction")
    .map((spell) => {
      const slot = slotLevels.find((level) => level >= spell.level);
      const unavailable = spell.level > 0 && slot === undefined;
      const slotText = spell.level === 0 ? "cantrip" : unavailable ? "no slots left" : `level ${slot} slot`;
      const casting = spell.level > 0 && slot !== undefined ? ` using a level ${slot} slot` : "";
      const value = spell.explorationEffects ? spell.key : `I cast ${spell.name}${casting}.`;
      return { spell, value, slotText, unavailable };
    });
  const selectedSpell = spellOptions.find(({ value }) => value === action)?.spell;
  const explorationSpell = selectedSpell?.explorationEffects ? selectedSpell : undefined;
  const effects = explorationSpell?.explorationEffects ?? [];
  const effectKey = effects.length === 1 ? effects[0] : effect;
  const selectedEffect = effectKey && effects.includes(effectKey) ? EXPLORATION_CANTRIP_EFFECTS[effectKey] : undefined;
  const weapon = characterWeapon(character);

  return (
    <details className="character-action-menu">
      <summary>Character actions</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        const selection = new FormData(event.currentTarget).get("action");
        if (disabled || typeof selection !== "string" || !selection) return;
        if (!explorationSpell) onChoose(selection);
        else if (selectedEffect && detail.trim()) {
          onChoose(`I cast ${explorationSpell.name} to ${selectedEffect.label.toLowerCase()}: ${detail.trim()}`);
        }
      }}>
        <label className="field">
          <span>Choose an action for {character.name}</span>
          <select name="action" disabled={disabled} value={action} onChange={(event) => {
            setAction(event.target.value);
            setEffect(undefined);
            setDetail("");
          }}>
            <option value="">Choose a spell, skill, or weapon…</option>
            {spellOptions.length > 0 && (
              <optgroup label="Cast a spell">
                {spellOptions.map(({ spell, value, slotText, unavailable }) => (
                  <option key={spell.key} disabled={unavailable} value={value}>{spell.name} ({slotText})</option>
                ))}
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
        {selectedSpell && <div className="rule-help-row">
          <span className="small">{selectedSpell.name}</span> <SpellHelp spell={selectedSpell} />
        </div>}
        {explorationSpell && (
          <>
            <label className="field">
              <span>Effect</span>
              <select disabled={disabled} value={selectedEffect ? effectKey : ""} required
                onChange={(event) => setEffect(effects.find((key) => key === event.target.value))}>
                <option value="">Choose an effect</option>
                {effects.map((key) => (
                  <option key={key} value={key}>{EXPLORATION_CANTRIP_EFFECTS[key].label}</option>
                ))}
              </select>
            </label>
            {selectedEffect && <p className="muted small">{explorationSpell.range}. {selectedEffect.rule}</p>}
            <label className="field">
              <span>Target or effect details</span>
              <input disabled={disabled} value={detail} maxLength={160} required onChange={(event) => setDetail(event.target.value)} />
            </label>
          </>
        )}
        <button className="ghost-button" type="submit"
          disabled={disabled || !action || Boolean(explorationSpell && (!selectedEffect || !detail.trim()))}>Draft action</button>
      </form>
    </details>
  );
}
