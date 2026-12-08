import type { Character, Combatant, CombatState } from "@dnd/shared";
import { abilityModifier, rollD20, type Rng, defaultRng } from "./dice";
import { BESTIARY, type MonsterKey } from "./bestiary";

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
}): CombatState {
  const { characters, monsters, rng = defaultRng } = args;

  const combatants: Combatant[] = characters.map((character) => ({
    id: character.id,
    name: character.name,
    kind: "pc" as const,
    playerId: character.playerId,
    hp: character.hp,
    maxHp: character.maxHp,
    ac: character.ac,
    initiative: rollInitiative(abilityModifier(character.abilities.dex), rng),
    conditions: character.hp === 0 ? ["unconscious"] : [],
  }));

  for (const group of monsters) {
    for (let index = 0; index < group.count; index += 1) {
      combatants.push(createMonsterCombatant(group.kind, rng));
    }
  }

  return {
    active: true,
    round: 1,
    turnIndex: 0,
    combatants: sortByInitiative(combatants),
  };
}

export function currentCombatant(state: CombatState): Combatant | null {
  if (!state.active) return null;
  return state.combatants[state.turnIndex] ?? null;
}

export type CombatOutcome = "victory" | "defeat" | "ongoing";

export function advanceTurn(state: CombatState): {
  state: CombatState;
  outcome: CombatOutcome;
} {
  if (!state.active || state.combatants.length === 0) {
    return { state, outcome: "ongoing" };
  }

  const partyAlive = state.combatants.some((c) => c.kind === "pc" && c.hp > 0);
  const monstersAlive = state.combatants.some(
    (c) => c.kind === "monster" && c.hp > 0,
  );
  if (!partyAlive) return { state: { ...state, active: false }, outcome: "defeat" };
  if (!monstersAlive) return { state: { ...state, active: false }, outcome: "victory" };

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

  return { state: { ...state, turnIndex: index, round }, outcome: "ongoing" };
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
