import { useState } from "react";
import { ItemQuantitySchema, MAX_ITEM_QUANTITY, TRACKED_ITEMS, characterSupplies, type CampaignProgressCommand, type Character } from "@dnd/shared";
import TrackedItemOptions from "./TrackedItemOptions";
import { COIN_VALUES, carriedLoad, formatMoney, walkingSpeedFor } from "@dnd/rules-engine";

interface Props {
  characters: Character[];
  revision: number;
  marketOpen: boolean;
  disabled: boolean;
  onUpdate: (command: CampaignProgressCommand) => Promise<boolean>;
}

export default function InventoryJournalControls({ characters, revision, marketOpen, disabled, onUpdate }: Props) {
  const [coin, setCoin] = useState<keyof typeof COIN_VALUES>("gp");
  const [amount, setAmount] = useState("1");
  const copper = Number(amount) * COIN_VALUES[coin];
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
    <>
    <details>
      <summary>Market and purses · Host only</summary>
      <p className="muted small">Open the market for players to trade from their sheets. Travel closes it.</p>
      <button type="button" className="ghost-button" disabled={disabled}
        onClick={() => void onUpdate({ kind: "market", revision, open: !marketOpen })}>
        {marketOpen ? "Close market" : "Open market"}
      </button>
      <form className="journal-controls" onSubmit={async (event) => {
        event.preventDefault();
        if (!disabled && recipient && Number.isSafeInteger(copper) && copper > 0 &&
          await onUpdate({ kind: "coins", revision, recipientId, operation, copper })) setAmount("1");
      }}>
        <label className="field">Purse
          <select value={recipientId} required onChange={(event) => { setRecipientId(event.target.value); setItem(""); }}>
            <option value="">Choose a hero</option>
            {characters.map((hero) => <option key={hero.id} value={hero.id}>{hero.name} · {formatMoney(hero.supplies?.copper ?? 0)}</option>)}
          </select>
        </label>
        <label className="field">Adjustment
          <select value={operation} onChange={(event) => { setOperation(event.target.value === "remove" ? "remove" : "add"); setItem(""); }}>
            <option value="add">Give coins</option><option value="remove">Deduct coins</option>
          </select>
        </label>
        <label className="field">Amount<input type="number" min={1} required value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
        <label className="field">Denomination
          <select value={coin} onChange={(event) => setCoin(event.target.value as keyof typeof COIN_VALUES)}>
            {Object.keys(COIN_VALUES).map((unit) => <option key={unit}>{unit}</option>)}
          </select>
        </label>
        <button type="submit" className="ghost-button" disabled={disabled || !recipient || !Number.isSafeInteger(copper) || copper <= 0}>
          Update purse
        </button>
      </form>
    </details>
    <details>
      <summary>Adjust tracked inventory · Host only</summary>
      <p className="muted small">Grant or remove items from a hero’s inventory.</p>
      <details>
        <summary>Variant encumbrance</summary>
        <p className="muted small">Replaces armor Strength requirements. Above 5 × Strength in pounds, speed drops by 10 ft.
          Above 10 × Strength, speed drops by 20 ft. instead and Strength, Dexterity and Constitution checks, attacks and saves have disadvantage.</p>
        {characters.map((hero) => <label key={hero.id} className="small">
          <input type="checkbox" disabled={disabled} checked={Boolean(hero.supplies?.variantEncumbrance)}
            onChange={(event) => void onUpdate({ kind: "encumbrance", revision, recipientId: hero.id, enabled: event.target.checked })} />
          {hero.name} · {carriedLoad(hero).weight} lb. · {walkingSpeedFor(hero)} ft.
        </label>)}
      </details>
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
    </>
  );
}
