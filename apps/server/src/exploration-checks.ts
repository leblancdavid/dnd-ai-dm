import { tool } from "ai";
import { z } from "zod";
import {
  ABILITY_LABELS, SKILL_LABELS, SkillCheckSchema, ToolCheckSchema,
  type CampaignDifficulty, type Character, type Combatant, type CombatState, type ExplorationCheck,
  type SkillCheck, type ToolCheck,
} from "@dnd/shared";
import {
  SKILL_ABILITY, abilityCheck, abilityModifier, ancestryHistory, applyCheckFloor, armorImposesStealthDisadvantage,
  characterTraining, combatCheckMode, encumbrancePenalty, favoredEnemyAdvantage, favorsTerrain, formatModifier,
  hasHalflingLuck, heroDifficultyClass, indomitableMight, loadDisadvantage, reliableTalentMinimum,
  resolveAbilityCheck, skillCheckModifier, untrainedCheckBonus, type D20Result, type Rng, type Roll,
} from "@dnd/rules-engine";
import { fail, ok } from "./tool-result";
import type { ToolContext } from "./tools";

export function resolveSkillCheck(
  character: Character, input: SkillCheck, difficulty?: CampaignDifficulty, combatant?: Combatant | null,
  foresight = false,
  stealthWard = 0,
  glibness = false,
  enhanced = false,
  combat?: CombatState | null,
  rng?: Rng,
) {
  const { skill, dc: baseDc, advantage, disadvantage } = input;
  const lore = ancestryHistory(character, skill, input.historySubject);
  const modifier = skillCheckModifier(character, skill, combatant ?? undefined, input.historySubject, input.withDragon, input.relatedTerrain) +
    (skill === "stealth" ? stealthWard : 0);
  const dc = heroDifficultyClass(baseDc, difficulty);
  const transformed = Boolean(combatant?.wildShape || character.supplies?.carriedWildShape);
  const mode = combatCheckMode(combatant ?? null, SKILL_ABILITY[skill], advantage || foresight || enhanced || favoredEnemyAdvantage(character, input),
    disadvantage || (!combatant && (Boolean(character.supplies?.exhaustion) ||
      (!transformed && loadDisadvantage(encumbrancePenalty(character) === 20, SKILL_ABILITY[skill])))) ||
    (skill === "stealth" && !transformed && Boolean(character.supplies?.equipment?.armor) &&
      armorImposesStealthDisadvantage(character, combatant)), combat);
  const glibCheck = glibness && SKILL_ABILITY[skill] === "cha";
  const roll = abilityCheck({ modifier, dc, mode, minimumTotal: indomitableMight(character, SKILL_ABILITY[skill], combatant),
    minimumFace: glibCheck ? 15 :
      reliableTalentMinimum(character, skill, input.historySubject),
    lucky: hasHalflingLuck(character.lineage),rng });
  return finishSkillRoll(character, input, roll, dc, lore || character.skills.includes(skill), glibCheck);
}

export function finishSkillRoll(
  character: Character, input: ExplorationCheck, roll: D20Result, dc: number,
  proficient: boolean, glibCheck: boolean, inspiration?: Roll,
) {
  const bonus = inspiration?.total ?? 0;
  const modifier = roll.modifier + bonus;
  const revised = inspiration ? applyCheckFloor({ ...roll, modifier, total: (roll.rolledTotal ?? roll.total) + bonus,
    rolledTotal: undefined }, roll.rolledTotal === undefined ? undefined : roll.total) : roll;
  const check = resolveAbilityCheck(revised, dc);
  const natural = check.effectiveFace !== undefined ? ` (${glibCheck ? "Glibness" : "Reliable Talent"}: ${check.effectiveFace})` : "";
  const bonusNote = inspiration ? ` (includes ${bonus} Bardic Inspiration)` : "";
  const label = "tool" in input ? `${ABILITY_LABELS[input.ability]} (${input.tool})` : SKILL_LABELS[input.skill];
  return {
    ok: true,
    summary: `${character.name} — ${label} check for "${input.reason}": d20 ${check.natural}${natural}${formatModifier(modifier)}${bonusNote} = ${check.rolledTotal !== undefined ? `${check.rolledTotal} → Indomitable Might: ` : ""}${check.total} vs DC ${dc} — ${check.success ? "SUCCESS" : "FAILURE"}`,
    check,
    modifier,
    proficient,
    ...(inspiration && { inspiration }),
  };
}

export function toolCheckOptions(hero: Character, input: ToolCheck, options: {
  foresight?: boolean; enhanced?: boolean; glibness?: boolean;
} = {}) {
  const { tool, ability, advantage, disadvantage, relatedTerrain } = input;
  const proficient = characterTraining(hero).tools.includes(tool);
  const expert = tool === "Thieves’ tools" && hero.className === "rogue" && hero.supplies?.thievesExpertise;
  const naturalExplorer = (ability === "int" || ability === "wis") && favorsTerrain(hero, relatedTerrain);
  const modifier = abilityModifier(hero.abilities[ability]) - (hero.supplies?.resurrectionPenalty ?? 0) +
    (proficient ? hero.proficiencyBonus * (expert || naturalExplorer ? 2 : 1) : untrainedCheckBonus(hero, ability));
  const mode = combatCheckMode(null, ability, advantage || options.enhanced || options.foresight,
    disadvantage || Boolean(hero.supplies?.exhaustion) || loadDisadvantage(encumbrancePenalty(hero) === 20, ability));
  const glibness = ability === "cha" && Boolean(options.glibness);
  const minimumFace = glibness ? 15 : proficient && hero.className === "rogue" && hero.level >= 11 ? 10 : undefined;
  return { modifier, mode, proficient, glibness, minimumFace };
}

