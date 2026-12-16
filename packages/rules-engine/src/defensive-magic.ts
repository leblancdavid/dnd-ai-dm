import type { Ability, Character, Combatant, CombatState, DefensiveMagicUse } from "@dnd/shared";
import {
  auraOfProtectionBonus, canTakeCombatAction, canTargetCombatant,
  combatArmorClass, combatAttackMode, combatSavingThrow, combatSaveMode, combatTurn, currentCombatant, isCombatTarget,
  isConcentratingOn, resolveCombatDamage, spellRollModifier, spendCombatAction, spendWeaponAttack, useLegendaryResistance,
} from "./combat";
import { antimagicAt, encounterDistance, encounterEffectDistance, encounterSpeed, placeCombatant, solidBarrierBlocks, wallPanelMax, zoneDistance } from "./encounter-layout";
import { underwaterDisadvantage, weaponDistanceLimit } from "./encounter-layout";
import { monsterStats } from "./bestiary";
import { SRD_MONSTERS } from "./srd-monsters.generated";
import { attackHits, defaultRng, rollAttack, rollD20, type Rng } from "./dice";
import { hasHalflingLuck } from "./lineages";
import { controlAllows } from "./combat-control";
import { breakInvisibility, combatConditions, reconcileSpellConditions } from "./spell-conditions";
import { characterWeapon } from "./character";
import { loadDisadvantage } from "./load";
import { revealCombatant } from "./stealth";
import { SPELLS, spellAttackBonus, spellSaveDC } from "./spells";

export const defensiveCastConfirmation: Readonly<Partial<Record<string, string>>> = {
  warding_bond: "Both creatures are wearing platinum rings worth at least 50 gp each.",
  holy_aura: "The caster has a sacred reliquary worth at least 1,000 gp.",
  forcecage: "The caster has ruby dust worth 1,500 gp and the DM confirms the cage fits here.",
  wall_of_stone: "The DM confirms the wall will join and be supported by existing stone.",
};

export const banishableType = (actor: Combatant) =>
  ["celestial", "elemental", "fey", "fiend", "undead"].includes(creatureType(actor) ?? "");

export function creatureType(actor: Combatant) {
  const fallback = SRD_MONSTERS as Record<string, { creatureType?: string } | undefined>;
  return monsterStats(actor)?.creatureType ?? (actor.monsterKind ? fallback[actor.monsterKind]?.creatureType : undefined) ??
    (actor.kind === "pc" ? "humanoid" : undefined);
}

export function activeWard(state: CombatState, target: Combatant, spell: "warding_bond" | "sanctuary" | "holy_aura") {
  if (antimagicAt(state, target.zoneId)) return undefined;
  const effects = target.timedEffects?.filter((effect) => {
    if (effect.spell !== spell || effect.expiresRound <= state.round || target.withdrawn || !state.active) return false;
    const source = state.combatants.find(({ id }) => id === effect.sourceId);
    if (spell === "sanctuary") return Boolean(source);
    if (!source || source.withdrawn) return false;
    return spell === "holy_aura" ? isConcentratingOn(source, spell) && source.concentration?.id === effect.concentrationId :
      source.hp > 0 && (encounterDistance(state, source, target) ?? 0) <= 60;
  });
  // Tranquility and a cast Sanctuary overlap, but only one save is required.
  return spell === "sanctuary" ? effects?.sort((a, b) => (b.dc ?? 0) - (a.dc ?? 0))[0] : effects?.[0];
}

export function breakSanctuary(actor: Combatant): Combatant {
  return actor.timedEffects?.some(({ spell }) => spell === "sanctuary") ? {
    ...actor, timedEffects: actor.timedEffects.filter(({ spell }) => spell !== "sanctuary"),
  } : actor;
}

export function sanctuaryDefense(state: CombatState, attacker: Combatant, target: Combatant, rng: Rng = defaultRng,
  modifier?: number,
) {
  const ward = activeWard(state, target, "sanctuary");
  if (!ward?.dc || attacker.id === target.id) return;
  return combatSavingThrow(state, attacker, {
    ability: "wis", dc: ward.dc, modifier: (modifier ?? monsterStats(attacker)?.saves?.wis ?? 0) + auraOfProtectionBonus(state, attacker),
    mode: combatSaveMode(attacker, "wis", "spell"), rng, lucky: hasHalflingLuck(attacker.lineage),
  });
}

