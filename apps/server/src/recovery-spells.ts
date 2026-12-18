import { ChainFamiliarFormSchema, characterSupplies, isExplorationSpellActive, RecoverySpellSchema, type CampaignProgress, type Character,
  type ExplorationSpellCast, type ExplorationSpellEffect, type PartyScenes, type RecoveryAction, type RecoverySpell, type SpellCompanion } from "@dnd/shared";
import { expireExplorationWildShape, familiarProfile, hasPactChain, hasVoiceOfTheChainMaster, healHero, inspirationAtMinute, lifeAtZero,
  rollAttack, rollDice, samePartyScene, type Rng } from "@dnd/rules-engine";

const recoveryKeys = new Set<string>(RecoverySpellSchema.options.map(({ shape }) => shape.spell.value));
const sameName = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
const fail = (error: string) => ({ ok: false as const, error });

export function recoveryError(spell: string, recovery?: RecoverySpell) {
  if (recoveryKeys.has(spell) !== Boolean(recovery) || (recovery && recovery.spell !== spell)) return "Provide matching recovery or companion options.";
  if (recovery?.spell === "regenerate" && recovery.reattach && !recovery.limb) return "Name the severed body part being reattached.";
  if (recovery && "heroIds" in recovery && new Set(recovery.heroIds).size !== recovery.heroIds.length) return "Choose each hero once.";
}

export function validRecoveryEffect(effect: ExplorationSpellEffect, heroes: ReadonlyMap<string, Character>, now: number) {
  const { recovery, spell, regenerateStart, endurancePools, houndAttackBonus } = effect;
  if (recoveryError(spell, recovery) || (regenerateStart !== undefined) !== (spell === "regenerate") ||
    (houndAttackBonus !== undefined) !== (spell === "faithful_hound") || (regenerateStart !== undefined &&
      (regenerateStart > now || effect.expiresMinute !== regenerateStart + 60))) return false;
  if (recovery && "heroIds" in recovery && recovery.heroIds.some((id) => !heroes.has(id))) return false;
  if (recovery?.spell === "enhance_ability") {
    if (recovery.heroIds.length > (effect.slotLevel ?? 2) - 1) return false;
    if (recovery.ability === "con") return endurancePools?.length === recovery.heroIds.length &&
      new Set(endurancePools.map(({ heroId }) => heroId)).size === recovery.heroIds.length &&
      endurancePools.every(({ heroId }) => recovery.heroIds.includes(heroId));
  }
  return endurancePools === undefined;
}

export function activeEnhancement(current: CampaignProgress, hero: Character, ability: string) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  return (current.explorationSpells ?? []).some((effect) => isExplorationSpellActive(effect, now) &&
    effect.recovery?.spell === "enhance_ability" && effect.recovery.ability === ability && effect.recovery.heroIds.includes(hero.id));
}

export function consumeEndurance(current: CampaignProgress, heroId: string, damage: number) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  const active = (current.explorationSpells ?? []).filter((entry) => isExplorationSpellActive(entry, now));
  const falseLife = active.find(entry => entry.casterId === heroId && entry.spell === "false_life");
  if (falseLife?.falseLifeHp && damage > 0) {
    const absorbed = Math.min(damage, falseLife.falseLifeHp);
    const falseLifeHp = falseLife.falseLifeHp - absorbed;
    return { absorbed, progress: { ...current, explorationSpells: current.explorationSpells?.flatMap(entry =>
      entry !== falseLife ? [entry] : falseLifeHp ? [{ ...entry, falseLifeHp }] : []) } };
  }
  const effect = active
    .sort((left, right) => (right.endurancePools?.find((pool) => pool.heroId === heroId)?.hp ?? 0) -
      (left.endurancePools?.find((pool) => pool.heroId === heroId)?.hp ?? 0))[0];
  const temporary = effect?.endurancePools?.find((pool) => pool.heroId === heroId)?.hp ?? 0;
  const absorbed = Math.min(temporary, Math.max(0, damage));
  if (!absorbed || !effect) return { progress: current, absorbed: 0 };
  return { absorbed, progress: { ...current, explorationSpells: current.explorationSpells?.map((entry) => entry.id !== effect.id ? entry : {
    ...entry, endurancePools: entry.endurancePools?.map((pool) => pool.heroId === heroId ? { ...pool, hp: pool.hp - absorbed } : pool),
  }) } };
}

type RecoverySetup = {
  effect?: Pick<ExplorationSpellEffect, "recovery" | "regenerateStart" | "endurancePools" | "houndAttackBonus">;
  updates?: Character[];
  companions?: SpellCompanion[];
  summary?: string;
  replaces?: (effect: ExplorationSpellEffect) => boolean;
};