export function resolveToolCheck(hero: Character, input: ToolCheck, difficulty?: CampaignDifficulty,
  options?: Parameters<typeof toolCheckOptions>[2], rng?: Rng) {
  const { proficient, glibness, ...profile } = toolCheckOptions(hero, input, options);
  const dc = heroDifficultyClass(input.dc, difficulty);
  const roll = abilityCheck({ ...profile, dc, minimumTotal: indomitableMight(hero, input.ability),
    lucky: hasHalflingLuck(hero.lineage), rng });
  return finishSkillRoll(hero, input, roll, dc, proficient, glibness);
}

export interface ExplorationCheckRequests {
  stageSkillCheck?: (characterId: string, check: SkillCheck, changedCircumstances?: string) => string | null;
  stageToolCheck?: (characterId: string, check: ToolCheck, changedCircumstances?: string) => string | null;
}

export function buildExplorationCheckTools(
  ctx: ToolContext,
  { checkCharacter, findCombatant, resolvingPartyDecision }: {
    checkCharacter(characterId?: string): Character | null;
    findCombatant(id: string): Combatant | null;
    resolvingPartyDecision: boolean;
  },
  { stageSkillCheck, stageToolCheck }: ExplorationCheckRequests = {},
) {
  return {
    ...(stageSkillCheck && {
      request_skill_check: tool({
        description: "Pause a submitted exploration action and prompt its player to roll before narrating an uncertain, consequential outcome. The reason is player-facing: describe the attempted action based on what this hero knows, without naming what the roll could uncover. Call this tool by itself and wait for the roll.",
        inputSchema: SkillCheckSchema.extend({
          characterId: z.string().describe("The submitted action's acting character ID."),
          changedCircumstances: z.string().trim().min(1).max(300).optional()
            .describe("Explain the specific change in the fiction if the planned check, DC or no-roll ruling no longer fits."),
        }),
        execute: async ({ characterId, changedCircumstances, ...check }) => {
          if (ctx.combat?.active) return fail("Use the combat controls for combat checks.");
          const error = stageSkillCheck(characterId, check, changedCircumstances);
          return error ? fail(error) : ok("The table is waiting for the player's roll.");
        },
      }),
    }),
    ability_check: tool({
      description:
        "Resolve a skill check immediately when request_skill_check is unavailable. Adds the matching ability modifier and proficiency.",
      inputSchema: SkillCheckSchema.extend({
        characterId: z.string().optional().describe("Only for a party decision: the character attempting the check."),
      }),
      execute: async ({ characterId, ...check }) => {
        if (stageSkillCheck && !ctx.combat?.active) return fail("Use request_skill_check so the player can roll.");
        const character = checkCharacter(characterId);
        if (!character) {
          return fail(resolvingPartyDecision ? "Use a valid party character ID for the check." : "No eligible character for this check; use the acting character.");
        }

        const foresight = !ctx.combat?.active && ctx.heroWards?.().some(({ heroId, spell }) => heroId === character.id && spell === "foresight");
        const stealthWard = !ctx.combat?.active && check.skill === "stealth" ? ctx.stealthWardBonus?.(character) : undefined;
        if (character.supplies?.contactMadness) return fail("This hero cannot act until Contact Other Plane's madness ends.");
        const enhanced = !ctx.combat?.active && ctx.enhancement?.(character, SKILL_ABILITY[check.skill]);
        return resolveSkillCheck(character, check, ctx.difficulty, findCombatant(character.id), foresight, stealthWard, ctx.glibness?.(character), enhanced, ctx.combat);
      },
    }),
    ...(stageToolCheck && {
      request_tool_check: tool({
        description: "Pause a submitted exploration action for a player tool check. Confirm access, choose the ability and base DC, and wait for the player’s roll. Do not also roll a skill.",
        inputSchema: ToolCheckSchema.extend({
          characterId: z.string().min(1),
          changedCircumstances: z.string().trim().min(1).max(300).optional()
            .describe("Explain the specific change if this replaces an offered skill check or a no-roll ruling."),
        }),
        execute: async ({ characterId, changedCircumstances, ...check }) => {
          if (ctx.combat?.active) return fail("Use the combat controls during initiative.");
          const error = stageToolCheck(characterId, check, changedCircumstances);
          return error ? fail(error) : ok("The table is waiting for the player’s tool check.");
        },
      }),
    }),
    tool_check: tool({
      description: "Resolve an exploration tool check immediately only when no player check can be requested. Confirm tool access first.",
      inputSchema: ToolCheckSchema.extend({ characterId: z.string().optional() }),
      execute: async ({ characterId, ...check }) => {
        if (stageToolCheck) return fail("Use request_tool_check so the player can roll.");
        const hero = characterId === ctx.actingCharacter?.id ? ctx.actingCharacter : checkCharacter(characterId);
        if (ctx.combat?.active || !hero?.hp || hero.supplies?.contactMadness) return fail("Choose a conscious hero outside combat.");
        if (hero.supplies?.carriedWildShape) return fail("Revert from Wild Shape before using tools.");
        return resolveToolCheck(hero, check, ctx.difficulty, {
          foresight: ctx.heroWards?.().some(({ heroId, spell }) => heroId === hero.id && spell === "foresight"),
          enhanced: ctx.enhancement?.(hero, check.ability),
          glibness: ctx.glibness?.(hero),
        }, ctx.rng);
      },
    }),
  };
}
