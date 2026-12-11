import { useState } from "react";
import type { Character, CombatReactionInput, PendingCombatReaction } from "@dnd/shared";
import { SHIELD_AC_BONUS, remainingSlots, shieldSpellSlots } from "@dnd/rules-engine";

interface Props {
  reaction: PendingCombatReaction;
  target: Character;
  attackerName: string;
  isOwner: boolean;
  disabled: boolean;
  onRespond: (input: CombatReactionInput) => void;
}

export default function AttackReactionPanel({ reaction, target, attackerName, isOwner, disabled, onRespond }: Props) {
  const [chosenSlot, setChosenSlot] = useState(0);
  const shield = reaction.kind === "shield";
  const label = shield ? "Shield reaction" : "Uncanny Dodge";
  const slots = isOwner && shield ? shieldSpellSlots(target) : [];
  const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  const critical = reaction.attack.natural === 20;
  const stillHits = reaction.attack.total >= reaction.targetAc + SHIELD_AC_BONUS;

  return (
    <section className="combat-actions" aria-label={label}>
      <strong>{label}</strong>
      <p>
        {attackerName} rolled {reaction.attack.total} against {target.name}&rsquo;s AC {reaction.targetAc}.
        {shield && critical && " A natural 20 still hits through Shield."}
        {shield && !critical && stillHits && " This roll still hits through Shield."}
      </p>
      {isOwner && shield && (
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
      {isOwner && !shield && <p className="muted small">Use your reaction to halve this attack’s damage.</p>}
      <div className="decision-actions">
        {slot !== undefined && (
          <button className="primary-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "cast", slotLevel: slot })}>
            Cast Shield
          </button>
        )}
        {isOwner && !shield && (
          <button className="primary-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "uncanny-dodge" })}>
            Use Uncanny Dodge
          </button>
        )}
        <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
          {isOwner ? "Pass" : `Pass for ${target.name}`}
        </button>
      </div>
    </section>
  );
}
