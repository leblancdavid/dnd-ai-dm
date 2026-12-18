import { characterSupplies, type Character, type Combatant, type CombatReactionInput, type CombatState, type DamageReactionContinuation,
  type PendingCombatReaction, type ReactionMetamagic } from "@dnd/shared";
import {
  auraOfProtectionBonus, automaticallyFailsCombatSave, canReact, canTargetCombatant, combatSavingThrow, combatTurn, damageForSavingThrow,
  checkGroupFocus, damageSaveMode, describeDamageEffects, isCombatTarget, randomId, resolveCombatDamage, useLegendaryResistance,
} from "./combat";
import { antimagicAt, canSeeCombatant, encounterEffectDistance, isSilenced, prismaticBarrier } from "./encounter-layout";
import { breakInvisibility, combatConditions, reconcileSpellConditions } from "./spell-conditions";
import { abilityModifier, defaultRng, rollDice, rollDie, type Rng } from "./dice";
import { characterSpells, shieldSpellSlots, SPELLS, spellSaveDC, spendSpellSlot } from "./spells";
import { combatSpellSlotLevels } from "./combat-options";
import { globeBlocks, lifeShellBlocks, sphereAround } from "./defensive-magic";
import { hasHalflingLuck } from "./lineages";
import { monsterStats } from "./bestiary";
import { revealCombatant } from "./stealth";
import { huntersPrey, isBerserker } from "./martial";
import { canEmpowerSpell, canUseMetamagic, empoweredDiceLimit, extendedRounds, METAMAGIC, metamagicCost } from "./sorcery";

type MagicReaction = Extract<PendingCombatReaction, { kind: "hellish-rebuke" | "feather-fall" }>;
const fail = (error: string) => ({ ok: false as const, error });
const replace = (state: CombatState, target: Combatant) => ({ ...state,
  combatants: state.combatants.map((actor) => actor.id === target.id ? target : actor) });
export function canReachReactionTarget(state: CombatState, caster: Combatant, target: Combatant, range = 60) {
  return (encounterEffectDistance(state, caster, target) ?? 0) <= range && !sphereAround(state, caster) && !sphereAround(state, target) &&
    !antimagicAt(state, target.zoneId) &&
    !prismaticBarrier(state, caster.zoneId, target.zoneId, 6);
}

type ReactionSpell = "shield" | "hellish_rebuke" | "feather_fall";

export function spellReactionSlots(state: CombatState, actor: Combatant, character: Character, spell: ReactionSpell, metamagic?: ReactionMetamagic) {
  if (!canReact(actor) || actor.rage || actor.wildShape || (isSilenced(state, actor) && metamagic !== "subtle") ||
      antimagicAt(state, actor.zoneId) || combatConditions(actor).includes("feebleminded") || state.timeStop ||
      (metamagic && !canUseMetamagic(character, SPELLS[spell], metamagic))) return [];
   if (spell === "shield") return actor.shielded ? [] : shieldSpellSlots(character);
   const slots = characterSpells(character).some(({ key }) => key === spell) ? combatSpellSlotLevels(character, SPELLS[spell]) : [];
   const innate = spell === "hellish_rebuke" && character.lineage?.key === "tiefling" && character.level >= 3 &&
     !character.supplies?.infernalRebukeSpent;
   return innate ? [0, ...slots] : slots;
}

export function spendReactionSpell(state: CombatState, actor: Combatant, caster: Character, spell: ReactionSpell,
  slotLevel: number, metamagic?: ReactionMetamagic) {
  if (!spellReactionSlots(state, actor, caster, spell, metamagic).includes(slotLevel)) return fail("That reaction slot or Metamagic option is unavailable.");
   const innate = slotLevel === 0;
   const spent = innate ? { ok: true as const, character: caster } : spendSpellSlot(caster, slotLevel);
   if (!spent.ok || (!metamagic && !innate)) return spent;
  const supplies = characterSupplies(spent.character);
  return { ...spent, character: { ...spent.character, supplies: { ...supplies, revision: supplies.revision + 1,
     ...(innate && { infernalRebukeSpent: true as const }),
     ...(metamagic && { sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + metamagicCost(metamagic, innate ? 2 : slotLevel) }),
  } } };
}

