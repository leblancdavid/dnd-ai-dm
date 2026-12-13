import type { Combatant, CombatState, RestorableCondition, SpellCondition } from "@dnd/shared";
import { canConcentrate, combatSaveMode } from "./combat";
import { monsterStats } from "./bestiary";
import { savingThrow, type Rng } from "./dice";
import { zoneDistance } from "./encounter-layout";
import { SPELLS } from "./spells";

export function combatConditions(actor: Combatant): readonly string[] {
  const restrained = actor.grapple && "restrains" in actor.grapple && actor.grapple.restrains;
  const immunities = monsterStats(actor)?.conditionImmunities;
  if (!actor.spellConditions?.length && !restrained && !actor.heroism?.length && !immunities?.length) return actor.conditions;
  const conditions = [
    ...actor.conditions, ...(actor.spellConditions ?? []).map(({ condition }) => condition), ...(restrained ? ["restrained"] : []),
  ];
  return [...new Set(conditions.filter((condition) =>
    !immunities?.includes(condition) && !(actor.heroism?.length && condition === "frightened")))];
}

export function grantTemporaryHp(actor: Combatant, pool: NonNullable<Combatant["temporaryHp"]>): Combatant {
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
  return {
    actor: {
      ...actor,
      conditions: actor.conditions.filter((condition) => !removed.has(condition)),
      spellConditions: spellConditions?.length ? spellConditions : undefined,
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

export interface ConditionSave {
  targetId: string;
  name: string;
  spell: SpellCondition["spell"];
  save: ReturnType<typeof savingThrow>;
}

export function resolveEndTurnConditionSaves(state: CombatState, rng: Rng) {
  const actor = state.combatants[state.turnIndex];
  if (!actor?.spellConditions?.length || actor.withdrawn) return { state, saves: [] as ConditionSave[] };
  const saves: ConditionSave[] = [];
  const spellConditions = actor.spellConditions.filter((effect) => {
    const ability = SPELLS[effect.spell].saveAbility!;
    const save = savingThrow({ modifier: effect.saveModifier, dc: effect.dc, mode: combatSaveMode(actor, ability, "spell"), rng });
    saves.push({ targetId: actor.id, name: actor.name, spell: effect.spell, save });
    return !save.success;
  });
  const combatants = state.combatants.map((target) => target.id === actor.id
    ? { ...actor, spellConditions: spellConditions.length ? spellConditions : undefined } : target);
  return { state: reconcileSpellConditions({ ...state, combatants }), saves };
}

export function describeConditionSave({ name, spell, save }: ConditionSave): string {
  const ability = SPELLS[spell].saveAbility!.toUpperCase();
  return `${name} rolls ${ability} ${save.total} vs DC ${save.dc} for ${SPELLS[spell].name} — ${save.success ? "the effect ends" : "the effect continues"}.`;
}
