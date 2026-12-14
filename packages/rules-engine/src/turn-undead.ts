import { characterSupplies, type Character, type CombatState } from "@dnd/shared";
import { monsterStats } from "./bestiary";
import { channelDivinityRemaining, destroyUndeadThreshold } from "./class-features";
import { canTakeCombatAction, killCombatant, pendingCombatReaction, spendCombatAction, combatSaveMode, combatSavingThrow, combatTurn, currentCombatant, useLegendaryResistance } from "./combat";
import { defaultRng, type Rng } from "./dice";
import { canSeeCombatant, encounterEffectDistance, isSilenced } from "./encounter-layout";
import { combatConditions } from "./spell-conditions";
import { spellSaveDC } from "./spells";

export function resolveTurnUndead(state: CombatState, character: Character, rng: Rng = defaultRng) {
  if (pendingCombatReaction(state)) return { ok: false as const, error: "Finish the pending reaction first." };
  const source = currentCombatant(state);
  const dc = spellSaveDC(character);
  if (!source || source.id !== character.id || !canTakeCombatAction(source) || dc === null || !channelDivinityRemaining(character)) {
    return { ok: false as const, error: "Turn Undead requires an active cleric with an available Channel Divinity use." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const threshold = destroyUndeadThreshold(character.level);
  const defiant = state.combatants.filter((actor) => actor.hp > 0 && !actor.withdrawn && monsterStats(actor)?.turnDefiance);
  const affected = state.combatants.flatMap((target) => {
    const stats = monsterStats(target);
    if (target.hp <= 0 || target.withdrawn || stats?.creatureType !== "undead" ||
      (encounterEffectDistance(state, source, target) ?? 0) > 30 ||
       ((combatConditions(target).includes("deafened") || isSilenced(state, target) || isSilenced(state, source)) &&
         !canSeeCombatant(state, target, source))) return [];
    const turnDefiance = stats.turnDefiance || (stats.key === "ghoul" && defiant.some((ghast) =>
      (encounterEffectDistance(state, ghast, target) ?? 0) <= 30));
    const mode = turnDefiance || stats.turnResistance ? "advantage" : combatSaveMode(target, "wis", "spell");
    const checked = useLegendaryResistance(target, combatSavingThrow(state, target, { modifier: stats.saves?.wis ?? 0, dc, mode, rng }));
    const destroy = !checked.success && threshold !== undefined && stats.xp <= threshold.xp;
    const warded = destroy && target.deathWardExpiresRound !== undefined;
    const destroyed = destroy && !warded;
    const actor = checked.success ? checked.target : destroyed ? killCombatant(target) : {
      ...target,
      ...(warded && { deathWardExpiresRound: undefined }),
      turnedUndead: { sourceId: source.id, expiresRound: state.round + 10 },
    };
    return [{ actor, result: { targetId: target.id, name: target.name, save: checked.save, success: checked.success,
      destroyed, warded, legendaryResistance: checked.legendaryResistance } }];
  });
  const byId = new Map(affected.map(({ actor }) => [actor.id, actor]));
  const supplies = characterSupplies(character);
  return {
    ok: true as const,
    character: { ...character, supplies: {
      ...supplies, revision: supplies.revision + 1, channelDivinitySpent: (supplies.channelDivinitySpent ?? 0) + 1,
    } },
    state: { ...state, turn: spent.turn, combatants: state.combatants.map((actor) => byId.get(actor.id) ?? actor) },
    dc, targets: affected.map(({ result }) => result),
  };
}
