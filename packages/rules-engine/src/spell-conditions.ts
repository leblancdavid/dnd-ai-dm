import type { Ability, Character, Combatant, CombatState, MonsterAilment, PendingCombatReaction, RestorableCondition, SpellCondition } from "@dnd/shared";
import { applyTimedEffect, auraOfProtectionBonus, automaticallyFailsCombatSave, canConcentrate, combatSaveMode, combatSavingThrow, dancingLightsRange,
   protectedFromCreature, reconcilePossession, randomId, removeAid, rollCantripSource, useLegendaryResistance, wildShapePounceVictim } from "./combat";
import { hasWebWalker, monsterStats, wildShapeStats } from "./bestiary";
import { savingThrow, type Rng, type RollMode, type SavingThrowResult } from "./dice";
import { saveReroll } from "./class-features";
import { antimagicAt, canSeeCombatant, encounterEffectDistance, zoneDistance } from "./encounter-layout";
import { SPELLS } from "./spells";
import { hasHalflingLuck } from "./lineages";
import { followHazardSource, resolveEndingBattlefields } from "./battlefield-hazards";
import { defaultRng } from "./dice";
import { compulsionDirection } from "./battlefield-magic";
import { endRage } from "./exhaustion";
import { reconcileSpellForms } from "./form-spells";
import { countedControlSave } from "./combat-control";
import { reconcileCombatSummons } from "./summoning";
import { reconcileDefensiveMagic } from "./defensive-magic";
import { nimbusSpellAdvantage } from "./paladin";
import { reconcileDroppedPactWeapons } from "./pact-weapon";
import { reconcileGazeLinks } from "./gaze-of-two-minds";

export function hasFreedomOfMovement(actor: Pick<Combatant, "timedEffects" | "antimagicSuppressed">): boolean {
  return hasTimedCombatEffect(actor, "freedom_of_movement");
}

export function hasTimedCombatEffect(
  actor: Pick<Combatant, "timedEffects" | "antimagicSuppressed">, spell: NonNullable<Combatant["timedEffects"]>[number]["spell"],
): boolean {
  return !actor.antimagicSuppressed && Boolean(actor.timedEffects?.some((effect) => effect.spell === spell));
}

export function hasPoisonImmunity(actor: Combatant): boolean {
  return Boolean(actor.purityOfBody || hasTimedCombatEffect(actor, "heroes_feast"));
}

export function inPaladinAura(state: CombatState, source: Combatant, target: Combatant): boolean {
  if (!state.active || !source.protectionAura || source.kind !== "pc" || target.kind !== "pc" ||
    source.withdrawn || target.withdrawn || source.hp <= 0 || combatConditions(source).includes("unconscious")) return false;
  if (source.id === target.id) return true;
  if (source.conditions.includes("blink ethereal") !== target.conditions.includes("blink ethereal") ||
    combatConditions(source).includes("banished") || combatConditions(target).includes("banished")) return false;
  return (encounterEffectDistance(state, source, target) ?? 0) <= source.protectionAura.radius;
}

export function hasAuraOfCourage(state: CombatState, target: Combatant): boolean {
  return state.combatants.some(source => source.auraOfCourage && inPaladinAura(state, source, target));
}

export function hasAuraOfDevotion(state: CombatState, target: Combatant): boolean {
  return state.combatants.some(source => (source.devotionLevel ?? 0) >= 7 && inPaladinAura(state, source, target));
}

// Some action and movement checks receive only an actor. Recompute this flag from the
// battlefield rather than trusting an archive, and retain the underlying enchantment.
export function reconcileDevotion(state: CombatState): CombatState {
  if (!state.combatants.some(actor => actor.devotionProtected || (actor.devotionLevel ?? 0) >= 7)) return state;
  let changed = false;
  const combatants = state.combatants.map(actor => {
    const protectedNow = hasAuraOfDevotion(state, actor) || undefined;
    if (protectedNow === actor.devotionProtected) return actor;
    changed = true;
    return { ...actor, devotionProtected: protectedNow };
  });
  return changed ? { ...state, combatants } : state;
}

export function hasMindlessRage(actor: Combatant): boolean {
  return Boolean(actor.mindlessRage && actor.rage && actor.hp > 0 && !actor.wildShape);
}

export function hasCharmImmunity(actor: Combatant, state?: CombatState | null): boolean {
  return hasMindlessRage(actor) || hasTimedCombatEffect(actor, "mind_blank") ||
    (state ? hasAuraOfDevotion(state, actor) : Boolean(actor.devotionProtected));
}

export function hasFearImmunity(actor: Combatant, state?: CombatState | null): boolean {
  return Boolean(hasMindlessRage(actor) || (!actor.antimagicSuppressed && actor.heroism?.length) || hasTimedCombatEffect(actor, "heroes_feast") ||
    (state && hasAuraOfCourage(state, actor)));
}

