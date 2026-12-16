import { useState } from "react";
import { characterSupplies, type Character, type UseSuppliesInput } from "@dnd/shared";
import { carriedLoad, encumbrancePenalty, formatMoney, MARKET, stock, trade, tradePrice, walkingSpeedFor } from "@dnd/rules-engine";

interface Props {
  character: Character;
  open: boolean;
  disabled: boolean;
  onUse: (input: UseSuppliesInput) => void;
}

export default function MarketPanel({ character, open, disabled, onUse }: Props) {
  const [operation, setOperation] = useState<"buy" | "sell">("buy");
  const [query, setQuery] = useState("");
  const [selection, setSelection] = useState("");
  const [amount, setAmount] = useState("1");
  const supplies = characterSupplies(character);
  const load = carriedLoad(character);
  const penalty = encumbrancePenalty(character);
  const buying = operation === "buy";
  const options = open ? MARKET.filter((entry) => (buying || stock(supplies, entry).sellable > 0) &&
    `${entry.name} ${entry.category}`.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const product = options.find(({ id }) => id === selection);
  const quantity = Number(amount);
  const input = product && Number.isInteger(quantity) && quantity > 0 && quantity <= 9999
    ? { kind: "trade" as const, operation, item: product.id, revision: supplies.revision, quantity } : undefined;
  const preview = input && trade(character, input);
  return <>
    <p className="small"><strong>Purse:</strong> {formatMoney(supplies.copper ?? 0)} · Known load: {load.weight} / {load.capacity} lb.
      {load.weight > load.capacity && " · Over capacity"}</p>
    {supplies.variantEncumbrance && <p className="small">
      {penalty === 20 ? "Heavily encumbered · −20 ft. · Disadvantage on STR, DEX and CON checks, attacks and saves."
        : penalty ? "Encumbered · −10 ft." : "Unencumbered"} Penalties start above {character.abilities.str * 5} and {character.abilities.str * 10} lb.
    </p>}
    {open ? <details className="sheet-supplies">
      <summary>Market · Buy and sell</summary>
      <p className="small">Trade goods sell at full value. Other unused items sell for half, rounded down to whole copper. Equipped items are reserved.</p>
      <label className="field">Trade
        <select value={operation} onChange={(event) => {
          setOperation(event.target.value === "sell" ? "sell" : "buy");
          setSelection(""); setAmount("1"); setQuery("");
        }}>
          <option value="buy">Buy</option><option value="sell">Sell</option>
        </select>
      </label>
      <label className="field">Filter market
        <input type="search" value={query} placeholder="Name or category" onChange={(event) => {
          setQuery(event.target.value); setSelection("");
        }} />
      </label>
      <label className="field">Market item
        <select value={product?.id ?? ""} onChange={(event) => { setSelection(event.target.value); setAmount("1"); }}>
          <option value="">{options.length ? "Choose an item" : "No matching items"}</option>
          {options.map((entry) => <option key={entry.id} value={entry.id}>
            {entry.name}{entry.bundle > 1 ? ` × ${entry.bundle}` : ""} · {formatMoney(tradePrice(entry, operation, 1))}
          </option>)}
        </select>
      </label>
      {product && <>
        <label className="field">{product.bundle > 1 ? `Lots of ${product.bundle}` : "Quantity"}
          <input type="number" min={1} max={buying ? 9999 : stock(supplies, product).sellable}
            value={amount} onChange={(event) => setAmount(event.target.value)} />
        </label>
        <p className="small" aria-live="polite">Owned: {stock(supplies, product).owned} · {product.weight} lb. per lot.
          {preview?.ok ? ` After trade: ${formatMoney(preview.target.supplies.copper)} · ${carriedLoad(preview.target).weight} lb. · ${walkingSpeedFor(preview.target)} ft. speed`
            : ` ${preview?.error ?? "Choose a whole quantity."}`}</p>
        <button type="button" className="primary-button" disabled={disabled || character.hp <= 0 || !preview?.ok}
          onClick={() => input && onUse(input)}>
          {buying ? "Buy" : "Sell"}{input && ` for ${formatMoney(tradePrice(product, operation, quantity))}`}
        </button>
      </>}
    </details> : <p className="muted small">Market closed · The host can open it in the journal.</p>}
  </>;
}
