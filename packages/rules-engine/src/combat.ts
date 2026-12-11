import type { Ability, CampaignDifficulty, Character, Combatant, CombatConcentration, CombatState, CombatTurn, DamageType, EncounterLayout, PendingAttackReaction, PendingCombatReaction } from "@dnd/shared";
import {
  abilityModifier,
  attackHits,
  resolveRolledAttack,
  rollAttack,
  rollD20,
  savingThrow,
  type RollMode,
  type D20Result,
  type Rng,
  defaultRng,
} from "./dice";
import { BESTIARY, isMonsterKey, isUndeadOrConstruct, monsterStats, type Monster, type MonsterKey } from "./bestiary";
import { monsterAttackDamage } from "./difficulty";
import { initiativeBonusFor } from "./feats";
import { incapacitatingConditions, weaponAttacksPerAction } from "./class-features";
import { revealCombatant, searchForHidden, updateHiding } from "./stealth";
import { walkingSpeedFor } from "./lineages";
import {
  encounterDestinations,
  encounterCoverBonus,
  encounterDistance,
  encounterEffectDistance,
  canSeeCombatant,
  hasClearPath,
  isHiddenFrom,
  isEncounterExit,
  placeCombatant,
  remainingMovement,
  RETREAT_MOVEMENT_FEET,
  zoneDistance,
} from "./encounter-layout";
import { SPELLS, spellDamageRoll, spellRangeFeet, spellSaveDC, type Spell } from "./spells";
import { damageHero, healHero, isDying, lifeAtZero, rollDeathSave } from "./vitality";