export function combatConditions(actor: Combatant, state?: CombatState | null): readonly string[] {
  const restrained = actor.pinning || actor.grapple?.restrains || actor.net;
  const blinded = (actor.grapple && "blinds" in actor.grapple && actor.grapple.blinds) || hasTimedCombatEffect(actor, "holy_aura_blindness");
  const immunities = monsterStats(actor)?.conditionImmunities;
  const charmImmune = hasCharmImmunity(actor, state);
  if (!actor.spellConditions?.length && !restrained && !blinded && !actor.heroism?.length && !immunities?.length &&
    !actor.venom && !actor.repeatingPoison && !actor.persistentPoison && !actor.monsterAilments?.length &&
     !actor.turnedUndead && !actor.kiStuns?.length && !hasPoisonImmunity(actor) && !actor.emptyBodyExpiresRound &&
     !actor.harmReduction && !charmImmune && !actor.intimidatingPresence && !actor.exhaustion && !actor.possessedBy &&
     !actor.conditions.includes("frightened")) return actor.conditions;
  const freedom = hasFreedomOfMovement(actor);
  const spellConditions = actor.spellConditions?.filter(({ condition, spell, progress }) =>
     (!actor.antimagicSuppressed || spell === "prismatic_wall" || (condition === "petrified" && progress?.failures === 3)) &&
     !(spell === "web" && hasWebWalker(actor)) &&
    (!freedom || (condition !== "paralyzed" && condition !== "restrained"))) ?? [];
  const conditions = [
    ...actor.conditions, ...spellConditions.map(({ condition }) => condition), ...(restrained ? ["restrained"] : []),
    ...(blinded ? ["blinded"] : []),
    ...(actor.venom || actor.repeatingPoison || actor.persistentPoison ||
      actor.monsterAilments?.some(({ effect }) => effect === "chuul_tentacles") ? ["poisoned"] : []),
    ...(actor.venom?.unconsciousUntilRound || actor.venom?.sleepUntilRound ? ["unconscious"] : []),
    ...(actor.venom?.paralyzedUntilRound ? ["paralyzed"] : []),
    ...(actor.monsterAilments ?? []).map(({ condition }) => condition),
    ...(actor.turnedUndead ? ["turned"] : []),
    ...(actor.possessedBy ? ["possessed", "incapacitated"] : []),
    ...(actor.exhaustion ? ["exhausted"] : []),
    ...(actor.intimidatingPresence?.some(effect => !effect.resisted) ? ["frightened"] : []),
    ...(actor.harmReduction ? ["diseased"] : []),
    ...(actor.kiStuns?.length ? ["stunned"] : []),
    ...(actor.emptyBodyExpiresRound !== undefined ? ["invisible"] : []),
    ...(spellConditions.some(({ spell }) => spell === "hypnotic_pattern") ? ["charmed"] : []),
    ...(spellConditions.some(({ disease }) => disease === "blinding sickness") ? ["blinded"] : []),
    ...(spellConditions.some(({ disease }) => disease === "mindfire") ? ["confused"] : []),
    ...(spellConditions.some(({ stunUntilRound }) => stunUntilRound !== undefined) ? ["stunned"] : []),
  ];
  const branded = conditions.includes("branded");
  return [...new Set(conditions.filter((condition) =>
     !immunities?.includes(condition) && !(condition === "frightened" && hasFearImmunity(actor, state)) &&
     !(charmImmune && (condition === "charmed" || condition === "hypnotized" || condition === "dancing" || condition === "compelled")) &&
     !(branded && condition === "invisible") &&
     !(hasPoisonImmunity(actor) && condition === "poisoned")))];
}

export function stillnessOptions(actor: Combatant, state?: CombatState) {
  const active = combatConditions(actor, state);
  const options: { key: string; label: string; clear: () => Combatant }[] = [];
  for (const condition of ["charmed", "frightened"]) {
    if (!active.includes(condition)) continue;
     if (actor.conditions.includes(condition)) {
      options.push({ key: condition, label: condition, clear: () => ({
        ...actor, conditions: actor.conditions.filter((entry) => entry !== condition),
      }) });
     }
     for (const entry of actor.monsterAilments ?? []) {
       if (entry.effect !== "quasit_scare" || condition !== "frightened") continue;
       options.push({ key: `${entry.effect}:${entry.sourceId ?? ""}`, label: "Scare", clear: () => ({
         ...actor, monsterAilments: actor.monsterAilments?.filter(effect => effect !== entry),
       }) });
     }
    if (actor.antimagicSuppressed) continue;
    for (const entry of actor.spellConditions ?? []) {
      if (entry.condition !== condition && !(entry.spell === "hypnotic_pattern" && condition === "charmed")) continue;
      options.push({ key: `${entry.spell}:${entry.sourceId}:${entry.concentrationId ?? ""}`, label: SPELLS[entry.spell].name,
        clear: () => {
          const remaining = actor.spellConditions?.filter((effect) => effect !== entry);
          return { ...actor, spellConditions: remaining?.length ? remaining : undefined };
        } });
    }
  }
  return options;
}

export function grantTemporaryHp(actor: Combatant, pool: NonNullable<Combatant["temporaryHp"]>): Combatant {
  if (monsterStats(actor)?.swarm) return actor;
  return pool.amount > (actor.temporaryHp?.amount ?? 0) ? { ...actor, temporaryHp: pool } : actor;
}

export function renewHeroism(actor: Combatant): Combatant {
  if (actor.antimagicSuppressed || !actor.heroism?.length) return actor;
  const strongest = actor.heroism?.reduce((best, effect) => effect.amount > best.amount ? effect : best);
  return strongest ? grantTemporaryHp(actor, { amount: strongest.amount, concentrationId: strongest.concentrationId }) : actor;
}

