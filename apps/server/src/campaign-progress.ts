import {
  MAX_CAMPAIGN_QUESTS,
  MAX_QUEST_UPDATES,
  EXPLORATION_LABELS,
  campaignProgress,
  characterSupplies,
  explorationSource,
  type CampaignPlay,
  type CampaignProgress,
  type CampaignProgressCommand,
  type Character,
  type QuestUpdate,
  type ToolEvent,
} from "@dnd/shared";
import { damageHero, gearName, heroDifficultyClass, lifeAtZero, protectionAuraFor, rollDice, savingThrow, savingThrowModifier } from "@dnd/rules-engine";
import { newId } from "./db";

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
  switch (command.kind) {
    case "travel": {
      const from = current.currentAreaId;
      const to = command.areaId;
      const area = play.plan?.areas.find(({ id }) => id === command.areaId);
      const samePath = (path: { from: string; to: string }) =>
        (path.from === from && path.to === to) || (path.to === from && path.from === to);
      if (!from || !area || !play.plan?.routes.some(samePath)) {
        return { ok: false, error: "Choose a destination connected to the party's current area." };
      }
      progress.currentAreaId = to;
      progress.elapsedMinutes += command.minutes ?? 0;
      if (!Number.isSafeInteger(progress.elapsedMinutes)) return { ok: false, error: "Travel time limit reached." };
      progress.visitedAreaIds = [...new Set([...current.visitedAreaIds, to])];
      if (!current.travelledPaths.some(samePath)) {
        progress.travelledPaths = [...current.travelledPaths, { from, to }];
      }
      const duration = command.minutes ? ` after ${command.minutes} min of travel` : "";
      return { ok: true, progress, log: `**Travel.** The party arrives at ${area.name}${duration}.` };
    }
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
    case "exploration": {
      const { entry: kind, index, note, potionRecipientId, gearReward, hazard } = command;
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
      if (potionRecipientId && gearReward) return { ok: false, error: "Choose one usable item for this reward." };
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
        const equipment = supplies.equipment ?? { items: [], weapon: null, armor: null };
        if (equipment.items.includes(gearReward.item)) return { ok: false, error: "That hero already owns this item." };
        character = { ...recipient, supplies: {
          ...supplies,
          revision: supplies.revision + 1,
          equipment: { ...equipment, items: [...equipment.items, gearReward.item] },
        } };
        detail = ` ${character.name} receives ${gearName(gearReward.item)}.`;
      }
      if (hazard) {
        const target = party.find(({ id }) => id === hazard.targetId);
        if (kind !== "trap" || !target || lifeAtZero(target)?.status === "dead") {
          return { ok: false, error: "Choose a living hero at this table for the trap saving throw." };
        }
        const dc = heroDifficultyClass(hazard.dexteritySaveDc, play.session.difficulty);
        const aura = target.hp > 0 ? protectionAuraFor(target)?.bonus ?? 0 : 0;
        const save = savingThrow({ modifier: savingThrowModifier(target, "dex") + aura, dc });
        const damage = save.success ? null : rollDice(hazard.damageDice, 6);
        if (damage) character = damageHero(target, damage.total);
        detail = ` ${target.name} ${save.success ? "succeeds on" : "fails"} a DC ${save.dc} Dexterity save (${save.total})${damage ? ` and takes ${damage.total} damage` : ""}.`;
        toolEvent = { name: "trap_save", input: hazard, result: { save, damage, hp: character?.hp ?? target.hp } };
      }
      progress.exploration = [
        ...current.exploration.filter((entry) => !matches(entry)),
        { kind, index, areaId: source.areaId, text, ...(detail && { mechanicalResult: detail.trim() }) },
      ];
      return { ok: true, progress, character, toolEvent, log: `**${EXPLORATION_LABELS[kind]}.** ${text}${detail}` };
    }
  }
}
