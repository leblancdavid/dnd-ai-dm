import type { Ability, Character, Combatant, CombatState, ControlCast, SpellCondition } from "@dnd/shared";
import { compulsionDirection } from "./battlefield-magic";
import { applySpellCondition, auraOfProtectionBonus, automaticallyFailsCombatSave, canConcentrate, combatArmorClass, combatAttackMode,
  combatCheckMode, combatSaveMode, combatSavingThrow, combatTurn, currentCombatant, isCombatTarget, killCombatant, randomId, resolveCombatDamage, spendCombatAction,
  spellRollModifier, useLegendaryResistance } from "./combat";
import { combatConditions, hasFreedomOfMovement, hasTimedCombatEffect, reconcileSpellConditions } from "./spell-conditions";
import { encounterDestinations, encounterEffectDistance, isSilenced } from "./encounter-layout";
import { defaultRng, attackHits, rollD20, rollDice, rollDie, type D20Result, type Rng } from "./dice";
import { monsterStats } from "./bestiary";
import { hasHalflingLuck } from "./lineages";
import { spellAttackBonus, spellSaveDC, type Spell } from "./spells";
import { revealCombatant } from "./stealth";

const fail = (error: string) => ({ ok: false as const, error });
const advanced = new Set(["command", "flesh_to_stone", "maze", "divine_word", "feeblemind", "bestow_curse", "contagion"]);
const choices = new Set(["command", "flesh_to_stone", "bestow_curse", "contagion"]);
const outsiders = new Set(["celestial", "elemental", "fey", "fiend"]);
const counted = new Set(["flesh_to_stone", "contagion"]);
export const resolvesControlCast = (key: string) => advanced.has(key);
export const needsControlChoice = (key: string) => choices.has(key);

function curseDuration(slot: number) {
  if (slot === 9) return undefined;
  if (slot >= 7) return 14_400;
  if (slot >= 5) return 4800;
  return slot === 4 ? 100 : 10;
}

function defeat(target: Combatant) {
  if (target.deathWardExpiresRound !== undefined) return { ...target, deathWardExpiresRound: undefined };
  return killCombatant(target);
}