export function randomId(): string {
  const cryptoObj = globalThis.crypto as Crypto | undefined;
  if (cryptoObj?.randomUUID) return cryptoObj.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function rollInitiative(dexModifier: number, rng: Rng = defaultRng): number {
  return rollD20(dexModifier, "normal", rng).total;
}

export function createMonsterCombatant(
  kind: MonsterKey,
  rng: Rng = defaultRng,
): Combatant {
  const monster = BESTIARY[kind];
  return {
    id: `monster_${randomId()}`,
    name: monster.name,
    kind: "monster",
    monsterKind: kind,
    hp: monster.hp,
    maxHp: monster.hp,
    ac: monster.ac,
    initiative: rollInitiative(abilityModifier(monster.dex), rng),
    conditions: [],
  };
}

export function sortByInitiative(combatants: Combatant[]): Combatant[] {
  return [...combatants].sort((a, b) => {
    if (b.initiative !== a.initiative) return b.initiative - a.initiative;
    if (a.kind !== b.kind) return a.kind === "pc" ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

export function startCombat(args: {
  characters: Character[];
  monsters: { kind: MonsterKey; count: number; name?: string }[];
  rng?: Rng;
  layout?: EncounterLayout;
}): CombatState {
  const { characters, monsters, rng = defaultRng, layout } = args;

  const combatants: Combatant[] = characters.map((character) => withCombatantVitality({
    id: character.id,
    name: character.name,
    kind: "pc" as const,
    playerId: character.playerId,
    speed: walkingSpeedFor(character),
    hp: character.hp,
    maxHp: character.maxHp,
    ac: character.ac,
    initiative:
      rollInitiative(abilityModifier(character.abilities.dex), rng) +
      initiativeBonusFor(character.feats),
    conditions: [],
    ...(layout && { zoneId: layout.partyStart }),
  }, character));

  for (const group of monsters) {
    for (let index = 0; index < group.count; index += 1) {
      const monster = createMonsterCombatant(group.kind, rng);
      if (group.name) monster.name = group.name;
      combatants.push(layout ? { ...monster, zoneId: layout.enemyStart } : monster);
    }
  }

  const ordered = sortByInitiative(combatants);
  return {
    active: true,
    round: 1,
    turnIndex: firstEligibleIndex(ordered, 0),
    combatants: ordered,
    turn: newCombatTurn(),
    ...(layout && { layout }),
  };
}

export function currentCombatant(state: CombatState): Combatant | null {
  if (!state.active) return null;
  return state.combatants[state.turnIndex] ?? null;
}

export type CombatOutcome = "victory" | "defeat" | "retreat" | "ongoing";

function newCombatTurn(): CombatTurn {
  return { id: randomId(), action: null, bonusSpell: false };
}

export function combatTurn(state: CombatState): CombatTurn {
  return state.turn ?? {
    id: `legacy:${state.round}:${currentCombatant(state)?.id}:${state.combatants.find(({ kind }) => kind === "monster")?.id}`,
    action: null,
    bonusSpell: false,
  };
}

export function moveCombatant(state: CombatState, actor: Combatant, zoneId: string):
  { ok: true; state: CombatState; feet: number; destination: string } |
  { ok: false; error: string } {
  const path = encounterDestinations(state, actor).find((option) => option.zoneId === zoneId);
  if (!path) return { ok: false, error: "Choose a destination on a path from your current position." };
  if (path.moveCost > remainingMovement(state, actor)) {
    return { ok: false, error: "There is not enough movement left to take that path." };
  }
  const turn = combatTurn(state);
  return {
    ok: true,
    state: {
      ...placeCombatant(state, actor, zoneId),
      turn: {
        ...turn, movementSpent: (turn.movementSpent ?? 0) + path.moveCost,
        opportunityDestination: undefined, opportunityPassed: undefined,
      },
    },
    feet: path.feet,
    destination: path.name,
  };
}

/** Checks and calculates the new turn budget without spending it on a rejected action. */
export function spendCombatAction(
  turn: CombatTurn,
  spell?: Pick<Spell, "castingTime" | "level">,
): { ok: true; turn: CombatTurn } | { ok: false; error: string } {
  if (turn.pendingAttack) return { ok: false, error: "Finish the pending attack roll first." };
  if (spell?.castingTime === "reaction") {
    return { ok: false, error: "Reactions require a trigger and are not available as turn actions." };
  }
  if (spell?.castingTime === "bonus action") {
    if (turn.bonusSpell || turn.bonusActionUsed) return { ok: false, error: "Your bonus action has already been used." };
    if (turn.action === "leveled-spell" || turn.surgeAction === "leveled-spell") {
      return { ok: false, error: "You cannot cast a bonus-action spell after a leveled action spell this turn." };
    }
    return { ok: true, turn: { ...turn, bonusSpell: true } };
  }
  if (turn.action && (!turn.actionSurged || turn.surgeAction)) return { ok: false, error: "Your action has already been used." };
  if (spell && spell.level > 0 && turn.bonusSpell) {
    return { ok: false, error: "After a bonus-action spell, only an action cantrip can be cast this turn." };
  }
  const action = !spell ? "other" : spell.level === 0 ? "cantrip" : "leveled-spell";
  return { ok: true, turn: turn.action ? { ...turn, surgeAction: action } : { ...turn, action } };
}

export function spendBonusAction(turn: CombatTurn): ReturnType<typeof spendCombatAction> {
  if (turn.pendingAttack) return { ok: false, error: "Finish the pending attack roll first." };
  if (turn.bonusSpell || turn.bonusActionUsed) return { ok: false, error: "Your bonus action has already been used." };
  return { ok: true, turn: { ...turn, bonusActionUsed: true } };
}

export function spendWeaponAttack(
  turn: CombatTurn,
  character: Pick<Character, "className" | "level">,
): ReturnType<typeof spendCombatAction> {
  if (turn.pendingAttack) return { ok: false, error: "Finish the pending attack roll first." };
  const attacks = weaponAttacksPerAction(character);
  if (turn.action === "other" && turn.weaponAttacks && turn.weaponAttacks < attacks) {
    return { ok: true, turn: { ...turn, weaponAttacks: turn.weaponAttacks + 1 } };
  }
  if (turn.actionSurged && turn.surgeAction === "other" && turn.surgeWeaponAttacks && turn.surgeWeaponAttacks < attacks) {
    return { ok: true, turn: { ...turn, surgeWeaponAttacks: turn.surgeWeaponAttacks + 1 } };
  }
  const spent = spendCombatAction(turn);
  if (!spent.ok) return spent;
  return {
    ok: true,
    turn: { ...spent.turn, ...(turn.action ? { surgeWeaponAttacks: 1 } : { weaponAttacks: 1 }) },
  };
}

/** Includes Shield prompts saved before attack reactions had a kind. */
export function pendingCombatReaction(state: CombatState | null | undefined): PendingCombatReaction | undefined {
  return state?.pendingReaction ?? (state?.pendingShield ? { ...state.pendingShield, kind: "shield" } : undefined);
}

export function combatOutcome(state: CombatState): CombatOutcome {
  if (!state.combatants.some((c) => c.kind === "pc" && hasInitiative(c))) {
    return state.combatants.some((c) => c.kind === "pc" && c.withdrawn) ? "retreat" : "defeat";
  }
  if (!state.combatants.some((c) => c.kind === "monster" && canTakeTurn(c))) return "victory";
  return "ongoing";
}

function canTakeTurn(combatant: Combatant): boolean {
  return combatant.hp > 0 && !combatant.withdrawn;
}

function hasInitiative(combatant: Combatant): boolean {
  return canTakeTurn(combatant) || (!combatant.withdrawn && combatant.kind === "pc" && isDying(combatant));
}

function isCombatTarget(target: Combatant): boolean {
  return !target.withdrawn &&
    (target.hp > 0 || (target.kind === "pc" && lifeAtZero(target)?.status !== "dead"));
}

export function combatActionTargets(state: CombatState, spell?: Spell): Combatant[] {
  const actor = currentCombatant(state);
  if (!actor || spell?.areaRadiusFeet) return [];
  return state.combatants.filter((target) => !combatTargetBlocker(state, actor, target, spell));
}

export function combatTargetBlocker(state: CombatState, source: Combatant, target: Combatant, spell?: Spell): string | null {
  if (!isCombatTarget(target)) return "This combatant is no longer a target.";
  if (spell?.resolution === "heal" && isUndeadOrConstruct(target)) return `${spell.name} cannot heal undead or constructs.`;
  if (target.id === source.id && spell?.resolution !== "heal" && spell?.resolution !== "ward") {
    return "Choose another creature.";
  }
  return targetingBlocker(state, source, target, spell);
}

export function canTargetCombatant(state: CombatState, source: Combatant, target: Combatant, spell?: Spell): boolean {
  return !targetingBlocker(state, source, target, spell);
}

function targetingBlocker(state: CombatState, source: Combatant, target: Combatant, spell?: Spell): string | null {
  if (isHiddenFrom(target, source)) return "Hidden from you.";
  if (!hasClearPath(state, source, target)) return "Blocked by total cover.";
  if (spell?.requiresSight && !canSeeCombatant(state, source, target)) return "You need to see the target.";
  return null;
}

export function rangedAttackThreatened(state: CombatState, attacker: Combatant): boolean {
  return Boolean(state.layout && state.combatants.some((enemy) =>
    enemy.kind !== attacker.kind && canTakeTurn(enemy) &&
    !enemy.conditions.some((condition) => incapacitatingConditions.has(condition)) &&
    (encounterEffectDistance(state, enemy, attacker) ?? Infinity) <= MELEE_REACH &&
    canSeeCombatant(state, enemy, attacker)));
}

export function spellAreaOrigins(state: CombatState, caster: Combatant, spell: Spell) {
  const { layout } = state;
  const range = spellRangeFeet(spell);
  if (!layout || !caster.zoneId || !spell.areaRadiusFeet || range === null) return [];
  const start = caster.zoneId;
  return layout.zones.map((zone) => ({ ...zone, distance: zoneDistance(layout, start, zone.id, true) }))
    .filter(({ distance }) => distance <= range);
}

/** Positions are indivisible in this model: everyone in a zone in radius is affected. */
export function spellAreaTargets(state: CombatState, originId: string, spell: Spell): Combatant[] {
  const { layout } = state;
  const radius = spell.areaRadiusFeet;
  if (!layout || !radius) return [];
  const zonesInArea = new Set(layout.zones.filter(({ id }) => zoneDistance(layout, originId, id, true) <= radius).map(({ id }) => id));
  return state.combatants.filter((target) => isCombatTarget(target) && target.zoneId && zonesInArea.has(target.zoneId));
}

export function stabilizationTargets(state: CombatState, actor: Combatant): Combatant[] {
  return state.combatants.filter((target) =>
    target.kind === "pc" && !target.withdrawn && isDying(target) &&
    (encounterEffectDistance(state, actor, target) ?? 0) <= MELEE_REACH,
  );
}

export function resolveCombatDeathSave(state: CombatState, rng: Rng = defaultRng) {
  const actor = currentCombatant(state);
  if (actor?.kind !== "pc" || actor.withdrawn) return null;
  const save = rollDeathSave(actor, rng);
  if (!save) return null;
  const target = withCombatantVitality(actor, save.target);
  const next = {
    ...state,
    combatants: state.combatants.map((candidate) => candidate.id === actor.id ? target : candidate),
  };
  const advanced = target.hp > 0 ? { state: next, outcome: "ongoing" as const } : advanceTurn(next);
  return { ...advanced, natural: save.natural, target };
}

function beginTurn(state: CombatState, turnIndex: number, round = state.round): CombatState {
  const actor = state.combatants[turnIndex];
  const expires = actor?.concentration && actor.concentration.expiresRound <= round;
  const expiresRage = actor?.rage && actor.rage.expiresRound <= round;
  const refreshed = actor && (actor.reactionSpent || actor.shielded || actor.reckless || actor.conditions.includes("dodging") || expires || expiresRage)
    ? state.combatants.map((candidate) =>
      candidate.id === actor.id
        ? {
          ...candidate,
          reactionSpent: false,
          ...(candidate.shielded && { shielded: undefined }),
          ...(candidate.reckless && { reckless: undefined }),
          ...(expiresRage && { rage: undefined }),
          conditions: candidate.conditions.filter((condition) => condition !== "dodging"),
          ...(expires && { concentration: undefined }),
        }
        : candidate)
    : state.combatants;
  const combatants = refreshed.map((candidate) =>
    candidate.inspiration && candidate.inspiration.expiresRound <= round ? { ...candidate, inspiration: undefined } : candidate);
  return updateHiding({ ...state, round, turnIndex, turn: newCombatTurn(), combatants });
}

export function advanceTurn(state: CombatState): {
  state: CombatState;
  outcome: CombatOutcome;
} {
  if (!state.active || pendingCombatReaction(state) || state.turn?.pendingAttack || state.combatants.length === 0) {
    return { state, outcome: "ongoing" };
  }

  const outcome = combatOutcome(state);
  if (outcome !== "ongoing") return { state: { ...state, active: false }, outcome };

  let index = state.turnIndex;
  let round = state.round;
  let combatants = state.combatants;
  const actor = combatants[index];
  if (actor?.tookDamage || actor?.rage) {
    const keepRage = actor.rage?.persistent || actor.tookDamage || state.turn?.attackedHostile;
    combatants = combatants.map((candidate) => candidate.id === actor.id
      ? { ...candidate, tookDamage: undefined, rage: keepRage ? candidate.rage : undefined }
      : candidate);
  }
  for (let step = 0; step < state.combatants.length; step += 1) {
    const source = combatants[index];
    if (source?.mockeryExpiresRound !== undefined && source.mockeryExpiresRound <= round) {
      combatants = combatants.map((candidate) => candidate.id === source.id ? clearMockery(candidate) : candidate);
    }
    if (source && combatants.some(({ guidingLight }) => guidingLight?.sourceId === source.id && guidingLight.expiresRound <= round)) {
      combatants = combatants.map((target) =>
        target.guidingLight?.sourceId === source.id && target.guidingLight.expiresRound <= round
          ? clearGuidingLight(target) : target,
      );
    }
    index += 1;
    if (index >= state.combatants.length) {
      index = 0;
      round += 1;
    }
    const combatant = state.combatants[index];
    if (combatant && hasInitiative(combatant)) break;
    if (combatant?.shielded) {
      combatants = combatants.map((candidate) =>
        candidate.id === combatant.id ? { ...candidate, shielded: undefined, reactionSpent: false } : candidate,
      );
    }
  }

  return { state: beginTurn({ ...state, combatants }, index, round), outcome: "ongoing" };
}

function firstEligibleIndex(combatants: Combatant[], start: number): number {
  if (combatants.length === 0) return 0;
  for (let step = 0; step < combatants.length; step += 1) {
    const index = (start + step) % combatants.length;
    const combatant = combatants[index];
    if (combatant && hasInitiative(combatant)) return index;
  }
  return Math.min(start, combatants.length - 1);
}

export interface CombatRemovalResult {
  state: CombatState;
  outcome: CombatOutcome;
  removed: Combatant | null;
}

/**
 * Removes a combatant from an encounter without disturbing the rest of the
 * initiative order. If the current turn disappears, the next living combatant
 * inherits it; the round only advances when initiative wraps normally.
 */
export function removeCombatant(
  state: CombatState,
  combatantId: string,
): CombatRemovalResult {
  const index = state.combatants.findIndex(
    (combatant) => combatant.id === combatantId,
  );
  if (index < 0) return { state, outcome: "ongoing", removed: null };

  const removed = state.combatants[index] ?? null;
  const wasCurrent = state.active && index === state.turnIndex;
  const combatants = state.combatants.filter(
    (combatant) => combatant.id !== combatantId,
  ).map((combatant) => {
    const remaining = combatant.guidingLight?.sourceId === combatantId ? clearGuidingLight(combatant) : combatant;
    const revealed = revealCombatant(remaining, combatantId);
    return revealed.concentration?.targetId === combatantId ? { ...revealed, concentration: undefined } : revealed;
  });

  if (!state.active) {
    return { state: { ...state, combatants }, outcome: "ongoing", removed };
  }

  const next = { ...state, combatants };
  const pending = pendingCombatReaction(state);
  if (pending && (pending.targetId === combatantId || ("attackerId" in pending && pending.attackerId === combatantId))) {
    next.pendingShield = undefined;
    next.pendingReaction = undefined;
  }
  if (next.turn?.opportunityPassed?.includes(combatantId)) {
    next.turn = { ...next.turn, opportunityPassed: next.turn.opportunityPassed.filter((id) => id !== combatantId) };
  }
  const outcome = combatOutcome(next);
  if (outcome !== "ongoing") {
    return {
      state: { ...next, active: false },
      outcome,
      removed,
    };
  }

  let start = state.turnIndex;
  if (wasCurrent) start = index;
  else if (index < state.turnIndex) start = state.turnIndex - 1;
  if (start >= combatants.length) start = 0;

  const turnIndex = firstEligibleIndex(combatants, start);
  return {
    state: combatants[turnIndex]?.id === currentCombatant(state)?.id
      ? { ...next, turnIndex, turn: next.turn ?? combatTurn(state) }
      : beginTurn(next, turnIndex),
    outcome: "ongoing",
    removed,
  };
}

export interface MonsterTurnAction {
  monsterId: string;
  monsterName: string;
  targetId: string;
  targetName: string;
  attack: ReturnType<typeof rollAttack>;
  damage: number;
  targetHp: number;
  targetMaxHp: number;
  downed: boolean;
  concentration?: ConcentrationCheck;
}

export interface MonsterTurnResult {
  state: CombatState;
  outcome: CombatOutcome;
  action: MonsterTurnAction | null;
  search?: { observerId: string; roll: D20Result; foundIds: string[] };
  log: string | null;
}

const MELEE_REACH = 5;
export const SHIELD_AC_BONUS = 5;

const stopsDodging = new Set([...incapacitatingConditions, "grappled", "restrained"]);
const failsPhysicalSaves = new Set(["paralyzed", "petrified", "stunned", "unconscious"]);

export function canConcentrate(actor: Combatant): boolean {
  return canTakeTurn(actor) && !actor.conditions.some((condition) => incapacitatingConditions.has(condition));
}

export function combatArmorClass(state: CombatState, target: Combatant, attacker?: Combatant): number {
  const warded = state.active && state.combatants.some((caster) =>
    caster.concentration?.spell === "shield_of_faith" && caster.concentration.targetId === target.id && canConcentrate(caster),
  );
  return target.ac + (warded ? 2 : 0) + (target.shielded ? SHIELD_AC_BONUS : 0) + (attacker ? encounterCoverBonus(state, attacker, target) : 0);
}

export type ConcentrationCheck = {
  spell: CombatConcentration["spell"];
  save: ReturnType<typeof savingThrow> | null;
  ended: boolean;
};

/** Resolve the damage and its concentration check together at the point of impact. */
const rageResistance: ReadonlySet<DamageType> = new Set(["bludgeoning", "piercing", "slashing"]);

export function resolveCombatDamage(target: Combatant, amount: number, critical = false, rng: Rng = defaultRng, damageType?: DamageType) {
  const monster = monsterStats(target);
  let damage = amount;
  if (damageType) {
    if (monster?.damageImmunities?.includes(damageType)) damage = 0;
    if ((target.rage && rageResistance.has(damageType)) || monster?.damageResistances?.includes(damageType)) {
      damage = Math.floor(damage / 2);
    }
    if (monster?.damageVulnerabilities?.includes(damageType)) damage *= 2;
  }
  const damaged = applyDamage(target, damage, critical);
  const wounded = damage > 0 && target.kind === "pc" && target.hp > 0 && damaged !== target
    ? { ...damaged, tookDamage: true } : damaged;
  if (!target.concentration || damage <= 0 || wounded === target) return { target: wounded, damage };

  const save = canConcentrate(wounded)
    ? savingThrow({ modifier: target.concentration.saveModifier, dc: Math.max(10, Math.floor(damage / 2)), rng })
    : null;
  const ended = !save?.success;
  const concentration: ConcentrationCheck = { spell: target.concentration.spell, save, ended };
  return { target: ended ? { ...wounded, concentration: undefined } : wounded, damage, concentration };
}

export function describeConcentration(name: string, check?: ConcentrationCheck): string {
  if (!check) return "";
  const spell = SPELLS[check.spell].name;
  const roll = check.save ? ` (Constitution ${check.save.total} vs DC ${check.save.dc})` : "";
  return ` ${name} ${check.ended ? "loses" : "maintains"} concentration on ${spell}${roll}.`;
}

export function resolveSpellBurst(
  state: CombatState,
  caster: Character,
  spell: Spell,
  originId: string,
  castLevel: number,
  saveModifier: (target: Combatant, ability: Ability) => number,
  rng: Rng = defaultRng,
) {
  const actor = currentCombatant(state);
  const ability = spell.saveAbility;
  const dc = spellSaveDC(caster);
  if (!state.active || actor?.id !== caster.id || !ability || dc === null) return null;
  const origin = spellAreaOrigins(state, actor, spell).find(({ id }) => id === originId);
  if (!origin) return null;
  const damage = spellDamageRoll(spell, caster.level, castLevel, rng);
  if (!damage) return null;
  const saves = spellAreaTargets(state, originId, spell).map((target) => {
    return {
      target,
      save: automaticallyFailsCombatSave(target, ability) ? null
        : savingThrow({ modifier: saveModifier(target, ability), dc, mode: combatSaveMode(target, ability), rng }),
    };
  });
  const updated = new Map<string, Combatant>();
  const results = saves.map(({ target, save }) => {
    const dealt = save?.success ? (spell.halfOnSave ? Math.floor(damage.total / 2) : 0) : damage.total;
    const aftermath = resolveCombatDamage(target, dealt, false, rng, spell.damageType);
    updated.set(target.id, aftermath.target);
    return {
      targetId: target.id,
      name: target.name,
      save,
      damage: aftermath.damage,
      hp: aftermath.target.hp,
      maxHp: aftermath.target.maxHp,
      life: aftermath.target.life,
      concentration: aftermath.concentration,
    };
  });
  return {
    origin,
    damage,
    ability,
    dc,
    results,
    state: { ...state, combatants: state.combatants.map((target) => updated.get(target.id) ?? target) },
  };
}

function isDodging(target: Combatant): boolean {
  return canTakeTurn(target) && target.conditions.includes("dodging") &&
    !target.conditions.some((condition) => stopsDodging.has(condition));
}

export function combatSaveMode(target: Combatant | null, ability: Ability): RollMode {
  if (!target) return "normal";
  const advantage = (ability === "dex" && isDodging(target)) || (ability === "str" && Boolean(target.rage));
  const disadvantage = ability === "dex" && target.conditions.includes("restrained");
  return advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage";
}

export function automaticallyFailsCombatSave(target: Combatant | null, ability: Ability): boolean {
  return Boolean(target && (ability === "dex" || ability === "str") &&
    (target.hp === 0 || target.conditions.some((condition) => failsPhysicalSaves.has(condition))));
}

export function combatCheckMode(actor: Combatant | null, ability: Ability, advantage = false, disadvantage = false): RollMode {
  advantage ||= ability === "str" && Boolean(actor?.rage);
  disadvantage ||= Boolean(actor?.conditions.some((condition) => condition === "poisoned" || condition === "exhausted"));
  return advantage === disadvantage ? "normal" : advantage ? "advantage" : "disadvantage";
}

export function combatAttackMode(
  attacker: Combatant | null,
  target: Combatant | null,
  advantage = false,
  disadvantage = false,
  distance: number | null = null,
  state?: CombatState,
): RollMode {
  const seesAttacker = attacker && target && (state ? canSeeCombatant(state, target, attacker)
    : !attacker.conditions.includes("invisible") && !target.conditions.includes("blinded"));
  const seesTarget = attacker && target && (state ? canSeeCombatant(state, attacker, target)
    : !target.conditions.includes("invisible") && !attacker.conditions.includes("blinded"));
  advantage ||= Boolean(target?.guidingLight || target?.reckless) ||
    Boolean(target?.conditions.some((condition) => ["blinded", "restrained", "paralyzed", "stunned", "unconscious"].includes(condition))) ||
    seesAttacker === false;
  if (target?.conditions.includes("prone") && distance !== null) {
    advantage ||= distance <= MELEE_REACH;
    disadvantage ||= distance > MELEE_REACH;
  }
  disadvantage ||= Boolean(target && seesAttacker && isDodging(target));
  disadvantage ||= Boolean(attacker?.conditions.some((condition) => ["blinded", "poisoned", "restrained", "prone"].includes(condition)));
  disadvantage ||= attacker?.mockeryExpiresRound !== undefined;
  disadvantage ||= seesTarget === false;
  if (advantage === disadvantage) return "normal";
  return advantage ? "advantage" : "disadvantage";
}

export function clearGuidingLight(target: Combatant): Combatant {
  if (!target.guidingLight) return target;
  return {
    ...target,
    guidingLight: undefined,
    conditions: target.conditions.filter((condition) => condition !== "guiding light"),
  };
}

export function clearMockery(actor: Combatant): Combatant {
  return actor.mockeryExpiresRound === undefined ? actor : { ...actor, mockeryExpiresRound: undefined };
}

function rollMonsterAttack(state: CombatState, monster: Combatant, kind: MonsterKey, target: Combatant, rng: Rng): D20Result {
  const stats: Monster = BESTIARY[kind];
  const packTactics = stats.packTactics && state.combatants.some((ally) =>
    ally.kind === monster.kind && ally.id !== monster.id && canTakeTurn(ally) &&
    !ally.conditions.some((condition) => incapacitatingConditions.has(condition)) &&
    (encounterEffectDistance(state, ally, target) ?? Infinity) <= MELEE_REACH,
  );
  return rollD20(stats.attackBonus, combatAttackMode(monster, target, packTactics, false, MELEE_REACH, state), rng);
}

function applyMonsterAttack(
  state: CombatState, monster: Combatant, kind: MonsterKey, target: Combatant, rolled: D20Result, rng: Rng,
  difficulty?: CampaignDifficulty,
  uncannyDodge = false,
) {
  const attack = resolveRolledAttack(rolled, combatArmorClass(state, target, monster), BESTIARY[kind].damage, rng);
  const rawDamage = monsterAttackDamage(attack.damage?.total ?? 0, difficulty);
  const afterAttack = clearGuidingLight(target);
  const reduced = uncannyDodge ? Math.floor(rawDamage / 2) : rawDamage;
  const { target: wounded, concentration, damage } = resolveCombatDamage(afterAttack, reduced, attack.critical, rng, BESTIARY[kind].damageType);
  const summary = attack.hit
    ? `HIT${attack.critical ? " (CRITICAL)" : ""} for ${damage} damage; ${target.name} is at ${wounded.hp}/${wounded.maxHp}${wounded.hp === 0 ? " and falls" : ""}`
    : "MISS";
  const action: MonsterTurnAction = {
    monsterId: monster.id,
    monsterName: monster.name,
    targetId: target.id,
    targetName: target.name,
    attack,
    damage,
    targetHp: wounded.hp,
    targetMaxHp: wounded.maxHp,
    downed: wounded.hp === 0,
    ...(concentration && { concentration }),
  };
  return { wounded, action, summary: `${attack.attack.total} vs AC ${attack.targetAc} — ${summary}.${describeConcentration(target.name, concentration)}` };
}

const unableToReact = new Set(["blinded", "incapacitated", "paralyzed", "petrified", "stunned", "unconscious"]);

/** This first reaction system covers automatic hostile monster attacks against voluntary PC movement. */
export function opportunityAttackers(state: CombatState, actor: Combatant, destination: string | null) {
  if (!state.layout || actor.kind !== "pc" || !canTakeTurn(actor) ||
    combatTurn(state).disengaged) {
    return [];
  }
  const next = destination ? { ...actor, zoneId: destination } : null;
  return state.combatants.flatMap((enemy) => {
    const kind = enemy.monsterKind;
    if (enemy.kind !== "monster" || !kind || !isMonsterKey(kind) ||
      !canTakeTurn(enemy) || enemy.reactionSpent || enemy.conditions.some((condition) => unableToReact.has(condition)) ||
      !canSeeCombatant(state, enemy, actor)) {
      return [];
    }
    const withinReach = (encounterDistance(state, enemy, actor) ?? Infinity) <= MELEE_REACH;
    const leavesReach = !next || (encounterEffectDistance(state, enemy, next) ?? Infinity) > MELEE_REACH;
    return withinReach && leavesReach ? [{ enemy, kind }] : [];
  });
}

interface OpportunityAttack {
  action: MonsterTurnAction;
  log: string;
}

function reactToDeparture(state: CombatState, actor: Combatant, destination: string | null, rng: Rng, difficulty?: CampaignDifficulty) {
  const reactions: OpportunityAttack[] = [];
  const spent = new Set<string>();
  let mover = actor;
  for (const { enemy, kind } of opportunityAttackers(state, actor, destination)) {
    const rolled = rollMonsterAttack(state, enemy, kind, mover, rng);
    const { action, summary, wounded } = applyMonsterAttack(state, enemy, kind, mover, rolled, rng, difficulty);
    spent.add(enemy.id);
    reactions.push({ action, log: `${enemy.name} makes an opportunity attack against ${actor.name}: ${summary}` });
    mover = wounded;
    if (mover.hp <= 0) break;
  }
  return {
    mover,
    reactions,
    state: {
      ...state,
      combatants: state.combatants.map((combatant) => {
        if (combatant.id === actor.id) return mover;
        if (spent.has(combatant.id)) return { ...clearMockery(revealCombatant(combatant)), reactionSpent: true };
        return combatant;
      }),
    },
  };
}

type DepartureResult =
  | { ok: true; state: CombatState; outcome: CombatOutcome; reactions: OpportunityAttack[]; log: string }
  | { ok: false; error: string };

export function resolvePlayerMove(
  state: CombatState, actor: Combatant, destination: string, rng = defaultRng, difficulty?: CampaignDifficulty,
): DepartureResult {
  if (actor.kind !== "pc" || !canTakeTurn(actor) || currentCombatant(state)?.id !== actor.id) {
    return { ok: false, error: "Only the active hero can move." };
  }
  const move = moveCombatant(state, actor, destination);
  if (!move.ok) return move;
  const reacted = reactToDeparture(state, actor, destination, rng, difficulty);
  if (reacted.mover.hp <= 0) {
    return {
      ok: true,
      ...advanceTurn(reacted.state),
      reactions: reacted.reactions,
      log: `${actor.name} falls before reaching ${move.destination}.`,
    };
  }
  return {
    ok: true,
    state: updateHiding({ ...placeCombatant(reacted.state, reacted.mover, destination), turn: move.state.turn }),
    outcome: "ongoing",
    reactions: reacted.reactions,
    log: `${actor.name} moves ${move.feet} ft to ${move.destination}.`,
  };
}

export function resolveRetreat(state: CombatState, actor: Combatant, rng = defaultRng, difficulty?: CampaignDifficulty): DepartureResult {
  if (actor.kind !== "pc" || !canTakeTurn(actor) || currentCombatant(state)?.id !== actor.id) {
    return { ok: false, error: "Only the active hero can retreat." };
  }
  if (!isEncounterExit(state, actor)) {
    return { ok: false, error: "Move to a marked exit before retreating." };
  }
  if (remainingMovement(state, actor) < RETREAT_MOVEMENT_FEET) {
    return { ok: false, error: `Retreat requires ${RETREAT_MOVEMENT_FEET} ft of movement.` };
  }
  const reacted = reactToDeparture(state, actor, null, rng, difficulty);
  const escaped = reacted.mover.hp > 0;
  const after = escaped ? {
    ...reacted.state,
    combatants: reacted.state.combatants.map((combatant) =>
      combatant.id === actor.id ? { ...revealCombatant(combatant), withdrawn: true, concentration: undefined, rage: undefined, inspiration: undefined, reckless: undefined } : combatant),
  } : reacted.state;
  return {
    ok: true,
    ...advanceTurn(after),
    reactions: reacted.reactions,
    log: escaped ? `${actor.name} retreats through the exit.` : `${actor.name} falls before escaping.`,
  };
}

function heroOpportunityAttackers(state: CombatState, monster: Combatant, zoneId: string): Combatant[] {
  if (!state.layout || combatTurn(state).disengaged) return [];
  const next = { ...monster, zoneId };
  const passed = combatTurn(state).opportunityPassed;
  return state.combatants.filter((hero) =>
    canUseAttackReaction(hero) && !passed?.includes(hero.id) && canSeeCombatant(state, hero, monster) &&
    (encounterEffectDistance(state, hero, monster) ?? Infinity) <= MELEE_REACH &&
    (encounterEffectDistance(state, hero, next) ?? Infinity) > MELEE_REACH,
  );
}

function approachHero(state: CombatState, monster: Combatant, heroes: Combatant[], offerOpportunity?: (hero: Combatant) => boolean) {
  const { layout } = state;
  if (!layout || !monster.zoneId) return { state, monster, moved: 0 };
  const nearest = heroes.reduce((best, candidate) =>
    (encounterDistance(state, monster, candidate) ?? Infinity) <
      (encounterDistance(state, monster, best) ?? Infinity) ? candidate : best,
  );
  if (!nearest.zoneId) return { state, monster, moved: 0 };
  const targetZone = nearest.zoneId;
  let nextState = state;
  let actor = monster;
  let moved = 0;
  while (actor.zoneId) {
    const turn = combatTurn(nextState);
    const paths = encounterDestinations(nextState, actor)
      .filter(({ moveCost }) => moveCost <= remainingMovement(nextState, actor));
    const distance = zoneDistance(layout, actor.zoneId, targetZone);
    const clearDistance = zoneDistance(layout, actor.zoneId, targetZone, true);
    const path = turn.opportunityDestination ? paths.find(({ zoneId }) => zoneId === turn.opportunityDestination)
      : paths.find(({ feet, zoneId }) => Number.isFinite(distance) && clearDistance > MELEE_REACH &&
        feet + zoneDistance(layout, zoneId, targetZone) === distance);
    if (!path) break;
    const reactor = offerOpportunity && heroOpportunityAttackers(nextState, actor, path.zoneId).find(offerOpportunity);
    if (reactor) {
      return {
        state: {
          ...nextState,
          turn: { ...turn, opportunityDestination: path.zoneId },
          pendingReaction: { kind: "opportunity" as const, id: randomId(), attackerId: actor.id, targetId: reactor.id },
        },
        monster: actor,
        moved,
      };
    }
    const move = moveCombatant(nextState, actor, path.zoneId);
    if (!move.ok) break;
    nextState = updateHiding(move.state);
    actor = nextState.combatants[nextState.turnIndex];
    moved += move.feet;
  }
  return { state: nextState, monster: actor, moved };
}

/**
 * Pick a living hero and roll one attack. Persist the roll and stop if the
 * target can react; otherwise resolve damage and advance initiative.
 */
export function resolveMonsterTurn(
  state: CombatState,
  rng: Rng = defaultRng,
  offerReaction?: (target: Combatant) => PendingAttackReaction["kind"] | boolean | undefined,
  difficulty?: CampaignDifficulty,
  offerOpportunity?: (hero: Combatant) => boolean,
): MonsterTurnResult | null {
  if (!state.active || pendingCombatReaction(state)) return null;
  const current = currentCombatant(state);
  if (!current || current.kind !== "monster") return null;

  if (!canTakeTurn(current)) {
    const advanced = advanceTurn(state);
    return { ...advanced, action: null, log: null };
  }

  if (current.monsterKind === "bystander") {
    const combatants = state.combatants.map((combatant) =>
      combatant.id === current.id ? { ...combatant, withdrawn: true } : combatant);
    return { ...advanceTurn({ ...state, combatants }), action: null, log: `${current.name} flees the confrontation.` };
  }

  if (!current.monsterKind || !isMonsterKey(current.monsterKind)) {
    const advanced = advanceTurn(state);
    return {
      ...advanced,
      action: null,
      log: `${current.name} has no stat block and cannot act.`,
    };
  }

  const targets = state.combatants.filter(
    (combatant) => combatant.kind === "pc" && canTakeTurn(combatant),
  );
  if (targets.length === 0) {
    const advanced = advanceTurn(state);
    return { ...advanced, action: null, log: null };
  }

  const known = targets.filter((target) => !isHiddenFrom(target, current));
  if (!known.length) {
    const search = searchForHidden(state, current, rng);
    const result = search.found.length ? `finds ${search.found.map(({ name }) => name).join(", ")}` : "finds no one";
    return {
      ...advanceTurn(search.state),
      action: null,
      search: { observerId: current.id, roll: search.roll, foundIds: search.found.map(({ id }) => id) },
      log: `${current.name} Searches (${search.roll.total}) and ${result}.`,
    };
  }
  const approach = approachHero(state, current, known, offerOpportunity);
  if (approach.state.pendingReaction?.kind === "opportunity") {
    const { targetId } = approach.state.pendingReaction;
    const hero = approach.state.combatants.find(({ id }) => id === targetId);
    return { state: approach.state, outcome: "ongoing", action: null, log: `${current.name} is about to leave ${hero?.name ?? "a hero"}’s reach.` };
  }
  const inReach = approach.state.combatants.filter((target) => target.kind === "pc" && canTakeTurn(target) &&
    !isHiddenFrom(target, approach.monster) && (encounterEffectDistance(approach.state, approach.monster, target) ?? 0) <= MELEE_REACH,
  );
  const moved = approach.moved ? `${current.name} moves ${approach.moved} ft. ` : "";
  if (!inReach.length) {
    return {
      ...advanceTurn(approach.state),
      action: null,
      log: `${moved}${current.name} has no target in reach.`,
    };
  }
  const pick = Math.min(
    inReach.length - 1,
    Math.max(0, Math.floor(rng() * inReach.length)),
  );
  const target = inReach[pick] as Combatant;
  const rolled = rollMonsterAttack(approach.state, approach.monster, current.monsterKind, target, rng);
  const targetAc = combatArmorClass(approach.state, target, approach.monster);
  const offer = attackHits(rolled, targetAc) && canUseAttackReaction(target) ? offerReaction?.(target) : undefined;
  const reaction = offer === true ? "shield" : offer;
  const shield = reaction === "shield" && !target.rage && !target.shielded;
  const dodge = reaction === "uncanny-dodge" && canSeeCombatant(approach.state, target, approach.monster);
  if (shield || dodge) {
    const pending = { id: randomId(), attackerId: current.id, targetId: target.id, attack: rolled, targetAc };
    return {
      state: {
        ...approach.state,
        ...(shield ? { pendingShield: pending } : { pendingReaction: { ...pending, kind: "uncanny-dodge" } }),
      },
      outcome: "ongoing",
      action: null,
      log: `${moved}${current.name}'s attack would hit ${target.name} (${rolled.total} vs AC ${targetAc}). Waiting for ${shield ? "Shield" : "Uncanny Dodge"}.`,
    };
  }
  const result = finishMonsterTurn(approach.state, approach.monster, current.monsterKind, target, rolled, rng, difficulty);
  return { ...result, log: `${moved}${result.log}` };
}

function finishMonsterTurn(
  state: CombatState, monster: Combatant, kind: MonsterKey, target: Combatant, rolled: D20Result, rng: Rng,
  difficulty?: CampaignDifficulty,
  uncannyDodge = false,
): MonsterTurnResult {
  const { action, summary, wounded } = applyMonsterAttack(state, monster, kind, target, rolled, rng, difficulty, uncannyDodge);
  const combatants = state.combatants.map((combatant) => combatant.id === target.id ? wounded
    : combatant.id === monster.id ? clearMockery(revealCombatant(combatant)) : combatant);
  const advanced = advanceTurn({ ...state, pendingShield: undefined, pendingReaction: undefined, combatants });
  return {
    ...advanced,
    action,
    log: `${monster.name} attacks ${target.name}: ${summary}`,
  };
}

function canUseAttackReaction(actor: Combatant): boolean {
  return actor.kind === "pc" && canConcentrate(actor) && !actor.reactionSpent;
}

export function resolveAttackReaction(
  state: CombatState, response: "shield" | "uncanny-dodge" | "pass", rng: Rng = defaultRng, difficulty?: CampaignDifficulty,
): MonsterTurnResult | null {
  const pending = pendingCombatReaction(state);
  const attacker = currentCombatant(state);
  if (!state.active || !pending || pending.kind === "save" || pending.kind === "opportunity" ||
    attacker?.id !== pending.attackerId || !attacker.monsterKind || !isMonsterKey(attacker.monsterKind)) return null;
  const target = state.combatants.find(({ id }) => id === pending.targetId);
  if (!target || (response !== "pass" && (response !== pending.kind || !canUseAttackReaction(target)))) return null;
  if (response === "shield" && (target.rage || target.shielded)) return null;
  if (response === "uncanny-dodge" && !canSeeCombatant(state, target, attacker)) return null;
  const protectedTarget = response === "pass" ? target : {
    ...(response === "shield" ? revealCombatant(target) : target), reactionSpent: true,
    ...(response === "shield" && { shielded: true }),
  };
  const result = finishMonsterTurn(state, attacker, attacker.monsterKind, protectedTarget, pending.attack, rng, difficulty, response === "uncanny-dodge");
  const label = pending.kind === "shield" ? "Shield" : "Uncanny Dodge";
  const action = response === "pass" ? `passes on ${label}` : response === "shield" ? "casts Shield" : "uses Uncanny Dodge";
  return { ...result, log: `${target.name} ${action}. ${result.log}` };
}

export function resolveShieldReaction(state: CombatState, cast: boolean, rng: Rng = defaultRng, difficulty?: CampaignDifficulty) {
  return pendingCombatReaction(state)?.kind === "shield" ? resolveAttackReaction(state, cast ? "shield" : "pass", rng, difficulty) : null;
}

export function downCondition(kind: Combatant["kind"]): string {
  return kind === "pc" ? "unconscious" : "dead";
}

export function withCombatantVitality(
  combatant: Combatant,
  health: Pick<Combatant, "hp" | "maxHp" | "life">,
): Combatant {
  const life = lifeAtZero(health);
  if (!life && combatant.hp > 0) return { ...combatant, hp: health.hp, life };
  const conditions = combatant.conditions.filter((condition) =>
    condition !== "unconscious" && condition !== "dead" && (!life || condition !== "dodging"));
  if (life) conditions.push(life.status === "dead" ? "dead" : "unconscious");
  return { ...combatant, hp: health.hp, life, conditions, ...(life && { rage: undefined, reckless: undefined, hiding: undefined }) };
}

export function applyDamage(combatant: Combatant, amount: number, critical = false): Combatant {
  if (combatant.kind === "pc") {
    const wounded = damageHero(combatant, amount, critical);
    return wounded === combatant ? combatant : withCombatantVitality(combatant, wounded);
  }
  const hp = Math.max(0, combatant.hp - Math.max(0, Math.floor(amount)));
  const conditions =
    hp === 0 && !combatant.conditions.includes(downCondition(combatant.kind))
      ? [...combatant.conditions, downCondition(combatant.kind)]
      : combatant.conditions;
  return { ...combatant, hp, conditions };
}

export function heal(combatant: Combatant, amount: number): Combatant {
  if (combatant.kind === "pc") {
    const healed = healHero(combatant, amount);
    return healed === combatant ? combatant : withCombatantVitality(combatant, healed);
  }
  const hp = Math.min(
    combatant.maxHp,
    combatant.hp + Math.max(0, Math.floor(amount)),
  );
  const conditions =
    hp > 0
      ? combatant.conditions.filter(
          (condition) => condition !== "unconscious" && condition !== "dead",
        )
      : combatant.conditions;
  return { ...combatant, hp, conditions };
}
