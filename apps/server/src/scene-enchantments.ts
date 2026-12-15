import { DOMINATION_SPELLS, SCENE_ENCHANTMENT_SPELLS, type EnchantmentActionSchema, type ExplorationSpellEffect,
  type InfluenceSpell } from "@dnd/shared";
import { rollDice, savingThrow, SPELLS, type Rng } from "@dnd/rules-engine";
import type { z } from "zod";

const day = 1440;
const year = 365 * day;
const enchantments = new Set<string>(SCENE_ENCHANTMENT_SPELLS);
const domination = new Set<string>(DOMINATION_SPELLS);
const sameName = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
const fail = (error: string) => ({ ok: false as const, error });

export function isSceneEnchantment(spell: string): boolean {
  return enchantments.has(spell);
}

export function enchantmentDuration(spell: string, slot: number): number | undefined {
  switch (spell) {
    case "geas": return slot === 9 ? 0 : slot >= 7 ? year : 30 * day;
    case "dominate_beast": return slot >= 7 ? 480 : slot === 6 ? 60 : slot === 5 ? 10 : 1;
    case "dominate_person": return slot >= 8 ? 480 : slot === 7 ? 60 : slot === 6 ? 10 : 1;
    case "dominate_monster": return slot === 9 ? 480 : 60;
  }
}

export function enchantmentError(details: InfluenceSpell | undefined, slot: number) {
  if ((details?.spell === "animal_friendship" || details?.spell === "charm_person") && details.targets.length > slot) {
    return `This slot can affect up to ${slot} creatures.`;
  }
  if (details?.spell === "modify_memory") {
    const limit = [day, 7 * day, 30 * day, year, Infinity][slot - 5];
    if (limit === undefined || details.eventAgeMinutes > limit) return "This slot cannot change an event that old.";
  }
  if (details?.spell === "calm_emotions" &&
    Boolean(details.toward) !== details.targets.some(({ mode }) => mode === "indifference")) {
    return "Name whom affected creatures become indifferent toward, only when choosing indifference.";
  }
}

export function enduringEnchantment(spell: string, slot?: number, memoryCommitted?: true): boolean {
  return (spell === "geas" && slot === 9) || (spell === "modify_memory" && Boolean(memoryCommitted));
}

export function validEnchantmentState(effect: ExplorationSpellEffect, now: number) {
  const { influence, memoryCommitted, geasViolationDay, auraSubjects, expiresMinute } = effect;
  if (memoryCommitted && (effect.spell !== "modify_memory" || expiresMinute !== null || effect.concentration)) return false;
  if (geasViolationDay !== undefined && (effect.spell !== "geas" || geasViolationDay > Math.floor(now / day))) return false;
  if (influence?.spell === "antipathy_sympathy" && influence.focus.kind !== "area" && effect.areaId !== null) return false;
  if (auraSubjects && (influence?.spell !== "antipathy_sympathy" ||
    new Set(auraSubjects.map(({ name }) => name.toLowerCase())).size !== auraSubjects.length ||
    auraSubjects.some(({ lastSaveMinute, dailyFromMinute }) => !Number.isSafeInteger(lastSaveMinute) ||
      !Number.isSafeInteger(dailyFromMinute) || dailyFromMinute > lastSaveMinute || lastSaveMinute > now))) return false;
  if (isSceneEnchantment(effect.spell) && effect.spell !== "antipathy_sympathy" && !effect.affectedNames?.length) return false;
  return !enchantmentError(influence, effect.slotLevel ?? SPELLS[effect.spell].level);
}

type Event = z.infer<typeof EnchantmentActionSchema>["event"];

