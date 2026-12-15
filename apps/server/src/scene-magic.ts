import { isExplorationSpellActive, SceneMagicSchema, type CampaignProgress, type Character, type ExplorationSpellEffect,
  type SceneMagic, type SceneMagicAction } from "@dnd/shared";
import { abilityCheck, characterSpells, rollDice, savingThrow, SPELLS, spendSpellSlot, walkingSpeedFor, type Rng } from "@dnd/rules-engine";

const sceneSpells = new Set<string>(SceneMagicSchema.options.map(({ shape }) => shape.spell.value));
const dcSpells = new Set<string>(["hallow", "glyph_of_warding", "symbol", "imprisonment", "levitate"]);
const cloneMinutes = 120 * 1440;
const nameKey = (name: string) => name.toLowerCase();
const sameName = (left: string, right: string) => nameKey(left) === nameKey(right);
const fail = (error: string) => ({ ok: false as const, error });
const uniqueNames = (names: string[]) => new Set(names.map(nameKey)).size === names.length;

export const sceneMagicRecordsDc = (key: string) => dcSpells.has(key);
export const sceneMagicNeedsConfirmation = (key: string) => sceneSpells.has(key);

function sceneMagicError(spell: string, magic?: SceneMagic) {
  if (sceneSpells.has(spell) !== Boolean(magic) || (magic && magic.spell !== spell)) return "Provide matching scene magic options.";
  const types = magic?.spell === "forbiddance" ? magic.creatures : magic?.spell === "hallow" ? magic.excluded : undefined;
  if (types && !uniqueNames(types)) return "List each creature type once.";
  if (magic?.spell === "hallow" && magic.extra && ["energy protection", "energy vulnerability", "other"].includes(magic.extra.effect) &&
    !magic.extra.detail) return "Name the energy type or describe the custom Hallow effect.";
}

type Setup = {
  character: Character;
  effect?: Pick<ExplorationSpellEffect, "sceneMagic" | "sceneMagicState">;
  progress?: Pick<CampaignProgress, "strongholdRenewals" | "imprisonmentResists">;
  indefinite?: true;
  resisted?: true;
  replaces?: (effect: ExplorationSpellEffect) => boolean;
  outcome?: unknown;
};

