import { characterSupplies, type Character, type Combatant, type CombatState, type PartyScenes } from "@dnd/shared";
import { abilityModifier, proficiencyBonus, type RollMode } from "./dice";
import { canHearInCombat, encounterDistance, encounterEffectDistance } from "./encounter-layout";
import { combatConditions, removeHarmReduction } from "./spell-conditions";
import { remainingSlots, spellSlotsFor } from "./spells";
import { healHero, isDying, lifeAtZero } from "./vitality";
import { hasUncannyDodge, hunterTactics, isBerserker, isChampion, isDevotion, isHunter, isThief } from "./martial";
import { indomitableMight } from "./skills";
import { exhaustedSpeed } from "./exhaustion";
import { walkingSpeedFor } from "./lineages";
import { wildShapeStats } from "./bestiary";

export function explorationJumpLimits(hero: Character, runUpFeet: number, jumpSpell = false, step?: "dash" | "disengage") {
  const running = runUpFeet >= 10;
  const form = wildShapeStats({ wildShape: hero.supplies?.carriedWildShape });
  const strength = form?.strength ?? hero.abilities.str;
  const secondStory = running && isThief(hero) ? Math.max(0, abilityModifier(form?.dex ?? hero.abilities.dex)) : 0;
  const height = Math.max(0, 3 + abilityModifier(strength));
  const multiplier = (step ? 2 : 1) * (jumpSpell ? 3 : 1);
  const speed = exhaustedSpeed(form?.speed ?? walkingSpeedFor(hero), hero.supplies?.exhaustion);
  return {
    longFeet: (form?.standingLeap?.longFeet ?? ((running ? strength : Math.floor(strength / 2)) + secondStory)) * multiplier,
    highFeet: (form?.standingLeap?.highFeet ?? ((running ? height : Math.floor(height / 2)) + secondStory)) * multiplier,
    movementFeet: Math.max(0, speed * (step === "dash" ? 2 : 1) - runUpFeet),
    secondStory,
  };
}

export function rageUses(level: number): number {
  if (level >= 20) return Infinity;
  if (level >= 17) return 6;
  if (level >= 12) return 5;
  if (level >= 6) return 4;
  return level >= 3 ? 3 : 2;
}

export function rageDamage(level: number): number {
  return level >= 16 ? 4 : level >= 9 ? 3 : 2;
}

export function relentlessRageDC(attempts = 0): number {
  return 10 + 5 * attempts;
}

export function hasFeralInstinct(character: Pick<Character, "className" | "level">): boolean {
  return character.className === "barbarian" && character.level >= 7;
}

export function brutalCriticalDice(character: Pick<Character, "className" | "level">): number {
  if (character.className !== "barbarian" || character.level < 9) return 0;
  return character.level >= 17 ? 3 : character.level >= 13 ? 2 : 1;
}

export function inspirationUses(character: Pick<Character, "abilities">): number {
  return Math.max(1, abilityModifier(character.abilities.cha));
}

export function inspirationDie(level: number): 6 | 8 | 10 | 12 {
  return level >= 15 ? 12 : level >= 10 ? 10 : level >= 5 ? 8 : 6;
}

/** Exploration advances by minutes; keep fractional minutes as six-second rounds. */
export function inspirationAtMinute(hero: Character, minute: number) {
  const die = hero.supplies?.carriedInspiration;
  if (!die || minute < die.minute) return;
  const rounds = die.rounds - (minute - die.minute) * 10;
  if (rounds > 0) return { sides: die.sides, rounds, minute };
}

export function carryInspiration(hero: Character, combat: CombatState, minute: number) {
  const previous = hero.supplies?.carriedInspiration;
  const actor = combat.combatants.find(candidate => candidate.id === hero.id);
  // Heroes in another scene also spend the elapsed rounds, even if they never join initiative.
  const die = actor ? actor.inspiration : inspirationAtMinute(hero, minute);
  if (!die && !previous) return hero;
  const rounds = die ? Math.min(100, ("expiresRound" in die ? die.expiresRound : 1 + die.rounds) - combat.round) : 0;
  const carriedInspiration = die && rounds > 0 ? { sides: die.sides, rounds, minute } : undefined;
  if (previous?.rounds === carriedInspiration?.rounds && previous?.minute === carriedInspiration?.minute &&
    previous?.sides === carriedInspiration?.sides) return hero;
  const supplies = characterSupplies(hero);
  return { ...hero, supplies: { ...supplies, revision: supplies.revision + 1, carriedInspiration } };
}