export function resolveEnchantmentEvent(effect: ExplorationSpellEffect, event: Event, now: number, casterId?: string, rng?: Rng) {
  const details = effect.influence;
  if (!details || !effect.checkDc || !isSceneEnchantment(details.spell)) return fail("Choose an active scene enchantment.");
  const name = SPELLS[details.spell].name;
  const resolved = (log: string, replacement?: ExplorationSpellEffect, detail?: unknown) =>
    ({ ok: true as const, log: `**${name}.** ${log}`, replacement, detail });
  switch (event.type) {
    case "geas-violation": {
      if (details.spell !== "geas") return fail("Choose an active Geas whose command was violated.");
      const today = Math.floor(now / day);
      if (effect.geasViolationDay === today) return fail("This Geas already dealt damage today.");
      const damage = rollDice(5, 10, 0, rng);
      return resolved(`The target takes ${damage.total} psychic damage.`, { ...effect, geasViolationDay: today }, { damage });
    }
    case "memory-complete":
      if (details.spell !== "modify_memory" || effect.memoryCommitted || casterId !== effect.casterId) {
        return fail("Choose the conscious caster's uninterrupted description in progress.");
      }
      return resolved("The description is complete and the revised memory takes hold.",
        { ...effect, concentration: undefined, memoryCommitted: true, expiresMinute: null });
    case "dominate-order":
      if (!(details.spell === "dominate_beast" || details.spell === "dominate_person" || details.spell === "dominate_monster") ||
        casterId !== effect.casterId) return fail("Only the conscious caster can order the dominated creature.");
      return resolved("A telepathic order is issued.", { ...effect, influence: { ...details, order: event.order } });
    case "dominate-damage": {
      if (!domination.has(details.spell)) return fail("Choose an active Dominate spell whose target took damage.");
      const save = savingThrow({ modifier: event.wisdomSaveModifier, dc: effect.checkDc, rng });
      return resolved(save.success ? "The creature breaks free." : "The creature remains dominated.", save.success ? undefined : effect, { save });
    }
    case "aura-save": {
      if (details.spell !== "antipathy_sympathy") return fail("Choose an active Antipathy/Sympathy aura.");
      const subjects = effect.auraSubjects ?? [];
      const prior = subjects.find(({ name }) => sameName(name, event.creature));
      if (event.trigger === "exposure") {
        if (prior?.status === "affected") return fail("This creature is already subject to the aura; apply its effect on exposure.");
        if (prior?.status === "immune" && now <= prior.lastSaveMinute) return fail("This creature is still immune from its last save.");
      } else if (prior?.status !== "affected" || (event.trigger === "harmed by focus" && details.mode !== "sympathy") ||
        (event.trigger === "daily save" && now - prior.dailyFromMinute < day)) {
        return fail("This creature is not eligible for that repeat save.");
      }
      const others = subjects.filter((entry) => entry !== prior &&
        (entry.status === "affected" || now <= entry.lastSaveMinute));
      if (others.length >= 100) return fail("This aura has reached its tracked creature limit.");
      const save = savingThrow({ modifier: event.wisdomSaveModifier, dc: effect.checkDc, rng });
      return resolved(save.success ? "The creature resists and is immune for 1 minute." :
        `The creature is ${details.mode === "antipathy" ? "repelled by" : "drawn toward"} the focus while within range or sight.`,
      { ...effect, auraSubjects: [...others, { name: prior?.name ?? event.creature, status: save.success ? "immune" : "affected",
        lastSaveMinute: now, dailyFromMinute: !prior || event.trigger === "daily save" || event.trigger === "exposure" ? now : prior.dailyFromMinute }] }, { save });
    }
    case "break": {
      const { cause, creature } = event;
      if ((cause === "caster silenced or incapacitated" && details.spell === "enthrall") ||
        (cause === "memory interrupted" && details.spell === "modify_memory" && !effect.memoryCommitted) ||
        (cause === "suicidal order" && details.spell === "geas" && casterId === effect.casterId)) return resolved("The effect ends.");
      const matching = creature && effect.affectedNames?.find((entry) => sameName(entry, creature));
      const target = matching && "targets" in details && details.targets.find(({ name }) => name === matching);
      const allowed = (cause === "party harm" && (details.spell === "animal_friendship" || details.spell === "charm_person")) ||
        (cause === "lost hearing" && details.spell === "enthrall") ||
        (cause === "hostility resumed" && details.spell === "calm_emotions" && target && "mode" in target && target.mode === "indifference");
      if (!allowed || !matching) return fail("Choose an affected creature and an applicable ending condition.");
      const remaining = effect.affectedNames!.filter((entry) => entry !== matching);
      return resolved(details.spell === "charm_person" ? "The creature knows it was charmed." : "One creature is no longer affected.",
        remaining.length ? { ...effect, affectedNames: remaining } : undefined);
    }
  }
}