export function offerHellishRebuke(before: CombatState, after: CombatState, sourceId: string, targetId: string, character: Character) {
  const previous = before.combatants.find(({ id }) => id === targetId);
  const caster = after.combatants.find(({ id }) => id === targetId);
  const source = after.combatants.find(({ id }) => id === sourceId);
   if (!after.active || after.pendingShield || after.pendingReaction || !previous || !caster || !character.playerId ||
     caster.kind !== "pc" || !source || source.id === caster.id ||
    !isCombatTarget(source) || !canReachReactionTarget(after, caster, source) || !canSeeCombatant(after, caster, source) ||
    !spellReactionSlots(after, { ...caster, reactionSpent: previous.reactionSpent }, character, "hellish_rebuke").length) return after;
  const refresh = combatTurn(before).id !== combatTurn(after).id && after.combatants[after.turnIndex]?.id === targetId;
  return { ...after, pendingReaction: { kind: "hellish-rebuke" as const, id: randomId(), attackerId: sourceId, targetId,
    ...(refresh && { refresh: true as const }) } };
}

export type DamageReactionOffer = ((
  state: CombatState, sourceId: string, hits: readonly { targetId: string; damage?: number; attackTarget?: true }[],
  continuation?: DamageReactionContinuation,
) => CombatState) & { findHero?: (id: string) => Character | null | undefined };

export function canRetaliate(state: CombatState, hero: Character, sourceId: string) {
  const actor = state.combatants.find(entry => entry.id === hero.id);
  const source = state.combatants.find(entry => entry.id === sourceId);
  return Boolean(state.active && !state.timeStop && !state.turn?.pendingAttack && hero.playerId && isBerserker(hero, 14) &&
    actor?.kind === "pc" && !actor.wildShape && canReact(actor) && source?.kind === "monster" &&
    source.hp > 0 && isCombatTarget(source) && canTargetCombatant(state, actor, source) &&
    !(actor.zoneId && source.zoneId && lifeShellBlocks(state, actor, actor.zoneId, source.zoneId)) &&
    (encounterEffectDistance(state, actor, source) ?? 5) <= 5);
}

export function canGiantKiller(state: CombatState, hero: Character, sourceId: string) {
  const actor = state.combatants.find(entry => entry.id === hero.id);
  const source = state.combatants.find(entry => entry.id === sourceId);
  const size = source && (source.size ?? monsterStats(source)?.size);
  return Boolean(state.active && state.layout && !state.timeStop && !state.turn?.pendingAttack && hero.playerId &&
    huntersPrey(hero) === "giant_killer" && actor?.kind === "pc" && !actor.wildShape && canReact(actor) &&
    source?.kind === "monster" && source.hp > 0 && size && ["Large", "Huge", "Gargantuan"].includes(size) &&
    isCombatTarget(source) && (encounterEffectDistance(state, actor, source) ?? Infinity) <= 5 &&
    canSeeCombatant(state, actor, source) && canTargetCombatant(state, actor, source));
}

export function offerDamageReactions(
  state: CombatState, sourceId: string, targets: readonly string[], findCharacter: (id: string) => Character | null | undefined,
  continuation?: DamageReactionContinuation, attackTargetId?: string,
): CombatState {
  const hunter = attackTargetId && findCharacter(attackTargetId);
  if (hunter && !state.pendingReaction && !state.pendingShield && canGiantKiller(state, hunter, sourceId)) {
    return { ...state, pendingReaction: { kind: "retaliation", id: randomId(), attackerId: sourceId, targetId: hunter.id,
      continuation, giantKiller: { tookDamage: targets.includes(hunter.id) } } };
  }
  const damaged = new Set(targets);
  const recipients = state.combatants.filter(({ id, kind }) => kind === "pc" && id !== sourceId && damaged.has(id)).map(({ id }) => id);
  for (const [index, targetId] of recipients.entries()) {
    const character = findCharacter(targetId);
    if (!character) continue;
    if (!state.pendingReaction && !state.pendingShield && canRetaliate(state, character, sourceId)) {
      return { ...state, pendingReaction: { kind: "retaliation", id: randomId(), attackerId: sourceId, targetId,
        continuation, remainingTargets: recipients.slice(index + 1) } };
    }
    const offered = offerHellishRebuke(state, state, sourceId, targetId, character);
    if (offered !== state && offered.pendingReaction?.kind === "hellish-rebuke") {
      return { ...offered, pendingReaction: {
        ...offered.pendingReaction, continuation, remainingTargets: recipients.slice(index + 1),
      } };
    }
  }
  return state;
}

