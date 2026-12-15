import { useState } from "react";
import { classAbilityHelp } from "../class-ability-help";
import RuleHelp, { SpellHelp } from "./RuleHelp";
import { ABILITY_LABELS, type CampaignDifficulty, type Character, type Combatant, type CombatReactionInput, type PendingCombatReaction } from "@dnd/shared";
import { SHIELD_AC_BONUS, SPELLS, characterWeapon, counterspellSlots, formatModifier, hasImprovedDivineSmite, heroDifficultyClass, remainingSlots, savingThrowModifier, shieldSpellSlots } from "@dnd/rules-engine";
import DivineSmiteControls from "./DivineSmiteControls";
import StunningStrikeControl from "./StunningStrikeControl";

interface Props {
  reaction: PendingCombatReaction;
  target: Character;
  combatant?: Combatant;
  auraBonus?: number;
  resistanceAvailable?: boolean;
  attackerName: string;
  difficulty: CampaignDifficulty;
  isOwner: boolean;
  disabled: boolean;
  onRespond: (input: CombatReactionInput) => void;
}

export default function AttackReactionPanel({
  reaction, target, combatant, auraBonus = 0, resistanceAvailable, attackerName, difficulty, isOwner, disabled, onRespond,
}: Props) {
  const [chosenSlot, setChosenSlot] = useState(0);
  if (reaction.kind === "counterspell") {
    const slots = isOwner ? counterspellSlots(target) : [];
    const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
    return (
      <section className="combat-actions" aria-label="Counterspell reaction">
        <div className="rule-help-row"><strong>Counterspell</strong> <SpellHelp spell={SPELLS.counterspell} /></div>
        <p>{attackerName} is casting {SPELLS[reaction.spell].name} {reaction.slotLevel > 0 ? `(level ${reaction.slotLevel})` : "(cantrip)"}.</p>
        {isOwner && <label className="field">
          <span>Counterspell slot</span>
          <select value={slot ?? ""} disabled={disabled || !slots.length} onChange={(event) => setChosenSlot(Number(event.target.value))}>
            {!slots.length && <option value="">No slots available</option>}
            {slots.map((level) => <option key={level} value={level}>Level {level} ({remainingSlots(target, level)} left)</option>)}
          </select>
        </label>}
        {slot !== undefined && reaction.slotLevel > slot && <p className="small">Spellcasting ability check · DC {10 + reaction.slotLevel}</p>}
        <div className="decision-actions">
          {slot !== undefined && <button className="primary-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "counterspell", slotLevel: slot })}>Cast Counterspell</button>}
          <button className="ghost-button" type="button" disabled={disabled} onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
            {isOwner ? "Pass" : `Pass for ${target.name}`}
          </button>
        </div>
      </section>
    );
  }
  if (reaction.kind === "save") {
    return (
      <section className="combat-actions" aria-label="Saving throw details">
        <strong>{target.name} · {ABILITY_LABELS[reaction.ability]} save</strong>
        <p>{reaction.reason} · DC {heroDifficultyClass(reaction.dc, difficulty)}</p>
        <p>Your character sheet: d20 {formatModifier(savingThrowModifier(target, reaction.ability, combatant))}
          {auraBonus > 0 && ` · Aura of Protection +${auraBonus}`}</p>
        <button className="primary-button" type="button" disabled={disabled}
          onClick={() => onRespond({ id: reaction.id, response: "roll-save" })}>
          {isOwner ? "Roll saving throw" : `Roll for ${target.name}`}
        </button>
        {resistanceAvailable && (
          <button className="ghost-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "roll-save", useResistance: true })}>
            Roll with Resistance (1d4)
          </button>
        )}
      </section>
    );
  }
  if (reaction.kind === "opportunity") {
    const weapon = characterWeapon(target, combatant);
    if (reaction.hit) {
      return (
        <section className="combat-actions" aria-label="Opportunity attack damage">
          <p>{target.name} {reaction.hit.critical ? "scores a critical hit on" : "hits"} {attackerName} with {weapon.name}.</p>
          {!weapon.range && hasImprovedDivineSmite(target) && (
            <p>Improved Divine Smite adds {reaction.hit.critical ? "2d8" : "1d8"} radiant damage.</p>
          )}
          {isOwner && (
            <>
              <DivineSmiteControls character={target} critical={reaction.hit.critical} disabled={disabled}
                onSmite={(smiteSlot) => onRespond({ id: reaction.id, response: "roll-opportunity-damage", smiteSlot })} />
              <StunningStrikeControl character={target} disabled={disabled}
                onStun={() => onRespond({ id: reaction.id, response: "roll-opportunity-damage", stunningStrike: true })} />
            </>
          )}
          <button className="primary-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "roll-opportunity-damage" })}>Roll damage</button>
        </section>
      );
    }
    return (
      <section className="combat-actions" aria-label="Opportunity attack details">
        <p>{attackerName} is leaving {isOwner ? "your" : `${target.name}’s`} reach.</p>
        {isOwner && <p>Spend your reaction to attack with {weapon.name} ({formatModifier(weapon.attackBonus)} to hit), or pass.</p>}
        <div className="decision-actions">
          {isOwner && (
            <button className="primary-button" type="button" disabled={disabled || Boolean(weapon.range)}
              onClick={() => onRespond({ id: reaction.id, response: "opportunity-attack" })}>Make opportunity attack</button>
          )}
          <button className="ghost-button" type="button" disabled={disabled}
            onClick={() => onRespond({ id: reaction.id, response: "pass" })}>
            {isOwner ? "Pass" : `Pass for ${target.name}`}
          </button>
        </div>
      </section>
    );
  }
  const shield = reaction.kind === "shield";
  const label = shield ? "Shield reaction" : "Uncanny Dodge";
  const slots = isOwner && shield ? shieldSpellSlots(target) : [];
  const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  const critical = reaction.attack.natural === 20;
  const stillHits = reaction.attack.total >= reaction.targetAc + SHIELD_AC_BONUS;
  const incomingSpell = reaction.monsterSpell && SPELLS[reaction.monsterSpell.key].name;

  return (
    <section className="combat-actions" aria-label={label}>
      <div className="rule-help-row">
        <strong>{label}</strong>
        {isOwner && (shield
          ? <SpellHelp spell={SPELLS.shield} />
          : <RuleHelp name="Uncanny Dodge" description={classAbilityHelp.uncannyDodge} />)}
      </div>
      <p>
        {attackerName} rolled {reaction.attack.total}{incomingSpell ? ` with ${incomingSpell}` : ""} against {target.name}&rsquo;s AC {reaction.targetAc}.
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
