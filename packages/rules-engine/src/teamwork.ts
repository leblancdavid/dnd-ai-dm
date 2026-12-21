import {
  characterSupplies, COMMON_HEALING_POTION_ID, HEALERS_KIT, MAX_ITEM_QUANTITY, THIEVES_TOOLS, TRACKED_ITEMS,
  type Character, type CheckHelp, type CombatActionInput, type Combatant, type CombatState,
} from "@dnd/shared";
import {
  canTakeCombatAction, combatTurn, currentCombatant, isCombatTarget, moveCombatant,
  opportunityAttackers, spendCombatAction, stabilizationTargets,
} from "./combat";
import { encounterDestinations, encounterEffectDistance, mountedSteed, placeCombatant } from "./encounter-layout";
import { carriedLoad, encumbrancePenalty } from "./load";
import { walkingSpeedFor } from "./lineages";
import { characterTraining } from "./skills";
import { combatConditions } from "./spell-conditions";
import { updateHiding } from "./stealth";

type TeamAction = Extract<CombatActionInput, { kind: "help-check" | "pass-supply" | "carry-ally" }>;
const fail = (error: string) => ({ ok: false as const, error });

export function nearbyTeammates(state: CombatState, actor: Combatant) {
  return state.combatants.filter(c => c.id !== actor.id && c.kind === "pc" && isCombatTarget(c) &&
    !c.possessedBy && (encounterEffectDistance(state, actor, c) ?? 0) <= 5);
}

function sameCheck(a: CheckHelp, b: CheckHelp) {
  if (a.kind === "medicine") return b.kind === "medicine" && a.patientId === b.patientId;
  if (a.kind === "task") return b.kind === "task" && a.taskId === b.taskId;
  return b.kind === "search";
}

export function checkHelpers(state: CombatState, recipient: Combatant, check: CheckHelp) {
  return state.combatants.filter(c => c.checkHelp?.targetId === recipient.id && sameCheck(c.checkHelp.check, check));
}

export function consumeCheckHelp(state: CombatState, recipient: Combatant, check: CheckHelp) {
  const helpers = checkHelpers(state, recipient, check);
  return helpers.length ? { ...state, combatants: state.combatants.map(c =>
    helpers.includes(c) ? { ...c, checkHelp: undefined } : c) } : state;
}

export function teamworkChecks(state: CombatState, actor: Combatant, hero: Character, ally: Combatant) {
  const options: { name: string; check: CheckHelp }[] = [];
  if (!ally.hp || !nearbyTeammates(state, actor).includes(ally)) return options;
  options.push({ name: "Search (Perception)", check: { kind: "search" } });
  const patients = stabilizationTargets(state, actor);
  for (const patient of stabilizationTargets(state, ally)) {
    if (patients.includes(patient)) options.push({ name: `Stabilize ${patient.name} (Medicine)`,
      check: { kind: "medicine", patientId: patient.id } });
  }
  for (const task of state.layout?.tasks ?? []) {
    // The player snapshot intentionally omits DCs. Task kind identifies checks.
    if (actor.wildShape || ally.wildShape || task.completed || task.kind === "use-object" ||
        task.zoneId !== actor.zoneId || task.zoneId !== ally.zoneId) continue;
    if ((task.kind === "lock" || task.kind === "trap") &&
        (!characterTraining(hero).tools.includes("Thieves’ tools") ||
         !hero.supplies?.inventory?.some(stack => stack.item === THIEVES_TOOLS))) continue;
    options.push({ name: task.name, check: { kind: "task", taskId: task.id } });
  }
  return options;
}

export function transferableSupplies(hero: Character) {
  const supplies = characterSupplies(hero);
  const items = (supplies.inventory ?? []).map(stack => ({
    key: stack.item, name: TRACKED_ITEMS.get(stack.item)!.name, quantity: stack.quantity,
  }));
  if (supplies.healingPotions) items.unshift({ key: COMMON_HEALING_POTION_ID, name: "Healing potion", quantity: supplies.healingPotions });
  return items;
}

function transferOne(giver: Character, recipient: Character, item: string) {
  const from = characterSupplies(giver), to = characterSupplies(recipient);
  const source = from.inventory?.find(s => s.item === item);
  const dest = to.inventory?.find(s => s.item === item);
  const common = item === COMMON_HEALING_POTION_ID;
  if (common ? !from.healingPotions || to.healingPotions >= 99 : !source || dest?.quantity === MAX_ITEM_QUANTITY) return;
  // One stack can track only one opened kit. Pass an unopened one first.
  const spent = source?.quantity === 1 ? source.kitUsesSpent : undefined;
  if (item === HEALERS_KIT && spent && dest?.kitUsesSpent) return;
  const adjust = (hero: Character, delta: 1 | -1) => {
    const supplies = characterSupplies(hero);
    const inventory = (supplies.inventory ?? []).filter(s => s.item !== item);
    const previous = delta === 1 ? dest : source;
    const quantity = (previous?.quantity ?? 0) + delta;
    if (!common && quantity) inventory.push({ item, quantity, kitUsesSpent: previous?.kitUsesSpent ?? spent });
    return { ...hero, supplies: { ...supplies, revision: supplies.revision + 1,
      ...(common ? { healingPotions: supplies.healingPotions + delta } : { inventory }) } };
  };
  const updated = adjust(recipient, 1);
  const load = carriedLoad(updated);
  if (load.weight > load.capacity || encumbrancePenalty(updated) > encumbrancePenalty(recipient)) return;
  return [adjust(giver, -1), updated];
}

