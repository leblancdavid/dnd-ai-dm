import type { Character, Combatant } from "@dnd/shared";
import { canUseMetamagic, hasUncannyDodge, offerDamageReactions, shieldSpellSlots, SPELLS, type DamageReactionOffer } from "@dnd/rules-engine";

export function heroAttackReaction(target: Combatant, character?: Character | null) {
  if (!character?.playerId) return undefined;
  if (character.className === "monk" && character.level >= 3 && !target.wildShape) return "deflect-missiles" as const;
  if (hasUncannyDodge(character)) return "uncanny-dodge" as const;
   if (!target.antimagicSuppressed && shieldSpellSlots(character).length) {
     return canUseMetamagic(character, SPELLS.shield, "subtle") ? "subtle-shield" as const : "shield" as const;
   }
}

export function combatDamageOffer(findCharacter: (id: string) => Character | null | undefined): DamageReactionOffer {
  const offer: DamageReactionOffer = (state, sourceId, hits, continuation) => offerDamageReactions(state, sourceId,
    hits.filter(({ damage }) => (damage ?? 0) > 0).map(({ targetId }) => targetId), findCharacter, continuation,
    hits.find(hit => hit.attackTarget)?.targetId);
  offer.findHero = findCharacter;
  return offer;
}
