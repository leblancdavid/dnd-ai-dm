import { useState } from "react";
import { EnchantmentActionSchema, type CampaignProgressCommand, type ExplorationSpellEffect } from "@dnd/shared";

type Event = Extract<CampaignProgressCommand, { kind: "enchantment-event" }>["event"];
type BreakEvent = Extract<Event, { type: "break" }>;

export default function EnchantmentJournal({ effect, revision, disabled, onUpdate }: {
  effect: ExplorationSpellEffect;
  revision: number;
  disabled: boolean;
  onUpdate?: (command: CampaignProgressCommand) => Promise<boolean>;
}) {
  const [choice, setChoice] = useState("");
  const details = effect.influence;
  if (!details) return null;
  const send = (event: Event) => onUpdate?.({ kind: "enchantment-event", effectId: effect.id, revision, sceneConfirmed: true, event });
  const button = (label: string, event: Event) => onUpdate &&
    <button type="button" className="ghost-button" disabled={disabled} onClick={() => void send(event)}>{label}</button>;
  if (details.spell === "geas") return <>
    <p className="small">Command: {details.order}</p>
    {button("Record Geas violation", { type: "geas-violation" })}
  </>;
  if (details.spell === "modify_memory") return <>
    <p className="small">{effect.memoryCommitted ? "Revised memory" : "Proposed memory"}: {details.memory}</p>
    {!effect.memoryCommitted && <>
      {button("Complete the memory description", { type: "memory-complete" })}
      {button("Interrupt memory editing", { type: "break", cause: "memory interrupted" })}
    </>}
  </>;
  if (details.spell === "antipathy_sympathy") return <>
    <p className="small">{details.mode === "antipathy" ? "Repels" : "Attracts"} {details.creatureKind}.</p>
    {effect.auraSubjects?.length ? <p className="small">{effect.auraSubjects.map(({ name, status }) => `${name} (${status})`).join(", ")}</p> : null}
    {onUpdate && <form className="journal-controls" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const action = EnchantmentActionSchema.shape.event.safeParse({ type: "aura-save", creature: form.get("creature"),
        wisdomSaveModifier: Number(form.get("modifier")), trigger: form.get("trigger") });
      if (action.success) void send(action.data);
    }}>
      <label className="field"><span>Eligible creature</span><input name="creature" maxLength={160} required disabled={disabled} /></label>
      <label className="field"><span>Save trigger</span><select name="trigger" disabled={disabled}>
        <option value="exposure">First enters sight or range</option>
        <option value="turn ended beyond sight and range">Ends a turn outside sight and range</option>
        <option value="daily save">Daily save</option>
        {details.mode === "sympathy" && <option value="harmed by focus">Harmed by the focus</option>}
      </select></label>
      <label className="field"><span>Wisdom save modifier</span>
        <input name="modifier" type="number" min={-20} max={30} defaultValue={0} required disabled={disabled} />
      </label>
      <button type="submit" className="ghost-button" disabled={disabled}>Roll aura save</button>
    </form>}
  </>;
  if (details.spell === "dominate_beast" || details.spell === "dominate_person" || details.spell === "dominate_monster") return <>
    {details.order && <p className="small">Current order: {details.order}</p>}
    {onUpdate && <form className="journal-controls" onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      const action: Event = choice === "order"
        ? { type: "dominate-order", order: String(form.get("order")).trim() }
        : { type: "dominate-damage", wisdomSaveModifier: Number(form.get("modifier")) };
      if (EnchantmentActionSchema.shape.event.safeParse(action).success) void send(action);
    }}>
      <label className="field"><span>Domination event</span><select value={choice || "damage"} disabled={disabled}
        onChange={(event) => setChoice(event.target.value)}>
        <option value="damage">Target took damage</option><option value="order">Issue a telepathic order on the same plane</option>
      </select></label>
      {choice === "order" ? <label className="field"><span>Order</span><input name="order" maxLength={500} required disabled={disabled} /></label>
        : <label className="field"><span>Wisdom save modifier</span>
          <input name="modifier" type="number" min={-20} max={30} defaultValue={0} required disabled={disabled} />
        </label>}
      <button type="submit" className="ghost-button" disabled={disabled}>{choice === "order" ? "Issue order" : "Roll repeat save"}</button>
    </form>}
  </>;

  let cause: BreakEvent["cause"];
  let label: string;
  let names = effect.affectedNames;
  switch (details.spell) {
    case "charm_person":
    case "animal_friendship":
      cause = "party harm"; label = "End charm after party harm"; break;
    case "enthrall":
      cause = "lost hearing"; label = "Target can no longer hear"; break;
    case "calm_emotions":
      cause = "hostility resumed"; label = "End indifference after harm";
      names = names?.filter((name) => details.targets.some((target) => target.name === name && target.mode === "indifference"));
      break;
    default: return null;
  }
  const target = names?.includes(choice) ? choice : names?.[0];
  return <>
    {details.spell === "enthrall" && button("End Enthrall when the caster cannot speak", {
      type: "break", cause: "caster silenced or incapacitated",
    })}
    {details.spell === "calm_emotions" && <p className="small">{details.targets
      .filter(({ name }) => effect.affectedNames?.includes(name))
      .map(({ name, mode }) => `${name}: ${mode === "suppress" ? "charm and fear suppressed" : `indifferent toward ${details.toward}`}`).join("; ")}</p>}
    {onUpdate && target && <div className="journal-controls">
      <label className="field"><span>Affected creature</span><select value={target} disabled={disabled} onChange={(event) => setChoice(event.target.value)}>
        {names?.map((name) => <option key={name}>{name}</option>)}
      </select></label>
      {button(label, { type: "break", cause, creature: target })}
    </div>}
  </>;
}
