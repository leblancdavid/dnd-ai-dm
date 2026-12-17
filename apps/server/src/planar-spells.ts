import { characterSupplies, isExplorationSpellActive, PlanarSpellSchema, type CampaignProgress, type Character,
  type ExplorationSpellCast, type ExplorationSpellEffect, type PlanarAction, type PlanarSpell, type PartyScenes } from "@dnd/shared";
import { characterSpells, damageHero, hasHalflingLuck, rollDice, rollDie, samePartyScene, savingThrow, savingThrowModifier,
  SPELLS, spendSpellSlot, type Rng } from "@dnd/rules-engine";
import { consumeEndurance } from "./recovery-spells";

const planarKeys = new Set<string>(PlanarSpellSchema.options.map(({ shape }) => shape.spell.value));
const knowledge = { secondhand: 5, firsthand: 0, familiar: -5 };
const connection = { none: 0, likeness: -2, possession: -4, "body part": -10 };
const minuteUnits = { minutes: 1, hours: 60, days: 1440 };
const basePayment = { minutes: 100, hours: 1000, days: 10000 };
const nameIs = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
const fail = (error: string) => ({ ok: false as const, error });

export function planarError(spell: string, details?: PlanarSpell) {
  if (planarKeys.has(spell) !== Boolean(details) || (details && details.spell !== spell)) return "Provide matching planar spell options.";
  if ((details?.spell === "etherealness" || details?.spell === "astral_projection") &&
    new Set(details.companionIds).size !== (details.companionIds?.length ?? 0)) {
    return "List each companion once.";
  }
}

export function planarDuration(spell: string, slot: number, details?: PlanarSpell) {
  if (spell === "planar_binding") return ([1, 10, 30, 180, 366][slot - 5] ?? 1) * 1440;
  if (details?.spell === "planar_ally" && details.agreement) {
    const { unit, duration } = details.agreement.period;
    return duration * minuteUnits[unit];
  }
}

export function planarStateError(effect: ExplorationSpellEffect, party: ReadonlyMap<string, Character>, now: number) {
  const { spell, planar, etherealHeroIds, astralHeroIds, jarState, chestState, dreamStatus } = effect;
  if (planarError(spell, planar) || Boolean(etherealHeroIds) !== (spell === "etherealness") ||
    Boolean(astralHeroIds) !== (spell === "astral_projection") || Boolean(jarState) !== (spell === "magic_jar") ||
    Boolean(chestState) !== (spell === "secret_chest") || (dreamStatus && spell !== "dream")) return true;
  if (planar?.spell === "contingency" && planar.slotLevel < SPELLS[planar.companion].level) return true;
  if (jarState && (!party.has(effect.casterId) || !effect.checkDc ||
    new Set(jarState.resisted?.map(({ host }) => host.toLowerCase())).size !== (jarState.resisted?.length ?? 0) ||
    jarState.resisted?.some(({ untilMinute }) => untilMinute - now > 1440))) return true;
  if (planar?.spell === "planar_ally" && !planar.agreement) return true;
  if (planar?.spell === "dream" && planar.targetHeroId && !party.has(planar.targetHeroId)) return true;
  if (dreamStatus === "nightmare" && (planar?.spell !== "dream" || planar.approach.kind !== "nightmare" || effect.expiresMinute !== null)) return true;
  if (dreamStatus === "delivered" && effect.expiresMinute === null) return true;
  if (chestState && (chestState.castMinute > now || chestState.checkedDay > Math.max(60, Math.floor((now - chestState.castMinute) / 1440)))) return true;
  if (planar?.spell === "etherealness" || planar?.spell === "astral_projection") {
    const original = [effect.casterId, ...(planar.companionIds ?? [])];
    const remaining = planar.spell === "astral_projection" ? astralHeroIds : etherealHeroIds;
    const limit = planar.spell === "astral_projection" ? 9 : etherealLimit(effect.slotLevel ?? 7);
    return original.length > limit || new Set(original).size !== original.length ||
      original.some((id) => !party.has(id)) || new Set(remaining).size !== remaining?.length ||
      remaining?.some((id) => !original.includes(id));
  }
  return false;
}

function etherealLimit(slot: number) {
  return slot === 7 ? 1 : (slot - 7) * 3;
}

type Setup = {
  character: Character;
  effect?: Pick<ExplorationSpellEffect, "planar" | "chestState" | "etherealHeroIds" | "astralHeroIds" | "jarState">;
  blocked?: boolean;
  summary?: string;
  detail?: unknown;
  scryingBlocks?: CampaignProgress["scryingBlocks"];
  replaces?: (effect: ExplorationSpellEffect) => boolean;
  damagedEffects?: ExplorationSpellEffect[];
};

