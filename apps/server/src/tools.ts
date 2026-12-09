import { tool } from "ai";
import { z } from "zod";
import {
  ABILITIES,
  ABILITY_LABELS,
  SKILLS,
  SKILL_LABELS,
  type Ability,
  type Campaign,
  type Character,
  type Combatant,
  type CombatState,
  type Player,
  type Skill,
} from "@dnd/shared";
import {
  BESTIARY,
  CLASS_PRESETS,
  MONSTER_KEYS,
  SKILL_ABILITY,
  SPELLS,
  SPELL_KEYS,
  abilityCheck,
  abilityModifier,
  advanceTurn,
  applyDamage,
  awardXp,
  createMonsterCombatant,
  currentCombatant,
  formatModifier,
  heal,
  isMonsterKey,
  knownSpellsFor,
  parseDice,
  rollAttack,
  rollExpression,
  savingThrow,
  savingThrowModifier,
  sortByInitiative,
  spellAttackBonus,
  spellDamageExpression,
  spellDamageRoll,
  spellHealingRoll,
  spellSaveDC,
  spellcastingModifier,
  spendSpellSlot,
  startCombat,
  type MonsterKey,
  type SpellKey,
} from "@dnd/rules-engine";
import {
  getCombat,
  saveCombat as dbSaveCombat,
  touchCampaign,
  updateCampaignSummary,
  updateCharacter,
} from "./db";

/* ------------------------------------------------------------------ */
/* Shared context                                                      */
/* ------------------------------------------------------------------ */

export interface ToolContext {
  readonly campaign: Campaign;
  readonly players: Player[];
  readonly party: Character[];
  readonly actor: Player;
  /** The character taking this turn, if any. */
  readonly actingCharacter: Character | null;
  readonly combat: CombatState | null;
  saveCombat(combat: CombatState | null): void;
  saveCharacter(character: Character): void;
  appendSummary(fact: string): void;
}

export function createToolContext(
  campaign: Campaign,
  players: Player[],
  party: Character[],
  actor: Player,
  actingCharacterId: string | null,
): ToolContext {
  let currentCampaign = { ...campaign };
  let currentParty = party.map((character) => ({ ...character }));
  let currentCombat = getCombat(campaign.id);

  const syncPartyFromCombat = (combat: CombatState | null) => {
    if (!combat) return;
    for (const combatant of combat.combatants) {
      if (combatant.kind !== "pc") continue;
      const index = currentParty.findIndex(
        (character) => character.id === combatant.id,
      );
      const existing = index >= 0 ? currentParty[index] : undefined;
      if (existing && existing.hp !== combatant.hp) {
        const updated = { ...existing, hp: combatant.hp };
        currentParty[index] = updated;
        updateCharacter(updated);
      }
    }
  };

  return {
    get campaign() {
      return currentCampaign;
    },
    get players() {
      return players;
    },
    get party() {
      return currentParty;
    },
    get actor() {
      return actor;
    },
    get actingCharacter() {
      if (!actingCharacterId) return null;
      return currentParty.find((character) => character.id === actingCharacterId) ?? null;
    },
    get combat() {
      return currentCombat;
    },
    saveCombat(combat) {
      syncPartyFromCombat(combat);
      currentCombat = combat;
      dbSaveCombat(currentCampaign.id, combat);
    },
    saveCharacter(next) {
      const index = currentParty.findIndex((character) => character.id === next.id);
      if (index >= 0) currentParty[index] = next;
      else currentParty.push(next);
      updateCharacter(next);
    },
    appendSummary(fact) {
      const next = appendFact(currentCampaign.summary, fact);
      currentCampaign = {
        ...currentCampaign,
        summary: next,
        updatedAt: new Date().toISOString(),
      };
      updateCampaignSummary(currentCampaign.id, next);
      touchCampaign(currentCampaign.id);
    },
  };
}

function appendFact(summary: string, fact: string): string {
  const line = `- ${fact.trim()}`;
  const next = summary.trim() ? `${summary.trim()}\n${line}` : line;
  if (next.length <= 6000) return next;
  return next.slice(next.length - 6000);
}