function reconcileTemporaryHp(state: CombatState): CombatState {
  if (!state.combatants.some(({ temporaryHp, heroism, concentration }) =>
    temporaryHp || heroism?.length || concentration?.spell === "heroism")) return state;
  const sources = new Map(state.combatants.filter((actor) =>
    actor.concentration?.spell === "heroism" && !actor.concentration.readiedTrigger && canConcentrate(actor))
    .map((actor) => [actor.id, actor.concentration!.id]));
  const recipients = new Map<string, string>();
  let changed = false;
  const remaining = state.combatants.map((actor) => {
    const heroism = actor.heroism?.filter(({ sourceId, concentrationId }) => {
      if (actor.withdrawn || actor.life?.status === "dead" || sources.get(sourceId) !== concentrationId) return false;
      if (!recipients.has(concentrationId)) recipients.set(concentrationId, actor.id);
      return true;
    });
    const pool = actor.temporaryHp;
    const expired = pool && (pool.expiresRound !== undefined && pool.expiresRound <= state.round ||
      pool.concentrationId && !heroism?.some(({ concentrationId }) => concentrationId === pool.concentrationId));
    if (!expired && heroism?.length === actor.heroism?.length) return actor;
    changed = true;
    return { ...actor, heroism: heroism?.length ? heroism : undefined, temporaryHp: expired ? undefined : pool };
  });
  const combatants = remaining.map((actor) => {
    if (actor.concentration?.spell !== "heroism" || actor.concentration.readiedTrigger) return actor;
    const targetId = recipients.get(actor.concentration.id);
    if (targetId === actor.concentration.targetId) return actor;
    changed = true;
    return { ...actor, concentration: targetId ? { ...actor.concentration, targetId } : undefined };
  });
  return changed ? { ...state, combatants } : state;
}

export function clearCombatConditions<T extends RestorableCondition | "charmed" | "petrified" | "cursed">(actor: Combatant, choices: readonly T[]) {
  const current = combatConditions(actor);
  const cleared = choices.filter((condition) => current.includes(condition));
  if (!cleared.length) return { actor, cleared };
  const removed = new Set<string>(cleared);
  const spellConditions = actor.spellConditions?.filter(({ condition, spell }) =>
    !removed.has(condition) && !(removed.has("charmed") && spell === "hypnotic_pattern"));
  const monsterAilments = actor.monsterAilments?.flatMap((ailment): MonsterAilment[] => {
    if (ailment.effect !== "chuul_tentacles") return removed.has(ailment.condition) ? [] : [ailment];
    if (removed.has("poisoned")) return [];
    return [removed.has("paralyzed") ? { ...ailment, condition: "poisoned" } : ailment];
  });
  return {
    actor: {
      ...(removed.has("diseased") ? removeHarmReduction(actor) : actor),
      conditions: actor.conditions.filter((condition) => !removed.has(condition)),
      spellConditions: spellConditions?.length ? spellConditions : undefined,
      ...(actor.monsterAilments && { monsterAilments: monsterAilments?.length ? monsterAilments : undefined }),
      ...(removed.has("poisoned") && { venom: undefined, repeatingPoison: undefined, persistentPoison: undefined }),
      ...(removed.has("paralyzed") && !removed.has("poisoned") && actor.venom?.paralyzedUntilRound &&
        { venom: { ...actor.venom, paralyzedUntilRound: undefined } }),
    },
    cleared,
  };
}