export function prepareRecovery(progress: CampaignProgress, caster: Character, spell: string, cast: ExplorationSpellCast,
  slot: number, now: number, duration: number, heroes: Character[], scenes: PartyScenes | undefined, newId: () => string,
  spellAttack: number | null, rng?: Rng,
): { ok: true; setup: RecoverySetup } | { ok: false; error: string } {
  const { recovery, target } = cast;
  const error = recoveryError(spell, recovery);
  if (error) return fail(error);
  const setup: RecoverySetup = { effect: recovery && { recovery } };
  if (recovery && "heroIds" in recovery) {
    const limit = recovery.spell === "heroes_feast" ? 12 + Number(recovery.heroIds.includes(caster.id)) : slot - 1;
    if (recovery.heroIds.length > limit) return fail(`Choose up to ${limit} recipients for this cast.`);
    const recipients = recovery.heroIds.map((id) => heroes.find((hero) => hero.id === id));
    if (recipients.some((hero) => !hero || hero.hp <= 0 || !samePartyScene(caster, hero, scenes))) return fail("Choose living, willing heroes in the caster's scene.");
    if (recovery.spell === "heroes_feast") {
      setup.updates = (recipients as Character[]).flatMap((hero) => {
        const extraHp = rollDice(2, 10, 0, rng).total;
        const supplies = characterSupplies(hero);
        const old = supplies.heroesFeast;
        if (old && old.untilMinute > now && old.extraHp > extraHp) return [];
        const baseMax = hero.maxHp - (old?.extraHp ?? 0);
        const hp = old && old.untilMinute > now ? hero.hp + extraHp - old.extraHp : Math.min(hero.hp, baseMax) + extraHp;
        return [{ ...hero, hp, maxHp: baseMax + extraHp,
          supplies: { ...supplies, revision: supplies.revision + 1, heroesFeast: { extraHp, untilMinute: now + duration } } }];
      });
      setup.summary = `The feast is finished. ${recipients.length} diners gain its benefits for 24 hours.`;
    } else if (recovery.ability === "con") {
      setup.effect = { recovery, endurancePools: recovery.heroIds.map((heroId) => ({ heroId, hp: rollDice(2, 6, 0, rng).total })) };
    }
  }
  switch (recovery?.spell) {
    case "regenerate": {
      const hero = heroes.find(({ id }) => id === cast.wardTargetId);
      if (!hero || lifeAtZero(hero)?.status === "dead") return fail("Choose a living hero to regenerate.");
      const roll = rollDice(4, 8, 15, rng);
      setup.updates = [healHero(hero, roll.total)];
      setup.effect = { recovery, regenerateStart: now };
      setup.summary = `${hero.name} regains ${setup.updates[0].hp - hero.hp} HP and begins regenerating.`;
      setup.replaces = (entry) => entry.spell === spell && entry.wardTargetId === hero.id;
      break;
    }
    case "find_familiar":
    case "find_steed":
    case "awaken": {
      if (recovery.spell === "find_familiar" && ChainFamiliarFormSchema.safeParse(recovery.form).success && !hasPactChain(caster)) {
        return fail("That familiar form requires Pact of the Chain.");
      }
      const companions = progress.spellCompanions ?? [];
      const kind = recovery.spell === "find_familiar" ? "familiar" : recovery.spell === "find_steed" ? "steed" : "awakened";
      const existing = companions.find((entry) => kind === "awakened" ? entry.kind === kind && sameName(entry.name, target)
        : entry.kind === kind && entry.casterId === caster.id);
      if (kind === "awakened" && existing) return fail("That creature has already been awakened.");
      if (!existing && companions.length >= 100) return fail("The journal has reached its companion limit.");
      const common = { id: existing?.id ?? newId(), casterId: caster.id, name: target };
      let next: SpellCompanion;
      if (recovery.spell === "awaken") {
        const charmedUntilMinute = now + 30 * 1440;
        if (!Number.isSafeInteger(charmedUntilMinute)) return fail("Campaign time limit reached.");
        next = { ...common, kind: "awakened", originalKind: recovery.kind, language: recovery.language, charmedUntilMinute };
      } else if (recovery.spell === "find_familiar") {
        next = { ...common, kind: "familiar", form: recovery.form, spirit: recovery.spirit, status: "present",
          lastScareDay: existing?.kind === "familiar" ? existing.lastScareDay : undefined,
          ...(existing?.kind === "familiar" && existing.form === recovery.form && {
            hp: existing.status === "lost" ? undefined : existing.hp,
            shape: existing.status === "lost" ? undefined : existing.shape,
          }) };
      } else {
        next = existing?.kind === "steed" ? { ...existing, status: "present", hp: existing.status === "lost" ? undefined : existing.hp }
          : { ...common, kind: "steed", form: recovery.form, spirit: recovery.spirit, language: recovery.language, status: "present" };
      }
      setup.companions = [...companions.filter((entry) => entry !== existing), next];
      setup.summary = next.kind === "awakened" ? `${target} awakens with Intelligence 10 and speaks ${next.language}.`
        : `${next.name} ${existing ? "returns or assumes its recorded form" : "appears"} as a ${next.form}.`;
      break;
    }
    case "faithful_hound":
      if (spellAttack === null) return fail("The watchdog needs the caster's spell attack bonus.");
      setup.effect = { recovery, houndAttackBonus: spellAttack };
      break;
  }
  return { ok: true, setup };
}

