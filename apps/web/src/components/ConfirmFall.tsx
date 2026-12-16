import { useState } from "react";
import type { CombatFallInput, CombatState } from "@dnd/shared";
import { combatTurn, isCombatTarget } from "@dnd/rules-engine";

export default function ConfirmFall({ combat, disabled, onConfirm }: {
  combat: CombatState; disabled: boolean; onConfirm: (input: CombatFallInput) => void;
}) {
  const [distances, setDistances] = useState<Record<string, string>>({});
  const targets = combat.combatants.filter(isCombatTarget);
  const falling = targets.filter(({ id }) => distances[id]).map(({ id }) => ({ targetId: id, feet: Number(distances[id]) }));
  const turn = combatTurn(combat);
  return <details className="panel">
    <summary>Resolve a fall</summary>
    <form onSubmit={(event) => {
      event.preventDefault();
      if (falling.length) onConfirm({ turnId: turn.id, revision: turn.fallRevision ?? 0, falling });
    }}>
      <fieldset disabled={disabled || !!combat.timeStop || !!turn.proposal}>
        <p className="small">Enter the distance to landing for each falling creature. Leave the others blank. Reactions come before damage.</p>
        {targets.map(({ id, name }) => <label className="field" key={id}>
          {name} · fall distance (ft)
          <input type="number" min={5} max={2000} value={distances[id] ?? ""}
            onChange={(event) => setDistances({ ...distances, [id]: event.target.value })} />
        </label>)}
        <button className="primary-button" type="submit" disabled={!falling.length}>Confirm fall</button>
      </fieldset>
    </form>
  </details>;
}