/** Remove effects whose duration or concentration has ended, preserving ordinary conditions. */
export function reconcileSpellConditions(state: CombatState, atTurnStart = false): CombatState {
  const dropped = (actor: Combatant) => actor.sacredWeapon && (!actor.hp || actor.wildShape || combatConditions(actor).includes("unconscious"));
  if (state.combatants.some(dropped)) state = { ...state, combatants: state.combatants.map(actor =>
    dropped(actor) ? { ...actor, sacredWeapon: undefined } : actor) };
  state = reconcileDevotion(state);
  if (state.spellAreas?.some(({ spell }) => spell === "antimagic_field") || state.combatants.some(({ antimagicSuppressed }) => antimagicSuppressed)) {
    state = { ...state, combatants: state.combatants.map((actor) => {
      const suppressed = antimagicAt(state, actor.zoneId) ? true : undefined;
      return suppressed === actor.antimagicSuppressed ? actor : { ...actor, antimagicSuppressed: suppressed };
    }) };
  }
  state = reconcileSpellForms(state);
  if (state.turn?.jumpRunUp) {
    const actor = state.combatants[state.turnIndex];
    if (actor?.zoneId !== state.turn.jumpRunUp.zoneId || actor.hp <= 0 || actor.withdrawn || combatConditions(actor).includes("prone")) {
      state = { ...state, turn: { ...state.turn, jumpRunUp: undefined } };
    }
  }
  if (state.turn?.chargeFrom) {
    const actor = state.combatants[state.turnIndex];
    if (!actor?.zoneId || actor.zoneId === state.turn.chargeFrom || !(wildShapeStats(actor) ?? monsterStats(actor))?.charge) {
      state = { ...state, turn: { ...state.turn, chargeFrom: undefined } };
    }
  }
  state = reconcilePossession(reconcileDefensiveMagic(state));
  if (state.turn?.beastMultiattack && state.combatants[state.turnIndex]?.wildShape?.form !== state.turn.beastMultiattack) {
    state = { ...state, turn: { ...state.turn, beastMultiattack: undefined } };
  }
  state = resolveEndingBattlefields(state, canConcentrate, defaultRng);
  state = reconcileCombatSummons(state);
  state = reconcileCombatSpellDurations(state);
  if (state.combatants.some(({ spiritualWeapon }) => spiritualWeapon && (!state.active || spiritualWeapon.expiresRound <= state.round))) {
    state = { ...state, combatants: state.combatants.map((actor) => actor.spiritualWeapon &&
      (!state.active || actor.spiritualWeapon.expiresRound <= state.round) ? { ...actor, spiritualWeapon: undefined } : actor) };
  }
  if (state.combatants.some((actor) => actor.aid && (!state.active || actor.withdrawn || actor.aid.expiresRound <= state.round))) {
    state = { ...state, combatants: state.combatants.map((actor) =>
      actor.aid && (!state.active || actor.withdrawn || actor.aid.expiresRound <= state.round) ? removeAid(actor) : actor) };
  }
  state = reconcileDancingLights(state);
  const spellAreas = state.spellAreas?.filter((area) => area.permanent || ((area.expiresRound > state.round ||
    (area.spell === "wall_of_stone" && area.expiresRound === state.round)) &&
    (!area.concentrationId || state.combatants.some((source) =>
      source.id === area.sourceId && source.concentration?.id === area.concentrationId && canConcentrate(source)))))
    .map((area) => followHazardSource(state, area));
  if (spellAreas?.length !== state.spellAreas?.length || spellAreas?.some((area, index) => area !== state.spellAreas?.[index])) {
    state = { ...state, spellAreas: spellAreas?.length ? spellAreas : undefined };
  }
  if (state.combatants.some(({ moonbeamSuppressed }) => moonbeamSuppressed)) {
    const moonlight = new Set(spellAreas?.filter(({ spell }) => spell === "moonbeam").flatMap(({ zoneIds }) => zoneIds));
    state = { ...state, combatants: state.combatants.map((actor) => actor.moonbeamSuppressed && (!actor.zoneId || !moonlight.has(actor.zoneId))
      ? { ...actor, moonbeamSuppressed: undefined } : actor) };
  }
  state = dispelLightsInDarkness(state);
  state = reconcileDroppedPactWeapons(state);
  state = reconcileGazeLinks(state);
  if (state.turn?.pounceTargetId) {
    const actor = state.combatants[state.turnIndex];
    if (actor?.kind === "pc" && !actor.wildShape?.magic && (!wildShapeStats(actor)?.pounce || actor.hp <= 0 ||
        state.turn.bonusActionUsed || state.turn.bonusSpell ||
        !state.combatants.some(target => target.id === state.turn?.pounceTargetId && wildShapePounceVictim(target)))) {
      state = { ...state, turn: { ...state.turn, pounceTargetId: undefined } };
    }
  }
  if (!state.combatants.some((actor) => actor.spellConditions?.length ||
     (actor.concentration && (linkedConditions.has(actor.concentration.spell) || actor.concentration.spell === "branding_smite")))) {
    return reconcileTemporaryHp(reconcileTurnControl(state));
  }
  const order = new Map(state.combatants.map((actor, index) => [actor.id, index]));
  const linkedTargets = new Map<string, string>();
  let changed = false;
  const remaining = state.combatants.map((actor) => {
    if (!actor.spellConditions?.length) return actor;
    const spellConditions = actor.spellConditions.filter((effect) => {
       if (actor.withdrawn || actor.life?.status === "dead" || (actor.kind === "monster" && actor.hp === 0) ||
         (effect.spell === "web" && hasWebWalker(actor))) return false;
      const sourceIndex = order.get(effect.sourceId);
       if (!((effect.spell === "prismatic_spray" || effect.spell === "prismatic_wall") && effect.condition === "blinded" && effect.dc !== undefined) &&
         effect.spell !== "telekinesis" &&
         effect.expiresRound !== undefined && (effect.expiresRound < state.round ||
        (effect.expiresRound === state.round && (sourceIndex === undefined || sourceIndex <= state.turnIndex)))) return false;
      if (!effect.concentrationId) return true;
      const source = sourceIndex === undefined ? undefined : state.combatants[sourceIndex];
       if (!source || !canConcentrate(source) || source.concentration?.id !== effect.concentrationId) return false;
       if (effect.spell === "reverse_gravity" && !state.spellAreas?.some((area) => area.concentrationId === effect.concentrationId &&
         actor.zoneId && area.zoneIds.includes(actor.zoneId))) return false;
      if (effect.spell === "eyebite" && effect.condition === "frightened" && state.layout && source.zoneId && actor.zoneId &&
        zoneDistance(state.layout, source.zoneId, actor.zoneId) >= 60 && !canSeeCombatant(state, actor, source)) return false;
       if ((effect.spell === "web" || effect.spell === "black_tentacles") && !state.spellAreas?.some((area) => area.concentrationId === effect.concentrationId &&
        actor.zoneId && area.zoneIds.includes(actor.zoneId))) return false;
      if (!linkedTargets.has(effect.concentrationId)) linkedTargets.set(effect.concentrationId, actor.id);
      return true;
    });
    if (spellConditions.length === actor.spellConditions.length) return actor;
    changed = true;
    const updated = { ...actor, spellConditions: spellConditions.length ? spellConditions : undefined };
    return applyHasteLethargy(state, actor, updated, atTurnStart);
  });
  const combatants = remaining.map((actor) => {
    const concentration = actor.concentration;
     if (!concentration || concentration.readiedTrigger || (!linkedConditions.has(concentration.spell) &&
       (concentration.spell !== "branding_smite" || concentration.targetId === actor.id))) return actor;
    const targetId = linkedTargets.get(concentration.id);
    if (targetId === concentration.targetId) return actor;
    changed = true;
    return { ...actor, concentration: targetId === undefined ? undefined : { ...concentration, targetId } };
  });
  const reconciled = changed ? { ...state, combatants } : state;
  return reconcileDevotion(reconcileTemporaryHp(reconcileTurnControl(reconciled)));
}

