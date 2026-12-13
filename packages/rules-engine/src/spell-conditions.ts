import type { Combatant, CombatState, MonsterAilment, RestorableCondition, SpellCondition } from "@dnd/shared";
import { automaticallyFailsCombatSave, canConcentrate, combatSaveMode } from "./combat";
import { monsterStats } from "./bestiary";
import { savingThrow, type Rng } from "./dice";
import { zoneDistance } from "./encounter-layout";
import { SPELLS } from "./spells";

export function combatConditions(actor: Combatant): readonly string[] {
  const restrained = actor.grapple && "restrains" in actor.grapple && actor.grapple.restrains;
  const blinded = actor.grapple && "blinds" in actor.grapple && actor.grapple.blinds;
  const immunities = monsterStats(actor)?.conditionImmunities;
  if (!actor.spellConditions?.length && !restrained && !blinded && !actor.heroism?.length && !immunities?.length &&
    !actor.venom && !actor.repeatingPoison && !actor.monsterAilments?.length) return actor.conditions;
  const conditions = [
    ...actor.conditions, ...(actor.spellConditions ?? []).map(({ condition }) => condition), ...(restrained ? ["restrained"] : []),
    ...(blinded ? ["blinded"] : []),
    ...(actor.venom || actor.repeatingPoison ? ["poisoned"] : []),
    ...(actor.venom?.unconsciousUntilRound || actor.venom?.sleepUntilRound ? ["unconscious"] : []),
    ...(actor.venom?.paralyzedUntilRound ? ["paralyzed"] : []),
    ...(actor.monsterAilments ?? []).map(({ condition }) => condition),
  ];
  return [...new Set(conditions.filter((condition) =>
    !immunities?.includes(condition) && !(actor.heroism?.length && condition === "frightened")))];
}

export function grantTemporaryHp(actor: Combatant, pool: NonNullable<Combatant["temporaryHp"]>): Combatant {
  if (monsterStats(actor)?.swarm) return actor;
  return pool.amount > (actor.temporaryHp?.amount ?? 0) ? { ...actor, temporaryHp: pool } : actor;
}

export function renewHeroism(actor: Combatant): Combatant {
  if (!actor.heroism?.length) return actor;
  const strongest = actor.heroism?.reduce((best, effect) => effect.amount > best.amount ? effect : best);
  return strongest ? grantTemporaryHp(actor, { amount: strongest.amount, concentrationId: strongest.concentrationId }) : actor;
}

function reconcileTemporaryHp(state: CombatState): CombatState {
  if (!state.combatants.some(({ temporaryHp, heroism, concentration }) =>
    temporaryHp || heroism?.length || concentration?.spell === "heroism")) return state;
  const sources = new Map(state.combatants.filter((actor) =>
    actor.concentration?.spell === "heroism" && canConcentrate(actor))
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
    if (actor.concentration?.spell !== "heroism") return actor;
    const targetId = recipients.get(actor.concentration.id);
    if (targetId === actor.concentration.targetId) return actor;
    changed = true;
    return { ...actor, concentration: targetId ? { ...actor.concentration, targetId } : undefined };
  });
  return changed ? { ...state, combatants } : state;
}

export function clearCombatConditions(actor: Combatant, choices: readonly RestorableCondition[]) {
  const current = combatConditions(actor);
  const cleared = choices.filter((condition) => current.includes(condition));
  if (!cleared.length) return { actor, cleared };
  const removed = new Set<string>(cleared);
  const spellConditions = actor.spellConditions?.filter(({ condition }) => !removed.has(condition));
  const monsterAilments = actor.monsterAilments?.filter(({ condition }) => !removed.has(condition));
  return {
    actor: {
      ...actor,
      conditions: actor.conditions.filter((condition) => !removed.has(condition)),
      spellConditions: spellConditions?.length ? spellConditions : undefined,
      ...(actor.monsterAilments && { monsterAilments: monsterAilments?.length ? monsterAilments : undefined }),
      ...(removed.has("poisoned") && { venom: undefined, repeatingPoison: undefined }),
      ...(removed.has("paralyzed") && !removed.has("poisoned") && actor.venom?.paralyzedUntilRound &&
        { venom: { ...actor.venom, paralyzedUntilRound: undefined } }),
    },
    cleared,
  };
}