export function hasPlanarStatus(current: CampaignProgress, hero: Character, kind: "sequester" | "etherealness") {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  return current.explorationSpells?.some((effect) => isExplorationSpellActive(effect, now) &&
    (kind === "sequester" ? effect.planar?.spell === kind && effect.planar.targetKind === "creature" && nameIs(effect.target, hero.name)
      : effect.etherealHeroIds?.includes(hero.id)));
}

export function magicJarEffect(current: CampaignProgress, heroId: string) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  return current.explorationSpells?.find((effect) => effect.casterId === heroId && effect.jarState && isExplorationSpellActive(effect, now));
}

export function preparePlanar(current: CampaignProgress, character: Character, spell: string, cast: ExplorationSpellCast, slot: number,
  now: number, dc: number | undefined, party: Character[], scenes?: PartyScenes, rng?: Rng,
): { ok: true; setup: Setup } | { ok: false; error: string } {
  const { planar, target } = cast;
  const invalid = planarError(spell, planar);
  if (invalid) return fail(invalid);
  const setup: Setup = { character, effect: planar && { planar } };
  if (spell === "contact_other_plane") {
    const save = savingThrow({ dc: 15, modifier: savingThrowModifier(character, "int"), lucky: hasHalflingLuck(character.lineage), rng });
    setup.detail = { save };
    if (!save.success) {
      const damage = rollDice(6, 6, 0, rng);
      const protection = consumeEndurance(current, character.id, damage.total);
      const suffered = damage.total - protection.absorbed;
      const wounded = damageHero(character, suffered);
      if (protection.absorbed) setup.damagedEffects = protection.progress.explorationSpells;
      const supplies = characterSupplies(wounded);
      setup.character = { ...wounded, supplies: { ...supplies, revision: supplies.revision + 1, contactMadness: true } };
      setup.summary = `${character.name} fails the Intelligence save, takes ${suffered} psychic damage, and cannot act until a long rest or Greater Restoration.`;
      setup.detail = { save, damage, absorbed: protection.absorbed, cannotQuestion: true };
    }
  }
  switch (planar?.spell) {
    case "astral_projection": {
      const ids = [character.id, ...(planar.companionIds ?? [])];
      if (new Set(ids).size !== ids.length || ids.some((id) => {
        const hero = party.find((entry) => entry.id === id);
        return !hero || hero.hp <= 0 || !samePartyScene(character, hero, scenes) ||
          hasPlanarStatus(current, hero, "etherealness") || hasPlanarStatus(current, hero, "sequester") ||
          current.explorationSpells?.some((effect) => isExplorationSpellActive(effect, now) &&
            (effect.astralHeroIds?.includes(id) || (effect.jarState && effect.casterId === id)));
      })) return fail("Choose up to eight other willing, living heroes in the caster’s scene on a plane other than the Astral Plane.");
      setup.effect = { planar, astralHeroIds: ids };
      setup.summary = "The travelers project into the Astral Plane and leave their bodies in suspended animation.";
      break;
    }
    case "magic_jar":
      if (current.explorationSpells?.some((effect) => isExplorationSpellActive(effect, now) &&
        (effect.astralHeroIds?.includes(character.id) || (effect.jarState && effect.casterId === character.id)))) {
        return fail("The caster’s soul is already separated from its body.");
      }
      setup.effect = { planar, jarState: {} };
      setup.summary = "The caster’s soul enters the container and their body becomes catatonic.";
      break;
    case "contingency": {
      const companion = SPELLS[planar.companion];
      if (planar.slotLevel < companion.level || !characterSpells(character).some(({ key }) => key === companion.key)) {
        return fail("Choose a prepared companion spell and an eligible slot of fifth level or lower.");
      }
      const spent = spendSpellSlot(character, planar.slotLevel);
      if (!spent.ok) return spent;
      setup.character = spent.character;
      setup.replaces = (effect) => effect.spell === "contingency" && effect.casterId === character.id;
      setup.summary = `${companion.name} is held for the first occurrence of: ${planar.trigger}`;
      break;
    }
    case "scrying": {
      if (current.explorationSpells?.some((effect) => effect.spell === "sequester" && nameIs(effect.target, target))) {
        setup.blocked = true;
        setup.summary = "The spell cannot perceive the target.";
        break;
      }
      const { subject } = planar;
      if (subject.kind === "location") break;
      const blocks = (current.scryingBlocks ?? []).filter(({ untilMinute }) => untilMinute > now);
      const started = current.elapsedMinutes + (current.activityMinutes ?? 0);
      if (current.scryingBlocks?.some((entry) => entry.untilMinute > started && entry.casterId === character.id && nameIs(entry.target, target))) {
        return fail("This creature resisted this caster's Scrying less than 24 hours ago.");
      }
      if (dc === undefined) return fail("Scrying requires a spell save DC.");
      const save = subject.willinglyFails ? undefined : savingThrow({ dc,
        modifier: subject.saveModifier + knowledge[subject.knowledge] + connection[subject.connection], rng });
      setup.detail = { save };
      if (save?.success) {
        if (blocks.length >= 100 || !Number.isSafeInteger(now + 1440)) return fail("The journal cannot record another Scrying retry deadline.");
        setup.blocked = true;
        setup.summary = "The target resists; this caster cannot scry on it for 24 hours.";
        setup.scryingBlocks = [...blocks, { casterId: character.id, target, untilMinute: now + 1440 }];
      }
      break;
    }
    case "dream": {
      if (planar.targetHeroId) {
        const targetHero = party.find(({ id }) => id === planar.targetHeroId);
        if (!targetHero || targetHero.hp <= 0 || targetHero.lineage?.key === "high_elf" ||
          (!targetHero.lineage && /\belf\b/i.test(targetHero.ancestry) && !/\bhalf[\s-]*elf\b/i.test(targetHero.ancestry))) {
          return fail("Choose a living hero who sleeps.");
        }
      }
      break;
    }
    case "etherealness": {
      const ids = [character.id, ...(planar.companionIds ?? [])];
      if (ids.length > etherealLimit(slot) || ids.slice(1).includes(character.id)) return fail(`Use up to ${etherealLimit(slot)} travelers including the caster.`);
      if (ids.some((id) => {
        const hero = party.find((entry) => entry.id === id);
        return !hero || hero.hp <= 0 || !samePartyScene(character, hero, scenes) || hasPlanarStatus(current, hero, "etherealness");
      })) return fail("Choose conscious, willing heroes in the caster's scene who are not already ethereal.");
      setup.effect = { planar, etherealHeroIds: ids };
      break;
    }
    case "planar_binding": {
      if (dc === undefined) return fail("Planar Binding requires a spell save DC.");
      const save = savingThrow({ dc, modifier: planar.saveModifier, rng });
      setup.blocked = save.success;
      setup.detail = { save };
      setup.summary = save.success ? "The creature resists the binding." : "The creature is bound to the recorded service.";
      break;
    }
    case "secret_chest":
      setup.replaces = (effect) => effect.spell === "secret_chest" && effect.casterId === character.id;
      setup.effect = { planar, chestState: { onEthereal: true, castMinute: now, checkedDay: 60 } };
      setup.summary = current.explorationSpells?.some((effect) => setup.replaces?.(effect) && effect.chestState?.onEthereal)
        ? "The new chest is hidden. The previously hidden chest is lost." : "The chest and its contents are hidden on the Ethereal Plane.";
      break;
    case "instant_summons":
      if (current.explorationSpells?.some((effect) => effect.planar?.spell === "instant_summons" && nameIs(effect.planar.sapphire, planar.sapphire))) {
        return fail("Choose a different sapphire; this one is already inscribed.");
      }
      break;
    case "planar_ally":
      if (planar.agreement) {
        const { unit, duration } = planar.agreement.period;
        setup.detail = { suggestedGold: basePayment[unit] * duration };
        setup.summary = `${planar.agreement.ally} agrees to serve for ${duration} ${unit}.`;
      } else setup.summary = "An ally answers the petition, but no service has been agreed.";
      break;
  }
  return { ok: true, setup };
}