export function finishRecoveryClock(hero: Character, previous: CampaignProgress, now: number) {
  const then = previous.elapsedMinutes + (previous.activityMinutes ?? 0);
  let updated = hero;
  const feast = hero.supplies?.heroesFeast;
  if (feast && feast.untilMinute <= now) {
    const maxHp = Math.max(1, hero.maxHp - feast.extraHp);
    const supplies = characterSupplies(hero);
    updated = { ...hero, maxHp, hp: Math.min(hero.hp, maxHp),
      supplies: { ...supplies, revision: supplies.revision + 1, heroesFeast: undefined } };
  }
  if (now <= then) return updated;
  if (updated.supplies?.carriedInspiration) {
    const supplies = updated.supplies;
    updated = { ...updated, supplies: { ...supplies, revision: supplies.revision + 1,
      carriedInspiration: inspirationAtMinute(updated, now) } };
  }
  const regrowth = previous.explorationSpells?.find(({ spell, wardTargetId }) => spell === "regenerate" && wardTargetId === hero.id);
   if (!regrowth?.expiresMinute || regrowth.regenerateStart === undefined) return expireExplorationWildShape(updated, now);
  const minutes = Math.min(now, regrowth.expiresMinute) - Math.max(then, regrowth.regenerateStart);
   if (minutes > 0) {
     const shape = updated.supplies?.carriedWildShape;
     const start = Math.max(then, regrowth.regenerateStart);
     const shapedMinutes = shape ? Math.max(0, Math.min(minutes, Math.ceil(shape.minute + shape.rounds / 10) - start - 1)) : 0;
     if (shapedMinutes > 0) updated = healHero(updated, shapedMinutes * 10);
     if (minutes > shapedMinutes) {
       updated = healHero(expireExplorationWildShape(updated, start + shapedMinutes + 1), (minutes - shapedMinutes) * 10);
     }
   }
   return expireExplorationWildShape(updated, now);
}

