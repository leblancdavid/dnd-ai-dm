import type { Character, Combatant, CombatState, CombatTurn, EncounterLayout } from "@dnd/shared";
import {
  abilityModifier,
  rollAttack,
  rollD20,
  type Rng,
  defaultRng,
} from "./dice";
import { BESTIARY, isMonsterKey, type MonsterKey } from "./bestiary";
import { initiativeBonusFor } from "./feats";
import {
  encounterDestinations,
  encounterDistance,
  placeCombatant,
  remainingMovement,
  zoneDistance,
} from "./encounter-layout";
import type { Spell } from "./spells";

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
  monsters: { kind: MonsterKey; count: number }[];
  rng?: Rng;
  layout?: EncounterLayout;
}): CombatState {
  const { characters, monsters, rng = defaultRng, layout } = args;

  const combatants: Combatant[] = characters.map((character) => ({
    id: character.id,
    name: character.name,
    kind: "pc" as const,
    playerId: character.playerId,
    hp: character.hp,
    maxHp: character.maxHp,
    ac: character.ac,
    initiative:
      rollInitiative(abilityModifier(character.abilities.dex), rng) +
      initiativeBonusFor(character.feats),
    conditions: character.hp === 0 ? ["unconscious"] : [],
    ...(layout && { zoneId: layout.partyStart }),
  }));

  for (const group of monsters) {
    for (let index = 0; index < group.count; index += 1) {
      const monster = createMonsterCombatant(group.kind, rng);
      combatants.push(layout ? { ...monster, zoneId: layout.enemyStart } : monster);
    }
  }

  return {
    active: true,
    round: 1,
    turnIndex: 0,
    combatants: sortByInitiative(combatants),
    turn: newCombatTurn(),
    ...(layout && { layout }),
  };
}

export function currentCombatant(state: CombatState): Combatant | null {
  if (!state.active) return null;
  return state.combatants[state.turnIndex] ?? null;
}