export function sphereAround(state: CombatState, actor: Combatant) {
  return state.active && !antimagicAt(state, actor.zoneId) && state.combatants.some((source) =>
    source.concentration?.targetId === actor.id && isConcentratingOn(source, "resilient_sphere"));
}

export function sphereRollZones(state: CombatState, actor: Combatant) {
  return state.layout?.zones.filter(({ id }) => state.layout?.paths.some(({ from, to, feet, difficult, climb, swim, fly, burrow }) =>
    !climb && !swim && !fly && !burrow && feet * (difficult ? 2 : 1) <= encounterSpeed(actor) / 2 &&
    ((from === actor.zoneId && to === id) || (to === actor.zoneId && from === id)) &&
    !solidBarrierBlocks(state, actor.zoneId!, id) && !lifeShellBlocks(state, actor, actor.zoneId!, id))) ?? [];
}

export function holyAuraFlare(state: CombatState, attacker: Combatant, target: Combatant, rng: Rng): Combatant {
  const ward = activeWard(state, target, "holy_aura");
  if (!ward?.dc || !["undead", "fiend"].includes(creatureType(attacker) ?? "") ||
    combatConditions(attacker).includes("blinded") || monsterStats(attacker)?.conditionImmunities?.includes("blinded")) return attacker;
  const save = combatSavingThrow(state, attacker, { ability: "con", dc: ward.dc, mode: combatSaveMode(attacker, "con", "spell"),
    modifier: (monsterStats(attacker)?.saves?.con ?? 0) + auraOfProtectionBonus(state, attacker), rng });
  const result = useLegendaryResistance(attacker, save);
  return result.success ? result.target : { ...result.target,
    timedEffects: [...(result.target.timedEffects ?? []), { spell: "holy_aura_blindness", sourceId: ward.sourceId,
      expiresRound: ward.expiresRound, concentrationId: ward.concentrationId }],
  };
}