/** Damage has already landed; the saved pairs are only the unoffered reaction windows. */
export function offerDamageEvents(
  state: CombatState, events: readonly { sourceId?: string; targetId: string; damage?: number }[],
  offer: DamageReactionOffer | undefined, continuation?: DamageReactionContinuation,
): CombatState {
  if (!offer) return state;
  const heroes = new Set(state.combatants.filter(({ kind }) => kind === "pc").map(({ id }) => id));
  const sources = new Set(state.combatants.filter(isCombatTarget).map(({ id }) => id));
  const pairs: { sourceId: string; targetId: string }[] = [];
  for (const { sourceId, targetId, damage } of events) {
    if (sourceId && sources.has(sourceId) && sourceId !== targetId && (damage ?? 0) > 0 && heroes.has(targetId) &&
      !pairs.some((pair) => pair.sourceId === sourceId && pair.targetId === targetId)) pairs.push({ sourceId, targetId });
  }
  for (const [index, { sourceId, targetId }] of pairs.entries()) {
    const next = offer(state, sourceId, [{ targetId, damage: 1 }], continuation);
    if (next !== state && (next.pendingReaction?.kind === "hellish-rebuke" || next.pendingReaction?.kind === "retaliation")) return {
      ...next, pendingReaction: { ...next.pendingReaction, remainingDamage: pairs.slice(index + 1) },
    };
  }
  return state;
}

export function validFeatherFall(state: CombatState, caster: Character, falling: Extract<MagicReaction, { kind: "feather-fall" }>["falling"]) {
  const reactor = state.combatants.find(({ id }) => id === caster.id);
  return reactor && validFalls(state, falling) && caster.playerId && ([undefined, "distant", "subtle"] as const).some(metamagic =>
    spellReactionSlots(state, reactor, caster, "feather_fall", metamagic).length && featherFallTargets(state, reactor, falling, metamagic).length);
}

export function offerFeatherFall(state: CombatState, caster: Character, falling: Extract<MagicReaction, { kind: "feather-fall" }>["falling"]) {
  if (state.pendingReaction || !validFeatherFall(state, caster, falling)) {
    return fail("Choose an eligible Feather Fall caster and falling creatures in the encounter.");
  }
  return { ok: true as const, state: { ...state, pendingReaction: { kind: "feather-fall" as const, id: randomId(), targetId: caster.id, falling } } };
}

export function featherFallTargets(state: CombatState, caster: Combatant, falling: Extract<MagicReaction, { kind: "feather-fall" }>["falling"],
  metamagic?: ReactionMetamagic) {
  const range = metamagic === "distant" ? 120 : 60;
  return state.combatants.filter(target => falling.some(fall => fall.targetId === target.id) && canReachReactionTarget(state, caster, target, range));
}

export function landCreature(state: CombatState, target: Combatant, feet: number, rng: Rng, reduction = 0, deferFocus = false) {
  const dice = Math.min(20, Math.floor(feet / 10));
  if (!dice) return { target, damage: 0 };
  const amount = Math.max(0, rollDice(dice, 6, 0, rng).total - reduction);
  if (!amount) return { target, damage: 0 };
  const impact = resolveCombatDamage(target, amount, false, rng, "bludgeoning", state, undefined, undefined, false, false,
    deferFocus ? "defer" : undefined);
  const prone = !impact.damage || monsterProneImmune(target) ? impact.target.conditions : [...new Set([...impact.target.conditions, "prone"])];
  return { ...impact, target: { ...impact.target, conditions: prone } };
}

