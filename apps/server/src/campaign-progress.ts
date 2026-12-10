import {
  MAX_CAMPAIGN_QUESTS,
  campaignProgress,
  type CampaignPlay,
  type CampaignProgress,
  type CampaignProgressCommand,
} from "@dnd/shared";
import { newId } from "./db";

export function applyProgressCommand(play: CampaignPlay, command: CampaignProgressCommand):
  { ok: true; progress: CampaignProgress; log: string } | { ok: false; error: string } {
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
      progress.visitedAreaIds = [...new Set([...current.visitedAreaIds, to])];
      if (!current.travelledPaths.some(samePath)) {
        progress.travelledPaths = [...current.travelledPaths, { from, to }];
      }
      return { ok: true, progress, log: `**Travel.** The party arrives at ${area.name}.` };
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
      return { ok: true, progress, log: `**Quest updated.** ${quest.title} — ${command.status}.` };
    }
  }
}
