import { useState } from "react";
import { ItemQuantitySchema, MAX_ITEM_QUANTITY, TRACKED_ITEMS, characterSupplies, type CampaignProgressCommand, type Character } from "@dnd/shared";
import TrackedItemOptions from "./TrackedItemOptions";

interface Props {
  characters: Character[];
  revision: number;
  disabled: boolean;
  onUpdate: (command: CampaignProgressCommand) => Promise<boolean>;
}

export default function InventoryJournalControls({ characters, revision, disabled, onUpdate }: Props) {
  const [recipientId, setRecipientId] = useState("");
  const [operation, setOperation] = useState<"add" | "remove">("add");
  const [item, setItem] = useState("");
  const [quantity, setQuantity] = useState("1");
  const recipient = characters.find(({ id }) => id === recipientId);
  const stacks = recipient ? characterSupplies(recipient).inventory ?? [] : [];
  const available = stacks.find((stack) => stack.item === item)?.quantity ?? 0;
  const maximum = operation === "add" ? MAX_ITEM_QUANTITY - available : available;
  const count = ItemQuantitySchema.safeParse(Number(quantity));
  const canSubmit = Boolean(recipient && TRACKED_ITEMS.has(item) && count.success && count.data <= maximum);

  return (
    <details>
      <summary>Adjust tracked inventory · Host only</summary>
      <p className="muted small">Record items whose use is adjudicated at the table.</p>
      <form className="journal-controls" onSubmit={async (event) => {
        event.preventDefault();
        if (!disabled && canSubmit && count.success &&
          await onUpdate({ kind: "inventory", revision, operation, recipientId, item, quantity: count.data })) {
          setItem("");
          setQuantity("1");
        }
      }}>
        <label className="field">
          <span>Hero</span>
          <select value={recipientId} disabled={disabled} required onChange={(event) => {
            setRecipientId(event.target.value);
            setItem("");
          }}>
            <option value="">Choose a hero</option>
            {characters.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Change</span>
          <select value={operation} disabled={disabled} onChange={(event) => {
            setOperation(event.target.value === "remove" ? "remove" : "add");
            setItem("");
          }}>
            <option value="add">Add</option>
            <option value="remove">Remove</option>
          </select>
        </label>
        <label className="field">
          <span>Tracked item</span>
          <select value={item} disabled={disabled || !recipient} required onChange={(event) => {
            setItem(event.target.value);
            setQuantity("1");
          }}>
            <option value="">{operation === "remove" && !stacks.length ? "No tracked items" : "Choose an item"}</option>
            {operation === "add" ? <TrackedItemOptions /> : stacks.map(({ item: key, quantity: owned }) => (
              <option key={key} value={key}>{TRACKED_ITEMS.get(key)?.name} ({owned})</option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Quantity</span>
          <input type="number" min={1} max={maximum || undefined} value={quantity} required disabled={disabled || !maximum || !item}
            onChange={(event) => setQuantity(event.target.value)} />
        </label>
        <button className="ghost-button" type="submit" disabled={disabled || !canSubmit}>Update inventory</button>
      </form>
    </details>
  );
}
