import { randomUUID } from "node:crypto";
import { PREPARED_ADVENTURES } from "@dnd/shared";
import type { Campaign, CampaignPlan, CampaignPlay, NewCampaignSchema, Player, Scenario } from "@dnd/shared";
import type { z } from "zod";
import { openingHookSeparator } from "./story-narration";

// Both interactive creation and pre-session preparation start with the
// same empty table. Seat codes, tokens and join codes belong to activation.
export function campaignLobby(input:z.output<typeof NewCampaignSchema>, {scenario,plan,authoring}:{scenario:Scenario;plan:CampaignPlan;authoring?:CampaignPlay["authoring"]}) {
  const now=new Date().toISOString();
  const campaign:Omit<Campaign,"joinCode">={
    id:randomUUID(),name:input.name?.trim() || scenario.title,
    setting:scenario.setting || input.setting || "",tone:scenario.tone || input.tone || "",
    premise:scenario.premise,summary:`Quest: ${scenario.quest}`,createdAt:now,updatedAt:now,
  };
  const dm:Player={
    id:randomUUID(),campaignId:campaign.id,name:input.dmName?.trim() || "Dungeon Master",
    role:"dm",characterId:null,createdAt:now,
  };
  const play:CampaignPlay={
    plan, ...(authoring && {authoring}),
    session:{number:1,status:"lobby",decision:null,storyLanguage:input.storyLanguage,decisionLeaderLimit:input.decisionLeaderLimit,
      ...(PREPARED_ADVENTURES.some(a=>a.id===input.preparedAdventure && "guided" in a && a.guided) &&
        {disruptiveActions:"guided" as const}),
      playerExperience:input.playerExperience},
    pendingOpening:["**The world**",scenario.worldIntroduction,"**Opening scene**",scenario.openingScene]
      .join("\n\n")+openingHookSeparator+scenario.openingHook,
    ...(scenario.openingDecision && {openingDecision:scenario.openingDecision}),
    progress:{revision:0,currentAreaId:plan.openingAreaId,visitedAreaIds:[plan.openingAreaId],
      travelledPaths:[],quests:[{id:randomUUID(),title:scenario.quest,status:"active"}],elapsedMinutes:0,exploration:[]},
  };
  return {campaign,dm,play};
}
