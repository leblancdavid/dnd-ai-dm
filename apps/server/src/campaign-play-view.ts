import { firstDeviceChoice } from "./story-options";
import {individual} from "./individual-turns";
import {nearbyMenu} from "./nearby";
import {
  RULESET,
  campaignConclusion,
  campaignEntryLevel,
  campaignProgress,
  campaignStoryStages,
  canChooseSuggestion,
  decisionDestination,
  decisionPlayerIds,
  explorationSource,
  storyNamePattern,
  type AnswerDecisionInput,
  type CampaignPlay,
  type CampaignPlan,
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

// A speaker or prop can appear well before a journal entry. Keep the lookup
// server-side and return only the exact spelling already in the narrated text.
export function narrationNames(plan: CampaignPlan | null | undefined) {
  const candidates = new Map<string, "npc" | "object">();
  const key = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();
  function object(name?: string) {
    if (name?.trim()) candidates.set(key(name), "object");
  }
  for (const area of plan?.areas ?? []) {
    for (const observation of area.observations ?? []) {
      if (observation.kind !== "ask") object(observation.subjects[0]);
    }
    object(area.movingItems?.singular);
    object(area.movingItems?.plural);
  }
  for (const site of plan?.nearby ?? []) {
    for (const detail of site.details) object(detail.subject);
    object(site.cache?.subject);
  }
  for (const puzzle of plan?.preparation?.puzzles ?? []) object(puzzle.title);
  for (const reward of plan?.preparation?.rewards ?? []) object(reward.title);
  for (const npc of plan?.npcs ?? []) candidates.set(key(npc.name), "npc");
  const pattern = candidates.size ? storyNamePattern([...candidates.keys()]) : undefined;
  return (parts: string[]) => {
    if (!pattern) return {};
    const seen = new Set<string>();
    const storyNames: NonNullable<CampaignPlayView["progress"]["storyNames"]> = [];
    for (const [name] of parts.join(" ").matchAll(pattern)) {
      const id = key(name);
      const kind = candidates.get(id);
      if (!kind || seen.has(id)) continue;
      seen.add(id);
      storyNames.push({ name, kind });
    }
    return storyNames.length ? { storyNames } : {};
  };
}

export function decisionAnswerText(decision: PlayerDecision, input: AnswerDecisionInput): string | undefined {
  switch (input.kind) {
    case "explore": return "I explore nearby.";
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
  for (const playerId of rotation.battle ? decision.partyPlayerIds.slice(0,1) : decision.partyPlayerIds) {
    const input=decision.answers.find(a=>a.playerId===playerId)?.input;
    if (!input || "secret" in input && input.secret) return [];
    const destination=rotation.battle ? "Joining the fight" : rotation.travelDestination ?? decisionDestination(decisionAnswerText(decision,input) ?? "",input.kind);
    const key=destination?.toLowerCase() ?? "";
    const group=groups.get(key) ?? {destination,leaderIds:[],memberIds:[]};
    group.leaderIds.push(playerId);
    groups.set(key,group);
  }
  // Staying is always an option, even when every leader leaves.
  if (!groups.has("")) groups.set("",{destination:null,leaderIds:[],memberIds:[]});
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
  const personalScene=individual(play) && role==="player" && play.session.partyScenes?.find(s=>s.playerIds.includes(viewerId));
  const personalArea=personalScene ? play.plan?.areas.find(a=>a.name===personalScene.location) : undefined;
  if (personalArea) visited.add(personalArea.id);
  const {
    decision, recaps, playClock: _privateClock,
    decisionLeaderQueue: _queue, sceneDecisionQueues: _sceneQueues, decisionLeadersServed: _served, ...session
  } = play.session;
  const playerIds = decision ? decisionPlayerIds(decision) : [];
  const answered = new Set(decision?.answers.map(({ playerId }) => playerId));
  const ownAnswer = decision?.answers.find(({ playerId }) => playerId === viewerId);
  const pending = decision?.rotation;
  const rotation = !(pending?.travelDestination || pending?.battle) || role==="dm" || playerIds.includes(viewerId) ||
    pending.followerIds.includes(viewerId) ? pending : undefined;
  const ownFollow = rotation?.choices.find(({ playerId }) => playerId === viewerId);
  const canSeeQuestion = role === "dm" || playerIds.includes(viewerId) ||
    (!rotation?.travelDestination && !rotation?.battle && rotation?.followerIds.includes(viewerId));
  const groups=decision && (canSeeQuestion || rotation?.travelDestination || rotation?.battle) ? decisionGroups(decision) : [];
  const viewer=decision && canSeeQuestion && play.plan?.nearby && role==="player" ?
    (roster?.find(p=>p.id===viewerId)??getPlayerById(viewerId)) : undefined;
  const nearby=decision && canSeeQuestion ? nearbyMenu(play,decision,
    viewer?.characterId?getCharacterById(viewer.characterId)??undefined:undefined) : undefined;
  const offered = decision && canSeeQuestion && !nearby?.active ? decision.suggestions.flatMap((text, index) =>
    role === "dm" || canChooseSuggestion(decision, index, viewerId) ? [{ text, index }] : []) : [];
  const skills=offered.map(({index})=>decision?.suggestionChecks?.[index]?.skill ?? null);
  const from=decision?.scene ? play.plan?.areas.find(a=>a.name===decision.scene)?.id : progress.currentAreaId;
  const travelHints=offered.map(({text})=>{
    const name=decisionDestination(text,"suggestion");
    return name && play.plan?.routes.find(r=>r.from===from && r.travelHint &&
      play.plan?.areas.some(a=>a.id===r.to && a.name===name))?.travelHint || null;
  });
  const sharedCheck = canSeeQuestion ? decision?.skillCheck : undefined;
  const ownRoll = sharedCheck?.others?.find(o => o.playerId === viewerId);
  const pendingCheck = ownRoll && sharedCheck
    ? {check: sharedCheck.check, characterId: ownRoll.characterId, pendingRoll: ownRoll.pendingRoll}
    : sharedCheck;
  const checkingHero = pendingCheck && getCharacterById(pendingCheck.characterId);
  const checkPreview = checkingHero && pendingCheck ? explorationCheckPreview(play, checkingHero, pendingCheck.check) : undefined;
  const storyNames: NonNullable<CampaignPlayView["progress"]["storyNames"]> = [];
  const holder=role==="player" && roster?.find(p=>p.id===viewerId)?.characterId;
  const carriedClues=holder && !hideOpening && play.narrative?.custody?.flatMap(c=>
    c.holderId===holder && c.witnesses.includes(viewerId) &&
      play.plan?.areas.some(a=>a.observations?.some(o=>o.keepsake?.item===c.item)) ? [c.item] : []);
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
        ...(canSeeQuestion && playerIds.length>1 && firstDeviceChoice(play,decision) && {firstChoice:true}),
        rotation: rotation && {
          battle:rotation.battle,
          followerIds: rotation.followerIds,
          waitingFollowerIds: groups.length>1 ? rotation.followerIds.filter((id) => !rotation.choices.some(({ playerId }) => playerId === id)) : [],
          ...(groups.length>1 && {groups}),
          ownChoice: ownFollow && { leaderId: ownFollow.leaderId },
          publicAnswers: canSeeQuestion ? decision.answers.flatMap(({ playerId, input }) => {
            const text = decisionAnswerText(decision, input);
            return text && !("secret" in input && input.secret) ? [{ playerId, text }] : [];
          }) : [],
        },
        nearby,
        question: canSeeQuestion ? nearby?.active?"What would you like to explore nearby?":decision.question : null,
        suggestions: offered.map(({ text }) => text),
        ...(skills.some(Boolean) && {suggestionSkills:skills}),
        ...(travelHints.some(Boolean) && {suggestionTravelHints:travelHints}),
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
      currentAreaId: hideOpening ? null : personalScene ? personalArea?.id??null : progress.currentAreaId,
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
      ...(carriedClues && carriedClues.length && {carriedClues}),
      ...(role === "dm" && play.plan && { storyStages: campaignStoryStages(play.plan, progress) }),
    },
  };
}