export function resolveDefensiveMagicUse(
  state: CombatState, character: Character, use: DefensiveMagicUse,
  saveModifier: (target: Combatant, ability: Ability) => number, rng: Rng = defaultRng,
) {
  const fail = (error: string) => ({ ok: false as const, error });
  const source = currentCombatant(state);
  if (!state.active || source?.id !== character.id || !canTakeCombatAction(source) || !controlAllows(state, "action")) {
    return fail("Use the effect on the eligible creature's turn.");
  }
  const spent = use.kind === "attack-wall" ? spendWeaponAttack(combatTurn(state), character) : spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const finish = (next: CombatState, summary: string) =>
    ({ ok: true as const, state: reconcileSpellConditions({ ...next, turn: spent.turn }), summary });
  if (use.kind === "attack-wall") {
    const panel = wallPanelTargets(state, source, character).find(({ area, zone }) =>
      area.sourceId === use.sourceId && area.originId === use.originId && zone.id === use.zoneId);
    if (!panel) return fail("Choose an intact wall panel in weapon range.");
    const weapon = characterWeapon(character, source);
    const ice = panel.area.spell === "wall_of_ice";
    const attack = rollAttack({ attackBonus: weapon.attackBonus + spellRollModifier(state, source, rng), targetAc: ice ? 12 : 15,
      damage: weapon.damage, mode: combatAttackMode(source, null, false,
        weapon.heavyDisadvantage || underwaterDisadvantage(state, source, weapon) || loadDisadvantage(!source.wildShape && source.heavilyEncumbered, weapon.ability) ||
        panel.distance > (weapon.range ?? weapon.reach ?? 5) ||
        Boolean(weapon.closeDisadvantage && panel.distance <= 5), panel.distance, state),
      rng, lucky: hasHalflingLuck(source.lineage) });
    const damage = (attack.damage?.total ?? 0) * (ice && weapon.damageType === "fire" ? 2 : 1);
    const hp = Math.max(0, panel.hp - damage);
    return finish({ ...state,
      combatants: state.combatants.map((actor) => actor.id === source.id ? revealCombatant(breakInvisibility(breakSanctuary(actor))) : actor),
      spellAreas: state.spellAreas?.map((area) => area === panel.area && damage > 0
        ? { ...area, panelDamage: { ...area.panelDamage, [use.zoneId]: panel.maxHp - hp } } : area),
    }, `${source.name} attacks the ${ice ? "ice" : "stone"} panel at ${panel.zone.name}. ${!attack.hit ? "The attack misses."
      : hp > 0 ? `The panel takes ${damage} damage (${hp}/${panel.maxHp} HP).` : ice ?
        "The panel breaks, leaving frigid air." : "The panel breaks, opening the path."}`);
  }
  if (use.kind === "dismiss-bond") {
    if (!state.combatants.some((actor) => activeWard(state, actor, "warding_bond")?.sourceId === source.id)) {
      return fail("You have no active Warding Bond.");
    }
    return finish({ ...state, combatants: state.combatants.map((actor) => ({ ...actor,
      timedEffects: actor.timedEffects?.filter((effect) => effect.spell !== "warding_bond" || effect.sourceId !== source.id),
    })) }, `${source.name} dismisses Warding Bond.`);
  }
  if (use.kind === "roll-sphere") {
    const zone = sphereRollZones(state, source).find(({ id }) => id === use.zoneId);
    if (!sphereAround(state, source) || !zone || source.grapple || combatConditions(source).includes("restrained")) {
      return fail("Choose a walkable zone within half your speed while enclosed.");
    }
    return finish(placeCombatant(state, source, zone.id), `${source.name} rolls Resilient Sphere to ${zone.name}.`);
  }
  if (!isConcentratingOn(source, "dispel_evil_and_good")) return fail("You are not concentrating on Dispel Evil and Good.");
  const target = state.combatants.find(({ id }) => id === use.targetId);
  if (!target || !isCombatTarget(target) || !canTargetCombatant(state, source, target, SPELLS.dispel_magic) ||
    (encounterEffectDistance(state, source, target) ?? 0) > 5) return fail("Choose a creature you can touch.");
  const end = (affected: Combatant, summary: string, attack = false) => finish({ ...state, combatants: state.combatants.map((actor) => {
    const next = actor.id === target.id ? affected : actor;
    return actor.id === source.id ? { ...(attack ? breakSanctuary(next) : next), concentration: undefined } : next;
  }) }, summary);
  if (use.kind === "break-enchantment") {
    const effects = target.spellConditions?.filter((effect) => {
      const enchanter = state.combatants.find(({ id }) => id === effect.sourceId);
      return !enchanter || !banishableType(enchanter) ||
        !(["charmed", "frightened", "hypnotized", "possessed"].includes(effect.condition) || effect.spell === "hypnotic_pattern");
    });
    if (effects?.length === target.spellConditions?.length) return fail("Choose a creature with a tracked enchantment from an eligible outsider.");
    return end({ ...target, spellConditions: effects }, `${source.name} breaks the enchantment on ${target.name}.`);
  }
  if (!banishableType(target)) return fail("Choose a celestial, elemental, fey, fiend, or undead away from its home plane.");
  const bonus = spellAttackBonus(character, SPELLS.dispel_evil_and_good);
  const dc = spellSaveDC(character, SPELLS.dispel_evil_and_good);
  if (bonus === null || dc === null) return fail("The caster needs a spell attack bonus and save DC.");
  const ward = sanctuaryDefense(state, source, target, rng, saveModifier(source, "wis"));
  const rolled = !ward || ward.success ? rollD20(bonus + spellRollModifier(state, source, rng),
    combatAttackMode(source, target, false, false, encounterEffectDistance(state, source, target) ?? 5, state), rng) : null;
  if (!rolled || !attackHits(rolled, combatArmorClass(state, target, source))) {
    return end(target, `${source.name}'s dismissal attack fails against ${target.name}.`, true);
  }
  const save = combatSavingThrow(state, target, { ability: "cha", dc, modifier: saveModifier(target, "cha") + auraOfProtectionBonus(state, target),
    mode: combatSaveMode(target, "cha", "spell"), rng, lucky: hasHalflingLuck(target.lineage) });
  const result = useLegendaryResistance(target, save);
  return end(result.success ? result.target : { ...result.target, withdrawn: true, concentration: undefined },
    result.success ? `${target.name} resists dismissal.` : `${target.name} is sent to its home plane.`, true);
}

