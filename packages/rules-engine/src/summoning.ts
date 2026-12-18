import {
  SummoningSpellSchema, type Character, type Combatant, type CombatConcentration, type CombatState, type ExplorationSpellEffect,
   type ExplorationFamiliarDelivery, type SpellCompanion, type SummonCast, type SummonMember, type SummoningSpell,
} from "@dnd/shared";
import { animatedObjectCost, animatedObjectStats } from "./animated-objects";
import { BESTIARY, familiarShapes, isMonsterKey, type Monster } from "./bestiary";
import { canConcentrate, canReact, canTakeCombatAction, combatTargetBlocker, combatTurn, currentCombatant, randomId, rollInitiative, sortByInitiative, spendBonusAction,
  spendCombatAction } from "./combat";
import { antimagicAt, canSeeCombatant, encounterDistance, encounterEffectDistance, isSilenced, mountedSteed } from "./encounter-layout";
import { savingThrowModifier } from "./character";
import { abilityModifier, defaultRng, type Rng } from "./dice";
import { SPELLS, canCastInForm, characterSpells, hasVerbalComponent, spellRangeFeet, spendSpellSlot, type Spell } from "./spells";
import { combatConditions, reconcileSpellConditions } from "./spell-conditions";
import { controlAllows } from "./combat-control";
import { SRD_MONSTERS } from "./srd-monsters.generated";
import { hasVoiceOfTheChainMaster } from "./invocations";

const failure = (error: string) => ({ ok: false as const, error });
const spellKeys = new Set<string>(SummoningSpellSchema.options);
const creatureTypes = { conjure_animals: "beast", conjure_minor_elementals: "elemental", conjure_woodland_beings: "fey" } as const;
const tierXp = { 1: 450, 2: 200, 4: 100, 8: 50 } as const;
const singleXp = [0, 0, 0, 0, 1100, 1800, 2300, 2900, 3900, 5000];
const insectLimit = { giant_centipede: 10, giant_spider: 3, giant_wasp: 5, giant_scorpion: 1 };
const summonedRounds = { animate_objects: 10, giant_insect: 100 };
const maxCombatants = 100;

export const isSummoningSpell = (key: string): key is SummoningSpell => spellKeys.has(key);
export const undeadSummon = (key: string): key is "animate_dead" | "create_undead" => key === "animate_dead" || key === "create_undead";
export const turnsHostile = (key: string) => key === "conjure_elemental" || key === "conjure_fey";
export const summonCommandRange = (key: string) => key === "animate_objects" ? 500 : key === "create_undead" ? 120
  : key === "animate_dead" ? 60 : undefined;
export const partySide = (actor: Pick<Combatant, "kind" | "summoned">) => actor.kind === "pc" || Boolean(actor.summoned && !actor.summoned.hostile);

export function summonCount(spell: keyof typeof creatureTypes, tier: keyof typeof tierXp, slot: number) {
  const base = spell === "conjure_animals" ? 3 : 4;
  return tier * (1 + Math.floor((slot - base) / 2));
}

export function summonProfileOptions(spell: SummoningSpell, slot: number, tier: keyof typeof tierXp = 1): Monster[] {
  const profiles: Monster[] = Object.values(BESTIARY);
  const typeOf = (profile: Monster) => profile.creatureType ?? (SRD_MONSTERS as Record<string, Monster | undefined>)[profile.key]?.creatureType;
  switch (spell) {
    case "conjure_animals":
    case "conjure_minor_elementals":
    case "conjure_woodland_beings":
      return profiles.filter((profile) => typeOf(profile) === creatureTypes[spell] && profile.xp <= tierXp[tier]);
    case "conjure_fey":
      return profiles.filter((profile) => ["fey", "beast"].includes(typeOf(profile) ?? "") && profile.xp <= singleXp[slot]);
    case "conjure_elemental":
      return profiles.filter((profile) => typeOf(profile) === "elemental" && profile.xp <= singleXp[slot]);
    case "conjure_celestial":
      return profiles.filter((profile) => typeOf(profile) === "celestial" && profile.xp <= singleXp[slot === 9 ? 5 : 4]);
    case "giant_insect":
      return Object.keys(insectLimit).flatMap((key) => isMonsterKey(key) ? [BESTIARY[key]] : []);
    case "animate_dead":
      return [BESTIARY.skeleton, BESTIARY.zombie];
    case "create_undead":
      return [BESTIARY.ghoul, ...(slot >= 8 ? [BESTIARY.ghast, BESTIARY.wight] : []), ...(slot === 9 ? [BESTIARY.mummy] : [])];
    default:
      return [];
  }
}

