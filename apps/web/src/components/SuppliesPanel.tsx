import { useState } from "react";
import {characterSpells,remainingSlots} from "@dnd/rules-engine";
import { characterSupplies, GearKeySchema, MetamagicSchema, TRACKED_ITEMS, versatileDamage, type Character, type UseSuppliesInput } from "@dnd/shared";
import { canDualWield, canEquipArmor, canEquipShield, channelDivinityRemaining, channelDivinityUses, CLASS_PRESETS, gearName, isGearWeapon, isLightMeleeWeapon, kiRemaining, layOnHandsRemaining, lifeAtZero, slotRecoveryOptions, sorcerousRestorationPoints, weaponFitsShield } from "@dnd/rules-engine";
import WildShapeControls from "./WildShapeControls";
import FlexibleCastingControls from "./FlexibleCastingControls";
import LayOnHandsControls from "./LayOnHandsControls";
import RuleHelp from "./RuleHelp";
import { classAbilityHelp } from "../class-ability-help";
import { gearQuantity, ownedHealingPotions, remainingKitUses, usableInventoryItem } from "@dnd/shared";
import MarketPanel from "./MarketPanel";
import WarlockChoices from "./WarlockChoices";
import LandCircleChoices from "./LandCircleChoices";
import DraconicBloodlineChoices from "./DraconicBloodlineChoices";
import LoreCollegeChoices from "./LoreCollegeChoices";
import RangerTrainingChoices from "./RangerTrainingChoices";
import BackgroundChoices from "./BackgroundChoices";
import { CopyWrittenSpell } from "./FoundSpells";
import { canChooseEvocationSchool, isOpenHand, METAMAGIC, metamagicLimit, recoverableAmmunition, relentlessRageDC, songOfRestDie } from "@dnd/rules-engine";
import type { ShortRestWindow } from "@dnd/shared";

interface Props {
  carriedClues?: string[];
  character: Character;
  party: Character[];
  marketOpen: boolean;
  rest?: ShortRestWindow;
  progressRevision: number;
  disabled: boolean;
  onUse: (input: UseSuppliesInput) => void;
}

