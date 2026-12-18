import { TwinnedAttackCantripSchema, type Ability, type Character, type Combatant, type CombatState,
  type SpellGroupProtection, type SpellKey, type SpellRays } from "@dnd/shared";
import {
  applyTimedEffect, attackCantripHit, monsterParryBonus, retaliateFireShield,
  checkGroupFocus, collectAreaSaves, heroDamageHits, storedDamage, type GroupCast,
  withCombatantVitality,
  combatSavingThrow,
  spellRollModifier,
  auraOfProtectionBonus,
  automaticallyFailsCombatSave, clearMockery, combatActionTargets, combatArmorClass, combatAttackMode, combatSaveMode,
  combatTargetBlocker, conditionCriticalOnHit, consumeAttackAdvantages, consumeTrueStrike, currentCombatant, describeDamageEffects, heal, rangedAttackThreatened,
  damageForSavingThrow, damageSaveMode, isCombatTarget, offerAttackReaction, pendingCombatReaction, randomId, resolveCombatDamage, resolveConditionSpell,
   pushFromArea, spellAreaOrigins, spellAreaTargets, updateGrapples, useLegendaryResistance, type AttackReactionOffer, type DamageEffects,
} from "./combat";
import { defaultRng, resolveRolledAttack, rollD20, savingThrow, type D20Result, type Rng, type Roll } from "./dice";
import { canHearInCombat, encounterCoverBonus, encounterEffectDistance, isSilenced, mountedSteed } from "./encounter-layout";
import {
  spellAttackBonus, spellcastingModifier, spellDamageExpression, spellDamageRoll, spellDartRolls, spellHealingRoll,
  characterSpells, spellForCaster, spellRangeFeet, spellSaveDC, spellTargetCount, spellUsesAttackSequence, wishCanDuplicate, SPELLS, type Spell,
} from "./spells";
import { revealCombatant, updateHiding } from "./stealth";
import { breakInvisibility, combatConditions, reconcileSpellConditions } from "./spell-conditions";
import { monsterStats } from "./bestiary";
import { hasHalflingLuck } from "./lineages";
import { blessedHealerBonus, discipleOfLifeBonus, hasLifeDomain, healingRollAmount } from "./life-domain";
import { curseSpellDamage } from "./combat-control";
import { globeBlocks, sanctuaryDefense } from "./defensive-magic";
import { familiarTouchBlocker, partySide } from "./summoning";
import { canEmpowerSpell, canUseMetamagic, carefulGroupSave, castMetamagic, empoweredDiceLimit, heightenedSave, METAMAGIC,
  metamagicCost, metamagicSpell, readyMetamagicSpell } from "./sorcery";
import type { DamageReactionOffer } from "./spell-reactions";
import { applyMovementHazards } from "./battlefield-hazards";
import { hasRepellingBlast } from "./invocations";
import { mageArmorClass } from "./character";

export function spellChainSecondaryTargets(state: CombatState, spell: Spell, primary: Combatant): Combatant[] {
  if (spell.group?.kind !== "chain" || !state.layout) return [];
  const { jumpFeet } = spell.group;
  return combatActionTargets(state, { ...spell, requiresSight: false }).filter((target) =>
    target.id !== primary.id && (encounterEffectDistance(state, primary, target) ?? Infinity) <= jumpFeet);
}

function spellGroupCaster(state: CombatState, casterId: string, readied?: boolean) {
  return readied ? state.combatants.find(({ id }) => id === casterId) : currentCombatant(state);
}

