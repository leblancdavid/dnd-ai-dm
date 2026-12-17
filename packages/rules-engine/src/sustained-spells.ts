import type { Ability, Character, Combatant, CombatConcentration, CombatState, SpellArea, SustainedSpellInput, SustainedSpellKey } from "@dnd/shared";
import { characterSupplies, SUSTAINED_CONCENTRATION_KEYS } from "@dnd/shared";
import {
  applySpellCondition, auraOfProtectionBonus, canTakeCombatAction, clearMockery, combatArmorClass,
  combatAttackMode, combatSavingThrow, combatSaveMode, combatTurn, conditionCriticalOnHit, consumeAttackAdvantages, consumeTrueStrike,
  currentCombatant, heal, isCombatTarget, pendingCombatReaction, protectedFromCreature, randomId, resolveCombatDamage, resolveSpellBurst, spellAreaOrigins,
  spellAreaZoneIds, spellRollModifier, spendBonusAction, spendCombatAction, updateGrapples, useLegendaryResistance,
} from "./combat";
import { applyAreaHazards, type HeroAreaSave } from "./battlefield-hazards";
import { canSeeCombatant, encounterCoverBonus, encounterEffectDistance, isSilenced, zoneDistance } from "./encounter-layout";
import { attackHits, defaultRng, rollAttackDamage, rollD20, type Rng } from "./dice";
import { monsterStats } from "./bestiary";
import { hasFeyAncestry, hasHalflingLuck } from "./lineages";
import { breakInvisibility, hasFearImmunity, hasTimedCombatEffect, reconcileSpellConditions } from "./spell-conditions";
import {
  canCastInForm, characterSpells, hasVerbalComponent, maxSpellLevelFor, mysticArcanumStatus, SPELLS, spellAttackBonus, spellDamageExpression,
  spellDamageRoll, spellSaveDC, spendMysticArcanum, spendSpellSlot,
} from "./spells";
import { revealCombatant } from "./stealth";
import { canUseMetamagic, METAMAGIC } from "./sorcery";

type ConcentratingKey = (typeof SUSTAINED_CONCENTRATION_KEYS)[number];
const controlled = new Set<string>(SUSTAINED_CONCENTRATION_KEYS);
const fieldSpells = new Set<SustainedSpellKey>(["arcane_sword", "flaming_sphere", "call_lightning", "sunbeam", "gust_of_wind"]);
const bonusUse = new Set<SustainedSpellKey>(["arcane_sword", "heat_metal", "flaming_sphere", "gust_of_wind"]);
const aimed = new Set<SustainedSpellKey>(["vampiric_touch", "eyebite", "heat_metal"]);
const fail = (error: string) => ({ ok: false as const, error });
const replace = (state: CombatState, updated: Combatant) => ({
  ...state, combatants: state.combatants.map((actor) => actor.id === updated.id ? updated : actor),
});

export function isSustainedConcentration(key: string): key is ConcentratingKey {
  return controlled.has(key);
}

export function sustainedSpellNeedsZone(spell: SustainedSpellKey): boolean {
  return fieldSpells.has(spell);
}

export function sustainedSpellNeedsTarget(spell: SustainedSpellKey, step: SustainedSpellInput["step"]): boolean {
  return (step === "cast" && aimed.has(spell)) || (step === "use" && ["vampiric_touch", "flame_blade", "eyebite"].includes(spell));
}

export function activeSustainedSpell(state: CombatState, actor: Combatant) {
  const concentration = actor.concentration;
  return concentration?.sustained && concentration.expiresRound > state.round && isSustainedConcentration(concentration.spell)
    ? concentration : undefined;
}

export function sustainedBudget(state: CombatState, input: Pick<SustainedSpellInput, "spell" | "step">) {
  const turn = combatTurn(state);
  if (input.step === "release-blade") return { ok: true as const, turn };
  if (input.step === "cast") return spendCombatAction(turn, SPELLS[input.spell]);
  return input.step === "evoke-blade" || (input.step === "use" && bonusUse.has(input.spell))
    ? spendBonusAction(turn) : spendCombatAction(turn);
}

