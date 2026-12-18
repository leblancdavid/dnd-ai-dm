import { characterSupplies, type Character, type Combatant, type CombatState } from "@dnd/shared";
import { canTakeCombatAction, combatTurn, currentCombatant, pendingCombatReaction, spendCombatAction } from "./combat";
import { creatureType, sphereAround } from "./defensive-magic";
import { abilityModifier } from "./dice";
import { antimagicAt, encounterEffectDistance } from "./encounter-layout";
import { isDevotion } from "./martial";
import { combatConditions } from "./spell-conditions";

export function divineSenseUses(hero: Pick<Character, "className" | "abilities">) {
  return hero.className === "paladin" ? Math.max(0, 1 + abilityModifier(hero.abilities.cha)) : 0;
}

export function divineSenseRemaining(hero: Character) {
  return Math.max(0, divineSenseUses(hero) - (hero.supplies?.divineSenseSpent ?? 0));
}

export function activatePaladinAura(state: CombatState, hero: Character, kind: "divine-sense" | "holy-nimbus") {
  const source = currentCombatant(state);
  const sense = kind === "divine-sense";
  const supplies = characterSupplies(hero);
  if (!source || source.id !== hero.id || !canTakeCombatAction(source) || source.wildShape || pendingCombatReaction(state) ||
    (sense ? !divineSenseRemaining(hero) : !isDevotion(hero, 20) || supplies.holyNimbusSpent || antimagicAt(state, source.zoneId))) {
    return { ok: false as const, error: `${sense ? "Divine Sense" : "Holy Nimbus"} is unavailable.` };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const effect = sense ? { divineSenseEndsRound: state.round + 1 } : { holyNimbusExpiresRound: state.round + 10 };
  return {
    ok: true as const,
    character: { ...hero, supplies: { ...supplies, revision: supplies.revision + 1,
      ...(sense ? { divineSenseSpent: (supplies.divineSenseSpent ?? 0) + 1 } : { holyNimbusSpent: true as const }) } },
    state: { ...state, turn: spent.turn, combatants: state.combatants.map(actor => actor.id === hero.id ? { ...actor, ...effect } : actor) },
  };
}

function onPlane(actor: Combatant) {
  return !actor.withdrawn && !actor.conditions.includes("blink ethereal") && !combatConditions(actor).includes("banished");
}

export function divineSenseReadings(state: CombatState, heroId?: string | null): CombatState["divineSenseReadings"] {
  const source = state.combatants.find(actor => actor.id === heroId);
  if (!state.active || !source?.divineSenseEndsRound || source.divineSenseEndsRound < state.round ||
    !onPlane(source) || !source.hp || combatConditions(source).includes("unconscious")) return;
  const readings: NonNullable<CombatState["divineSenseReadings"]> = [];
  if (sphereAround(state, source)) return readings;
  for (const actor of state.combatants) {
     if (actor.id === heroId || !actor.hp || actor.possession || !onPlane(actor) || sphereAround(state, actor) ||
      (encounterEffectDistance(state, source, actor) ?? 0) > 60) continue;
    const type = creatureType(actor);
    if (type === "celestial" || type === "fiend" || type === "undead") readings.push({ type, zoneId: actor.zoneId });
  }
  for (const site of state.layout?.divineSenseSites ?? []) {
    if ((encounterEffectDistance(state, source, site) ?? Infinity) <= 60) readings.push(site);
  }
  // Do not leak the order of hidden creatures in initiative.
  return readings.sort((a, b) => (a.zoneId ?? "").localeCompare(b.zoneId ?? "") || a.type.localeCompare(b.type));
}

export function nimbusSpellAdvantage(target: Combatant | null, caster?: Combatant) {
  if (!target?.holyNimbusExpiresRound || target.antimagicSuppressed || !caster) return false;
  const type = creatureType(caster);
  return type === "fiend" || type === "undead";
}
