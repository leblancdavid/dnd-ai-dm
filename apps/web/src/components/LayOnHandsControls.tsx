import { useState } from "react";
import { classAbilityHelp } from "../class-ability-help";
import RuleHelp from "./RuleHelp";

interface Props {
  targets: { id: string; name: string; hp: number; maxHp: number }[];
  remaining: number;
  disabled: boolean;
  onHeal: (targetId: string, points: number) => void;
}

export default function LayOnHandsControls({ targets, remaining, disabled, onHeal }: Props) {
  const [selected, setSelected] = useState("");
  const [points, setPoints] = useState(1);
  const target = targets.find(({ id }) => id === selected);
  const max = target ? Math.min(remaining, target.maxHp - target.hp) : 0;
  const amount = Math.min(points, max);
  return (
    <fieldset className="combat-action-fields">
      <legend>
        <span className="rule-help-row">
          Lay on Hands · {remaining} HP remaining
          <RuleHelp name="Lay on Hands" description={classAbilityHelp.layOnHands} />
        </span>
      </legend>
      <label className="field">
        <span>Wounded hero</span>
        <select value={target?.id ?? ""} disabled={disabled || remaining === 0 || targets.length === 0}
          onChange={(event) => { setSelected(event.target.value); setPoints(1); }}>
          <option value="">{targets.length ? "Choose a recipient" : "No wounded heroes in reach"}</option>
          {targets.map(({ id, name, hp, maxHp }) => <option key={id} value={id}>{name} · {hp}/{maxHp} HP</option>)}
        </select>
      </label>
      <label className="field">
        <span>HP to restore</span>
        <input type="number" min={max > 0 ? 1 : 0} max={max} value={amount} disabled={disabled || max === 0}
          onChange={(event) => setPoints(Math.max(1, Math.floor(Number(event.target.value))))} />
      </label>
      <button type="button" className="ghost-button" disabled={disabled || !target || !Number.isInteger(amount) || amount < 1}
        onClick={() => target && onHeal(target.id, amount)}>
        Lay on Hands
      </button>
    </fieldset>
  );
}