export function validateSpellGroupTargets(
  state: CombatState, caster: Character, spell: Spell, slotLevel: number, targetIds: string[], zoneId?: string, readied?: boolean,
  familiar?: Combatant,
) {
  const actor = spellGroupCaster(state, caster.id, readied);
  if (!actor || actor.id !== caster.id || !spell.group) return "Choose a spell that accepts a target group.";
  if (familiar) {
    const target = state.combatants.find(({ id }) => id === targetIds[0]);
    return (spell.key === "invisibility" || spell.key === "longstrider") && targetIds.length === 1 && target
      ? familiarTouchBlocker(state, familiar, target, spell) ?? undefined
      : "Choose one creature for a touch spell delivered by a familiar.";
  }
  const max = spellTargetCount(spell, caster.level, slotLevel);
  if (spell.twinned && targetIds.length !== 2) return "Choose exactly two creatures for Twinned Spell.";
  const multipleHits = spell.group.kind === "rays" || spell.group.kind === "darts";
  if (multipleHits && targetIds.length !== max) {
    return `Assign a target to each of the ${max} ${spell.group.kind === "darts" ? "darts" : "spell attacks"}.`;
  }
  if (targetIds.length < 1 || targetIds.length > max) return `Choose between 1 and ${max} targets.`;
  if (!multipleHits && new Set(targetIds).size !== targetIds.length) return "Choose each creature only once.";
  if (spell.areaRadiusFeet && !spellAreaOrigins(state, actor, spell).some(({ id }) => id === zoneId)) {
    return `Choose a center zone within ${spell.range} for ${spell.name}.`;
  }
  if (!spell.areaRadiusFeet && zoneId !== undefined) return `${spell.name} does not target a zone.`;
  const area = zoneId === undefined ? undefined : new Set(spellAreaTargets(state, zoneId, spell).map(({ id }) => id));
  const range = spellRangeFeet(spellForCaster(caster, spell));
  if (range === null) return "This spell has no supported range.";
  const primary = spell.group.kind === "chain" ? state.combatants.find(({ id }) => id === targetIds[0]) : undefined;
  const secondary = primary ? new Set(spellChainSecondaryTargets(state, spell, primary).map(({ id }) => id)) : undefined;
  for (const [index, id] of targetIds.entries()) {
    const target = state.combatants.find((candidate) => candidate.id === id);
    if (!target) return "Choose a creature in this encounter.";
    if (index > 0 && secondary && spell.group.kind === "chain") {
      if (!secondary.has(id)) return `Choose a secondary target within ${spell.group.jumpFeet} feet of the first in a positioned encounter.`;
      continue;
    }
    const blocked = combatTargetBlocker(state, actor, target, spell);
    if (blocked) return blocked;
    if (area ? !area.has(id) : (encounterEffectDistance(state, actor, target) ?? 0) > range) {
      return `${target.name} is outside ${spell.name}'s ${area ? "area" : "range"}.`;
    }
  }
  if (spell.group.kind === "adjacent" && targetIds.length === 2) {
    const first = state.combatants.find(({ id }) => id === targetIds[0])!;
    const second = state.combatants.find(({ id }) => id === targetIds[1])!;
    if ((encounterEffectDistance(state, first, second) ?? Infinity) > 5) {
      return "Choose two creatures within 5 feet of each other in a positioned encounter, or choose one creature.";
    }
  }
  if (spell.group.kind === "cluster" && spell.group.spreadFeet !== undefined && targetIds.length > 1) {
    const { spreadFeet } = spell.group;
    const targets = targetIds.map((id) => state.combatants.find((actor) => actor.id === id)!);
    if (targets.some((target, index) => targets.slice(index + 1).some((other) =>
      (encounterEffectDistance(state, target, other) ?? Infinity) > spreadFeet))) {
      return `Choose targets within ${spreadFeet} feet of one another in a positioned encounter.`;
    }
  }
}

interface TargetResult extends DamageEffects {
  name: string;
  targetId: string;
  summary: string;
  attack?: ReturnType<typeof resolveRolledAttack>;
  save?: ReturnType<typeof savingThrow> | null;
  damage?: number;
  pushedFeet?: number;
  hp: number;
}

export function magicMissileProtection(
  state: CombatState, source: Combatant, targetIds: string[], saveModifier: (target: Combatant, ability: Ability) => number, rng: Rng,
): SpellGroupProtection {
  return [...new Set(targetIds)].flatMap<SpellGroupProtection[number]>((targetId) => {
    const target = state.combatants.find(({ id }) => id === targetId)!;
    if (globeBlocks(state, source.zoneId, target.zoneId, 1)) return [{ targetId, blockedBy: "Globe of Invulnerability" }];
    const ward = partySide(source) !== partySide(target) ? sanctuaryDefense(state, source, target, rng, saveModifier(source, "wis")) : undefined;
    return ward && !ward.success ? [{ targetId, blockedBy: "Sanctuary" }] : [];
  });
}

export function validRepellingBeams(state: CombatState, caster: Character, spell: SpellKey,
  targetIds: string[] | undefined, beams: SpellRays["repellingBeams"]) {
  return !beams || (spell === "eldritch_blast" && Boolean(state.layout) && hasRepellingBlast(caster) &&
    beams.length === targetIds?.length);
}

export function unprotectedMissileTargetIds(targetIds: string[], protection: SpellGroupProtection) {
  return targetIds.filter(id => !protection.some(ward => ward.targetId === id));
}

export function rayMetamagic(state: CombatState, cast: SpellRays) {
  return cast.readiedMetamagic ?? castMetamagic(state.turn, cast.spell, cast.readied);
}

export function raySpell(state: CombatState, caster: Character, cast: SpellRays) {
  const base = spellForCaster(caster, SPELLS[cast.spell]);
  const option = rayMetamagic(state, cast);
  return cast.readiedMetamagic ? cast.readied && readyMetamagicSpell(caster, base, cast.readiedMetamagic, true)
    : option ? metamagicSpell(base, option, cast.slotLevel) : base;
}

