import { useState } from "react";
import type { Character, FlexibleCastingInput } from "@dnd/shared";
import { FLEXIBLE_CASTING_COSTS, remainingSlots, sorceryPointLimit, sorceryPointsRemaining, spellSlotCapacity } from "@dnd/rules-engine";

export default function FlexibleCastingControls({ character, disabled, onConvert }: {
  character: Character;
  disabled: boolean;
  onConvert: (conversion: FlexibleCastingInput) => void;
}) {
  const [selection, setSelection] = useState("");
  const limit = sorceryPointLimit(character);
  if (!limit) return null;

  const points = sorceryPointsRemaining(character);
  const creates: FlexibleCastingInput[] = FLEXIBLE_CASTING_COSTS.flatMap((cost, index) =>
    cost <= points ? [{ direction: "create", slotLevel: index + 1 }] : []);
  const converts: FlexibleCastingInput[] = points === limit ? [] : spellSlotCapacity(character).flatMap((_, index) =>
    remainingSlots(character, index + 1) > 0 ? [{ direction: "convert", slotLevel: index + 1 }] : []);
  const key = ({ direction, slotLevel }: FlexibleCastingInput) => `${direction}-${slotLevel}`;
  const options = [...creates, ...converts];
  const chosen = options.find((option) => key(option) === selection) ?? options[0];

  return (
    <fieldset disabled={disabled || character.hp <= 0 || !chosen}>
      <legend>Flexible Casting · Sorcery points {points}/{limit}</legend>
      <label className="field">
        <span>Conversion</span>
        <select value={chosen ? key(chosen) : ""} onChange={(event) => setSelection(event.target.value)}>
          {!chosen && <option value="">No conversions available</option>}
          {creates.map((option) => (
            <option key={key(option)} value={key(option)}>
              Create level {option.slotLevel} slot (spend {FLEXIBLE_CASTING_COSTS[option.slotLevel - 1]} points)
            </option>
          ))}
          {converts.map((option) => (
            <option key={key(option)} value={key(option)}>
              Spend level {option.slotLevel} slot (gain {Math.min(option.slotLevel, limit - points)} points)
            </option>
          ))}
        </select>
      </label>
      <button className="ghost-button" type="button" onClick={() => chosen && onConvert(chosen)}>
        Use Flexible Casting
      </button>
    </fieldset>
  );
}