function seeZone(state: CombatState, actor: Combatant, zoneId: string) {
  return zoneId === actor.zoneId || canSeeCombatant(state, actor, {
    ...actor, id: "spell-point", zoneId, conditions: [], spellConditions: undefined, hiding: undefined,
  }, false);
}

export function sustainedZones(state: CombatState, actor: Combatant, spell: SustainedSpellKey, step: SustainedSpellInput["step"]) {
  const { layout } = state;
  if (!layout || !actor.zoneId || !fieldSpells.has(spell) || (step !== "cast" && step !== "use")) return [];
  const focus = activeSustainedSpell(state, actor)?.sustained?.zoneId;
  if (spell === "arcane_sword" || spell === "flaming_sphere") {
    const origin = step === "cast" ? actor.zoneId : focus;
    if (!origin) return [];
    const limit = step === "cast" ? 60 : spell === "arcane_sword" ? 20 : 30;
    return layout.zones.filter(({ id }) => zoneDistance(layout, origin, id, true) <= limit &&
      (spell === "flaming_sphere" && step === "use" || seeZone(state, actor, id)) &&
      !(spell === "flaming_sphere" && step === "cast" && state.combatants.some((target) => target.zoneId === id && isCombatTarget(target))));
  }
  const zones = spellAreaOrigins(state, actor, SPELLS[spell]);
  if (spell !== "call_lightning") return zones;
  const cloud = step === "cast" ? actor.zoneId : focus;
  return cloud ? zones.filter(({ id }) => zoneDistance(layout, cloud, id) <= 60) : [];
}

export function sustainedTargets(state: CombatState, actor: Combatant, spell: SustainedSpellKey, step: SustainedSpellInput["step"], zoneId?: string) {
  if (!(step === "cast" && (aimed.has(spell) || spell === "arcane_sword")) && !(step === "use" && [
    "flame_blade", "vampiric_touch", "arcane_sword", "eyebite", "flaming_sphere",
  ].includes(spell))) return [];
  if ((spell === "arcane_sword" || spell === "flaming_sphere") && !zoneId) return [];
  const from = spell === "arcane_sword" || spell === "flaming_sphere" ? { ...actor, zoneId } : actor;
  const limit = spell === "eyebite" || spell === "heat_metal" ? 60 : 5;
  const resisted = step === "use" && spell === "eyebite" ? activeSustainedSpell(state, actor)?.sustained?.resistedIds : undefined;
  return state.combatants.filter((target) => target.id !== actor.id && isCombatTarget(target) &&
    (encounterEffectDistance(state, from, target) ?? 0) <= limit &&
    (!["eyebite", "heat_metal"].includes(spell) || canSeeCombatant(state, actor, target)) &&
    !resisted?.includes(target.id) &&
    !(spell === "eyebite" && step === "use" && target.spellConditions?.some((effect) => effect.concentrationId === actor.concentration?.id)));
}

function strike(state: CombatState, caster: Character, actor: Combatant, target: Combatant, key: "flame_blade" | "vampiric_touch" | "arcane_sword",
  slot: number, zoneId: string | undefined, rng: Rng,
) {
  const spell = SPELLS[key];
  const roll = rollD20((spellAttackBonus(caster, spell) ?? 0) + spellRollModifier(state, actor, rng),
    combatAttackMode(actor, target, false, false, 5, state), rng, undefined, hasHalflingLuck(caster.lineage));
  const rangedOrigin = key === "arcane_sword";
  const ac = rangedOrigin ? combatArmorClass(state, target) + encounterCoverBonus(state, { ...actor, zoneId }, target)
    : combatArmorClass(state, target, actor);
  const landed = attackHits(roll, ac);
  const critical = landed && (roll.natural === 20 || conditionCriticalOnHit(target, 5));
  const attacker = clearMockery(consumeTrueStrike(state, revealCombatant(breakInvisibility(actor)), target));
  const defender = consumeAttackAdvantages(state, actor, target);
  state = replace(replace(state, attacker), defender);
  const attack = { attack: roll, targetAc: ac, hit: landed, critical: Boolean(critical), criticalMiss: roll.natural === 1 };
  if (!landed) return { state, detail: { attack, targetId: target.id }, log: `Misses ${target.name}.` };
  const expression = key === "flame_blade" ? `${3 + Math.floor((slot - 2) / 2)}d6` : spellDamageExpression(spell, caster.level, slot)!;
  const damage = rollAttackDamage(expression, Boolean(critical), rng);
  const impact = resolveCombatDamage(defender, damage.total, Boolean(critical), rng, spell.damageType, state);
  state = replace(state, impact.target);
  const restored = key === "vampiric_touch" ? heal(attacker, Math.floor(impact.damage / 2)) : attacker;
  const healed = restored.hp - attacker.hp;
  return { state: replace(state, restored), detail: { attack, damageRoll: damage, appliedDamage: impact.damage, damageType: spell.damageType,
    healed, targetId: target.id },
    log: `${target.name} takes ${impact.damage} ${spell.damageType} damage.${healed ? ` ${caster.name} regains ${healed} HP.` : ""}` };
}