/** Recover exhausted resources when an eligible hero rolls initiative. */
export function recoverOnInitiative(character: Character): { character: Character; summary: string } | null {
  if (character.supplies?.carriedInspiration || character.supplies?.carriedWildShape) {
    // startCombat has transferred the remaining duration to the combatant.
    const fresh = { ...character, supplies: { ...character.supplies, carriedInspiration: undefined, carriedWildShape: undefined,
      revision: character.supplies.revision + 1 } };
    return recoverOnInitiative(fresh) ?? { character: fresh, summary: "" };
  }
  if (character.supplies?.fired) {
    const fresh = { ...character, supplies: { ...character.supplies, fired: undefined, revision: character.supplies.revision + 1 } };
    return recoverOnInitiative(fresh) ?? { character: fresh, summary: `${character.name} leaves the last battlefield's ammunition behind.` };
  }
  if (character.level < 20 || (character.hp <= 0 && !isDying(character))) return null;
  const supplies = characterSupplies(character);
  const revision = supplies.revision + 1;

  if (character.className === "monk" && kiRemaining(character) === 0) {
    return {
      character: { ...character, supplies: { ...supplies, revision, kiSpent: character.level - 4 } },
      summary: `${character.name} regains 4 ki with Perfect Self.`,
    };
  }
  if (character.className === "bard" && (supplies.inspirationSpent ?? 0) >= inspirationUses(character)) {
    return {
      character: { ...character, supplies: { ...supplies, revision, inspirationSpent: inspirationUses(character) - 1 } },
      summary: `${character.name} regains one use of Bardic Inspiration with Superior Inspiration.`,
    };
  }
  return null;
}

export function weaponAttacksPerAction(character: Pick<Character, "className" | "level">): number {
  if (character.level < 5 || !["barbarian", "fighter", "monk", "paladin", "ranger"].includes(character.className)) return 1;
  if (character.className === "fighter" && character.level >= 11) return character.level >= 20 ? 4 : 3;
  return 2;
}

export function hasEvasion(character: Pick<Character, "className" | "level" | "martialTraining">): boolean {
  return (isHunter(character, 15) && !hasUncannyDodge(character)) ||
    (character.level >= 7 && (character.className === "rogue" || character.className === "monk"));
}

export function combatClassFeatures(character: Pick<Character, "className" | "level" | "abilities" | "martialTraining" | "supplies">) {
  const { className, level } = character;
  return {
    evasion: hasEvasion(character),
    blindsense: className === "rogue" && level >= 14,
    elusive: className === "rogue" && level >= 18,
    purityOfBody: className === "monk" && level >= 10,
    divineHealth: className === "paladin" && level >= 3,
    auraOfCourage: className === "paladin" && level >= 10,
    devotionLevel: isDevotion(character) ? level : 0,
    diamondSoulBonus: className === "monk" && level >= 14 ? proficiencyBonus(level) : 0,
    landsStride: className === "ranger" && level >= 8,
    thiefLevel: isThief(character) ? level : 0,
    escapeTheHorde: hunterTactics(character) === "escape_the_horde",
    steelWill: hunterTactics(character) === "steel_will",
    feralSenses: className === "ranger" && level >= 18,
    devilsSight: className === "warlock" && level >= 2 && character.supplies?.invocations?.known.includes("devils_sight") ? true as const : undefined,
    strengthCheckFloor: indomitableMight(character, "str") ?? 0,
    dangerSense: className === "barbarian" && level >= 2,
    mindlessRage: isBerserker(character, 6),
    exhaustion: character.supplies?.exhaustion,
    exhaustionHpLoss: character.supplies?.exhaustionHpLoss,
    feastHp: character.supplies?.heroesFeast?.extraHp,
    relentlessRageAttempts: className === "barbarian" && level >= 11 ? character.supplies?.relentlessRageAttempts ?? 0 : undefined,
    protectionAura: protectionAuraFor(character),
    survivorHealing: isChampion(character, 18) ? 5 + abilityModifier(character.abilities.con) : undefined,
  };
}

