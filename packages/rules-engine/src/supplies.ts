import { CHARACTER_GENDERS, characterSupplies, versatileDamage, type Character, type Equipment, type UseSuppliesInput } from "@dnd/shared";
import { boundPactRelic, canDualWield, canEquipArmor, canEquipShield, characterArmorClass, chooseDraconicBloodline, CLASS_PRESETS, gearName, hasPactBlade, isGearWeapon, isLightMeleeWeapon, pactWeaponOptions, weaponFitsShield } from "./character";
import { abilityModifier, defaultRng, rollD20, rollDice, type Rng } from "./dice";
import { alwaysPreparedSpells, arcanumOptions, canChooseEvocationSchool, cantripOptions, characterSpells, landCircleFor, mysticArcanumSpells,
   hasBookOfAncientSecrets, normalizePreparedSpells, restoreSpellSlots, SPELLS, spellCopyCost, spellSlotsFor, tomeCantripOptions, validSpellbook } from "./spells";
import { METAMAGIC, sorcerousRestorationPoints, useFlexibleCasting, validMetamagic } from "./sorcery";
import { healHero } from "./vitality";
import { expireExplorationWildShape, useExplorationWildShape } from "./wild-shape";
import { relieveHeroExhaustion } from "./exhaustion";
import { isDevotion, isOpenHand } from "./martial";
import { chooseInvocation } from "./invocations";
import { validRangerTraining } from "./ranger";
import { recoverableAmmunition, trade } from "./market";
import { ancestryTrainingOptions, characterTraining, classToolOptions, skillCheckModifier } from "./skills";
import { BackgroundSchema, ItemInventorySchema } from "@dnd/shared";
import { HEALERS_KIT, HEALING_POTIONS, healingPotionKey, remainingKitUses, TRACKED_ITEMS, type CharacterSupplies } from "@dnd/shared";

function recoverAmmunition(character: Character, supplies: CharacterSupplies) {
    const recovered = recoverableAmmunition(supplies);
    if (!recovered.length) return { ok: false as const, error: "No ammunition to recover." };
    const inventory = [...(supplies.inventory ?? [])];
    for (const { item, quantity } of recovered) {
      const index = inventory.findIndex((stack) => stack.item === item);
      const total = (inventory[index]?.quantity ?? 0) + quantity;
      if (total > 9999) return { ok: false as const, error: "Make room in your ammunition stack first." };
      inventory[index < 0 ? inventory.length : index] = { item, quantity: total };
    }
    return { ok: true as const, target: { ...character, supplies: { ...supplies, revision: supplies.revision + 1, inventory, fired: undefined } }, roll: null,
      action: `searches for one minute and recovers ${recovered.map(({ name, quantity }) => `${quantity} × ${name}`).join(", ")}` };
}

function chooseBackground(character: Character, next: CharacterSupplies, background: NonNullable<CharacterSupplies["background"]>) {
    if (next.background || !BackgroundSchema.safeParse(background).success) {
      return { ok: false as const, error: "Choose a background once, with distinct proficiencies." };
    }
    const { languages, tools } = characterTraining(character);
    const skills = [...character.skills, ...background.skills];
    if (background.skills.some((skill) => character.skills.includes(skill)) ||
      background.training.some((choice) => languages.includes(choice) || tools.includes(choice))) {
      return { ok: false as const, error: "Choose new skills, languages or tools." };
    }
    if (background.name === "Acolyte") {
      if (!skills.includes("insight") || !skills.includes("religion")) {
        return { ok: false as const, error: "Acolytes need Insight and Religion. Replace only proficiencies you already have." };
      }
      const items = [...(next.inventory ?? [])];
      for (const key of ["amulet", "book", "block-of-incense", "vestments", "clothes-common", "pouch"]) {
        const item = `equipment:${key}`;
        const index = items.findIndex((entry) => entry.item === item);
        const quantity = (items[index]?.quantity ?? 0) + (key === "block-of-incense" ? 5 : 1);
        items[index < 0 ? items.length : index] = { item, quantity };
      }
      const inventory = ItemInventorySchema.safeParse(items);
      const copper = (next.copper ?? 0) + 1500;
      if (!inventory.success || !Number.isSafeInteger(copper)) return { ok: false as const, error: "Make room for the background equipment." };
      next.inventory = inventory.data;
      next.copper = copper;
    }
    next.background = background;
    return { ok: true as const, target: { ...character, skills, supplies: next }, roll: null,
      action: `chooses the ${background.name} background` };
}

