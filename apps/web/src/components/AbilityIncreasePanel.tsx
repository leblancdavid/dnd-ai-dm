import { useEffect, useState, type FormEvent } from "react";
import {
  ABILITIES,
  ABILITY_LABELS,
  type Ability,
  type Character,
} from "@dnd/shared";
import {
  abilityScoreCap,
  CLASS_PRESETS,
  characterArmorClass,
  maxHpFor,
  pendingAbilityIncreases,
} from "@dnd/rules-engine";
import { api } from "../api";
import { signed } from "../format";

interface Props {
  token: string;
  character: Character;
  onError: (message: string) => void;
}

type Mode = "plus2" | "split";

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function AbilityIncreasePanel({
  token,
  character,
  onError,
}: Props) {
  // A +2 needs room below the cap; a split needs room for +1 on two abilities.
  const plusTwoAbilities = ABILITIES.filter(
    (ability) => character.abilities[ability] <= abilityScoreCap(character, ability) - 2,
  );
  const plusOneAbilities = ABILITIES.filter(
    (ability) => character.abilities[ability] < abilityScoreCap(character, ability),
  );

  const [mode, setMode] = useState<Mode>(
    plusTwoAbilities.length > 0 ? "plus2" : "split",
  );
  const [first, setFirst] = useState<Ability>(
    plusTwoAbilities[0] ?? plusOneAbilities[0] ?? "str",
  );
  const [second, setSecond] = useState<Ability>(
    plusOneAbilities.find((ability) => ability !== first) ??
      plusOneAbilities[1] ??
      "dex",
  );
  const [saving, setSaving] = useState(false);

  // Level-ups and past increases change which options are legal.
  useEffect(() => {
    const eligible = mode === "plus2" && plusTwoAbilities.length ? plusTwoAbilities : plusOneAbilities;
    const nextFirst = eligible.includes(first)
      ? first
      : (plusTwoAbilities[0] ?? plusOneAbilities[0] ?? "str");
    setFirst(nextFirst);
    if (!plusOneAbilities.includes(second) || second === nextFirst) {
      setSecond(
        plusOneAbilities.find((ability) => ability !== nextFirst) ??
          plusOneAbilities[1] ??
          "dex",
      );
    }
    if (plusTwoAbilities.length === 0) setMode("split");
  }, [character.id, character.level, character.asiTaken, mode]);

  const pending = pendingAbilityIncreases(character);
  const preset = CLASS_PRESETS[character.className];

  const increases =
    mode === "plus2"
      ? [{ ability: first, amount: 2 }]
      : [
          { ability: first, amount: 1 },
          { ability: second, amount: 1 },
        ];

  const valid =
    pending > 0 &&
    (mode === "plus2"
      ? plusTwoAbilities.includes(first)
      : first !== second && plusOneAbilities.includes(first) && plusOneAbilities.includes(second));

  const previewAbilities = { ...character.abilities };
  for (const increase of increases) {
    previewAbilities[increase.ability] += increase.amount;
  }
  const previewMaxHp = maxHpFor(
    preset,
    previewAbilities,
    character.level,
    character.feats,
    character.lineage,
  ) + (character.supplies?.heroesFeast?.extraHp ?? 0);
  const previewAc = characterArmorClass({ ...character, abilities: previewAbilities });
  const hpDelta = previewMaxHp - character.maxHp;
  const acDelta = previewAc - character.ac;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      await api.improveAbility(token, character.id, {
        increases,
      });
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="asi-panel" onSubmit={(event) => void submit(event)}>
      <p className="muted small">
        {pending} level-up choice{pending === 1 ? "" : "s"} available. Raise one
        ability by 2, or two abilities by 1, up to 20{character.supplies?.primalChampion && " (24 for Strength and Constitution)"}.
      </p>

      <div className="asi-modes">
        <button
          type="button"
          className={`chip${mode === "plus2" ? " chip-active" : ""}`}
          onClick={() => setMode("plus2")}
          disabled={plusTwoAbilities.length === 0}
        >
          One +2
        </button>
        <button
          type="button"
          className={`chip${mode === "split" ? " chip-active" : ""}`}
          onClick={() => setMode("split")}
          disabled={plusOneAbilities.length < 2}
        >
          Two +1
        </button>
      </div>

      {mode === "plus2" ? (
        <label className="field">
          <span>Ability</span>
          <select
            value={first}
            onChange={(event) => setFirst(event.target.value as Ability)}
          >
            {plusTwoAbilities.map((ability) => (
              <option key={ability} value={ability}>
                {ABILITY_LABELS[ability]} — {character.abilities[ability]} →{" "}
                {character.abilities[ability] + 2}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <div className="field-grid">
          <label className="field">
            <span>First ability</span>
            <select
              value={first}
              onChange={(event) => setFirst(event.target.value as Ability)}
            >
              {plusOneAbilities.map((ability) => (
                <option key={ability} value={ability}>
                  {ABILITY_LABELS[ability]} — {character.abilities[ability]} →{" "}
                  {character.abilities[ability] + 1}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Second ability</span>
            <select
              value={second}
              onChange={(event) => setSecond(event.target.value as Ability)}
            >
              {plusOneAbilities
                .filter((ability) => ability !== first)
                .map((ability) => (
                  <option key={ability} value={ability}>
                    {ABILITY_LABELS[ability]} — {character.abilities[ability]} →{" "}
                    {character.abilities[ability] + 1}
                  </option>
                ))}
            </select>
          </label>
        </div>
      )}

      <p className="asi-preview">
        {mode === "plus2" ? (
          <>
            {ABILITY_LABELS[first]}{" "}
            <strong>{character.abilities[first]}</strong> →{" "}
            <strong>{previewAbilities[first]}</strong>
          </>
        ) : (
          <>
            {ABILITY_LABELS[first]}{" "}
            <strong>{character.abilities[first]}</strong> →{" "}
            <strong>{previewAbilities[first]}</strong> ·{" "}
            {ABILITY_LABELS[second]}{" "}
            <strong>{character.abilities[second]}</strong> →{" "}
            <strong>{previewAbilities[second]}</strong>
          </>
        )}
        {hpDelta > 0 ? ` · Max HP ${signed(hpDelta)}` : ""}
        {acDelta !== 0 ? ` · AC ${signed(acDelta)}` : ""}
      </p>

      <button type="submit" className="primary-button" disabled={!valid || saving}>
        {saving ? "Applying…" : "Spend increase"}
      </button>
    </form>
  );
}