export function prepareSceneMagic(progress: CampaignProgress, caster: Character, spell: string, target: string,
  magic: SceneMagic | undefined, slot: number, minute: number, dc?: number, rng?: Rng,
): { ok: true; setup: Setup } | { ok: false; error: string } {
  const error = sceneMagicError(spell, magic);
  if (error) return fail(error);
  const setup: Setup = { character: caster };
  if (!magic) return { ok: true, setup };
  setup.effect = { sceneMagic: magic };
  const inSite = (effect: ExplorationSpellEffect) => effect.areaId === progress.currentAreaId && sameName(effect.target, target);
  switch (magic.spell) {
    case "forbiddance": {
      const sameWard = (effect: ExplorationSpellEffect) => effect.spell === spell && inSite(effect);
      const existing = progress.explorationSpells?.find(sameWard);
      if (existing && (existing.casterId !== caster.id || existing.sceneMagic?.spell !== magic.spell ||
        existing.sceneMagic.squareFeet !== magic.squareFeet || existing.expiresMinute === null)) {
        return fail("Choose a site that does not overlap an existing Forbiddance, or renew your own matching temporary ward.");
      }
      const day = Math.floor(minute / 1440);
      const streaks = (progress.strongholdRenewals ?? []).filter((entry) => !entry.forbiddance || entry.lastDay >= day - 1);
      const prior = streaks.find((entry) => entry.forbiddance && entry.casterId === caster.id &&
        entry.areaId === progress.currentAreaId && sameName(entry.target, target));
      const days = prior?.forbiddance?.squareFeet === magic.squareFeet ? prior.days + Number(prior.lastDay !== day) : 1;
      const remaining = streaks.filter((entry) => entry !== prior);
      if (days < 30) remaining.push({ casterId: caster.id, areaId: progress.currentAreaId, target, days, lastDay: day,
        forbiddance: { squareFeet: magic.squareFeet } });
      if (remaining.length > 100) return fail("The journal has reached its ward renewal limit.");
      setup.progress = { strongholdRenewals: remaining };
      setup.replaces = sameWard;
      setup.indefinite = days === 30 ? true : undefined;
      setup.outcome = { days, permanent: days === 30, consumesComponents: days === 30 };
      break;
    }
    case "hallow":
      if (progress.explorationSpells?.some((effect) => effect.spell === spell && inSite(effect))) {
        return fail("Choose a site outside the existing Hallow.");
      }
      break;
    case "glyph_of_warding": {
      const { payload } = magic;
      if (payload.kind === "explosive") break;
      const stored = characterSpells(caster).find(({ key }) => key === payload.spell);
      if (!stored || stored.level === 0 || stored.level > payload.slotLevel || payload.slotLevel > slot ||
        stored.key === spell || stored.key === "symbol" || stored.castingTime === "reaction") {
        return fail("Choose an eligible prepared spell and a second available slot no higher than the glyph's slot.");
      }
      const spent = spendSpellSlot(caster, payload.slotLevel);
      if (!spent.ok) return spent;
      setup.character = spent.character;
      break;
    }
    case "imprisonment": {
      const resists = progress.imprisonmentResists ?? [];
      if (resists.some((entry) => entry.casterId === caster.id && sameName(entry.target, target))) {
        return fail("The creature is immune to this caster's Imprisonment.");
      }
      setup.replaces = (effect) => effect.sceneMagic?.spell === "imprisonment" && sameName(effect.sceneMagic.component, magic.component);
      const save = savingThrow({ dc: dc!, modifier: magic.saveModifier, rng });
      setup.outcome = { save };
      if (save.success) {
        if (resists.length >= 100) return fail("The journal has reached its Imprisonment immunity limit.");
        setup.progress = { imprisonmentResists: [...resists, { casterId: caster.id, target }] };
        setup.resisted = true;
      }
      break;
    }
    case "mislead":
      setup.effect.sceneMagicState = { kind: magic.spell, doubleAt: target, invisible: true, remoteSenses: false };
      break;
    case "levitate": {
      setup.effect.sceneMagicState = { kind: magic.spell, altitudeFeet: magic.riseFeet };
      if (magic.subject.kind === "unwilling creature") {
        const save = savingThrow({ dc: dc!, modifier: magic.subject.constitutionModifier, rng });
        setup.outcome = { save };
        if (save.success) setup.resisted = true;
      }
      break;
    }
    case "clone": {
      if (progress.explorationSpells?.some((effect) => effect.areaId === progress.currentAreaId &&
        effect.sceneMagic?.spell === "clone" && sameName(effect.sceneMagic.vessel, magic.vessel))) {
        return fail("Choose a different vessel; this one already contains a clone.");
      }
      const maturesMinute = minute + cloneMinutes;
      if (!Number.isSafeInteger(maturesMinute)) return fail("Campaign time limit reached.");
      setup.indefinite = true;
      setup.effect.sceneMagicState = { kind: magic.spell, maturesMinute };
      break;
    }
    case "simulacrum":
      setup.effect.sceneMagicState = { kind: magic.spell, hp: Math.floor(magic.maximumHp / 2) };
      setup.replaces = (effect) => effect.spell === spell && effect.casterId === caster.id;
      break;
  }
  return { ok: true, setup };
}

export function validSceneMagic(effect: ExplorationSpellEffect, now: number) {
  const { sceneMagic: magic, sceneMagicState: state, spell } = effect;
  if (sceneMagicError(spell, magic) || (state && state.kind !== spell)) return false;
  if (magic?.spell === "glyph_of_warding" && magic.payload.kind === "spell") {
    const stored = Object.hasOwn(SPELLS, magic.payload.spell) ? SPELLS[magic.payload.spell as keyof typeof SPELLS] : undefined;
    if (!stored || stored.level === 0 || stored.level > magic.payload.slotLevel || magic.payload.slotLevel > (effect.slotLevel ?? 3) ||
      stored.key === "glyph_of_warding" || stored.key === "symbol" || stored.castingTime === "reaction") return false;
  }
  if (spell === "hallow" && state?.kind === "hallow" &&
    (magic?.spell !== "hallow" || !magic.extra || !uniqueNames(state.resisted))) return false;
  if (spell === "clone") return state?.kind === "clone" && state.maturesMinute >= cloneMinutes && state.maturesMinute - now <= cloneMinutes;
  if (spell === "simulacrum") return magic?.spell === spell && state?.kind === spell && state.hp <= Math.floor(magic.maximumHp / 2);
  if (spell === "mislead" || spell === "levitate") return state?.kind === spell;
  return true;
}

const symbolSaves = {
  death: "con", discord: "con", fear: "wis", hopelessness: "cha",
  insanity: "int", pain: "con", sleep: "wis", stunning: "wis",
} as const;

