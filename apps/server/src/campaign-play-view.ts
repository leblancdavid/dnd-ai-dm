import {
  RULESET,
  campaignConclusion,
  campaignEntryLevel,
  campaignProgress,
  campaignStoryStages,
  canChooseSuggestion,
  decisionPlayerIds,
  explorationSource,
  storyNamePattern,
  type AnswerDecisionInput,
  type CampaignPlay,
  type CampaignPlayView,
  type Character,
  type ExplorationCheck,
  type Player,
  type PlayerDecision,
  type ToolCheck,
} from "@dnd/shared";
import { armorImposesStealthDisadvantage, favoredEnemyAdvantage, inspirationAtMinute, skillCheckModifier } from "@dnd/rules-engine";
import { playerExplorationSpell } from "./combat-view";
import { getCharacterById, getCharacters, getPlayerById, getPlayers } from "./db";
import { toolCheckOptions } from "./exploration-checks";
import { encounterHeroWards } from "./exploration-spells";
import { hasGlibness } from "./influence-spells";
import { activeEnhancement } from "./recovery-spells";
import { storyReminder } from "./story-state";
import { preparedSource } from "./prepared-adventure";
import { passWithoutTraceBonus } from "./travel-spells";

export function rosterIds(players: Player[]) {
  return players.filter((p) => p.role === "player" && p.characterId).map((p) => p.id);
}

export function decisionAnswerText(decision: PlayerDecision, input: AnswerDecisionInput): string | undefined {
  switch (input.kind) {
    case "suggestion": return decision.suggestions[input.index];
    case "custom": return input.content;
    case "pass": return "I pass the spotlight.";
    case "nothing": return "I choose to do nothing.";
    case "roll":
    case "finish-skill-roll": return;
  }
}