export function validPendingRays(state: CombatState, cast: SpellRays, casterId: string, caster?: Character) {
  if (!caster || caster.id !== casterId || !validRepellingBeams(state, caster, cast.spell, cast.targetIds, cast.repellingBeams)) return false;
  const spell = raySpell(state, caster, cast);
  if (!spell || !spellUsesAttackSequence(spell) || (spell.twinned && (cast.wish || new Set(cast.targetIds).size !== cast.targetIds.length))) return false;
  const option = rayMetamagic(state, cast);
  if (option && !canUseMetamagic(caster, SPELLS[cast.spell], option, true, cast.slotLevel)) return false;
  if (cast.readied) {
    if (cast.wish || !state.combatants.some(actor => actor.id === casterId && actor.kind === "pc" && actor.reactionSpent)) return false;
  } else if (currentCombatant(state)?.id !== casterId ||
      (option === "quickened" ? !state.turn?.bonusSpell : (state.turn?.surgeAction ?? state.turn?.action) !== (spell.level ? "leveled-spell" : "cantrip")) ||
      !characterSpells(caster).some(({ key }) => key === (cast.wish ? "wish" : cast.spell))) return false;
  if (cast.wish) {
    if (!wishCanDuplicate(spell) || cast.slotLevel !== spell.level || !caster.slotsUsed[8]) return false;
  } else if (spell.level === 0 ? cast.slotLevel !== 0 : cast.slotLevel < spell.level || !caster.slotsUsed[cast.slotLevel - 1]) return false;
  const used = cast.empoweredDiceUsed;
  if (used !== undefined) {
    if (!caster.playerId || cast.wish || (!spell.twinned && cast.spell !== "scorching_ray") || used > empoweredDiceLimit(caster)) return false;
    const paid = caster.supplies?.sorceryPointsSpent ?? 0;
    const castCost = option ? metamagicCost(option, cast.slotLevel) : 0;
    if (used === 0 ? !canEmpowerSpell(caster, cast.spell, option, cast.slotLevel, true)
      : !caster.supplies?.metamagic?.includes("empowered") || paid < castCost + METAMAGIC.empowered.cost) return false;
  }
  return cast.targetIds.length <= spellTargetCount(spell, caster.level, cast.slotLevel) &&
    cast.targetIds.every(id => id !== casterId && state.combatants.some(actor => actor.id === id));
}