/* ------------------------------------------------------------------ */
/* Tool result helpers                                                 */
/* ------------------------------------------------------------------ */

function ok(summary: string, extra: Record<string, unknown> = {}) {
  return { ok: true as const, summary, ...extra };
}

function fail(error: string) {
  return { ok: false as const, error };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const MonsterKeySchema = z.enum(
  MONSTER_KEYS as [MonsterKey, ...MonsterKey[]],
);
const SkillEnum = z.enum([...SKILLS] as [Skill, ...Skill[]]);
const AbilityEnum = z.enum([...ABILITIES] as [Ability, ...Ability[]]);
const SpellKeySchema = z.enum([...SPELL_KEYS] as [SpellKey, ...SpellKey[]]);

/* ------------------------------------------------------------------ */
/* Tools                                                               */
/* ------------------------------------------------------------------ */

export function buildTools(ctx: ToolContext) {
  const findCombatant = (id: string) =>
    ctx.combat?.combatants.find((combatant) => combatant.id === id) ?? null;

  const findCharacter = (id: string) =>
    ctx.party.find((character) => character.id === id) ?? null;

  /** Saving throw modifier for any combatant, hero or monster. */
  const saveModifierFor = (combatant: Combatant, ability: Ability): number => {
    if (combatant.kind === "pc") {
      const character = findCharacter(combatant.id);
      return character ? savingThrowModifier(character, ability) : 0;
    }
    if (combatant.monsterKind && isMonsterKey(combatant.monsterKind)) {
      return BESTIARY[combatant.monsterKind].saves?.[ability] ?? 0;
    }
    return 0;
  };

  return {
    roll_dice: tool({
      description:
        "Roll dice for an outcome not covered by ability_check or attack, such as loot, random events, weather or environmental damage. Returns the individual dice and total.",
      parameters: z.object({
        expression: z.string().describe('Dice expression such as "2d6+3" or "1d20".'),
        reason: z.string().describe("What the roll is for, in one short phrase."),
      }),
      execute: async ({ expression, reason }) => {
        try {
          const roll = rollExpression(expression);
          return ok(
            `${reason}: ${roll.expression} = ${roll.total} [rolled ${roll.rolls.join(", ")}${roll.modifier ? `${formatModifier(roll.modifier)}` : ""}]`,
            { roll },
          );
        } catch (error) {
          return fail(message(error));
        }
      },
    }),

    ability_check: tool({
      description:
        "Roll a d20 ability check for the character taking this turn against a DC. Automatically adds the matching ability modifier and proficiency. Use for persuasion, stealth, investigation, perception, athletics, etc.",
      parameters: z.object({
        skill: SkillEnum.describe("The skill being tested."),
        dc: z
          .number()
          .int()
          .min(1)
          .max(30)
          .describe("Difficulty class: 10 easy, 15 medium, 20 hard, 25 very hard."),
        reason: z.string().describe("What the character is attempting, in one short phrase."),
        advantage: z.boolean().optional().describe("True to roll with advantage."),
      }),
      execute: async ({ skill, dc, reason, advantage }) => {
        const character = ctx.actingCharacter;
        if (!character) {
          return fail("No player character is taking this turn, so no check can be rolled.");
        }

        const ability = SKILL_ABILITY[skill];
        const proficient = character.skills.includes(skill);
        const modifier =
          abilityModifier(character.abilities[ability]) +
          (proficient ? character.proficiencyBonus : 0);
        const check = abilityCheck({
          modifier,
          dc,
          mode: advantage ? "advantage" : "normal",
        });
        const style =
          check.natural === 20
            ? " (natural 20)"
            : check.natural === 1
              ? " (natural 1)"
              : "";
        return ok(
          `${character.name} — ${SKILL_LABELS[skill]} check for "${reason}": d20 ${check.natural}${style} + ${modifier} = ${check.total} vs DC ${dc} — ${check.success ? "SUCCESS" : "FAILURE"}`,
          { check, modifier, proficient },
        );
      },
    }),

    saving_throw: tool({
      description:
        "Roll a d20 saving throw for the character taking this turn against a DC. Use when a trap, hazard, spell or monster effect calls for a save. Class save proficiency is applied automatically.",
      parameters: z.object({
        ability: AbilityEnum.describe("The ability the save uses."),
        dc: z
          .number()
          .int()
          .min(1)
          .max(30)
          .describe("Difficulty class: 10 easy, 15 medium, 20 hard, 25 very hard."),
        reason: z.string().describe("What is forcing the save, in one short phrase."),
        advantage: z.boolean().optional().describe("True to roll with advantage."),
      }),
      execute: async ({ ability, dc, reason, advantage }) => {
        const character = ctx.actingCharacter;
        if (!character) {
          return fail("No player character is taking this turn, so no save can be rolled.");
        }

        const modifier = savingThrowModifier(character, ability);
        const proficient =
          CLASS_PRESETS[character.className].saveProficiencies.includes(ability);
        const save = savingThrow({
          modifier,
          dc,
          mode: advantage ? "advantage" : "normal",
        });
        return ok(
          `${character.name} — ${ABILITY_LABELS[ability]} save for "${reason}": d20 ${save.natural} + ${modifier} = ${save.total} vs DC ${dc} — ${save.success ? "SUCCESS" : "FAILURE"}${proficient ? " (proficient)" : ""}`,
          { save, modifier, proficient },
        );
      },
    }),

    start_combat: tool({
      description:
        "Begin combat: add the whole party and the requested monsters, roll initiative, and set the first turn. Only call when no combat is active.",
      parameters: z.object({
        reason: z.string().describe("Why the fight starts, in one short phrase."),
        monsters: z
          .array(
            z.object({
              kind: MonsterKeySchema.describe("Monster key from the available list."),
              count: z.number().int().min(1).max(6).describe("How many of this monster."),
            }),
          )
          .min(1)
          .max(3)
          .describe("Monster groups that join the fight."),
      }),
      execute: async ({ reason, monsters }) => {
        if (ctx.party.length === 0) {
          return fail(
            "No player characters exist yet. Ask the players to create their characters first.",
          );
        }
        if (!ctx.party.some((character) => character.hp > 0)) {
          return fail("Every player character is down; combat cannot start.");
        }
        if (ctx.combat?.active) {
          return fail(
            "Combat is already active. Use spawn_monster to add enemies, or end_combat first.",
          );
        }

        const combat = startCombat({
          characters: ctx.party,
          monsters: monsters.map((monster) => ({
            kind: monster.kind,
            count: monster.count,
          })),
        });
        ctx.saveCombat(combat);

        const first = currentCombatant(combat);
        const order = combat.combatants
          .map(
            (combatant, index) =>
              `${index + 1}. ${combatant.name} (${combatant.id}) initiative ${combatant.initiative}`,
          )
          .join("; ");
        return ok(
          `Combat begins (${reason}). Initiative: ${order}. First turn: ${first?.name} (${first?.id}).`,
          { combat },
        );
      },
    }),

    spawn_monster: tool({
      description:
        "Add one or more monsters to an active combat and re-sort initiative. Use for reinforcements or summons.",
      parameters: z.object({
        kind: MonsterKeySchema.describe("Monster key from the available list."),
        count: z.number().int().min(1).max(6).describe("How many to add."),
      }),
      execute: async ({ kind, count }) => {
        const combat = ctx.combat;
        if (!combat?.active) {
          return fail("There is no active combat. Call start_combat first.");
        }
        const additions = Array.from({ length: count }, () =>
          createMonsterCombatant(kind),
        );
        const currentId = currentCombatant(combat)?.id ?? null;
        const combatants = sortByInitiative([...combat.combatants, ...additions]);
        const currentIndex = currentId
          ? combatants.findIndex((combatant) => combatant.id === currentId)
          : -1;
        const next: CombatState = {
          ...combat,
          combatants,
          // Re-sorting initiative must not hand the turn to a different creature.
          turnIndex: currentIndex >= 0 ? currentIndex : 0,
        };
        ctx.saveCombat(next);
        return ok(
          `Added ${count} × ${BESTIARY[kind].name}. Initiative order updated.`,
          { combat: next, added: additions },
        );
      },
    }),

    attack: tool({
      description:
        "Resolve one attack against a combatant: rolls to hit versus AC, rolls damage on a hit, applies the damage and reports the result. Respect the current turn shown in the combat state.",
      parameters: z.object({
        attackerId: z.string().describe("Combatant id of the attacker."),
        targetId: z.string().describe("Combatant id of the target."),
        reason: z.string().optional().describe("Short description of the attack."),
        advantage: z
          .boolean()
          .optional()
          .describe("True to roll the attack with advantage."),
      }),
      execute: async ({ attackerId, targetId, reason, advantage }) => {
        const combat = ctx.combat;
        if (!combat?.active) {
          return fail("There is no active combat. Call start_combat first.");
        }
        const attacker = findCombatant(attackerId);
        const target = findCombatant(targetId);
        if (!attacker) {
          return fail(
            `Unknown attacker "${attackerId}". Valid ids: ${combat.combatants.map((c) => c.id).join(", ")}.`,
          );
        }
        if (!target) {
          return fail(
            `Unknown target "${targetId}". Valid ids: ${combat.combatants.map((c) => c.id).join(", ")}.`,
          );
        }
        if (attacker.hp <= 0) return fail(`${attacker.name} is down and cannot act.`);
        if (target.hp <= 0) return fail(`${target.name} is already down.`);

        const current = currentCombatant(combat);
        if (current && current.id !== attacker.id) {
          return fail(
            `It is ${current.name}'s turn (${current.id}), not ${attacker.name}'s. Continue the current turn or call next_turn.`,
          );
        }
        if (attacker.kind === "monster") {
          return fail(
            "Enemy attacks are resolved automatically by the rules engine. Do not roll for monsters; narrate the engine's result instead.",
          );
        }

        let attackBonus: number;
        let damage: string;
        let weaponName: string;

        if (attacker.kind === "pc") {
          const character = findCharacter(attacker.id);
          if (!character) return fail("No character sheet found for that combatant.");
          const preset = CLASS_PRESETS[character.className];
          const modifier = abilityModifier(character.abilities[preset.weapon.ability]);
          const parsed = parseDice(preset.weapon.damage);
          if (!parsed) return fail("The weapon has an invalid damage expression.");
          attackBonus = character.proficiencyBonus + modifier;
          damage = `${parsed.count}d${parsed.sides}${formatModifier(modifier)}`;
          weaponName = preset.weapon.name;
        } else {
          if (!attacker.monsterKind || !isMonsterKey(attacker.monsterKind)) {
            return fail(`No stat block found for ${attacker.name}.`);
          }
          const monster = BESTIARY[attacker.monsterKind];
          attackBonus = monster.attackBonus;
          damage = monster.damage;
          weaponName = `${monster.name} attack`;
        }

        const outcome = rollAttack({
          attackBonus,
          targetAc: target.ac,
          damage,
          mode: advantage ? "advantage" : "normal",
        });
        const label = reason ? ` (${reason})` : "";

        if (!outcome.hit) {
          return ok(
            `${attacker.name} attacks ${target.name} with ${weaponName}${label}: ${outcome.attack.total} vs AC ${target.ac} — MISS.`,
            { attack: outcome, targetHp: target.hp, targetMaxHp: target.maxHp },
          );
        }

        const dealt = outcome.damage?.total ?? 0;
        const wounded = applyDamage(target, dealt);
        const nextCombat: CombatState = {
          ...combat,
          combatants: combat.combatants.map((combatant) =>
            combatant.id === wounded.id ? wounded : combatant,
          ),
        };
        ctx.saveCombat(nextCombat);

        return ok(
          `${attacker.name} attacks ${target.name} with ${weaponName}${label}: ${outcome.attack.total} vs AC ${target.ac} — HIT${outcome.critical ? " (CRITICAL)" : ""} for ${dealt} damage. ${target.name} is at ${wounded.hp}/${wounded.maxHp}${wounded.hp === 0 ? " and is down" : ""}.`,
          {
            attack: outcome,
            targetHp: wounded.hp,
            targetMaxHp: wounded.maxHp,
            downed: wounded.hp === 0,
          },
        );
      },
    }),

    apply_damage: tool({
      description:
        "Apply direct damage to a character or combatant (traps, falling, spells that are already resolved). For weapon attacks use attack instead.",
      parameters: z.object({
        targetId: z
          .string()
          .describe("Combatant id, or the character id when outside combat."),
        amount: z.number().int().min(0).max(200).describe("Damage dealt."),
        reason: z.string().describe("Source of the damage."),
      }),
      execute: async ({ targetId, amount, reason }) => {
        const combat = ctx.combat;
        if (combat?.active) {
          const target = findCombatant(targetId);
          if (!target) {
            return fail(
              `Unknown combatant "${targetId}". Valid ids: ${combat.combatants.map((c) => c.id).join(", ")}.`,
            );
          }
          const wounded = applyDamage(target, amount);
          ctx.saveCombat({
            ...combat,
            combatants: combat.combatants.map((combatant) =>
              combatant.id === wounded.id ? wounded : combatant,
            ),
          });
          return ok(
            `${reason}: ${target.name} takes ${amount} damage and is at ${wounded.hp}/${wounded.maxHp}${wounded.hp === 0 ? " (down)" : ""}.`,
            { targetHp: wounded.hp, targetMaxHp: wounded.maxHp },
          );
        }

        const character = findCharacter(targetId);
        if (character) {
          const hp = Math.max(0, character.hp - amount);
          ctx.saveCharacter({ ...character, hp });
          return ok(
            `${reason}: ${character.name} takes ${amount} damage and is at ${hp}/${character.maxHp}.`,
            { targetHp: hp, targetMaxHp: character.maxHp },
          );
        }
        return fail(`Unknown target "${targetId}" and no active combat.`);
      },
    }),

    heal: tool({
      description:
        "Restore hit points to a character or combatant. Never exceeds maximum HP.",
      parameters: z.object({
        targetId: z
          .string()
          .describe("Combatant id, or the character id when outside combat."),
        amount: z.number().int().min(0).max(200).describe("Hit points restored."),
        reason: z.string().describe("Source of the healing."),
      }),
      execute: async ({ targetId, amount, reason }) => {
        const combat = ctx.combat;
        if (combat?.active) {
          const target = findCombatant(targetId);
          if (!target) {
            return fail(
              `Unknown combatant "${targetId}". Valid ids: ${combat.combatants.map((c) => c.id).join(", ")}.`,
            );
          }
          const restored = heal(target, amount);
          ctx.saveCombat({
            ...combat,
            combatants: combat.combatants.map((combatant) =>
              combatant.id === restored.id ? restored : combatant,
            ),
          });
          return ok(
            `${reason}: ${target.name} regains ${amount} HP and is at ${restored.hp}/${restored.maxHp}.`,
            { targetHp: restored.hp, targetMaxHp: restored.maxHp },
          );
        }

        const character = findCharacter(targetId);
        if (character) {
          const hp = Math.min(character.maxHp, character.hp + amount);
          ctx.saveCharacter({ ...character, hp });
          return ok(
            `${reason}: ${character.name} regains ${amount} HP and is at ${hp}/${character.maxHp}.`,
            { targetHp: hp, targetMaxHp: character.maxHp },
          );
        }
        return fail(`Unknown target "${targetId}" and no active combat.`);
      },
    }),

    next_turn: tool({
      description:
        "End the current combatant's turn and advance to the next living combatant in initiative order. Ends combat automatically when one side is wiped out.",
      parameters: z.object({}),
      execute: async () => {
        const combat = ctx.combat;
        if (!combat?.active) return fail("There is no active combat.");

        const currentCombatantResult = currentCombatant(combat);
        if (currentCombatantResult?.kind === "monster") {
          return ok(
            `${currentCombatantResult.name}'s turn is resolved automatically by the rules engine. Continue narrating the party's action.`,
          );
        }

        const { state: next, outcome } = advanceTurn(combat);
        for (const combatant of next.combatants) {
          if (combatant.kind !== "pc") continue;
          const character = findCharacter(combatant.id);
          if (character && character.hp !== combatant.hp) {
            ctx.saveCharacter({ ...character, hp: combatant.hp });
          }
        }

        if (outcome !== "ongoing") {
          ctx.saveCombat(null);
          return ok(
            outcome === "victory"
              ? "Victory — every enemy is down. Combat ends."
              : "Defeat — the party is down. Combat ends.",
            { outcome, combat: null },
          );
        }

        ctx.saveCombat(next);
        const currentCombatantNext = currentCombatant(next);
        const ownerId = currentCombatantNext?.kind === "pc"
          ? currentCombatantNext.playerId ?? null
          : null;
        const owner = ownerId
          ? ctx.players.find((player) => player.id === ownerId)?.name
          : null;
        return ok(
          `Round ${next.round}. It is now ${currentCombatantNext?.name}'s turn (${currentCombatantNext?.id})${owner ? `, played by ${owner}` : ""}.`,
          { combat: next, outcome },
        );
      },
    }),

    end_combat: tool({
      description:
        "End the current combat early (enemies flee, surrender, or the scene changes). Keeps everyone's current hit points.",
      parameters: z.object({
        reason: z.string().describe("How the fight ends."),
      }),
      execute: async ({ reason }) => {
        const combat = ctx.combat;
        if (!combat?.active) return fail("There is no active combat.");
        for (const combatant of combat.combatants) {
          if (combatant.kind !== "pc") continue;
          const character = findCharacter(combatant.id);
          if (character && character.hp !== combatant.hp) {
            ctx.saveCharacter({ ...character, hp: combatant.hp });
          }
        }
        ctx.saveCombat(null);
        return ok(`Combat ends: ${reason}.`, { combat: null });
      },
    }),

    award_xp: tool({
      description:
        "Award experience points to heroes after a fight, a discovery or a milestone. Levels, proficiency and maximum hit points are recomputed by the rules engine. Do not award experience during combat.",
      parameters: z.object({
        amount: z
          .number()
          .int()
          .min(1)
          .max(100_000)
          .describe("Experience points to award to each chosen character."),
        characterIds: z
          .array(z.string())
          .min(1)
          .optional()
          .describe(
            "Character ids to reward. Omit to award the whole party equally.",
          ),
        reason: z.string().describe("Why the experience was earned."),
      }),
      execute: async ({ amount, characterIds, reason }) => {
        if (ctx.combat?.active) {
          return fail("Award experience after the current combat ends.");
        }
        if (ctx.party.length === 0) {
          return fail("No player characters exist yet.");
        }

        const targets = characterIds
          ? ctx.party.filter((character) => characterIds.includes(character.id))
          : ctx.party;
        if (targets.length === 0) {
          return fail(
            `None of those character ids are in the party. Valid ids: ${ctx.party
              .map((character) => character.id)
              .join(", ")}.`,
          );
        }

        const lines: string[] = [];
        for (const target of targets) {
          const { character, levelsGained } = awardXp(target, amount);
          ctx.saveCharacter(character);
          lines.push(
            `${character.name}: +${amount} XP (${character.xp} total${
              levelsGained > 0 ? `, now level ${character.level}` : ""
            })`,
          );
        }
        return ok(`${reason} ${lines.join("; ")}.`, {
          amount,
          characterIds: targets.map((character) => character.id),
        });
      },
    }),

    remember: tool({
      description:
        "Record one durable fact for continuity: an NPC's name or motive, a promise, a discovery, a debt, or a lasting consequence. Keeps the campaign's running summary accurate.",
      parameters: z.object({
        fact: z
          .string()
          .describe("One short sentence worth remembering later."),
      }),
      execute: async ({ fact }) => {
        ctx.appendSummary(fact);
        return ok(`Remembered: ${fact}`);
      },
    }),
  };
}
