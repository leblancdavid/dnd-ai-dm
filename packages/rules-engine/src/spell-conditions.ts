import type { Combatant, CombatState, SpellCondition } from "@dnd/shared";
import { combatSaveMode } from "./combat";
import { savingThrow, type Rng } from "./dice";
import { SPELLS } from "./spells";

export function combatConditions(actor: Combatant): readonly string[] {
  if (!actor.spellConditions?.length) return actor.conditions;
  return [...new Set([...actor.conditions, ...actor.spellConditions.map(({ condition }) => condition)])];
}

/** Remove effects whose duration or concentration has ended, preserving ordinary conditions. */
export function reconcileSpellConditions(state: CombatState): CombatState {
  if (!state.combatants.some((actor) => actor.spellConditions?.length ||
    actor.concentration?.spell === "hold_person" || actor.concentration?.spell === "hold_monster")) return state;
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
  return changed ? { ...state, combatants } : state;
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
    const save = savingThrow({ modifier: effect.saveModifier, dc: effect.dc, mode: combatSaveMode(actor, ability, true), rng });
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
