import type { Combatant, SummonMember } from "@dnd/shared";
import type { Monster } from "./bestiary";

const sizes = {
  Tiny: { hp: 20, ac: 18, attackBonus: 8, damage: "1d4+4", strength: 4, dex: 18, cost: 1 },
  Small: { hp: 25, ac: 16, attackBonus: 6, damage: "1d8+2", strength: 6, dex: 14, cost: 1 },
  Medium: { hp: 40, ac: 13, attackBonus: 5, damage: "2d6+1", strength: 10, dex: 12, cost: 2 },
  Large: { hp: 50, ac: 10, attackBonus: 6, damage: "2d10+2", strength: 14, dex: 10, cost: 4 },
  Huge: { hp: 80, ac: 10, attackBonus: 8, damage: "2d12+4", strength: 18, dex: 6, cost: 8 },
};

export function animatedObjectCost(size: keyof typeof sizes) {
  return sizes[size].cost;
}

export function animatedObjectStats(object: NonNullable<NonNullable<Combatant["summoned"]>["object"]>): Monster {
  return {
    ...sizes[object.size], key: `animated_object_${object.size.toLowerCase()}`, name: `${object.size} Animated Object`,
    size: object.size === "Medium" ? undefined : object.size, creatureType: "construct", inorganic: true, xp: 0, passivePerception: 6, blindsight: 30,
    blindBeyondBlindsight: true, speed: object.mobility === "walk" ? 30 : 0,
    flySpeed: object.mobility === "fly" ? 30 : undefined, meleeName: "Slam", damageType: object.damageType ?? "bludgeoning",
    blurb: "A nonmagical object animated by a spell.",
    saves: { str: Math.floor((sizes[object.size].strength - 10) / 2), dex: Math.floor((sizes[object.size].dex - 10) / 2),
      con: 0, int: -4, wis: -4, cha: -5 },
  };
}

export function isObjectSummon(member: SummonMember): member is Extract<SummonMember, { kind: "object" }> {
  return member.kind === "object";
}