export function spendHealingPotion(supplies: CharacterSupplies, tier?: keyof typeof HEALING_POTIONS, rng: Rng = defaultRng) {
  const next = { ...supplies, revision: supplies.revision + 1 };
  const key = tier && healingPotionKey(tier);
  const name = key ? TRACKED_ITEMS.get(key)!.name : "Potion of Healing";
  if (key) {
    if (!next.inventory?.some(({ item }) => item === key)) return { ok: false as const, error: `That hero has no ${name}.` };
    next.inventory = next.inventory.flatMap((stack) => stack.item !== key ? [stack]
      : stack.quantity > 1 ? [{ ...stack, quantity: stack.quantity - 1 }] : []);
  } else {
    if (!next.healingPotions) return { ok: false as const, error: "That hero has no Potion of Healing." };
    next.healingPotions--;
  }
  const { dice, bonus } = tier ? HEALING_POTIONS[tier] : { dice: 2, bonus: 2 };
  return { ok: true as const, supplies: next, name, roll: rollDice(dice, 4, bonus, rng) };
}

export function spendHealersKit(character: Character): Character | undefined {
  const supplies = characterSupplies(character);
  if (!remainingKitUses(supplies.inventory)) return;
  const inventory = supplies.inventory!.flatMap((stack) => {
    if (stack.item !== HEALERS_KIT) return [stack];
    const spent = (stack.kitUsesSpent ?? 0) + 1;
    if (spent < 10) return [{ ...stack, kitUsesSpent: spent }];
    return stack.quantity > 1 ? [{ item: HEALERS_KIT, quantity: stack.quantity - 1 }] : [];
  });
  return { ...character, supplies: { ...supplies, inventory, revision: supplies.revision + 1 } };
}

export function slotRecoveryOptions(character: Character) {
  const kind = character.className === "wizard" ? "arcane" : landCircleFor(character) ? "natural" : undefined;
  const spent = kind === "arcane" ? character.supplies?.arcaneRecoverySpent : character.supplies?.naturalRecoverySpent;
  const budget = kind && !spent ? Math.ceil(character.level / 2) : 0;
  const slots = spellSlotsFor(character.className, character.level).slice(0, Math.min(budget, 5))
    .map((maximum, index) => Math.min(maximum, character.slotsUsed[index] ?? 0));
  return { kind, budget, slots };
}

export function songOfRestDie(bard: Character) {
  if (bard.className !== "bard" || bard.level < 2 || bard.hp <= 0) return 0;
  return bard.level >= 17 ? 12 : bard.level >= 13 ? 10 : bard.level >= 9 ? 8 : 6;
}