// Drag a downed ally one ground path. Never bypass a reaction or an entry hazard.
export function rescuePaths(state: CombatState, actor: Combatant, ally: Combatant) {
  if (!state.layout || !actor.zoneId || actor.zoneId !== ally.zoneId || ally.hp !== 0 ||
      !nearbyTeammates(state, actor).includes(ally) || actor.wildShape || actor.grapple || ally.grapple ||
      mountedSteed(state, actor) || mountedSteed(state, ally) ||
      state.combatants.some(c => [actor.id, ally.id].includes(c.grapple?.sourceId ?? "") ||
        [actor.id, ally.id].includes(c.bloodDrain?.targetId ?? "")) ||
      combatConditions(ally, state).some(c => ["restrained", "petrified", "suspended"].includes(c))) return [];
  const accessible = encounterDestinations(state, ally, false, true);
  return encounterDestinations(state, actor).flatMap(path => {
    if (path.jumping || path.climb || path.swim || path.flying || path.burrow ||
        !accessible.some(p => p.zoneId === path.zoneId) ||
        state.spellAreas?.some(a => a.zoneIds.includes(path.zoneId) || a.zoneIds.includes(actor.zoneId!))) return [];
    const cost = path.moveCost * 2;
    const reason = cost > path.movement ? "Not enough movement" :
      opportunityAttackers(state, actor, path.zoneId).length ? "Disengage first" : undefined;
    return [{ name: path.name, zoneId: path.zoneId, cost, reason }];
  });
}

export function resolveTeamwork(state: CombatState, hero: Character, recipient: Character, input: TeamAction):
  { ok: true; state: CombatState; summary: string; updated?: Character[] } | ReturnType<typeof fail> {
  const actor = currentCombatant(state);
  const turn = combatTurn(state);
  if (!state.active || !actor || actor.id !== hero.id || !canTakeCombatAction(actor) || state.timeStop ||
      turn.id !== input.turnId || turn.pendingAttack || state.pendingReaction || state.pendingShield) return fail("You cannot do that now.");
  const ally = nearbyTeammates(state, actor).find(c => c.id === input.targetId && c.id === recipient.id);
  if (!ally) return fail("Choose another hero within 5 feet.");
  if (input.kind === "carry-ally") {
    const path = rescuePaths(state, actor, ally).find(p => p.zoneId === input.zoneId);
    if (!path || input.expectedMovementSpent !== (turn.movementSpent ?? 0)) return fail("Choose an available rescue path.");
    if (path.reason) return fail(path.reason);
    const move = moveCombatant(state, actor, path.zoneId);
    if (!move.ok) return move;
    return { ok: true, state: { ...updateHiding(placeCombatant(move.state, ally, path.zoneId)),
      turn: { ...combatTurn(move.state), movementSpent: (turn.movementSpent ?? 0) + path.cost, jumpRunUp: undefined } },
      summary: `${actor.name} carries ${ally.name} to ${path.name}, spending ${path.cost} feet of movement.` };
  }
  if (!ally.hp || combatConditions(ally, state).includes("unconscious")) return fail("Choose a conscious teammate.");
  if (input.kind === "help-check") {
    const option = teamworkChecks(state, actor, hero, ally).find(o => sameCheck(o.check, input.check));
    if (!option || actor.checkHelp || checkHelpers(state, ally, input.check).length) return fail("That check cannot receive Help now.");
    const spent = spendCombatAction(turn);
    if (!spent.ok) return fail(spent.error);
    return { ok: true, state: { ...state, turn: spent.turn, combatants: state.combatants.map(c =>
      c.id === actor.id ? { ...c, checkHelp: { targetId: ally.id, check: input.check } } : c) },
      summary: `${actor.name} helps ${ally.name} with ${option.name}. The next matching check has advantage before ${actor.name}’s next turn.` };
  }
  const item = transferableSupplies(hero).find(i => i.key === input.item);
  if (!item || actor.wildShape || ally.wildShape || input.revision !== characterSupplies(hero).revision)
    return fail("Choose an available supply in your current form.");
  const spent = turn.objectInteractionUsed ? spendCombatAction(turn) : { ok: true as const, turn };
  if (!spent.ok) return fail(spent.error);
  const updated = transferOne(hero, recipient, item.key);
  if (!updated) return fail("Check encumbrance, carrying capacity, item limits and partially used kits.");
  return { ok: true, updated, state: { ...state, turn: { ...spent.turn, objectInteractionUsed: true },
    combatants: state.combatants.map(c => {
      const changed = updated.find(h => h.id === c.id);
      return changed ? { ...c, speed: walkingSpeedFor(changed), heavilyEncumbered: encumbrancePenalty(changed) === 20 || undefined } : c;
    }) }, summary: `${actor.name} hands ${ally.name} one ${item.name}.` };
}
