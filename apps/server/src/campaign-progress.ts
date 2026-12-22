import {
  MAX_CAMPAIGN_QUESTS,
  MAX_ITEM_QUANTITY,
  MAX_QUEST_UPDATES,
  TRACKED_ITEMS,
  EXPLORATION_LABELS,
  campaignProgress,
  characterSupplies,
  gearQuantity,
  setGearQuantity,
  explorationSource,
  isExplorationSpellActive,
  type CampaignPlay,
  type CampaignProgress,
  type CampaignProgressCommand,
  type Character,
  type QuestUpdate,
  type ToolEvent,
} from "@dnd/shared";
import { SPELLS, damageHero, gearName, hasHalflingLuck, heroDifficultyClass, lifeAtZero, protectionAuraFor, rollDice, savingThrow, savingThrowModifier } from "@dnd/rules-engine";
import { newId } from "./db";
import { resolveExplorationConcentration } from "./exploration-spells";
import { activateSceneWard } from "./construction-spells";
import { activateTravelEffect } from "./travel-spells";
import { travelObstacle, travelParty } from "./story-route";
import { settledPuzzles } from "./story-state";
import { resolveInfluenceAction } from "./influence-spells";
import { keepsPhysicalResult, resolveEnvironmentAction } from "./environment-spells";
import { resolvePlanarAction, secretChestLoss, settleSecretChests } from "./planar-spells";
import { consumeEndurance, resolveRecoveryAction } from "./recovery-spells";
import { resolveSceneMagicAction } from "./scene-magic";
import { breakJournalFocus, resolveSummonJournal } from "./summon-journal";
import { undeadSummon } from "@dnd/rules-engine";
import { changeCoins, formatMoney } from "@dnd/rules-engine";

export function changeInventory(party: Character[], input: { recipientId: string; item: string; quantity: number }, operation: "add" | "remove") {
  const recipient = party.find(({ id }) => id === input.recipientId);
  if (!recipient) return { ok: false as const, error: "Choose a hero at this table." };
  const item = TRACKED_ITEMS.get(input.item);
  if (!item) return { ok: false as const, error: "Choose a tracked SRD item." };

  const supplies = characterSupplies(recipient);
  const inventory = supplies.inventory ?? [];
  const stack = inventory.find((stack) => stack.item === input.item);
  const current = stack?.quantity ?? 0;
  const quantity = operation === "add" ? current + input.quantity : current - input.quantity;
  if (quantity < 0) return { ok: false as const, error: "That hero does not have that many of this item." };
  if (quantity > MAX_ITEM_QUANTITY) return { ok: false as const, error: "That hero has reached the quantity limit for this item." };
  const remaining = inventory.filter((stack) => stack.item !== input.item);
  if (quantity > 0) remaining.push({ ...stack, item: input.item, quantity });
  const character = { ...recipient, supplies: { ...supplies, revision: supplies.revision + 1, inventory: remaining } };
  const detail = operation === "add" ? `${recipient.name} receives ${input.quantity} × ${item.name}.`
    : `Removed ${input.quantity} × ${item.name} from ${recipient.name}'s inventory.`;
  return { ok: true as const, character, detail };
}

export function addQuestUpdate(current: CampaignProgress, questId: string, update: QuestUpdate):
  { ok: true; progress: CampaignProgress } | { ok: false; error: string } {
  const quest = current.quests.find(({ id }) => id === questId);
  if (!quest || quest.status !== "active") return { ok: false, error: "Choose an active quest." };
  const updates = quest.updates ?? [];
  const comparable = (text: string) => text.toLowerCase().replace(/\s+/g, " ").replace(/[.!?]+$/, "");
  if (updates.some(({ text }) => comparable(text) === comparable(update.text))) {
    return { ok: false, error: "This update is already in the journal." };
  }
  if (updates.length >= MAX_QUEST_UPDATES) return { ok: false, error: "This quest has reached its update limit." };
  return { ok: true, progress: {
    ...current,
    revision: current.revision + 1,
    quests: current.quests.map((entry) => entry.id === questId ? { ...quest, updates: [...updates, update] } : entry),
  } };
}