/** Remove effects whose duration or concentration has ended, preserving ordinary conditions. */
export function reconcileSpellConditions(state: CombatState): CombatState {
  state = reconcileDancingLights(state);
  if (!state.combatants.some((actor) => actor.spellConditions?.length ||
    actor.concentration?.spell === "hold_person" || actor.concentration?.spell === "hold_monster")) return reconcileTemporaryHp(state);
  const order = new Map(state.combatants.map((actor, index) => [actor.id, index]));
  const holdTargets = new Map<string, string>();
  let changed = false;
  const remaining = state.combatants.map((actor) => {
    if (!actor.spellConditions?.length) return actor;
    const spellConditions = actor.spellConditions.filter((effect) => {
      if (actor.withdrawn || actor.life?.status === "dead" || (actor.kind === "monster" && actor.hp === 0)) return false;
      const sourceIndex = order.get(effect.sourceId);
      if (effect.expiresRound !== undefined && (effect.expiresRound < state.round ||
        (effect.expiresRound === state.round && (sourceIndex === undefined || sourceIndex <= state.turnIndex)))) return false;
      if (!effect.concentrationId) return true;
      const source = sourceIndex === undefined ? undefined : state.combatants[sourceIndex];
      if (!source || source.hp <= 0 || source.withdrawn || source.concentration?.id !== effect.concentrationId) return false;
      if (!holdTargets.has(effect.concentrationId)) holdTargets.set(effect.concentrationId, actor.id);
      return true;
    });
    if (spellConditions.length === actor.spellConditions.length) return actor;
    changed = true;
    return { ...actor, spellConditions: spellConditions.length ? spellConditions : undefined };
  });
  const combatants = remaining.map((actor) => {
    const concentration = actor.concentration;
    if (concentration?.spell !== "hold_person" && concentration?.spell !== "hold_monster") return actor;
    const targetId = holdTargets.get(concentration.id);
    if (targetId === concentration.targetId) return actor;
    changed = true;
    return { ...actor, concentration: targetId === undefined ? undefined : { ...concentration, targetId } };
  });
  return reconcileTemporaryHp(changed ? { ...state, combatants } : state);
}