export function resolveControlCast(state: CombatState, caster: Character, spell: Spell, slot: number, targets: Combatant[],
  modifier: (target: Combatant, ability: Ability) => number, choice?: ControlCast, rng: Rng = defaultRng,
) {
  const source = currentCombatant(state);
  const dc = spellSaveDC(caster, spell);
  if (!source || dc === null || !targets.length) return fail("Choose eligible combatants for the spell.");
  if ((choice && choice.kind !== spell.key) || (choices.has(spell.key) && !choice)) {
    return fail(`Supply the matching options for ${spell.name}.`);
  }
  if (choice?.kind === "divine_word" && (new Set(choice.awayFromHome).size !== choice.awayFromHome.length ||
    choice.awayFromHome.some((id) => !targets.some((target) => target.id === id)))) return fail("Identify selected creatures away from their home plane.");
  const duration = spell.key === "bestow_curse" ? curseDuration(slot) : spell.concentration?.rounds;
  const focuses = spell.concentration && (spell.key !== "bestow_curse" || slot < 5);
  const concentration = focuses && spell.concentration ? {
    id: randomId(), spell: spell.concentration.spell, targetId: targets[0].id,
    saveModifier: modifier(source, "con"), expiresRound: state.round + duration!,
  } : undefined;
  if (concentration) state = reconcileSpellConditions({ ...state, combatants: state.combatants.map((actor) =>
    actor.id === source.id ? { ...actor, concentration: undefined } : actor) });
  const initialDamage = spell.key === "feeblemind" ? rollDice(4, 6, 0, rng) : undefined;
  const outcomes = new Map<string, Combatant>();
  const results = targets.map(({ id }) => {
    let target = state.combatants.find((actor) => actor.id === id)!;
    const result = (summary: string, extra = {}) => {
      outcomes.set(target.id, target);
      return { targetId: target.id, name: target.name, hp: target.hp, summary: `${target.name} ${summary}`, ...extra };
    };
    const effect = (condition: SpellCondition["condition"], fields: Partial<SpellCondition> = {}) => {
      target = applySpellCondition(target, { spell: spell.key as SpellCondition["spell"], sourceId: source.id,
        condition, concentrationId: concentration?.id, ...fields });
    };
    const conditions = combatConditions(target);
    const stats = monsterStats(target);
    if ((spell.key === "command" || spell.key === "divine_word") && (conditions.includes("deafened") || isSilenced(state, target))) {
      return result("cannot hear the spell.");
    }
    if (spell.key === "command" && (stats?.creatureType === "undead" || conditions.includes("feebleminded"))) {
      return result("is unaffected by Command.");
    }
    if (spell.key === "flesh_to_stone" && (stats?.conditionImmunities?.includes("petrified") || hasFreedomOfMovement(target))) {
      return result("cannot be restrained by the spell.");
    }
    if (spell.key === "maze") {
      effect("banished");
      return result("vanishes into the maze.");
    }
    if (choice?.kind === "contagion") {
      const attack = rollD20((spellAttackBonus(caster, spell) ?? 0) + spellRollModifier(state, source, rng),
        combatAttackMode(source, target, false, false, encounterEffectDistance(state, source, target), state), rng, undefined, hasHalflingLuck(caster.lineage));
      if (!attackHits(attack, combatArmorClass(state, target, source))) return result("avoids the diseased touch.", { attack });
      if (target.divineHealth || target.purityOfBody || stats?.creatureType === "construct" || stats?.creatureType === "undead") {
        return result("is unaffected by the disease.", { attack });
      }
      effect("diseased", { disease: choice.disease, dc, saveModifier: modifier(target, "con"),
        progress: { failures: 0, successes: 0 }, expiresRound: state.round + 100_800 });
      return result(`contracts ${choice.disease}.`, { attack });
    }
    const damage = initialDamage && resolveCombatDamage(target, initialDamage.total, false, rng, "psychic", state);
    if (damage) target = damage.target;
    const ability = spell.saveAbility!;
    const save = automaticallyFailsCombatSave(target, ability) ? null : combatSavingThrow(state, target, {
      ability, dc, modifier: modifier(target, ability) + auraOfProtectionBonus(state, target),
      mode: combatSaveMode(target, ability, "spell"), rng, lucky: hasHalflingLuck(target.lineage),
    });
    const resisted = useLegendaryResistance(target, save);
    target = resisted.target;
    const damageSummary = damage ? `takes ${damage.damage} psychic damage and ` : "";
    const extra = { save: resisted.save, damage: damage?.damage, legendaryResistance: resisted.legendaryResistance };
    if (resisted.success) return result(`${damageSummary}resists ${spell.name}.`, extra);
    if (choice?.kind === "command") {
      const index = state.combatants.findIndex((actor) => actor.id === id);
      effect("commanded", { command: choice.word, startsRound: state.round + Number(index <= state.turnIndex) });
      return result(`must ${choice.word} on its next turn.`, extra);
    }
    if (spell.key === "divine_word") {
      const hp = target.hp;
      const out = choice?.kind === "divine_word" && choice.awayFromHome.includes(id) && outsiders.has(stats?.creatureType ?? "");
      if (hp <= 20) target = defeat(target);
      if (target.hp > 0 || hp === 0 && target.life?.status !== "dead") {
        if (hp > 20 && hp <= 50) {
          const conditions: SpellCondition["condition"][] = ["deafened"];
          if (hp <= 40) conditions.push("blinded");
          if (hp <= 30) conditions.push("stunned");
          const expiresRound = state.round + (hp <= 30 ? 600 : hp <= 40 ? 100 : 10);
          for (const condition of conditions) if (!stats?.conditionImmunities?.includes(condition)) effect(condition, { expiresRound });
        }
        if (out) effect("banished", { expiresRound: state.round + 14_400 });
      }
      const summary = hp <= 20 ? (target.life?.status === "dead" ? "dies instantly." : "survives through Death Ward.") :
        out ? "is banished." : hp <= 50 ? "suffers the word's effects." : "has too many hit points to be affected.";
      return result(summary, extra);
    }
    if (choice?.kind === "flesh_to_stone") {
      effect("restrained", { dc, saveModifier: modifier(target, "con"), progress: { failures: 0, successes: 0 } });
      return result("starts turning to stone.", extra);
    }
    if (choice?.kind === "bestow_curse") {
      effect("cursed", { curse: choice.curse, dc, saveModifier: modifier(target, "wis"),
        expiresRound: concentration || duration === undefined ? undefined : state.round + duration });
      return result("is cursed.", extra);
    }
    if (target.hp > 0) effect("feebleminded");
    return result(`${damageSummary}${target.hp > 0 ? "is feebleminded" : "falls"}.`, extra);
  });
  const combatants = state.combatants.map((actor) => {
    const next = outcomes.get(actor.id) ?? actor;
    return next.id === source.id && concentration && canConcentrate(next) ? { ...next, concentration } : next;
  });
  return { ok: true as const, targets: results, state: reconcileSpellConditions({ ...state, combatants }) };
}