export function applyProgressCommand(play: CampaignPlay, command: CampaignProgressCommand, party: Character[]):
  { ok: true; progress: CampaignProgress; log: string; character?: Character; toolEvent?: ToolEvent } | { ok: false; error: string } {
  const current = campaignProgress(play);
  if (command.revision !== current.revision) {
    return { ok: false, error: "Campaign progress changed. Try again with the latest journal." };
  }
  const progress = { ...current, revision: current.revision + 1 };
  let chestLosses = "";
  const expireSpells = () => {
    const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
    if (!Number.isSafeInteger(now)) return false;
    progress.explorationSpells = progress.explorationSpells?.filter((effect) => isExplorationSpellActive(effect, now));
    const chests = settleSecretChests(progress.explorationSpells, now);
    progress.explorationSpells = chests.effects;
    if (chests.lost.length) chestLosses = ` ${chests.lost.map(secretChestLoss).join(" ")}`;
    return true;
  };
  switch (command.kind) {
    case "encumbrance": {
      const recipient = party.find(({ id }) => id === command.recipientId);
      if (!recipient) return { ok: false, error: "Choose a hero at this table." };
      const supplies = characterSupplies(recipient);
      if (Boolean(supplies.variantEncumbrance) === command.enabled) {
        return { ok: false, error: "That carrying rule is already in effect." };
      }
      const character = { ...recipient, supplies: { ...supplies, revision: supplies.revision + 1,
        variantEncumbrance: command.enabled ? true as const : undefined } };
      return { ok: true, progress, character,
        log: `**Carrying rules.** ${recipient.name} now uses ${command.enabled ? "variant encumbrance" : "standard carrying capacity"}.` };
    }
    case "market": {
      if (Boolean(current.marketOpen) === command.open) return { ok: false, error: "The market already has that status." };
      progress.marketOpen = command.open ? true : undefined;
      return { ok: true, progress, log: command.open ? "**Market open.** Trade from your character's supplies." : "**Market closed.**" };
    }
    case "coins": {
      const recipient = party.find(({ id }) => id === command.recipientId);
      if (!recipient) return { ok: false, error: "Choose a hero at this table." };
      const adding = command.operation === "add";
      const character = changeCoins(recipient, adding ? command.copper : -command.copper);
      if (!character) return { ok: false, error: adding ? "That exceeds the purse limit." : "That hero has insufficient funds." };
      return { ok: true, progress, character,
        log: `**Purse.** ${character.name} ${adding ? "receives" : "pays"} ${formatMoney(command.copper)}.` };
    }
    case "travel": {
      const from = current.currentAreaId;
      const to = command.areaId;
      const area = play.plan?.areas.find(({ id }) => id === command.areaId);
      const samePath = (path: { from: string; to: string }) =>
        (path.from === from && path.to === to) || (path.to === from && path.from === to);
      if (!from || !area || !play.plan?.routes.some(samePath)) {
        return { ok: false, error: "Choose a destination connected to the party's current area." };
      }
      const obstacle=travelObstacle(play.plan,from,to,play.narrative,settledPuzzles(play.narrative,current));
      if (obstacle?.kind==="puzzle")
        return {ok:false,error:"The passage is still closed. Finish the mechanism or accept its bypass before travelling through."};
      if (obstacle?.kind==="guard")
        return {ok:false,error:"The route ahead is still guarded. Resolve the encounter before travelling through."};
      const travelers=travelParty(party,command.carriedHeroIds,play.plan.length==="one-off" ? command.minutes : 0);
      if ("error" in travelers) return {ok:false,error:travelers.error!};
      progress.currentAreaId = to;
      progress.marketOpen = undefined;
      progress.elapsedMinutes += command.minutes ?? 0;
      if (!expireSpells()) return { ok: false, error: "Travel time limit reached." };
      progress.visitedAreaIds = [...new Set([...current.visitedAreaIds, to])];
      if (!current.travelledPaths.some(samePath)) {
        progress.travelledPaths = [...current.travelledPaths, { from, to }];
      }
      if(play.plan.prepared && !travelers.carrying) {
        const when=command.minutes===1 ? "A minute later, you" : command.minutes ? `After ${command.minutes} minutes, you` : "You";
        const verb=current.visitedAreaIds.includes(to)?"return to":"reach";
        return {ok:true,progress,log:`${when} ${verb} ${area.name}.${chestLosses}`};
      }
      const duration = command.minutes ? ` after ${command.minutes} min of travel` : "";
      const subject=travelers.carrying ? `${travelers.walkers} ${travelers.verb} to` : "The party arrives at";
      return { ok: true, progress, log: `**Travel.** ${subject} ${area.name}${travelers.carrying}${duration}.${chestLosses}` };
    }
    case "advance-time": {
      progress.activityMinutes = (current.activityMinutes ?? 0) + command.minutes;
      if (!expireSpells()) return { ok: false, error: "Campaign time limit reached." };
      return { ok: true, progress, log: `**Time passes.** ${command.minutes} ${command.minutes === 1 ? "minute" : "minutes"}.${chestLosses}` };
    }
    case "end-exploration-spell": {
      const effect = current.explorationSpells?.find(({ id }) => id === command.effectId);
      if (!effect) return { ok: false, error: "Choose an active exploration spell." };
      if (effect.spell === "secret_chest") return { ok: false as const, error: "End a Secret Chest using its linked replica controls." };
       if (effect.spell === "heroes_feast") return { ok: false as const, error: "Heroes’ Feast benefits end when their duration expires." };
       if (effect.memoryCommitted) return { ok: false as const, error: "Restore the true memory with Remove Curse or Greater Restoration." };
       if (effect.summonsHostile || undeadSummon(effect.spell)) return { ok: false as const, error: "An uncontrolled creature or undead servant does not disappear on dismissal." };
       const ended = breakJournalFocus(effect);
      progress.explorationSpells = current.explorationSpells?.flatMap((entry) => entry.id === effect.id ? ended : [entry]);
       if (ended.length) return { ok: true, progress, log: `**${SPELLS[effect.spell].name}.** Concentration ends and the creature becomes hostile.` };
       const label = keepsPhysicalResult(effect.spell) ? "Result removed from journal" : "Spell ends";
       return { ok: true, progress, log: `**${label}.** ${SPELLS[effect.spell].name} (${effect.target}).` };
    }
    case "switch-clairvoyance-sense": {
      const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
      const effect = current.explorationSpells?.find((entry) =>
        entry.id === command.effectId && entry.spell === "clairvoyance" && isExplorationSpellActive(entry, now));
      if (!effect?.sense || effect.sense === command.sense) {
        return { ok: false, error: "Choose the other sense on an active Clairvoyance sensor." };
      }
      progress.explorationSpells = current.explorationSpells?.map((entry) => entry.id === effect.id
        ? { ...entry, sense: command.sense } : entry);
      return { ok: true, progress, log: `**Clairvoyance.** The sensor at ${effect.target} switches to ${command.sense}.` };
    }
    case "move-arcane-eye": {
      const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
      const effect = current.explorationSpells?.find((entry) =>
        entry.id === command.effectId && entry.spell === "arcane_eye" && isExplorationSpellActive(entry, now));
      if (!effect || !party.some(({ id, hp }) => id === effect.casterId && hp > 0)) {
        return { ok: false, error: "Choose an active Arcane Eye with a conscious caster." };
      }
      progress.explorationSpells = current.explorationSpells?.map((entry) =>
        entry.id === effect.id ? { ...entry, target: command.destination } : entry);
      return { ok: true, progress, log: `**Arcane Eye.** The eye moves ${command.feet} ft to ${command.destination}.` };
    }
    case "trigger-magic-mouth":
    case "speak-arcane-lock-password":
      return activateSceneWard(current, command);
    case "tree-stride-step":
    case "wind-walk-form":
      return activateTravelEffect(current, command);
     case "trigger-programmed-illusion":
       return resolveInfluenceAction(current, command);
     case "enchantment-event": {
       const effect = current.explorationSpells?.find(({ id }) => id === command.effectId);
       const caster = party.find(({ id, hp, supplies }) => id === effect?.casterId && hp > 0 && !supplies?.contactMadness);
       return resolveInfluenceAction(current, command, caster?.id);
     }
     case "scene-magic-event": {
       const effect = current.explorationSpells?.find(({ id }) => id === command.effectId);
       const result = resolveSceneMagicAction(current, command, party.find(({ id }) => id === effect?.casterId));
       return result.ok ? { ...result, toolEvent: {
         name: "resolve_scene_magic", input: command, result: { sceneMagicOutcome: result.detail },
       } } : result;
     }
     case "summon-journal": {
       const effect = current.explorationSpells?.find(({ id }) => id === command.effectId);
       return resolveSummonJournal(current, command, party.find(({ id }) => id === effect?.casterId));
     }
    case "toggle-mansion":
    case "record-demiplane-contents": {
      const effect = current.explorationSpells?.find(({ id }) => id === command.effectId);
      if (command.kind === "toggle-mansion" && !party.some(({ id, hp }) => id === effect?.casterId && hp > 0)) {
        return { ok: false as const, error: "A conscious caster must operate the mansion's portal." };
      }
      return resolveEnvironmentAction(current, command, { host: true });
    }
    case "operate-secret-chest": {
      const effect = current.explorationSpells?.find(({ id }) => id === command.effectId);
      const caster = party.find(({ id, hp, supplies }) => id === effect?.casterId && hp > 0 && !supplies?.contactMadness);
      return resolvePlanarAction(current, command, caster?.id);
    }
    case "eat-goodberry":
    case "change-companion":
      return resolveRecoveryAction(current, command, party, { host: true });
    case "add-quest": {
      if (current.quests.length >= MAX_CAMPAIGN_QUESTS) {
        return { ok: false, error: "The journal has reached its quest limit." };
      }
      progress.quests = [...current.quests, { id: newId(), title: command.title, status: "active" }];
      return { ok: true, progress, log: `**New quest.** ${command.title}` };
    }
    case "quest-status": {
      const quest = current.quests.find(({ id }) => id === command.questId);
      if (!quest) return { ok: false, error: "That quest is not in this journal." };
      if (quest.status === command.status) {
        return { ok: false, error: "That quest already has this status." };
      }
      progress.quests = current.quests.map((entry) =>
        entry.id === quest.id ? { ...entry, status: command.status } : entry,
      );
      if (progress.pinnedQuestId === quest.id) delete progress.pinnedQuestId;
      return { ok: true, progress, log: `**Quest updated.** ${quest.title} — ${command.status}.` };
    }
    case "pin-quest": {
      if (command.questId !== null && !current.quests.some(({ id, status }) => id === command.questId && status === "active")) {
        return { ok: false, error: "Choose an active quest to pin." };
      }
      if (command.questId === null) delete progress.pinnedQuestId;
      else progress.pinnedQuestId = command.questId;
      return { ok: true, progress, log: "" };
    }
    case "inventory": {
      const change = changeInventory(party, command, command.operation);
      if (!change.ok) return change;
      return { ok: true, progress, character: change.character, log: `**Inventory.** ${change.detail}` };
    }
    case "exploration": {
      const { entry: kind, index, note, potionRecipientId, gearReward, inventoryReward, hazard } = command;
      const source = explorationSource(play.plan, kind, index);
      if (!source || source.areaId !== current.currentAreaId) {
        return { ok: false, error: "Choose a prepared entry in the party's current area." };
      }
      const matches = (entry: { kind: string; index: number }) => entry.kind === kind && entry.index === index;
      if (kind !== "npc" && current.exploration.some(matches)) {
        return { ok: false, error: "That outcome is already in the journal." };
      }
      const text = source.text ?? note;
      if (!text) return { ok: false, error: "Enter a public outcome." };
      if ([potionRecipientId, gearReward, inventoryReward].filter(Boolean).length > 1) {
        return { ok: false, error: "Choose one item for this reward." };
      }
      if (inventoryReward && kind !== "reward") return { ok: false, error: "Items can only be granted for a reward." };
      let character: Character | undefined;
      let toolEvent: ToolEvent | undefined;
      let detail = "";
      if (potionRecipientId) {
        const recipient = party.find(({ id }) => id === potionRecipientId);
        if (kind !== "reward" || !recipient) return { ok: false, error: "Choose a hero at this table for the reward." };
        const supplies = characterSupplies(recipient);
        if (supplies.healingPotions >= 99) return { ok: false, error: "That hero cannot carry another potion." };
        character = { ...recipient, supplies: {
          ...supplies,
          revision: supplies.revision + 1,
          healingPotions: supplies.healingPotions + 1,
        } };
        detail = ` ${character.name} receives one Potion of Healing.`;
      }
      if (gearReward) {
        const recipient = party.find(({ id }) => id === gearReward.recipientId);
        if (kind !== "reward" || !recipient) return { ok: false, error: "Choose a hero at this table for the reward." };
        const supplies = characterSupplies(recipient);
        const count = gearQuantity(supplies.equipment, gearReward.item);
        if (count >= MAX_ITEM_QUANTITY) return { ok: false, error: "That hero has reached the quantity limit for this item." };
        character = { ...recipient, supplies: {
          ...supplies,
          revision: supplies.revision + 1,
          equipment: setGearQuantity(supplies.equipment, gearReward.item, count + 1),
        } };
        detail = ` ${character.name} receives ${gearName(gearReward.item)}.`;
      }
      if (inventoryReward) {
        const change = changeInventory(party, inventoryReward, "add");
        if (!change.ok) return change;
        character = change.character;
        detail = ` ${change.detail}`;
      }
      if (hazard) {
        const target = party.find(({ id }) => id === hazard.targetId);
        if (kind !== "trap" || !target || lifeAtZero(target)?.status === "dead") {
          return { ok: false, error: "Choose a living hero at this table for the trap saving throw." };
        }
        const dc = heroDifficultyClass(hazard.dexteritySaveDc, play.session.difficulty);
        const aura = target.hp > 0 ? protectionAuraFor(target)?.bonus ?? 0 : 0;
        const save = savingThrow({ modifier: savingThrowModifier(target, "dex") + aura, dc, lucky: hasHalflingLuck(target.lineage) });
        const damage = save.success ? null : rollDice(hazard.damageDice, 6);
         if (damage) {
           const protection = target.hp > 0 ? consumeEndurance(progress, target.id, damage.total) : { progress, absorbed: 0 };
           progress.explorationSpells = protection.progress.explorationSpells;
           character = damageHero(target, damage.total - protection.absorbed);
         }
         const concentration = damage && character ? resolveExplorationConcentration(progress, character, damage.total) : undefined;
         if (concentration) progress.explorationSpells = concentration.progress.explorationSpells;
         detail = ` ${target.name} ${save.success ? "succeeds on" : "fails"} a DC ${save.dc} Dexterity save (${save.total})${damage ? ` and takes ${damage.total} damage` : ""}.`;
         if (concentration) detail += ` ${concentration.result.summary}`;
         toolEvent = { name: "trap_save", input: hazard, result: { save, damage, hp: character?.hp ?? target.hp,
           ...(concentration && { explorationConcentration: concentration.result }) } };
      }
      progress.exploration = [
        ...current.exploration.filter((entry) => !matches(entry)),
        { kind, index, areaId: source.areaId, text, ...(detail && { mechanicalResult: detail.trim() }) },
      ];
      return { ok: true, progress, character, toolEvent, log: `**${EXPLORATION_LABELS[kind]}.** ${text}${detail}` };
    }
  }
}
