import { useState } from "react";
import type { Character, PendingShieldReaction, ShieldReactionInput } from "@dnd/shared";
import { SHIELD_AC_BONUS, remainingSlots, shieldSpellSlots } from "@dnd/rules-engine";

interface Props {
  reaction: PendingShieldReaction;
  target: Character;
  attackerName: string;
  isOwner: boolean;
  disabled: boolean;
  onRespond: (input: ShieldReactionInput) => void;
}

export default function ShieldReactionPanel({ reaction, target, attackerName, isOwner, disabled, onRespond }: Props) {
  const [chosenSlot, setChosenSlot] = useState(0);
  const slots = isOwner ? shieldSpellSlots(target) : [];
  const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  const critical = reaction.attack.natural === 20;
  const stillHits = reaction.attack.total >= reaction.targetAc + SHIELD_AC_BONUS;

  return (
    <section className="combat-actions" aria-label="Shield reaction">
      <strong>Shield reaction</strong>
      <p>
        {attackerName} rolled {reaction.attack.total} against {target.name}&rsquo;s AC {reaction.targetAc}.
        {critical && " A natural 20 still hits through Shield."}
        {!critical && stillHits && " This roll still hits through Shield."}
      </p>
      {isOwner && (
        <>
          <p className="muted small">Shield adds +{SHIELD_AC_BONUS} AC against this attack and until your next turn.</p>
          <label className="field">
            <span>Spell slot</span>
            <select value={slot ?? ""} disabled={disabled || !slots.length} onChange={(event) => setChosenSlot(Number(event.target.value))}>
              {!slots.length && <option value="">No slots available</option>}
              {slots.map((level) => <option key={level} value={level}>Level {level} ({remainingSlots(target, level)} left)</option>)}
            </select>
          </label>
        </>
      )}
      <div className="decision-actions">
        {slot !== undefined && (
          <button className="primary-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "cast", slotLevel: slot })}>
            Cast Shield
          </button>
        )}
        <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
          {isOwner ? "Pass" : `Pass for ${target.name}`}
        </button>
      </div>
    </section>
  );
}