export function wallPanelTargets(state: CombatState, actor: Combatant, character: Character) {
  const layout = state.layout;
  if (!layout || !actor.zoneId || sphereAround(state, actor)) return [];
  const weapon = characterWeapon(character, actor);
  if (weapon.alwaysThrown) return [];
  const range = weaponDistanceLimit(state, actor, weapon);
  return (state.spellAreas ?? []).flatMap((area) => area.spell !== "wall_of_stone" && area.spell !== "wall_of_ice" ? [] : area.zoneIds.flatMap((id) => {
    const maxHp = wallPanelMax(area.spell);
    const hp = maxHp - (area.panelDamage?.[id] ?? 0);
    const zone = layout.zones.find((entry) => entry.id === id);
    if (hp <= 0 || !zone) return [];
    const open = { ...state, spellAreas: state.spellAreas?.map((entry) => entry === area
      ? { ...area, panelDamage: { ...area.panelDamage, [id]: maxHp } } : entry) };
    const distance = encounterEffectDistance(open, actor, { zoneId: id }) ?? Infinity;
    return distance <= range ? [{ area, zone, hp, maxHp, distance }] : [];
  }));
}

export function lifeShellCrossing(state: CombatState, sourceZone: string, from: string, to: string) {
  return state.layout && ((zoneDistance(state.layout, sourceZone, from, true) <= 10) !==
    (zoneDistance(state.layout, sourceZone, to, true) <= 10));
}

export function lifeShellBlocks(state: CombatState, actor: Combatant, from: string, to: string) {
  if (["construct", "undead"].includes(creatureType(actor) ?? "")) return false;
  return state.combatants.some((source) => source.id !== actor.id && source.zoneId && isConcentratingOn(source, "antilife_shell") &&
    lifeShellCrossing(state, source.zoneId, from, to));
}

export function globeBlocks(state: CombatState, sourceZone: string | undefined, targetZone: string | undefined, spellLevel: number) {
  return Boolean(sourceZone && targetZone && state.spellAreas?.some((area) => area.spell === "globe_of_invulnerability" &&
    area.expiresRound > state.round && spellLevel < area.slotLevel && area.zoneIds.includes(targetZone) && !area.zoneIds.includes(sourceZone)));
}

export function forcecageEscape(state: CombatState, actor: Combatant, destination: string | undefined, modifier: number, rng: Rng) {
  if (!actor.zoneId) return true;
  return (state.spellAreas ?? []).every((area) => area.spell !== "forcecage" || area.expiresRound <= state.round ||
    !area.zoneIds.includes(actor.zoneId!) || (destination !== undefined && area.zoneIds.includes(destination)) ||
    combatSavingThrow(state, actor, { ability: "cha", dc: area.dc ?? 10, modifier: modifier + auraOfProtectionBonus(state, actor),
      mode: combatSaveMode(actor, "cha", "spell"), rng, lucky: hasHalflingLuck(actor.lineage) }).success);
}

export function reconcileDefensiveMagic(state: CombatState, rng: Rng = defaultRng): CombatState {
  const damage = state.combatants.flatMap(({ bondDamage }) => bondDamage ?? []);
  let combatants = state.combatants;
  if (damage.length) {
    combatants = combatants.map((actor) => actor.bondDamage ? { ...actor, bondDamage: undefined } : actor);
    for (const { sourceId, amount } of damage) {
      const live = { ...state, combatants };
      combatants = combatants.map((actor) => actor.id === sourceId && !actor.withdrawn
        ? resolveCombatDamage(actor, amount, false, rng, undefined, live, false, undefined, true).target : actor);
    }
  }
  const ready = combatants === state.combatants ? state : { ...state, combatants };
  combatants = combatants.map((actor) => {
    const effects = actor.timedEffects?.filter((effect) => {
      if (effect.spell === "warding_bond" || effect.spell === "holy_aura") return activeWard(ready, actor, effect.spell) === effect;
      if (effect.spell !== "holy_aura_blindness") return true;
      return ready.combatants.some((source) => source.id === effect.sourceId && isConcentratingOn(source, "holy_aura") &&
        source.concentration?.id === effect.concentrationId);
    });
    return effects?.length === actor.timedEffects?.length ? actor : { ...actor, timedEffects: effects?.length ? effects : undefined };
  });
  return combatants.every((actor, index) => actor === state.combatants[index]) ? state : { ...state, combatants };
}