export function undeadLimit(spell: "animate_dead" | "create_undead", slot: number, profiles: readonly string[], renewing: boolean) {
  if (spell === "animate_dead") return profiles.every((profile) => profile === "skeleton" || profile === "zombie")
    ? (renewing ? 4 : 1) + (slot - 3) * 2 : 0;
  if (profiles.every((profile) => profile === "ghoul")) return slot - 3;
  if (profiles.every((profile) => profile === "ghast" || profile === "wight")) return Math.max(0, slot - 6);
  if (profiles.every((profile) => profile === "mummy")) return slot === 9 ? 2 : 0;
  return 0;
}

export function summonStats(member: SummonMember): Monster | undefined {
  return member.kind === "object" ? animatedObjectStats(member.object) : isMonsterKey(member.profile) ? BESTIARY[member.profile] : undefined;
}

/** A saved roster can be smaller than the original cast after losses. */
export function validSummonRoster(spell: SummoningSpell, slot: number, members: SummonMember[]): boolean {
  if (!members.length || !members.every((member) => {
    const profile = summonStats(member);
    return profile && member.hp <= profile.hp;
  })) return false;
  if (spell === "animate_objects") return members.reduce((cost, member) =>
    cost + (member.kind === "object" ? animatedObjectCost(member.object.size) : Infinity), 0) <= 10 + 2 * (slot - 5);
  if (!members.every((member): member is Extract<SummonMember, { kind: "creature" }> => member.kind === "creature")) return false;
  const profiles = members.map(({ profile }) => profile);
  const fits = (tier?: keyof typeof tierXp) => {
    const legal = new Set(summonProfileOptions(spell, slot, tier).map(({ key }) => key));
    return profiles.every((profile) => legal.has(profile));
  };
  if (undeadSummon(spell)) return profiles.length <= undeadLimit(spell, slot, profiles, false);
  if (spell === "giant_insect") return fits() && profiles.every((profile) => profile === profiles[0]) &&
    profiles.length <= insectLimit[profiles[0] as keyof typeof insectLimit];
  if (spell === "conjure_animals" || spell === "conjure_minor_elementals" || spell === "conjure_woodland_beings") {
    return ([1, 2, 4, 8] as const).some((tier) => profiles.length <= summonCount(spell, tier, slot) && fits(tier));
  }
  return profiles.length === 1 && fits();
}

