import { useState } from "react";
import { characterSupplies, DamageTypeSchema, InvocationSchema, versatileDamage, WeaponKeySchema, type Character, type Invocation, type SpellKey, type UseSuppliesInput } from "@dnd/shared";
import { arcanumOptions, characterSpells, gearName, INVOCATIONS, invocationLimit, mysticArcanumSpells, pactWeaponOptions, SPELLS, tomeRitualOptions } from "@dnd/rules-engine";
import PactTomeChoices from "./PactTomeChoices";

export default function WarlockChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [choices, setChoices] = useState<Record<number, SpellKey>>({});
  const [ritualChoices, setRitualChoices] = useState<(SpellKey | undefined)[]>([]);
  const [form, setForm] = useState<(typeof WeaponKeySchema.options)[number]>();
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
  const startingRituals = tomeRitualOptions(1).sort((a, b) => a.name.localeCompare(b.name));
  const [firstRitual, secondRitual] = ritualChoices;
  const pactForms = pactWeaponOptions(character);
  const pactForm = form && pactForms.includes(form) ? form : pactForms[0];
   const pact = supplies.conjuredPactWeapon;
   const bond = supplies.pactRelics?.find(relic => relic.id === supplies.pactBondId);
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
        const needsBlast = (key === "agonizing_blast" || key === "eldritch_spear" || key === "repelling_blast") && !blast;
        const needsTome = key === "book_of_ancient_secrets" && !supplies.pactTome;
        const needsChain = key === "voice_of_the_chain_master" && !supplies.pactChain;
        const canLearn = !known.includes(key) && (known.length < limit || replace);
        const pickRituals = key === "book_of_ancient_secrets" && !needsTome && !supplies.ancientRituals;
        return <div key={key}>
          <p className="small"><strong>{info.name}{known.includes(key) && " · learned"}</strong> — {info.description}</p>
          {key === "thief_of_five_fates" && known.includes(key) && supplies.thiefOfFiveFatesSpent &&
            <p className="small">Spent until your next long rest.</p>}
          {needsBlast && <p className="small">Learn Eldritch Blast first.</p>}
          {needsTome && <p className="small">Choose Pact of the Tome first.</p>}
          {needsChain && <p className="small">Choose Pact of the Chain first.</p>}
          {canLearn && pickRituals && [firstRitual, secondRitual].map((pick, index) => <label className="field" key={index}>
            Starting ritual {index + 1}
            <select value={pick ?? ""} onChange={event => {
              const selected = startingRituals.find(spell => spell.key === event.target.value)?.key;
              setRitualChoices(index === 0 ? [selected, secondRitual] : [firstRitual, selected]);
            }}>
              <option value="">Choose a ritual</option>
              {startingRituals.map(({ key, name }) => <option key={key} value={key}
                disabled={key !== pick && ritualChoices.includes(key)}>{name}</option>)}
            </select>
          </label>)}
          {canLearn && <button type="button" className="ghost-button"
            disabled={needsBlast || needsTome || needsChain || (pickRituals && (!firstRitual || !secondRitual))}
            onClick={() => onUse({ kind: "invocation", revision, invocation: key, replace,
              rituals: pickRituals && firstRitual && secondRitual ? [firstRitual, secondRitual] : undefined })}>
            {replace ? `Replace ${INVOCATIONS[replace].name} with` : "Learn"} {info.name}
          </button>}
        </div>;
      })}
    </fieldset>}
    {character.level >= 3 && !supplies.pactChain && !supplies.pactBlade && <PactTomeChoices character={character} disabled={disabled} onUse={onUse} />}
    {supplies.ancientRituals && <p className="small">
      Book of Shadows rituals: {supplies.ancientRituals.map(key => SPELLS[key].name).join(", ")}.
      {!known.includes("book_of_ancient_secrets") && " Relearn Book of Ancient Secrets to cast them."}
    </p>}
    {character.level >= 3 && !supplies.pactTome && !supplies.pactBlade && <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
      <legend>Pact of the Chain</legend>
      <p className="small">Learn Find Familiar without using a known-spell choice. You can cast it as a ritual, and your familiar can take the form of an imp, pseudodragon, quasit, or sprite.</p>
      {!supplies.pactChain && <button type="button" className="ghost-button"
        onClick={() => onUse({ kind: "pact-chain", revision })}>Choose Pact of the Chain permanently</button>}
    </fieldset>}
    {character.level >= 3 && !supplies.pactTome && !supplies.pactChain && <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
      <legend>Pact of the Blade{Boolean(supplies.pactBlade) && " · chosen"}</legend>
       <p className="small">Conjure a magical melee weapon in an empty hand. You are proficient with it.</p>
       {!supplies.pactBlade && <button type="button" className="ghost-button"
         onClick={() => onUse({ kind: "pact-blade", revision })}>Choose Pact of the Blade permanently</button>}
       {supplies.pactBlade && supplies.pactRelics?.map(relic => <div key={relic.id}>
         {relic.name}{relic.bonus ? ` (+${relic.bonus})` : ""}{" "}
         <button type="button" className="ghost-button" disabled={supplies.equipment?.weapon !== null || Boolean(supplies.equipment?.offhand)}
           onClick={() => onUse(relic === bond ? { kind: "unbind-pact-relic", revision } : { kind: "bind-pact-relic", revision, relicId: relic.id })}>
           {relic === bond ? "Break bond" : "Bind weapon"} · one-hour ritual
         </button>
       </div>)}
       {supplies.pactBlade && (pact ? <>
         <p>{bond?.name ?? gearName(pact.weapon)}{pact.twoHanded && " · two-handed grip"}</p>
         {versatileDamage(pact.weapon) && !supplies.equipment?.shield && <button type="button" className="ghost-button"
           onClick={() => onUse({ kind: "pact-weapon", revision, change: { kind: "grip", twoHanded: !pact.twoHanded } })}>
           {pact.twoHanded ? "Use one hand" : "Use both hands"}
         </button>}
         <button type="button" className="ghost-button"
           onClick={() => onUse({ kind: "pact-weapon", revision, change: { kind: "dismiss" } })}>Dismiss pact weapon</button>
       </> : pactForm ? <>
         <label className="field">Weapon form<select value={pactForm} onChange={event =>
           setForm(WeaponKeySchema.parse(event.target.value))}>
           {pactForms.map(key => <option value={key} key={key}>{gearName(key)}</option>)}
         </select></label>
         <button type="button" className="ghost-button"
           onClick={() => onUse({ kind: "pact-weapon", revision, change: { kind: "conjure", weapon: pactForm } })}>Conjure pact weapon</button>
        </> : <>
          <p className="small">Stow your weapons before conjuring a pact weapon.</p>
          {supplies.equipment?.weapon && <button type="button" className="ghost-button"
            onClick={() => onUse({ kind: "equip", slot: "weapon", item: null, revision })}>Stow main-hand weapon</button>}
          {supplies.equipment?.offhand && <button type="button" className="ghost-button"
            onClick={() => onUse({ kind: "equip", slot: "offhand", item: null, revision })}>Stow offhand weapon</button>}
        </>)}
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

export function GrantPactRelic({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [weapon, setWeapon] = useState<(typeof WeaponKeySchema.options)[number]>("dagger");
  const [name, setName] = useState("");
  const [bonus, setBonus] = useState(1);
  return <details className="panel">
    <summary>Found magic weapon · {character.name}</summary>
    <p className="small">Record an owned weapon eligible for Pact of the Blade. Exclude artifacts and sentient weapons.</p>
    <label className="field">Name <input value={name} maxLength={80} onChange={event => setName(event.target.value)} /></label>
    <label className="field">Weapon <select value={weapon} onChange={event => setWeapon(WeaponKeySchema.parse(event.target.value))}>
      {WeaponKeySchema.options.map(key => <option key={key} value={key}>{gearName(key)}</option>)}
    </select></label>
    <label className="field">Attack and damage bonus <select value={bonus} onChange={event => setBonus(Number(event.target.value))}>
      {[0, 1, 2, 3].map(value => <option key={value} value={value}>+{value}</option>)}
    </select></label>
    <button type="button" className="ghost-button" disabled={disabled || !name.trim()} onClick={() => {
      onUse({ kind: "grant-pact-relic", revision: characterSupplies(character).revision, relic: { name: name.trim(), weapon, bonus } });
      setName("");
    }}>Grant magic weapon</button>
  </details>;
}