export default function SuppliesPanel({ character, party, marketOpen, rest, progressRevision, disabled, onUse, carriedClues }: Props) {
  const [dice, setDice] = useState(1);
  const [perform, setPerform] = useState(false);
  const [skipSong, setSkipSong] = useState(false);
  const leader = rest?.progressRevision === progressRevision && rest.remainingIds.includes(character.id)
    ? party.find(hero => hero.id === rest.leaderId) : undefined;
  const performSong = !leader && perform && songOfRestDie(character) ? true : undefined;
  const songDie = leader && rest?.song ? songOfRestDie(leader) : 0;
  const recoverable = recoverableAmmunition(characterSupplies(character));
  const { revision, healingPotions, hitDiceSpent, secondWindSpent, inspirationSpent, actionSurgeSpent, kiSpent, channelDivinitySpent, wildShapeSpent, equipment, inventory } = characterSupplies(character);
  const trackedItems = (inventory ?? []).filter(({ item }) => !usableInventoryItem(item)).map(({ item, quantity }) => ({
    item, quantity, name: TRACKED_ITEMS.get(item)?.name ?? item,
  })).sort((first, second) => first.name.localeCompare(second.name));
  const offhandChoices = equipment?.items.filter(isLightMeleeWeapon) ?? [];
  const metamagic = character.supplies?.metamagic ?? [];
  const metamagicPicks = metamagicLimit(character);
  const [recovery, setRecovery] = useState<{ revision: number; slots: number[] }>();
  const slotRecovery = slotRecoveryOptions(character);
  const recoveryName = slotRecovery.kind === "natural" ? "Natural Recovery" : "Arcane Recovery";
  const recoverSlots = slotRecovery.slots.map((maximum, index) => Math.min(maximum,
    recovery?.revision === revision ? recovery.slots[index] ?? 0 : 0));
  const recoveryCost = recoverSlots.reduce((total, count, index) => total + count * (index + 1), 0);
  const remaining = Math.max(0, character.level - hitDiceSpent);
  const canHeal = !disabled && character.hp > 0 && character.hp < character.maxHp;
  const hasShortRestRecovery = secondWindSpent || Boolean(actionSurgeSpent || kiSpent || channelDivinitySpent || wildShapeSpent ||
     character.supplies?.relentlessRageAttempts || character.supplies?.wildShapeRelentlessSpent ||
     character.supplies?.breathWeaponSpent || character.supplies?.resistanceChosen) || recoveryCost > 0 ||
    (character.className === "warlock" && character.slotsUsed.some((used) => used > 0)) ||
    (character.className === "bard" && character.level >= 5 && Boolean(inspirationSpent)) ||
    sorcerousRestorationPoints(character) > 0;
  const minimumDice = hasShortRestRecovery || performSong ? 0 : 1;
  const canRest = !disabled && character.hp > 0 && (canHeal && remaining > 0 || hasShortRestRecovery || Boolean(performSong));
  const diceToSpend = canHeal ? Math.min(remaining, Math.max(minimumDice, dice)) : 0;
  const healing=characterSpells(character).flatMap(({key,name})=>
    key==="cure_wounds" || key==="healing_word" ? [{key,name} as const] : []);
  const patients=party.filter(h=>h.hp<h.maxHp && lifeAtZero(h)?.status!=="dead" && !h.supplies?.carriedWildShape);
  return (
    <details className="sheet-supplies">
      <summary>Inventory, supplies and short rest</summary>
      {carriedClues?.length ? <p><strong>Story items:</strong> {carriedClues.join(", ")}</p> : null}
      {healing.length>0 && patients.length>0 && <fieldset className="combat-action-fields"
        disabled={disabled || !character.hp || !remainingSlots(character,1) || !!character.supplies?.carriedWildShape}>
        <legend>Heal the party · {remainingSlots(character,1)} level 1 slots left</legend>
        {patients.map(h=><div key={h.id}>
          <strong>{h.name} · {h.hp}/{h.maxHp} HP</strong>
          {healing.map(({key,name})=>
            <button key={key} type="button" className="ghost-button"
              onClick={()=>onUse({kind:"healing-spell",revision,spell:key,targetId:h.id,targetHp:h.hp,slotsUsed:character.slotsUsed[0]??0})}>
              Cast {name} on {h.name} · 1 slot
            </button>)}
        </div>)}
      </fieldset>}
      <BackgroundChoices key={character.id} character={character} disabled={disabled} onUse={onUse} />
      <CopyWrittenSpell character={character} disabled={disabled} onUse={onUse} />
      {character.className === "warlock" && <WarlockChoices character={character} disabled={disabled} onUse={onUse} />}
      {character.className === "druid" && character.level >= 2 && <LandCircleChoices character={character} disabled={disabled} onUse={onUse} />}
      {character.className === "sorcerer" && <DraconicBloodlineChoices character={character} disabled={disabled} onUse={onUse} />}
      {metamagicPicks > 0 && <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
        <legend>Metamagic · {metamagic.length}/{metamagicPicks}</legend>
        {MetamagicSchema.options.map(option => <div key={option}>
          <p className="small"><strong>{METAMAGIC[option].name}{metamagic.includes(option) && " · learned"}</strong> — {METAMAGIC[option].description}</p>
          {!metamagic.includes(option) && metamagic.length < metamagicPicks && <button type="button" className="ghost-button"
            onClick={() => onUse({ kind: "metamagic", revision, option })}>Learn {METAMAGIC[option].name}</button>}
        </div>)}
      </fieldset>}
      {character.className === "bard" && character.level >= 3 && <LoreCollegeChoices character={character} disabled={disabled} onUse={onUse} />}
      {character.className === "ranger" && <RangerTrainingChoices key={character.id} character={character} disabled={disabled} onUse={onUse} />}
      {canChooseEvocationSchool(character) && <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
        <legend>School of Evocation</legend>
        <p className="small">Sculpt Spells lets you protect creatures caught in your instantaneous area evocations.</p>
        <button className="ghost-button" type="button"
          onClick={() => onUse({ kind: "evocation-school", revision })}>Choose School of Evocation permanently</button>
      </fieldset>}
      <MarketPanel character={character} open={marketOpen} disabled={disabled} onUse={onUse} />
      {recoverable.length > 0 && <button className="ghost-button" type="button" disabled={disabled || !character.hp}
        onClick={() => onUse({ kind: "recover-ammunition", revision })}>
        Search battlefield (1 min) · Recover {recoverable.map(({ quantity, name }) => `${quantity} × ${name}`).join(", ")}
      </button>}
      <p className="small">Potions of Healing: {healingPotions} · Hit Dice: {remaining}/{character.level}d{CLASS_PRESETS[character.className].hitDie}</p>
      {remainingKitUses(inventory) > 0 && <p className="small">Healer’s kit: {remainingKitUses(inventory)} uses left · stabilize a dying ally in combat</p>}
      {ownedHealingPotions(inventory).map(({ tier, name, dice, bonus, quantity }) => (
        <button key={tier} type="button" className="ghost-button" disabled={!canHeal || !!character.supplies?.carriedWildShape}
          onClick={() => onUse({ kind: "drink-potion", tier, revision })}>
          Drink {name} ({dice}d4 + {bonus} HP) · {quantity} left
        </button>
      ))}
      {!!equipment?.items.length && <p className="small"><strong>Owned gear:</strong> {equipment.items.map((key) => {
        const count = gearQuantity(equipment, key);
        return count > 1 ? `${count} × ${gearName(key)}` : gearName(key);
      }).join(", ")}</p>}
      {trackedItems.length > 0 && (
        <>
          <p className="small"><strong>Tracked items</strong> · use adjudicated at the table</p>
          <ul>
            {trackedItems.map(({ item, name, quantity }) => <li key={item}>{quantity} × {name}</li>)}
          </ul>
        </>
      )}
      {character.className === "monk" && character.level >= 2 && <p className="small">Ki: {kiRemaining(character)}/{character.level}</p>}
      {character.className === "barbarian" && character.level >= 11 && <p className="small">
        Relentless Rage: DC {relentlessRageDC(character.supplies?.relentlessRageAttempts)} · resets to 10 on a short or long rest.
      </p>}
      {character.martialTraining?.archetype === "devotion" && (
        <p className="small">Channel Divinity: {channelDivinityRemaining(character)}/1</p>
      )}
      {character.className === "cleric" && character.level >= 2 && (
        <p className="small">Channel Divinity: {channelDivinityRemaining(character)}/{channelDivinityUses(character.level)}</p>
      )}
      {character.className === "druid" && character.level >= 2 && (
        <WildShapeControls character={character} exploration showTransform
          actionAvailable={!disabled && character.hp > 0 && !character.supplies?.contactMadness && !character.supplies?.permanentForm}
          bonusAvailable={!disabled}
          onTransform={form => onUse({ kind: "wild-shape", revision, form, seen: true })}
          onRevert={() => onUse({ kind: "revert-wild-shape", revision })} />
      )}
      {equipment && (["weapon", "armor"] as const).map((slot) => {
        const options = equipment.items.filter((item) => item !== "shield" && isGearWeapon(item) === (slot === "weapon"));
        if (!options.length) return null;
        return (
          <label className="field gear-slot" key={slot}>
             <span><ActionIcon kind={slot === "weapon" ? "slashing" : "shield"} />{slot === "weapon" ? "Equipped weapon" : "Equipped armor"}</span>
            <select value={equipment[slot] ?? ""} disabled={disabled || character.hp === 0} onChange={(event) =>
              onUse({ kind: "equip", revision, slot, item: event.target.value ? GearKeySchema.parse(event.target.value) : null })
            }>
              {equipment.startingKit ? (
                slot === "armor" ? <option value="">Unarmored</option> : !equipment.weapon && <option value="">Unarmed</option>
              ) : (
                 <option value="" disabled={slot === "weapon" && Boolean(equipment.shield && !weaponFitsShield(character))}>Starting {slot}</option>
              )}
              {options.map((item) => {
                 const unavailable = item !== "shield" && !isGearWeapon(item) && !canEquipArmor(character, item);
                return <option key={item} value={item} disabled={unavailable}>{gearName(item)}{unavailable ? " (not proficient)" : ""}</option>;
              })}
            </select>
          </label>
        );
      })}
       {equipment && versatileDamage(equipment.weapon) && (
         <button className="ghost-button" type="button"
           disabled={disabled || character.hp === 0 || Boolean(equipment.shield || equipment.offhand)}
           onClick={() => onUse({ kind: "change-grip", revision, twoHanded: !equipment.twoHandedGrip })}>
           {equipment.twoHandedGrip ? "Switch to one hand" : `Use both hands (${versatileDamage(equipment.weapon)})`}
         </button>
       )}
       {equipment && (offhandChoices.length > 0 || equipment.offhand) && (
         <label className="field">
           <span>Offhand weapon</span>
           <select value={equipment.offhand ?? ""} disabled={disabled || character.hp === 0} onChange={(event) =>
             onUse({ kind: "equip", revision, slot: "offhand", item: event.target.value ? GearKeySchema.parse(event.target.value) : null })
           }>
             <option value="">Free hand</option>
             {offhandChoices.map((item) => <option key={item} value={item}
               disabled={!canDualWield({ ...character, supplies: { ...characterSupplies(character), equipment: { ...equipment, offhand: item } } })}>
               {gearName(item)}
             </option>)}
           </select>
            <span className="muted small">Requires two light melee weapons and no shield. Matching weapons need two copies.</span>
         </label>
       )}
       {equipment?.items.includes("shield") && canEquipShield(character.className) && (
        <button className="ghost-button" type="button"
            disabled={disabled || character.hp === 0 || Boolean(equipment.offhand || equipment.twoHandedGrip) || !weaponFitsShield(character, equipment.weapon)}
          onClick={() => onUse({ kind: "equip", revision, slot: "shield", item: equipment.shield ? null : "shield" })}>
          {equipment.shield ? "Remove shield" : "Equip shield (+2 AC)"}
        </button>
      )}
      <button className="ghost-button" type="button" disabled={!canHeal || !healingPotions} onClick={() => onUse({ kind: "drink-potion", revision })}>
        Drink potion
      </button>
      {isOpenHand(character, 6) && (
        <button className="ghost-button" type="button" disabled={!canHeal || character.supplies?.wholenessSpent}
          onClick={() => onUse({ kind: "wholeness-of-body", revision })}>
          Wholeness of Body {character.supplies?.wholenessSpent ? "(long rest to restore)" : `· ${3 * character.level} HP`}
        </button>
      )}
      {character.className === "fighter" && (
        <div className="rule-help-row">
          <button className="ghost-button" type="button" disabled={!canHeal || secondWindSpent} onClick={() => onUse({ kind: "second-wind", revision })}>
            {secondWindSpent ? "Second Wind (rest to restore)" : "Second Wind"}
          </button>
          <RuleHelp name="Second Wind" description={classAbilityHelp.secondWind(character.level)} />
        </div>
      )}
      {character.className === "paladin" && (
        <LayOnHandsControls targets={party.filter((hero) => hero.hp < hero.maxHp && lifeAtZero(hero)?.status !== "dead")}
          remaining={layOnHandsRemaining(character)} disabled={disabled || character.hp === 0}
          onHeal={(targetId, points) => onUse({ kind: "lay-on-hands", revision, targetId, points })} />
      )}
      <FlexibleCastingControls character={character} disabled={disabled}
        onConvert={(conversion) => onUse({ kind: "flexible-casting", revision, conversion })} />
      {character.className === "warlock" && character.level >= 20 && (
        <div className="rule-help-row">
          <button className="ghost-button" type="button"
            disabled={disabled || character.hp <= 0 || character.supplies?.eldritchMasterSpent || !character.slotsUsed.some((used) => used > 0)}
            onClick={() => onUse({ kind: "eldritch-master", revision })}>
            {character.supplies?.eldritchMasterSpent ? "Eldritch Master (long rest to restore)" : "Eldritch Master (1 minute)"}
          </button>
          <RuleHelp name="Eldritch Master" description={classAbilityHelp.eldritchMaster} />
        </div>
      )}
      <form className="journal-controls" onSubmit={(event) => {
        event.preventDefault();
        if (canRest && Number.isInteger(diceToSpend)) {
          onUse({ kind: "short-rest", revision, hitDice: diceToSpend, progressRevision, joinRestId: leader ? rest?.id : undefined,
            performSong, skipSong: songDie && skipSong ? true : undefined, ...(recoveryCost > 0 && { recoverSlots }) });
        }
      }}>
        <label className="field">
          <span>Hit Dice to spend</span>
          <input type="number" min={minimumDice} max={Math.max(minimumDice, remaining)} value={diceToSpend} disabled={!canHeal || !remaining} onChange={(event) => setDice(Number(event.target.value))} />
        </label>
        {slotRecovery.slots.some((count) => count > 0) && (
          <fieldset disabled={disabled || character.hp === 0}>
            <legend>
              <span className="rule-help-row">
                {recoveryName} ({recoveryCost}/{slotRecovery.budget} slot levels)
                <RuleHelp name={recoveryName} description={slotRecovery.kind === "natural" ? classAbilityHelp.naturalRecovery : classAbilityHelp.arcaneRecovery} />
              </span>
            </legend>
            {slotRecovery.slots.map((maximum, index) => {
              if (!maximum) return null;
              const level = index + 1;
              const allowed = Math.min(maximum, recoverSlots[index] + Math.floor((slotRecovery.budget - recoveryCost) / level));
              return (
                <label className="field" key={level}>
                  <span>Level {level} slots to recover</span>
                  <select value={recoverSlots[index]} onChange={(event) =>
                    setRecovery({ revision, slots: recoverSlots.map((count, slot) => slot === index ? Number(event.target.value) : count) })
                  }>
                    {Array.from({ length: allowed + 1 }, (_, count) => <option key={count} value={count}>{count}</option>)}
                  </select>
                </label>
              );
            })}
          </fieldset>
        )}
        {!leader && songOfRestDie(character) > 0 && <label className="small">
          <input type="checkbox" checked={perform} disabled={disabled} onChange={event => setPerform(event.target.checked)} />
          Perform Song of Rest · add 1d{songOfRestDie(character)} when you or a listener heals with Hit Dice
        </label>}
        {songDie > 0 && diceToSpend > 0 && <label className="small">
          <input type="checkbox" checked={!skipSong} disabled={disabled} onChange={event => setSkipSong(!event.target.checked)} />
          I can hear Song of Rest · add 1d{songDie} healing
        </label>}
        <p className="small muted">{leader ? `Join ${leader.name}’s short rest without advancing time again.`
          : "A short rest advances time by 1 hour. Allies here can join before the next public action."}</p>
        <button className="ghost-button" type="submit" disabled={!canRest}>{leader ? "Join short rest" : "Short rest"}</button>
      </form>
    </details>
  );
}
import ActionIcon from "./ActionIcon";