export function summonMembers(input: SummonCast, slot: number, newId: () => string, minute?: number) {
  const { spell } = input;
  if (slot < SPELLS[spell].level) return failure("Choose a slot at or above the spell's level.");
  const profiles = summonProfileOptions(spell, slot, "tier" in input ? input.tier : undefined);
  const members: SummonMember[] = [];
  const creature = (profile: Monster, count: number, remains?: string) => {
    for (let index = 0; index < count; index++) members.push({
      kind: "creature", id: newId(), profile: profile.key, name: count === 1 ? profile.name : `${profile.name} ${index + 1}`, hp: profile.hp,
      ...(remains && minute !== undefined && { remains, controlledUntilMinute: minute + 1440 }),
    });
  };

  if ("roster" in input) {
    const total = input.roster.reduce((sum, entry) => sum + entry.count, 0);
    if (total !== summonCount(input.spell, input.tier, slot) || new Set(input.roster.map(({ profile }) => profile)).size !== input.roster.length) {
      return failure("Choose the number of creatures required by the selected tier and slot, grouping identical profiles together.");
    }
    for (const entry of input.roster) {
      const stats = profiles.find(({ key }) => key === entry.profile);
      if (!stats) return failure("Choose creatures of the correct type and challenge rating for that tier.");
      creature(stats, entry.count);
    }
  } else if (input.spell === "giant_insect") {
    const stats = profiles.find(({ key }) => key === input.profile);
    if (!stats || input.count > insectLimit[input.profile]) return failure("Choose a legal number of insects of one kind.");
    creature(stats, input.count);
  } else if ("profile" in input) {
    const stats = profiles.find(({ key }) => key === input.profile);
    const core = ["air_elemental", "earth_elemental", "fire_elemental", "water_elemental"];
    if (!stats || (input.spell === "conjure_elemental" && core.includes(input.profile) && input.profile !== `${input.element}_elemental`)) {
      return failure("Choose a legal creature for this spell, slot, and elemental source.");
    }
    creature(stats, 1);
  } else if ("objects" in input) {
    const cost = input.objects.reduce((sum, { size, count }) => sum + animatedObjectCost(size) * count, 0);
    if (cost > 10 + 2 * (slot - 5)) return failure("Those objects exceed this slot's size budget.");
    for (const { count, ...object } of input.objects) {
      const stats = animatedObjectStats(object);
      for (let index = 0; index < count; index++) members.push({
        kind: "object", id: newId(), name: `${stats.name} ${members.length + 1}`, hp: stats.hp, object,
      });
    }
  } else {
    if (input.operation.mode !== "create" || minute === undefined || !Number.isSafeInteger(minute + 1440)) {
      return failure("Create undead in exploration, or select existing servants for renewal.");
    }
    const bodies = input.operation.bodies;
    if (bodies.length > undeadLimit(input.spell, slot, bodies.map(({ profile }) => profile), false) ||
      new Set(bodies.map(({ remains }) => remains.toLowerCase())).size !== bodies.length) return failure("Choose distinct eligible remains within the slot's limit.");
    for (const { profile, remains } of bodies) creature(BESTIARY[profile], 1, remains);
  }
  return { ok: true as const, members };
}

function buildCohort(members: SummonMember[], spell: NonNullable<Combatant["summoned"]>["spell"], caster: Combatant, zoneId?: string,
  concentrationId?: string, expiresRound?: number, hostile = false, rng: Rng = defaultRng,
) {
  const first = summonStats(members[0]);
  const initiative = spell === "giant_insect" ? caster.initiative : rollInitiative(abilityModifier(first?.dex ?? 10), rng);
  return members.flatMap((member): Combatant[] => {
    const stats = summonStats(member);
    if (!stats) return [];
    return [{
      id: `monster_${randomId()}`, name: member.name, kind: "monster", monsterKind: member.kind === "creature" ? member.profile : undefined,
      hp: member.hp, maxHp: stats.hp, ac: stats.ac, initiative, zoneId, conditions: stats.invisible ? ["invisible"] : [],
      summoned: { spell, casterId: caster.id, memberId: member.id, concentrationId, expiresRound,
        ...(member.kind === "object" && { object: member.object }), ...(hostile && { hostile: true }) },
    }];
  });
}

export function familiarProfile(form: string): Monster | undefined {
  const key = form.replaceAll(" ", "_");
  return isMonsterKey(key) ? BESTIARY[key] : undefined;
}

export function steedProfile(form: string): Monster | undefined {
  const profile = familiarProfile(form.trim().toLowerCase().replaceAll("-", " "));
  if (profile?.creatureType === "beast" && ["Medium", "Large", "Huge", "Gargantuan"].includes(profile.size ?? "")) return profile;
}

export function deployFamiliars(state: CombatState, companions: readonly SpellCompanion[], rng: Rng = defaultRng, minute = 0) {
  const roster = [...state.combatants];
  for (const companion of companions) {
    if (companion.kind === "awakened" || companion.status !== "present" || roster.length >= maxCombatants ||
      roster.some(actor => actor.summoned?.memberId === companion.id)) continue;
    const caster = state.combatants.find(actor => actor.id === companion.casterId && actor.kind === "pc" && !actor.withdrawn);
    const profile = companion.kind === "steed" ? steedProfile(companion.form) : familiarProfile(companion.form);
    if (!caster || !profile) continue;
    const [actor] = buildCohort([{
      kind: "creature", id: companion.id, name: companion.name, hp: companion.hp ?? profile.hp, profile: profile.key,
    }], companion.kind === "steed" ? "find_steed" : "find_familiar", caster, caster.zoneId, undefined, undefined, false, rng);
    if (actor?.summoned) roster.push({ ...actor, summoned: { ...actor.summoned, familiarSpirit: companion.spirit,
      ...(companion.kind === "familiar" && { familiarShape: companion.shape,
        familiarScareSpent: companion.form === "quasit" && companion.lastScareDay === Math.floor(minute / 1440) ? true : undefined }),
    } });
  }
  return roster.length === state.combatants.length ? state : { ...state, combatants: sortByInitiative(roster), turnIndex: 0 };
}