export function protectionAuraFor(character: Pick<Character, "className" | "level" | "abilities">): NonNullable<Combatant["protectionAura"]> | null {
  return character.className === "paladin" && character.level >= 6
    ? { bonus: Math.max(1, abilityModifier(character.abilities.cha)), radius: character.level >= 18 ? 30 : 10 }
    : null;
}

export function hasImprovedDivineSmite(character: Pick<Character, "className" | "level">): boolean {
  return character.className === "paladin" && character.level >= 11;
}

export function bonusHideFeature({ className, level }: Pick<Character, "className" | "level">): "Cunning Action" | "Vanish" | undefined {
  if (className === "rogue" && level >= 2) return "Cunning Action";
  if (className === "ranger" && level >= 14) return "Vanish";
}

export function spendClassUse(character: Character, feature: "rage" | "inspiration") {
  const supplies = characterSupplies(character);
  const isRage = feature === "rage";
  const field = isRage ? "rageSpent" : "inspirationSpent";
  const used = supplies[field] ?? 0;
  const limit = isRage ? rageUses(character.level) : inspirationUses(character);
  if (character.className !== (isRage ? "barbarian" : "bard") || character.hp <= 0 || used >= limit) return null;
  if (!Number.isFinite(limit)) return character;
  return { ...character, supplies: { ...supplies, [field]: used + 1, revision: supplies.revision + 1 } };
}

export function actionSurgeRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  if (character.className !== "fighter" || character.level < 2) return 0;
  return Math.max(0, (character.level >= 17 ? 2 : 1) - (character.supplies?.actionSurgeSpent ?? 0));
}

export function spendActionSurge(character: Character): Character | null {
  if (character.hp <= 0 || !actionSurgeRemaining(character)) return null;
  const supplies = characterSupplies(character);
  return {
    ...character, supplies: {
      ...supplies, revision: supplies.revision + 1, actionSurgeSpent: (supplies.actionSurgeSpent ?? 0) + 1,
    },
  };
}

export function layOnHandsRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  return character.className === "paladin" ? Math.max(0, 5 * character.level - (character.supplies?.layOnHandsSpent ?? 0)) : 0;
}

export function kiRemaining(character: Pick<Character, "className" | "level" | "supplies">): number {
  if (character.className !== "monk" || character.level < 2) return 0;
  return Math.max(0, character.level - (character.supplies?.kiSpent ?? 0));
}

export const EMPTY_BODY_KI_COST = 4;

export function indomitableUses(hero: Pick<Character, "className" | "level">) {
  if (hero.className !== "fighter" || hero.level < 9) return 0;
  return hero.level >= 17 ? 3 : hero.level >= 13 ? 2 : 1;
}

export function saveReroll(hero: Character) {
  if (!hero.hp) return;
  if (hero.className === "monk" && hero.level >= 14 && kiRemaining(hero)) return "Diamond Soul";
  if (indomitableUses(hero) > (hero.supplies?.indomitableSpent ?? 0)) return "Indomitable";
}

export function spendSaveReroll(hero: Character): Character | null {
  const feature = saveReroll(hero);
  if (!feature) return null;
  if (feature === "Diamond Soul") return spendKi(hero);
  const supplies = characterSupplies(hero);
  return { ...hero, supplies: { ...supplies, revision: supplies.revision + 1,
    indomitableSpent: (supplies.indomitableSpent ?? 0) + 1 } };
}

