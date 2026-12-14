import { useState } from "react";
import type { CombatState, HealingAllocation } from "@dnd/shared";
import { healingAllocationTargets, type AllocatedHealingSource } from "@dnd/rules-engine";

interface Props {
  combat: CombatState;
  source: AllocatedHealingSource;
  pool: number;
  disabled: boolean;
  onChoose: (allocations: HealingAllocation[]) => void;
}

export default function HealingAllocationControl({ combat, source, pool, disabled, onChoose }: Props) {
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const targets = healingAllocationTargets(combat, source);
  const allocations = targets.map(({ target }) => ({ targetId: target.id, amount: Number(amounts[target.id] ?? 0) }))
    .filter(({ amount }) => amount !== 0);
  const total = allocations.reduce((sum, { amount }) => sum + amount, 0);
  const valid = total > 0 && total <= pool && targets.every(({ target, maximum }) => {
    const amount = Number(amounts[target.id] ?? 0);
    return Number.isInteger(amount) && amount >= 0 && amount <= maximum;
  });
  const name = source === "preserve_life" ? "Preserve Life" : "Mass Heal";
  return (
    <fieldset className="combat-action-fields">
      <legend>{name} · {pool} HP pool</legend>
      {source === "preserve_life" && <p className="small">Spend one Channel Divinity use. Targets can be healed up to half their maximum HP.</p>}
      {targets.length === 0 && <p className="muted small">No eligible wounded targets within range.</p>}
      {targets.map(({ target, maximum }) => (
        <label className="field" key={target.id}>
          <span>{target.name} ({target.hp}/{target.maxHp} HP; up to {maximum})</span>
          <input type="number" min={0} max={maximum} value={amounts[target.id] ?? ""} disabled={disabled}
            onChange={(event) => setAmounts({ ...amounts, [target.id]: event.target.value })} />
        </label>
      ))}
      <p className="small">{total}/{pool} HP allocated</p>
      <button type="button" className="ghost-button" disabled={disabled || !valid} onClick={() => onChoose(allocations)}>
        Use {name}
      </button>
    </fieldset>
  );
}
