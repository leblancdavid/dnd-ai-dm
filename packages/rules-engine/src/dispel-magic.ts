import type { Character, CombatState, SpellArea, SpellKey } from "@dnd/shared";
import type { Rng } from "./dice";
import { removeAid } from "./combat";
import { zoneDistance } from "./encounter-layout";
import { applyHasteLethargy, reconcileSpellConditions } from "./spell-conditions";
import { SPELLS, spellInterruptionCheck } from "./spells";

const wards = new Set<SpellKey>(["shield_of_faith", "blur", "expeditious_retreat", "protection_from_energy", "true_strike",
  "guidance", "resistance", "barkskin", "protection_from_evil_and_good", "divine_favor", "stoneskin", "hunters_mark"]);

export function dispelCreature(state: CombatState, caster: Character, targetId: string, slotLevel: number, rng?: Rng) {
  const outcomes = new Map<string, { spell: SpellKey; ended: boolean; check?: ReturnType<typeof spellInterruptionCheck> }>();
  const attempt = (key: string, spell: SpellKey, castLevel = SPELLS[spell].level) => {
    const known = outcomes.get(key);
    if (known) return known.ended;
    const check = spellInterruptionCheck(caster, slotLevel, castLevel, rng);
    const ended = check?.success ?? true;
    outcomes.set(key, { spell, ended, check });
    return ended;
  };
  const combatants = state.combatants.map((actor) => {
    const concentration = actor.concentration;
    let next = concentration?.targetId === targetId && wards.has(concentration.spell) &&
      attempt(concentration.id, concentration.spell, concentration.slotLevel) ? { ...actor, concentration: undefined } : actor;
    if (actor.id === targetId) {
      const effects = actor.spellConditions?.filter((effect) => !attempt(
        effect.concentrationId ?? `${effect.spell}:${effect.sourceId}`, effect.spell, effect.slotLevel,
      ));
       const timed = actor.timedEffects?.filter((effect) => effect.spell === "haste" || !attempt(
        `${effect.spell}:${effect.sourceId}`, effect.spell, effect.slotLevel,
      ));
      const heroism = actor.heroism?.filter((effect) => {
        const level = state.combatants.find(({ id }) => id === effect.sourceId)?.concentration?.slotLevel;
        return !attempt(effect.concentrationId, "heroism", level);
      });
       next = { ...next, spellConditions: effects?.length ? effects : undefined, timedEffects: timed?.length ? timed : undefined,
         heroism: heroism?.length ? heroism : undefined };
       next = applyHasteLethargy(state, actor, next);
       if (actor.mirrorImage && attempt("mirror_image", "mirror_image")) next = { ...next, mirrorImage: undefined };
      if (actor.aid && attempt("aid", "aid", 1 + Math.floor(actor.aid.amount / 5))) next = removeAid(next);
      if (actor.deathWardExpiresRound !== undefined && attempt("death_ward", "death_ward")) {
        next = { ...next, deathWardExpiresRound: undefined };
      }
    }
    return next;
  });
  return { state: reconcileSpellConditions({ ...state, combatants }), outcomes: [...outcomes.values()] };
}

export function dispelAreaTargets(state: CombatState, casterId: string) {
  const layout = state.layout;
  const from = state.combatants.find(({ id }) => id === casterId)?.zoneId;
  return layout && from ? (state.spellAreas ?? []).filter((area) => area.expiresRound > state.round &&
    zoneDistance(layout, from, area.originId, true) <= 120) : [];
}

export function dispelArea(state: CombatState, caster: Character, target: Pick<SpellArea, "spell" | "sourceId" | "originId">,
  slotLevel: number, rng?: Rng,
) {
  const area = dispelAreaTargets(state, caster.id).find(({ spell, sourceId, originId }) =>
    spell === target.spell && sourceId === target.sourceId && originId === target.originId);
  if (!area) return { ok: false as const, error: "Choose an active area spell within 120 feet and a clear path." };
  const check = spellInterruptionCheck(caster, slotLevel, area.slotLevel, rng);
  const ended = check?.success ?? true;
  const next = ended ? reconcileSpellConditions({
    ...state,
    spellAreas: state.spellAreas?.filter((effect) => effect !== area),
    combatants: state.combatants.map((actor) => actor.id === area.sourceId && area.concentrationId &&
      actor.concentration?.id === area.concentrationId ? { ...actor, concentration: undefined } : actor),
  }) : state;
  return { ok: true as const, state: next, outcome: { spell: area.spell, ended, check } };
}