export function useSupplies(character: Character, input: Exclude<UseSuppliesInput, { kind: "lay-on-hands"|"healing-spell" }>, rng: Rng = defaultRng, performingBard?: Character, campaignMinute = 0) {
  const supplies = characterSupplies(character);
  if (input.revision !== supplies.revision) return { ok: false as const, error: "Supplies changed. Try again from the updated sheet." };
  if (character.hp === 0) return { ok: false as const, error: "A hero at 0 HP cannot use supplies." };
  if (input.kind === "wild-shape" || input.kind === "revert-wild-shape") {
    return useExplorationWildShape(character, campaignMinute, input.kind === "wild-shape" ? input.form : undefined);
  }
  if (supplies.carriedWildShape && (input.kind === "equip" || input.kind === "drink-potion" || input.kind === "recover-ammunition")) {
    return { ok: false as const, error: "Revert from Wild Shape before using equipment." };
  }
  if (input.kind === "trade") return trade(character, input);
  if (input.kind === "draconic-bloodline") {
    const trained = chooseDraconicBloodline(character, input.dragon);
    if (!trained.ok) return trained;
    return { ok: true as const, target: trained.character, roll: null, action: `chooses a ${input.dragon} dragon ancestor` };
  }
  if (input.kind === "recover-ammunition") return recoverAmmunition(character, supplies);
  const next = { ...supplies, revision: supplies.revision + 1 };
  if (input.kind === "metamagic") {
    next.metamagic = [...(supplies.metamagic ?? []), input.option];
    const target = { ...character, supplies: next };
    if (!validMetamagic(target)) return { ok: false as const, error: "Choose a new Metamagic option within your sorcerer’s available picks." };
    return { ok: true as const, target, roll: null, action: `learns ${METAMAGIC[input.option].name}` };
  }
  if (input.kind === "favored-enemy" || input.kind === "favored-terrain") {
    if (input.kind === "favored-enemy") {
      if (input.choice.language && characterTraining(character).languages.includes(input.choice.language)) {
        return { ok: false as const, error: "Choose a new language spoken by your favored enemies." };
      }
      next.favoredEnemies = [...(supplies.favoredEnemies ?? []), input.choice];
    } else {
      next.favoredTerrains = [...(supplies.favoredTerrains ?? []), input.terrain];
    }
    const target = { ...character, supplies: next };
    if (!validRangerTraining(target)) {
      return { ok: false as const, error: "Choose distinct favored enemies or terrain within your ranger’s available training picks." };
    }
    const action = input.kind === "favored-terrain" ? `chooses ${input.terrain} as favored terrain` : "chooses a favored enemy";
    return { ok: true as const, target, roll: null, action };
  }
  if (input.kind === "lore-college") {
    if (character.className !== "bard" || character.level < 3 || supplies.loreCollege) {
      return { ok: false as const, error: "A bard can choose the College of Lore once, from level 3." };
    }
    if (new Set(input.skills).size !== 3 || input.skills.some(skill => character.skills.includes(skill))) {
      return { ok: false as const, error: "Choose three different skills you aren't already proficient in." };
    }
    next.loreCollege = input.skills;
    return { ok: true as const, target: { ...character, skills: [...character.skills, ...input.skills], supplies: next }, roll: null,
      action: "joins the College of Lore" };
  }
  if (input.kind === "evocation-school") {
    if (!canChooseEvocationSchool(character)) {
      return { ok: false as const, error: "Only an untrained wizard of level 2 or higher can choose the School of Evocation." };
    }
    next.evocationSchool = true;
    return { ok: true as const, target: { ...character, supplies: next }, roll: null, action: "joins the School of Evocation" };
  }
  if (input.kind === "pact-tome" || input.kind === "pact-chain" || input.kind === "pact-blade") {
    if (character.className !== "warlock" || character.level < 3 || supplies.pactTome || supplies.pactChain || supplies.pactBlade) {
      return { ok: false as const, error: "A warlock can choose one Pact Boon, from level 3." };
    }
    if (input.kind === "pact-chain") {
      next.pactChain = true;
      return { ok: true as const, target: { ...character, supplies: next }, roll: null,
        action: "chooses Pact of the Chain and learns Find Familiar" };
    }
    if (input.kind === "pact-blade") {
      next.pactBlade = true;
      return { ok: true as const, target: { ...character, supplies: next }, roll: null, action: "chooses Pact of the Blade" };
    }
    const options = new Set(tomeCantripOptions(character).map(spell => spell.key));
    if (new Set(input.cantrips).size !== 3 || input.cantrips.some(key => !options.has(key))) {
      return { ok: false as const, error: "Choose three different SRD cantrips you don't already know." };
    }
    next.pactTome = input.cantrips;
    return { ok: true as const, target: { ...character, supplies: next }, roll: null, action: "chooses Pact of the Tome and receives a Book of Shadows" };
  }
  if (input.kind === "land-circle") {
    if (character.className !== "druid" || character.level < 2 || supplies.landCircle) {
      return { ok: false as const, error: "A druid can choose one Circle of the Land terrain from level 2." };
    }
    if (!cantripOptions("druid", character.lineage).some(spell => spell.key === input.cantrip) ||
        characterSpells(character).some(spell => spell.key === input.cantrip)) {
      return { ok: false as const, error: "Choose a druid cantrip you don't already know." };
    }
    next.landCircle = { terrain: input.terrain, cantrip: input.cantrip };
    const trained = { ...character, supplies: next };
    const granted = new Set(alwaysPreparedSpells(trained).map(spell => spell.key));
    const target = normalizePreparedSpells({ ...trained, preparedSpells: character.preparedSpells.filter(key => !granted.has(key)) });
    return { ok: true as const, target, roll: null, action: `joins the Circle of the Land (${input.terrain}) and learns ${SPELLS[input.cantrip].name}` };
  }
  if (input.kind === "background") return chooseBackground(character, next, input.background);
  if (input.kind === "grant-pact-relic" || input.kind === "bind-pact-relic" || input.kind === "unbind-pact-relic") {
    const fail = (error: string) => ({ ok: false as const, error });
    if (!hasPactBlade(character)) return fail("Choose a Pact of the Blade warlock.");
    const relics = next.pactRelics ?? [];
    if (input.kind === "grant-pact-relic") {
      if (relics.length >= 12) return fail("This warlock already has twelve recorded magic weapons.");
      next.pactRelics = [...relics, { ...input.relic, id: `weapon-${next.revision}` }];
      return { ok: true as const, target: { ...character, supplies: next }, roll: null, action: `receives ${input.relic.name}` };
    }
    if (character.hp <= 0 || next.contactMadness || next.carriedWildShape || next.permanentForm ||
        next.equipment?.weapon !== null || next.equipment.offhand) return fail("The ritual requires a conscious warlock with their main hand free to hold the weapon.");
    const selected = input.kind === "bind-pact-relic" ? relics.find(relic => relic.id === input.relicId) : undefined;
    if (input.kind === "bind-pact-relic" && (!selected || next.pactBondId === selected.id)) return fail("Choose another owned magic weapon.");
    if (input.kind === "unbind-pact-relic" && !boundPactRelic(character)) return fail("There is no bond to break.");
    next.pactBondId = selected?.id;
    next.conjuredPactWeapon = undefined;
    return { ok: true as const, target: { ...character, supplies: next }, roll: null, bookMinutes: 60,
      action: selected ? `binds ${selected.name} over a one-hour ritual` : "breaks the magic weapon bond over a one-hour ritual" };
  }
  if (input.kind === "lose-book" || input.kind === "replace-book") {
    if (character.className === "warlock" && next.pactTome) {
      if (Boolean(next.shadowsLost) !== (input.kind === "replace-book")) {
        return { ok: false as const, error: "The Book of Shadows is already in that state." };
      }
      next.shadowsLost = input.kind === "lose-book" ? true : undefined;
      if (next.shadowsLost) next.ancientRituals = next.ancientRituals?.slice(0, 2);
      return { ok: true as const, target: { ...character, supplies: next }, roll: null,
        action: next.shadowsLost ? "loses the Book of Shadows" : "receives a replacement Book of Shadows after a one-hour ceremony",
        bookMinutes: next.shadowsLost ? 0 : 60 };
    }
    if (character.className !== "wizard" || !next.spellbook || Boolean(next.spellbookLost) !== (input.kind === "replace-book")) {
      return { ok: false as const, error: "Choose a wizard with a recorded spellbook in the appropriate state." };
    }
    if (input.kind === "lose-book") {
      next.spellbookLost = true;
      return { ok: true as const, target: { ...character, supplies: next }, roll: null, action: "loses the spellbook", bookMinutes: 0 };
    }
    const retained = character.preparedSpells.filter(key => next.spellbook?.includes(key));
    const ranks = retained.reduce((sum, key) => sum + SPELLS[key].level, 0);
    const copper = ranks * 1000;
    if ((next.copper ?? 0) < copper) return { ok: false as const, error: "Not enough money to transcribe your prepared spells." };
    const copied = new Set(next.copiedSpells);
    const lost = next.spellbook.filter(key => !retained.includes(key) && !copied.has(key)).map(key => SPELLS[key].level);
    if (lost.length) next.lostWizardPicks = [...(next.lostWizardPicks ?? []), ...lost];
    next.spellbook = retained;
    const retainedCopies = retained.filter(key => copied.has(key));
    next.copiedSpells = retainedCopies.length ? retainedCopies : undefined;
    next.spellbookLost = undefined;
    next.copper = (next.copper ?? 0) - copper;
    return { ok: true as const, target: { ...character, supplies: next }, roll: null,
      action: `replaces the spellbook and transcribes ${retained.length} prepared spells for ${copper / 100} gp`, bookMinutes: ranks * 60 };
  }
  if (input.kind === "found-spell" || input.kind === "copy-spell") {
    const spell = SPELLS[input.spell];
    const found = next.foundSpells ?? [];
    const tome = hasBookOfAncientSecrets(character);
    if (next.spellbookLost || next.shadowsLost) return { ok: false as const, error: "Replace the lost book first." };
    if (!spell.level || (tome ? !spell.ritual || next.ancientRituals?.includes(spell.key)
      : character.className !== "wizard" || !spell.classes.includes("wizard") || next.spellbook?.includes(spell.key))) {
      return { ok: false as const, error: tome ? "Choose a ritual not already in your Book of Shadows." : "Choose a leveled wizard spell not already recorded." };
    }
    if (input.kind === "found-spell") {
      if (found.includes(spell.key)) return { ok: false as const, error: "That spell is already available to copy." };
       next.foundSpells = [...found, spell.key];
       if (input.scroll) next.foundSpellScrolls = [...(next.foundSpellScrolls ?? []), spell.key];
       return { ok: true as const, target: { ...character, supplies: next }, roll: null,
         action: input.scroll ? `finds a spell scroll of ${spell.name}` : `finds a written copy of ${spell.name}` };
    }
    if (!(tome || next.spellbook) || !found.includes(spell.key)) {
      return { ok: false as const, error: tome ? "Find a written copy of the ritual first." : "Record your spellbook and find the spell first." };
    }
    if (tome) {
      if (spell.level > Math.ceil(character.level / 2)) return { ok: false as const, error: "That ritual exceeds half your warlock level, rounded up." };
      next.ancientRituals = [...next.ancientRituals!, spell.key];
    } else {
      next.copiedSpells = [...(next.copiedSpells ?? []), spell.key];
      next.spellbook = [...next.spellbook!, spell.key];
      if (!validSpellbook({ ...character, supplies: next }, next.spellbook)) {
        return { ok: false as const, error: "You cannot prepare spells of that level yet." };
      }
    }
    const { copper, minutes } = spellCopyCost(character, spell);
    if ((next.copper ?? 0) < copper) return { ok: false as const, error: "Not enough money for ink and materials." };
     next.copper = (next.copper ?? 0) - copper;
     next.foundSpells = found.length > 1 ? found.filter((key) => key !== spell.key) : undefined;
     const fromScroll = next.foundSpellScrolls?.includes(spell.key);
     const scrolls = next.foundSpellScrolls?.filter(key => key !== spell.key);
     next.foundSpellScrolls = scrolls?.length ? scrolls : undefined;
     const dc = 10 + spell.level;
     const roll = fromScroll ? rollD20(skillCheckModifier(character, "arcana"), "normal", rng) : null;
     if (roll && roll.total < dc) {
       next.spellbook = character.supplies?.spellbook;
       next.copiedSpells = character.supplies?.copiedSpells;
       next.ancientRituals = character.supplies?.ancientRituals;
       return { ok: true as const, target: { ...character, supplies: next }, roll,
         action: `fails to copy ${spell.name} (Arcana ${roll.total} vs DC ${dc}); the scroll is destroyed` };
     }
     return { ok: true as const, target: { ...character, supplies: next }, roll,
       action: `copies ${spell.name} into the ${tome ? "Book of Shadows" : "spellbook"} for ${copper / 100} gp over ${minutes / 60} ${minutes === 60 ? "hour" : "hours"}` };
  }
  if (input.kind === "ancestry-training" || input.kind === "class-tool") {
    if (input.kind === "ancestry-training") {
      if (!ancestryTrainingOptions(character).some((option) => option === input.choice)) {
        return { ok: false as const, error: "Choose an available ancestry proficiency." };
      }
      next.ancestryTraining = input.choice;
    } else {
      if (!classToolOptions(character).includes(input.choice)) return { ok: false as const, error: "Choose an available class tool." };
      next.classTools = [...(next.classTools ?? []), input.choice];
    }
    return { ok: true as const, target: { ...character, supplies: next }, roll: null, action: `learns ${input.choice}` };
  }
  if (input.kind === "choose-arcanum") {
    const spell = SPELLS[input.spell];
    if (!mysticArcanumSpells(character).some(({ level }) => level === spell.level) ||
      !arcanumOptions(spell.level).includes(spell)) return { ok: false as const, error: "Choose an unlocked warlock arcanum." };
    if (supplies.arcana?.some((key) => SPELLS[key].level === spell.level) || supplies.arcanumSpent?.includes(spell.level)) {
      return { ok: false as const, error: "That rank is already chosen or spent." };
    }
    next.arcana = [...(supplies.arcana ?? []), spell.key];
    return { ok: true as const, target: { ...character, supplies: next }, roll: null,
      action: `chooses ${spell.name} as a level ${spell.level} Mystic Arcanum` };
  }
  if (input.kind === "invocation") return chooseInvocation(character, next, input.invocation, input.replace, input.rituals);
  if (input.kind === "fiend-patron") {
    if (character.className !== "warlock" || supplies.fiendPatron) return { ok: false as const, error: "Only an unpledged warlock may choose a patron." };
    next.fiendPatron = true;
    return { ok: true as const, target: { ...character, supplies: next }, roll: null, action: "chooses the Fiend as patron" };
  }
  if (input.kind === "fiend-resistance") {
    if (!supplies.fiendPatron || character.level < 10 || supplies.resistanceChosen) {
      return { ok: false as const, error: "Fiendish Resilience requires level 10 and a fresh rest." };
    }
    next.fiendResistance = input.damageType;
    next.resistanceChosen = true;
    return { ok: true as const, target: { ...character, supplies: next }, roll: null,
      action: `chooses resistance to ${input.damageType} damage with Fiendish Resilience` };
  }
  if (input.kind === "flexible-casting") {
    const result = useFlexibleCasting(character, input.conversion);
    return result.ok ? { ok: true as const, target: result.character, action: result.action, roll: null,
      pointsChanged: result.pointsChanged } : result;
  }
  if (input.kind === "eldritch-master") {
    if (character.className !== "warlock" || character.level < 20 || supplies.eldritchMasterSpent) {
      return { ok: false as const, error: "Eldritch Master is available to level 20 warlocks once per long rest." };
    }
    if (!character.slotsUsed.some((used) => used > 0)) {
      return { ok: false as const, error: "You have no expended Pact Magic slots to restore." };
    }
    const target = restoreSpellSlots({ ...character, supplies: { ...next, eldritchMasterSpent: true } });
    return { ok: true as const, target, roll: null,
      action: "spends 1 minute entreating their patron and restores all Pact Magic slots with Eldritch Master" };
  }
  if (input.kind === "change-grip") {
    const equipment = supplies.equipment;
    if (!equipment?.weapon || !versatileDamage(equipment.weapon)) {
      return { ok: false as const, error: "Equip a versatile weapon to change grip." };
    }
    if (input.twoHanded && (equipment.shield || equipment.offhand)) {
      return { ok: false as const, error: "Free your other hand before switching to two hands." };
    }
    if (Boolean(equipment.twoHandedGrip) === input.twoHanded) {
      return { ok: false as const, error: "That grip is already in use." };
    }
    next.equipment = { ...equipment, twoHandedGrip: input.twoHanded ? true : undefined };
    return { ok: true as const, target: { ...character, supplies: next }, roll: null,
      action: `switches to a ${input.twoHanded ? "two" : "one"}-handed grip` };
  }
  if (input.kind === "pact-weapon") {
    if (!hasPactBlade(character) || character.hp <= 0 || supplies.contactMadness || supplies.permanentForm) {
      return { ok: false as const, error: "Only an eligible, conscious Pact of the Blade warlock can use this weapon." };
    }
    const held = supplies.conjuredPactWeapon;
    const { change } = input;
    let action: string;
    if (change.kind === "conjure") {
      if (held || !pactWeaponOptions(character).includes(change.weapon)) {
        return { ok: false as const, error: "Choose a pact weapon that fits your empty main hand." };
      }
      next.conjuredPactWeapon = { weapon: change.weapon };
      action = `conjures a pact ${gearName(change.weapon).toLowerCase()}`;
    } else {
      if (!held) return { ok: false as const, error: "Conjure a pact weapon first." };
      if (change.kind === "dismiss") {
        next.conjuredPactWeapon = undefined;
        action = "dismisses their pact weapon";
      } else {
        if (!versatileDamage(held.weapon) || (change.twoHanded && supplies.equipment?.shield) ||
          Boolean(held.twoHanded) === change.twoHanded) {
          return { ok: false as const, error: "Choose an available grip for your versatile pact weapon." };
        }
        next.conjuredPactWeapon = { ...held, twoHanded: change.twoHanded ? true : undefined };
        action = `uses a ${change.twoHanded ? "two" : "one"}-handed grip on their pact weapon`;
      }
    }
    return { ok: true as const, target: { ...character, supplies: next }, roll: null, action };
  }
  if (input.kind === "equip") {
    const equipment: Equipment = { ...(supplies.equipment ?? { items: [], armor: null, weapon: null }) };
    const { item, slot } = input;
    if (equipment.startingKit && slot === "weapon" && !item && !hasPactBlade(character)) {
      return { ok: false as const, error: "Choose an owned weapon for the main hand." };
    }
    if (item && !equipment.items.includes(item)) return { ok: false as const, error: "That item is not in this hero's pack." };
    if (slot === "weapon" && (!item || isGearWeapon(item))) {
      equipment.weapon = item;
      equipment.twoHandedGrip = undefined;
    } else if (slot === "offhand" && (!item || isLightMeleeWeapon(item))) {
      equipment.offhand = item;
    } else if (slot === "armor" && (!item || (item !== "shield" && !isGearWeapon(item)))) {
       if (item && !canEquipArmor(character, item)) {
        return { ok: false as const, error: "This hero is not proficient with that armor." };
      }
      equipment.armor = item;
    } else if (slot === "shield" && (!item || item === "shield")) {
      if (item && !canEquipShield(character.className)) {
        return { ok: false as const, error: "This hero is not proficient with shields." };
      }
      equipment.shield = item;
    } else {
      return { ok: false as const, error: "Choose an item that fits that equipment slot." };
    }
    if (equipment.shield && (equipment.twoHandedGrip || !weaponFitsShield(character, equipment.weapon))) {
      return { ok: false as const, error: "A shield and a two-handed weapon cannot be equipped together." };
    }
    if (equipment.offhand && !canDualWield({ ...character, supplies: { ...next, equipment } })) {
      return { ok: false as const, error: "Two-weapon fighting requires two light melee weapons and a free shield hand." };
    }
    if ((supplies.equipment?.[slot] ?? null) === equipment[slot]) {
      return { ok: false as const, error: "That equipment slot is already set." };
    }
    const equipped = { ...character, supplies: { ...next, equipment } };
    const pact = supplies.conjuredPactWeapon;
    if (pact && (!pactWeaponOptions(equipped).includes(pact.weapon) || (pact.twoHanded && equipment.shield))) {
      return { ok: false as const, error: "Dismiss your pact weapon or free the required hand before equipping that item." };
    }
    const target = { ...equipped, ac: characterArmorClass(equipped) };
    const possessive = character.gender ? CHARACTER_GENDERS[character.gender].possessive : "their";
    const action = item ? `equips ${gearName(item)}` : slot === "shield" ? `removes ${possessive} shield`
      : slot === "weapon" && hasPactBlade(character) ? `stows ${possessive} main-hand weapon`
      : slot === "offhand" ? `puts away ${possessive} offhand weapon`
      : equipment.startingKit ? `removes ${possessive} armor` : `returns to ${possessive} starting ${slot}`;
    return { ok: true as const, target, roll: null, action };
  }
  if (character.hp === character.maxHp && (input.kind !== "short-rest" || input.hitDice > 0)) {
    return { ok: false as const, error: "That hero is already at full health." };
  }
  if (input.kind === "drink-potion") {
    const potion = spendHealingPotion(supplies, input.tier, rng);
    if (!potion.ok) return potion;
    const target = healHero({ ...character, supplies: potion.supplies }, potion.roll.total);
    return { ok: true as const, roll: potion.roll, target, action: `drinks a ${potion.name}` };
  }
  if (input.kind === "wholeness-of-body") {
    if (!isOpenHand(character, 6) || next.wholenessSpent) {
      return { ok: false as const, error: "Wholeness of Body requires a level 6 Open Hand monk and recharges on a long rest." };
    }
    next.wholenessSpent = true;
    const target = healHero({ ...character, supplies: next }, 3 * character.level);
    return { ok: true as const, roll: null, target, action: "uses Wholeness of Body" };
  }
  if (input.kind === "second-wind") {
    if (character.className !== "fighter" || next.secondWindSpent) {
      return { ok: false as const, error: "Second Wind is unavailable until the fighter finishes a rest." };
    }
    next.secondWindSpent = true;
    const roll = rollDice(1, 10, character.level, rng);
    const target = healHero({ ...character, supplies: next }, roll.total);
    return { ok: true as const, roll, target, action: "uses Second Wind" };
  }
  if (input.hitDice > character.level - next.hitDiceSpent) {
    return { ok: false as const, error: "That hero doesn't have enough Hit Dice left." };
  }
  if (input.performSong && (input.joinRestId || !songOfRestDie(character))) {
    return { ok: false as const, error: "A bard of level 2 or higher can start a short rest with Song of Rest." };
  }
  const regainedPactSlots = character.className === "warlock" && character.slotsUsed.some((used) => used > 0);
  const regainedInspiration = character.className === "bard" && character.level >= 5 && (next.inspirationSpent ?? 0) > 0;
  const regainedActionSurge = character.className === "fighter" && (next.actionSurgeSpent ?? 0) > 0;
  const regainedKi = character.className === "monk" && (next.kiSpent ?? 0) > 0;
  const regainedChannelDivinity = (character.className === "cleric" || isDevotion(character)) && (next.channelDivinitySpent ?? 0) > 0;
  const regainedWildShape = character.className === "druid" && ((next.wildShapeSpent ?? 0) > 0 || next.wildShapeRelentlessSpent);
  const regainedBreathWeapon = next.breathWeaponSpent === true;
  const resetRelentlessRage = Boolean(next.relentlessRageAttempts);
  const regainedSorceryPoints = sorcerousRestorationPoints(character);
  const recoverSlots = input.recoverSlots ?? [];
  const recoveredSlotLevels = recoverSlots.reduce((total, count, index) => total + count * (index + 1), 0);
  if (recoveredSlotLevels > 0) {
    const { kind, budget, slots } = slotRecoveryOptions(character);
    if (recoveredSlotLevels > budget || recoverSlots.some((count, index) => count > (slots[index] ?? 0))) {
      return { ok: false as const, error: `${kind === "natural" ? "Natural Recovery" : "Arcane Recovery"} is unavailable or the selected expended slots exceed its limit.` };
    }
    if (kind === "natural") next.naturalRecoverySpent = true;
    else next.arcaneRecoverySpent = true;
  }
  if (input.hitDice === 0 && !next.resistanceChosen && !next.secondWindSpent && !regainedPactSlots && !regainedInspiration && !regainedActionSurge &&
    !regainedKi && !regainedChannelDivinity && !regainedWildShape && !regainedBreathWeapon && !regainedSorceryPoints && !recoveredSlotLevels &&
    !resetRelentlessRage && !input.performSong) {
    return { ok: false as const, error: "Choose Hit Dice to spend or wait until a feature needs to recover." };
  }
  next.hitDiceSpent += input.hitDice;
  next.resistanceChosen = undefined;
  const regainedSecondWind = next.secondWindSpent;
  if (regainedSecondWind) next.secondWindSpent = false;
  if (regainedInspiration) next.inspirationSpent = 0;
  if (regainedActionSurge) next.actionSurgeSpent = 0;
  if (regainedKi) next.kiSpent = 0;
  if (regainedChannelDivinity) next.channelDivinitySpent = 0;
  if (regainedWildShape) {
    next.wildShapeSpent = 0;
    next.wildShapeRelentlessSpent = undefined;
  }
  next.breathWeaponSpent = undefined;
  next.relentlessRageAttempts = undefined;
  if (regainedSorceryPoints) next.sorceryPointsSpent = (next.sorceryPointsSpent ?? 0) - regainedSorceryPoints;
  const modifier = abilityModifier(character.abilities.con);
  const roll = input.hitDice > 0 ? rollDice(input.hitDice, CLASS_PRESETS[character.className].hitDie, 0, rng) : null;
  const healing = roll?.rolls.reduce((total, die) => total + Math.max(0, die + modifier), 0) ?? 0;
  const rested = recoveredSlotLevels
    ? { ...character, slotsUsed: character.slotsUsed.map((used, index) => used - (recoverSlots[index] ?? 0)) }
    : regainedPactSlots ? restoreSpellSlots(character) : character;
  const bard = input.performSong ? character : performingBard;
  const sides = bard && !input.skipSong && healing > 0 ? songOfRestDie(bard) : 0;
  const songRoll = sides ? rollDice(1, sides, 0, rng) : undefined;
  const afterRest = expireExplorationWildShape({ ...rested, supplies: next }, campaignMinute + (input.joinRestId ? 0 : 60));
  const target = healHero(afterRest, healing + (songRoll?.total ?? 0));
  const action = input.hitDice > 0 ? `spends ${input.hitDice} Hit Dice on a short rest` : "finishes a short rest";
  return {
    ok: true as const, roll: roll && { ...roll, constitutionModifier: modifier }, target, action, songRoll,
    regainedSecondWind, regainedPactSlots, regainedInspiration, regainedActionSurge, regainedKi, regainedChannelDivinity,
    regainedWildShape, regainedBreathWeapon, regainedSorceryPoints, recoveredSlotLevels, resetRelentlessRage,
  };
}

