import type { Character, Combatant } from "@dnd/shared";
import { offerDamageReactions, shieldSpellSlots, type DamageReactionOffer } from "@dnd/rules-engine";

export function heroAttackReaction(target: Combatant, character?: Character | null) {
  if (!character?.playerId) return undefined;
  if (character.className === "monk" && character.level >= 3 && !target.wildShape) return "deflect-missiles" as const;
  if (character.className === "rogue" && character.level >= 5) return "uncanny-dodge" as const;
  return !target.antimagicSuppressed && shieldSpellSlots(character).length > 0 ? "shield" as const : undefined;
}

export function combatDamageOffer(findCharacter: (id: string) => Character | null | undefined): DamageReactionOffer {
  const offer: DamageReactionOffer = (state, sourceId, hits, continuation) => offerDamageReactions(state, sourceId,
    hits.filter(({ damage }) => (damage ?? 0) > 0).map(({ targetId }) => targetId), findCharacter, continuation);
  offer.endTurnHero = findCharacter;
  return offer;
}