function testSave(state: CombatState, target: Combatant, ability: Ability, modifier: number, dc: number, rng: Rng, condition?: string) {
  return useLegendaryResistance(target, combatSavingThrow(state, target, {
    ability, dc, modifier: modifier + auraOfProtectionBonus(state, target), rng,
    mode: combatSaveMode(target, ability, "spell", false, condition), lucky: hasHalflingLuck(target.lineage),
  }));
}

export function resolveSustainedSpell(state: CombatState, caster: Character, input: SustainedSpellInput,
  modifierFor: HeroAreaSave, rng: Rng = defaultRng,
) {
  const actor = currentCombatant(state);
  if (!state.active || actor?.id !== caster.id || caster.supplies?.contactMadness || !canTakeCombatAction(actor) ||
    pendingCombatReaction(state) || state.turn?.pendingAttack) {
    return fail("The caster cannot act right now.");
  }
  const { spell: key, step } = input;
  const casting = step === "cast";
  const baseSpell = SPELLS[key];
  const modifiedSpell = casting && input.metamagic ? canUseMetamagic(caster, baseSpell, input.metamagic) : undefined;
  if (input.metamagic && (key !== "gust_of_wind" || !modifiedSpell)) return fail("Extended Spell requires an eligible Gust of Wind cast.");
  const spell = modifiedSpell ?? baseSpell;
  const active = activeSustainedSpell(state, actor);
  const blink = hasTimedCombatEffect(actor, "blink");
  if ((casting && (!characterSpells(caster).some((candidate) => candidate.key === key) || actor.rage || !canCastInForm(caster, actor.wildShape, spell) ||
    (hasVerbalComponent(spell, caster) && isSilenced(state, actor)))) ||
    (!casting && (key === "blink" ? !blink || step !== "dismiss" : active?.spell !== key || step === "dismiss"))) {
    return fail("Choose an available spell to cast or an active spell to use.");
  }
  if ((step === "release-blade" || step === "evoke-blade") && (key !== "flame_blade" ||
    Boolean(active?.sustained?.bladeReleased) === (step === "release-blade"))) return fail("The blade is already in the requested state.");
  if (step === "use" && key === "flame_blade" && active?.sustained?.bladeReleased) return fail("Evoke the blade before making an attack.");
  if (!casting && (input.slotLevel !== undefined || (key === "heat_metal" && active?.sustained?.initialTurnId === combatTurn(state).id))) {
    return fail("Reuse needs no slot and Heat Metal can only be repeated on a later turn.");
  }
  if (casting && ((key === "heat_metal" && !input.metal) || (key === "call_lightning" && !input.skyConfirmed)
    || (key === "arcane_sword" && !input.componentConfirmed))) return fail("Confirm the spell's metal object, clear sky, or priced component as applicable.");
  if ((!casting || key !== "heat_metal") && input.metal || (key !== "eyebite" && input.eyebite) ||
    ((key !== "call_lightning" || !casting) && (input.stormy || input.skyConfirmed))) return fail("These options do not belong to this use.");
  const budget = sustainedBudget(state, input);
  if (!budget.ok) return budget;
  const zones = sustainedZones(state, actor, key, step);
  if ((fieldSpells.has(key) && !zones.some(({ id }) => id === input.zoneId)) || (!fieldSpells.has(key) && input.zoneId)) {
    return fail("Choose a valid zone for this spell.");
  }
  const targets = sustainedTargets(state, actor, key, step, input.zoneId);
  const target = targets.find(({ id }) => id === input.targetId);
  const needsTarget = sustainedSpellNeedsTarget(key, step);
  if ((needsTarget || input.targetId) && !target) return fail("Choose a creature within the spell's reach.");
  if (key === "eyebite" && !input.eyebite) return fail("Choose asleep, panicked, or sickened.");
  const arcanum = casting && mysticArcanumStatus(caster, spell);
  const slotLevel = casting ? input.slotLevel ?? (caster.className === "warlock" && !arcanum ? maxSpellLevelFor("warlock", caster.level) : spell.level)
    : active?.slotLevel ?? spell.level;
  if (slotLevel < spell.level) return fail(`Use a slot of level ${spell.level} or higher.`);
  const spent = casting ? arcanum ? spendMysticArcanum(caster, spell, slotLevel) : spendSpellSlot(caster, slotLevel) : undefined;
  if (spent && !spent.ok) return spent;
  const dc = spellSaveDC(caster, spell);
  if (dc === null) return fail("This spell needs a spell save DC.");

  const summary = `${caster.name} ${casting ? "casts" : "uses"} ${spell.name}${modifiedSpell ? " with Extended Spell" : ""}.`;
  const supplied = spent?.character;
  const supplies = supplied && modifiedSpell ? characterSupplies(supplied) : undefined;
  const updatedCaster = supplied && supplies ? { ...supplied, supplies: { ...supplies, revision: supplies.revision + 1,
    sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + METAMAGIC.extended.cost } } : supplied;
  const original = casting ? revealCombatant(breakInvisibility(actor)) : actor;
  const finish = (next: CombatState, log = "", detail?: Record<string, unknown>) => ({ ok: true as const,
    state: updateGrapples(reconcileSpellConditions(next)), caster: updatedCaster, summary: log ? `${summary} ${log}` : summary, detail });
  let next: CombatState = { ...state, turn: budget.turn };
  if (key === "blink") {
    const effects = (original.timedEffects ?? []).filter(({ spell }) => spell !== key);
    if (casting) effects.push({ spell: key, sourceId: actor.id, expiresRound: state.round + 10, slotLevel });
    return finish(replace(next, { ...original, timedEffects: effects.length ? effects : undefined }), casting ? "" : "Blink ends.");
  }
  const concentration = casting ? {
    id: randomId(), spell: key, targetId: actor.id, expiresRound: state.round + spell.concentration!.rounds,
    saveModifier: modifierFor(actor, "con"), slotLevel,
    sustained: {
      zoneId: key === "call_lightning" ? actor.zoneId : input.zoneId, stormy: input.stormy, metal: input.metal,
      initialTurnId: key === "heat_metal" ? combatTurn(state).id : undefined,
    },
  } satisfies CombatConcentration : active!;
  const focus = concentration.sustained!;
  const concentrating = (changes: Partial<CombatConcentration> = {}) => ({ ...original, concentration: { ...concentration, ...changes } });
  next = reconcileSpellConditions(replace(next, concentrating(key === "heat_metal" && target ? { targetId: target.id } : {})));
  const acting = currentCombatant(next)!;

  if (key === "flame_blade" && step !== "use") {
    return finish(replace(next, concentrating({ sustained: { ...focus, bladeReleased: step === "release-blade" ? true : undefined } })),
      step === "release-blade" ? "The blade disappears." : "A blade of fire appears.");
  }
  if (key === "flame_blade" || key === "vampiric_touch" || key === "arcane_sword") {
    if (key === "arcane_sword") next = replace(next, concentrating({ sustained: { ...focus, zoneId: input.zoneId } }));
    if (!target) return finish(next, "The sword moves into place.");
    const defender = next.combatants.find(({ id }) => id === target.id)!;
    const attack = strike(next, caster, currentCombatant(next)!, defender, key, slotLevel, input.zoneId, rng);
    return finish(attack.state, attack.log, attack.detail);
  }
  if (key === "call_lightning" || key === "sunbeam") {
    const boosted = key === "call_lightning" && focus.stormy ? { ...spell, damage: "4d10" } : spell;
    const burst = resolveSpellBurst(next, caster, boosted, input.zoneId!, slotLevel, modifierFor, rng);
    if (!burst) return fail("The spell cannot reach that zone.");
    return finish(burst.state, burst.results.map(({ name, damage, condition }) => `${name} takes ${damage} damage${condition ? ` and is ${condition}` : ""}.`).join(" "),
      { targets: burst.results, damageRoll: burst.damageParts[0]?.roll, damageParts: burst.damageParts, areaEvents: burst.areaEvents });
  }
  if (key === "heat_metal") {
    const holder = casting ? target : state.combatants.find(({ id }) => id === concentration.targetId);
    if (!holder || !isCombatTarget(holder) || focus.metalDropped) return finish(next, "No creature is in contact with the metal.");
    const hot = next.combatants.find(({ id }) => id === holder.id)!;
    const roll = spellDamageRoll(spell, caster.level, slotLevel, rng)!;
    const hit = resolveCombatDamage(hot, roll.total, false, rng, "fire", next);
    const check = hit.damage > 0 && isCombatTarget(hit.target) ? testSave(next, hit.target, "con", modifierFor(hot, "con"), dc, rng) : undefined;
    const drops = check && !check.success && !focus.metal?.worn;
    let updated = check?.target ?? hit.target;
    if (check && !drops) updated = applySpellCondition(updated, {
      spell: key, sourceId: actor.id, condition: "heated", expiresRound: state.round + 1, concentrationId: concentration.id,
    });
    if (drops) next = replace(next, concentrating({ targetId: holder.id, sustained: { ...focus, metalDropped: true } }));
    return finish(replace(next, updated), `${holder.name} takes ${hit.damage} fire damage.${drops ? " The metal object is dropped." : ""}`,
      { targetId: holder.id, appliedDamage: hit.damage, damageType: "fire", damageRoll: roll, save: check?.save, dropped: Boolean(drops) });
  }
  if (key === "eyebite" && target) {
    const victim = next.combatants.find(({ id }) => id === target.id)!;
    const condition = input.eyebite === "asleep" ? "unconscious" : input.eyebite === "panicked" ? "frightened" : "sickened";
    const immune = monsterStats(victim)?.conditionImmunities?.includes(condition) ||
      (condition === "unconscious" && (victim.elf || hasFeyAncestry(victim.lineage))) ||
      (condition === "frightened" && (hasFearImmunity(victim, next) || protectedFromCreature(next, victim, actor)));
    if (immune) return finish(next, `${victim.name} is immune.`);
    const modifier = modifierFor(victim, "wis");
    const check = testSave(next, victim, "wis", modifier, dc, rng, condition);
    if (check.success) next = replace(next, concentrating({ sustained: { ...focus, resistedIds: [...(focus.resistedIds ?? []), victim.id] } }));
    const affected = check.success ? check.target : applySpellCondition(check.target, { spell: key, sourceId: actor.id,
      condition, concentrationId: concentration.id, ...(condition === "sickened" && { dc, saveModifier: modifier }) });
    return finish(replace(next, affected), `${victim.name} ${check.success ? "resists" : `becomes ${condition}`}.`,
      { targetId: victim.id, save: check.save, condition: check.success ? undefined : condition });
  }
  if (key === "flaming_sphere" || key === "gust_of_wind") {
    const originId = key === "gust_of_wind" ? acting.zoneId! : input.zoneId!;
    const area: SpellArea = { spell: key, sourceId: actor.id, originId, dc, concentrationId: concentration.id, slotLevel,
      expiresRound: concentration.expiresRound, zoneIds: spellAreaZoneIds(next, input.zoneId!, spell, slotLevel) };
    const updated = concentrating({ sustained: { ...focus, zoneId: input.zoneId } });
    next = { ...replace(next, updated), spellAreas: [...(next.spellAreas ?? []).filter(({ concentrationId }) =>
      concentrationId !== concentration.id), area] };
    if (key === "flaming_sphere" && target) {
      const ram = applyAreaHazards(next, target.id, "cast", rng, { heroSave: modifierFor, only: area });
      return finish(ram.state, ram.events.map(({ summary }) => summary).join(" "), { targets: ram.events,
        damageRoll: ram.events.find(({ damageRoll }) => damageRoll)?.damageRoll });
    }
    return finish(next);
  }
  return fail("The spell could not resolve its effect.");
}