export function spendKi(character: Character, points = 1): Character | null {
  if (character.hp <= 0 || !Number.isInteger(points) || points < 1 || points > kiRemaining(character)) return null;
  const supplies = characterSupplies(character);
  return { ...character, supplies: { ...supplies, revision: supplies.revision + 1, kiSpent: (supplies.kiSpent ?? 0) + points } };
}

export function stunningStrikeDC(character: Pick<Character, "className" | "level" | "abilities" | "proficiencyBonus">): number | null {
  return character.className === "monk" && character.level >= 5
    ? 8 + character.proficiencyBonus + abilityModifier(character.abilities.wis) : null;
}

export function channelDivinityUses(level: number): number {
  return level >= 18 ? 3 : level >= 6 ? 2 : level >= 2 ? 1 : 0;
}

export function channelDivinityRemaining(character: Pick<Character, "className" | "level" | "supplies" | "martialTraining">): number {
  const limit = character.className === "cleric" ? channelDivinityUses(character.level) : isDevotion(character) ? 1 : 0;
  return Math.max(0, limit - (character.supplies?.channelDivinitySpent ?? 0));
}

/** The encounter catalog uses SRD XP awards as its CR lookup. */
export function destroyUndeadThreshold(level: number): { cr: string; xp: number } | undefined {
  if (level >= 17) return { cr: "4", xp: 1100 };
  if (level >= 14) return { cr: "3", xp: 700 };
  if (level >= 11) return { cr: "2", xp: 450 };
  if (level >= 8) return { cr: "1", xp: 200 };
  if (level >= 5) return { cr: "1/2", xp: 100 };
}

export function divineSmiteSlots(character: Character): number[] {
  if (character.className !== "paladin" || character.level < 2) return [];
  return spellSlotsFor(character.className, character.level)
    .map((_, index) => index + 1)
    .filter((level) => remainingSlots(character, level) > 0);
}

export function divineSmiteDice(slotLevel: number, critical: boolean, creatureType?: string): number {
  const bonus = creatureType === "undead" || creatureType === "fiend" ? 1 : 0;
  return (Math.min(5, slotLevel + 1) + bonus) * (critical ? 2 : 1);
}

export function layOnHands(caster: Character, target: Character, points: number) {
  if (caster.hp <= 0 || !Number.isInteger(points) || points < 1 || points > layOnHandsRemaining(caster)) {
    return { ok: false as const, error: "The paladin does not have enough Lay on Hands points available." };
  }
  if (lifeAtZero(target)?.status === "dead" || points > target.maxHp - target.hp) {
    return { ok: false as const, error: "Choose a living hero and spend no more than their missing hit points." };
  }
  const supplies = characterSupplies(caster);
  const updated = {
    ...caster, supplies: {
      ...supplies, revision: supplies.revision + 1, layOnHandsSpent: (supplies.layOnHandsSpent ?? 0) + points,
    },
  };
  const healed = healHero(caster.id === target.id ? updated : target, points);
  return { ok: true as const, caster: caster.id === target.id ? healed : updated, target: healed };
}

export function withinTouch(state: CombatState, source: Combatant, target: Combatant) {
  const present = (actor: Combatant) => !actor.withdrawn && !actor.conditions.includes("blink ethereal") &&
    !combatConditions(actor).includes("banished");
  return target.kind === "pc" && present(source) && present(target) && lifeAtZero(target)?.status !== "dead" &&
    (encounterEffectDistance(state, source, target) ?? 0) <= 5;
}

export function layOnHandsTargets(state: CombatState, source: Combatant): Combatant[] {
  return state.combatants.filter((target) => target.hp < target.maxHp && withinTouch(state, source, target));
}