function reconcileDancingLights(state: CombatState): CombatState {
  const { layout } = state;
  if (!state.combatants.some(({ concentration }) => concentration?.dancingLights)) return state;
  const combatants = state.combatants.map((actor) => {
    const concentration = actor.concentration;
    if (!concentration?.dancingLights) return actor;
    if (!layout || !actor.zoneId || !canConcentrate(actor)) return { ...actor, concentration: undefined };
    const from = actor.zoneId;
    const inRange = concentration.dancingLights.filter((zone) => zoneDistance(layout, from, zone) <= 120);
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
} & ({ spell: SpellCondition["spell"] } | { effect: "poison" | MonsterAilment["effect"]; petrified?: true });

const conditionSaveNames = {
  poison: "poison", cockatrice_bite: "Cockatrice Bite", ghoul_claws: "Ghoul Claws", blinding_breath: "Blinding Breath",
  ghast_claws: "Ghast Claws",
  blinding_spittle: "Blinding Spittle",
  sleep_breath: "Sleep Breath", paralyzing_breath: "Paralyzing Breath",
};

export function conditionSaveName(entry: ConditionSave): string {
  return "spell" in entry ? SPELLS[entry.spell].name : conditionSaveNames[entry.effect];
}

export function inflictMonsterAilment(actor: Combatant, ailment: MonsterAilment): Combatant {
  return {
    ...actor, monsterAilments: [...(actor.monsterAilments ?? []).filter(({ effect }) => effect !== ailment.effect), ailment],
    ...(["paralyzed", "petrified", "unconscious"].includes(ailment.condition) && { concentration: undefined }),
    ...(ailment.condition === "unconscious" && !actor.conditions.includes("prone") && { conditions: [...actor.conditions, "prone"] }),
  };
}

export function hasWakeableSleep(actor: Combatant): boolean {
  return Boolean(actor.venom?.sleepUntilRound || actor.monsterAilments?.some(({ effect }) => effect === "sleep_breath"));
}

export function wakeCreature(actor: Combatant): Combatant {
  if (!hasWakeableSleep(actor)) return actor;
  const remaining = actor.monsterAilments?.filter(({ effect }) => effect !== "sleep_breath");
  return {
    ...actor,
    ...(actor.venom?.sleepUntilRound && { venom: { ...actor.venom, sleepUntilRound: undefined } }),
    monsterAilments: remaining?.length ? remaining : undefined,
  };
}

export function resolveEndTurnConditionSaves(state: CombatState, rng: Rng) {
  const actor = state.combatants[state.turnIndex];
  if (!actor || actor.withdrawn || (!actor.spellConditions?.length && !actor.repeatingPoison && !actor.monsterAilments?.length)) {
    return { state, saves: [] as ConditionSave[] };
  }
  const saves: ConditionSave[] = [];
  const spellConditions = actor.spellConditions?.filter((effect) => {
    const ability = SPELLS[effect.spell].saveAbility!;
    const save = savingThrow({
      modifier: effect.saveModifier, dc: effect.dc, mode: combatSaveMode(actor, ability, "spell", false, effect.condition), rng,
    });
    saves.push({ targetId: actor.id, name: actor.name, spell: effect.spell, save });
    return !save.success;
  });
  let repeatingPoison = actor.repeatingPoison;
  if (repeatingPoison) {
    const save = savingThrow({ modifier: repeatingPoison.saveModifier, dc: repeatingPoison.dc,
      mode: combatSaveMode(actor, "con", "poison"), rng });
    saves.push({ targetId: actor.id, name: actor.name, effect: "poison", save });
    if (save.success) repeatingPoison = undefined;
  }
  let updated = actor;
  for (const ailment of actor.monsterAilments ?? []) {
    if (ailment.condition === "petrified" || ailment.effect === "sleep_breath" || ailment.effect === "blinding_spittle") continue;
    const ability = ailment.effect === "blinding_breath" ? "dex" : "con";
    if (automaticallyFailsCombatSave(updated, ability)) continue;
    const save = savingThrow({ modifier: ailment.saveModifier, dc: ailment.dc,
      mode: combatSaveMode(updated, ability, ailment.effect === "cockatrice_bite" ? "spell" : undefined), rng });
    const petrifies = ailment.effect === "cockatrice_bite" && !save.success;
    saves.push({ targetId: actor.id, name: actor.name, effect: ailment.effect, save, ...(petrifies && { petrified: true as const }) });
    if (petrifies) updated = inflictMonsterAilment(updated, { ...ailment, condition: "petrified", expiresRound: state.round + 14400 });
    else if (save.success) updated = { ...updated, monsterAilments: updated.monsterAilments?.filter(({ effect }) => effect !== ailment.effect) };
  }
  const combatants = state.combatants.map((target) => target.id === actor.id
    ? { ...updated, repeatingPoison, spellConditions: spellConditions?.length ? spellConditions : undefined } : target);
  return { state: reconcileSpellConditions({ ...state, combatants }), saves };
}

export function describeConditionSave(entry: ConditionSave): string {
  const { name, save } = entry;
  const ability = "spell" in entry ? SPELLS[entry.spell].saveAbility!.toUpperCase() : entry.effect === "blinding_breath" ? "DEX" : "CON";
  const result = "petrified" in entry && entry.petrified ? "becomes petrified" : save.success ? "the effect ends" : "the effect continues";
  return `${name} rolls ${ability} ${save.total} vs DC ${save.dc} for ${conditionSaveName(entry)} — ${result}.`;
}
