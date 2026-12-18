import {
  campaignProgress, type CampaignPlay, type CampaignProgress, type Character, type CombatState, type ExplorationSpellEffect,
  type SummonCast, type SummonJournalAction, type SummonMember,
} from "@dnd/shared";
import { isSummoningSpell, monsterStats, SPELLS, summonCommandRange, summonMembers, summonStats, turnsHostile, undeadLimit,
  undeadSummon, validSummonRoster } from "@dnd/rules-engine";

const fail = (error: string) => ({ ok: false as const, error });

type SummonSetup = {
  members?: SummonMember[];
  renewedIds?: Set<string>;
  summary?: string;
};

export function prepareJournalSummons(progress: CampaignProgress, spell: string, casterId: string, cast: SummonCast | undefined,
  slot: number, minute: number, newId: () => string,
): { ok: true; setup: SummonSetup } | { ok: false; error: string } {
  if (isSummoningSpell(spell) !== Boolean(cast) || (cast && cast.spell !== spell)) return fail("Provide matching summoning options.");
  if (!cast) return { ok: true, setup: {} };
  const owned = (progress.explorationSpells ?? []).filter((effect) => effect.casterId === casterId && effect.spell === spell);
  if ("operation" in cast && cast.operation.mode === "renew") {
    const ids = new Set(cast.operation.memberIds);
    const selected = owned.flatMap(({ summons }) => summons ?? []).filter((member) =>
      ids.has(member.id) && (member.controlledUntilMinute ?? 0) > minute);
    const limit = undeadLimit(cast.spell, slot, selected.map((member) => member.kind === "creature" ? member.profile : "object"), true);
    if (selected.length !== ids.size || ids.size !== cast.operation.memberIds.length || selected.length > limit ||
      !Number.isSafeInteger(minute + 1440)) return fail("Select controlled undead made by this caster, within the slot's limit and before control expires.");
    return { ok: true, setup: { renewedIds: ids, summary: `Control is renewed for 24 hours over ${selected.length} undead.` } };
  }
  if ("operation" in cast && cast.operation.mode === "create") {
    const recorded = new Set((progress.explorationSpells ?? []).flatMap(({ summons }) => summons ?? [])
      .flatMap(({ remains }) => remains ? [remains.toLowerCase()] : []));
    if (cast.operation.bodies.some(({ remains }) => recorded.has(remains.toLowerCase()))) return fail("Those remains have already been animated.");
  }
  const roster = summonMembers(cast, slot, newId, minute);
  return roster.ok ? { ok: true, setup: { members: roster.members, summary: `${roster.members.length} ${roster.members.length === 1 ? "creature joins" : "creatures join"} the caster.` } } : roster;
}

export function breakJournalFocus(effect: ExplorationSpellEffect): ExplorationSpellEffect[] {
  return turnsHostile(effect.spell) && effect.summons?.length
    ? [{ ...effect, concentration: undefined, summonsHostile: true, summons: effect.summons.map((member) => ({ ...member, instruction: undefined })) }]
    : [];
}

export function validJournalSummons(effect: ExplorationSpellEffect, now: number) {
  const { spell, summons, summonsHostile, concentration, expiresMinute } = effect;
  if (isSummoningSpell(spell) !== Boolean(summons)) return false;
  if (!summons || !isSummoningSpell(spell)) return !summonsHostile;
  const undead = undeadSummon(spell);
  if (undead !== (expiresMinute === null) || (summonsHostile && (!turnsHostile(spell) || concentration))) return false;
  if (new Set(summons.map(({ id }) => id)).size !== summons.length) return false;
  return validSummonRoster(spell, effect.slotLevel ?? SPELLS[spell].level, summons) && summons.every((member) =>
    (member.controlledUntilMinute !== undefined) === undead && Boolean(member.remains) === undead &&
      (member.controlledUntilMinute ?? now) - now <= 1440);
}

export function resolveSummonJournal(progress: CampaignProgress, action: SummonJournalAction, caster?: Character) {
  const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  const effects = progress.explorationSpells ?? [];
  const effect = effects.find(({ id }) => id === action.effectId);
  if (!effect?.summons || !isSummoningSpell(effect.spell)) return fail("Choose a recorded cohort.");
  const { event } = action;
  const controls = caster?.id === effect.casterId && caster.hp > 0 && !caster.supplies?.contactMadness && !effect.summonsHostile;
  const update = (members: SummonMember[], log: string) => ({
    ok: true as const, log: `**${SPELLS[effect.spell].name}.** ${log}`, progress: { ...progress, revision: progress.revision + 1,
      explorationSpells: effects.flatMap((entry) => entry !== effect ? [entry] : members.length ? [{ ...effect, summons: members }] : []) },
  });
  if (event.type === "order") {
    const ids = new Set(event.memberIds);
    const selected = effect.summons.filter((member) => ids.has(member.id) && (member.controlledUntilMinute ?? Infinity) > now);
    const range = summonCommandRange(effect.spell);
    if (!controls || ids.size !== event.memberIds.length || ids.size !== selected.length ||
      (range !== undefined && (event.farthestFeet === undefined || event.farthestFeet > range))) {
      return fail("Select your controlled creatures and confirm they can receive the order in range.");
    }
    return update(effect.summons.map((member) => ids.has(member.id) ? { ...member, instruction: event.instruction } : member),
      `An order is given to ${selected.map(({ name }) => name).join(", ")}.`);
  }
  const member = effect.summons.find(({ id }) => id === event.memberId);
  if (!member) return fail("Choose a living creature in the cohort.");
  if (event.type === "dismiss-insect") {
    if (effect.spell !== "giant_insect" || !controls) return fail("Only the caster can dismiss its Giant Insect effect.");
    return update(effect.summons.filter((entry) => entry !== member), `${member.name} reverts to its natural size.`);
  }
  const hp = member.hp - event.damage;
  return update(effect.summons.flatMap((entry) => entry !== member ? [entry] : hp > 0 ? [{ ...entry, hp }] : []),
    `${member.name} takes ${event.damage} damage${hp <= 0 ? " and drops to 0 hit points" : ""}.`);
}

