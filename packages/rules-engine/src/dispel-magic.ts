import { characterSupplies, type Character, type Combatant, type CombatState, type SpellArea, type SpellKey } from "@dnd/shared";
import { abilityModifier, type Rng } from "./dice";
import { canTakeCombatAction, combatTurn, currentCombatant, removeAid, spendCombatAction } from "./combat";
import { withinTouch } from "./class-features";
import { controlAllows } from "./combat-control";
import { zoneDistance } from "./encounter-layout";
import { applyHasteLethargy, combatConditions, reconcileSpellConditions } from "./spell-conditions";
import { SPELLS, spellInterruptionCheck } from "./spells";
import { sphereAround } from "./defensive-magic";
import { revertWildShape } from "./wild-shape";

const wards = new Set<SpellKey>(["shield_of_faith", "blur", "expeditious_retreat", "protection_from_energy", "true_strike",
  "guidance", "resistance", "barkskin", "protection_from_evil_and_good", "divine_favor", "stoneskin", "hunters_mark",
  "dispel_evil_and_good", "antilife_shell", "resilient_sphere", "holy_aura"]);

export function dispelCreature(state: CombatState, caster: Character, targetId: string, slotLevel: number, rng?: Rng) {
  const outcomes = new Map<string, { spell: SpellKey; ended: boolean; check?: ReturnType<typeof spellInterruptionCheck> }>();
  const combatants = visitCreatureSpells(state, caster.id, targetId, (key, spell, castLevel = SPELLS[spell].level) => {
    const known = outcomes.get(key);
    if (known) return known.ended;
    const check = spellInterruptionCheck(caster, slotLevel, castLevel, rng);
    const ended = check?.success ?? true;
    outcomes.set(key, { spell, ended, check });
    return ended;
  });
  return { state: reconcileSpellConditions({ ...state, combatants }), outcomes: [...outcomes.values()] };
}