export function clearContactMadness(character: Character): Character {
  const supplies = characterSupplies(character);
  return supplies.contactMadness
    ? { ...character, supplies: { ...supplies, revision: supplies.revision + 1, contactMadness: undefined } }
    : character;
}

export function recoverLongRestSupplies(character: Character, nourished = true): Character {
  const before = characterSupplies(character);
  const recovered = nourished && character.hp > 0 ? relieveHeroExhaustion(character) : character;
  const supplies = characterSupplies(recovered);
  if (!supplies.wholenessSpent && !supplies.indomitableSpent && !supplies.fiendHp && !supplies.resistanceChosen && supplies.hitDiceSpent === 0 && !supplies.secondWindSpent && !supplies.rageSpent &&
    !supplies.inspirationSpent && !supplies.actionSurgeSpent && !supplies.layOnHandsSpent && !supplies.cleansingTouchSpent && !supplies.arcaneRecoverySpent && !supplies.naturalRecoverySpent &&
    !supplies.divineSenseSpent && !supplies.holyNimbusSpent && !supplies.relentlessRageAttempts && recovered === character &&
     !supplies.kiSpent && !supplies.channelDivinitySpent && !supplies.wildShapeSpent && !supplies.wildShapeRelentlessSpent && !supplies.sorceryPointsSpent &&
     !supplies.createdSpellSlots?.length && !supplies.eldritchMasterSpent && !supplies.arcanumSpent?.length && !supplies.thiefOfFiveFatesSpent &&
       !supplies.relentlessEnduranceSpent && !supplies.breathWeaponSpent && !supplies.infernalRebukeSpent && !supplies.resurrectionPenalty &&
       !supplies.auguryCasts && !supplies.communeCasts && !supplies.divinationCasts && !supplies.contactMadness) return character;
  return {
    ...recovered,
    supplies: {
      ...supplies,
      revision: before.revision + 1,
      hitDiceSpent: Math.max(0, supplies.hitDiceSpent - Math.max(1, Math.floor(character.level / 2))),
      fiendHp: undefined, resistanceChosen: undefined,
      indomitableSpent: undefined,
      wholenessSpent: undefined,
      cleansingTouchSpent: undefined,
      divineSenseSpent: undefined, holyNimbusSpent: undefined,
      relentlessRageAttempts: undefined,
      ...(supplies.secondWindSpent && { secondWindSpent: false }),
      ...(supplies.rageSpent && { rageSpent: 0 }),
      ...(supplies.inspirationSpent && { inspirationSpent: 0 }),
      ...(supplies.actionSurgeSpent && { actionSurgeSpent: 0 }),
      ...(supplies.layOnHandsSpent && { layOnHandsSpent: 0 }),
      ...(supplies.kiSpent && { kiSpent: 0 }),
      ...(supplies.channelDivinitySpent && { channelDivinitySpent: 0 }),
       ...(supplies.wildShapeSpent && { wildShapeSpent: 0 }),
       wildShapeRelentlessSpent: undefined,
      ...(supplies.sorceryPointsSpent && { sorceryPointsSpent: 0 }),
      ...(supplies.createdSpellSlots?.length && { createdSpellSlots: undefined }),
       ...(supplies.arcaneRecoverySpent && { arcaneRecoverySpent: false }),
       ...(supplies.naturalRecoverySpent && { naturalRecoverySpent: undefined }),
      ...(supplies.eldritchMasterSpent && { eldritchMasterSpent: false }),
       ...(supplies.arcanumSpent?.length && { arcanumSpent: undefined }),
       ...(supplies.thiefOfFiveFatesSpent && { thiefOfFiveFatesSpent: undefined }),
      ...(supplies.breathWeaponSpent && { breathWeaponSpent: undefined }),
       ...(supplies.relentlessEnduranceSpent && { relentlessEnduranceSpent: undefined }),
       ...(supplies.infernalRebukeSpent && { infernalRebukeSpent: undefined }),
      ...(supplies.resurrectionPenalty && { resurrectionPenalty: supplies.resurrectionPenalty > 1 ? supplies.resurrectionPenalty - 1 : undefined }),
       ...(supplies.auguryCasts && { auguryCasts: undefined }),
       ...(supplies.communeCasts && { communeCasts: undefined }),
       ...(supplies.divinationCasts && { divinationCasts: undefined }),
       ...(supplies.contactMadness && { contactMadness: undefined }),
    },
  };
}