export function familiarInContact(state: CombatState, caster: Combatant, familiar: Combatant, hero?: Character) {
  return Boolean(hero && hasVoiceOfTheChainMaster(hero)) || (encounterDistance(state, caster, familiar) ?? 0) <= 100;
}

export function familiarCanTurnInvisible(profile: string | undefined) {
  return profile === "imp" || profile === "quasit" || profile === "sprite";
}

export function validFamiliarOrder(actor: Combatant, order: NonNullable<NonNullable<Combatant["summoned"]>["order"]>) {
  switch (order.kind) {
    case "attack": return false;
    case "shapechange": {
      const shapes = familiarShapes(actor.monsterKind);
      return order.shape === "true-form" ? shapes.length > 0 : shapes.includes(order.shape);
    }
    case "invisibility": return familiarCanTurnInvisible(actor.monsterKind);
    case "scare": return actor.monsterKind === "quasit" && !actor.summoned?.familiarScareSpent;
    default: return true;
  }
}

const familiarTouchSpells = new Set([
  "darkvision", "invisibility", "jump", "light", "longstrider", "mage_armor", "magic_weapon",
  "protection_from_evil_and_good", "shocking_grasp", "spider_climb", "guidance", "resistance", "spare_the_dying",
]);

const explorationFamiliarTouchSpells = new Set([
  "arcane_lock", "arcanists_magic_aura", "continual_flame", "gentle_repose", "identify",
  "illusory_script", "jump", "mage_armor", "mending", "rope_trick",
]);

export function familiarCanDeliverInExploration(spell: Spell) {
  return spell.range === "touch" && explorationFamiliarTouchSpells.has(spell.key);
}

export function explorationFamiliarDeliveryError(
  companions: readonly SpellCompanion[] | undefined, casterId: string, spell: Spell, delivery: ExplorationFamiliarDelivery,
) {
  if (!familiarCanDeliverInExploration(spell)) return `${spell.name} does not support familiar delivery in exploration.`;
  if (!companions?.some(entry => entry.kind === "familiar" && entry.status === "present" && entry.casterId === casterId) ||
    !delivery.samePlane || !delivery.touchingTarget || !Number.isInteger(delivery.distanceFeet) ||
    delivery.distanceFeet < 0 || delivery.distanceFeet > 100) {
    return "Confirm your present familiar is within 100 feet on the same plane and touching the target.";
  }
  if ((spell.key === "identify" || spell.key === "mending") && !delivery.throughoutCasting) {
    return `Confirm that the familiar touches the target throughout ${spell.name}.`;
  }
}

export function familiarCanDeliver(spell: Spell) {
  return spell.range === "touch" && familiarTouchSpells.has(spell.key);
}

export function touchSpellFamiliars(state: CombatState, caster: Combatant, spell: Spell) {
  if (!state.active || !state.layout || !caster.zoneId || state.timeStop || !familiarCanDeliver(spell)) return [];
  return state.combatants.filter(candidate => candidate.summoned?.spell === "find_familiar" &&
    candidate.summoned.casterId === caster.id && candidate.zoneId && canReact(candidate) &&
    !candidate.conditions.includes("blink ethereal") && !antimagicAt(state, candidate.zoneId) &&
    (encounterDistance(state, caster, candidate) ?? Infinity) <= 100);
}

export function familiarTouchBlocker(state: CombatState, familiar: Combatant, target: Combatant, spell: Spell) {
  return combatTargetBlocker(state, familiar, target, spell) ??
    ((encounterEffectDistance(state, familiar, target) ?? Infinity) <= 5 ? null : "The target is outside the familiar's touch range.");
}

