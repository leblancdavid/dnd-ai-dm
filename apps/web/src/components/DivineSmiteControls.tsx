import { useState } from "react";
import type { Character } from "@dnd/shared";
import { divineSmiteDice, divineSmiteSlots, remainingSlots } from "@dnd/rules-engine";
import { classAbilityHelp } from "../class-ability-help";
import RuleHelp from "./RuleHelp";

interface Props {
  character: Character;
  critical: boolean;
  disabled: boolean;
  onSmite: (slot: number) => void;
}

export default function DivineSmiteControls({ character, critical, disabled, onSmite }: Props) {
  const [chosenSlot, setChosenSlot] = useState(0);
  const slots = divineSmiteSlots(character);
  const slot = slots.includes(chosenSlot) ? chosenSlot : slots[0];
  if (slot === undefined) return null;

  return (
    <>
      <label className="field">
        <span>Divine Smite spell slot</span>
        <select value={slot} disabled={disabled} onChange={(event) => setChosenSlot(Number(event.target.value))}>
          {slots.map((level) => <option key={level} value={level}>Level {level} ({remainingSlots(character, level)} left)</option>)}
        </select>
      </label>
      <div className="rule-help-row">
        <p className="muted small">Add {divineSmiteDice(slot, critical)}d8 radiant damage, plus {critical ? "2d8" : "1d8"} against a fiend or undead.</p>
        <RuleHelp name="Divine Smite" description={classAbilityHelp.divineSmite} />
      </div>
      <button className="primary-button" type="button" disabled={disabled} onClick={() => onSmite(slot)}>
        Smite and roll damage
      </button>
    </>
  );
}
