import { useState, type FormEvent } from "react";
import {
  ExplorationKindSchema,
  EXPLORATION_LABELS,
  GearKeySchema,
  ItemQuantitySchema,
  MAX_ITEM_QUANTITY,
  TRACKED_ITEMS,
  explorationSource,
  type CampaignPlan,
  type CampaignPlayView,
  type CampaignProgressCommand,
  type Character,
} from "@dnd/shared";
import { gearName } from "@dnd/rules-engine";
import TrackedItemOptions from "./TrackedItemOptions";

interface Props {
  progress: CampaignPlayView["progress"];
  plan: CampaignPlan;
  characters: Character[];
  disabled: boolean;
  onUpdate: (command: CampaignProgressCommand) => Promise<boolean>;
}

export default function ExplorationPanel({ progress, plan, characters, disabled, onUpdate }: Props) {
  const [choice, setChoice] = useState("");
  const [note, setNote] = useState("");
  const [recipient, setRecipient] = useState("");
  const [rewardItem, setRewardItem] = useState("");
  const [rewardQuantity, setRewardQuantity] = useState("1");
  const [hazardTarget, setHazardTarget] = useState("");
  const [difficulty, setDifficulty] = useState(12);
  const [damageDice, setDamageDice] = useState(1);
  const choices = ExplorationKindSchema.options.flatMap((kind) => {
    const entries = kind === "puzzle" ? plan.preparation?.puzzles
      : kind === "trap" ? plan.preparation?.traps
      : kind === "reward" ? plan.preparation?.rewards
      : kind === "npc" ? plan.npcs : plan.mainStory.milestones;
    return (entries ?? []).flatMap((_, index) => {
      const source = explorationSource(plan, kind, index);
      if (!source || source.areaId !== progress.currentAreaId) return [];
      if (kind !== "npc" && progress.exploration.some((entry) => entry.kind === kind && entry.index === index)) return [];
      return [{ id: `${kind}:${index}`, kind, index, source }];
    });
  });
  const selected = choices.find(({ id }) => id === choice);
  const trackedReward = TRACKED_ITEMS.has(rewardItem);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled || !selected || (!selected.source.text && !note.trim())) return;
    const quantity = ItemQuantitySchema.safeParse(Number(rewardQuantity));
    if (trackedReward && !quantity.success) return;
    if (await onUpdate({
      kind: "exploration",
      entry: selected.kind,
      index: selected.index,
      revision: progress.revision,
      ...(selected.source.text ? {} : { note: note.trim() }),
      ...(selected.kind === "reward" && rewardItem && recipient
        ? rewardItem === "healing-potion"
          ? { potionRecipientId: recipient }
          : trackedReward && quantity.success
            ? { inventoryReward: { item: rewardItem, recipientId: recipient, quantity: quantity.data } }
            : { gearReward: { item: GearKeySchema.parse(rewardItem), recipientId: recipient } }
        : {}),
      ...(selected.kind === "trap" && hazardTarget ? {
        hazard: { targetId: hazardTarget, dexteritySaveDc: difficulty, damageDice },
      } : {}),
    })) {
      setChoice("");
      setNote("");
      setRecipient("");
      setRewardItem("");
      setRewardQuantity("1");
      setHazardTarget("");
    }
  }

  if (choices.length === 0) return null;
  return (
    <details>
      <summary>Record prepared outcomes · Host only</summary>
      <form className="journal-controls" onSubmit={(event) => void submit(event)}>
        <label className="field">
          <span>Prepared entry at this location</span>
          <select value={selected?.id ?? ""} disabled={disabled} required onChange={(event) => {
            setChoice(event.target.value);
            setNote("");
            setRecipient("");
            setRewardItem("");
            setRewardQuantity("1");
            setHazardTarget("");
          }}>
            <option value="">Choose an entry</option>
            {choices.map(({ id, kind, source }) =>
              <option key={id} value={id}>{EXPLORATION_LABELS[kind]}: {source.label}</option>,
            )}
          </select>
        </label>
        {selected?.source.guidance && <p className="muted small"><strong>From the private plan:</strong> {selected.source.guidance}</p>}
        {selected?.source.text && <p className="small"><strong>This will be public:</strong> {selected.source.text}</p>}
        {selected && !selected.source.text && (
          <label className="field">
            <span>Public outcome</span>
            <textarea value={note} maxLength={1000} rows={2} required disabled={disabled} onChange={(event) => setNote(event.target.value)} />
          </label>
        )}
        {selected?.kind === "reward" && characters.length > 0 && (
          <>
            <label className="field">
              <span>Reward item</span>
              <select value={rewardItem} disabled={disabled} onChange={(event) => {
                setRewardItem(event.target.value);
                setRewardQuantity("1");
              }}>
                <option value="">Record the reward only</option>
                <optgroup label="Usable and equippable">
                  <option value="healing-potion">Potion of Healing</option>
                  {GearKeySchema.options.map((item) => <option key={item} value={item}>{gearName(item)}</option>)}
                </optgroup>
                <TrackedItemOptions />
              </select>
            </label>
            {trackedReward && (
              <label className="field">
                <span>Quantity · use adjudicated at the table</span>
                <input type="number" min={1} max={MAX_ITEM_QUANTITY} value={rewardQuantity} required disabled={disabled}
                  onChange={(event) => setRewardQuantity(event.target.value)} />
              </label>
            )}
            {rewardItem && (
              <label className="field">
                <span>Recipient</span>
                <select value={recipient} disabled={disabled} required onChange={(event) => setRecipient(event.target.value)}>
                  <option value="">Choose a hero</option>
                  {characters.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              </label>
            )}
          </>
        )}
        {selected?.kind === "trap" && characters.length > 0 && (
          <>
            <label className="field">
              <span>Triggered trap: Dexterity save target</span>
              <select value={hazardTarget} disabled={disabled} onChange={(event) => setHazardTarget(event.target.value)}>
                <option value="">Record the outcome without a roll</option>
                {characters.filter(({ life }) => life?.status !== "dead").map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            {hazardTarget && (
              <>
                <label className="field">
                  <span>Base save DC</span>
                  <input type="number" value={difficulty} min={5} max={30} disabled={disabled} onChange={(event) => setDifficulty(Number(event.target.value))} required />
                </label>
                <label className="field">
                  <span>Number of d6 damage dice on a failed save</span>
                  <input type="number" value={damageDice} min={1} max={10} disabled={disabled} onChange={(event) => setDamageDice(Number(event.target.value))} required />
                </label>
              </>
            )}
          </>
        )}
        <button className="ghost-button" type="submit" disabled={disabled || !selected}>Record outcome</button>
      </form>
    </details>
  );
}
