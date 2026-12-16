import { ABILITIES, characterSupplies, type Ability, type Character, type Combatant, type Lineage, type RevivalDetailsSchema } from "@dnd/shared";
import { abilityScoreCap, characterArmorClass, CLASS_PRESETS, maxHpFor } from "./character";
import { LINEAGES, lineageSkillChoices } from "./lineages";
import type { z } from "zod";
import type { Spell } from "./spells";
import { lifeAtZero } from "./vitality";
import { progressionHp, relieveExhaustion, relieveHeroExhaustion } from "./exhaustion";

export type RevivalDetails = z.infer<typeof RevivalDetailsSchema>;

export function reviveCreature<T extends Pick<Character, "name" | "hp" | "maxHp" | "life" | "supplies"> | Combatant>(
  target: T, spell: Spell, details: RevivalDetails,
) {
  const revival = spell.revival;
  if (!revival || details.confirmed !== true) {
    return { ok: false as const, error: "Confirm the spell components and that the remains and soul are eligible." };
  }
  if (lifeAtZero(target)?.status !== "dead") return { ok: false as const, error: "Choose a dead creature." };
  if (details.minutesSinceDeath < 0 || !Number.isFinite(details.minutesSinceDeath) ||
    details.minutesSinceDeath > revival.minutesSinceDeath) {
    return { ok: false as const, error: `${target.name} has been dead too long for ${spell.name}.` };
  }
  const revived = "kind" in target ? relieveExhaustion(target) : relieveHeroExhaustion(target);
  return { ok: true as const, target: { ...revived, hp: revival.fullHp ? revived.maxHp : 1, life: undefined } as T };
}

export function withRevivalPenalty(target: Character): Character {
  const supplies = characterSupplies(target);
  return { ...target, supplies: { ...supplies, revision: supplies.revision + 1, resurrectionPenalty: 4 } };
}

export function reincarnateHero(target: Character, lineage: Lineage): Character {
  const old = target.lineage;
  const bonus = (race: Lineage | undefined, ability: Ability) =>
    (race ? LINEAGES[race.key].bonuses[ability] ?? 0 : 0) +
    Number(race?.key === "half_elf" && race.abilityChoices.some((choice) => choice === ability));
  const abilities = { ...target.abilities };
  for (const ability of ABILITIES) abilities[ability] = Math.max(1,
    Math.min(abilityScoreCap(target, ability), abilities[ability] + bonus(lineage, ability) - bonus(old, ability)));
  const lostSkills = lineageSkillChoices(old);
  const skills = [...new Set([...target.skills.filter((skill) => !lostSkills.includes(skill)), ...lineageSkillChoices(lineage),
    ...(target.supplies?.loreCollege ?? []),
    ...(target.supplies?.background?.skills ?? [])])];
  const preset = CLASS_PRESETS[target.className];
  const normal = target.maxHp + (target.supplies?.exhaustionHpLoss ?? 0) - (target.supplies?.heroesFeast?.extraHp ?? 0);
  const health = progressionHp(target, Math.max(1, normal + maxHpFor(preset, abilities, target.level, target.feats, lineage) -
    maxHpFor(preset, target.abilities, target.level, target.feats, old)));
  const { maxHp } = health;
  const supplies = health.supplies ?? characterSupplies(target);
  const reborn = { ...target, lineage, ancestry: LINEAGES[lineage.key].name, abilities, skills, maxHp, hp: maxHp,
    expertise: target.expertise?.filter((skill) => skills.includes(skill)),
    supplies: { ...supplies, revision: supplies.revision + 1, ancestryTraining: undefined,
      breathWeaponSpent: undefined, relentlessEnduranceSpent: undefined } };
  return { ...reborn, ac: characterArmorClass(reborn) };
}