export function resolveSpellRays(
  state: CombatState, caster: Character, cast: SpellRays, saveModifier: (target: Combatant, ability: Ability) => number,
  rng: Rng = defaultRng, offerReaction?: AttackReactionOffer, offerDamage?: DamageReactionOffer,
  resumed?: { attack: D20Result; uncannyDodge: boolean; damageRoll?: Roll } | { attack: D20Result; beforeDefense: true },
) {
  const spell = raySpell(state, caster, cast);
  if (!spell) return { state, targets: [] as TargetResult[], reactionLog: undefined };
  const twinnedCantrip = TwinnedAttackCantripSchema.safeParse(cast.spell).success;
  const melee = spell.attackType === "melee";
  const damage = spellDamageExpression(spell, caster.level, cast.slotLevel)!;
  const bonus = spellAttackBonus(caster, spell)!;
  const targets: TargetResult[] = [];
  const remainingCast = (index: number): SpellRays => ({
    ...cast, targetIds: cast.targetIds.slice(index), repellingBeams: cast.repellingBeams?.slice(index),
  });
  let next = state;
  let reactionLog: string | undefined;
  for (const [index, id] of cast.targetIds.entries()) {
    const source = spellGroupCaster(next, caster.id, cast.readied);
    if (!source || source.id !== caster.id || source.hp <= 0 || source.withdrawn) break;
    const target = next.combatants.find((actor) => actor.id === id);
    if (!target) continue;
    const result = { targetId: id, name: target.name, hp: target.hp };
    if (!isCombatTarget(target)) {
      targets.push({ ...result, summary: `${target.name} is no longer a target.` });
      continue;
    }
    const saved = index === 0 ? resumed : undefined;
    const distance = encounterEffectDistance(next, source, target);
    if (!saved && (cast.repellingBeams || twinnedCantrip || rayMetamagic(state, cast)) && (combatTargetBlocker(next, source, target, spell) ||
      (distance ?? 0) > (spellRangeFeet(spell) ?? 0))) {
      targets.push({ ...result, summary: `${target.name} is no longer in reach of ${spell.name}.` });
      continue;
    }
    if (!saved) {
      const globe = globeBlocks(next, source.zoneId, target.zoneId, spell.level);
      const ward = !globe && partySide(source) !== partySide(target)
        ? sanctuaryDefense(next, source, target, rng, saveModifier(source, "wis")) : undefined;
      if (globe || (ward && !ward.success)) {
        targets.push({ ...result, summary: `${globe ? "Globe of Invulnerability" : "Sanctuary"} protects ${target.name}.` });
        continue;
      }
    }
    const attackDistance = distance ?? spellRangeFeet(spell);
    const mode = combatAttackMode(source, target, cast.advantage || (target.kind === "pc" && target.hp === 0),
      !melee && rangedAttackThreatened(next, source), attackDistance, next);
    const rolled = saved?.attack ?? rollD20(bonus + spellRollModifier(next, source, rng), mode, rng, undefined, hasHalflingLuck(caster.lineage));
    if (!saved && offerReaction && caster.playerId && source.inspiration && source.inspiration.expiresRound > next.round) {
      next = { ...next, pendingReaction: { kind: "ray-inspiration", id: randomId(), attackerId: source.id,
        targetId: source.id, attack: rolled, cast: remainingCast(index) } };
      reactionLog = `${source.name} rolls ${rolled.total} for ${spell.name}. Choose whether to spend Bardic Inspiration.`;
      break;
    }
    const defended = saved && "uncannyDodge" in saved ? saved : undefined;
    const ac = combatArmorClass(next, target, source);
    const parry = !defended && melee ? monsterParryBonus(next, target, source, rolled, ac) : 0;
    const pending = !defended && !parry && offerAttackReaction(next, source, target, rolled, offerReaction,
      { heroRays: remainingCast(index) });
    if (pending) {
      next = pending.state;
      reactionLog = pending.log ?? undefined;
      break;
    }
    const attack = resolveRolledAttack(rolled, ac + parry, damage, rng,
      conditionCriticalOnHit(target, attackDistance ?? Infinity), { damageRoll: defended?.damageRoll });
    if (attack.damage && !defended?.damageRoll && cast.empoweredDiceUsed !== undefined &&
        cast.empoweredDiceUsed < empoweredDiceLimit(caster)) {
      next = { ...next, pendingReaction: { kind: "empowered-spell", id: randomId(), attackerId: source.id, targetId: source.id,
        spell: cast.spell, slotLevel: cast.slotLevel, metamagic: rayMetamagic(state, cast), readied: cast.readied,
        rays: remainingCast(index), recipientId: target.id, attack: rolled, dice: attack.damage.rolls,
        uncannyDodge: defended?.uncannyDodge ? true : undefined } };
      reactionLog = `${source.name} rolls ${attack.damage.rolls.join(", ")} for ${spell.name} against ${target.name}. Choose whether to reroll damage.`;
      break;
    }
    const deferFocus = target.kind === "pc" && offerDamage?.findHero;
    const hit = resolveCombatDamage(consumeAttackAdvantages(next, source, target), attack.damage?.total ?? 0, attack.critical, rng, spell.damageType, next,
      false, attack.hit ? curseSpellDamage(target, source.id, attack.critical, rng) : undefined, false, defended?.uncannyDodge,
      deferFocus ? "defer" : undefined);
    let summary = `${target.name}: ${attack.attack.total}${target.kind === "pc" ? ` vs AC ${attack.targetAc}` : ""} — ${attack.hit
      ? `${attack.critical ? "critical hit" : "hit"} for ${hit.damage} damage` : "miss"}.${describeDamageEffects(target.name, hit, target.kind === "monster")}`;
    const struck = twinnedCantrip && attack.hit ? attackCantripHit(hit.target, spell.key, source.id, next.round)
      : { target: parry ? { ...hit.target, reactionSpent: true } : hit.target, summary: parry ? ` ${target.name} parries the attack.` : "" };
    summary += struck.summary;
    const push = attack.hit && cast.repellingBeams?.[index] && isCombatTarget(hit.target)
      ? pushFromArea(next, source, hit.target, undefined, 10) : null;
    const spentSource = clearMockery(revealCombatant(consumeTrueStrike(next, source, target)));
    const exposed = twinnedCantrip ? breakInvisibility(spentSource) : spentSource;
    const retaliation = melee && attack.hit ? retaliateFireShield(next, target, exposed, rng) : undefined;
    if (retaliation) summary += retaliation.summary;
    const hitState = { ...next, combatants: next.combatants.map(actor => actor.id === source.id
      ? retaliation?.attacker ?? exposed : actor.id === id ? push?.target ?? struck.target : actor) };
    if (push) {
      const hazards = applyMovementHazards(next, hitState, push.feet, false, rng, saveModifier);
      next = updateHiding(updateGrapples(hazards.state));
      summary += ` Repelling Blast pushes ${target.name} ${push.feet} feet.${hazards.events.map(event => ` ${event.summary}`).join("")}`;
    } else next = reconcileSpellConditions(hitState);
    targets.push({ ...result, hp: next.combatants.find(actor => actor.id === id)?.hp ?? hit.target.hp,
      attack, damage: hit.damage, concentration: hit.concentration,
      fortitude: hit.fortitude, absorbed: hit.absorbed, pushedFeet: push?.feet, summary });
    if (deferFocus && hit.damage > 0 && hit.target.concentration) {
      const focus = checkGroupFocus(next, [{ targetId: id, damage: hit.damage }], 0, rng, deferFocus, source.id,
        { sourceId: source.id, spell: cast.spell, slotLevel: cast.slotLevel, readied: cast.readied, readiedMetamagic: cast.readiedMetamagic,
          rays: remainingCast(index) });
      next = focus.state;
      if (focus.log) targets[targets.length - 1].summary += ` ${focus.log}`;
      if (pendingCombatReaction(next)) break;
    }
    next = offerDamage?.(next, source.id, [{ targetId: id, damage: hit.damage }], index + 1 < cast.targetIds.length
      ? { kind: "spell-rays", cast: remainingCast(index + 1) } : undefined) ?? next;
    if (pendingCombatReaction(next)) break;
  }
  return { state: next, targets, reactionLog };
}