function reconcileTurnControl(state: CombatState): CombatState {
  const control = state.turn?.control;
  if (!control || !state.turn) return state;
  const effects = state.combatants[state.turnIndex]?.spellConditions;
  const active = effects?.some((effect) => control.kind === "command" ? effect.spell === "command" && effect.command === control.word &&
    effect.sourceId === control.sourceId && effect.startsRound === state.round : control.kind === "confusion" ?
    effect.spell === "confusion" || effect.disease === "mindfire" : effect.curse?.kind === "inaction");
  return active ? state : { ...state, turn: { ...state.turn, control: undefined } };
}
function dispelLightsInDarkness(state: CombatState): CombatState {
  const { layout } = state;
  if (!layout) return state;
  const darkness = new Set(state.spellAreas?.filter(({ spell }) => spell === "darkness").flatMap(({ zoneIds }) => zoneIds));
  if (!darkness.size) return state;
  const overlaps = (zoneId: string | undefined, radius: number) =>
    zoneId !== undefined && [...darkness].some((zone) => zoneDistance(layout, zoneId, zone, true) <= radius);
  const combatants = state.combatants.map((actor) => {
    const lightBearer = actor.lightSpell && state.combatants.find(({ id }) => id === actor.lightSpell?.targetId);
    const light = lightBearer && overlaps(lightBearer.zoneId, 40);
    const flame = actor.produceFlameExpiresRound !== undefined && overlaps(actor.zoneId, 20);
    const concentration = actor.concentration;
    const dancing = concentration?.dancingLights?.some((zone) => overlaps(zone, 10));
    const faerie = concentration?.spell === "faerie_fire" && state.combatants.some((target) =>
      target.spellConditions?.some(({ concentrationId }) => concentrationId === concentration.id) && overlaps(target.zoneId, 10));
    if (!light && !flame && !dancing && !faerie) return actor;
    return { ...actor, ...(light && { lightSpell: undefined }), ...(flame && { produceFlameExpiresRound: undefined }),
      ...((dancing || faerie) && { concentration: undefined }) };
  });
  return { ...state, combatants };
}

const linkedConditions = new Set(["hold_person", "hold_monster", "bless", "bane", "ray_of_enfeeblement",
  "invisibility", "greater_invisibility", "fly", "spider_climb", "magic_weapon", "faerie_fire", "hypnotic_pattern", "hideous_laughter", "beacon_of_hope",
  "haste", "slow", "fear", "banishment", "enlarge_reduce", "phantasmal_killer", "irresistible_dance",
   "confusion", "flesh_to_stone", "maze", "weird", "bestow_curse", "compulsion"]);

export function applyHasteLethargy(state: CombatState, before: Combatant, after: Combatant, atTurnStart = false): Combatant {
  if (!state.active || !before.hp || before.withdrawn || !before.spellConditions?.some(({ spell }) => spell === "haste") ||
    after.spellConditions?.some(({ spell }) => spell === "haste")) return after;
  const index = state.combatants.findIndex(({ id }) => id === after.id);
  const nextRound = atTurnStart ? index < state.turnIndex : index <= state.turnIndex;
  return applyTimedEffect(after, "haste", after.id, state.round + Number(nextRound), true);
}

export function removeHarmReduction(actor: Combatant): Combatant {
  const reduction = actor.harmReduction;
  if (!reduction) return actor;
  if (actor.wildShape) return { ...actor, harmReduction: undefined,
    wildShape: { ...actor.wildShape, normalMaxHp: actor.wildShape.normalMaxHp + reduction.amount } };
  return { ...actor, maxHp: actor.maxHp + reduction.amount, harmReduction: undefined };
}

function reconcileCombatSpellDurations(state: CombatState): CombatState {
  let changed = false;
  const combatants = state.combatants.map((actor) => {
    let updated = actor;
    if (actor.rage && (!state.active || combatConditions(actor).includes("unconscious"))) updated = endRage(updated);
    if (actor.concentration?.readiedTrigger && (!state.active || !canConcentrate(actor) || actor.rage)) {
      updated = { ...updated, concentration: undefined };
    }
    if (actor.mirrorImage && (!state.active || actor.mirrorImage.expiresRound <= state.round)) {
      updated = { ...updated, mirrorImage: undefined };
    }
    if (actor.harmReduction && (!state.active || actor.harmReduction.expiresRound <= state.round)) {
      updated = removeHarmReduction(updated);
    }
    changed ||= updated !== actor;
    return updated;
  });
  return changed ? { ...state, combatants } : state;
}

