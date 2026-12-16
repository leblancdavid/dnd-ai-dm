import { characterSupplies, type Character, type CombatState } from "@dnd/shared";
import { monsterStats } from "./bestiary";
import { channelDivinityRemaining, destroyUndeadThreshold } from "./class-features";
import { canTakeCombatAction, killCombatant, pendingCombatReaction, spendCombatAction, combatSaveMode, combatSavingThrow, combatTurn, currentCombatant, useLegendaryResistance } from "./combat";
import { defaultRng, type Rng } from "./dice";
import { antimagicAt, canSeeCombatant, encounterEffectDistance, isSilenced } from "./encounter-layout";
import { combatConditions } from "./spell-conditions";
import { spellSaveDC } from "./spells";
import { isDevotion } from "./martial";
import { throwableWeapon } from "./character";

export function resolveTurnUndead(state: CombatState, character: Character, rng: Rng = defaultRng) {
  return resolveTurning(state, character, false, rng);
}

export function resolveTurnUnholy(state: CombatState, character: Character, rng: Rng = defaultRng) {
  return resolveTurning(state, character, true, rng);
}

function spendChannelDivinity(character: Character) {
  const supplies = characterSupplies(character);
  return { ...character, supplies: {
    ...supplies, revision: supplies.revision + 1, channelDivinitySpent: (supplies.channelDivinitySpent ?? 0) + 1,
  } };
}

export function resolveSacredWeapon(state: CombatState, character: Character, offhand: boolean | null) {
  const source = currentCombatant(state);
  if (!source || source.id !== character.id || !isDevotion(character) || !canTakeCombatAction(source) ||
    source.wildShape || pendingCombatReaction(state)) return { ok: false as const, error: "Sacred Weapon is unavailable." };
  const dismiss = offhand === null;
  const gear = character.supplies?.equipment;
  if (dismiss ? !source.sacredWeapon : !channelDivinityRemaining(character) || antimagicAt(state, source.zoneId) ||
    (offhand ? !gear?.offhand || source.thrownOffhand : gear?.startingKit && !gear.weapon) ||
    (throwableWeapon(character, source, offhand)?.remaining ?? 1) < 1) {
    return { ok: false as const, error: "Choose a held weapon and an available Channel Divinity use." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const sacredWeapon = dismiss ? undefined : { offhand, expiresRound: state.round + 10 };
  return { ok: true as const, character: dismiss ? character : spendChannelDivinity(character),
    state: { ...state, turn: spent.turn, combatants: state.combatants.map(actor =>
      actor.id === source.id ? { ...actor, sacredWeapon } : actor) } };
}

function resolveTurning(state: CombatState, character: Character, unholy: boolean, rng: Rng) {
  if (pendingCombatReaction(state)) return { ok: false as const, error: "Finish the pending reaction first." };
  const source = currentCombatant(state);
  const dc = spellSaveDC(character);
  if (!source || source.id !== character.id || !canTakeCombatAction(source) || dc === null || !channelDivinityRemaining(character) ||
    (unholy ? !isDevotion(character) : character.className !== "cleric") || antimagicAt(state, source.zoneId)) {
    return { ok: false as const, error: unholy ? "Turn the Unholy requires an available Devotion Channel Divinity use."
      : "Turn Undead requires an active cleric with an available Channel Divinity use." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const threshold = unholy ? undefined : destroyUndeadThreshold(character.level);
  const defiant = state.combatants.filter((actor) => actor.hp > 0 && !actor.withdrawn && monsterStats(actor)?.turnDefiance);
  const affected = state.combatants.flatMap((target) => {
    const stats = monsterStats(target);
    if (target.hp <= 0 || target.withdrawn || !stats || (stats.creatureType !== "undead" && !(unholy && stats.creatureType === "fiend")) ||
      combatConditions(target).includes("banished") || target.conditions.includes("blink ethereal") || antimagicAt(state, target.zoneId) ||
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
  return {
    ok: true as const,
    character: spendChannelDivinity(character),
    state: { ...state, turn: spent.turn, combatants: state.combatants.map((actor) => byId.get(actor.id) ?? actor) },
    dc, targets: affected.map(({ result }) => result),
  };
}
