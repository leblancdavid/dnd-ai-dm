import { useState } from "react";
import { characterSupplies, GearKeySchema, type Character, type UseSuppliesInput } from "@dnd/shared";
import { canEquipArmor, CLASS_PRESETS, gearName, isGearWeapon, layOnHandsRemaining, lifeAtZero } from "@dnd/rules-engine";
import LayOnHandsControls from "./LayOnHandsControls";

interface Props {
  character: Character;
  party: Character[];
  disabled: boolean;
  onUse: (input: UseSuppliesInput) => void;
}

export default function SuppliesPanel({ character, party, disabled, onUse }: Props) {
  const [dice, setDice] = useState(1);
  const { revision, healingPotions, hitDiceSpent, secondWindSpent, inspirationSpent, actionSurgeSpent, equipment } = characterSupplies(character);
  const remaining = Math.max(0, character.level - hitDiceSpent);
  const canHeal = !disabled && character.hp > 0 && character.hp < character.maxHp;
  const hasShortRestRecovery = secondWindSpent || Boolean(actionSurgeSpent) ||
    (character.className === "warlock" && character.slotsUsed.some((used) => used > 0)) ||
    (character.className === "bard" && character.level >= 5 && Boolean(inspirationSpent));
  const minimumDice = hasShortRestRecovery ? 0 : 1;
  const canRest = !disabled && character.hp > 0 && (canHeal && remaining > 0 || hasShortRestRecovery);
  const diceToSpend = canHeal ? Math.min(remaining, Math.max(minimumDice, dice)) : 0;
  return (
    <details>
      <summary>Supplies and short rest</summary>
      <p className="small">Potions of Healing: {healingPotions} · Hit Dice: {remaining}/{character.level}d{CLASS_PRESETS[character.className].hitDie}</p>
      {equipment && (["weapon", "armor"] as const).map((slot) => {
        const options = equipment.items.filter((item) => isGearWeapon(item) === (slot === "weapon"));
        if (!options.length) return null;
        return (
          <label className="field" key={slot}>
            <span>{slot === "weapon" ? "Equipped weapon" : "Equipped armor"}</span>
            <select value={equipment[slot] ?? ""} disabled={disabled || character.hp === 0} onChange={(event) =>
              onUse({ kind: "equip", revision, slot, item: event.target.value ? GearKeySchema.parse(event.target.value) : null })
            }>
              <option value="">Starting {slot}</option>
              {options.map((item) => {
                const unavailable = !isGearWeapon(item) && !canEquipArmor(character.className, item);
                return <option key={item} value={item} disabled={unavailable}>{gearName(item)}{unavailable ? " (not proficient)" : ""}</option>;
              })}
            </select>
          </label>
        );
      })}
      <button className="ghost-button" type="button" disabled={!canHeal || !healingPotions} onClick={() => onUse({ kind: "drink-potion", revision })}>
        Drink potion
      </button>
      {character.className === "fighter" && (
        <button className="ghost-button" type="button" disabled={!canHeal || secondWindSpent} onClick={() => onUse({ kind: "second-wind", revision })}>
          {secondWindSpent ? "Second Wind (rest to restore)" : "Second Wind"}
        </button>
      )}
      {character.className === "paladin" && (
        <LayOnHandsControls targets={party.filter((hero) => hero.hp < hero.maxHp && lifeAtZero(hero)?.status !== "dead")}
          remaining={layOnHandsRemaining(character)} disabled={disabled || character.hp === 0}
          onHeal={(targetId, points) => onUse({ kind: "lay-on-hands", revision, targetId, points })} />
      )}
      <form className="journal-controls" onSubmit={(event) => {
        event.preventDefault();
        if (canRest && Number.isInteger(diceToSpend)) {
          onUse({ kind: "short-rest", revision, hitDice: diceToSpend });
        }
      }}>
        <label className="field">
          <span>Hit Dice to spend</span>
          <input type="number" min={minimumDice} max={Math.max(minimumDice, remaining)} value={diceToSpend} disabled={!canHeal || !remaining} onChange={(event) => setDice(Number(event.target.value))} />
        </label>
        <button className="ghost-button" type="submit" disabled={!canRest}>Short rest</button>
      </form>
    </details>
  );
}
