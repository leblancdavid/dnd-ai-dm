import { useState } from "react";
import type { CampaignProgressCommand, ExplorationSpellEffect } from "@dnd/shared";
import { summonCommandRange, summonStats } from "@dnd/rules-engine";

export default function SummonJournal({ effect, revision, now, disabled, onUpdate }: {
  effect: ExplorationSpellEffect;
  revision: number;
  now: number;
  disabled: boolean;
  onUpdate?: (command: CampaignProgressCommand) => Promise<boolean>;
}) {
  const [memberId, setMember] = useState("");
  const [operation, setOperation] = useState<"order" | "damage" | "dismiss-insect">("damage");
  const members = effect.summons;
  if (!members?.length) return null;
  const range = summonCommandRange(effect.spell);
  const canOrder = (deadline?: number) => !effect.summonsHostile && (deadline ?? Infinity) > now;
  const eligible = operation === "order" ? members.filter(({ controlledUntilMinute }) => canOrder(controlledUntilMinute)) : members;
  const member = eligible.find(({ id }) => id === memberId) ?? eligible[0];
  return <>
    <ul>{members.map((entry) => <li key={entry.id}>
      {entry.name} · {entry.hp}/{summonStats(entry)?.hp ?? entry.hp} HP
      {entry.controlledUntilMinute !== undefined && (canOrder(entry.controlledUntilMinute)
        ? ` · Controlled for ${entry.controlledUntilMinute - now} min` : " · Uncontrolled")}
      {effect.summonsHostile && " · Hostile"}
      {entry.instruction && ` · Order: ${entry.instruction}`}
    </li>)}</ul>
    {onUpdate && <form className="journal-controls" onSubmit={(event) => {
      event.preventDefault();
      if (!member) return;
      const form = new FormData(event.currentTarget);
      void onUpdate({ kind: "summon-journal", effectId: effect.id, sceneConfirmed: true, revision,
        event: operation === "order" ? { type: "order", memberIds: [member.id], instruction: String(form.get("summon-order")).trim(),
          farthestFeet: range !== undefined ? Number(form.get("summon-range")) : undefined }
          : operation === "damage" ? { type: "damage", memberId: member.id, damage: Number(form.get("summon-damage")) }
            : { type: "dismiss-insect", memberId: member.id },
      });
    }}>
      <label className="field"><span>Creature event</span><select disabled={disabled} value={operation}
        onChange={(event) => setOperation(event.target.value as typeof operation)}>
        <option value="damage">Record damage</option>
        {members.some(({ controlledUntilMinute }) => canOrder(controlledUntilMinute)) && <option value="order">Record an order</option>}
        {effect.spell === "giant_insect" && <option value="dismiss-insect">Dismiss an insect</option>}
      </select></label>
      <label className="field"><span>Creature</span><select value={member?.id ?? ""} disabled={disabled}
        onChange={(event) => setMember(event.target.value)}>
        {eligible.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      {operation === "damage" && <label className="field"><span>Damage</span>
        <input name="summon-damage" type="number" min={1} max={1000} required disabled={disabled} />
      </label>}
      {operation === "order" && <>
        <label className="field"><span>Order confirmed by the caster</span>
          <input name="summon-order" maxLength={160} required disabled={disabled} />
        </label>
        {range !== undefined && <label className="field"><span>Distance in feet (up to {range})</span>
          <input name="summon-range" type="number" min={0} max={range} required disabled={disabled} />
        </label>}
      </>}
      <button type="submit" className="ghost-button" disabled={disabled || !member}>Record creature event</button>
    </form>}
  </>;
}