export function breakInvisibility(actor: Combatant, exceptConcentrationId?: string): Combatant {
  const effects = actor.spellConditions;
  const remaining = effects?.filter((effect) => effect.spell !== "invisibility" ||
    (exceptConcentrationId !== undefined && effect.concentrationId === exceptConcentrationId));
  return remaining?.length === effects?.length ? actor : { ...actor, spellConditions: remaining?.length ? remaining : undefined };
}

function reconcileDancingLights(state: CombatState): CombatState {
  const { layout } = state;
  if (!state.combatants.some(({ concentration }) => concentration?.dancingLights)) return state;
  const combatants = state.combatants.map((actor) => {
    const concentration = actor.concentration;
    if (!concentration?.dancingLights) return actor;
    if (!layout || !actor.zoneId || !canConcentrate(actor)) return { ...actor, concentration: undefined };
    const from = actor.zoneId;
    const inRange = concentration.dancingLights.filter((zone) => zoneDistance(layout, from, zone) <= dancingLightsRange(concentration.distantDancingLights));
    const remaining = inRange.length <= 1 ? inRange : inRange.filter((zone) =>
      inRange.some((nearby) => nearby !== zone && zoneDistance(layout, zone, nearby) <= 20));
    if (remaining.length === concentration.dancingLights.length) return actor;
    return { ...actor, concentration: remaining.length ? { ...concentration, dancingLights: remaining } : undefined };
  });
  return { ...state, combatants };
}

export type ConditionSave = {
  targetId: string;
  name: string;
  save: ReturnType<typeof savingThrow>;
  legendaryResistance?: boolean;
  progress?: NonNullable<SpellCondition["progress"]>;
} & ({ spell: SpellCondition["spell"] | "grease" } | { effect: "poison" | MonsterAilment["effect"]; petrified?: true });

const conditionSaveNames = {
  poison: "poison", cockatrice_bite: "Cockatrice Bite", ghoul_claws: "Ghoul Claws", blinding_breath: "Blinding Breath",
  ghast_claws: "Ghast Claws",
  blinding_spittle: "Blinding Spittle",
  chuul_tentacles: "Tentacles",
  petrifying_breath: "Petrifying Breath",
  sleep_breath: "Sleep Breath", paralyzing_breath: "Paralyzing Breath", paralyzing_touch: "Paralyzing Touch", quasit_scare: "Scare",
};

export function conditionSaveName(entry: ConditionSave): string {
  return "spell" in entry ? SPELLS[entry.spell].name : conditionSaveNames[entry.effect];
}

export function inflictMonsterAilment(actor: Combatant, ailment: MonsterAilment): Combatant {
  return {
    ...actor, monsterAilments: [...(actor.monsterAilments ?? []).filter(({ effect, sourceId }) =>
      effect !== ailment.effect || (effect === "quasit_scare" && sourceId !== ailment.sourceId)), ailment],
    ...(["paralyzed", "petrified", "unconscious"].includes(ailment.condition) && { concentration: undefined }),
    ...(ailment.condition === "unconscious" && !actor.conditions.includes("prone") && { conditions: [...actor.conditions, "prone"] }),
  };
}

export function hasWakeableSleep(actor: Combatant): boolean {
  return Boolean(actor.venom?.sleepUntilRound || actor.venom?.unconsciousUntilRound ||
    actor.monsterAilments?.some(({ effect }) => effect === "sleep_breath") ||
    actor.spellConditions?.some(({ spell, condition }) => spell === "sleep" || spell === "hypnotic_pattern" ||
      (spell === "eyebite" && condition === "unconscious")));
}

export function wakeCreature(actor: Combatant, fromDamage = false): Combatant {
  if (!hasWakeableSleep(actor)) return actor;
  const remaining = actor.monsterAilments?.filter(({ effect }) => effect !== "sleep_breath");
  const spellConditions = actor.spellConditions?.filter(({ spell, condition }) => spell !== "sleep" && spell !== "hypnotic_pattern" &&
    !(spell === "eyebite" && condition === "unconscious"));
  return {
    ...actor,
    ...(actor.venom && {
      venom: { ...actor.venom, sleepUntilRound: undefined,
        unconsciousUntilRound: fromDamage ? actor.venom.unconsciousUntilRound : undefined },
    }),
    monsterAilments: remaining?.length ? remaining : undefined,
    spellConditions: spellConditions?.length ? spellConditions : undefined,
  };
}

type SavePrompt = Extract<PendingCombatReaction, { kind: "save" }>;
type Completed = NonNullable<SavePrompt["endTurn"]>["completed"];
type EndSave = { key: string; reason: string; ability: Ability; modifier: number; dc: number; mode: RollMode };