// Derive the groups from submitted public intentions so reloads and imports
// need no second copy of the roster. This never grants permission to travel.
export function decisionGroups(decision: PlayerDecision) {
  const rotation=decision.rotation;
  if (!rotation || decision.answers.length!==decision.partyPlayerIds.length) return [];
  const groups=new Map<string,{destination:string|null;leaderIds:string[];memberIds:string[]}>();
  for (const playerId of decision.partyPlayerIds) {
    const input=decision.answers.find(a=>a.playerId===playerId)?.input;
    if (!input || "secret" in input && input.secret) return [];
    const text=decisionAnswerText(decision,input)?.trim().replace(/\s+/g," ") ?? "";
    // Only explicit, unconditional departures. Don't interpret inspecting a
    // door, discussing a trip, or operating a puzzle path as leaving a scene.
    const move=text.match(/^(?:I\s+)?(?:(?:travel|go|head|walk|run|ride|return|move|sail|fly)\s+(?:back\s+)?(?:to|into)|enter|leave for|split off (?:to|toward))\s+(?:the\s+)?([\p{L}\p{N} ’'-]{1,80})[.!]?$/iu);
    const destination=move && (/^travel to /i.test(text) && input.kind==="suggestion" ||
      !/\b(if|unless|after|before|then|and|or|when|while|until|without|with|to|for|inspect|ask|read|check|help|look|see|find|try|search)\b/i.test(move[1]) &&
      !/\b(window|door|counter|bench|table|shelf|notice|lever|switch|button|keypad|oven|wall|sign|code|password)$/i.test(move[1]))
      ? move[1].trim() : null;
    const key=destination?.toLowerCase() ?? "";
    const group=groups.get(key) ?? {destination,leaderIds:[],memberIds:[]};
    group.leaderIds.push(playerId);
    groups.set(key,group);
  }
  for (const {playerId,leaderId} of rotation.choices) {
    const group=[...groups.values()].find(g=>leaderId===null ? !g.destination : g.leaderIds.includes(leaderId));
    group?.memberIds.push(playerId);
  }
  return [...groups.values()];
}

export function explorationRollOptions(play: CampaignPlay, hero: Character, ability: ToolCheck["ability"]) {
  return {
    foresight: encounterHeroWards(play).some(({ heroId, spell }) => heroId === hero.id && spell === "foresight"),
    enhanced: activeEnhancement(campaignProgress(play), hero, ability),
    glibness: hasGlibness(play, hero.id),
  };
}

function explorationCheckPreview(play: CampaignPlay, hero: Character, check: ExplorationCheck) {
  if ("tool" in check) {
    const { modifier, mode } = toolCheckOptions(hero, check, explorationRollOptions(play, hero, check.ability));
    return { tool: check.tool, ability: check.ability, modifier, advantage: mode === "advantage", disadvantage: mode === "disadvantage" };
  }
  return {
    skill: check.skill,
    modifier: skillCheckModifier(hero, check.skill, undefined, check.historySubject, check.withDragon, check.relatedTerrain) +
      (check.skill === "stealth" ? passWithoutTraceBonus(play, hero, getCharacters(hero.campaignId)) : 0),
    advantage: check.advantage || favoredEnemyAdvantage(hero, check),
    disadvantage: check.disadvantage || (check.skill === "stealth" &&
      Boolean(hero.supplies?.equipment?.armor) && armorImposesStealthDisadvantage(hero)),
  };
}

export function playView(play: CampaignPlay, viewerId: string, role: Player["role"], roster?: Player[]): CampaignPlayView {
  if (role === "dm" && !roster) {
    const host = getPlayerById(viewerId);
    if (host) roster = getPlayers(host.campaignId);
  }
  const area = play.plan?.areas.find(({ id }) => id === play.plan?.openingAreaId);
  const progress = campaignProgress(play);
  const hideOpening = play.session.status === "lobby" && role !== "dm";
  const visited = new Set(progress.visitedAreaIds);
  const {
    decision, recaps, playClock: _privateClock,
    decisionLeaderQueue: _queue, sceneDecisionQueues: _sceneQueues, decisionLeadersServed: _served, ...session
  } = play.session;
  const playerIds = decision ? decisionPlayerIds(decision) : [];
  const answered = new Set(decision?.answers.map(({ playerId }) => playerId));
  const ownAnswer = decision?.answers.find(({ playerId }) => playerId === viewerId);
  const rotation = decision?.rotation;
  const ownFollow = rotation?.choices.find(({ playerId }) => playerId === viewerId);
  const canSeeQuestion = role === "dm" || playerIds.includes(viewerId) || rotation?.followerIds.includes(viewerId);
  const groups=decision && canSeeQuestion ? decisionGroups(decision) : [];
  const offered = decision && canSeeQuestion ? decision.suggestions.flatMap((text, index) =>
    role === "dm" || canChooseSuggestion(decision, index, viewerId) ? [{ text, index }] : []) : [];
  const skills=offered.map(({index})=>decision?.suggestionChecks?.[index]?.skill ?? null);
  const pendingCheck = canSeeQuestion ? decision?.skillCheck : undefined;
  const checkingHero = pendingCheck && getCharacterById(pendingCheck.characterId);
  const checkPreview = checkingHero && pendingCheck ? explorationCheckPreview(play, checkingHero, pendingCheck.check) : undefined;
  const storyNames: NonNullable<CampaignPlayView["progress"]["storyNames"]> = [];
  if (!hideOpening) {
    for (const { kind, index, text } of progress.exploration) {
      if (kind !== "npc" && kind !== "puzzle" && kind !== "reward") continue;
      const name = explorationSource(play.plan, kind, index)?.label;
      // A public outcome can record a discovery without revealing its full name.
      const revealedName = name ? storyNamePattern([name]).exec(text)?.[0] : undefined;
      if (revealedName) {
        storyNames.push({ name: revealedName, kind: kind === "npc" ? "npc" : "object" });
      }
    }
  }
  return {
    ruleset: RULESET,
    ...(role==="dm" && play.plan && preparedSource(play.plan) && {libraryAdventure:true}),
    reminder: storyReminder(play, viewerId, role === "dm", rosterIds(roster ?? [])),
    length: play.plan?.length ?? null,
    conclusion: hideOpening ? undefined : campaignConclusion(play, progress),
    levelRange: play.plan?.levelRange,
    entryLevel: campaignEntryLevel(play, progress),
    openingArea: area && !hideOpening ? { name: area.name, description: area.description } : null,
    session: {
      ...session,
      partyScenes: role === "dm" ? session.partyScenes : session.partyScenes?.filter(group => group.playerIds.includes(viewerId)),
      recaps: role === "dm" ? recaps : recaps?.map((recap) =>
        recap.partyDecision ? recap : { ...recap, pendingDecision: null }),
      decision: decision ? {
        id: decision.id,
        playerId: decision.playerId,
        playerIds,
        waitingPlayerIds: playerIds.filter((id) => !answered.has(id)),
        rotation: rotation && {
          followerIds: rotation.followerIds,
          waitingFollowerIds: groups.length>1 ? rotation.followerIds.filter((id) => !rotation.choices.some(({ playerId }) => playerId === id)) : [],
          ...(groups.length>1 && {groups}),
          ownChoice: ownFollow && { leaderId: ownFollow.leaderId },
          publicAnswers: canSeeQuestion ? decision.answers.flatMap(({ playerId, input }) => {
            const text = decisionAnswerText(decision, input);
            return text && !("secret" in input && input.secret) ? [{ playerId, text }] : [];
          }) : [],
        },
        question: canSeeQuestion ? decision.question : null,
        suggestions: offered.map(({ text }) => text),
        ...(skills.some(Boolean) && {suggestionSkills:skills}),
        ...(offered.some(({ index }, position) => index !== position) && {
          suggestionIndices: offered.map(({ index }) => index),
        }),
        ownAnswer: ownAnswer && {
          text: decisionAnswerText(decision, ownAnswer.input) ?? "I rolled the requested check.",
          private: "secret" in ownAnswer.input && ownAnswer.input.secret === true,
          passedByHost: ownAnswer.passedByHost === true,
        },
        automatic: decision.automatic,
        scene: canSeeQuestion ? decision.scene : undefined,
        skillCheck: pendingCheck && checkingHero && checkPreview ? {
          ...checkPreview,
          ...(pendingCheck.pendingRoll && { pendingRoll: {
            natural: pendingCheck.pendingRoll.roll.natural,
            total: pendingCheck.pendingRoll.roll.total,
            ...(checkingHero.playerId === viewerId &&
              inspirationAtMinute(checkingHero, progress.elapsedMinutes + (progress.activityMinutes ?? 0))?.sides === pendingCheck.pendingRoll.sides &&
              { sides: pendingCheck.pendingRoll.sides }),
          } }),
        } : undefined,
        timer: canSeeQuestion && decision.timer ? { ...decision.timer, serverTime: Date.now() } : undefined,
      } : null,
    },
    progress: {
      revision: progress.revision,
      currentAreaId: hideOpening ? null : progress.currentAreaId,
      areas: hideOpening ? [] : (play.plan?.areas ?? []).filter(({ id }) => visited.has(id)).map(({ id, name }) => ({ id, name })),
      paths: progress.travelledPaths,
      quests: hideOpening ? [] : progress.quests,
      pinnedQuestId: !hideOpening && progress.quests.some(({ id, status }) => status === "active" && id === progress.pinnedQuestId)
        ? progress.pinnedQuestId : undefined,
      elapsedMinutes: progress.elapsedMinutes,
      activityMinutes: progress.activityMinutes,
      marketOpen: progress.marketOpen,
      explorationSpells: hideOpening ? undefined : role === "dm" ? progress.explorationSpells : progress.explorationSpells?.map(playerExplorationSpell),
      recallSanctuaries: hideOpening ? undefined : progress.recallSanctuaries,
      demiplanes: hideOpening || role !== "dm" ? undefined : progress.demiplanes,
      spellCompanions: hideOpening ? undefined : progress.spellCompanions,
      exploration: progress.exploration,
      ...(storyNames.length > 0 && { storyNames }),
      ...(role === "dm" && play.plan && { storyStages: campaignStoryStages(play.plan, progress) }),
    },
  };
}