export function escapeMaze(state: CombatState, actor: Combatant, intelligenceModifier: number, rng: Rng = defaultRng, savedRoll?: D20Result) {
  const effect = actor.spellConditions?.find(({ spell }) => spell === "maze");
  if (!effect || !canConcentrate(actor) || actor.surprised || currentCombatant(state)?.id !== actor.id) return fail("Only the current creature trapped in Maze can try to escape.");
  const spent = spendCombatAction(combatTurn(state));
  if (!spent.ok) return spent;
  const automatic = actor.monsterKind === "minotaur" || actor.monsterKind === "goristro";
  const roll = automatic ? undefined : savedRoll ?? rollD20(intelligenceModifier,
    combatCheckMode(actor, "int", false, false, state), rng, undefined, hasHalflingLuck(actor.lineage));
  const success = !roll || roll.total >= 20;
  const check = roll && { ...roll, dc: 20, success };
  return { ok: true as const, check, success, state: reconcileSpellConditions({ ...state, turn: spent.turn,
    combatants: state.combatants.map((entry) => success && entry.id === actor.id ? { ...entry,
      spellConditions: entry.spellConditions?.filter((item) => item !== effect) } : entry) }) };
}

const diseaseAbility = {
  "blinding sickness": "wis", "filth fever": "str", "flesh rot": "cha",
  mindfire: "int", seizure: "dex", "slimy doom": "con",
} as const;

export const controlCheckDisadvantage = (actor: Combatant, ability: Ability) => actor.spellConditions?.some(({ curse, disease }) =>
  curse?.kind === "ability" && curse.ability === ability || disease && diseaseAbility[disease] === ability);
export const controlSaveDisadvantage = (actor: Combatant, ability: Ability) => actor.spellConditions?.some(({ curse, disease }) =>
  curse?.kind === "ability" && curse.ability === ability || disease && disease !== "flesh rot" && diseaseAbility[disease] === ability);
export const diseaseAttackDisadvantage = (actor: Combatant, ability: Ability) => actor.spellConditions?.some(({ disease }) =>
  (ability === "str" && disease === "filth fever") || (ability === "dex" && disease === "seizure"));
export const curseDamageDice = (actor: Combatant, sourceId: string) => actor.spellConditions?.some((effect) =>
  effect.sourceId === sourceId && effect.curse?.kind === "damage") ? 1 : 0;
export function curseSpellDamage(actor: Combatant, sourceId: string, critical: boolean, rng: Rng) {
  return curseDamageDice(actor, sourceId) ? { amount: rollDice(critical ? 2 : 1, 8, 0, rng).total, type: "necrotic" as const } : undefined;
}

export function validControlCondition(state: CombatState, target: Combatant, effect: SpellCondition): boolean | undefined {
  const { spell, condition, sourceId, concentrationId, expiresRound, progress } = effect;
  const source = state.combatants.find(({ id }) => id === sourceId);
  const linked = Boolean(concentrationId && source?.concentration?.id === concentrationId && source.concentration.spell === spell);
  const save = effect.dc !== undefined && effect.saveModifier !== undefined;
  const remaining = expiresRound === undefined ? undefined : expiresRound - state.round;
  switch (spell) {
    case "command":
      return Boolean(source && effect.command && condition === "commanded" && !concentrationId && !save &&
        expiresRound === undefined && effect.startsRound !== undefined && effect.startsRound >= state.round && effect.startsRound <= state.round + 1);
    case "divine_word":
      return Boolean(source && !concentrationId && !save && remaining !== undefined && remaining <= 14_400 &&
        ["deafened", "blinded", "stunned", "banished"].includes(condition));
    case "feeblemind":
      return Boolean(source && condition === "feebleminded" && !concentrationId && !save && expiresRound === undefined);
    case "maze":
      return linked && condition === "banished" && !save && expiresRound === undefined;
    case "confusion":
    case "weird":
      return linked && condition === (spell === "confusion" ? "confused" : "frightened") && save && expiresRound === undefined;
    case "flesh_to_stone":
      return expiresRound === undefined && (linked ? save && progress !== undefined &&
        condition === (progress.failures === 3 ? "petrified" : "restrained") : !concentrationId && !progress && !save && condition === "petrified");
    case "contagion":
      return Boolean(source && effect.disease && condition === "diseased" && progress && save &&
        !concentrationId && remaining !== undefined && remaining <= 100_800);
    case "bestow_curse": {
      const slot = effect.slotLevel ?? 3;
      const duration = curseDuration(slot);
      return Boolean(source && effect.curse && condition === "cursed" && save &&
        (slot < 5 ? linked && remaining === undefined : !concentrationId &&
          (duration === undefined ? remaining === undefined : remaining !== undefined && remaining <= duration)));
    }
    case "branding_smite":
      return linked && source?.concentration?.targetId === target.id && condition === "branded" && !save && remaining === undefined;
  }
}

export function countedControlSave(effect: SpellCondition, success: boolean): SpellCondition | null | undefined {
  if ((!counted.has(effect.spell) && effect.spell !== "prismatic_spray" && effect.spell !== "prismatic_wall") ||
    !effect.progress || effect.progress.failures === 3) return undefined;
  const failures = effect.progress.failures + Number(!success);
  const successes = effect.progress.successes + Number(success);
  if (successes === 3) return null;
  return { ...effect, progress: { failures, successes },
     ...(failures === 3 && (effect.spell === "flesh_to_stone" || effect.spell === "prismatic_spray" || effect.spell === "prismatic_wall") &&
       { condition: "petrified" as const }) };
}