export type CombatOutcome = "victory" | "defeat" | "ongoing";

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
  if (path.feet > remainingMovement(state, actor)) {
    return { ok: false, error: "There is not enough movement left to take that path." };
  }
  const turn = combatTurn(state);
  return {
    ok: true,
    state: {
      ...placeCombatant(state, actor, zoneId),
      turn: { ...turn, movementSpent: (turn.movementSpent ?? 0) + path.feet },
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
  if (spell?.castingTime === "reaction") {
    return { ok: false, error: "Reactions require a trigger and are not available as turn actions." };
  }
  if (spell?.castingTime === "bonus action") {
    if (turn.bonusSpell) return { ok: false, error: "Your bonus action has already been used." };
    if (turn.action === "leveled-spell") {
      return { ok: false, error: "You cannot cast a bonus-action spell after a leveled action spell this turn." };
    }
    return { ok: true, turn: { ...turn, bonusSpell: true } };
  }
  if (turn.action) return { ok: false, error: "Your action has already been used." };
  if (spell && spell.level > 0 && turn.bonusSpell) {
    return { ok: false, error: "After a bonus-action spell, only an action cantrip can be cast this turn." };
  }
  const action = !spell ? "other" : spell.level === 0 ? "cantrip" : "leveled-spell";
  return { ok: true, turn: { ...turn, action } };
}

export function combatOutcome(state: CombatState): CombatOutcome {
  if (!state.combatants.some((c) => c.kind === "pc" && c.hp > 0)) return "defeat";
  if (!state.combatants.some((c) => c.kind === "monster" && c.hp > 0)) return "victory";
  return "ongoing";
}

export function combatActionTargets(state: CombatState, spell?: Spell): Combatant[] {
  const actor = currentCombatant(state);
  if (!actor) return [];
  return state.combatants.filter((target) =>
    spell?.resolution === "heal"
      ? target.kind === "pc" || target.hp > 0
      : target.id !== actor.id && target.hp > 0,
  );
}

export function advanceTurn(state: CombatState): {
  state: CombatState;
  outcome: CombatOutcome;
} {
  if (!state.active || state.combatants.length === 0) {
    return { state, outcome: "ongoing" };
  }

  const outcome = combatOutcome(state);
  if (outcome !== "ongoing") return { state: { ...state, active: false }, outcome };

  let index = state.turnIndex;
  let round = state.round;
  for (let step = 0; step < state.combatants.length; step += 1) {
    index += 1;
    if (index >= state.combatants.length) {
      index = 0;
      round += 1;
    }
    const combatant = state.combatants[index];
    if (combatant && combatant.hp > 0) break;
  }

  return { state: { ...state, turnIndex: index, round, turn: newCombatTurn() }, outcome: "ongoing" };
}

function firstLivingIndex(combatants: Combatant[], start: number): number {
  if (combatants.length === 0) return 0;
  for (let step = 0; step < combatants.length; step += 1) {
    const index = (start + step) % combatants.length;
    if ((combatants[index]?.hp ?? 0) > 0) return index;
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
  );

  if (!state.active) {
    return { state: { ...state, combatants }, outcome: "ongoing", removed };
  }

  const partyAlive = combatants.some(
    (combatant) => combatant.kind === "pc" && combatant.hp > 0,
  );
  const monstersAlive = combatants.some(
    (combatant) => combatant.kind === "monster" && combatant.hp > 0,
  );
  if (!partyAlive) {
    return {
      state: { ...state, combatants, active: false },
      outcome: "defeat",
      removed,
    };
  }
  if (!monstersAlive) {
    return {
      state: { ...state, combatants, active: false },
      outcome: "victory",
      removed,
    };
  }

  let start = state.turnIndex;
  if (wasCurrent) start = index;
  else if (index < state.turnIndex) start = state.turnIndex - 1;
  if (start >= combatants.length) start = 0;

  const turnIndex = firstLivingIndex(combatants, start);
  return {
    state: {
      ...state,
      combatants,
      turnIndex,
      turn: combatants[turnIndex]?.id === currentCombatant(state)?.id
        ? combatTurn(state)
        : newCombatTurn(),
    },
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
}

export interface MonsterTurnResult {
  state: CombatState;
  outcome: CombatOutcome;
  action: MonsterTurnAction | null;
  log: string | null;
}

function approachHero(state: CombatState, monster: Combatant, heroes: Combatant[]) {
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
    const distance = zoneDistance(layout, actor.zoneId, targetZone);
    if (distance <= 5 || !Number.isFinite(distance)) break;
    const path = encounterDestinations(nextState, actor)
      .filter(({ feet }) => feet <= remainingMovement(nextState, actor))
      .find(({ feet, zoneId }) => feet + zoneDistance(layout, zoneId, targetZone) === distance);
    if (!path) break;
    const move = moveCombatant(nextState, actor, path.zoneId);
    if (!move.ok) break;
    nextState = move.state;
    actor = { ...actor, zoneId: path.zoneId };
    moved += move.feet;
  }
  return { state: nextState, monster: actor, moved };
}

/**
 * Resolves a monster's whole turn: pick a living hero, roll one attack, apply
 * damage, then advance initiative. This is deterministic engine territory; the
 * language model only narrates the resulting log.
 */
export function resolveMonsterTurn(
  state: CombatState,
  rng: Rng = defaultRng,
): MonsterTurnResult | null {
  if (!state.active) return null;
  const current = currentCombatant(state);
  if (!current || current.kind !== "monster") return null;

  if (current.hp <= 0) {
    const advanced = advanceTurn(state);
    return { ...advanced, action: null, log: null };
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
    (combatant) => combatant.kind === "pc" && combatant.hp > 0,
  );
  if (targets.length === 0) {
    const advanced = advanceTurn(state);
    return { ...advanced, action: null, log: null };
  }

  const approach = approachHero(state, current, targets);
  const inReach = targets.filter((target) =>
    (encounterDistance(approach.state, approach.monster, target) ?? 0) <= 5,
  );
  const moved = approach.moved ? `${current.name} moves ${approach.moved} ft. ` : "";
  if (!inReach.length) {
    return {
      ...advanceTurn(approach.state),
      action: null,
      log: `${moved}${current.name} has no target in reach.`,
    };
  }
  const monster = BESTIARY[current.monsterKind];
  const pick = Math.min(
    inReach.length - 1,
    Math.max(0, Math.floor(rng() * inReach.length)),
  );
  const target = inReach[pick] as Combatant;
  const attack = rollAttack({
    attackBonus: monster.attackBonus,
    targetAc: target.ac,
    damage: monster.damage,
    rng,
  });
  const damage = attack.hit ? (attack.damage?.total ?? 0) : 0;
  const wounded = attack.hit ? applyDamage(target, damage) : target;
  const combatants = approach.state.combatants.map((combatant) =>
    combatant.id === target.id ? wounded : combatant,
  );
  const advanced = advanceTurn({ ...approach.state, combatants });

  const result = attack.hit
    ? `HIT${attack.critical ? " (CRITICAL)" : ""} for ${damage} damage; ${target.name} is at ${wounded.hp}/${wounded.maxHp}${wounded.hp === 0 ? " and falls" : ""}`
    : "MISS";
  const log = `${moved}${current.name} attacks ${target.name}: ${attack.attack.total} vs AC ${target.ac} — ${result}.`;

  return {
    state: advanced.state,
    outcome: advanced.outcome,
    action: {
      monsterId: current.id,
      monsterName: current.name,
      targetId: target.id,
      targetName: target.name,
      attack,
      damage,
      targetHp: wounded.hp,
      targetMaxHp: wounded.maxHp,
      downed: wounded.hp === 0,
    },
    log,
  };
}

export function downCondition(kind: Combatant["kind"]): string {
  return kind === "pc" ? "unconscious" : "dead";
}

export function applyDamage(combatant: Combatant, amount: number): Combatant {
  const hp = Math.max(0, combatant.hp - Math.max(0, Math.floor(amount)));
  const conditions =
    hp === 0 && !combatant.conditions.includes(downCondition(combatant.kind))
      ? [...combatant.conditions, downCondition(combatant.kind)]
      : combatant.conditions;
  return { ...combatant, hp, conditions };
}

export function heal(combatant: Combatant, amount: number): Combatant {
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