function placeCohort(combatants: Combatant[], cohort: Combatant[], caster: Combatant, spell: string) {
  if (spell !== "giant_insect") return sortByInitiative([...combatants, ...cohort]);
  const index = combatants.findIndex(({ id }) => id === caster.id) + 1;
  return [...combatants.slice(0, index), ...cohort, ...combatants.slice(index)];
}

export function deployJournalSummons(state: CombatState, effects: ExplorationSpellEffect[], now: number, rng: Rng = defaultRng): CombatState {
  let combatants = state.combatants;
  for (const effect of effects) {
    if (!effect.summons?.length || !isSummoningSpell(effect.spell)) continue;
    const caster = combatants.find(({ id, hp }) => id === effect.casterId && hp > 0);
    if (!caster || combatants.length + effect.summons.length > maxCombatants) continue;
    const members = effect.summons.filter(({ controlledUntilMinute }) => controlledUntilMinute === undefined || controlledUntilMinute > now);
    if (!members.length) continue;
    const expiresRound = effect.expiresMinute === null ? undefined : state.round + (effect.expiresMinute - now) * 10;
    const focus = effect.concentration && expiresRound && !undeadSummon(effect.spell) ? {
      id: randomId(), spell: effect.spell as CombatConcentration["spell"], targetId: caster.id, expiresRound,
      saveModifier: caster.battlefieldSaves?.con ?? 0, slotLevel: effect.slotLevel ?? SPELLS[effect.spell].level,
    } : undefined;
    if (focus) combatants = combatants.map((actor) => actor.id === caster.id ? { ...actor, concentration: focus } : actor);
    const cohort = buildCohort(members, effect.spell, caster, caster.zoneId, focus?.id, expiresRound, Boolean(effect.summonsHostile), rng);
    combatants = placeCohort(combatants, cohort, caster, effect.spell);
  }
  return combatants === state.combatants ? state : { ...state, combatants, turnIndex: 0 };
}

export function combatSummon(state: CombatState, character: Character, input: SummonCast, slotLevel?: number, zoneId?: string, rng: Rng = defaultRng) {
  const caster = currentCombatant(state);
  const spell = SPELLS[input.spell];
  if (!caster || caster.id !== character.id || !canTakeCombatAction(caster) || !canCastInForm(character, caster.wildShape, spell) || caster.rage ||
    combatConditions(caster).includes("feebleminded") || !controlAllows(state, "spell") ||
    (isSilenced(state, caster) && hasVerbalComponent(spell, character)) || !characterSpells(character).some(({ key }) => key === spell.key) || spell.castingTime !== "action") {
    return failure("A conscious caster who knows this one-action spell must be able to cast it on their turn.");
  }
  const zone = state.layout?.zones.find(({ id }) => id === zoneId);
  if (state.layout) {
    if (!zone) return failure("Choose a visible zone with room for the creatures.");
    const destination: Combatant = { ...caster, id: "summoning-point", zoneId, conditions: [], hiding: undefined, spellConditions: undefined };
    if ((encounterDistance(state, caster, destination) ?? Infinity) > (spellRangeFeet(spell) ?? 0) ||
      !canSeeCombatant(state, caster, destination)) return failure("Choose a visible position in range.");
  } else if (zoneId !== undefined) return failure("This encounter has no zones.");
  const slot = slotLevel ?? spell.level;
  const roster = summonMembers(input, slot, randomId);
  if (!roster.ok) return roster;
  if (state.combatants.length + roster.members.length > maxCombatants) return failure("The encounter has reached its creature limit.");
  const action = spendCombatAction(combatTurn(state), spell);
  if (!action.ok) return action;
  const spent = spendSpellSlot(character, slot);
  if (!spent.ok) return spent;
  const expiresRound = state.round + (summonedRounds[input.spell as keyof typeof summonedRounds] ?? 600);
  const concentration = { id: randomId(), spell: input.spell as CombatConcentration["spell"], targetId: caster.id,
    expiresRound, saveModifier: savingThrowModifier(character, "con"), slotLevel: slot };
  const cohort = buildCohort(roster.members, input.spell, caster, zone?.id, concentration.id, expiresRound, false, rng);
  const combatants = placeCohort(state.combatants.map((actor) => actor.id === caster.id ? { ...actor, concentration } : actor),
    cohort, caster, input.spell);
  return { ok: true as const, character: spent.character, cohort, state: reconcileSpellConditions({
    ...state, combatants, turn: action.turn, turnIndex: combatants.findIndex(({ id }) => id === caster.id),
  }) };
}