export function settleSecretChests(effects: ExplorationSpellEffect[] | undefined, now: number, rng?: Rng) {
  const lost: ExplorationSpellEffect[] = [];
  let changed = false;
  const updated = effects?.flatMap((effect) => {
    const state = effect.chestState;
    if (!state) return [effect];
    const dueDay = Math.floor((now - state.castMinute) / 1440);
    if (dueDay <= state.checkedDay) return [effect];
    changed = true;
    for (let day = state.checkedDay + 1; day <= dueDay; day++) {
      if (day >= 80 || rollDie(100, rng) <= 5 * (day - 60)) {
        lost.push(effect);
        return [];
      }
    }
    return [{ ...effect, chestState: { ...state, checkedDay: dueDay } }];
  });
  return { effects: changed ? updated : effects, lost };
}

export function secretChestLoss(effect: ExplorationSpellEffect) {
  return effect.chestState?.onEthereal ? `${effect.target} is irretrievably lost on the Ethereal Plane.`
    : `The link to ${effect.target} expires while the chest is present.`;
}

export function resolvePlanarAction(current: CampaignProgress, action: PlanarAction, casterId?: string, rng?: Rng) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  const entries = current.explorationSpells ?? [];
  const effect = entries.find((entry) => entry.id === action.effectId && isExplorationSpellActive(entry, now));
  if (!effect?.planar) return fail("Choose an active planar effect.");
  const details = effect.planar;
  const update = (log: string, replacement?: ExplorationSpellEffect, detail?: unknown, damage?: { heroId: string; amount: number },
    deathId?: string) => ({
    ok: true as const, log, detail, damage, deathId, progress: { ...current, revision: current.revision + 1,
      explorationSpells: entries.flatMap((entry) => entry.id !== effect.id ? [entry] : replacement ? [replacement] : []) },
  });
  switch (action.kind) {
    case "end-astral-projection": {
      if (details.spell !== "astral_projection" || !effect.astralHeroIds) return fail("Choose an active Astral Projection.");
      if (action.outcome.kind === "dismiss") {
        if (casterId !== effect.casterId || !effect.astralHeroIds.includes(casterId)) return fail("Only the projecting caster can dismiss the spell for everyone.");
        return update("The caster dismisses the spell; the travelers return to their bodies.");
      }
      const { heroId, kind } = action.outcome;
      if (!effect.astralHeroIds.includes(heroId)) return fail("Choose a traveler whose projection is still active.");
      const remaining = effect.astralHeroIds.filter((id) => id !== heroId);
      const death = kind === "cord-severed" || kind === "body-destroyed";
      return update(death ? "The traveler dies as their connection to their body is lost."
        : kind === "cross-plane" ? "The traveler’s body and possessions join them on the destination plane."
        : "The traveler’s projection ends and their soul returns to their body.",
        remaining.length ? { ...effect, astralHeroIds: remaining } : undefined, undefined, undefined, death ? heroId : undefined);
    }
    case "possess-humanoid": {
      if (details.spell !== "magic_jar" || !effect.jarState || effect.jarState.host || casterId !== effect.casterId || !effect.checkDc) {
        return fail("Use the caster’s active Magic Jar with no current host.");
      }
      const resisted = effect.jarState.resisted?.filter(({ untilMinute }) => untilMinute > now) ?? [];
      if (resisted.some(({ host }) => nameIs(host, action.host))) return fail("That humanoid is immune to this caster’s possession for 24 hours.");
      if (resisted.length >= 100 || !Number.isSafeInteger(now + 1440)) return fail("The journal cannot record another possession attempt.");
      const save = savingThrow({ dc: effect.checkDc, modifier: action.charismaSaveModifier, rng });
      return save.success ? update(`${action.host} resists and cannot be targeted again for 24 hours.`,
        { ...effect, jarState: { resisted: [...resisted, { host: action.host, untilMinute: now + 1440 }] } }, { save })
        : update(`The caster possesses ${action.host}; the host’s soul is trapped in the jar.`,
          { ...effect, jarState: { ...effect.jarState, host: action.host } }, { save });
    }
    case "leave-possessed-body": {
      if (details.spell !== "magic_jar" || !effect.jarState?.host || (!action.hostDied && casterId !== effect.casterId)) {
        return fail("Choose a possessed body. Only its possessor can leave it voluntarily.");
      }
      if (!action.hostDied && !action.jarInRange) return fail("The container must be within 100 feet to leave the host voluntarily.");
      const save = action.hostDied ? savingThrow({ dc: 15, modifier: action.charismaSaveModifier ?? 0, rng }) : undefined;
      if (save && (!save.success || !action.jarInRange)) {
        return update("The caster dies with the host.", undefined, { save }, undefined, effect.casterId);
      }
      const { host, ...jarState } = effect.jarState;
      return update(`The caster leaves ${host} and returns to the container.`, { ...effect, jarState }, save && { save });
    }
    case "end-magic-jar": {
      if (details.spell !== "magic_jar" || !effect.jarState) return fail("Choose an active Magic Jar.");
      const survives = action.bodyInRange && action.bodyAlive;
      return update(survives ? "The caster returns to their body and the container is destroyed."
        : "The container is destroyed and the caster cannot return to their body.", undefined, undefined, undefined, survives ? undefined : effect.casterId);
    }
    case "release-contingency":
      return details.spell === "contingency" ? update(action.reason === "trigger" ? `${SPELLS[details.companion].name} is released.`
        : "Contingency ends when the caster loses the statuette.") : fail("Choose an active Contingency.");
    case "deliver-dream": {
      if (details.spell !== "dream" || effect.dreamStatus) return fail("Choose a dream that has not yet reached its sleeping target.");
      if (details.approach.kind === "conversation") return update("The messenger enters the dream.", { ...effect, dreamStatus: "delivered" });
      if (!effect.checkDc || action.wisdomSaveModifier === undefined) return fail("Provide the sleeping target's Wisdom save modifier.");
      const save = savingThrow({ dc: effect.checkDc, modifier: action.wisdomSaveModifier, mode: details.approach.bodyPart ? "disadvantage" : "normal", rng });
      return save.success ? update("The target resists the nightmare.", undefined, { save })
        : update("The nightmare prevents the benefits of this sleep.", { ...effect, dreamStatus: "nightmare", expiresMinute: null }, { save });
    }
    case "wake-from-dream": {
      if (details.spell !== "dream") return fail("Choose an active Dream.");
      const damage = effect.dreamStatus === "nightmare" ? rollDice(3, 6, 0, rng) : undefined;
      return update(damage ? `The nightmare deals ${damage.total} psychic damage as the target wakes.` : "The dream ends.",
        undefined, { damage, deniesRest: Boolean(damage) },
        damage && details.targetHeroId ? { heroId: details.targetHeroId, amount: damage.total } : undefined);
    }
    case "leave-ethereal": {
      if (details.spell !== "etherealness" || !effect.etherealHeroIds?.includes(action.heroId)) return fail("Choose an affected traveler.");
      const remaining = effect.etherealHeroIds.filter((id) => id !== action.heroId);
      const amount = 2 * action.displacedFeet;
      return update(amount ? `The traveler returns and takes ${amount} force damage from the displacement.` : "The traveler returns safely.",
        remaining.length ? { ...effect, etherealHeroIds: remaining } : undefined, undefined, { heroId: action.heroId, amount });
    }
    case "cross-gate": {
      if (details.spell !== "gate" || (effect.areaId !== null && effect.areaId !== current.currentAreaId && action.from === "here")) {
        return fail("Choose a Gate that the traveler can enter from the front.");
      }
      return { ok: true as const, log: `${action.traveler} crosses the Gate toward ${action.from === "here" ? details.destination : effect.target}.`,
        progress: current };
    }
    case "release-sequester":
      if (details.spell !== "sequester" || (action.reason === "trigger" && !details.releaseCondition)) return fail("Choose a valid release condition or confirm damage.");
      return update(`${effect.target} is no longer sequestered.`);
    case "operate-secret-chest": {
      if (details.spell !== "secret_chest" || !effect.chestState || casterId !== effect.casterId) return fail("Use the caster's linked chest and its replica.");
      const chest = effect.chestState;
      if (action.operation !== "end" && ((action.operation === "recall") !== chest.onEthereal ||
        (action.contents && action.operation !== "send"))) return fail("Recall a hidden chest or send a present chest back with any updated contents.");
      const settled = settleSecretChests([effect], now, rng);
      if (settled.lost.length) return update(secretChestLoss(effect));
      const next = settled.effects![0].chestState!;
      if (action.operation === "end") return update(chest.onEthereal ? secretChestLoss(effect) : "The chest remains here; the Ethereal link ends.");
      return update(action.operation === "recall" ? "The chest appears within 5 feet." : "The chest returns to the Ethereal Plane.",
        { ...effect, chestState: { ...next, onEthereal: action.operation === "send" },
          planar: { ...details, contents: action.contents ?? details.contents } });
    }
    case "crush-sapphire":
      if (details.spell !== "instant_summons" || !nameIs(details.sapphire, action.sapphire)) return fail("Choose the correct inscribed sapphire.");
      return update(action.holder ? "The sapphire reveals the object's holder and approximate location." : `${effect.target} appears in hand.`,
        undefined, { holder: action.holder });
    case "finish-planar-service":
      if (details.spell !== "planar_ally" || !details.agreement) return fail("Choose an active planar ally's service.");
      return update(`${details.agreement.ally} completes the agreement and departs.`);
  }
}