export function resolveControlTurn(state: CombatState, actor: Combatant, rng: Rng = defaultRng) {
  if (!canConcentrate(actor) || actor.surprised) return state;
  const turn = combatTurn(state);
  const command = actor.spellConditions?.find((effect) => effect.command && effect.startsRound === state.round);
  if (command?.command) {
    const grovel = command.command === "grovel" && !monsterStats(actor)?.conditionImmunities?.includes("prone");
    return { ...state, turn: { ...turn, control: { kind: "command", word: command.command, sourceId: command.sourceId } as const,
      ...(command.command === "flee" && { dashed: true }) },
    combatants: grovel ? state.combatants.map((entry) => entry.id === actor.id ? { ...entry,
      conditions: [...new Set([...entry.conditions, "prone"])] } : entry) : state.combatants };
  }
  if (actor.spellConditions?.some(({ spell, disease }) => spell === "confusion" || disease === "mindfire")) {
    const roll = rollDie(10, rng);
    const melee = roll === 7 || roll === 8 ? state.combatants.filter((entry) => entry.id !== actor.id && isCombatTarget(entry) &&
      (encounterEffectDistance(state, actor, entry) ?? 5) <= (monsterStats(actor)?.meleeReach ?? 5)) : [];
    return { ...state, turn: { ...turn, control: { kind: "confusion", roll,
      ...(roll === 1 && { direction: rollDie(8, rng) }), ...(melee.length && { targetId: melee[rollDie(melee.length, rng) - 1].id }),
    } as const } };
  }
  const curse = actor.spellConditions?.find((entry) => entry.curse?.kind === "inaction" && entry.dc !== undefined && entry.saveModifier !== undefined);
  if (!curse) return state;
  const save = combatSavingThrow(state, actor, { ability: "wis", dc: curse.dc!,
    modifier: curse.saveModifier! + auraOfProtectionBonus(state, actor), mode: combatSaveMode(actor, "wis", "spell"),
    rng, lucky: hasHalflingLuck(actor.lineage) });
  const resisted = useLegendaryResistance(actor, save);
  return { ...state, turn: resisted.success ? turn : { ...turn, control: { kind: "curse" } as const },
    combatants: state.combatants.map((entry) => entry.id === actor.id ? resisted.target : entry) };
}

export function controlAllows(state: CombatState, kind: string, targetId?: string) {
  const rule = state.turn?.control;
  if (!rule || kind === "end-turn" || kind === "death-save") return true;
  if (rule.kind === "command") return (rule.word === "approach" || rule.word === "flee") && kind === "move";
  if (rule.kind === "curse") return ["move", "stand", "bonus-action", "offhand"].includes(kind);
  if (rule.roll >= 9) return true;
  if (rule.roll === 1) return kind === "move";
  return (rule.roll === 7 || rule.roll === 8) && Boolean(rule.targetId) &&
    (kind === "roll-attack-damage" || kind === "finish-inspired-attack" || (kind === "attack" && rule.targetId === targetId));
}

export function requiredControlAction(state: CombatState, actor: Combatant): string | undefined {
  if (compulsionDirection(state, actor) && canConcentrate(actor) &&
    encounterDestinations(state, actor).some(({ moveCost, movement }) => moveCost <= movement)) {
    return "Use the movement required by Compulsion before ending the turn.";
  }
  const rule = state.turn?.control;
  if (!rule || !canConcentrate(actor)) return;
  const moves = rule.kind === "command" && (rule.word === "approach" || rule.word === "flee") ||
    rule.kind === "confusion" && rule.roll === 1;
  if (moves && encounterDestinations(state, actor).some(({ moveCost, movement }) => moveCost <= movement)) {
    return "Use the movement required by the spell before ending the turn.";
  }
  if (rule.kind === "confusion" && rule.targetId && !state.turn?.action &&
    state.combatants.some((target) => target.id === rule.targetId && isCombatTarget(target))) {
    return "Make the required melee attack before ending the turn.";
  }
}

export function brandingHit(source: Combatant, target: Combatant): Combatant {
  if (source.concentration?.spell !== "branding_smite" || source.concentration.targetId !== source.id || target.hp <= 0) return target;
  return applySpellCondition(revealCombatant({ ...target,
    spellConditions: target.spellConditions?.filter(({ condition }) => condition !== "invisible"),
    conditions: target.conditions.filter((condition) => condition !== "invisible"),
  }), { sourceId: source.id, spell: "branding_smite", condition: "branded", concentrationId: source.concentration.id });
}