export function orderCombatSummons(state: CombatState, caster: Combatant, ids: string[],
  order: NonNullable<NonNullable<Combatant["summoned"]>["order"]>, hero?: Character) {
  const selected = new Set(ids);
  const members = state.combatants.filter(({ id }) => selected.has(id));
  if (!ids.length || new Set(ids).size !== ids.length || members.length !== ids.length ||
    members.some(({ summoned, hp, withdrawn }) => !summoned || summoned.casterId !== caster.id || hp <= 0 || withdrawn || summoned.hostile || summoned.mounted)) {
    return failure("Choose distinct living creatures under this caster's control.");
  }
  const spell = members[0].summoned!.spell;
  if (members.some((member) => member.summoned?.spell !== spell)) return failure("Order creatures controlled by the same spell together.");
  const familiar = spell === "find_familiar";
  const steed = spell === "find_steed";
  if (familiar && (members.length !== 1 || !validFamiliarOrder(members[0], order) || !familiarInContact(state, caster, members[0], hero))) {
    return failure("Choose an available action for your familiar within telepathic range. Pact of the Chain attacks use a separate action.");
  }
  if (!familiar && order.kind !== "attack" && order.kind !== "move" && order.kind !== "defend") {
    return failure("Only a familiar can receive this order.");
  }
  if ((order.kind === "help" || order.kind === "scare") && !state.layout) {
    return failure("Use a positioned encounter to establish the familiar's range.");
  }
  const limit = summonCommandRange(spell);
  if (steed && members.some(member => (encounterDistance(state, caster, member) ?? 0) > 5280)) {
    return failure("The steed must be within one mile to receive a telepathic order.");
  }
  if (!familiar && !steed && (limit === undefined ? isSilenced(state, caster) : members.some((member) => (encounterDistance(state, caster, member) ?? 0) > limit))) {
    return failure("Issue the verbal order from outside Silence, or move controlled creatures within mental range.");
  }
  if ((order.kind === "attack" || order.kind === "help" || order.kind === "scare") &&
    !state.combatants.some((target) => target.id === order.targetId && !partySide(target) && target.hp > 0 && !target.withdrawn)) {
    return failure("Choose a living enemy for the order.");
  }
  if (order.kind === "move" && !state.layout?.zones.some(({ id }) => id === order.zoneId)) return failure("Choose a zone in this encounter.");
  const budget = limit === undefined ? { ok: true as const, turn: combatTurn(state) } : spendBonusAction(combatTurn(state));
  if (!budget.ok) return budget;
  return { ok: true as const, members, state: { ...state, turn: budget.turn, combatants: state.combatants.map((actor) =>
    selected.has(actor.id) && actor.summoned ? { ...actor, summoned: { ...actor.summoned, order } } : actor) } };
}

export function reconcileCombatSummons(state: CombatState): CombatState {
  if (!state.combatants.some(({ summoned }) => summoned)) return state;
  const sources = new Map(state.combatants.map((actor) => [actor.id, actor]));
  let changed = false;
  const combatants = state.combatants.map((entry) => {
    let actor = entry;
    let member = actor.summoned;
    const rider = member?.mounted && sources.get(member.casterId);
    if (member?.mounted && (!rider || mountedSteed(state, rider)?.id !== actor.id)) {
      member = { ...member, mounted: undefined };
      actor = { ...actor, summoned: member };
      changed = true;
    }
    if (!member || actor.withdrawn) return actor;
    if (actor.hp <= 0 || (member.expiresRound !== undefined && member.expiresRound <= state.round)) {
      changed = true;
      return { ...actor, withdrawn: true as const };
    }
    if (!member.concentrationId) return actor;
    const source = sources.get(member.casterId);
    if (source?.concentration?.id === member.concentrationId && canConcentrate(source)) return actor;
    changed = true;
    return turnsHostile(member.spell) ? { ...actor, summoned: { ...member, hostile: true as const, order: undefined, concentrationId: undefined } }
      : { ...actor, withdrawn: true as const };
  });
  return changed ? { ...state, combatants } : state;
}