// Rebuild the uncommitted condition changes from finalized rolls. Only the driver
// below can roll dice; restoring this sequence never re-enters hazards or damage.
function* endSaveSequence(state: CombatState): Generator<EndSave, { state: CombatState; saves: ConditionSave[] }, SavingThrowResult> {
  const actor = state.combatants[state.turnIndex];
  if (!actor || actor.withdrawn || (!actor.spellConditions?.length && !actor.repeatingPoison && !actor.monsterAilments?.length)) {
    return { state, saves: [] as ConditionSave[] };
  }
  const saves: ConditionSave[] = [];
  const aura = auraOfProtectionBonus(state, actor);
  let updated = actor;
  const resistedEyebites = new Set<string>();
  const resolveSave = (roll: ReturnType<typeof savingThrow>) => {
    const resisted = useLegendaryResistance(updated, roll);
    updated = resisted.target;
    return { save: resisted.save ?? roll, ...(resisted.legendaryResistance && { legendaryResistance: true }) };
  };
  const spellConditions: SpellCondition[] = [];
  for (const [index, entry] of (actor.spellConditions ?? []).entries()) {
    const effect = entry.stunUntilRound !== undefined && entry.stunUntilRound <= state.round ? { ...entry, stunUntilRound: undefined } : entry;
    const ability = (effect.spell === "prismatic_spray" || effect.spell === "prismatic_wall") && effect.progress ? "con" : SPELLS[effect.spell].saveAbility;
    const suppressed = actor.antimagicSuppressed && effect.spell !== "prismatic_wall";
    if (!suppressed && effect.spell === "command" && effect.startsRound === state.round) continue;
     const source = state.combatants.find(({ id }) => id === effect.sourceId);
     const wards = source && ["charmed", "frightened", "hypnotized", "compelled", "dancing", "possessed"].includes(effect.condition) &&
       protectedFromCreature(state, actor, source);
    if (suppressed || (effect.spell === "compulsion" && !compulsionDirection(state, actor)) ||
      effect.spell === "phantasmal_killer" || effect.spell === "weird" || effect.progress?.failures === 3 ||
      !ability || SPELLS[effect.spell].condition?.noRepeatSave || effect.dc === undefined || effect.saveModifier === undefined ||
      (effect.spell === "fear" && source && canSeeCombatant(state, actor, source)) || automaticallyFailsCombatSave(actor, ability)) {
      spellConditions.push(effect);
      continue;
    }
    const result = resolveSave(yield {
      key: `${index}:${effect.spell}`, reason: SPELLS[effect.spell].name, ability, modifier: effect.saveModifier + aura,
       dc: effect.dc, mode: combatSaveMode(actor, ability, "spell", false, effect.condition, true,
         Boolean(wards) || nimbusSpellAdvantage(actor, source)),
    });
    const counted = countedControlSave(effect, result.save.success);
    if (counted?.condition === "petrified") updated = { ...updated, concentration: undefined };
    saves.push({ targetId: actor.id, name: actor.name, spell: effect.spell, ...result, progress: counted?.progress });
    if (effect.spell === "eyebite" && effect.concentrationId && result.save.success) resistedEyebites.add(effect.concentrationId);
    if (counted) spellConditions.push(counted);
    else if (counted === undefined && !result.save.success) spellConditions.push(effect);
  }
  let repeatingPoison = actor.repeatingPoison;
  if (repeatingPoison) {
    const result = resolveSave(yield { key: "poison", reason: "poison", ability: "con", modifier: repeatingPoison.saveModifier + aura,
      dc: repeatingPoison.dc, mode: combatSaveMode(actor, "con", "poison") });
    saves.push({ targetId: actor.id, name: actor.name, effect: "poison", ...result });
    if (result.save.success) repeatingPoison = undefined;
  }
  for (const [index, ailment] of (actor.monsterAilments ?? []).entries()) {
    if (ailment.condition === "petrified" || ailment.effect === "sleep_breath" || ailment.effect === "blinding_spittle") continue;
    const scare = ailment.effect === "quasit_scare";
    const ability = scare ? "wis" : ailment.effect === "blinding_breath" ? "dex" : "con";
    if (automaticallyFailsCombatSave(updated, ability)) continue;
    const against = ailment.effect === "cockatrice_bite" || ailment.effect === "paralyzing_touch" ? "spell"
      : ailment.effect === "chuul_tentacles" ? "poison" : undefined;
    const source = scare ? state.combatants.find(entry => entry.id === ailment.sourceId && !entry.withdrawn && entry.hp > 0) : undefined;
    const key = scare ? `${index}:${ailment.effect}` : ailment.effect;
    const result = resolveSave(yield { key, reason: conditionSaveNames[ailment.effect], ability,
      modifier: ailment.saveModifier + aura, dc: ailment.dc,
      mode: combatSaveMode(updated, ability, against, Boolean(source && canSeeCombatant(state, actor, source)),
        scare ? "frightened" : undefined, undefined, Boolean(source && protectedFromCreature(state, actor, source))) });
    const { save } = result;
    const petrifies = (ailment.effect === "cockatrice_bite" || ailment.effect === "petrifying_breath") && !save.success;
    saves.push({ targetId: actor.id, name: actor.name, effect: ailment.effect, ...result, ...(petrifies && { petrified: true as const }) });
    if (petrifies) updated = inflictMonsterAilment(updated, {
      ...ailment, condition: "petrified", expiresRound: ailment.effect === "cockatrice_bite" ? state.round + 14400 : undefined,
    });
    else if (save.success) updated = { ...updated, monsterAilments: updated.monsterAilments?.filter(entry => entry !== ailment) };
  }
  const combatants = state.combatants.map((target) => {
    const next = target.id === actor.id ? { ...updated, repeatingPoison, spellConditions: spellConditions?.length ? spellConditions : undefined } : target;
    const concentration = next.concentration;
    if (!concentration?.sustained || !resistedEyebites.has(concentration.id)) return next;
    const resistedIds = [...new Set([...(concentration.sustained.resistedIds ?? []), actor.id])];
    return { ...next, concentration: { ...concentration, sustained: { ...concentration.sustained, resistedIds } } };
  });
  return { state: reconcileSpellConditions({ ...state, combatants }), saves };
}

