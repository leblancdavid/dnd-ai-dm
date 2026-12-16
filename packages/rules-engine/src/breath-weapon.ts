import { characterSupplies, type Ability, type Character, type Combatant, type CombatState } from "@dnd/shared";
import { monsterStats } from "./bestiary";
import {
  auraOfProtectionBonus, automaticallyFailsCombatSave, canTargetCombatant, combatSavingThrow, combatTurn, damageForSavingThrow, damageSaveMode,
  isCombatTarget, resolveCombatDamage, spendCombatAction, useLegendaryResistance,
} from "./combat";
import { abilityModifier, defaultRng, rollDice, type Rng } from "./dice";
import { directionalAreaChoices, directionalAreaZoneIds, encounterCoverBonus } from "./encounter-layout";
import { draconicAncestry, hasHalflingLuck } from "./lineages";
import { revealCombatant } from "./stealth";
import { breakSanctuary } from "./defensive-magic";

type BreathAim = { zoneId: string } | { targetId: string };

export function breathWeaponDice(level: number): number {
  return 2 + [6, 11, 16].filter((threshold) => level >= threshold).length;
}

export function breathWeaponOptions(state: CombatState, actor: Combatant):
  { id: string; name: string; aim: BreathAim; zones: string[] }[] {
  const ancestry = draconicAncestry(actor.lineage);
  if (!ancestry || actor.wildShape) return [];
  const { layout } = state;
  const origin = actor.zoneId;
  if (layout && origin) {
    const area = { shape: ancestry.shape, length: ancestry.shape === "cone" ? 15 : 30 } as const;
    return directionalAreaChoices(layout, origin, area).map(({ id, name }) => ({
      id, name, aim: { zoneId: id }, zones: directionalAreaZoneIds(layout, origin, id, area),
    }));
  }
  if (state.layout) return [];
  return state.combatants.filter((target) => target.kind !== actor.kind && isCombatTarget(target) &&
    canTargetCombatant(state, actor, target)).map(({ id, name }) => ({ id, name, aim: { targetId: id }, zones: [] }));
}

export function resolveBreathWeapon(
  state: CombatState, actor: Combatant, character: Character, aim: BreathAim,
  heroSave: (target: Combatant, ability: Ability) => number, rng: Rng = defaultRng,
) {
  const ancestry = draconicAncestry(character.lineage);
  const supplies = characterSupplies(character);
  if (!ancestry || actor.wildShape || supplies.breathWeaponSpent) {
    return { ok: false as const, error: "Breath Weapon is unavailable until you finish a short or long rest." };
  }
  const chosen = breathWeaponOptions(state, actor).find((option) =>
    "zoneId" in aim ? "zoneId" in option.aim && option.id === aim.zoneId : "targetId" in option.aim && option.id === aim.targetId);
  const targets = chosen && state.combatants.filter((target) => target.id !== actor.id && isCombatTarget(target) &&
    ("targetId" in aim ? target.id === aim.targetId : target.zoneId && chosen.zones.includes(target.zoneId)));
  if (!targets?.length) return { ok: false as const, error: "Choose a direction or target within your breath's reach." };
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;

  const dc = 8 + character.proficiencyBonus + abilityModifier(character.abilities.con);
  const damageRoll = rollDice(breathWeaponDice(character.level), 6, 0, rng);
  const updates = new Map<string, Combatant>([[actor.id, revealCombatant(actor)]]);
  const affected = targets.map((target) => {
    const ability = ancestry.save;
    const modifier = target.kind === "pc" ? heroSave(target, ability) : monsterStats(target)?.saves?.[ability] ?? 0;
    const cover = ability === "dex" ? encounterCoverBonus(state, actor, target) : 0;
    const rolled = automaticallyFailsCombatSave(target, ability) ? null : combatSavingThrow(state, target, {
      modifier: modifier + cover + auraOfProtectionBonus(state, target), dc,
      mode: damageSaveMode(target, ability, ancestry.damageType, false, false, undefined, state),
      rng, lucky: hasHalflingLuck(target.lineage),
    });
    const resisted = useLegendaryResistance(target, rolled,
      !monsterStats(target)?.damageImmunities?.includes(ancestry.damageType));
    const amount = damageForSavingThrow(target, ability, damageRoll.total, resisted.success, true);
    const aftermath = resolveCombatDamage(resisted.target, amount, false, rng, ancestry.damageType, state);
    updates.set(target.id, aftermath.target);
    const { target: wounded, ...effects } = aftermath;
    return { targetId: target.id, name: target.name, hp: wounded.hp, save: resisted.save, ...effects,
      ...(resisted.legendaryResistance && { legendaryResistance: true }) };
  });
  if (affected.some(({ damage }) => damage > 0)) updates.set(actor.id, breakSanctuary(updates.get(actor.id)!));
  return {
    ok: true as const, state: { ...state, turn: spent.turn, combatants: state.combatants.map((target) => updates.get(target.id) ?? target) },
    character: { ...character, supplies: { ...supplies, revision: supplies.revision + 1, breathWeaponSpent: true as const } },
    damageRoll, damageType: ancestry.damageType, dc, affected,
  };
}