export function groupDamageCheck(state: CombatState, source: Combatant, target: Combatant, spell: Spell,
  primaryId: string, dc: number, modifier: number) {
  const ability = spell.saveAbility!;
  if (carefulGroupSave(state, source.id, target.id, spell.key) || automaticallyFailsCombatSave(target, ability)) return null;
  const primary = spell.group?.kind === "chain" && target.id !== primaryId
    ? state.combatants.find(actor => actor.id === primaryId) : undefined;
  const cover = ability === "dex" ? encounterCoverBonus(state, primary ?? source, target) : 0;
  return { ability, reason: spell.name, dc, modifier: modifier + cover + auraOfProtectionBonus(state, target),
     mode: damageSaveMode(target, ability, spell.damageType, true, heightenedSave(state, source.id, target.id, spell.key), source, state) };
}

export function resolveSpellGroup(
  state: CombatState, caster: Character, spell: Spell, slotLevel: number, targetIds: string[],
  saveModifier: (target: Combatant, ability: Ability) => number, advantage = false, rng: Rng = defaultRng, zoneId?: string,
  condition?: "blinded" | "deafened" | "enlarged" | "reduced", missileProtection?: SpellGroupProtection, readied?: true,
  findHero?: (id: string) => Character | null | undefined, saved?: GroupCast,
  options?: { offerDamageRoll?: (roll: Roll, affectedIds: string[]) => void; dartDamage?: Roll;
    familiar?: Combatant; readiedMetamagic?: GroupCast["readiedMetamagic"] },
) {
  const error = validateSpellGroupTargets(state, caster, spell, slotLevel, targetIds, zoneId, readied, options?.familiar);
  if (error) return { ok: false as const, error };
  if (condition && (condition === "blinded" || condition === "deafened" ? spell.key !== "blindness_deafness" : spell.key !== "enlarge_reduce")) {
    return { ok: false as const, error: `${spell.name} does not choose that condition.` };
  }
  if (spell.key === "eldritch_blast" || spell.key === "scorching_ray") return {
    ok: true as const, ...resolveSpellRays(state, caster, { spell: spell.key, slotLevel, targetIds, readied,
      ...(advantage && { advantage: true }) }, saveModifier, rng),
    damageRoll: null, healing: null,
  };
  const stopped: TargetResult[] = [];
  const source = spellGroupCaster(state, caster.id, readied)!;
  const readiedMetamagic = saved?.readiedMetamagic ?? options?.readiedMetamagic;
  const protection = spell.group?.kind === "darts" ? missileProtection ?? magicMissileProtection(state, source, targetIds, saveModifier, rng) : undefined;
  if (protection) for (const { targetId, blockedBy } of protection) {
    const target = state.combatants.find(({ id }) => id === targetId)!;
    stopped.push({ targetId, name: target.name, hp: target.hp, summary: `${blockedBy} protects ${target.name}.` });
  }
  const selected = targetIds;
  const selectedIds = saved?.targets ?? (protection ? unprotectedMissileTargetIds(targetIds, protection) : targetIds.filter((id) => {
    const target = state.combatants.find((actor) => actor.id === id)!;
    const globe = globeBlocks(state, options?.familiar?.zoneId ?? source.zoneId, target.zoneId, spell.level);
    const ward = !globe && !spell.areaRadiusFeet && partySide(source) !== partySide(target) && spell.resolution !== "heal"
      ? sanctuaryDefense(state, source, target, rng, saveModifier(source, "wis")) : undefined;
    if (!globe && (!ward || ward.success)) return true;
    stopped.push({ targetId: id, name: target.name, hp: target.hp,
      summary: `${globe ? "Globe of Invulnerability" : "Sanctuary"} protects ${target.name}.` });
    return false;
  }));
  if (!selectedIds.length) return { ok: true as const, state, damageRoll: null, healing: null, targets: stopped };
  const primaryId = targetIds[0];
  const sharedSteed = !readied && state.turn?.shareSteedSpell && selected.length === 1 && selected[0] === source.id &&
    (spell.key === "aid" || spell.key === "bless" || spell.key === "heroism") ? mountedSteed(state, source) : undefined;
  targetIds = sharedSteed ? [...selectedIds, sharedSteed.id] : selectedIds;
  const interactive = findHero && state.combatants.some(t => t.kind === "pc" && targetIds.includes(t.id));
  const focusAfter = (next: CombatState, targets: TargetResult[]) => {
    if (!interactive) return next;
    const focus = checkGroupFocus(next, heroDamageHits(next, targets), 0, rng, findHero, caster.id,
      { sourceId: caster.id, spell: spell.key, slotLevel, readied, readiedMetamagic });
    if (focus.log && targets.length) targets[targets.length - 1].summary += ` ${focus.log}`;
    return focus.state;
  };
  if (spell.key === "holy_aura" && spell.concentration) {
    const source = currentCombatant(state)!;
    const dc = spellSaveDC(caster, spell);
    if (dc === null) return { ok: false as const, error: "Holy Aura needs a spell save DC." };
    const expiresRound = state.round + spell.concentration.rounds;
    const concentration = { id: randomId(), spell: spell.concentration.spell, targetId: source.id, expiresRound,
      saveModifier: saveModifier(source, "con") };
    const selected = new Set(targetIds);
    const combatants = state.combatants.map((actor) => {
      const recipient = actor.id === source.id ? { ...actor, concentration } : actor;
      return !selected.has(actor.id) ? recipient : { ...recipient,
        timedEffects: [...(actor.timedEffects ?? []).filter((effect) => effect.spell !== "holy_aura" || effect.sourceId !== source.id),
          { spell: "holy_aura" as const, sourceId: source.id, expiresRound, dc, concentrationId: concentration.id }],
      };
    });
    return { ok: true as const, state: reconcileSpellConditions({ ...state, combatants }), damageRoll: null, healing: null,
      targets: [...stopped, ...combatants.filter(({ id }) => selected.has(id)).map(({ id, name, hp }) => ({
        targetId: id, name, hp, summary: `${name} is protected by Holy Aura.`,
      }))] };
  }
  if (spell.key === "aid") {
    const selected = new Set(targetIds);
    if (state.combatants.some((actor) => selected.has(actor.id) && actor.wildShape)) {
      return { ok: false as const, error: "Aid targets heroes in their normal form." };
    }
    const amount = 5 * (slotLevel - spell.level + 1);
    const combatants = state.combatants.map((actor) => {
      const previous = actor.aid?.amount ?? 0;
      if (!selected.has(actor.id) || previous > amount) return actor;
      const increase = amount - previous;
      const health = { hp: actor.hp + increase, maxHp: actor.maxHp + increase, life: increase ? undefined : actor.life };
      return { ...withCombatantVitality(actor, health), maxHp: health.maxHp, aid: { amount, expiresRound: state.round + 4800 } };
    });
    return { ok: true as const, state: { ...state, combatants }, damageRoll: null, healing: null,
      targets: combatants.filter(({ id }) => selected.has(id)).map(({ id, name, hp, aid }) => ({
        targetId: id, name, hp, summary: `${name} has +${aid?.amount} maximum HP from Aid.`,
      })) };
  }
  if (spell.key === "longstrider") {
    const selected = new Set(targetIds);
    const combatants = state.combatants.map((actor) => selected.has(actor.id)
      ? applyTimedEffect(actor, "longstrider", actor.id, state.round + 600) : actor);
    return { ok: true as const, state: { ...state, combatants }, damageRoll: null, healing: null,
      targets: combatants.filter(({ id }) => selected.has(id)).map(({ id, name, hp }) => ({
        targetId: id, name, hp, summary: `${name}'s speed increases by 10 feet.`,
      })) };
  }
  if (spell.key === "mage_armor" || spell.key === "darkvision" || spell.key === "jump") {
    const spellKey = spell.key;
    const armorClasses = new Map<string, number>();
    if (spellKey === "mage_armor") for (const id of targetIds) {
      const target = state.combatants.find(actor => actor.id === id)!;
      const armorClass = mageArmorClass(id === caster.id ? caster : findHero?.(id) ?? undefined, target);
      if (armorClass === undefined) return { ok: false as const, error: "Choose unarmored heroes for Mage Armor." };
      armorClasses.set(id, armorClass);
    }
    const affected = new Set(targetIds);
    const expiresRound = state.round + (spellKey === "jump" ? 10 : 4800);
    const combatants = state.combatants.map(actor => affected.has(actor.id)
      ? applyTimedEffect(actor, spellKey, actor.id, expiresRound, undefined, armorClasses.get(actor.id)) : actor);
    const targets = combatants.filter(actor => affected.has(actor.id)).map(({ id, name, hp }) => ({
      targetId: id, name, hp, summary: `${name} gains ${spell.name}.`,
    }));
    return { ok: true as const, state: { ...state, combatants }, damageRoll: null, healing: null, targets: [...stopped, ...targets] };
  }
  if (spell.key === "heroism" && spell.concentration) {
    const id = randomId();
    const concentration = {
      id, spell: spell.concentration.spell, targetId: targetIds[0],
      expiresRound: state.round + spell.concentration.rounds, saveModifier: saveModifier(source, "con"),
    };
    const effect = { sourceId: source.id, concentrationId: id, amount: Math.max(0, spellcastingModifier(caster) ?? 0) };
    const selected = new Set(targetIds);
    const combatants = state.combatants.map((actor) => ({
      ...actor,
      ...(actor.id === source.id && { concentration }),
      ...(selected.has(actor.id) && { heroism: [...(actor.heroism ?? []), effect] }),
    }));
    return {
      ok: true as const, state: reconcileSpellConditions({ ...state, combatants }), damageRoll: null, healing: null,
      targets: combatants.filter(({ id }) => selected.has(id)).map(({ id, name, hp }) => ({
        name, targetId: id, hp, summary: `${name} is protected from fear and can gain ${effect.amount} temporary HP at the start of each turn.`,
      })),
    };
  }
  if (spell.condition) {
    const actor = source;
    const dc = spellSaveDC(caster);
    const targets = targetIds.map((id) => state.combatants.find((candidate) => candidate.id === id)!);
    const resolved = dc === null ? null : resolveConditionSpell(state, actor, spell, targets, dc, saveModifier,
      saveModifier(actor, "con"), rng, condition, undefined, spell.key === "compulsion"
         ? (target) => canHearInCombat(state, target) && !isSilenced(state, actor) : undefined,
       findHero, slotLevel, readied ? { readied, readiedMetamagic } : undefined);
    if (!resolved) return { ok: false as const, error: `${spell.name}'s condition could not be applied.` };
    return { ok: true as const, ...resolved, targets: [...stopped, ...resolved.targets], damageRoll: null, healing: null };
  }
  if (spell.group?.kind === "darts" && spell.damage) {
    const { damageRoll, rolls } = spellDartRolls(spell, caster.level, slotLevel, rng, options?.dartDamage);
    if (options?.offerDamageRoll && targetIds.some(id => !state.combatants.find(actor => actor.id === id)?.shielded)) {
      options.offerDamageRoll(damageRoll, targetIds);
      return { ok: true as const, state, targets: stopped, damageRoll: null, healing: null };
    }
    const allocations = new Map<string, { count: number; total: number }>();
    const dartRolls = targetIds.map((targetId, index) => {
      const target = state.combatants.find((actor) => actor.id === targetId)!;
      const roll = rolls[index];
      const { count, total } = allocations.get(targetId) ?? { count: 0, total: 0 };
      allocations.set(targetId, { count: count + 1, total: total + roll.total });
      return { targetId, name: target.name, roll, blocked: Boolean(target.shielded) };
    });
    const updated = new Map<string, Combatant>();
    const targets: TargetResult[] = [...stopped];
    for (const [id, { count, total }] of allocations) {
      const target = state.combatants.find((actor) => actor.id === id)!;
       const hit = resolveCombatDamage(target, target.shielded ? 0 : total, false, rng, spell.damageType, state, undefined,
         target.shielded ? undefined : curseSpellDamage(target, caster.id, false, rng), false, false, interactive ? "defer" : undefined);
      updated.set(id, hit.target);
      const outcome = target.shielded ? "blocked by Shield" : `${hit.damage} ${spell.damageType} damage`;
      targets.push({
        name: target.name, targetId: id, hp: hit.target.hp, damage: hit.damage,
        concentration: hit.concentration, fortitude: hit.fortitude, absorbed: hit.absorbed,
        summary: `${target.name}: ${count} ${count === 1 ? "dart" : "darts"}, ${outcome}.${describeDamageEffects(target.name, hit, target.kind === "monster")}`,
      });
    }
    return {
      ok: true as const, state: focusAfter({ ...state, combatants: state.combatants.map((actor) => updated.get(actor.id) ?? actor) }, targets),
      targets, damageRoll, dartRolls, healing: null,
    };
  }
  const damageRoll = saved ? storedDamage(spellDamageExpression(spell, caster.level, slotLevel) ?? "", saved.dice)
    : spell.resolution === "save" ? spellDamageRoll(spell, caster.level, slotLevel, rng) : null;
  if (options?.offerDamageRoll && damageRoll) {
    options.offerDamageRoll(damageRoll, targetIds);
    return { ok: true as const, state, targets: stopped, damageRoll: null, healing: null };
  }
  const healing = spell.resolution === "heal" ? spellHealingRoll(spell, slotLevel, spellcastingModifier(caster) ?? 0, rng, hasLifeDomain(caster, 17)) : null;
  const dc = spellSaveDC(caster, spell);
  let completed: GroupCast["completed"] | undefined;
  if (interactive && damageRoll && dc !== null && (spell.key === "chain_lightning" || spell.key === "acid_splash" || spell.key === "poison_spray")) {
    const step: GroupCast = saved ?? { kind: "group", spell: spell.key, sourceId: caster.id, slotLevel,
      selected, targets: targetIds, dice: damageRoll.rolls, completed: [], readied, readiedMetamagic };
    const saves = collectAreaSaves(state, step, rng, findHero, target =>
      groupDamageCheck(state, source, target, spell, primaryId, dc, saveModifier(target, spell.saveAbility!)));
    if (saves.waiting) return { ok: true as const, state: saves.waiting.state, targets: stopped, damageRoll: null, healing: null };
    completed = saves.completed;
  }
  let next = state;
  const targets: TargetResult[] = [...stopped];
  let healedAnother = false;
  for (const [index, id] of targetIds.entries()) {
    const target = next.combatants.find((actor) => actor.id === id)!;
    const source = spellGroupCaster(next, caster.id, readied)!;
    const result = { targetId: id, name: target.name, hp: target.hp };
    let affected = target;
     if (damageRoll && spell.saveAbility && dc !== null) {
      const ability = spell.saveAbility;
       const careful = carefulGroupSave(next, source.id, target.id, spell.key);
       const face = completed?.[index];
      const args = !completed && groupDamageCheck(next, source, target, spell, primaryId, dc, saveModifier(target, ability));
      const rolled = face ? { ...face, dc, success: face.total >= dc } : args
        ? combatSavingThrow(next, target, { ...args, rng, lucky: hasHalflingLuck(target.lineage) }) : null;
        const resisted = careful ? { target, save: null, success: true, legendaryResistance: false } : useLegendaryResistance(target, rolled,
         !spell.damageType || !monsterStats(target)?.damageImmunities?.includes(spell.damageType));
       const { save, success } = resisted;
       const dealt = damageForSavingThrow(target, ability, damageRoll.total, success, spell.halfOnSave);
        const hit = resolveCombatDamage(resisted.target, dealt, false, rng, spell.damageType, next, undefined,
          dealt > 0 ? curseSpellDamage(target, source.id, false, rng) : undefined, false, false, completed ? "defer" : undefined);
      affected = hit.target;
        const check = careful ? "save succeeds with Careful Spell" : resisted.legendaryResistance ? "save succeeds with Legendary Resistance"
         : target.kind === "monster" ? (success ? "save succeeds" : "save fails")
        : save ? `${save.total} vs DC ${dc}` : `automatic failure vs DC ${dc}`;
      const summary = `${target.name}: ${ability.toUpperCase()} ${check}, ${hit.damage} damage.${describeDamageEffects(target.name, hit, target.kind === "monster")}`;
      targets.push({ ...result, hp: affected.hp, save, damage: hit.damage, concentration: hit.concentration,
        fortitude: hit.fortitude, absorbed: hit.absorbed, summary });
    } else if (healing) {
      affected = heal(target, healingRollAmount(healing, target) + discipleOfLifeBonus(caster, slotLevel));
      healedAnother ||= target.id !== caster.id && affected.hp > target.hp;
      targets.push({ ...result, hp: affected.hp, summary: `${target.name} regains ${affected.hp - target.hp} HP.` });
    } else {
      return { ok: false as const, error: `${spell.name}'s group effect is not implemented.` };
    }
    next = reconcileSpellConditions({ ...next, combatants: next.combatants.map((actor) => actor.id === id ? affected : actor) });
  }
  const blessing = healedAnother ? blessedHealerBonus(caster, slotLevel) : 0;
  if (blessing) {
    const source = spellGroupCaster(next, caster.id, readied)!;
    const blessed = heal(source, blessing);
    next = { ...next, combatants: next.combatants.map((actor) => actor.id === caster.id ? blessed : actor) };
    return { ok: true as const, state: next, targets, damageRoll, healing, blessedHealer: blessed.hp - source.hp };
  }
  return { ok: true as const, state: completed ? focusAfter(next, targets) : next, targets, damageRoll, healing };
}