function monsterProneImmune(target: Combatant) {
  return monsterStats(target)?.conditionImmunities?.includes("prone");
}

type SlowFall = Extract<PendingCombatReaction, { kind: "slow-fall" }>;
type FindHero = (id: string) => Character | null | undefined;

function slowFallEligible(state: CombatState, fall: SlowFall["falling"][number], find: FindHero) {
  const actor = state.combatants.find(({ id }) => id === fall.targetId);
  const hero = actor?.kind === "pc" && actor.playerId ? find(actor.id) : undefined;
  return Boolean(fall.feet >= 10 && actor && hero?.playerId === actor.playerId && hero?.className === "monk" &&
    hero.level >= 4 && !actor.wildShape && canReact(actor));
}

function validFalls(state: CombatState, falling: SlowFall["falling"]) {
  return state.active && !state.timeStop && !state.turn?.pendingAttack && !state.turn?.proposal && !state.pendingShield &&
    new Set(falling.map(({ targetId }) => targetId)).size === falling.length &&
    falling.every(({ targetId }) => state.combatants.some((actor) => actor.id === targetId && isCombatTarget(actor)));
}

export function validSlowFall(state: CombatState, prompt: SlowFall, find: FindHero) {
  const { falling, accepted, targetId } = prompt;
  const index = falling.findIndex((entry) => entry.targetId === targetId);
  return index >= 0 && validFalls(state, falling) && slowFallEligible(state, falling[index], find) &&
    new Set(accepted).size === accepted.length && accepted.every((id) =>
      falling.slice(0, index).some((fall) => fall.targetId === id && slowFallEligible(state, fall, find)));
}

// Collect all reaction choices before rolling any damage. The current target is the saved cursor.
function landGroup(state: CombatState, falling: SlowFall["falling"], find: FindHero, rng: Rng,
  start = 0, accepted: string[] = []) {
  const waiting = falling.slice(start).find((fall) => slowFallEligible(state, fall, find));
  if (waiting) {
    const pendingReaction: SlowFall = { kind: "slow-fall", id: randomId(), targetId: waiting.targetId, falling, accepted };
    return { state: { ...state, pendingReaction }, summary: "Waiting for a Slow Fall reaction." };
  }
  const lines: string[] = [];
  const hits = [];
  let next = state;
  for (const { targetId, feet } of falling) {
    const actor = next.combatants.find(({ id }) => id === targetId)!;
    const reduction = accepted.includes(targetId) ? 5 * find(targetId)!.level : 0;
    const result = landCreature(next, reduction ? { ...actor, reactionSpent: true } : actor, feet, rng, reduction, true);
    if (actor.kind === "pc" && result.damage > 0) hits.push({ targetId, damage: result.damage });
    next = replace(next, result.target);
    lines.push(`${actor.name} ${reduction ? "uses Slow Fall and " : ""}takes ${result.damage} falling damage.` +
      ("relentlessRage" in result ? describeDamageEffects(actor.name, result) : ""));
  }
  const checked = checkGroupFocus(reconcileSpellConditions(next), hits, 0, rng, find);
  if (checked.log) lines.push(checked.log);
  return { state: checked.state, summary: lines.join(" ") };
}

export function resolveFall(state: CombatState, falling: SlowFall["falling"], find: FindHero, rng: Rng = defaultRng) {
  if (state.pendingReaction || !validFalls(state, falling)) return fail("Choose falling creatures between combat rolls.");
  for (const actor of state.combatants) {
    const hero = actor.kind === "pc" && find(actor.id);
    if (!hero) continue;
    const offered = offerFeatherFall(state, hero, falling);
    if (offered.ok) return { ...offered, summary: `${hero.name} can cast Feather Fall or pass.` };
  }
  return { ok: true as const, ...landGroup(state, falling, find, rng) };
}

