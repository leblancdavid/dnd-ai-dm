import { HEAVY_ARMOR_STRENGTH, type Character, type Combatant, type CombatState } from "@dnd/shared";
import { monsterStats, wildShapeStats } from "./bestiary";
import { incapacitatingConditions } from "./class-features";
import { abilityModifier, rollD20, type D20Result, type Rng } from "./dice";
import { canHearInCombat, canSeeCombatant, canSupremeSneak, encounterIllumination, isHiddenFrom, seesFearSource, suffersSunlightSensitivity } from "./encounter-layout";
import { reliableTalentMinimum, skillCheckModifier } from "./skills";
import { combatConditions } from "./spell-conditions";
import { hasHalflingLuck } from "./lineages";
import { gazeSenseObserver } from "./gaze-of-two-minds";

export function revealCombatant(combatant: Combatant, observerId?: string): Combatant {
  if (!combatant.hiding) return combatant;
  if (observerId && !combatant.hiding.from.includes(observerId)) return combatant;
  const from = observerId ? combatant.hiding.from.filter((id) => id !== observerId) : [];
  return { ...combatant, hiding: from.length ? { ...combatant.hiding, from } : undefined };
}

export function hidingObservers(state: CombatState, actor: Combatant): Combatant[] {
  const exposed = revealCombatant(actor);
  return state.combatants.filter((observer) => observer.kind !== actor.kind && observer.hp > 0 &&
    !observer.withdrawn && !combatConditions(observer).some((condition) => incapacitatingConditions.has(condition)) &&
    !canSeeCombatant(state, observer, exposed));
}

function passivePerception(actor: Combatant): number {
  return actor.passivePerception ?? monsterStats(actor)?.passivePerception ?? 10;
}

export function hasKeenPerception(actor: Combatant): boolean {
  const senses = (wildShapeStats(actor) ?? monsterStats(actor))?.keenSenses;
  return Boolean(senses?.includes("smell") || (senses?.includes("hearing") && !combatConditions(actor).includes("deafened")));
}

export function hidingPerception(actor: Combatant, base = passivePerception(actor), state?: CombatState): number {
  const impaired = impairedStealth(actor, state);
  const keen = hasKeenPerception(actor);
  return base + (keen === impaired ? 0 : keen ? 5 : -5);
}

function impairedStealth(actor: Combatant, state?: CombatState): boolean {
  return seesFearSource(actor, state) || combatConditions(actor).some((condition) => condition === "poisoned" || condition === "exhausted");
}

export function armorImposesStealthDisadvantage(character: Character, actor?: Pick<Combatant, "wildShape"> | null): boolean {
  if (actor?.wildShape) return false;
  const armor = character.supplies?.equipment?.armor;
  return armor
    ? armor in HEAVY_ARMOR_STRENGTH || ["padded_armor", "scale_mail", "half_plate_armor"].includes(armor)
    : !character.supplies?.equipment?.startingKit && ["cleric", "fighter", "paladin"].includes(character.className);
}

export function rollHeroStealth(actor: Combatant, character: Character, rng?: Rng, bonus = 0, state?: CombatState) {
  const disadvantaged = armorImposesStealthDisadvantage(character, actor) || impairedStealth(actor, state) ||
    Boolean(!actor.wildShape && actor.heavilyEncumbered);
  const advantaged = Boolean(actor.timedEffects?.some(({ spell }) => spell === "foresight") ||
    camouflageAdvantage(actor, state) ||
    (state?.turn?.supremeSneak && canSupremeSneak(state, actor)));
  const mode = advantaged === disadvantaged ? "normal" : advantaged ? "advantage" : "disadvantage";
  return rollD20(skillCheckModifier(character, "stealth", actor) + bonus, mode,
    rng, reliableTalentMinimum(character, "stealth"), hasHalflingLuck(character.lineage));
}

export function inShadowForStealth(state: CombatState, actor: Combatant): boolean {
  return Boolean(monsterStats(actor)?.shadowStealth && actor.zoneId &&
    state.layout?.zones.some(({ id, darkness }) => id === actor.zoneId && darkness) &&
    encounterIllumination(state, actor.zoneId) !== "bright");
}

function camouflageAdvantage(actor: Combatant, state?: CombatState) {
  const stats = wildShapeStats(actor) ?? monsterStats(actor);
  const zone = state?.layout?.zones.find(({ id }) => id === actor.zoneId);
  return Boolean((stats?.snowCamouflage && zone?.snowy) || (stats?.underwaterCamouflage && zone?.underwater) ||
    (stats?.stoneCamouflage && zone?.rocky));
}

