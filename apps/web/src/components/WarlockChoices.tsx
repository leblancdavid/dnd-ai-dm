import { useState } from "react";
import { characterSupplies, DamageTypeSchema, InvocationSchema, type Character, type Invocation, type SpellKey, type UseSuppliesInput } from "@dnd/shared";
import { arcanumOptions, characterSpells, INVOCATIONS, invocationLimit, mysticArcanumSpells, SPELLS } from "@dnd/rules-engine";
import PactTomeChoices from "./PactTomeChoices";

export default function WarlockChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [choices, setChoices] = useState<Record<number, SpellKey>>({});
  const supplies = characterSupplies(character);
  const { revision, fiendPatron, fiendResistance, resistanceChosen } = supplies;
  const [damageType, setDamageType] = useState(fiendResistance ?? "fire" as const);
  const ranks = mysticArcanumSpells(character);
  const [replacement, setReplacement] = useState<Invocation>();
  const limit = invocationLimit(character.level);
  const known = supplies.invocations?.known ?? [];
  const canReplace = supplies.invocations && supplies.invocations.trainedAt < character.level && known.length < InvocationSchema.options.length;
  const replace = canReplace && replacement && known.includes(replacement) ? replacement : undefined;
  const blast = characterSpells(character).some(spell => spell.key === "eldritch_blast");
  return <details className="sheet-supplies">
    <summary>Warlock · Patron{limit > 0 && " and invocations"}{ranks.length > 0 && " · Mystic Arcanum"}</summary>
    {limit > 0 && <fieldset disabled={disabled || !character.hp} className="combat-action-fields">
      <legend>Eldritch Invocations · {known.length}/{limit}</legend>
      {canReplace && <label className="field">Level-up replacement
        <select value={replace ?? ""} onChange={event => setReplacement(InvocationSchema.safeParse(event.target.value).data)}>
          <option value="">Keep known invocations</option>
          {known.map(key => <option key={key} value={key}>Replace {INVOCATIONS[key].name}</option>)}
        </select>
      </label>}
      {InvocationSchema.options.map(key => {
        const info = INVOCATIONS[key];
        const needsBlast = (key === "agonizing_blast" || key === "eldritch_spear") && !blast;
        return <div key={key}>
          <p className="small"><strong>{info.name}{known.includes(key) && " · learned"}</strong> — {info.description}</p>
          {needsBlast && <p className="small">Learn Eldritch Blast first.</p>}
          {!known.includes(key) && (known.length < limit || replace) && <button type="button" className="ghost-button"
            disabled={needsBlast} onClick={() => onUse({ kind: "invocation", revision, invocation: key, replace })}>
            {replace ? `Replace ${INVOCATIONS[replace].name} with` : "Learn"} {info.name}
          </button>}
        </div>;
      })}
    </fieldset>}
    {character.level >= 3 && !supplies.pactChain && <PactTomeChoices character={character} disabled={disabled} onUse={onUse} />}
    {character.level >= 3 && !supplies.pactTome && <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
      <legend>Pact of the Chain</legend>
      <p className="small">Learn Find Familiar without using a known-spell choice. You can cast it as a ritual, and your familiar can take the form of an imp, pseudodragon, quasit, or sprite.</p>
      {!supplies.pactChain && <button type="button" className="ghost-button"
        onClick={() => onUse({ kind: "pact-chain", revision })}>Choose Pact of the Chain permanently</button>}
    </fieldset>}
    <fieldset disabled={disabled || !character.hp} className="combat-action-fields">
      <legend>{fiendPatron ? "The Fiend" : "Otherworldly patron"}</legend>
      <p className="small">The Fiend adds ten spells to your class list as you level. Dark One’s Blessing grants temporary HP
        when you reduce a hostile creature to 0 HP.</p>
      {!fiendPatron ? <button type="button" className="ghost-button"
        onClick={() => onUse({ kind: "fiend-patron", revision })}>Choose the Fiend permanently</button> :
        <p className="small">Dark One’s Blessing: {supplies.fiendHp ?? 0} temporary HP</p>}
      {fiendPatron && character.level >= 10 && <>
        <p className="small">Fiendish Resilience: {fiendResistance ?? "not chosen"}. Choose once after each rest.</p>
        {!resistanceChosen && <><label className="field">Damage type
          <select value={damageType} onChange={(event) => setDamageType(DamageTypeSchema.parse(event.target.value))}>
            {DamageTypeSchema.options.map((type) => <option key={type}>{type}</option>)}
          </select></label>
          <button type="button" className="ghost-button" onClick={() => onUse({ kind: "fiend-resistance", revision, damageType })}>
            Resist {damageType}
          </button></>}
      </>}
    </fieldset>
    {ranks.length > 0 && <p className="small">Each arcanum is usable once per long rest without a Pact slot.
      Keep the default or permanently choose a spell at each rank. Spent ranks must recover first.</p>}
    {ranks.map(({ key, level }) => {
      const choice = choices[level] ?? key;
      const spent = supplies.arcanumSpent?.includes(level);
      return <fieldset key={level} className="combat-action-fields" disabled={disabled || !character.hp || spent}>
        <legend>Mystic Arcanum {level} · {spent ? "spent" : "available"}</legend>
        {supplies.arcana?.includes(key) ? <p>{SPELLS[key].name} · chosen</p> : <>
          <label className="field">Level {level} spell
            <select value={choice} onChange={(event) => setChoices({ ...choices, [level]: event.target.value as SpellKey })}>
              {arcanumOptions(level).map((spell) => <option key={spell.key} value={spell.key}>{spell.name}</option>)}
            </select>
          </label>
          <p className="small">{SPELLS[choice].description}</p>
          <button type="button" className="ghost-button" onClick={() => onUse({ kind: "choose-arcanum", spell: choice, revision })}>
            Permanently choose {SPELLS[choice].name}
          </button>
        </>}
      </fieldset>;
    })}
  </details>;
}