export function respondSlowFall(state: CombatState, input: CombatReactionInput, find: FindHero, rng: Rng = defaultRng) {
  const prompt = state.pendingReaction;
  if (prompt?.kind !== "slow-fall" || input.id !== prompt.id || !validSlowFall(state, prompt, find) ||
    (input.response !== "slow-fall" && input.response !== "pass")) return fail("Choose Slow Fall or pass.");
  const start = prompt.falling.findIndex(({ targetId }) => targetId === prompt.targetId) + 1;
  const accepted = input.response === "slow-fall" ? [...prompt.accepted, prompt.targetId] : prompt.accepted;
  return { ok: true as const, caster: undefined, ...landGroup({ ...state, pendingReaction: undefined }, prompt.falling, find, rng, start, accepted) };
}

export function prepareMagicReaction(state: CombatState, caster: Character, prompt: MagicReaction, input: CombatReactionInput) {
  const actor = state.combatants.find(({ id }) => id === caster.id);
  if (!actor || actor.id !== prompt.targetId || input.id !== prompt.id || (input.response !== "cast" && input.response !== "pass")) {
    return fail("Choose whether to cast the offered reaction spell or pass.");
  }
  const feather = prompt.kind === "feather-fall";
  const key: "feather_fall" | "hellish_rebuke" = feather ? "feather_fall" : "hellish_rebuke";
  if (input.response === "pass") return { ok: true as const, actor, key, caster: undefined };
   const spent = spendReactionSpell(state, actor, caster, key, input.slotLevel, input.metamagic);
   if (!spent.ok) return spent;
  if (prompt.kind === "feather-fall") {
     const eligible = featherFallTargets(state, actor, prompt.falling, input.metamagic);
    const protectedIds = new Set(input.protectedIds ?? eligible.slice(0, 5).map(({ id }) => id));
    if (!protectedIds.size || protectedIds.size > 5 || (input.protectedIds && protectedIds.size !== input.protectedIds.length) ||
      [...protectedIds].some((id) => !eligible.some((target) => target.id === id))) return fail("Choose up to five falling creatures in range.");
    return { ok: true as const, actor, key, caster: spent.character, protectedIds };
  }
  const target = state.combatants.find(({ id }) => id === prompt.attackerId);
   const dc = input.slotLevel === 0 ? 8 + caster.proficiencyBonus + abilityModifier(caster.abilities.cha) : spellSaveDC(caster, SPELLS.hellish_rebuke);
  if (!target || !isCombatTarget(target) || dc === null || !canReachReactionTarget(state, actor, target) || !canSeeCombatant(state, actor, target)) {
    return fail("The attacker is no longer a valid target.");
  }
   return { ok: true as const, actor, key, caster: spent.character, rebuke: { target, dc, slotLevel: input.slotLevel || 2 } };
}

export function validEmpoweredRebuke(state: CombatState, caster: Character, prompt: Extract<MagicReaction, { kind: "hellish-rebuke" }>) {
  const held = prompt.empowered;
  if (!held || !caster.playerId) return false;
  const prepared = prepareMagicReaction(state, caster, prompt, { id: prompt.id, response: "cast",
    slotLevel: held.slot, metamagic: held.metamagic });
  return prepared.ok && prepared.rebuke && held.dice.length === 1 + prepared.rebuke.slotLevel &&
    held.dice.every(face => Number.isInteger(face) && face >= 1 && face <= 10) &&
    !globeBlocks(state, prepared.actor.zoneId, prepared.rebuke.target.zoneId, 1) &&
    canEmpowerSpell(caster, "hellish_rebuke", held.metamagic, prepared.rebuke.slotLevel);
}