export function monsterStealthProfile(actor: Combatant, state?: CombatState) {
  const stats = monsterStats(actor);
  const advantage = camouflageAdvantage(actor, state);
  const disadvantage = impairedStealth(actor, state);
  const mode = advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage";
  const modifier = state && inShadowForStealth(state, actor) ? 6 : stats?.stealth ?? abilityModifier(stats?.dex ?? 10);
  return { modifier, mode } as const;
}

export function rollMonsterStealth(actor: Combatant, rng?: Rng, state?: CombatState) {
  const { modifier, mode } = monsterStealthProfile(actor, state);
  return rollD20(modifier, mode, rng);
}

function rollHide(state: CombatState, actor: Combatant, check: () => D20Result) {
  const observers = hidingObservers(state, actor);
  if (!observers.length) return null;
  const roll = check();
  const from = observers.filter((observer) =>
    (combatConditions(observer).includes("deafened") && !hasKeenPerception(observer)) ||
    roll.total > hidingPerception(observer, undefined, state)).map(({ id }) => id);
  return { roll, actor: { ...actor, hiding: from.length ? { from, stealth: roll.total } : undefined } };
}

export function rollCombatHide(state: CombatState, actor: Combatant, character: Character, rng?: Rng, bonus = 0) {
  return rollHide(state, actor, () => rollHeroStealth(actor, character, rng, bonus, state));
}

export function applyHideRoll(state: CombatState, actor: Combatant, roll: D20Result) {
  return rollHide(state, actor, () => roll);
}

export function rollMonsterHide(state: CombatState, actor: Combatant, rng?: Rng) {
  return state.layout ? rollHide(state, actor, () => rollMonsterStealth(actor, rng, state)) : null;
}

/** Remove hiding when a creature comes into an observer's plain view. */
export function updateHiding(state: CombatState): CombatState {
  if (!state.combatants.some(({ hiding }) => hiding)) return state;
  return {
    ...state,
    combatants: state.combatants.map((actor) => {
      if (!actor.hiding) return actor;
      const exposed = revealCombatant(actor);
      const from = actor.hiding.from.filter((id) => {
        const observer = state.combatants.find((candidate) => candidate.id === id);
        return observer && !observer.withdrawn && observer.hp > 0 && !canSeeCombatant(state, observer, exposed);
      });
      if (from.length === actor.hiding.from.length) return actor;
      return { ...actor, hiding: from.length ? { ...actor.hiding, from } : undefined };
    }),
  };
}

function searchContext(state: CombatState, observer: Combatant, assisted = false) {
  const senses = gazeSenseObserver(state, observer);
  const keenNonvisual = hasKeenPerception(senses);
  const canHear = canHearInCombat(state, observer);
  const candidates = state.combatants.filter((target) => target.hp > 0 && !target.withdrawn && isHiddenFrom(target, observer));
  const visible = candidates.filter((target) => canSeeCombatant(state, observer, revealCombatant(target)));
  const sightBased = !keenNonvisual && visible.length > 0 && (visible.length === candidates.length || !canHear);
  const keenSight = sightBased && (wildShapeStats(senses) ?? monsterStats(senses))?.keenSenses?.includes("sight") &&
    !combatConditions(senses).includes("blinded");
  const keen = assisted || keenNonvisual || Boolean(keenSight);
  const disadvantaged = impairedStealth(observer, state) || (sightBased && suffersSunlightSensitivity(state, observer));
  return { candidates: keenNonvisual || canHear ? candidates : visible,
    mode: keen === disadvantaged ? "normal" : keen ? "advantage" : "disadvantage" } as const;
}

export function rollSearchCheck(state: CombatState, observer: Combatant, rng?: Rng, modifier = passivePerception(observer) - 10,
  minimumFace?: number, assisted = false) {
  return rollD20(modifier, searchContext(state, observer, assisted).mode, rng, minimumFace, hasHalflingLuck(observer.lineage));
}

export function monsterSearchProfile(state: CombatState, observer: Combatant) {
  return { modifier: passivePerception(observer) - 10, mode: searchContext(state, observer).mode };
}

export function searchForHidden(state: CombatState, observer: Combatant, rng?: Rng, modifier?: number, minimumFace?: number) {
  return applySearchRoll(state, observer, rollSearchCheck(state, observer, rng, modifier, minimumFace));
}

export function applySearchRoll(state: CombatState, observer: Combatant, roll: D20Result) {
  const found = searchContext(state, observer).candidates.filter((target) => roll.total > target.hiding!.stealth);
  return {
    roll, found,
    state: {
      ...state,
      combatants: state.combatants.map((target) => found.includes(target) ? revealCombatant(target, observer.id) : target),
    },
  };
}