export function resolveSceneMagicAction(progress: CampaignProgress, action: SceneMagicAction, caster?: Character, rng?: Rng) {
  const minute = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  const effects = progress.explorationSpells ?? [];
  const effect = effects.find((entry) => entry.id === action.effectId && isExplorationSpellActive(entry, minute));
  const magic = effect?.sceneMagic;
  const { event } = action;
  if (!effect || !magic || (effect.areaId !== null && effect.areaId !== progress.currentAreaId && event.type !== "activate-clone")) {
    return fail("Choose a recorded scene spell in its eligible location.");
  }
  const state = effect.sceneMagicState;
  const controls = caster?.id === effect.casterId && caster.hp > 0 && !caster.supplies?.contactMadness;
  const name = SPELLS[effect.spell].name;
  const result = (log: string, detail?: unknown, replacement: ExplorationSpellEffect | null = effect) => ({
    ok: true as const, log: `**${name}.** ${log}`, detail, progress: replacement === effect ? progress :
      { ...progress, revision: progress.revision + 1,
        explorationSpells: effects.flatMap((entry) => entry !== effect ? [entry] : replacement ? [replacement] : []) },
  });
  const inscription = magic.spell === "glyph_of_warding" || magic.spell === "symbol" ? magic : undefined;
  switch (event.type) {
    case "ward-travel":
      return magic.spell === "forbiddance" ? result("The ward blocks magical entry.") : fail("Choose a Forbiddance ward.");
    case "ward-creature": {
      if (magic.spell === "forbiddance") {
        const eligible = event.creatureKind && magic.creatures.includes(event.creatureKind);
        const exempt = magic.password && event.password && sameName(magic.password, event.password);
        if (!eligible || exempt) return result("The creature takes no ward damage.");
        const damage = rollDice(5, 10, 0, rng);
        return result(`${event.creature} takes ${damage.total} ${magic.damageType} damage.`, { damage, type: magic.damageType });
      }
      if (magic.spell !== "hallow") return fail("Choose a Hallow or Forbiddance ward.");
      if (event.creatureKind && !magic.excluded?.includes(event.creatureKind)) return result(`${event.creature} cannot enter.`);
      if (!magic.extra || !event.extraApplies) return result("No additional effect applies.");
      const resisted = state?.kind === "hallow" ? state.resisted : [];
      if (resisted.some((entry) => sameName(entry, event.creature))) return result("The creature ignores the additional effect until it leaves.");
      if (event.charismaModifier === undefined) return fail("Supply the creature's Charisma save modifier.");
      const save = savingThrow({ dc: effect.checkDc!, modifier: event.charismaModifier, rng });
      if (!save.success) return result(`Apply ${magic.extra.effect} to ${event.creature}.`, { save, extra: magic.extra });
      if (resisted.length >= 100) return fail("The journal has reached its Hallow resistance limit.");
      return result(`${event.creature} ignores the extra effect until it leaves.`, { save }, {
        ...effect, sceneMagicState: { kind: "hallow", resisted: [...resisted, event.creature] },
      });
    }
    case "leave-hallow":
      if (state?.kind !== "hallow" || !state.resisted.some((entry) => sameName(entry, event.creature))) {
        return fail("Choose a creature that previously resisted this Hallow's extra effect.");
      }
      return result(`${event.creature} leaves the ward.`, undefined, { ...effect, sceneMagicState: {
        kind: "hallow", resisted: state.resisted.filter((entry) => !sameName(entry, event.creature)),
      } });
    case "inspect-inscription": {
      if (!inscription || state?.kind === "symbol") return fail("Choose a hidden inscription.");
      const check = abilityCheck({ dc: effect.checkDc!, modifier: event.investigationModifier, rng });
      return result(check.success ? "The observer finds the glyph." : "The observer fails to find the glyph.", { check });
    }
    case "move-inscription":
      if (inscription?.inscription.kind !== "object") return fail("Choose a glyph in a movable object.");
      return event.distanceFromOriginFeet > 10 ? result("Moving the object breaks the glyph.", undefined, null) :
        result("The object remains within ten feet of its origin.");
    case "trigger-inscription": {
      if (!inscription) return fail("Choose an active Glyph of Warding or Symbol.");
      if (!state && inscription.password && event.password && sameName(inscription.password, event.password)) {
        return result("The password prevents the trigger.");
      }
      if (magic.spell === "glyph_of_warding" && magic.payload.kind === "spell") {
        const { spell, slotLevel } = magic.payload;
        return result(`The glyph releases ${SPELLS[spell as keyof typeof SPELLS].name} at ${event.creature}.`,
          { spell, slotLevel, triggerer: event.creature, fullConcentrationDuration: true }, null);
      }
      if (!uniqueNames(event.targets.map(({ name }) => name))) return fail("List distinct eligible creatures in the glyph's area.");
      const explosive = magic.spell === "glyph_of_warding";
      if (!explosive && magic.spell !== "symbol") return fail("Choose an active Symbol.");
      const expiresMinute = minute + 10;
      if (!explosive && !Number.isSafeInteger(expiresMinute)) return fail("Campaign time limit reached.");
      const condition = magic.spell === "symbol" ? magic.effect : undefined;
      const damageType = magic.spell === "glyph_of_warding" && magic.payload.kind === "explosive" ? magic.payload.damageType :
        condition === "death" ? "necrotic" : undefined;
      const damage = damageType && event.targets.length ? (explosive ? rollDice(5 + (effect.slotLevel ?? 3) - 3, 8, 0, rng) :
        rollDice(10, 10, 0, rng)) : undefined;
      const targets = event.targets.map(({ name, saveModifier, sleepImmune }) => {
        const immune = condition === "sleep" && Boolean(sleepImmune);
        const save = immune ? undefined : savingThrow({ dc: effect.checkDc!, modifier: saveModifier, rng });
        return { name, immune, save, damage: damage && (save?.success ? Math.floor(damage.total / 2) : damage.total),
          condition: !immune && !save?.success && condition !== "death" ? condition : undefined };
      });
      return result([state?.kind === "symbol" ? "The active Symbol affects this group." :
        explosive ? "The runes detonate." : "The Symbol activates for ten minutes.",
      ...targets.map((target) => target.damage !== undefined ? `${target.name} takes ${target.damage} ${damageType} damage.` :
        `${target.name}: ${target.condition ?? (target.immune ? "immune" : "resists")}.`)].join(" "),
      { targets, damage, damageType, saveAbility: condition ? symbolSaves[condition] : "dex",
        conditionMinutes: condition ? (condition === "sleep" ? 10 : 1) : undefined },
      explosive ? null : state?.kind === "symbol" ? effect :
        { ...effect, expiresMinute, sceneMagicState: { kind: "symbol", triggered: true } });
    }
    case "release-prisoner":
      return magic.spell === "imprisonment" && magic.release ? result("The recorded release condition is fulfilled.", undefined, null) :
        fail("Choose an Imprisonment with a fulfilled release condition.");
    case "move-double":
      if (!controls || state?.kind !== "mislead" || event.feet > 2 * walkingSpeedFor(caster)) {
        return fail("Only the conscious caster can move the double, up to twice their speed.");
      }
      return result(`The double moves to ${event.destination}.`, undefined, { ...effect,
        sceneMagicState: { ...state, doubleAt: event.destination } });
    case "double-senses":
      if (!controls || state?.kind !== "mislead") return fail("Only the conscious caster can switch the double's senses.");
      return result(event.remote ? "The caster uses the double's senses." : "The caster uses their own senses.",
        undefined, { ...effect, sceneMagicState: { ...state, remoteSenses: event.remote } });
    case "mislead-attack-or-cast":
      if (state?.kind !== "mislead" || !state.invisible) return fail("Choose a Mislead caster whose invisibility was broken.");
      return result("The caster becomes visible; the double remains.", undefined, { ...effect, sceneMagicState: { ...state, invisible: false } });
    case "change-altitude": {
      if (!controls || state?.kind !== "levitate") return fail("Only the conscious caster can adjust the target's altitude.");
      const altitudeFeet = state.altitudeFeet + event.feet;
      if (altitudeFeet < 0 || !Number.isSafeInteger(altitudeFeet)) return fail("Choose a legal altitude above the ground.");
      return result(`The target is now ${altitudeFeet} feet above the ground.`, undefined,
        { ...effect, sceneMagicState: { ...state, altitudeFeet } });
    }
    case "gaseous-zero-hp":
      return magic.spell === "gaseous_form" ? result("The subject reverts to its normal form.", undefined, null) :
        fail("Choose an active Gaseous Form on the creature at zero hit points.");
    case "activate-clone":
      if (state?.kind !== "clone" || state.maturesMinute > minute) return fail("Choose a mature clone with an eligible soul.");
      return result("The soul transfers to the clone, without its original equipment.", undefined, null);
    case "change-duplicate-hp": {
      if (magic.spell !== "simulacrum" || state?.kind !== "simulacrum") return fail("Choose an active simulacrum.");
      const hp = state.hp + event.amount;
      if (event.amount > 0 && (!event.laboratoryAndMaterials || hp > Math.floor(magic.maximumHp / 2))) {
        return fail("Repair only missing HP in a laboratory with supplies worth 100 gp per HP.");
      }
      return hp <= 0 ? result("The duplicate melts.", undefined, null) :
        result(`The duplicate has ${hp} HP.`, undefined, { ...effect, sceneMagicState: { kind: "simulacrum", hp } });
    }
  }
}