export function layOnHandsCures(state: CombatState, source: Combatant, target: Combatant) {
  const options: { id: string; label: string; apply: (actor: Combatant) => Combatant }[] = [];
  if (!withinTouch(state, source, target)) return options;
  for (const condition of ["poisoned", "diseased"] as const) {
    if (target.conditions.includes(condition)) options.push({ id: condition, label: condition === "poisoned" ? "Poison" : "Disease",
      apply: actor => ({ ...actor, conditions: actor.conditions.filter(value => value !== condition) }) });
  }
  for (const key of ["venom", "repeatingPoison", "persistentPoison"] as const) {
    if (target[key]) options.push({ id: key, label: { venom: "Venom", repeatingPoison: "Recurring poison", persistentPoison: "Persistent poison" }[key],
      apply: actor => ({ ...actor, [key]: undefined }) });
  }
  if (target.harmReduction) options.push({ id: "harm", label: "Harm disease", apply: removeHarmReduction });
  target.spellConditions?.forEach((effect, index) => {
    if (effect.condition === "diseased") options.push({
      id: `spell:${index}:${effect.spell}`, label: effect.disease ?? effect.spell.replaceAll("_", " "),
      apply: actor => ({ ...actor, spellConditions: actor.spellConditions?.filter(entry => entry !== effect) }),
    });
  });
  target.monsterAilments?.forEach((effect, index) => {
    if (effect.effect === "chuul_tentacles" || effect.condition === "poisoned") options.push({
      id: `ailment:${index}:${effect.effect}`, label: effect.effect.replaceAll("_", " "),
      apply: actor => ({ ...actor, monsterAilments: actor.monsterAilments?.filter(entry => entry !== effect) }),
    });
  });
  return options;
}

export function cureWithLayOnHands(state: CombatState, caster: Character, source: Combatant, target: Combatant, cures: string[]) {
  const cost = cures.length * 5;
  if (!cost || source.id !== caster.id || source.hp <= 0 || cost > layOnHandsRemaining(caster)) {
    return { ok: false as const, error: "Each cure costs 5 Lay on Hands points." };
  }
  const selected = layOnHandsCures(state, source, target).filter(option => cures.includes(option.id));
  if (selected.length !== cures.length) return { ok: false as const, error: "Choose distinct poisons or diseases within touch range." };
  const supplies = characterSupplies(caster);
  return { ok: true as const, cost, labels: selected.map(option => option.label),
    caster: { ...caster, supplies: { ...supplies, revision: supplies.revision + 1, layOnHandsSpent: (supplies.layOnHandsSpent ?? 0) + cost } },
    target: selected.reduce((actor, option) => option.apply(actor), target) };
}

export function samePartyScene(caster: Character, target: Character, scenes?: PartyScenes): boolean {
  if (caster.id === target.id || !scenes?.length) return true;
  const casterId = caster.playerId;
  const targetId = target.playerId;
  return Boolean(casterId && targetId && scenes.some(({ playerIds }) =>
    playerIds.includes(casterId) && playerIds.includes(targetId)));
}

export function inspirationTargets(state: CombatState, source: Combatant): Combatant[] {
  return state.combatants.filter((target) => target.kind === "pc" && target.id !== source.id &&
    target.hp > 0 && !target.withdrawn && !target.inspiration && canHearInCombat(state, target) &&
    (encounterDistance(state, source, target) ?? 0) <= 60);
}

export function sneakAttackDice(
  character: Pick<Character, "className" | "level">,
  state: CombatState,
  attacker: Combatant,
  target: Combatant,
  eligibleWeapon: boolean,
  mode: RollMode,
): number {
  if (character.className !== "rogue" || !eligibleWeapon || mode === "disadvantage") return 0;
  if (state.turn?.heroSneakAttackSpent && state.combatants[state.turnIndex]?.id === attacker.id) return 0;
  const threatened = mode === "advantage" || (target.kind !== attacker.kind && state.combatants.some((ally) =>
    ally.id !== attacker.id && ally.kind === attacker.kind && ally.hp > 0 && !ally.withdrawn &&
    !combatConditions(ally).some((condition) => incapacitatingConditions.has(condition)) &&
    (encounterEffectDistance(state, ally, target) ?? Infinity) <= 5,
  ));
  return threatened ? Math.ceil(character.level / 2) : 0;
}

 export const incapacitatingConditions = new Set(["incapacitated", "paralyzed", "petrified", "stunned", "unconscious", "hypnotized", "laughing", "banished", "contact madness"]);