/** Keep journal creatures' HP and broken concentration in sync when a combat is saved. */
export function syncSummonJournal(play: CampaignPlay, state: CombatState): CampaignPlay {
  if (!state.combatants.some(({ summoned }) => summoned)) return play;
  const deployed = new Map(state.combatants.flatMap((actor) => actor.summoned ? [[actor.summoned.memberId, actor] as const] : []));
  const current = campaignProgress(play);
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  let changed = false;
  const original = current.explorationSpells ?? [];
  const recorded = new Set(original.flatMap(({ summons }) => summons?.map(({ id }) => id) ?? []));
  const spellCompanions = current.spellCompanions?.map(companion => {
    if (companion.kind === "awakened" || companion.status !== "present") return companion;
    const actor = deployed.get(companion.id);
    if (companion.kind === "steed") {
      if (actor?.summoned?.spell !== "find_steed") return companion;
      const maximum = monsterStats(actor)?.hp ?? actor.maxHp;
      const hp = Math.min(maximum, Math.max(1, actor.hp - (actor.aid?.amount ?? 0)));
      if (actor.hp <= 0) {
        changed = true;
        return { ...companion, status: "lost" as const, hp: undefined };
      }
      const stored = hp === maximum ? undefined : hp;
      if (stored === companion.hp) return companion;
      changed = true;
      return { ...companion, hp: stored };
    }
    if (actor?.summoned?.spell !== "find_familiar") return companion;
    if (actor.hp <= 0) {
      changed = true;
      return { ...companion, status: "lost" as const, hp: undefined, shape: undefined,
        lastScareDay: actor.summoned.familiarScareSpent ? Math.floor(now / 1440) : companion.lastScareDay };
    }
    const maximum = monsterStats(actor)?.hp ?? actor.maxHp;
    const remaining = Math.min(maximum, Math.max(1, actor.hp - (actor.aid?.amount ?? 0)));
    const hp = remaining === maximum ? undefined : remaining;
    const shape = actor.summoned.familiarShape;
    const lastScareDay = actor.summoned.familiarScareSpent ? Math.floor(now / 1440) : companion.lastScareDay;
    if (hp === companion.hp && shape === companion.shape && lastScareDay === companion.lastScareDay) return companion;
    changed = true;
    return { ...companion, hp, shape, lastScareDay };
  });
  const explorationSpells = original.flatMap((effect) => {
    if (!effect.summons) return [effect];
    let hostile = effect.summonsHostile;
    let expiresMinute = effect.expiresMinute;
    const summons = effect.summons.flatMap((member) => {
      const actor = deployed.get(member.id);
      if (!actor) return [member];
      if (actor.summoned?.hostile) hostile = true;
      if (actor.withdrawn || actor.hp <= 0) return [];
      if (!state.active && expiresMinute !== null && actor.summoned?.expiresRound !== undefined) {
        expiresMinute = Math.min(expiresMinute, now + Math.ceil((actor.summoned.expiresRound - state.round) / 10));
      }
      const hp = Math.min(summonStats(member)?.hp ?? actor.hp, Math.max(1, actor.hp - (actor.aid?.amount ?? 0)));
      return [hp === member.hp ? member : { ...member, hp }];
    });
    if (summons.length === effect.summons.length && summons.every((member, index) => member === effect.summons![index]) &&
      hostile === effect.summonsHostile && expiresMinute === effect.expiresMinute) return [effect];
    changed = true;
    return summons.length ? [{ ...effect, expiresMinute, summons, summonsHostile: hostile, concentration: hostile ? undefined : effect.concentration }] : [];
  });
  if (!state.active) {
    for (const caster of state.combatants) {
      const focus = caster.concentration;
      if (!focus || !isSummoningSpell(focus.spell) || caster.hp <= 0 || caster.withdrawn || explorationSpells.length >= 100) continue;
      const expiresMinute = now + Math.ceil((focus.expiresRound - state.round) / 10);
      if (!Number.isSafeInteger(expiresMinute) || expiresMinute <= now) continue;
      const summons = state.combatants.flatMap((actor): SummonMember[] => {
        const member = actor.summoned;
        if (!member || member.concentrationId !== focus.id || recorded.has(member.memberId) || actor.hp <= 0 || actor.withdrawn) return [];
        const stats = monsterStats(actor);
        if (!stats) return [];
        const info = { id: member.memberId, name: actor.name, hp: Math.min(stats.hp, Math.max(1, actor.hp - (actor.aid?.amount ?? 0))) };
        return member.object ? [{ ...info, kind: "object", object: member.object }] : [{ ...info, kind: "creature", profile: stats.key }];
      });
      if (!summons.length) continue;
      const spell = focus.spell;
      explorationSpells.push({ id: focus.id, spell, casterId: caster.id, areaId: null, target: `${caster.name}'s summoned creatures`,
        summons, expiresMinute, concentration: true,
        slotLevel: focus.slotLevel !== undefined && focus.slotLevel > SPELLS[spell].level ? focus.slotLevel : undefined });
      changed = true;
    }
  }
  return changed ? { ...play, progress: { ...current, explorationSpells, spellCompanions, revision: current.revision + 1 } } : play;
}