// An effect can have several entries (e.g. Divine Word). Pick the cast once, not each condition.
function visitCreatureSpells(state: CombatState, casterId: string, targetId: string,
  attempt: (key: string, spell: SpellKey, castLevel?: number) => boolean) {
  const target = state.combatants.find(({ id }) => id === targetId);
  const enclosed = target && casterId !== targetId && sphereAround(state, target);
  return state.combatants.map((actor) => {
    const concentration = actor.concentration;
    let next = concentration?.targetId === targetId && wards.has(concentration.spell) && (!enclosed || concentration.spell === "resilient_sphere") &&
      attempt(concentration.id, concentration.spell, concentration.slotLevel) ? { ...actor, concentration: undefined } : actor;
     if (actor.id === targetId && !enclosed) {
       const form = actor.wildShape?.magic;
       if (form && attempt(form.concentrationId ?? `form:${actor.id}`, form.spell,
         state.combatants.find(({ concentration }) => concentration?.id === form.concentrationId)?.concentration?.slotLevel)) {
         next = revertWildShape(next);
       }
       const effects = actor.spellConditions?.filter((effect) => (actor.summoned?.spell === "find_familiar" &&
         effect.spell === "invisibility" && effect.sourceId === actor.id && effect.slotLevel === undefined) || !attempt(
        effect.concentrationId ?? `${effect.spell}:${effect.sourceId}`, effect.spell, effect.slotLevel,
      ));
        const timed = actor.timedEffects?.filter((effect) => {
          if (effect.spell === "haste") return true;
          const spell = effect.spell === "holy_aura_blindness" ? "holy_aura" : effect.spell;
          return !attempt(effect.tranquility ? `tranquility:${effect.sourceId}` : `${spell}:${effect.sourceId}`, spell, effect.slotLevel);
        });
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
}

export function cleansingTouchUses(hero: Pick<Character, "className" | "level" | "abilities">) {
  return hero.className === "paladin" && hero.level >= 14 ? Math.max(1, abilityModifier(hero.abilities.cha)) : 0;
}

export function cleansingTouchRemaining(hero: Character) {
  return Math.max(0, cleansingTouchUses(hero) - (hero.supplies?.cleansingTouchSpent ?? 0));
}

function touchSpells(state: CombatState, source: Combatant, target: Combatant) {
  const spells = new Map<string, SpellKey>();
  if (!withinTouch(state, source, target) || source.wildShape ||
    (source.id !== target.id && (!target.playerId || !target.hp || state.timeStop || sphereAround(state, source) ||
      sphereAround(state, target) || combatConditions(target).includes("unconscious")))) return spells;
  visitCreatureSpells(state, source.id, target.id, (key, spell) => {
    if (SPELLS[spell].duration !== "Instantaneous") spells.set(key, spell);
    return false;
  });
  return spells;
}

export function cleansingTouchOptions(state: CombatState, source: Combatant, target: Combatant) {
  return [...touchSpells(state, source, target).values()].map((effect, instance) => ({ effect, instance, targetId: target.id }));
}

export function prepareCleansingTouch(state: CombatState, hero: Character,
  choice: { targetId: string; effect: SpellKey; instance: number }) {
  const source = currentCombatant(state);
  const target = state.combatants.find(actor => actor.id === choice.targetId);
  if (!state.active || !source || !target || source.id !== hero.id || !canTakeCombatAction(source) ||
    !controlAllows(state, "cleansing-touch", target.id) || !cleansingTouchRemaining(hero)) {
    return { ok: false as const, error: "Cleansing Touch is unavailable." };
  }
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const selected = [...touchSpells(state, source, target)][choice.instance];
  if (!selected || selected[1] !== choice.effect) {
    return { ok: false as const, error: "Choose an active spell on a hero within touch range." };
  }
  return { ok: true as const, source, target, apply() {
    const supplies = characterSupplies(hero);
    const caster = { ...hero, supplies: { ...supplies, revision: supplies.revision + 1,
      cleansingTouchSpent: (supplies.cleansingTouchSpent ?? 0) + 1 } };
    const combatants = visitCreatureSpells(state, source.id, target.id, key => key === selected[0]);
    return { caster, state: reconcileSpellConditions({ ...state, turn: spent.turn, pendingReaction: undefined, combatants }) };
  } };
}

export function dispelAreaTargets(state: CombatState, casterId: string, disintegrate = false) {
  const layout = state.layout;
  const from = state.combatants.find(({ id }) => id === casterId)?.zoneId;
  return layout && from ? (state.spellAreas ?? []).filter((area) => !area.permanent && area.expiresRound > state.round &&
      (disintegrate ? area.spell === "wall_of_force" : area.spell !== "antimagic_field" && area.spell !== "wall_of_force" && area.spell !== "forcecage" &&
       (area.spell !== "prismatic_wall" || area.layersRemoved === 6)) &&
    zoneDistance(layout, from, area.originId, true) <= (disintegrate ? 60 : 120)) : [];
}

export function dispelArea(state: CombatState, caster: Character, target: Pick<SpellArea, "spell" | "sourceId" | "originId">,
   slotLevel: number, rng?: Rng, disintegrate = false,
) {
  const area = dispelAreaTargets(state, caster.id, disintegrate).find(({ spell, sourceId, originId }) =>
    spell === target.spell && sourceId === target.sourceId && originId === target.originId);
  if (!area) return { ok: false as const, error: "Choose an active area spell within 120 feet and a clear path." };
  const check = disintegrate || area.spell === "prismatic_wall" ? null : spellInterruptionCheck(caster, slotLevel, area.slotLevel, rng);
  const ended = check?.success ?? true;
  const next = ended ? reconcileSpellConditions({
    ...state,
    spellAreas: state.spellAreas?.filter((effect) => effect !== area),
    combatants: state.combatants.map((actor) => actor.id === area.sourceId && area.concentrationId &&
      actor.concentration?.id === area.concentrationId ? { ...actor, concentration: undefined } : actor),
  }) : state;
  return { ok: true as const, state: next, outcome: { spell: area.spell, ended, check } };
}