export function validSaveFace(roll: Pick<SavingThrowResult, "mode" | "natural" | "modifier"> & { discarded?: number | null }) {
  if (roll.modifier < -50 || roll.modifier > 60) return false;
  if (roll.mode === "normal") return roll.discarded === null;
  return roll.discarded != null && (roll.mode === "advantage" ? roll.natural >= roll.discarded : roll.natural <= roll.discarded);
}

function restoreEndSaves(state: CombatState, completed: Completed) {
  const sequence = endSaveSequence(state);
  let step = sequence.next();
  for (const { key, ...roll } of completed) {
    if (step.done || key !== step.value.key || roll.dc !== step.value.dc || roll.total !== roll.natural + roll.modifier ||
      !validSaveFace(roll)) return null;
    step = sequence.next({ ...roll, success: roll.total >= roll.dc });
  }
  return { sequence, step };
}

export function pendingEndSave(state: CombatState, prompt: SavePrompt) {
  if (!state.active || !prompt.endTurn || prompt.danceConcentrationId || state.turn?.pendingAttack ||
    state.combatants[state.turnIndex]?.id !== prompt.targetId) return null;
  const step = restoreEndSaves(state, prompt.endTurn.completed)?.step;
  const held = prompt.inspired ?? prompt.failed;
  if (!step || step.done || step.value.key !== prompt.endTurn.key || step.value.dc !== prompt.dc ||
    step.value.ability !== prompt.ability || step.value.reason !== prompt.reason ||
    (held ? held.dc !== prompt.dc || !validSaveFace(held) : !rollCantripSource(state, prompt.targetId, "resistance"))) return null;
  return step.value;
}

export function beginEffectSave(state: CombatState, actor: Combatant, hero: Character | null | undefined,
  { reason, ability, dc, modifier, mode }: Omit<EndSave, "key">,
  context: Pick<SavePrompt, "endTurn" | "grease" | "initialSpell" | "monsterSave" | "fallFocus" | "hazard" | "playerBurst">, rng: Rng) {
  const owner = hero?.playerId && hero.id === actor.id && actor.kind === "pc" ? hero : undefined;
  const prompt = (): SavePrompt => ({ kind: "save", id: randomId(), targetId: actor.id, ability, dc, reason, ...context });
  const resistance = owner && rollCantripSource(state, actor.id, "resistance");
  if (resistance && !((context.monsterSave?.kind === "concentration" || context.fallFocus || context.hazard?.focus || context.playerBurst?.kind === "focus") &&
    resistance.id === actor.id)) return { pending: prompt() };
  const roll = combatSavingThrow(state, actor, { ability, modifier, dc, mode, rng, lucky: hasHalflingLuck(actor.lineage) });
  const { success, ...face } = roll;
  if (owner && actor.inspiration && actor.inspiration.expiresRound > state.round) return { pending: { ...prompt(), inspired: face } };
  if (owner && !success && saveReroll(owner)) return { pending: { ...prompt(), failed: {
    natural: face.natural, discarded: face.discarded, mode: face.mode, dc, modifier: face.modifier,
  } } };
  return { roll };
}

export function resolveEndTurnConditionSaves(state: CombatState, rng: Rng, hero?: Character | null, completed: Completed = []) {
  const { sequence, step: first } = restoreEndSaves(state, completed)!;
  let step = first;
  const actor = state.combatants[state.turnIndex];
  while (!step.done) {
    const { key } = step.value;
    const { pending, roll } = beginEffectSave(state, actor, hero, step.value, { endTurn: { key, completed } }, rng);
    if (pending) return { state: { ...state, pendingReaction: pending }, saves: [] as ConditionSave[] };
    const { success, ...face } = roll;
    if (hero?.playerId) completed = [...completed, { key, ...face }];
    step = sequence.next(roll);
  }
  return step.value;
}

export function describeConditionSave(entry: ConditionSave): string {
  const { name, save } = entry;
  if ("spell" in entry && entry.spell === "grease") {
    return `${name} rolls DEX ${save.total} vs DC ${save.dc} for Grease — ${save.success ? "keeps their footing" : "falls prone"}.`;
  }
  if (entry.progress) {
    const { successes, failures } = entry.progress;
    const settled = failures === 3 ? ("spell" in entry && entry.spell === "flesh_to_stone" ? " — petrified" : " — disease takes hold") : "";
    return `${name}: ${conditionSaveName(entry)} — ${successes} successful and ${failures} failed saves${settled}.`;
  }
  if (entry.legendaryResistance) return `${name} uses Legendary Resistance to end ${conditionSaveName(entry)}.`;
  const ability = "spell" in entry ? SPELLS[entry.spell].saveAbility!.toUpperCase() : entry.effect === "blinding_breath" ? "DEX" : "CON";
  const result = "petrified" in entry && entry.petrified ? "becomes petrified" : save.success ? "the effect ends" : "the effect continues";
  return `${name} rolls ${ability} ${save.total} vs DC ${save.dc} for ${conditionSaveName(entry)} — ${result}.`;
}
