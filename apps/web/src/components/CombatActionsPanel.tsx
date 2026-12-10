import { useState, type FormEvent } from "react";
import type { Character, CombatActionInput, CombatState } from "@dnd/shared";
import {
  CLASS_PRESETS,
  characterSpells,
  combatActionTargets,
  combatTurn,
  remainingSlots,
  spellSlotsFor,
  spendCombatAction,
  supportsCombatSpell,
} from "@dnd/rules-engine";

interface Props {
  character: Character;
  combat: CombatState;
  disabled: boolean;
  onAction: (input: CombatActionInput) => void;
}

export default function CombatActionsPanel({ character, combat, disabled, onAction }: Props) {
  const [choice, setChoice] = useState("attack");
  const [targetId, setTargetId] = useState("");
  const [chosenSlot, setChosenSlot] = useState(0);
  const turn = combatTurn(combat);
  const spells = characterSpells(character).filter(supportsCombatSpell);
  const spell = spells.find(({ key }) => key === choice);
  const budget = spendCombatAction(turn, spell);
  const targets = combatActionTargets(combat, spell);
  const target = targets.find(({ id }) => id === targetId);
  const slots = spell && spell.level > 0
    ? spellSlotsFor(character.className, character.level)
      .map((_, index) => index + 1)
      .filter((level) => level >= spell.level && remainingSlots(character, level) > 0)
    : [];
  const slotLevel = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  const noSlot = Boolean(spell && spell.level > 0 && slotLevel === undefined);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!target || disabled || !budget.ok || noSlot) return;
    onAction(spell
      ? { kind: "spell", turnId: turn.id, spell: spell.key, targetId: target.id, slotLevel }
      : { kind: "attack", turnId: turn.id, targetId: target.id });
  };

  return (
    <form className="combat-actions" onSubmit={submit} aria-label="Combat actions">
      <div className="combat-action-status">
        <strong>Combat actions</strong>
        <span>Action {turn.action ? "used" : "available"} · Bonus action {turn.bonusSpell ? "used" : "available"}</span>
      </div>
      <div className="combat-action-fields">
        <label className="field">
          <span>Action</span>
          <select disabled={disabled} value={choice} onChange={(event) => {
            setChoice(event.target.value);
            setTargetId("");
            setChosenSlot(0);
          }}>
            <option value="attack">Attack · {CLASS_PRESETS[character.className].weapon.name}</option>
            {spells.map((candidate) => (
              <option key={candidate.key} value={candidate.key}>
                {candidate.name} · {candidate.castingTime}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Target</span>
          <select disabled={disabled || !targets.length} value={target?.id ?? ""} onChange={(event) => setTargetId(event.target.value)} required>
            <option value="">{targets.length ? "Choose a target" : "No eligible targets"}</option>
            {targets.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.name}{candidate.id === character.id ? " (self)" : candidate.kind === "pc" ? " (ally)" : ""} · {candidate.hp}/{candidate.maxHp} HP
              </option>
            ))}
          </select>
        </label>
        {spell && spell.level > 0 && (
          <label className="field">
            <span>Spell slot</span>
            <select disabled={disabled || noSlot} value={slotLevel ?? ""} onChange={(event) => setChosenSlot(Number(event.target.value))}>
              {noSlot && <option value="">No remaining slots</option>}
              {slots.map((level) => (
                <option key={level} value={level}>Level {level} ({remainingSlots(character, level)} left)</option>
              ))}
            </select>
          </label>
        )}
      </div>
      {!budget.ok && <p className="muted small">{budget.error}</p>}
      <div className="decision-actions combat-action-buttons">
        <button className="primary-button" type="submit" disabled={disabled || !budget.ok || !target || noSlot}>
          {spell ? "Cast spell" : "Attack"}
        </button>
        <button className="ghost-button" type="button" disabled={disabled} onClick={() => onAction({ kind: "end-turn", turnId: turn.id })}>
          End turn
        </button>
      </div>
    </form>
  );
}
