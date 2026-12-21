import { ENCOUNTER_TASK_LABELS, THIEVES_TOOLS, characterSupplies, type Character, type Combatant, type CombatState,
  type EncounterLayout } from "@dnd/shared";
import { checkHelpers, consumeCheckHelp, combatCheckMode, currentCombatant, isThief, reliableTalentMinimum, resolveAbilityCheck, skillCheckModifier,
  validSaveFace, taskInTime, type D20Result } from "@dnd/rules-engine";
import { toolCheckOptions } from "./exploration-checks";

type EncounterTask = NonNullable<EncounterLayout["tasks"]>[number];
type TaskPrompt = Extract<NonNullable<CombatState["pendingReaction"]>, { kind: "check-inspiration" }>;

export function encounterTask(state: CombatState, actor: Combatant, id?: string) {
  return !actor.wildShape && state.layout?.tasks?.find(task =>
    task.id === id && !task.completed && task.zoneId === actor.zoneId && taskInTime(state,task.id));
}

export function encounterTaskCheck(state: CombatState, hero: Character, actor: Combatant, task: EncounterTask) {
  const tools = task.kind === "lock" || task.kind === "trap";
  if (tools && !characterSupplies(hero).inventory?.some(stack => stack.item === THIEVES_TOOLS && stack.quantity > 0)) return null;
  const profile = tools && toolCheckOptions(hero, {
    tool: "Thieves’ tools", ability: "dex", dc: task.dc!, reason: task.name, available: true,
  });
  return {
    modifier: profile ? profile.modifier : skillCheckModifier(hero, "sleightOfHand", actor),
    minimumFace: profile ? profile.minimumFace : reliableTalentMinimum(hero, "sleightOfHand"),
    mode: combatCheckMode(actor, "dex", checkHelpers(state, actor, { kind: "task", taskId: task.id }).length > 0,
      !!profile && profile.mode === "disadvantage", state),
  };
}

export function validEncounterTaskInspiration(state: CombatState, hero: Character, prompt: TaskPrompt) {
  const actor = currentCombatant(state);
  const task = actor && encounterTask(state, actor, prompt.taskId);
  const turn = state.turn;
  if (!task || !actor || task.dc === undefined || prompt.patientId || !turn ||
      (prompt.budget === "bonus" ? !turn.bonusActionUsed || !isThief(hero) :
        prompt.budget !== "action" || (turn.surgeAction ?? turn.action) !== "other")) return false;
  const profile = encounterTaskCheck(state, hero, actor, task);
  const { roll } = prompt;
  const face = Math.max(roll.natural, profile?.minimumFace ?? 1);
  return Boolean(profile && roll.mode === profile.mode && roll.modifier === profile.modifier &&
    (roll.effectiveFace ?? roll.natural) === face && roll.total === face + roll.modifier && validSaveFace(roll));
}

export function finishEncounterTask(state: CombatState, actor: Combatant, task: EncounterTask, fastHands: boolean, roll?: D20Result) {
  const check = roll && task.dc !== undefined ? resolveAbilityCheck(roll, task.dc) : undefined;
  const success = check?.success ?? true;
  const layout = state.layout!;
  const tools = task.kind === "lock" || task.kind === "trap";
  return {
    state: { ...consumeCheckHelp(state, actor, { kind: "task", taskId: task.id }), layout: { ...layout,
      tasks: layout.tasks?.map(entry => success && entry.id === task.id ? { ...entry, completed: true as const,
        ...(layout.mission?.taskIds.includes(entry.id) && {rescue:{actorId:actor.id,round:state.round}}) } : entry),
    } },
    name: tools ? "tool_check" : check ? "ability_check" : "encounter_task",
    input: { taskId: task.id, ...(tools ? { tool: "Thieves’ tools" } : check ? { skill: "sleightOfHand" } : {}) },
    result: { success, check },
    summary: `${actor.name}: ${ENCOUNTER_TASK_LABELS[task.kind]} — ${task.name} (${fastHands ? "Fast Hands · bonus action" : "action"}): ` +
      (check ? `${check.total} vs DC ${check.dc} — ${success ? "success" : "failure"}.` : "completed."),
  };
}
