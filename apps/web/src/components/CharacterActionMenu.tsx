import { useState } from "react";
import { SKILL_LABELS, type Character } from "@dnd/shared";
import { canCastAsRitual, characterSpells, characterWeapon, combatSpellSlotLevels, EXPLORATION_CANTRIP_EFFECTS, mysticArcanumStatus,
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
  const [ritual, setRitual] = useState(false);
  const spellOptions = characterSpells(character)
     .filter(({ key, castingTime }) => key !== "message" && key !== "mass_heal" && castingTime !== "reaction")
    .map((spell) => {
      const arcanum = mysticArcanumStatus(character, spell);
      const slots = combatSpellSlotLevels(character, spell);
      const [slot] = slots;
      const ritualEligible = canCastAsRitual(character, spell);
      const unavailable = spell.level > 0 && slot === undefined && !ritualEligible;
      const slotText = arcanum ? `Mystic Arcanum · ${arcanum}`
        : spell.level === 0 ? "cantrip" : slot !== undefined ? `level ${slot} slot` : ritualEligible ? "ritual only" : "no slots left";
      const casting = arcanum ? " using Mystic Arcanum"
        : spell.level > 0 && slot !== undefined ? ` using a level ${slot} slot` : "";
       const value = spell.explorationEffects || spell.ritual ? spell.key : spell.key === "prayer_of_healing"
         ? `I spend 10 minutes casting Prayer of Healing${casting} on: ` : `I cast ${spell.name}${casting}.`;
      return { spell, value, slotText, unavailable, slot, slots, ritualEligible };
    });
  const selected = spellOptions.find(({ value }) => value === action);
  const selectedSpell = selected?.spell;
  const ritualSpell = selectedSpell?.ritual;
  const castingAsRitual = Boolean(selected?.ritualEligible && (ritual || selected.slot === undefined));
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
        const form = new FormData(event.currentTarget);
        const selection = form.get("action");
        if (disabled || typeof selection !== "string" || !selection) return;
        if (ritualSpell && selected && detail.trim()) {
          const method = castingAsRitual ? "as a ritual" : `using a level ${form.get("slot") ?? selected.slot} slot`;
          const alarmMode = form.get("alarm-mode");
          const alarmWidth = form.get("alarm-width");
          const exceptions = form.get("alarm-exceptions");
          const cargo = form.get("cargo-weight");
          const recipients = form.get("recipients");
          const destination = form.get("destination");
          const details = [
            alarmMode && `Use a ${alarmMode} alarm.`,
            alarmWidth && `The warded area is ${alarmWidth} feet across.`,
            exceptions && `Exempt: ${exceptions}.`,
            cargo && `The disk will carry ${cargo} pounds.`,
            recipients && `Willing recipients: ${recipients}.`,
            destination && `Deliver to ${form.get("recipient")} at ${destination}. Message: “${form.get("message")}”`,
            ritualSpell.component && `I have ${ritualSpell.component}.`,
          ].filter(Boolean).join(" ");
          onChoose(`I cast ${selected.spell.name} ${method}: ${detail.trim()}.${details ? ` ${details}` : ""}`);
        } else if (!ritualSpell && !explorationSpell) onChoose(selection);
        else if (explorationSpell && selectedEffect && detail.trim()) {
          onChoose(`I cast ${explorationSpell.name} to ${selectedEffect.label.toLowerCase()}: ${detail.trim()}`);
        }
      }}>
        <label className="field">
          <span>Choose an action for {character.name}</span>
          <select name="action" disabled={disabled} value={action} onChange={(event) => {
            setAction(event.target.value);
            setEffect(undefined);
            setDetail("");
            setRitual(false);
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
        {ritualSpell && selected && (
          <div key={selected.spell.key}>
            {selected.ritualEligible && (
              <label>
                <input type="checkbox" checked={castingAsRitual} disabled={disabled || selected.slot === undefined}
                  onChange={(event) => setRitual(event.target.checked)} />
                Cast as a ritual (no slot, {ritualSpell.castingMinutes + 10} min)
              </label>
            )}
            {ritualSpell.extraMinutesPerSlot && !castingAsRitual && selected.slots.length > 1 && (
              <label className="field">
                <span>Spell slot</span>
                <select name="slot" disabled={disabled}>
                  {selected.slots.map((level) => <option key={level} value={level}>Level {level}</option>)}
                </select>
              </label>
            )}
            <label className="field">
              <span>{ritualSpell.targetLabel}</span>
              <input disabled={disabled} value={detail} maxLength={160} required onChange={(event) => setDetail(event.target.value)} />
            </label>
            {ritualSpell.spell === "alarm" && <>
              <label className="field">
                <span>Alarm type</span>
                <select name="alarm-mode" disabled={disabled}>
                  <option value="mental">Mental</option><option value="audible">Audible</option>
                </select>
              </label>
              <label className="field"><span>Area width in feet (leave blank for a door or window)</span>
                <input name="alarm-width" type="number" min={1} max={20} disabled={disabled} />
              </label>
              <label className="field"><span>Creatures exempt from the alarm</span>
                <input name="alarm-exceptions" maxLength={160} disabled={disabled} />
              </label>
            </>}
            {ritualSpell.spell === "floating_disk" && <label className="field"><span>Initial cargo weight in pounds</span>
              <input name="cargo-weight" type="number" min={0} max={500} disabled={disabled} />
            </label>}
            {ritualSpell.recipientLimit && <label className="field">
              <span>Willing recipients (up to {ritualSpell.recipientLimit}, separated by commas)</span>
              <input name="recipients" maxLength={ritualSpell.recipientLimit * 82} required disabled={disabled} />
            </label>}
            {ritualSpell.spell === "animal_messenger" && <>
              <label className="field"><span>Destination you have visited</span>
                <input name="destination" maxLength={160} required disabled={disabled} />
              </label>
              <label className="field"><span>Description of the recipient</span>
                <input name="recipient" maxLength={160} required disabled={disabled} />
              </label>
              <label className="field"><span>Public message (up to 25 words)</span>
                <input name="message" maxLength={500} pattern="\s*\S+(?:\s+\S+){0,24}\s*" required disabled={disabled} />
              </label>
            </>}
            {ritualSpell.component && <label>
              <input type="checkbox" required disabled={disabled} /> I have {ritualSpell.component}.
            </label>}
          </div>
        )}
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
          disabled={disabled || !action || Boolean(explorationSpell && (!selectedEffect || !detail.trim())) ||
            Boolean(ritualSpell && !detail.trim())}>Draft action</button>
      </form>
    </details>
  );
}