export function resolveRecoveryAction(current: CampaignProgress, action: RecoveryAction, party: Character[],
  options: { casterId?: string; host?: boolean; rng?: Rng } = {},
) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  if ("companionId" in action) {
    const companions = current.spellCompanions ?? [];
    const companion = companions.find(({ id }) => id === action.companionId);
    if (!companion) return fail("Choose a recorded companion.");
    if (action.kind === "familiar-contact") {
      const caster = party.find(hero => hero.id === options.casterId && hero.id === companion.casterId);
      if (!caster || caster.hp <= 0 || caster.supplies?.contactMadness || companion.kind !== "familiar" ||
        companion.status !== "present" || !action.samePlane || !action.sceneConfirmed) {
        return fail("Only a conscious caster can contact their present familiar on the same plane.");
      }
      const voice = hasVoiceOfTheChainMaster(caster);
      if (!voice && (action.feet === undefined || action.feet > 100)) return fail("Confirm the familiar is within 100 feet.");
      if (action.mode === "speak" && !voice) return fail("Speaking through a familiar requires Voice of the Chain Master.");
      if (Boolean(action.words) !== (action.mode !== "senses")) return fail("Supply the declared words only for telepathy or speech.");
      const name = companion.name;
      const senses = action.mode === "senses" || action.mode === "speak";
      const profile = familiarProfile(companion.form);
      const log = action.mode === "telepathy" ? `${caster.name} communicates telepathically with ${name}: “${action.words}”`
        : action.mode === "speak" ? `${caster.name} speaks through ${name} in their own voice: “${action.words}”`
        : `${caster.name} sees and hears through ${name}.`;
      return { ok: true as const, log: log + (senses
        ? ` This uses an action and lasts until the start of ${caster.name}’s next turn. Use the familiar’s senses; the caster is blind and deaf to their own surroundings.` : ""),
        detail: { mode: action.mode, form: companion.form, senses: senses && profile ? {
          darkvision: profile.darkvision, blindsight: profile.blindsight, devilsSight: profile.devilsSight,
        } : undefined },
        progress: current };
    }
    let replacement: SpellCompanion | undefined;
    let log: string;
    if (action.kind === "harm-awakened") {
      if (companion.kind !== "awakened" || (companion.charmedUntilMinute ?? 0) <= now) return fail("Choose a creature with an active awakened charm.");
      replacement = { ...companion, charmedUntilMinute: undefined };
      log = `${companion.name} is no longer charmed.`;
    } else {
      if (companion.kind === "awakened" || (!options.host && companion.casterId !== options.casterId && action.action !== "lost")) {
        return fail("Choose the caster's bonded spirit.");
      }
      if (action.action === "recall" && (companion.kind !== "familiar" || companion.status !== "dismissed")) {
        return fail("Only a temporarily dismissed familiar can be recalled without recasting.");
      }
      if ((action.action === "dismiss" || action.action === "lost") && companion.status !== "present") return fail("Choose a present spirit.");
      const status = action.action === "recall" ? "present" : action.action === "dismiss" ? "dismissed" : "lost";
      replacement = action.action === "release" ? undefined : companion.kind === "familiar" && status === "lost"
        ? { ...companion, status, hp: undefined } : { ...companion, status };
      log = `${companion.name}: ${replacement ? status : "released from the bond"}.`;
    }
    return { ok: true as const, log, progress: { ...current, revision: current.revision + 1,
      spellCompanions: companions.flatMap((entry) => entry.id !== companion.id ? [entry] : replacement ? [replacement] : []) } };
  }

  const effects = current.explorationSpells ?? [];
  const effect = effects.find((entry) => entry.id === action.effectId && isExplorationSpellActive(entry, now) &&
    (entry.areaId === null || entry.areaId === current.currentAreaId));
  if (!effect?.recovery) return fail("Choose an active spell in this area.");
  const details = effect.recovery;
  const update = (log: string, replacement?: ExplorationSpellEffect, character?: Character) => ({
    ok: true as const, log, character, progress: { ...current, revision: current.revision + 1,
      explorationSpells: effects.flatMap((entry) => entry.id !== effect.id ? [entry] : replacement ? [replacement] : []) },
  });
  switch (action.kind) {
    case "eat-goodberry": {
      const hero = party.find(({ id }) => id === action.heroId);
      if (details.spell !== "goodberry" || !hero || hero.hp <= 0 || hero.supplies?.contactMadness) {
        return fail("Choose a hero who can act and has access to an unexpired berry.");
      }
      return update(`${hero.name} eats one Goodberry and is nourished for the day.`,
        details.berries > 1 ? { ...effect, recovery: { ...details, berries: details.berries - 1 } } : undefined, healHero(hero, 1));
    }
    case "alter-form":
      if (details.spell !== "alter_self" || effect.casterId !== options.casterId) return fail("Only the caster can change their current form.");
      return update(`Alter Self changes to ${action.form.mode}.`, { ...effect, recovery: { ...details, form: action.form } });
    case "hound-detect": {
      if (details.spell !== "faithful_hound") return fail("Choose a Faithful Hound.");
      const barks = !action.passwordSpoken || !sameName(action.passwordSpoken, details.password);
      return { ok: true as const, log: barks ? "The Faithful Hound barks loudly." : "The Faithful Hound stays quiet.",
        detail: { barks }, progress: current };
    }
    case "hound-bite": {
      if (details.spell !== "faithful_hound" || effect.houndAttackBonus === undefined) return fail("Choose a Faithful Hound with a recorded attack bonus.");
      const attack = rollAttack({ attackBonus: effect.houndAttackBonus, targetAc: action.targetAc, damage: "4d8", rng: options.rng });
      return { ok: true as const, log: attack.hit ? `The hound bites ${action.target} for ${attack.damage?.total ?? 0} piercing damage.`
        : `The hound misses ${action.target}.`, detail: { attack }, progress: current };
    }
    case "hound-out-of-range":
      return details.spell === "faithful_hound" ? update("The Faithful Hound vanishes.") : fail("Choose a Faithful Hound.");
  }
}