export function resolveMagicReaction(state: CombatState, caster: Character, prompt: MagicReaction, input: CombatReactionInput,
   dexteritySave: (target: Combatant) => number, rng: Rng = defaultRng, interrupted = false,
   find: FindHero = () => undefined,
) {
   const held = prompt.kind === "hellish-rebuke" ? prompt.empowered : undefined;
   let rerolls: number[] = [];
   if (held && prompt.kind === "hellish-rebuke") {
     if ((input.response !== "pass" && input.response !== "empower-spell") || !validEmpoweredRebuke(state, caster, prompt)) {
       return fail("Choose whether to reroll the held Hellish Rebuke damage.");
     }
     rerolls = input.response === "empower-spell" ? input.dice : [];
     if (rerolls.length > empoweredDiceLimit(caster) || new Set(rerolls).size !== rerolls.length ||
       rerolls.some(index => held.dice[index] === undefined)) return fail("Choose eligible dice to reroll.");
     input = { id: prompt.id, response: "cast", slotLevel: held.slot, metamagic: held.metamagic };
   }
   const prepared = prepareMagicReaction(state, caster, prompt, input);
   if (!prepared.ok) return prepared;
    const { actor, key, protectedIds, rebuke } = prepared;
    let updatedCaster = prepared.caster;
   let next: CombatState = { ...state, pendingReaction: undefined };
   const metamagic = input.response === "cast" ? input.metamagic : undefined;
   const casting = `${SPELLS[key].name}${metamagic ? ` with ${METAMAGIC[metamagic].name}` : ""}`;
   const summary = [`${actor.name} ${updatedCaster ? `casts ${casting}${interrupted ? ", but Counterspell stops it" : ""}`
     : `passes on ${SPELLS[key].name}`}.`];
   if (updatedCaster) {
     const visible = breakInvisibility(actor);
     next = replace(next, { ...(metamagic === "subtle" ? visible : revealCombatant(visible)),
       reactionSpent: prompt.kind === "feather-fall" || !prompt.refresh });
   }
   if (prompt.kind === "feather-fall") {
     const safeDescent = extendedRounds(10, metamagic) * 60;
     const falling = prompt.falling.flatMap(({ targetId, feet }) => {
      if (interrupted || !protectedIds?.has(targetId)) return [{ targetId, feet }];
      const name = next.combatants.find(({ id }) => id === targetId)?.name;
      if (feet > safeDescent) {
        summary.push(`Feather Fall expires with ${feet - safeDescent} feet left for ${name}.`);
        return [{ targetId, feet: feet - safeDescent }];
      }
      summary.push(`${name} lands safely.`);
      return [];
    });
    const landed = landGroup(next, falling, find, rng);
    next = landed.state;
    if (landed.summary) summary.push(landed.summary);
   } else if (rebuke && !interrupted) {
     const { target, dc, slotLevel } = rebuke;
     if (globeBlocks(state, actor.zoneId, target.zoneId, 1)) summary.push(`${target.name} is protected by Globe of Invulnerability.`);
     else {
       if (!held && prompt.kind === "hellish-rebuke" && input.response === "cast" && canEmpowerSpell(caster, key, metamagic, slotLevel)) {
         const empowered = { slot: input.slotLevel, metamagic, dice: rollDice(1 + slotLevel, 10, 0, rng).rolls };
         return { ok: true as const, state: { ...state, pendingReaction: { ...prompt, id: randomId(), empowered } },
           summary: `${actor.name} rolls Hellish Rebuke damage and can use Empowered Spell.`, waiting: true as const };
       }
       const rolled = automaticallyFailsCombatSave(target, "dex") ? null : combatSavingThrow(state, target, {
        ability: "dex", dc, modifier: dexteritySave(target) + auraOfProtectionBonus(state, target),
        mode: damageSaveMode(target, "dex", "fire", true, false, actor, state), rng, lucky: hasHalflingLuck(target.lineage),
      });
      const check = useLegendaryResistance(target, rolled);
       const total = held ? held.dice.reduce((sum, face, index) => sum + (rerolls.includes(index) ? rollDie(10, rng) : face), 0)
         : rollDice(1 + slotLevel, 10, 0, rng).total;
       if (rerolls.length && updatedCaster) {
         const supplies = characterSupplies(updatedCaster);
         updatedCaster = { ...updatedCaster, supplies: { ...supplies, revision: supplies.revision + 1,
           sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + METAMAGIC.empowered.cost } };
         summary.push(`${actor.name} uses Empowered Spell.`);
       }
       const damage = damageForSavingThrow(target, "dex", total, check.success, true);
      const impact = resolveCombatDamage(check.target, damage, false, rng, "fire", next);
      next = replace(next, impact.target);
      summary.push(`${target.name} takes ${impact.damage} fire damage.`);
    }
  }
  return { ok: true as const, state: reconcileSpellConditions(next), summary: summary.join(" "), caster: updatedCaster };
}
