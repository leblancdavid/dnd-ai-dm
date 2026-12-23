import { createHash, randomUUID } from "node:crypto";
import {individual, individualMove, locationOf, ordinaryTurn, preparations, preparedAnswer, previewTurn} from "./individual-turns";
import { existsSync } from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { PassThrough } from "node:stream";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import cors from "@fastify/cors";
import fastifyStatic from "@fastify/static";
import Fastify, {
  type FastifyReply,
  type FastifyRequest,
} from "fastify";
import { z, ZodError } from "zod";
import {
  ABILITY_LABELS,
  AbilityIncreaseSchema,
  AnswerDecisionSchema,
  AwardXpSchema,
  CAMPAIGN_CREATION_STREAM,
  MAX_DECISION_CHOICES,
  CampaignDifficultySchema,
  CampaignProgressCommandSchema,
  CHARACTER_GENDERS,
  CastMessageSpellSchema,
  CombatActionSchema,
  CombatApproachesSchema,
  CombatTravelInputSchema,
  CombatRulingInputSchema,
  CombatVulnerabilityInputSchema,
  DEFAULT_DECISION_SECONDS,
  DEFAULT_DECISION_LEADER_LIMIT,
  DEFAULT_SPLIT_SCENE_TURNS,
  DecisionLeaderLimitSchema,
  DecisionTimeSecondsSchema,
  DisruptiveActionsSchema,
  EndConcentrationSchema,
  EncounterPresetSchema,
   EncounterTaskInputSchema,
   DivineSenseSiteSchema,
  ENCOUNTER_TASK_LABELS,
  EncounterSurpriseSchema,
  RecurringGhostKeySchema,
  AmbushSideSchema,
  JoinGameSchema,
  NewCampaignSchema,
  NewCharacterSchema,
  PartyScenesSchema,
  PrepareSpellsSchema,
  RequestDecisionSchema,
  RequestCombatSaveSchema,
  CombatFallSchema,
  ReplyToMessageSpellSchema,
  RecoveryInputSchema,
  STORY_PAGE_SIZE,
  SplitSceneTurnsSchema,
  StoryDetailSchema,
  StoryLanguageSchema,
  PlayerExperienceSchema,
  SKILL_LABELS,
  playerToolEvent,
  SendMessageSchema,
  CombatReactionInputSchema,
  TakeFeatSchema,
  ChooseExpertiseSchema,
  ChooseMartialTrainingSchema,
  ChooseDivineDomainSchema,
  UpdateCharacterSchema,
  UpdatePlayerSchema,
  UseSuppliesSchema,
  shortRestWindow,
  campaignConclusion,
  campaignEntryLevel,
  campaignProgress,
  campaignStoryStages,
  STORY_STAGE_PERCENT,
  characterSupplies,
  versatileDamage,
  gearQuantity,
  setGearQuantity,
  decisionPlayerIds,
  canChooseSuggestion,
  validSuggestionAudiences,
  fixSentenceSpacing,
  isNarratorVoice,
  narratorSamples,
  type NarratorSample,
  messageSpellWindow,
  type MessageSpellWindow,
  type Ability,
  type AnswerDecisionInput,
  type Campaign,
  type CampaignCreationEvent,
  type CampaignCreationStage,
  type CampaignPlay,
  encounterOpeningLine,
  type CampaignProgress,
  type FinalQuestStatus,
  type StoryStage,
  type Character,
  type ChatMessage,
  type CombatState,
  type DmEvent,
  type NarrationClip,
  type NarratorVoice,
  type PartyScenes,
  type Player,
  type PlayerDecision,
  type QuestUpdate,
  type RequestDecisionInput,
  type SessionResponse,
  type SkillCheckRound,
  type ExplorationCheck,
  type CombatReactionInput,
  type TableEvent,
  type TableState,
  type TurnInfo,
} from "@dnd/shared";
import {
  MAX_ENCOUNTER_GROUPS,
  MAX_ENCOUNTER_MONSTERS,
  MAX_MONSTERS_PER_GROUP,
  MONSTER_KEYS,
  characterStartError,
  SHIELD_AC_BONUS,
  SPELLS,
  advanceTurn,
  applyAbilityIncrease,
  applyFeat,
  chooseExpertise,
  chooseMartialTraining,
  canChooseLifeDomain,
  normalizePreparedSpells,
  resolveAllocatedHealing,
   escapeWithFreedom,
   exitSwallowed,
  hasBeaconOfHope,
  beginSpellCheck, validSpellCheckInspiration, type SpellChallenge, type D20Result,
  automaticallyFailsCombatSave,
  awardXp,
  balanceEncounter,
  canTakeCombatAction,
  controlAllows,
  escapeMaze,
  requiredControlAction,
  combatSummon,
  deployJournalSummons,
  deployFamiliars,
  chainFamiliarAttack,
  orderCombatSummons,
  rideSteed,
  canRageThroughSurprise,
  bonusHideFeature,
  auraOfProtectionBonus,
  hasFearImmunity, hasCharmImmunity,
  syncHeroVitality, carryInspiration, carryWildShape,
  hasHalflingLuck,
  rollD20,
  combatSavingThrow,
  breakInvisibility,
  isSilenced,
  resolveEntangleEscape,
  healingBlocked,
  healHero,
  potionRecipients,
  spendHealingPotion,
   characterWeapon,
   mountedSteed,
  characterSpells,
  combatActionTargets,
  combatConditions,
  combatCheckMode,
  combatOutcome,
  combatSaveMode,
  dangerSenseAdvantage,
  describeConditionSave,
  describeAcidArrow,
  conditionSaveName, pendingEndSave, pendingGreaseSave, pendingInitialSave, resumeInitialSave, resumeEndTurnSave, resumeGreaseSave,
  pendingMonsterSave, resumeMonsterSave, pendingFallFocus, resumeFallFocus,
  pendingHazardSave, resumeHazardSave,
  pendingPlayerBurst, resumePlayerBurst,
  reconcileSpellConditions,
  stillnessOptions, savingThrow, saveReroll, spendSaveReroll, hasPoisonImmunity, rollDice,
  combatTurn,
  createCharacterDraft,
  startingTraining,
  awaitingInitiative,
  currentCombatant,
  hasInitiative,
  dashTurn,
  describeDeathSave,
  describeAmbush,
  resolveBreathWeapon,
  describeDamageEffects,
  encounterLayout,
  encounterDistance,
  encounterSceneParty,
  formatModifier,
  heroDifficultyClass,
  inspirationDie,
  inspirationAtMinute,
  inspirationTargets,
  layOnHands,
  layOnHandsTargets,
  cureWithLayOnHands,
  prepareCleansingTouch,
  isDying,
  isConcentratingOn,
  lifeAtZero,
  nearbyEnemies,
  learnSpells,
  learnsSpells, preparationMinutes,
  pendingCombatReaction,
  recoverStableHero,
  releaseGrapple,
  removeCombatant,
  resolveMonsterTurn,
  resolveAmbush,
  offerDeathSaveInspiration, resolveCombatDeathSave,
  resolvePlayerMove,
  meleeApproach,
  resolveReadiedMove,
  resolveRetreat,
  resolveSurprisedTurn,
  recoverOnInitiative,
  resolveManeuver, offerManeuverInspiration, validManeuverInspiration, resumeGrappleDefense,
  resolveTurnUndead,
  resolveTurnUnholy, resolveSacredWeapon,
  activatePaladinAura,
  assumeWildShape,
  revertWildShape,
  releaseInkCloud,
  startBeastMultiattack,
  wildShapeStats,
  wildShapeAtMinute,
  explorationVitality,
  resolveHeroGrappleEscape,
  resolveNetEscape,
  changeCombatWeapon,
  changePactWeapon,
  metamagicSpell,
  canSupremeSneak, hasUncannyDodge, isThief,
  moveDancingLights,
  attachedStirgesInReach,
  venomSleepTargets,
  wakeCreature,
  inspectMinorIllusion,
  rollCantripSource,
  spendRollCantrip,
  resolveAttackReaction,
  respondCuttingWords,
  respondProtection,
  counterspellSlots,
  rollDeathSave,
  rollEncounterLoot,
  applyHideRoll, hidingObservers, rollHeroStealth,
  savingThrowModifier,
  applySearchRoll, rollSearchCheck,
  checkHelpers, consumeCheckHelp, resolveTeamwork,
  skillCheckModifier,
  SKILL_ABILITY,
  reliableTalentMinimum,
  samePartyScene,
  spendCombatAction,
  spendHasteAction,
  moveMoonbeam,
  validDanceSave, finishDanceSave,
  huntersMarkTargets,
  spendBonusAction,
  spendKi,
  EMPTY_BODY_KI_COST,
  spendClassUse,
  spendActionSurge,
  spendSpellSlot,
   isSubtleCastingUnnoticeable, spendReactionSpell,
  startCombat,
  joinCombat,
  pendingCombatTravel,
  walkingSpeedFor,
  submitInitiative,
  supportsCombatSpell,
  spellUsesZones,
  stabilizationTargets,
  standUp,
  applyMedicineCheck, rollMedicineCheck,
  stabilizeHero,
  spendHealersKit,
  useSupplies,
  spellCopyCost,
  changeCoins,
  useFlexibleCasting,
  validateEncounterSurprise,
  validRecurringGhosts,
  withCombatantVitality,
  type MonsterKey,
  type MonsterTurnResult,
  restartCampaignCharacter,
} from "@dnd/rules-engine";
import {
  deleteCampaign,
  deleteCampaignMessages,
  deleteCharacter,
  deletePlayer,
  getCampaign,
  getCampaignByJoinCode,
  getCampaignPlay,
  carryGhostPossessionImmunities,
  getCharacterById,
  getCharacters,
  getCharacterStart,
  getCombat,
  getMessage,
  pendingStoryTurn, saveStoryTurn, clearStoryTurn, type PendingStoryTurn,
  getLootMessages,
  getMessages,
  getPublicStoryBeats,
  getRecapHistory,
  wonStoryClimax,
  getStoryPage,
  publicEnemyNames,
  getPlayerById,
  getPlayerBySeatCode,
  getPlayerByToken,
  getPlayerSeatCode,
  getPlayers,
  getSeats,
  inTransaction,
  insertCampaign,
  insertCharacter,
  insertMessage,
  insertPlayer,
  listCampaigns,
  newId,
  saveCampaignPlay,
  saveCombat,
  saveMessageNarration,
  updateMessageToolEvents,
  setPlayerCharacter,
  setPlayerName,
  setPlayerSeatCode,
  setPlayerToken,
  touchCampaign,
  uniqueJoinCode,
  uniqueSeatCode,
  updateCampaignSummary,
  updateCampaignPremise,
  updateCharacter,
} from "./db";
import {
  CAMPAIGN_ARCHIVE_LIMIT,
  exportCampaign,
  importCampaign,
} from "./campaign-archive";
import { decisionAnswerText, decisionGroups, explorationRollOptions, narrationNames, playView, rosterIds } from "./campaign-play-view";
import { addQuestUpdate, applyProgressCommand } from "./campaign-progress";
import {exploring,hasTools,introduceSite,nearbyMenu,nearbyRound,nextNearbyCheck,resolveNearby,resumeNearby} from "./nearby";
import {castPartyHealing} from "./party-healing";
import { combatEvents, combatFallback, combatFalls, combatScene, consistentCombatProse, narrateCombat } from "./combat-narration";
import { playerCombat, playerMessage } from "./combat-view";
import { prepareCombatTravel } from "./combat-travel";
import { earlierBattles, unavailableStations } from "./story-route";
import { agreedTravel, arrivalLeads, arrive, explorationMenu, firstArrival, guidedRetryMenu, inspectionSplit, reunionTravel, resumeSceneRecovery, sceneInvestigation, sceneRecovery, sceneStudy } from "./story-journey";
import { applyRoundEffects, confrontationActions, confrontationCommand } from "./story-effects";
import { clarificationNarration, stationaryOpening } from "./story-round";
import { recoverOpening } from "./opening-recovery";
import { closePlayLog, logPlay, measureGeneration, rejectionKind } from "./playthrough-log";
import { syncSummonJournal } from "./summon-journal";
import { settleStoppedTime } from "@dnd/rules-engine";
import { advanceCounterspellChain, applyAttackReaction, canReact, canReleaseReadiedSpell, counterspellResponseSlots, finishMonsterCounterspell, monsterStats,
  offerCounterspellPrompt, offerDamageEvents, offerDamageReactions, offerQueuedReady, prepareMagicReaction, readiedAction, resolveMagicReaction, resolveSpellRays,
  resolveFall, respondSlowFall, resolveQuiveringPalm,
   resolveIntimidatingPresence, canRetaliate, canGiantKiller, offerHellishRebuke, updateGrapples, endRage, isBerserker,
   canCatchMissile, caughtHeroProjectile, hasMissileCatchingHand, missileTargets, missileWeapon, returnedMissile,
  resumeDamageStep, resumeLegendaryTurn, resumePlayerDeparture } from "@dnd/rules-engine";
import { automaticReadyDistance, hasMultipleAutomaticReadyTriggers, readyTriggerDescription, type MagicReactionPrompt, type RetaliationPrompt, type SpellRays } from "@dnd/shared";
import type { PendingAttackReaction, ShieldCastPrompt } from "@dnd/shared";
import { combatDamageOffer, heroAttackReaction } from "./combat-reactions";
import { magicJarEffect } from "./planar-spells";
import { resolveCombatRuling, suggestCombatRuling } from "./combat-ruling";
import { runDmTurn, type CombatAftermath, type PartyDecisionResponse } from "./dm";
import { arrivalBrief, roundBrief } from "./turn-brief";
import { activePlayMs, setPlayClock } from "./one-off";
import { availableCover, heroStatus, stabilizationTarget, recordedStabilization, rescueDecision } from "./story-benefits";
import { actionCheckId, mergeOutcomes, recoverAfterRound, selectedTerms, storyAdjudication, submitStoryRound } from "./story-adjudication";
import { prepareMenu, currentOption, firstDeviceChoice } from "./story-options";
import { campaignLobby } from "./campaign-lobby";
import { blockAfterDeath, liveVictory, pendingRelease, releaseDecision, victoryInstruction, withdrawIntent } from "./story-state";
import { climaxBlock, contained, containmentOption, earlierEncounterHere, storyProgression } from "./story-progression";
import { bindCustody } from "./story-operations";
import { consistencyError, rememberOpening, rememberScene, viewpoint, type StoryUpdate } from "./story-memory";
import { closingTurn, endingError, decisionKey, emptyMemory, openAction, preparedEnding, recoveryDecision, settledPuzzles, storyReminder, superseded, trackActions, unverifiedEnding, victoryDecision, withdrawCheck } from "./story-state";
import { preparedMove, preparedPassage, writtenClue } from "./story-puzzles";
import { achieved, combatChallenge, linkEffects, preparedObservation, record, retireOpposition } from "./story-director";
import { arrivalDescription, combatMission, recoveryReminder } from "./story-roster";
import { objectivePassage } from "./story-intent";
import { env } from "./env";
import { httpOrigin, localNetwork } from "./lan";
import { prepareNarrator, renderNarration, type NarrationTiming } from "./narrator";
import { sceneImagesConfigured } from "./scene-image";
import { registerSceneImageRoutes } from "./scene-image-routes";
import { generateScenario, prepareAdventure } from "./scenario";
import { preparedSource, refreshAdventure } from "./prepared-adventure";
import { discoveryConnection } from "./story-connections";
import { describeSessionRecap } from "./session-recap";
import { announceCheck, arrivalForDetail, characterNarrationName, draftNarration, openingBackdrop, openingForDetail, openingHookSeparator, openingWithParty, spokenNames, storyNarration } from "./story-narration";
import { combineFindings, sharedCheck, sharedFindings, shareDiscoveries } from "./story-shared-actions";
import {blockedRequest,graphChoices,localActions,siteRecall} from "./story-graph";
import {keepsakeOptions} from "./story-keepsakes";
import {hasMirror,siteRequest,siteReturn} from "./site-graph";
import { isLocalHostRequest, registerChatGptRoutes } from "./chatgpt-routes";
import { createToolContext } from "./tool-context";
import { empoweredMissileDice, pendingEmpoweredDamage, resolveEmpoweredDamage } from "./empowered-spell";
import { encounterHeroWards } from "./exploration-spells";
import { syncExplorationWards } from "./exploration-wards";
import { mageArmorClass } from "@dnd/rules-engine";
import { endGaze, hasGazeOfTwoMinds, maintainGaze, offerGazeConsent, respondGazeConsent, useFamiliarSenses } from "@dnd/rules-engine";
import { passWithoutTraceBonus } from "./travel-spells";
import { keepsPhysicalResult } from "./environment-spells";
import { finishSkillRoll, resolveSkillCheck, resolveToolCheck } from "./exploration-checks";
import { buildTools } from "./tools";
import { encounterTask, encounterTaskCheck, finishEncounterTask, validEncounterTaskInspiration } from "./encounter-tasks";

const here = path.dirname(fileURLToPath(import.meta.url));
const REACTION_PENDING = "Resolve the pending combat prompt first.";
const ATTACK_PENDING = "Finish the pending attack first.";

// The SSE endpoint carries its bearer token in the query string because
// EventSource cannot set headers. Strip query strings from request logs so
// session tokens never land in them.
export const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    serializers: {
      req(request: FastifyRequest) {
        return {
          method: request.method,
          url: request.url.split("?")[0],
          host: request.headers.host,
          remoteAddress: request.ip,
        };
      },
    },
  },
});

app.addHook("onClose",async()=>{await closePlayLog();});
const lan = process.argv.includes("--lan") ? localNetwork() : null;

function listeningPort() {
  const address = app.server.address();
  return address && typeof address !== "string" ? address.port : env.port;
}

if (lan) {
  const allowedAddresses = ["localhost", "127.0.0.1", ...lan.addresses.map(({ address }) => address)];
  app.addHook("onRequest", async (request, reply) => {
    const peer = request.raw.socket.remoteAddress;
    if (!peer || !lan.peers.check(peer)) {
      return reply.code(403).send({ error: "Connect from the host's local network." });
    }

    const host = request.headers.host;
    const { origin } = request.headers;
    const port = listeningPort();
    const allowed = allowedAddresses.some((address) => {
      const allowedOrigin = httpOrigin(address, port);
      return (host === `${address}:${port}` || `http://${host}` === allowedOrigin) &&
        (!origin || origin === allowedOrigin);
    });
    if (!allowed) return reply.code(403).send({ error: "Use a Lorekeeper address shown on the host." });
  });
} else {
  await app.register(cors, { origin: true });
}

app.setErrorHandler((error, request, reply) => {
  if (error instanceof ZodError) {
    return reply.code(400).send({
      error: error.issues
        .map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`)
        .join("; "),
    });
  }
  if (
    error instanceof Error && "statusCode" in error &&
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 && error.statusCode < 500
  ) {
    return reply.code(error.statusCode).send({ error: error.message });
  }
  app.log.error(error);
  return reply.code(500).send({ error: errorMessage(error) });
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const MonsterGroupSchema = z.object({
  kind: z.enum(MONSTER_KEYS as [MonsterKey, ...MonsterKey[]]),
  count: z.number().int().min(1).max(MAX_MONSTERS_PER_GROUP),
  name: z.string().trim().min(1).max(80).optional(),
  ghostKey: RecurringGhostKeySchema.optional(),
});

const StartCombatSchema = z.object({
  monsters: z.array(MonsterGroupSchema).min(1).max(MAX_ENCOUNTER_GROUPS).refine(
    (groups) => groups.reduce((total, { count }) => total + count, 0) <= MAX_ENCOUNTER_MONSTERS,
    `Choose at most ${MAX_ENCOUNTER_MONSTERS} monsters.`,
  ),
  balance: z.boolean().optional(),
  reason: z.string().trim().max(800).optional(),
  layout: EncounterPresetSchema.optional(),
  surprise: EncounterSurpriseSchema.optional(),
  ambushBy: AmbushSideSchema.optional(),
  approaches: CombatApproachesSchema.optional(),
   tasks: z.array(EncounterTaskInputSchema).max(12).optional(),
   divineSenseSites: z.array(DivineSenseSiteSchema).max(12).optional(),
});

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

interface Auth {
  player: Player;
  campaign: Campaign;
}

function tokenFrom(request: FastifyRequest): string | null {
  const header = request.headers.authorization;
  if (typeof header === "string" && header.startsWith("Bearer ")) {
    return header.slice(7).trim() || null;
  }
  const query = request.query as { token?: string } | undefined;
  return query?.token?.trim() || null;
}

function authenticate(request: FastifyRequest): Auth | null {
  const token = tokenFrom(request);
  if (!token) return null;
  const player = getPlayerByToken(token);
  if (!player) return null;
  const campaign = getCampaign(player.campaignId);
  if (!campaign) return null;
  return { player, campaign };
}

function unauthorized(reply: FastifyReply) {
  return reply.code(401).send({ error: "Invalid or missing session token." });
}

/* ------------------------------------------------------------------ */
/* Connections & turn state                                            */
/* ------------------------------------------------------------------ */

interface ClientConnection {
  playerId: string;
  role: Player["role"];
  response: ServerResponse;
  narrator: boolean;
  warmVoice?: { voice: NarratorVoice; until: number };
}

const connections = new Map<string, Set<ClientConnection>>();
const resolving = new Set<string>();
const decisionTimers = new Map<string, ReturnType<typeof setTimeout>>();
type ActiveNarrationClip = { clip: NarrationClip; startedAt: number };
const sharedNarration = new Map<string, {
  messageId: string;
  finish: () => void;
  clip?: ActiveNarrationClip;
}>();

function sharesNarration(session: Pick<CampaignPlay["session"], "dmOnlyNarration" | "streamMode">): boolean {
  return Boolean(session.dmOnlyNarration || session.streamMode);
}

function hasSharedNarrator(campaignId: string, play: CampaignPlay): boolean {
  return sharesNarration(play.session) &&
    [...(connections.get(campaignId) ?? [])].some(({ narrator }) => narrator);
}

function waitForNarration(message: ChatMessage, play: CampaignPlay): Promise<void> | undefined {
  const { campaignId, id: messageId, narration } = message;
  if ((message.privateTo && !message.sharedScene) || !narration?.length || !hasSharedNarrator(campaignId, play)) return;

  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timeout);
      sharedNarration.delete(campaignId);
      resolve();
    };
    // Fail open if the browser neither plays nor explicitly skips the passage.
    const words = narration.join(" ").split(/\s+/).length;
    const timeout = setTimeout(()=>{logPlay(campaignId,messageId,"timeout");finish();}, Math.max(120_000, words * 500 + 30_000));
    timeout.unref();
    const draft = narrationDrafts.get(campaignId);
    sharedNarration.set(campaignId, { messageId, finish, clip: draft?.messageId === messageId ? draft.clip : undefined });
  });
}

function onlinePlayerIds(campaignId: string): string[] {
  const set = connections.get(campaignId);
  if (!set) return [];
  return [...new Set([...set].map((client) => client.playerId))];
}

function transcriptView(campaignId: string, play?: CampaignPlay) {
  let names: ReturnType<typeof narrationNames> | undefined;
  return (message: ChatMessage, role: Player["role"]) => {
    const visible = role === "dm" ? message : playerMessage(message);
    if (visible.role !== "assistant" || !visible.narration?.length) return visible;
    names ??= narrationNames((play ?? getCampaignPlay(campaignId)).plan);
    return { ...visible, ...names(visible.narration) };
  };
}

function broadcast(campaignId: string, event: TableEvent | ((client: ClientConnection) => TableEvent | null)): void {
  if (typeof event!=="function" && event.type==="message") {
    const m=event.message;
    logPlay(campaignId,m.id,"message",{assistant:m.role==="assistant",tools:m.toolEvents.length,clips:m.narration?.length,updated:event.updated});
  }
  const set = connections.get(campaignId);
  if (!set) return;
  const present = transcriptView(campaignId);
  for (const client of set) {
    try {
      let frame = typeof event === "function" ? event(client) : event;
      if (!frame) continue;
      if (frame.type === "message" && !canReadMessage(client.playerId, client.role, frame.message.privateTo)) continue;
      if (frame.type === "message") frame = { ...frame, message: present(frame.message, client.role) };
      if (client.role !== "dm") {
        if (frame.type === "state") frame = { ...frame, combat: playerCombat(frame.combat,
          frame.combat?.travel?.length || frame.combat?.combatants.some(f => f.hiding || f.divineSenseEndsRound)
            ? getPlayerById(client.playerId)?.characterId ?? null : undefined) };
        if (frame.type === "tool-call" && frame.name === "spawn_monster") frame = { ...frame, input: {} };
        if (frame.type === "tool-result") frame = { ...frame, result: playerToolEvent({ name: frame.name, input: {}, result: frame.result }).result };
      }
      client.response.write(`data: ${JSON.stringify(frame)}\n\n`);
    } catch {
      // The close handler will remove dead connections.
    }
  }
}

function broadcastTurn(campaignId: string): void {
  syncAutomaticDecision(campaignId);
  broadcast(campaignId, { type: "turn", turn: computeTurn(campaignId) });
}

function broadcastState(campaignId: string): void {
  broadcast(campaignId, {
    type: "state",
    characters: getCharacters(campaignId),
    combat: getCombat(campaignId),
  });
}

const LOBBY_COUNTDOWN_MS = 10_000;
const lobbyReadiness = new Map<string, {
  ready: Set<string>;
  countdown?: { endsAt: number; timeout: ReturnType<typeof setTimeout> };
}>();

function lobbyView(campaignId: string) {
  const lobby = lobbyReadiness.get(campaignId);
  return {
    readyPlayerIds: lobby ? [...lobby.ready] : [],
    countdown: lobby?.countdown ? { endsAt: lobby.countdown.endsAt, serverTime: Date.now() } : null,
  };
}

function clearLobbyReadiness(campaignId: string): void {
  const countdown = lobbyReadiness.get(campaignId)?.countdown;
  if (countdown) clearTimeout(countdown.timeout);
  lobbyReadiness.delete(campaignId);
}

function allPlayersReady(campaignId: string, ready: Set<string>): boolean {
  const players = getPlayers(campaignId).filter(({ role }) => role === "player");
  return players.length > 0 && players.every(({ id, characterId }) => characterId && ready.has(id));
}

function syncLobbyReadiness(campaignId: string): void {
  const lobby = lobbyReadiness.get(campaignId);
  if (!lobby) return;

  if (!allPlayersReady(campaignId, lobby.ready)) {
    if (lobby.countdown) clearTimeout(lobby.countdown.timeout);
    delete lobby.countdown;
  } else if (!lobby.countdown) {
    const endsAt = Date.now() + LOBBY_COUNTDOWN_MS;
    const timeout = setTimeout(() => {
      if (lobby.countdown?.timeout !== timeout) return;
      delete lobby.countdown;
      const play = getCampaignPlay(campaignId);
      if (play.session.status === "lobby" && play.pendingOpening && !resolving.has(campaignId) &&
        allPlayersReady(campaignId, lobby.ready)) {
        try {
          openSession(campaignId, play, play.pendingOpening);
          return;
        } catch (error) {
          app.log.error(error, "Could not start the session");
          broadcast(campaignId, { type: "error", message: "Could not start the session." });
        }
      }
      broadcast(campaignId, { type: "lobby-readiness", lobby: lobbyView(campaignId) });
    }, LOBBY_COUNTDOWN_MS);
    timeout.unref();
    lobby.countdown = { endsAt, timeout };
  }

  if (lobby.ready.size === 0) clearLobbyReadiness(campaignId);
  broadcast(campaignId, { type: "lobby-readiness", lobby: lobbyView(campaignId) });
}

function clearPlayerReady(campaignId: string, playerId: string): void {
  if (lobbyReadiness.get(campaignId)?.ready.delete(playerId)) syncLobbyReadiness(campaignId);
}

function computeTurn(campaignId: string): TurnInfo {
  if (resolving.has(campaignId)) {
    const narrationMessageId = sharedNarration.get(campaignId)?.messageId;
    return { mode: "resolving", activePlayerId: null, activeCombatantId: null,
      ...(narrationMessageId && { narrationMessageId }) };
  }
  const combat = getCombat(campaignId);
  if (!combat?.active) {
    return { mode: "exploration", activePlayerId: null, activeCombatantId: null };
  }
  if (pendingCombatTravel(combat).length) {
    return { mode: "combat", activePlayerId: null, activeCombatantId: null };
  }
  const current = currentCombatant(combat);
  let activePlayerId: string | null = null;
  if (current?.kind === "pc") {
    const character = getCharacterById(current.id);
    if (!current.surprised || isDying(current) || (character && canRageThroughSurprise(combat, current, character))) {
      activePlayerId = character?.playerId ?? current.playerId ?? null;
    }
  }
  return {
    mode: "combat",
    activePlayerId,
    activeCombatantId: current?.id ?? null,
  };
}

function buildState(player: Player): TableState {
  const campaign = getCampaign(player.campaignId);
  if (!campaign) throw new Error("Campaign not found.");
  const me = getPlayerById(player.id) ?? player;
  syncAutomaticDecision(campaign.id);
  const play = getCampaignPlay(campaign.id);
  const players = getPlayers(campaign.id);
  const present = transcriptView(campaign.id, play);
  return {
    me,
    campaign: me.role === "dm" ? campaign : { ...campaign, summary: "" },
    players,
    characters: getCharacters(campaign.id),
    combat: me.role === "dm" ? getCombat(campaign.id) : playerCombat(getCombat(campaign.id), me.characterId),
    messages: getStoryPage(campaign.id, me, STORY_PAGE_SIZE).messages.map(message => present(message, me.role)),
    turn: computeTurn(campaign.id),
    onlinePlayerIds: onlinePlayerIds(campaign.id),
    lobby: lobbyView(campaign.id),
    play: livePlayView(campaign.id,play,me.id,me.role,players),
    ...(me.role === "dm" && sceneImagesConfigured() && { sceneImagesEnabled: true }),
    ...(me.role === "dm" && !env.mock && { combatRulingSuggestionsEnabled: true }),
    ...(me.role === "dm" && play.plan ? { plan: play.plan } : {}),
  };
}

function canReadMessage(playerId: string, role: Player["role"], privateTo?: string[]): boolean {
  return !privateTo || role === "dm" || privateTo.includes(playerId);
}

function broadcastMessage(message: ChatMessage): void {
  // broadcast applies canReadMessage to each connection before delivery.
  broadcast(message.campaignId, {type:"message",message});
}

function broadcastPlayerRoll(message: ChatMessage): void {
  if (message.privateTo || !message.playerRollBy || !message.toolEvents.length) return;
  const event: TableEvent = {
    type: "player-roll",
    messageId: message.id,
    characterName: message.playerRollBy,
    toolEvents: message.toolEvents.map(playerToolEvent),
  };
  broadcast(message.campaignId, ({ role }) => role === "dm" ? event : null);
}

function climaxResolved(campaignId:string,play:CampaignPlay) {
  return contained(play.plan,play.narrative) || wonStoryClimax(campaignId);
}

function emptyAutomaticDecision(decision: PlayerDecision | null): boolean {
  return Boolean(decision?.automatic && !decision.answers.length && !decision.rotation?.choices.length);
}

function decisionAudience(decision: PlayerDecision): string[] {
  return [...new Set([...decisionPlayerIds(decision), ...(decision.rotation?.followerIds ?? [])])];
}

function playBlocked(campaignId: string, allowEmptyAutomatic = false, allowInitiative = false): string | null {
  const { session } = getCampaignPlay(campaignId);
  if (session.status === "lobby") return "Wait for the host to start the session.";
  if (session.status === "paused") return "The host has paused the session.";
  const combat = getCombat(campaignId);
  if (!allowInitiative && combat && awaitingInitiative(combat)) return "Wait for the initiative rolls.";
  if (session.decision && !(emptyAutomaticDecision(session.decision) &&
    (allowEmptyAutomatic || combat?.active))) {
    return "Resolve or withdraw the pending player decision first.";
  }
  return null;
}

const COMBAT_TRAVEL_PENDING = "Wait for the separated heroes to choose whether to move toward the party.";

function syncPartyHp(campaignId: string, combat: CombatState): void {
  for (const combatant of combat.combatants) {
    if (combatant.kind !== "pc") continue;
    const character = getCharacterById(combatant.id);
    if (!character) continue;
    const updated = syncHeroVitality(character, combatant);
    if (updated !== character) updateCharacter(updated);
  }
  if (!combat.active) {
    const progress = campaignProgress(getCampaignPlay(campaignId));
    for (const hero of getCharacters(campaignId)) {
       const minute = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
       const updated = carryWildShape(carryInspiration(hero, combat, minute), combat, minute);
      if (updated !== hero) updateCharacter(updated);
    }
  }
}

function insertDmMessage(campaignId: string, content: string): ChatMessage {
  const message = dmMessage(campaignId, content);
  insertMessage(message);
  touchCampaign(campaignId);
  broadcast(campaignId, { type: "message", message });
  return message;
}

function dmMessage(campaignId: string, content: string, narration: string[] = []): ChatMessage {
  return {
    id: newId(),
    campaignId,
    role: "assistant",
    authorId: null,
    authorName: "Dungeon Master",
    content: narration.length ? fixSentenceSpacing(content) : content,
    narration,
    toolEvents: [],
    createdAt: new Date().toISOString(),
  };
}

function livePlayView(campaignId:string,play:CampaignPlay,id:string,role:Player["role"],roster:Player[]) {
  const view=playView(play,id,role,roster);
  const prep=preparations.get(campaignId);
  if (prep && prep.playerId===id && role==="player" && individual(play) && !play.session.decision?.skillCheck) {
    const input=prep.input;
    view.session.preparation={id:prep.id,location:prep.location,suggestions:prep.options.map(o=>o.text),
      suggestionSkills:prep.options.map(o=>o.check?.skill??null),
      queued:input?.kind==="suggestion" ? prep.options[input.index]?.text : input?.kind==="custom" ? input.content : undefined};
  }
  return view;
}

function preparePlayback(campaignId:string,play:CampaignPlay) {
  const d=play.session.decision;
  if (!individual(play) || !ordinaryTurn(d) || d.timer) return;
  const hero=getCharacters(campaignId).find(h=>h.playerId===d.partyPlayerIds[0]);
  if (!hero) return;
  const previous=preparations.get(campaignId);
  const preview=previewTurn(newId(),play,hero,d,[],d.operations);
  if (previous && previous.playerId===hero.playerId && previous.location===preview.location) {
    if (JSON.stringify(previous.options)===JSON.stringify(preview.options)) return;
    const valid=preparedAnswer(previous,play,hero);
    if (valid?.kind==="custom") preview.input=valid;
    if (valid?.kind==="suggestion") {
      const index=preview.options.findIndex(o=>o.text===d.suggestions[valid.index] &&
        isDeepStrictEqual(o.check,d.suggestionChecks?.[valid.index]??null));
      if (index>=0) preview.input={kind:"suggestion",index};
    }
  }
  preparations.set(campaignId,preview);
}

function commitPlayUpdate(campaignId: string, play: CampaignPlay, log: ChatMessage | ChatMessage[], updates?: Character | Character[], round?: SkillCheckRound) {
  if (play.session.status === "active" && !play.session.playClock) setPlayClock(play,true);
  const messages = Array.isArray(log) ? log : [log];
  const characters = Array.isArray(updates) ? updates : updates ? [updates] : [];
  inTransaction(() => {
    for (const character of characters) updateCharacter(character);
    saveCampaignPlay(campaignId, play);
    for (const message of messages) sceneImages.insertStoryMessage(message);
    const turn = pendingStoryTurn(campaignId);
    if (turn && messages.some(message => message.id === turn.id)) {
      // Shared speech can outlive the database commit. Keep the next question until it opens.
      if (turn.next && !play.session.decision) saveStoryTurn(campaignId, { ...turn, message: undefined, play: undefined, handoff: undefined });
      else clearStoryTurn(campaignId);
    }
    if (round) saveStoryTurn(campaignId, { id: newId(), round, operations: [], phase: "submitted",
      privateTo: play.session.partyScenes?.[0]?.playerIds });
  });
  scheduleDecisionTimer(campaignId, play);
  const roster = getPlayers(campaignId);
  broadcast(campaignId, ({ playerId, role }) => ({ type: "campaign-play", play: livePlayView(campaignId,play,playerId,role,roster) }));
  for (const message of messages) broadcastMessage(message);
  if (characters.length) broadcastState(campaignId);
}

type RecentSceneChoices = NonNullable<CampaignPlay["recentSceneChoices"]>[number];

function sameChoiceAudience(prompt: RecentSceneChoices, areaId: string | null, scene: string | undefined, playerIds: string[]): boolean {
  return prompt.areaId === areaId && prompt.scene === scene &&
    prompt.playerIds.length === playerIds.length && prompt.playerIds.every((id) => playerIds.includes(id));
}

function sceneChoiceContext(play: CampaignPlay, areaId: string | null, scene: PartyScenes[number] | undefined, players: Player[]): string {
  const playerIds = scene?.playerIds ?? players.filter(({ role, characterId }) => role === "player" && characterId).map(({ id }) => id);
  const previous = play.recentSceneChoices?.find((prompt) => sameChoiceAudience(prompt, areaId, scene?.location, playerIds));
  return previous?.suggestions.length
    ? `Earlier unchosen choices for these heroes at ${scene?.location ?? "the current location"}: ${JSON.stringify({
      question: previous.question, suggestions: previous.suggestions, suggestionChecks: previous.suggestionChecks,
    })}`
    : "";
}

function repeatsAnsweredDecision(previous: PlayerDecision | undefined, next: PlayerDecision): boolean {
  if (!previous || previous.scene !== next.scene) return false;
  if ((previous.focus && next.focus && previous.focus !== next.focus) ||
      (previous.situation && next.situation && previous.situation !== next.situation)) return false;
  const samePurpose = previous.purpose && next.purpose && decisionKey(previous.purpose) === decisionKey(next.purpose);
  if (!samePurpose && decisionKey(previous.question) !== decisionKey(next.question)) return false;
  const choices = (decision: PlayerDecision) => new Set(decision.suggestions.map((choice, index) =>
    JSON.stringify([decisionKey(choice), [...(decision.suggestionAudiences?.[index] ?? [])].sort()])));
  const previousChoices = choices(previous);
  const previousIds = decisionAudience(previous);
  const nextIds = decisionAudience(next);
  if (nextIds.length !== previousIds.length || !nextIds.every((id) => previousIds.includes(id))) return false;
  return decisionKey(previous.question) === decisionKey(next.question) ||
    (next.suggestions.length === previous.suggestions.length && [...choices(next)].every((choice) => previousChoices.has(choice)));
}

function decisionLeaderOrder(session: CampaignPlay["session"], seatIds: string[], location?: string): string[] {
  const served = new Set(session.decisionLeadersServed);
  const saved = session.sceneDecisionQueues?.find((queue) => queue.location === location)?.playerIds ??
    session.decisionLeaderQueue ?? [...seatIds.filter((id) => !served.has(id)), ...served];
  const seats = new Set(seatIds);
  return [...new Set([...saved.filter((id) => seats.has(id)), ...seatIds])];
}

function nextDecisionLeaders(session: CampaignPlay["session"], seatIds: string[], location?: string): string[] {
  const queue = decisionLeaderOrder(session, seatIds, location);
  const limit = session.decisionLeaderLimit ?? DEFAULT_DECISION_LEADER_LIMIT;
  return limit === "all" ? queue : queue.slice(0, limit==="individual" ? 1 : limit);
}

function nextHero(play:CampaignPlay,players:Player[],party:Character[]) {
  const order=decisionLeaderOrder(play.session,rosterIds(players));
  for (const id of order) {
    const hero=party.find(h=>h.playerId===id);
    if (hero && heroStatus(hero)==="standing") return hero;
  }
}

function focusNextHero(play:CampaignPlay,players:Player[],party:Character[]) {
  const scenes=play.session.partyScenes;
  if (!individual(play) || !scenes?.length) return false;
  const hero=nextHero(play,players,party);
  const next=scenes.find(s=>hero?.playerId && s.playerIds.includes(hero.playerId));
  if (!next || scenes[0]===next) return false;
  play.session.partyScenes=[next,...scenes.filter(s=>s!==next)];
  return true;
}

function individualMenu(play:CampaignPlay,players:Player[],party:Character[]):RequestDecisionInput {
  const scene=play.session.partyScenes?.[0];
  const hero=nextHero(play,players,party);
  const seats=rosterIds(players);
  const location=scene?.location ?? locationOf(play,hero?.playerId ?? "");
  const area=play.plan?.areas.find(a=>a.name===location);
  const recovery=scene && sceneRecovery(play,party);
  if (recovery && !recovery.playerId) return recovery;
  const previous=play.recentSceneChoices?.find(p=>sameChoiceAudience(p,play.progress?.currentAreaId??null,scene?.location,scene?.playerIds??seats));
  const options=new Map<string,NonNullable<RequestDecisionInput["suggestionChecks"]>[number]>();
  const graph=area && play.plan && hero?.playerId && localActions(play.plan,area,play.narrative,[hero.playerId]);
  let reunion:string|undefined;
  const known=(label:string)=>graph && ["spent","blocked"].includes(graph.state(label)??"");
  for (const [i,label] of (previous?.suggestions??[]).entries()) {
    if (known(label)) continue;
    options.set(label,previous?.suggestionChecks?.[i]??null);
  }
  if (area && play.plan && hero?.playerId) {
    for (const label of arrivalLeads(play,area.id,scene?.playerIds??seats)) {
      if (!options.has(label) && !known(label)) options.set(label,null);
    }
    if (scene) {
      const other=play.session.partyScenes?.[1];
      const travel=`Travel to ${other?.location}`;
      const move=other && individualMove(play,party,seats,hero.playerId,travel,[]);
      if (move && move.next) {
        options.delete(travel);
        reunion=travel;
      }
    }
  }
  const suggestions=[...options.keys()].slice(0,MAX_DECISION_CHOICES-Number(!!reunion));
  if(reunion) suggestions.push(reunion);
  return {playerId:null,scene:scene?.location,question:`What do you do at ${location}?`,suggestions,
    suggestionChecks:suggestions.map(s=>options.get(s)??null)};
}

function setPartyScenes(session: CampaignPlay["session"], scenes: PartyScenes | undefined, players: Player[]): void {
  const seatIds = players.filter(({ role }) => role === "player").map(({ id }) => id);
  if (session.decisionLeaderLimit==="individual") {
    session.decisionLeaderQueue=decisionLeaderOrder(session,seatIds);
    session.partyScenes=scenes && scenes.length>1 ? scenes : undefined;
    delete session.sceneDecisionQueues;
    delete session.spotlightRounds;
    delete session.decisionLeadersServed;
    return;
  }
  const previous = session.partyScenes?.length
    ? session.partyScenes.map(({ location, playerIds }) => decisionLeaderOrder(session, playerIds, location))
    : [decisionLeaderOrder(session, seatIds)];
  const inheritOrder = (members: string[]) => {
    const queues = previous.map((queue) => queue.filter((id) => members.includes(id)));
    const order: string[] = [];
    // On a merge, alternate between the source queues without reordering either one.
    for (let index = 0; queues.some((queue) => index < queue.length); index++) {
      for (const queue of queues) {
        if (queue[index] !== undefined) order.push(queue[index]);
      }
    }
    return [...new Set([...order, ...members])];
  };
  if (scenes && scenes.length > 1) {
    session.partyScenes = scenes;
    session.sceneDecisionQueues = scenes.map(({ location, playerIds }) => ({ location, playerIds: inheritOrder(playerIds) }));
    delete session.decisionLeaderQueue;
  } else {
    session.decisionLeaderQueue = inheritOrder(seatIds);
    delete session.partyScenes;
    delete session.sceneDecisionQueues;
  }
  delete session.decisionLeadersServed;
}

function optionScene(play:CampaignPlay,campaignId:string) {
  const {plan,progress,narrative:memory}=play;
  if (plan?.length!=="one-off" || !progress?.currentAreaId || play.session.partyScenes?.length) return;
  return {plan,here:progress.currentAreaId,memory,party:getCharacters(campaignId),settled:settledPuzzles(memory,progress)};
}

function openDecision(play: CampaignPlay, input: RequestDecisionInput, players: Player[], automatic = false): boolean {
  input=graphChoices(play,rosterIds(players),input);
  if (automatic && input.playerId===null && !input.suggestions.length && play.session.disruptiveActions==="guided") {
    input={...input,suggestions:["Look around","Listen carefully","Review our goal","Discuss the next step"],
      suggestionChecks:[null,null,null,null],suggestionAudiences:undefined};
  }
  let exploring=false;
  input=explorationMenu(play,rosterIds(players),input,()=>{exploring=true;});
  const { responders, timed, timeLimitSeconds, suggestionChecks, ...prompt } = input;
  const seconds = timeLimitSeconds ?? (timed ? play.session.decisionTimeSeconds ?? DEFAULT_DECISION_SECONDS : undefined);
  const requested = new Set(responders);
  const eligible = players.filter(({ role,characterId }) => {
    if (role !== "player") return false;
    if (!characterId || !play.plan) return true;
    const hero = getCharacterById(characterId);
    return hero && heroStatus(hero) === "standing";
  });
  const needsCharacter = automatic || (!responders && eligible.some(({ characterId }) => characterId));
  const scenes = play.session.partyScenes ?? [];
  const scene = input.scene ? scenes.find(({ location }) => location === input.scene)
    : input.playerId === null ? scenes[0] : scenes.find(({ playerIds }) => playerIds.includes(input.playerId!));
  if (input.scene && !scene) return false;
  let partyPlayerIds = input.playerId === null ? eligible
    .filter(({ id, characterId }) =>
      (!needsCharacter || characterId) && (!scene || scene.playerIds.includes(id)) && (!responders || requested.has(id)))
    .map(({ id }) => id) : [];
  if (responders && (input.playerId !== null || partyPlayerIds.length !== responders.length)) return false;
  if (input.playerId === null ? partyPlayerIds.length === 0 : !eligible.some(({ id }) =>
    id === input.playerId && (!scene || scene.playerIds.includes(id)))) {
    return false;
  }
  if (!validSuggestionAudiences(input, input.playerId === null ? partyPlayerIds : [input.playerId])) return false;
  let rotation: PlayerDecision["rotation"];
  if (individual(play) && input.playerId===null) {
    const [leader]=nextDecisionLeaders(play.session,partyPlayerIds);
    partyPlayerIds=[leader];
    if (input.suggestionAudiences) {
      const allowed=input.suggestions.flatMap((_,i)=>!input.suggestionAudiences?.[i] ||
        input.suggestionAudiences[i]?.includes(leader) ? [i] : []);
      prompt.suggestions=allowed.map(i=>input.suggestions[i]);
      prompt.suggestionAudiences=allowed.map(i=>input.suggestionAudiences![i] ? [leader] : null);
      input={...input,...prompt,suggestionChecks:suggestionChecks && allowed.map(i=>suggestionChecks[i])};
    }
  } else if (!responders && input.playerId === null) {
    const leaders = nextDecisionLeaders(play.session, partyPlayerIds, scene?.location);
    const followerIds = partyPlayerIds.filter((id) => !leaders.includes(id));
    if (followerIds.length) rotation = { followerIds, choices: [] };
    partyPlayerIds = leaders;
  }
  if(exploring && play.plan && play.narrative && play.progress?.currentAreaId && !scenes.length &&
      partyPlayerIds.length===1 && !rotation && !responders && !seconds && !input.suggestionAudiences) {
    const owner=players.find(p=>p.id===partyPlayerIds[0])?.characterId;
    for(const option of keepsakeOptions(play.plan,play.narrative,play.progress.currentAreaId,rosterIds(players))) {
      if(option.holderId && owner!==option.holderId || input.suggestions.includes(option.label) ||
          input.suggestions.length>=MAX_DECISION_CHOICES) continue;
      const checks=input.suggestionChecks??input.suggestions.map(()=>null);
      prompt.suggestions=[...prompt.suggestions,option.label];
      input={...input,suggestions:prompt.suggestions,suggestionChecks:[...checks,null]};
    }
  }
  const world=(!rotation || play.plan?.prepared && play.session.disruptiveActions==="guided") &&
    input.suggestions.length && players[0] && optionScene(play,players[0].campaignId);
  const prepared=world ? prepareMenu(world,input) : undefined;
  const checks=prepared?.suggestionChecks ?? input.suggestionChecks;
  play.session.decision = {
    ...prompt, id: newId(), partyPlayerIds, answers: [],
    ...(prepared?.operations && {operations:prepared.operations}),
    ...(rotation && { rotation }),
    ...(checks?.length && { suggestionChecks:checks }),
    ...(automatic && { automatic: true }),
    ...(responders && { targeted: true }),
    ...(scene && { scene: scene.location }),
    ...(seconds !== undefined && { timer: { endsAt: Date.now() + seconds * 1000 } }),
  };
  delete play.pendingOpeningDecision;
  if (scene && scenes[0] !== scene) {
    play.session.partyScenes = [scene, ...scenes.filter((group) => group !== scene)];
    delete play.session.spotlightRounds;
  }
  return true;
}

function clearDecisionTimer(campaignId: string): void {
  clearTimeout(decisionTimers.get(campaignId));
  decisionTimers.delete(campaignId);
}

function scheduleDecisionTimer(campaignId: string, play: CampaignPlay): void {
  clearDecisionTimer(campaignId);
  const { decision, status } = play.session;
  if (status !== "active" || !decision?.timer || !("endsAt" in decision.timer)) return;
  const timer = setTimeout(() => {
    decisionTimers.delete(campaignId);
    try {
      const current = getCampaignPlay(campaignId);
      if (current.session.decision?.id === decision.id && !expireDecision(campaignId, current)) {
        scheduleDecisionTimer(campaignId, current);
      }
    } catch (error) {
      app.log.error(error, "Could not resolve the expired decision");
    }
  }, Math.max(0, decision.timer.endsAt - Date.now()));
  decisionTimers.set(campaignId, timer);
  timer.unref();
}

function expireDecision(campaignId: string, play: CampaignPlay): boolean {
  const { status, decision } = play.session;
  const timer = decision?.timer;
  if (status !== "active" || !decision || !timer || !("endsAt" in timer) || timer.endsAt > Date.now()) return false;
  finishDecision(campaignId, play, decision, true);
  return true;
}

function updateAutomaticDecision(campaignId: string, play: CampaignPlay): boolean {
  const existing = play.session.decision;
  if (play.session.status !== "active" || (existing && !emptyAutomaticDecision(existing))) return false;
  if (getCombat(campaignId)?.active || campaignConclusion(play)) {
    const changed = Boolean(existing || play.pendingOpeningDecision);
    play.session.decision = null;
    delete play.pendingOpeningDecision;
    return changed;
  }

  const players = getPlayers(campaignId);
  const heroes=individual(play) ? getCharacters(campaignId) : [];
  if (individual(play)) focusNextHero(play,players,heroes);
  const scene = play.session.partyScenes?.[0];
  const ids = players.filter(({ role, id, characterId }) =>
    role === "player" && characterId && (!scene || scene.playerIds.includes(id))).map(({ id }) => id);
  if (existing) {
    const audience = decisionAudience(existing);
    const leaders = nextDecisionLeaders(play.session,individual(play) ?
      ids.filter(id=>heroes.some(h=>h.playerId===id && heroStatus(h)==="standing")) : ids, scene?.location);
    if ((individual(play) ? existing.scene===scene?.location : ids.length === audience.length && ids.every((id) => audience.includes(id))) &&
      existing.partyPlayerIds.length === leaders.length &&
      leaders.every((id, index) => id === existing.partyPlayerIds[index])) return false;
  }

  const previous = existing?.scene === scene?.location ? existing : null;
  const prompt = play.pendingOpeningDecision ?? previous ?? (individual(play) ? individualMenu(play,players,heroes) : undefined);
  const options = prompt?.suggestions.flatMap((text, index) => {
    const audience = prompt === previous ? previous?.suggestionAudiences?.[index] : null;
    const present = audience?.filter((id) => ids.includes(id));
    return present?.length === 0 ? [] : [{ text, audience: present ?? null, check: prompt.suggestionChecks?.[index] ?? null }];
  }) ?? [];
  play.session.decision = null;
  openDecision(play, {
    playerId: null,
    question: prompt?.question ?? (scene ? `What do you do at ${scene.location}?` : "What do you do next?"),
    suggestions: options.map(({ text }) => text),
    suggestionChecks: prompt?.suggestionChecks && options.map(({ check }) => check),
    suggestionAudiences: options.some(({ audience }) => audience) ? options.map(({ audience }) => audience) : undefined,
  }, players, true);
  return Boolean(existing || play.session.decision);
}

function syncAutomaticDecision(campaignId: string): void {
  if (resolving.has(campaignId)) return;
  const play = getCampaignPlay(campaignId);
  // A pre-upgrade save can have all leaders in and still be waiting for
  // redundant follow choices. Resume that round with its original answers.
  const decision=play.session.decision;
  if (play.session.status==="active" && decision?.rotation &&
      decision.answers.length===decision.partyPlayerIds.length && decisionGroups(decision).length<2 &&
      !getCombat(campaignId)?.active && !campaignConclusion(play) && !pendingStoryTurn(campaignId)) {
    finishDecision(campaignId,play,decision);
    return;
  }
  if (updateAutomaticDecision(campaignId, play)) commitPlayUpdate(campaignId, play, []);
}

function legacyOpeningDecision(opening: string): NonNullable<CampaignPlay["pendingOpeningDecision"]> {
  const lastLine = opening.trim().split(/\r?\n/).at(-1)?.trim().replace(/\*+/g, "");
  return {
    question: lastLine?.endsWith("?") && lastLine.length <= 500 ? lastLine : "What do you do first?",
    suggestions: [],
  };
}

function syncSceneRoster(campaignId: string): void {
  const play = getCampaignPlay(campaignId);
  const scenes = play.session.partyScenes;
  if (!scenes?.length) return;
  const heroes = getPlayers(campaignId).filter(({ role, characterId }) => role === "player" && characterId);
  if (validSceneRoster(scenes, heroes)) return;
  const ids = new Set(heroes.map(({ id }) => id));
  const updated = scenes.map((scene) => ({
    ...scene,
    playerIds: scene.playerIds.filter((id) => ids.has(id)),
  })).filter(({ playerIds }) => playerIds.length);
  if (updated.length > 1) {
    updated[0].playerIds.push(...heroes.filter(({ id }) => !updated.some(({ playerIds }) => playerIds.includes(id))).map(({ id }) => id));
  }
  setPartyScenes(play.session, updated, heroes);
  delete play.session.spotlightRounds;
  if (emptyAutomaticDecision(play.session.decision)) play.session.decision = null;
  commitPlayUpdate(campaignId, play, []);
}

function validSceneRoster(scenes: PartyScenes, players: Player[]): boolean {
  if (!scenes.length) return true;
  const heroes = players.filter(({ role, characterId }) => role === "player" && characterId);
  const ids = new Set(scenes.flatMap(({ playerIds }) => playerIds));
  return ids.size === heroes.length && heroes.every(({ id }) => ids.has(id));
}

function sameSceneGroup(a: PartyScenes[number] | undefined, b: PartyScenes[number] | undefined): boolean {
  return Boolean(a && b && a.playerIds.length === b.playerIds.length && a.playerIds.every((id) => b.playerIds.includes(id)));
}

function persistCombat(campaignId: string, combat: CombatState): void {
   const previous = getCombat(campaignId);
   combat = settleStoppedTime(previous, updateGrapples(reconcileSpellConditions(combat)));
  const play = getCampaignPlay(campaignId);
   const wards = syncExplorationWards(syncSummonJournal(play, combat), combat);
   const synced = previous?.active && !combat.active ? carryGhostPossessionImmunities(wards, combat) : wards;
  if (synced !== play) saveCampaignPlay(campaignId, synced);
  syncPartyHp(campaignId, combat);
  saveCombat(campaignId, combat.active ? combat : null);
}

function combatLogTurn(combat: CombatState): ChatMessage["combatTurn"] {
  const actor = currentCombatant(combat);
  if (actor) return {
    id: combatTurn(combat).id, actor: actor.name, round: combat.round,
    enemyNames: combat.combatants.filter(({ kind, monsterKind, hiding, summoned }) =>
      kind === "monster" && (!summoned || summoned.hostile) && monsterKind !== "bystander" && !hiding)
      .map(({ name }) => name),
  };
}

function insertCombatMessage(message: ChatMessage, combat: CombatState, narrate = true): void {
  const play = getCampaignPlay(message.campaignId);
  message.privateTo ??= play.session.partyScenes?.[0]?.playerIds;
  message.combatTurn = combatLogTurn(combat);
  const outcome = message.toolEvents.find(({ name }) => name === "encounter_aftermath");
  const challenge = (outcome?.result as { challenge?: ReturnType<typeof combatChallenge> } | undefined)?.challenge;
  const mission = (outcome?.result as { mission?: ReturnType<typeof combatMission> } | undefined)?.mission;
  const encounter=combat.storyEncounter;
   const aftermath=outcome?.result as {outcome?:string;storyClimax?:boolean}|undefined;
   const result=aftermath?.outcome;
   const blocked=combat.storyClimax && (result==="defeat" || result==="victory" && aftermath?.storyClimax) &&
     blockAfterDeath(play,getCharacters(message.campaignId).filter(h=>result==="defeat" ||
       h.playerId && combat.combatants.some(c=>c.kind==="pc" && c.id===h.id)),result);
  if (encounter!==undefined && play.plan && !combat.storyClimax && earlierBattles(play.plan).includes(encounter) &&
      result==="victory") {
    const memory=play.narrative ??= emptyMemory();
    if (!memory.defeatedEncounters?.includes(encounter)) (memory.defeatedEncounters ??= []).push(encounter);
    if (!challenge) saveCampaignPlay(message.campaignId,play);
  }
  if (challenge) {
    const witnesses = message.privateTo ?? rosterIds(getPlayers(message.campaignId));
    record(play.narrative ??= emptyMemory(), { areaId: challenge.areaId, location: challenge.areaId, witnesses },
      "combat", challenge.subject, challenge.quote);
  }
  if(mission) for(const entry of [mission,...mission.helpers])
    record(play.narrative ??= emptyMemory(),{areaId:mission.areaId,location:mission.areaId,
      witnesses:message.privateTo ?? rosterIds(getPlayers(message.campaignId))},"combat",entry.subject,entry.quote);
  if (challenge || mission || blocked) saveCampaignPlay(message.campaignId, play);
  if (!message.narration?.length) message.narration = !narrate || outcome ? [] : env.mock &&
    !hasSharedNarrator(message.campaignId, play)
    ? storyNarration(message.content) : undefined;
  // An unanalyzed combat log should not be treated as legacy spoken prose on reload.
  insertMessage({ ...message, narration: message.narration ?? [] });
}

type CombatBeat = {
  message: ChatMessage;
  before: CombatState;
  combat: CombatState;
  combine: boolean;
  falls: ReturnType<typeof combatFalls>;
};
type CombatEnd = { outcome: CombatAftermath; finalScene: ReturnType<typeof combatScene>; finalDefeat?: boolean };
const combatNarrationQueues = new Map<string, { beats: CombatBeat[]; done: Promise<void> }>();
const pendingCombatAftermath = new Map<string, CombatEnd>();

function releaseTurn(campaignId: string): void {
  const prep=preparations.get(campaignId);
  preparations.delete(campaignId);
  resolving.delete(campaignId);
  const aftermath = pendingCombatAftermath.get(campaignId);
  pendingCombatAftermath.delete(campaignId);
  if (aftermath) void runTurnChain(campaignId, aftermath);
  broadcastTurn(campaignId);
  if (prep && !aftermath && !getCombat(campaignId)?.active) {
    const play=getCampaignPlay(campaignId);
    const d=play.session.decision;
    const hero=getCharacterById(prep.characterId)??undefined;
    const input=preparedAnswer(prep,play,hero);
    if (d && input && !campaignConclusion(play) && !pendingStoryTurn(campaignId) &&
        !(input.kind==="custom" && blockedRequest(play,prep.playerId,input.content)) &&
        !(input.kind==="custom" && siteRequest(nearbyMenu(play,d,hero)?.options,input.content))) {
      d.answers.push({playerId:prep.playerId,input});
      try {
        finishDecision(campaignId,play,d);
      } catch (error) {
        app.log.error(error,"Could not resolve a prepared exploration action");
        broadcast(campaignId,c=>c.playerId===prep.playerId ? {type:"error",message:"Check your turn before trying again."} : null);
      }
    } else {
      broadcast(campaignId,c=>c.playerId===prep.playerId ?
        {type:"campaign-play",play:playView(play,c.playerId,c.role,getPlayers(campaignId))} : null);
    }
  }
}

function publishCombatMessages(
  campaignId: string, messages: ChatMessage[], before: CombatState, combat: CombatState,
  outcome: CombatAftermath | "ongoing" = "ongoing", combine = false,
): void {
  for (const message of messages) broadcastMessage(message);
  if (outcome !== "ongoing") {
    pendingCombatAftermath.set(campaignId, { outcome, finalScene: combatScene(combat, getCharacters(campaignId)),
      finalDefeat: outcome === "defeat" && !!combat.storyClimax });
  }
  const pending = messages.filter(({ narration }) => narration === undefined);
  if (!pending.length) return;
  // One resolution can emit several logs, but its transitions should be narrated only once.
  const falls = combatFalls(before, combat);
  const beats = pending.map((message, index) => ({
    message, before, combat, combine: combine || pending.length > 1 || falls.length > 0, falls: index === 0 ? falls : [],
  }));
  const queue = combatNarrationQueues.get(campaignId);
  if (queue) {
    queue.beats.push(...beats);
  } else {
    // Publish rolls immediately; the handoff waits for the corresponding narration.
    const done = Promise.resolve().then(() => drainCombatNarration(campaignId, beats));
    combatNarrationQueues.set(campaignId, { beats, done });
  }
}

async function drainCombatNarration(campaignId: string, queue: CombatBeat[]): Promise<void> {
  let ownsTurn = false;
  try {
    while (queue.length) {
      const batch: CombatBeat[][] = [];
      while (queue.length && batch.length < 12) {
        const beat = queue.shift()!;
        const last = batch.at(-1);
        if (beat.combine && last?.[0].combine && beat.message.combatTurn?.id === last[0].message.combatTurn?.id) {
          last.push(beat);
        } else {
          batch.push([beat]);
        }
      }
      const results = batch.map((beats) => beats.map(({ message }) => message.content));
      const events = batch.map((beats) => beats.flatMap(({ message }) => message.toolEvents));
      let prose = new Map<number, string>();
      if (!env.mock && events.some(group => group.length && group.every(event => ["dodge","dash","disengage"].includes(event.name)))) {
        const party = getCharacters(campaignId);
        const actions = batch.map((beats, index) => ({
          results: results[index],
          events: combatEvents(beats[0].before, beats.at(-1)!.combat, events[index]),
          falls: beats.flatMap(({ falls }) => falls),
          scene: combatScene(beats.at(-1)!.combat, party),
        }));
        const recentStory = getStoryPage(campaignId, null, 30, batch[0][0].message.id).messages
          .filter(({ narration, privateTo }) => !privateTo && narration?.length)
          .slice(-5).map(({ narration }) => narration!.join(" ").slice(0, 300));
        const play = getCampaignPlay(campaignId);
        const language = play.session.storyLanguage;
        const audience = rosterIds(getPlayers(campaignId));
        const location = play.plan?.areas.find(({ id }) => id === campaignProgress(play).currentAreaId)?.name;
        const scene = play.narrative?.scenes.find((s) => s.location === location &&
          audience.length && audience.every((id) => s.witnesses.includes(id)));
        try {
          const started=performance.now();
          prose = await narrateCombat(actions, recentStory, language, scene &&
            { location: scene.location, goal: scene.goal, danger: scene.danger });
          logPlay(campaignId,batch[0][0].message.id,"combat",{elapsedMs:performance.now()-started,beats:batch.length});
        } catch (error) {
          app.log.warn(error, "Combat narration unavailable");
        }
      }
      for (const [index, beats] of batch.entries()) {
        const { message } = beats.at(-1)!;
        const generated = prose.get(index);
        const narration = generated && consistentCombatProse(generated, beats[0].before, beats.at(-1)!.combat, events[index])
          ? storyNarration(generated) : [];
        const updated = { ...message, narration: narration.length ? narration : storyNarration(
          combatFallback(beats[0].before, beats.at(-1)!.combat, events[index])) };
        if (!saveMessageNarration(updated)) continue;
        const playback = waitForNarration(updated, getCampaignPlay(campaignId));
        if (playback) {
          if (!resolving.has(campaignId)) {
            resolving.add(campaignId);
            ownsTurn = true;
          }
          broadcastTurn(campaignId);
        }
        broadcast(campaignId, ({ playerId, role }) => canReadMessage(playerId, role, updated.privateTo)
          ? { type: "message", message: updated, updated: true } : null);
        if (playback) {
          await playback;
          broadcastTurn(campaignId);
        }
      }
    }
  } catch (error) {
    app.log.error(error, "Could not save combat narration");
  } finally {
    combatNarrationQueues.delete(campaignId);
    if (ownsTurn) releaseTurn(campaignId);
  }
}

function combatOutcomeMessage(campaignId: string, outcome: CombatAftermath, state: CombatState): ChatMessage {
  const bystandersOnly = outcome === "victory" && state.combatants.some(({ monsterKind }) => monsterKind === "bystander") &&
    state.combatants.every(({ kind, monsterKind }) => kind === "pc" || monsterKind === "bystander");
  const content = outcome === "retreat" ? "**Retreat.** No heroes remain in the fight. Any downed heroes were left behind."
    : outcome === "defeat" ? "**Defeat.** The party is down, and combat ends."
    : outcome === "ended" ? "**Combat ends.** The host ended the encounter."
    : bystandersOnly ? "The confrontation ends." : combatVictoryText(state);
  const message = dmMessage(campaignId, content);
  const play = getCampaignPlay(campaignId);
  message.privateTo = play.session.partyScenes?.[0]?.playerIds;
  const challenge = play.plan && combatChallenge(play.plan, campaignProgress(play), state, outcome);
  const mission=play.plan && combatMission(play.plan,state,outcome);
  if(mission) message.content+=` ${mission.quote}`;
  if (challenge) message.content += ` ${challenge.quote}`;
  if(outcome==="victory" && !bystandersOnly && !state.storyClimax && state.storyEncounter!==undefined &&
      play.plan && earlierBattles(play.plan).includes(state.storyEncounter)) {
    const reminder=recoveryReminder(state);
    if(reminder) message.content+=` ${reminder}`;
  }
  const downedHeroes = state.combatants.filter(({ kind, hp, withdrawn }) => kind === "pc" && hp <= 0 && !withdrawn)
    .map(({ name }) => name);
  message.toolEvents.push({
    name: "encounter_aftermath", input: {},
    result: { outcome: bystandersOnly ? "ended" : outcome, downedHeroes,
      ...(challenge && { challenge }),
      ...(mission && { mission }),
      ...(state.storyClimax && !bystandersOnly && outcome === "victory" && { storyClimax: true }) },
  });
  const loot = outcome === "victory" && !bystandersOnly ? rollEncounterLoot(state) : null;
  if (loot) {
    const gold = Math.floor(loot.silverValue / 10);
    const silver = loot.silverValue % 10;
    const value = [gold && `${gold} gp`, silver && `${silver} sp`].filter(Boolean).join(" and ");
    message.content += ` Encounter loot: treasure worth **${value}** for the party.`;
    message.toolEvents.push({ name: "encounter_loot", input: {}, result: loot });
  }
  return message;
}

function combatVictoryText(state:CombatState) {
  return state.storyClimax ? "**Battle won.** The story continues." : "**Victory.** No enemies remain in the fight.";
}

function deathSaveMessage(campaignId: string, save: NonNullable<ReturnType<typeof resolveCombatDeathSave>>): ChatMessage {
  const { target, natural, auraBonus, spellBonus, roll, inspiration } = save;
  return {
    ...dmMessage(campaignId, describeDeathSave(target.name, natural, target, auraBonus, spellBonus, inspiration?.total)),
    toolEvents: [{
      name: "death_save",
      input: { characterId: target.id },
      result: { natural, ...(auraBonus && { auraBonus }), ...(spellBonus && { spellBonus }), roll, inspiration, hp: target.hp, life: target.life },
    }],
  };
}

function persistMonsterTurn(
  campaignId: string,
  combat: CombatState,
  result: MonsterTurnResult,
    reaction?: { input: CombatReactionInput; kind: PendingAttackReaction["kind"] | "ray-inspiration" | "empowered-spell" | "return-missile" | "counterspell" | "hellish-rebuke" | "feather-fall" | "slow-fall" | "retaliation" | "cutting-words" | "cutting-words-area" | "protection";
    attack?: ChatMessage["toolEvents"][number];
    updatedCaster?: Character; reactionSpellCaster?: Character },
  effectSave?: { message: ChatMessage; spent?: Character | null },
): void {
  if (result.outcome === "ongoing") result = { ...result, state: offerQueuedReady(result.state) };
  const messages: ChatMessage[] = effectSave ? [effectSave.message] : [];
  let reactionPrompt: ChatMessage | undefined;
  const saves = conditionSaveMessage(campaignId, result.conditionSaves);
  if (result.log) {
    const message = dmMessage(campaignId, result.log);
    if (result.action) {
      const { monsterId, targetId } = result.action;
      message.toolEvents = [{
        name: "attack",
        input: { attackerId: monsterId, targetId },
        result: result.action,
      }];
    }
    if (result.search) {
      const { observerId, roll, foundIds } = result.search;
      message.toolEvents.push({ name: "search", input: { observerId }, result: { roll, foundIds } });
    }
    if (result.illusionInspection) {
      const { illusionId, ...resolution } = result.illusionInspection;
      message.toolEvents.push({ name: "inspect-minor-illusion", input: { illusionId, method: "investigate" }, result: resolution });
    }
    if (result.hide) {
      const { monsterId, ...resolution } = result.hide;
      message.toolEvents.push({ name: "hide", input: { monsterId }, result: resolution });
    }
    if (result.spell) {
      const { monsterId, targetId, ...resolution } = result.spell;
      message.toolEvents.push({ name: "cast_spell", input: { casterId: monsterId, targetId, spell: resolution.spell }, result: resolution });
    }
    if (result.escape) {
      const { monsterId, ...resolution } = result.escape;
      message.toolEvents.push({ name: "escape_grapple", input: { monsterId }, result: resolution });
    }
    if (result.recharge) {
      const { monsterId, ability, roll, recharged } = result.recharge;
      message.toolEvents.push({
        name: "monster_recharge", input: { monsterId, ability },
        result: { roll, recharged },
      });
    }
    if (result.teleport) {
      const { monsterId, zoneId, ...resolution } = result.teleport;
      message.toolEvents.push({ name: "monster_teleport", input: { monsterId, zoneId }, result: resolution });
    }
    if (result.breath) {
      const { monsterId, ability, ...resolution } = result.breath;
      message.toolEvents.push({ name: "monster_breath", input: { monsterId, ability }, result: resolution });
    }
    for (const { action } of result.opportunityAttacks ?? []) {
      message.toolEvents.push({
        name: "opportunity_attack", input: { attackerId: action.monsterId, targetId: action.targetId }, result: action,
      });
    }
    const pending = pendingCombatReaction(result.state);
    if (pending) reactionPrompt = message;
    if (pending?.kind === "shield" || pending?.kind === "uncanny-dodge" || pending?.kind === "deflect-missiles") {
      message.toolEvents.push({
        name: `${pending.kind.replaceAll("-", "_")}_trigger`,
        input: { attackerId: pending.attackerId, targetId: pending.targetId },
        result: { attack: pending.attack, targetAc: pending.targetAc, monsterSpell: pending.monsterSpell },
      });
    }
    if (reaction) {
      if (reaction.attack) message.toolEvents.push(reaction.attack);
      message.toolEvents.push({
        name: `${reaction.kind.replaceAll("-", "_")}_reaction`,
        input: reaction.input,
        result: reaction.input.response === "cast"
          ? { response: "cast", slotLevel: reaction.input.slotLevel, ...(reaction.kind === "shield" && { bonusAc: SHIELD_AC_BONUS }) }
          : { response: reaction.input.response, ...(reaction.kind === "counterspell" && result.counterspell) },
      });
    }
    messages.push(message);
  }
  if (saves) messages.push(saves);
  const acid = acidArrowMessage(campaignId, result.acidArrow);
  if (acid) messages.push(acid);
  const hazards = areaHazardMessage(campaignId, result.areaEvents);
  if (hazards) messages.push(hazards);
  const legendary = legendaryAttackMessage(campaignId, result.legendaryAttacks);
  if (legendary) messages.push(legendary);
  if (result.outcome !== "ongoing") {
    messages.push(combatOutcomeMessage(campaignId, result.outcome, result.state));
  }
  inTransaction(() => {
    if (reaction?.updatedCaster) updateCharacter(reaction.updatedCaster);
    if (reaction?.reactionSpellCaster) updateCharacter(reaction.reactionSpellCaster);
    if (effectSave?.spent) updateCharacter(effectSave.spent);
    persistCombat(campaignId, result.state);
    for (const message of messages) insertCombatMessage(message, combat, message !== reactionPrompt);
  });
  publishCombatMessages(campaignId, messages, combat, result.state, result.outcome, true);
}

function areaHazardMessage(campaignId: string, events: MonsterTurnResult["areaEvents"]): ChatMessage | null {
  if (!events?.length) return null;
  return { ...dmMessage(campaignId, events.map(({ summary }) => summary).join(" ")),
    toolEvents: events.map(({ spell, targetId, ...result }) => ({ name: "area_hazard", input: { spell, targetId }, result })),
  };
}

function acidArrowMessage(campaignId: string, effect: MonsterTurnResult["acidArrow"]): ChatMessage | null {
  return effect ? { ...dmMessage(campaignId, describeAcidArrow(effect)),
    toolEvents: [{ name: "acid_arrow_damage", input: { targetId: effect.targetId }, result: effect }] } : null;
}

function conditionSaveMessage(campaignId: string, saves: MonsterTurnResult["conditionSaves"]): ChatMessage | null {
  if (!saves?.length) return null;
  return {
    ...dmMessage(campaignId, saves.map((entry) => entry.targetId.startsWith("monster_")
      ? `${entry.name}: ${conditionSaveName(entry)} ${entry.save.success ? "ends" : "continues"}.`
      : describeConditionSave(entry)).join(" ")),
    toolEvents: saves.map(({ name: _name, save, ...input }) => ({ name: "condition_save", input, result: { save } })),
  };
}

function legendaryAttackMessage(campaignId: string, attacks: MonsterTurnResult["legendaryAttacks"]): ChatMessage | null {
  if (!attacks?.length) return null;
  return {
    ...dmMessage(campaignId, attacks.map(({ log }) => log).join(" ")),
    toolEvents: attacks.map(({ action }) => ({ name: "attack",
      input: { attackerId: action.monsterId, targetId: action.targetId, legendary: true }, result: action })),
  };
}

function heroCombatSave(target: CombatState["combatants"][number], ability: Ability): number {
  const character = getCharacterById(target.id);
  return character ? savingThrowModifier(character, ability, target) : 0;
}

function offerHeroAttackReaction(target: CombatState["combatants"][number]) {
  return heroAttackReaction(target, getCharacterById(target.id));
}
const offerHeroDamageReaction = combatDamageOffer(getCharacterById);
const advanceTableTurn = (campaignId: string, combat: CombatState) => advanceTurn(combat, undefined,
  getCampaignPlay(campaignId).session.difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);

function resumeHeroRays(
  state: CombatState, cast: SpellRays, casterId: string, difficulty: ReturnType<typeof getCampaignPlay>["session"]["difficulty"],
   defended?: Parameters<typeof resolveSpellRays>[7], updatedCaster?: Character,
): MonsterTurnResult {
   const character = updatedCaster ?? getCharacterById(casterId);
  if (!character || (!cast.readied && currentCombatant(state)?.id !== casterId)) return resumeDamageStep(state, undefined);
  const rays = resolveSpellRays(state, character, cast, (target, ability) => target.kind === "monster"
    ? monsterStats(target)?.saves?.[ability] ?? 0 : heroCombatSave(target, ability), undefined, offerHeroAttackReaction, offerHeroDamageReaction, defended);
  const downed = currentCombatant(rays.state)?.hp === 0 && (!cast.readied || (currentCombatant(state)?.hp ?? 0) > 0);
  const result = pendingCombatReaction(rays.state) ? { state: rays.state, outcome: "ongoing" as const, action: null }
    : resumeDamageStep(rays.state, downed ? { kind: "advance" } : undefined, undefined, difficulty, heroCombatSave,
      offerHeroAttackReaction, offerHeroDamageReaction);
  return { ...result, log: [...rays.targets.map(({ summary }) => summary), rays.reactionLog].filter(Boolean).join(" ") || null };
}

function resumeMagicResponse(
  state: CombatState, prompt: MagicReactionPrompt | RetaliationPrompt | { kind: "slow-fall" }, difficulty: ReturnType<typeof getCampaignPlay>["session"]["difficulty"],
): MonsterTurnResult {
  const damage = prompt.kind === "hellish-rebuke" || prompt.kind === "retaliation";
  const continuation = damage ? prompt.continuation : undefined;
  const sourceId = damage ? prompt.attackerId : "";
  let next = state;
  if (damage) {
    if (prompt.remainingTargets?.length) next = offerDamageReactions(state, sourceId, prompt.remainingTargets, getCharacterById, continuation);
    else if (prompt.remainingDamage?.length) next = offerDamageEvents(state,
      prompt.remainingDamage.map((event) => ({ ...event, damage: 1 })), offerHeroDamageReaction, continuation);
  }
  if (pendingCombatReaction(next)) return { state: next, outcome: "ongoing", action: null, log: null };
   if (continuation?.kind === "departure") return resumePlayerDeparture(next, continuation.destination, undefined, difficulty,
     heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction, sourceId,
     continuation.readied && "targetId" in prompt ? { ...continuation.readied, moverId: prompt.targetId } : undefined);
  if (continuation?.kind === "after-legendary-attack") return resumeLegendaryTurn(next, sourceId, undefined, difficulty,
    heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
  if (continuation?.kind === "spell-rays") return resumeHeroRays(next, continuation.cast, sourceId, difficulty);
  return resumeDamageStep(next, continuation, undefined, difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
}

function reactionDexteritySave(target: CombatState["combatants"][number]) {
  return target.kind === "monster" ? monsterStats(target)?.saves?.dex ?? 0 : heroCombatSave(target, "dex");
}

function finishDefensiveReaction(auth: Auth, before: CombatState, combat: CombatState, pending: PendingAttackReaction | ShieldCastPrompt,
  input: CombatReactionInput, response: PendingAttackReaction["kind"] | "pass", updatedCaster?: Character, counter?: {
    input: CombatReactionInput; summary: string; result: NonNullable<MonsterTurnResult["counterspell"]>; updatedCaster?: Character;
  },
) {
  const campaignId = auth.campaign.id;
  const missiles = pending.kind === "magic-missile-shield" ? pending.heroCast : undefined;
  const attack = pending.kind !== "magic-missile-shield" ? pending : undefined;
   const kind = pending.kind === "magic-missile-shield" ? "shield" : pending.kind;
   const interrupted = counter?.result.interrupted ?? false;
   const subtle = input.response === "cast" && input.metamagic === "subtle";
   if (missiles || attack?.heroWeapon || attack?.heroSpell) {
     const applied = applyAttackReaction(combat, response, interrupted, subtle);
     const deflect = response === "deflect-missiles" && (attack?.heroWeapon?.ammunition || attack?.heroWeapon?.deflectableThrow)
       ? getCharacterById(pending.targetId) ?? undefined : undefined;
     if (response === "deflect-missiles" && !deflect) return { ok: false as const, error: "There is no eligible projectile to deflect." };
    const readied = attack?.heroSpell?.readied || missiles?.readied;
    if (!applied || (!attack?.heroWeapon?.readied && !readied && currentCombatant(combat)?.id !== applied.attacker.id)) {
      return { ok: false as const, error: "That reaction cannot be resolved." };
    }
    const finished = inTransaction(() => {
      const party = getCharacters(campaignId).map((hero) => hero.id === counter?.updatedCaster?.id ? counter.updatedCaster : hero);
      const context = createToolContext(auth.campaign, getPlayers(campaignId), party, auth.player,
        applied.attacker.id, undefined, undefined, applied.state);
      const tools = buildTools(context, undefined, false, {
        weaponAttack: attack?.heroWeapon,
        spellAttack: attack?.heroSpell,
        releasedSpell: readied,
         defendedAttack: attack && { attack: attack.attack, uncannyDodge: response === "uncanny-dodge", deflect },
        missileCast: missiles && { ...missiles, declined: [...missiles.declined, pending.targetId] },
      });
      const spell = attack?.heroSpell;
      const result = missiles ? tools.cast_spell.resolve({
        spell: missiles.wish ? "wish" : "magic_missile", wishDuplicate: missiles.wish ? "magic_missile" : undefined,
         slotLevel: missiles.wish || pending.kind !== "magic-missile-shield" ? undefined : pending.slotLevel,
         targetIds: missiles.targetIds, metamagic: missiles.metamagic,
      }) : spell ? tools.cast_spell.resolve({
        spell: spell.wish ? "wish" : spell.key, wishDuplicate: spell.wish ? spell.key : undefined,
          slotLevel: spell.wish || spell.slotLevel === 0 ? undefined : spell.slotLevel, targetId: applied.target.id,
          metamagic: spell.metamagic, familiarId: spell.familiarId,
      }) : tools.attack.resolve({ attackerId: applied.attacker.id, targetId: applied.target.id });
      if (!result.ok) return result;
      let state = offerQueuedReady(context.combat!);
      if (state !== context.combat) saveCombat(campaignId, state);
      const outcome = pendingCombatReaction(state) ? "ongoing" : combatOutcome(state);
       const counterCaster = context.party.find(({ id }) => id === counter?.updatedCaster?.id);
       for (const caster of [updatedCaster, counterCaster]) {
         if (!caster) continue;
         const current = getCharacterById(caster.id)!;
         const supplies = subtle && caster === updatedCaster ? {
           ...characterSupplies(current), revision: characterSupplies(current).revision + 1,
           sorceryPointsSpent: caster.supplies?.sorceryPointsSpent,
         } : current.supplies;
         updateCharacter({ ...current, slotsUsed: caster.slotsUsed, supplies });
      }
      const message: ChatMessage = { ...dmMessage(campaignId, [counter?.summary, applied.log, result.summary].filter(Boolean).join(" ")),
        toolEvents: [{ name: spell || missiles ? "cast_spell" : "attack", input: { attackerId: applied.attacker.id, targetId: applied.target.id },
          result: { ...result, ...(attack && { attackAlreadyRolled: true }) } },
          { name: `${kind.replaceAll("-", "_")}_reaction`, input, result: { response, ...(counter && { interrupted }) } }] };
      if (counter) message.toolEvents.push({ name: "counterspell_reaction", input: counter.input, result: counter.result });
      const messages = [message];
      if (outcome !== "ongoing") {
        state = { ...state, active: false };
        persistCombat(campaignId, state);
        messages.push(combatOutcomeMessage(campaignId, outcome, state));
      }
      for (const entry of messages) insertCombatMessage(entry, before, entry !== message || (!state.turn?.pendingAttack && !pendingCombatReaction(state)));
      return { ok: true as const, messages, state, outcome };
    });
    if (!finished.ok) return finished;
    publishCombatMessages(campaignId, finished.messages, before, finished.state, finished.outcome);
    return { ok: true as const };
  }
  const difficulty = getCampaignPlay(campaignId).session.difficulty;
  const applied = attack?.heroRays ? applyAttackReaction(combat, response, interrupted) : undefined;
  const result = attack?.heroRays ? applied && resumeHeroRays(applied.state, attack.heroRays, applied.attacker.id, difficulty,
    { attack: attack.attack, uncannyDodge: response === "uncanny-dodge" })
    : resolveAttackReaction(combat, response, undefined, difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction,
       interrupted, response === "deflect-missiles" ? getCharacterById(pending.targetId) ?? undefined : undefined, subtle);
  if (!result) return { ok: false as const, error: "That reaction cannot be resolved." };
  persistMonsterTurn(campaignId, before, { ...result, log: [counter?.summary, applied?.log, result.log].filter(Boolean).join(" "),
    ...(counter && { counterspell: counter.result }) }, counter
    ? { input: counter.input, kind: "counterspell", updatedCaster: counter.updatedCaster, reactionSpellCaster: updatedCaster }
    : { input, kind, updatedCaster });
  return { ok: true as const };
}

function offerHeroCounterspell(target: CombatState["combatants"][number]) {
  if (target.antimagicSuppressed) return false;
  const character = getCharacterById(target.id);
  return Boolean(character?.playerId && counterspellSlots(character).length);
}

function hasReadyContinuation(combat: CombatState | null | undefined) {
  return Boolean(combat?.turn?.readyDeparture) || combat?.turn?.legendaryReadyResumeIndex !== undefined;
}

function resolveAutomaticTurn(campaignId: string, combat: CombatState) {
  if (combat.turn?.readyDeparture) {
    const { destination } = combat.turn.readyDeparture;
    const resumed = { ...combat, turn: { ...combat.turn, readyDeparture: undefined } };
    return resumePlayerDeparture(resumed, destination, undefined, getCampaignPlay(campaignId).session.difficulty,
      heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
  }
  if (combat.turn?.legendaryReadyResumeIndex !== undefined) {
    const resumed = advanceTableTurn(campaignId, combat);
    return { ...resumed, action: null, log: resumed.reactionLog ?? null };
  }
  const difficulty = getCampaignPlay(campaignId).session.difficulty;
  const skipped = resolveSurprisedTurn(combat, undefined, difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
  if (skipped) return skipped;
  return resolveMonsterTurn(combat, undefined, offerHeroAttackReaction, difficulty, (hero) => {
    const character = getCharacterById(hero.id);
    if (!character?.playerId) return false;
     const weapon = characterWeapon(character, hero, false, false, false, false, undefined, Boolean(mountedSteed(combat, hero)));
     return !weapon.range && (!weapon.twoHanded || (!character.supplies?.equipment?.shield &&
       !combat.combatants.some(({ grapple }) => grapple?.sourceId === hero.id)));
  }, heroCombatSave, offerHeroCounterspell, offerHeroDamageReaction, holder => Boolean(getCharacterById(holder.id)?.playerId));
}

/**
 * Resolve enemy and surprised turns until a player can act or react.
 */
async function runAutomaticTurns(campaignId: string, previousTurn?: string | null, opening?: ChatMessage): Promise<void> {
  const initial = getCombat(campaignId);
  const actor = initial && currentCombatant(initial);
  const handoff = initial?.active && previousTurn !== undefined && combatTurn(initial).id !== previousTurn;
  if (!opening && !pendingCombatAftermath.has(campaignId) && !handoff && !initial?.turn?.readyQueue &&
    !hasReadyContinuation(initial) &&
    actor?.kind !== "monster" && !actor?.surprised) return;

  const ownsTurn = !resolving.has(campaignId);
  resolving.add(campaignId);
  broadcastTurn(campaignId);
  const roster = initial?.combatants ?? [];
  // A full monster turn may involve recharge, reactions, and as many as seven separate attacks.
  const extraHeads = roster.reduce((sum, actor) => sum + Math.max(0, (actor.hydra?.heads ?? 0) - 7), 0);
  const limit = 10 * MAX_ENCOUNTER_MONSTERS + roster.length + extraHeads;
  try {
    if (opening) {
      const playback = publishCombatAnnouncement(opening);
      if (playback) await playback;
    }
    const preceding = combatNarrationQueues.get(campaignId);
    if (preceding && (handoff || !initial?.active || pendingCombatReaction(initial))) await preceding.done;

    for (let step = 0; step < limit; step += 1) {
      let combat = getCombat(campaignId);
      if (!combat?.active || pendingCombatReaction(combat)) return;
      if (pendingCombatTravel(combat).length) return;
      const queued = offerQueuedReady(combat);
      if (queued !== combat) {
        saveCombat(campaignId, queued);
        broadcastState(campaignId);
        if (pendingCombatReaction(queued)) return;
        combat = queued;
      }
      const current = currentCombatant(combat);
      if (!current) return;
      const turnId = combatTurn(combat).id;
      if (previousTurn !== undefined && turnId !== previousTurn) {
        const text = current.kind === "pc" ? `${current.name}, it’s your turn.` : `${current.name} takes its turn.`;
        const announcement = dmMessage(campaignId, text, current.kind === "pc" ? storyNarration(text) : []);
        announcement.combatTurn = { id: turnId, actor: current.name, round: combat.round, announcement: true };
        insertMessage(announcement);
        const playback = publishCombatAnnouncement(announcement);
        if (playback) await playback;
      }
      if (current.kind !== "monster" && !current.surprised && !hasReadyContinuation(combat)) return;
      if (current.kind === "pc" && current.surprised && !hasReadyContinuation(combat)) {
        const character = getCharacterById(current.id);
        if (character?.playerId && canRageThroughSurprise(combat, current, character)) return;
      }

      const result = resolveAutomaticTurn(campaignId, combat);
      if (!result) return;
      persistMonsterTurn(campaignId, combat, result);
      previousTurn = turnId;

      // Finish uninterrupted multiattacks before yielding to narration. Each
      // roll is saved immediately, and an interactive reaction still stops play.
      if (result.outcome !== "ongoing" || pendingCombatReaction(result.state) || combatTurn(result.state).id !== turnId) {
        broadcastState(campaignId);
        const narration = combatNarrationQueues.get(campaignId);
        if (narration) await narration.done;
      }
    }
  } catch (error) {
    app.log.error(error, "Could not resolve combat turns");
    broadcast(campaignId, { type: "error", message: errorMessage(error) });
  } finally {
    const narration = combatNarrationQueues.get(campaignId);
    if (narration) await narration.done;
    if (ownsTurn) releaseTurn(campaignId);
  }
}

function publishCombatAnnouncement(message: ChatMessage): Promise<void> | undefined {
  const { campaignId } = message;
  const playback = waitForNarration(message, getCampaignPlay(campaignId));
  if (playback) broadcastTurn(campaignId);
  broadcastMessage(message);
  return playback;
}

function removeCombatantById(
  campaignId: string,
  combatantId: string,
): void {
  const combat = getCombat(campaignId);
  if (!combat?.active) return;
  if (combat.travel?.some(({ characterId }) => characterId === combatantId)) {
    const travel = combat.travel.filter(({ characterId }) => characterId !== combatantId);
    const next = { ...combat, travel: travel.length ? travel : undefined };
    persistCombat(campaignId, next);
    broadcastState(campaignId);
    if (pendingCombatTravel(combat).length && !pendingCombatTravel(next).length) void runAutomaticTurns(campaignId, null);
    broadcastTurn(campaignId);
    return;
  }
  const result = removeCombatant(combat, combatantId);
  if (!result.removed) return;
  persistCombat(campaignId, result.state);
  broadcastState(campaignId);
  if (hasReadyContinuation(result.state)) void runAutomaticTurns(campaignId, combatTurn(combat).id);
  broadcastTurn(campaignId);
}

function disconnectPlayer(campaignId: string, playerId: string): void {
  const set = connections.get(campaignId);
  if (set) {
    for (const client of [...set]) {
      if (client.playerId !== playerId) continue;
      set.delete(client);
      try {
        client.response.end();
      } catch {
        // The connection is already gone.
      }
    }
    if (set.size === 0) connections.delete(campaignId);
  }
  broadcast(campaignId, {
    type: "presence",
    onlinePlayerIds: onlinePlayerIds(campaignId),
  });
}

/* ------------------------------------------------------------------ */
/* The DM turn chain                                                   */
/* ------------------------------------------------------------------ */

// Speculative clips have no message ID and are never a narration source.
const pendingVoiceWarmup = new Map<string,()=>void>();
const narrationDrafts = new Map<string, {
  messageId: string;
  parts: string[];
  clip?: ActiveNarrationClip;
}>();
const narrationPrefetchParts = 4;

type SecretAction = { message: ChatMessage; plannedCheck?: SkillCheckRound["actions"][number]["plannedCheck"] };

async function resolveSecretAction(campaign: Campaign, play: CampaignPlay, players: Player[], party: Character[], { message: action, plannedCheck }: SecretAction) {
  const actor = players.find(({ id }) => id === action.authorId);
  if (!actor) return;
  let text: string;
  let toolEvents: ChatMessage["toolEvents"] = [];
  try {
    const context = createToolContext(campaign, players, party, actor, actor.characterId, play.session.difficulty);
    const { ability_check, saving_throw, roll_dice } = buildTools(context);
    ({ text, toolEvents } = await measureGeneration(campaign.id,action.id,"private",runDmTurn,{
      history: [
        ...getMessages(campaign.id).filter(({ id, privateTo, toolEvents }) => id !== action.id &&
          (!privateTo || privateTo.includes(actor.id)) &&
          !toolEvents.some(({ name }) => name === "message_spell" || name === "message_spell_reply")),
        action,
      ],
      plan: play.plan,
      progress: playView(play, actor.id, actor.role).progress,
      scene: play.session.partyScenes?.find(({ playerIds }) => playerIds.includes(actor.id)),
      characterKnowledge: play.characterKnowledge?.filter(({ characterIds }) =>
        actor.characterId && characterIds.includes(actor.characterId)),
      storyDetail: play.session.storyDetail,
      storyLanguage: play.session.storyLanguage,
      disruptiveActions: play.session.disruptiveActions,
      context,
      tools: { ability_check, saving_throw, roll_dice },
      instruction: [
        "Resolve only this player's secret intent in a private reply. Use the plannedCheck if present (null means no skill roll), unless the situation has materially changed. Otherwise, call for a check only if the intent is possible, uncertain, and has meaningful stakes. Secrecy alone does not require a roll or guarantee success.",
        "Describe what this character perceives. If the action would affect another character or change shared game state, explain what needs host adjudication without applying it.",
        JSON.stringify({ intent: action.content, plannedCheck }),
      ].join("\n"),
      decisionScope: "individual",
      onEvent: () => {},
    }));
  } catch (error) {
    app.log.error(error);
    text = "The Dungeon Master couldn't resolve this secret action. Ask the host to adjudicate it.";
  }
  const message = { ...dmMessage(campaign.id, text), privateTo: [actor.id], toolEvents };
  insertMessage(message);
  broadcastMessage(message);
}

// Never re-execute a mechanical operation to recover narration. The saved message ID is the delivery receipt.
function recoverStoryTurn(campaignId: string) {
  const turn = pendingStoryTurn(campaignId);
  if (!turn) return;
  const delivered = getMessage(campaignId, turn.id);
  const play = delivered ? getCampaignPlay(campaignId) : turn.play ?? getCampaignPlay(campaignId);
  if (!delivered || turn.next && !play.session.decision)
    logPlay(campaignId,turn.id,"recovery",{delivered:!!delivered,validated:turn.phase==="validated"});
  if (turn.next && play.session.status === "active" && !campaignConclusion(play) && !getCombat(campaignId)?.active &&
      !play.session.decision && openDecision(play, turn.next.input, getPlayers(campaignId), turn.next.automatic)) {
    const { purpose, focus, situation } = turn.next;
    Object.assign(play.session.decision!, { purpose, focus, situation });
    if (delivered) commitPlayUpdate(campaignId, play, []);
  }
  if (delivered) return clearStoryTurn(campaignId);
  let message = turn.message;
  if (!message) {
    const lines = ["The scene pauses here. Recorded actions and rolls still stand."];
    if (turn.round) {
      const heroes = getCharacters(campaignId);
      const view = viewpoint(play.plan, campaignProgress(play).currentAreaId, heroes, play.session.partyScenes?.[0]);
      trackActions(play.narrative ??= emptyMemory(), view.location, turn.round, undefined, undefined, true, false, turn.privateTo);
      for (const roll of turn.round.results) {
        const hero = heroes.find(h => h.playerId === roll.playerId);
        const label = roll.tool ?? (roll.skill && SKILL_LABELS[roll.skill]);
        if (hero && label && roll.success !== undefined) lines.push(`${hero.name} ${roll.success ? "succeeded" : "failed"} at ${label}.`);
      }
      const pending = turn.round.actions.find(a => a.plannedCheck && !turn.round!.results.some(r => r.playerId === a.playerId) &&
        !play.narrative?.actions?.some(entry => entry.actionId === a.actionId && !openAction(entry)) &&
        heroes.some(h => h.playerId === a.playerId && h.hp > 0));
      const hero = heroes.find(h => h.playerId === pending?.playerId);
      if (pending?.plannedCheck && hero && !play.session.decision && !getCombat(campaignId)?.active &&
          openDecision(play, { playerId: pending.playerId, question: pending.plannedCheck.reason, suggestions: [] }, getPlayers(campaignId))) {
        play.session.decision!.skillCheck = { round: turn.round, check: pending.plannedCheck, characterId: hero.id };
      }
    }
    if (turn.operations.length) lines.push("The recorded effects are in the action log.");
    const text = lines.join(" ");
    message = { ...dmMessage(campaignId, text, storyNarration(text)), id: turn.id, privateTo: turn.privateTo,
      toolEvents: turn.operations };
  }
  commitPlayUpdate(campaignId, play, turn.handoff ? [message, turn.handoff] : message);
  if (turn.next) clearStoryTurn(campaignId);
}

/** Resolve the submitted actions, then run automatic turns up to the next player decision. */
async function runTurnChain(
  campaignId: string,
  request: string | CombatEnd | null,
  initiatorId: string | null = null,
  decisionScope?: "individual" | "party",
  secretActions: SecretAction[] = [],
  scene?: string,
  answeredDecision?: PlayerDecision,
  skillRound?: SkillCheckRound,
  partyResponses?: PartyDecisionResponse[],
  followers = skillRound?.followers,
  hostCommand?: string,
): Promise<void> {
  if (resolving.has(campaignId)) return;
  const aftermath = typeof request === "object" ? request?.outcome : undefined;
  const invitation=answeredDecision?.rotation;
  const fighters=invitation?.battle ? new Set([answeredDecision!.partyPlayerIds[0],
    ...invitation.choices.filter(c=>c.leaderId!==null).map(c=>c.playerId)]) : undefined;
  const started=performance.now();
  const messageId = pendingStoryTurn(campaignId)?.id ?? newId();
  logPlay(campaignId,messageId,"start",{version:1,actions:skillRound?.actions.length,rolls:skillRound?.results.length,split:!!scene,aftermath:!!aftermath});
  const initialInstruction = typeof request === "string" ? request : request ? [
    "Combat just ended. Pick up in the same scene from the recorded outcome and final combat actions.",
    "In a short scene, show what actually stopped the fight and what lingers a moment later. Use a concrete sensory detail from the setting, then show an immediate consequence for the people, place, or objective. If the record doesn't say why fighting stopped, describe the pause without inventing a surrender, escape, or death.",
    "Respect who is still present, who withdrew, and who is dying, stable, or dead. Acknowledge a meaningful loss or someone still in danger when relevant, without repeating the blow or deciding how heroes react. Do not replay the fight, resolve new player actions, or start another encounter.",
    `Recorded end of combat: ${JSON.stringify(request)}.`,
    "If this outcome settles the campaign's objective, follow the final checkpoint instructions instead of asking another question. If the goal is still open, show what remains at stake and use ask_player for the next meaningful choice, unless a scene handoff is due. If no hero in the scene can act, frame choices around the situation or what happens when play next resumes, without having a downed hero take an action.",
  ].join("\n") : null;
  resolving.add(campaignId);
  broadcastTurn(campaignId);
  broadcastState(campaignId);

  let openingCombat: string | undefined;
  try {
    const combatNarration = combatNarrationQueues.get(campaignId);
    if (combatNarration) await combatNarration.done;
    const campaign = getCampaign(campaignId);
    if (!campaign) return;

    const players = getPlayers(campaignId);
    const party = getCharacters(campaignId);
    const play = getCampaignPlay(campaignId);
    bindCustody(play.narrative,party);
    for (const action of secretActions) await resolveSecretAction(campaign, play, players, party, action);
    const dm = players.find((player) => player.role === "dm");
    const initiator = initiatorId
      ? (players.find((player) => player.id === initiatorId) ?? null)
      : null;
    const actor = initiator ?? dm ?? players[0];
    if (!actor) {
      broadcast(campaignId, { type: "error", message: "No host is available." });
      return;
    }

    const before = getCombat(campaignId);
    const beforeCurrent = before?.active
      ? (before.combatants[before.turnIndex] ?? null)
      : null;
    const actingCharacterId =
      beforeCurrent?.kind === "pc" ? beforeCurrent.id : actor.characterId;

    let toolVictory = false;
    const context = createToolContext(
      campaign,
      players,
      party,
      actor,
      actingCharacterId,
      play.session.difficulty,
      (state) => {
        toolVictory = true;
        const message = combatOutcomeMessage(campaignId, "victory", state);
        inTransaction(() => {
          persistCombat(campaignId, { ...state, active: false });
          insertCombatMessage(message, state);
        });
        broadcast(campaignId, { type: "message", message });
      },
    );
    let stagedDecision: RequestDecisionInput | undefined;
    let storyUpdate: StoryUpdate | undefined;
    let stagedSkillCheck: PlayerDecision["skillCheck"];

    let stagedScenes: PartyScenes | undefined;
    const currentScene = play.session.partyScenes?.[0];
    const tableSeats=rosterIds(players);
    const restricted = currentScene && tableSeats.some((id) => !currentScene.playerIds.includes(id)) ? currentScene.playerIds : undefined;
    // Location determines who can act. The narrator speaks to the table.
    // Never widen a secret action or an unfinished draft.
    const publicStory=!secretActions.length;
    const shareScene = !!(restricted && play.session.shareSceneNarration && sharesNarration(play.session) && !secretActions.length);
    const journal: PendingStoryTurn = { id: messageId, privateTo: restricted, round: skillRound,
      direction: initialInstruction ?? undefined, operations: [], phase: "submitted" };
    if (initialInstruction) saveStoryTurn(campaignId, journal);
    const autoIllustrate = !restricted && env.sceneImageAutoGenerate && sceneImagesConfigured();
    const illustrateScene = (description: string) => sceneImages.illustrateDraft(campaignId, messageId, description);
    let draftText = "";
    const publishEvent = (event: DmEvent, completeOpening = false) => {
      if (event.type === "tool-call" && event.name === "start_combat") return;
      if (event.type === "tool-result" && event.name === "start_combat" && !before?.active &&
        event.result && typeof event.result === "object" && "ok" in event.result && event.result.ok) {
        openingCombat = "leadIn" in event.result && typeof event.result.leadIn === "string"
          ? event.result.leadIn : encounterOpeningLine();
      }
      // Save and publish the opening story before revealing the encounter or
      // letting the first enemy act. Its initiative record is in the saved message.
      if (openingCombat && (event.type === "state" || (event.type === "tool-result" && event.name === "start_combat"))) return;
      // Tools have finished saving their results; publish those changes while
      // the DM is still streaming the rest of the turn.
      if (event.type === "tool-result" && !openingCombat) broadcastState(campaignId);
      if (restricted) {
        broadcast(campaignId, ({ role, playerId }) => canReadMessage(playerId, role, restricted) ? event : null);
        if (event.type === "text") draftText += event.value;
        return;
      }
      broadcast(campaignId, event.type === "text" ? { ...event, publicTable: true } : event);
      if (event.type !== "text") return;
      draftText += event.value;
      const draft = narrationDrafts.get(campaignId);
      if (draft && draft.parts.length >= narrationPrefetchParts) return;
      if (!completeOpening && !event.value.includes("\n") && (draft || draftText.length < 48 || !/\p{Lu}/u.test(event.value))) return;
      const parts = draftNarration(completeOpening ? `${draftText}\n` : draftText).slice(0, narrationPrefetchParts);
      const previousCount = draft?.parts.length ?? 0;
      if (parts.length <= previousCount) return;
      narrationDrafts.set(campaignId, { ...draft, messageId, parts });
      const names = narrationNames(play.plan);
      for (let part = previousCount; part < parts.length; part++) {
        broadcast(campaignId, { type: "narration-draft", messageId, part, text: parts[part], ...names(parts.slice(0, part + 1)) });
      }
    };
    let characterKnowledge = play.characterKnowledge;
    const recordCharacterKnowledge = (fact: string, characterIds: string[]) => {
      const informedHeroes = party.filter(h=>h.playerId && (publicStory ? tableSeats.includes(h.playerId) : characterIds.includes(h.id)));
      const recorded = characterKnowledge?.find((entry) => entry.fact.toLowerCase() === fact.toLowerCase());
      const knownBy = [...new Set([...(recorded?.characterIds ?? []), ...informedHeroes.map(({ id }) => id)])];
      characterKnowledge = [
        { fact, characterIds: knownBy },
        ...(characterKnowledge ?? []).filter((entry) => entry !== recorded),
      ];
      return knownBy;
    };
    const progress = campaignProgress(play);
    const view = viewpoint(play.plan, progress.currentAreaId, party, currentScene);
    const climax = play.plan?.length === "one-off" && play.plan.mainStory.climax
      ? play.plan.encounters[play.plan.mainStory.climax.encounterIndex] : undefined;
    const conclusion = campaignConclusion(play, progress);
    const requiredBattle = play.plan?.length === "one-off" && !!play.plan.mainStory.climax?.requiredBattle;
    const battleWon = requiredBattle && climaxResolved(campaignId,play);
    const storyStages = play.plan ? campaignStoryStages(play.plan, progress) : undefined;
    const localSeats = !followers?.length || stationaryOpening(play.plan,view.areaId,skillRound);
    const splitPlan = !env.mock && !currentScene && !before?.active && !aftermath && !conclusion && !battleWon &&
      !secretActions.length && skillRound && (answeredDecision ? !answeredDecision.targeted : skillRound.results.length>0)
      ? inspectionSplit(play,party,rosterIds(players),skillRound) : undefined;
    const split=splitPlan?.scenes ? splitPlan : undefined;
    const sceneRound=!env.mock && currentScene && scene===currentScene.location && !before?.active && !aftermath &&
      !conclusion && !battleWon && !secretActions.length && !answeredDecision?.targeted ? skillRound : undefined;
    const study=sceneRound && sceneStudy(play,party,sceneRound);
    const investigation=study?.input ? study : sceneRound && answeredDecision
      ? sceneInvestigation(play,party,sceneRound) : undefined;
    const adjudication = storyAdjudication({
      plan: play.plan, progress, memory: play.narrative, view, party, round: skillRound, stages: storyStages ?? [],
      victory: !restricted && (!requiredBattle || battleWon),
      allowInspection: !currentScene && !restricted && !battleWon && localSeats,
      preparedInspection: split ? (entry,intent,id,operation)=>!operation && split.inspections.includes(entry.action) &&
        skillRound?.actions[entry.action]?.text===intent && skillRound.actions[entry.action].playerId===id &&
        entry.status===split.story.outcomes[entry.action].status && entry.quote===split.story.outcomes[entry.action].quote : investigation?.proof,
    });
    const {actors: actingNames, resolved: resolvedPuzzles, alreadyDone} = adjudication;
    const progression=play.plan && storyProgression(play.plan,play.narrative,new Set(resolvedPuzzles),view.areaId,battleWon);
    const situation = JSON.stringify([view.location, storyStages, play.narrative?.world?.map(({ version }) => version),
      play.narrative?.mechanisms?.map(({ index, completedSteps, outcome }) => [index, completedSteps, outcome])]).slice(0, 512);
    const hold = !env.mock && !conclusion && (!!skillRound || !!storyStages?.length);
    const mayCombine = hold && skillRound?.party && !secretActions.length &&
      sharedFindings(skillRound.actions,skillRound.results).length > 0;
    let released = "";
    let warmingFirstLine = false;
    let warmedLine: string | undefined;
    // A local render has no source ID. Playback still requires a validated
    // line with exactly the same pronunciation and voice.
    const warmFirstLine = (complete:boolean,prediction?:string) => {
      if (!hold || (restricted || currentScene) && !shareScene || warmingFirstLine || released || secretActions.length ||
          !prediction && (!draftText || draftText.length > 800 || !complete && !/[.!?]["”’']?\s/.test(draftText))) return;
      const listener = [...connections.get(campaignId) ?? []].find(c =>
        c.warmVoice && c.warmVoice.until > Date.now() && (!sharesNarration(play.session) || c.role === "dm"));
      if (!listener?.warmVoice) return;
      const line = prediction ?? draftNarration(complete ? `${draftText}\n` : draftText)[0];
      if (!line || line.length > 200) return;
      const render = renderNarration(spokenNames(line,play.plan,play.narrative?.pronunciations),
        listener.warmVoice.voice,{prefetch:true,idleOnly:true});
      warmingFirstLine = !!render;
      if (render) warmedLine=line;
      void render?.catch(() => {});
    };
    const established = play.narrative?.scenes.find((s) => s.location === view.location &&
      tableSeats.length && tableSeats.every((id) => s.witnesses.includes(id)));
    const atmosphere = !established && !restricted && !before?.active && !aftermath && !skillRound?.results.length
      ? play.plan?.areas.find(({ id }) => id === view.areaId)?.atmosphere?.match(/^[^.!?\n]+[.!?]/)?.[0] : undefined;
    let rejectedEnding = false;
    let heldCue: string | undefined;
    const releaseThrough = (end: number) => {
      if (restricted || mayCombine || !hold || end <= released.length || !draftText.startsWith(released)) return;
      const full = draftText;
      const delta = full.slice(released.length, end);
      draftText = released;
      publishEvent({ type: "text", value: delta }, true);
      released = full.slice(0, end);
      draftText = full;
    };
    const onEvent = (event: DmEvent) => {
      if (event.type === "tool-call") journal.operations.push({ name: event.name, input: event.input, result: null });
      if (event.type === "tool-result") {
        const operation = journal.operations.find(o => o.name === event.name && o.result === null);
        if (operation) operation.result = event.result;
        else journal.operations.push({ name: event.name, input: {}, result: event.result });
        journal.phase = "executed";
        saveStoryTurn(campaignId, journal);
      }
      if (hold && event.type === "text") {
        draftText += event.value;
        // Release only a contiguous prefix of public observations. Never skip over new prose.
        warmFirstLine(false);
        if (!restricted) {
          const prior = released.length;
          let end = prior;
          for (const part of draftText.slice(prior).matchAll(/\s*[^.!?\n]+[.!?](?=\s)/g)) {
            const sentence = part[0].trim();
            if (part.index !== end - prior || unverifiedEnding(sentence) || superseded(play.narrative, sentence) ||
                !(sentence === atmosphere || established?.facts.includes(sentence))) break;
            end += part[0].length;
          }
          releaseThrough(end);
        }
      }
      else publishEvent(event);
    };
    const recordOutcomes = skillRound ? (entries: NonNullable<StoryUpdate["outcomes"]>) => {
      const merged = mergeOutcomes(storyUpdate?.outcomes, entries);
      const note = {outcomes:merged,puzzle:move && {...move}};
      const {error} = adjudication.assess(draftText, note);
      if (!error) storyUpdate = { ...storyUpdate, outcomes: merged, puzzle:note.puzzle ?? storyUpdate?.puzzle };
      return error;
    } : undefined;
    let updatedProgress: CampaignProgress | undefined;
    const earned = () => achieved(play.plan, view, skillRound, storyUpdate?.outcomes, hostCommand, !requiredBattle || battleWon,actingNames,progress.revision,play.narrative);
    const recordStoryCheckpoint = storyStages?.some((stage) => stage !== "resolved")
      ? (index: number, stage: StoryStage, questStatus: FinalQuestStatus, route?: number, evidence?: string,
          validatedMemory?:typeof play.narrative) => {
          const previous = storyStages[index];
          if (previous === undefined) return { ok: false as const, error: "Choose an existing act from the plan." };
          if (previous && STORY_STAGE_PERCENT[previous] >= STORY_STAGE_PERCENT[stage]) {
            return { ok: false as const, error: "This act is already at or beyond that stage." };
          }
          const current = updatedProgress ?? progress;
          const finalResolution = stage === "resolved" && index === storyStages.length - 1;
          if (finalResolution) rejectedEnding = true;
          const startingQuest = current.quests[0];
          if (questStatus && !finalResolution) {
            return { ok: false as const, error: "Only resolving the final act can close the starting quest." };
          }
          if (finalResolution && startingQuest?.status === "active" && !questStatus) {
            return { ok: false as const, error: "Say whether the starting quest was completed or failed in the narrated ending." };
          }
          const endingStatus = startingQuest?.status === "active" ? questStatus : startingQuest?.status;
          if (finalResolution) {
            if (restricted) return { ok: false as const, error: "Reunite the party before narrating a public ending." };
            const snapshot = getCampaignPlay(campaignId);
            if (validatedMemory) snapshot.narrative=validatedMemory;
            const condition = earned();
            if (condition) (snapshot.narrative ??= emptyMemory()).finale = condition;
            const error = endingError(snapshot, current, storyStages, endingStatus, route, evidence,
              !!battleWon || (toolVictory && wonStoryClimax(campaignId)), { host: hostCommand, staged:skillRound,outcomes:storyUpdate?.outcomes,
                defeat: typeof request === "object" && !!request?.finalDefeat });
            if (error) return { ok: false as const, error };
          }
          if (finalResolution && skillRound && (adjudication.missing(draftText, storyUpdate).length ||
              skillRound.actions.some((a, i) => a.plannedCheck && !skillRound.results.some((r) => r.playerId === a.playerId) &&
                !storyUpdate?.outcomes?.some((o) => o.action === i && o.status === "blocked")))) {
            return { ok: false as const, error: "Resolve all submitted actions and outstanding rolls before the ending." };
          }
          if (finalResolution) rejectedEnding = false;
          updatedProgress = {
            ...current,
            revision: current.revision + 1,
            storyCheckpoints: [...(current.storyCheckpoints ?? []).filter((entry) => entry.index !== index),
              { index, stage, ...(finalResolution && { route, evidence, partial: questStatus === "partial" }) }],
            quests: questStatus && startingQuest?.status === "active"
              ? [{ ...startingQuest, status: questStatus === "partial" ? "failed" as const : questStatus }, ...current.quests.slice(1)]
              : current.quests,
          };
          storyStages[index] = stage;
          return { ok: true as const };
        }
      : undefined;
    const recordQuestUpdate = progress.quests.some(({ status }) => status === "active")
      ? (questId: string, update: QuestUpdate) => {
          if (!publicStory) return { ok: false as const, error: "Only public discoveries belong in the party journal." };
          const result = addQuestUpdate(updatedProgress ?? progress, questId, update);
          if (!result.ok) return result;
          updatedProgress = result.progress;
          return { ok: true as const };
        }
      : undefined;
    const sceneHistory = (group?: PartyScenes[number], memory = play.narrative) => getStoryPage(campaignId,
      group ? { id: group.playerIds[0], role: "player" } : null, STORY_PAGE_SIZE).messages.filter((message) =>
        !message.privateTo || (message.role === "assistant" && message.combatTurn &&
          group?.playerIds.every(id => message.privateTo!.includes(id))) ||
        (message.role === "assistant" && message.narration?.length &&
        group?.playerIds.every((id) => message.privateTo!.includes(id)) &&
        memory?.scenes.some((s) => s.location === group.location && group.playerIds.every((id) => s.witnesses.includes(id)) &&
          s.recent.includes(message.narration!.at(-1)!.slice(0, 400).trimEnd()))));
    const history = sceneHistory(currentScene);
    const turn = {
      onPredictedLine: (line:string) => {
        if (!hold || restricted || currentScene || secretActions.length) return;
        const warm = () => { if (!draftText) warmFirstLine(true,line); };
        pendingVoiceWarmup.set(campaignId,warm);
        warm();
      },
      onProseEnd: () => {
        warmFirstLine(true);
        // While the DM validates the turn, use the same local voice to
        // prepare a short continuation. No draft audio is published here.
        if (!warmedLine || released || !draftText || secretActions.length || restricted && !shareScene) return;
        const voice=[...connections.get(campaignId) ?? []].find(c=>c.role==="dm" &&
          c.warmVoice && c.warmVoice.until>Date.now())?.warmVoice?.voice;
        if (!voice) return;
        const parts=storyNarration(draftText);
        if (parts[0]!==warmedLine) return;
        for (const part of parts.slice(1,3)) {
          if (part.length>200) break;
          void renderNarration(spokenNames(part,play.plan,play.narrative?.pronunciations),voice,{prefetch:true})?.catch(()=>{});
        }
      },
      resetDraft: () => {
        if (!hold || released || storyUpdate || updatedProgress || stagedScenes || stagedSkillCheck || stagedDecision || journal.operations.length) return false;
        logPlay(campaignId,messageId,"reset");
        draftText = "";
        warmingFirstLine = false;
        warmedLine = undefined;
        heldCue = undefined;
        return true;
      },
      onRejectedEnding: () => { rejectedEnding = true; },
      history,
      earlierStory: history.slice(-40).some(({ combatTurn }) => combatTurn)
        ? getPublicStoryBeats(campaignId, restricted) : undefined,
      siteRecall:siteRecall(play,view.areaId),
      plan: play.plan,
      memory: play.narrative,
      battleWon: requiredBattle ? battleWon : undefined,
      activePlayMs: activePlayMs(play),
      progress: { ...playView(play, actor.id, actor.role).progress,
        ...(individual(play) && currentScene && {currentAreaId:view.areaId??null}),
        demiplanes: progress.demiplanes, storyStages },
      conclusion,
      storyDetail: play.session.storyDetail,
      storyLanguage: play.session.storyLanguage,
      disruptiveActions: play.session.disruptiveActions,
      scene: currentScene,
      characterKnowledge,
      context,
      onEvent,
      ...(autoIllustrate && { onScene: (description: string) => {
        if (hold) heldCue ??= description;
        else illustrateScene(description);
      } }),
    };
    const skillActions = skillRound?.actions.flatMap((action) => {
      const player = players.find(({ id }) => id === action.playerId);
      return player?.characterId ? [{ ...action, characterId: player.characterId, name: player.name }] : [];
    });
    const stageExplorationCheck = (characterId: string, check: ExplorationCheck, changedCircumstances?: string) => {
      if (!skillRound || stagedDecision || stagedSkillCheck) return "A prompt is already queued.";
      const character = party.find(({ id }) => id === characterId);
      const action = skillActions?.find(entry => entry.characterId === characterId);
      if (!character || character.hp <= 0 || !action) return "Choose a conscious hero with a submitted action in this round.";
      if ("tool" in check && character.supplies?.carriedWildShape) return "Revert from Wild Shape before using tools.";
      if (alreadyDone(action)) return "This action is already complete.";
      const invalidOperation=adjudication.operationCheck(action,check);
      if (invalidOperation) return invalidOperation;
      if (action.plannedCheck === null && !changedCircumstances) {
        return "This choice was planned without a skill roll. Resolve it directly unless a specific change makes success uncertain and consequential.";
      }
      if (action.plannedCheck && !changedCircumstances &&
        ("tool" in check || check.skill !== action.plannedCheck.skill || check.dc !== action.plannedCheck.dc)) {
        return "Use the planned skill and base DC unless a specific change affects the ruling.";
      }
      if (skillRound.results.some(result => result.playerId === action.playerId &&
        (result.tool || "tool" in check || result.skill === check.skill))) {
        return "This hero already rolled for the submitted action. Use the recorded result.";
      }
      if ("skill" in check && !changedCircumstances && action.plannedCheck) {
        const { historySubject, withDragon, relatedTerrain, enemySubject } = action.plannedCheck;
        check = { ...check, ...(historySubject && { historySubject }), ...(withDragon && { withDragon }),
          ...(relatedTerrain && { relatedTerrain }), ...(enemySubject && { enemySubject }) };
      }
      stagedSkillCheck = { characterId, check, round: skillRound };
      return null;
    };
    const move = skillActions?.length === 1 ? adjudication.prepare() : undefined;
    const splitSceneTurns = play.session.splitSceneTurns ?? DEFAULT_SPLIT_SCENE_TURNS;
    const resolvedScenePrompt = Boolean(currentScene && scene === currentScene.location && (answeredDecision || skillRound));
    const nextSpotlightRounds = Math.min(splitSceneTurns, (play.session.spotlightRounds ?? 0) + Number(resolvedScenePrompt));
    const handoffDue = !individual(play) && Boolean((resolvedScenePrompt || aftermath) && nextSpotlightRounds >= splitSceneTurns);
    const scheduledHandoff = handoffDue && !before?.active
      ? play.session.partyScenes?.[1] : undefined;
    let stagedHandoff: string | undefined;
    let usedCover: string | undefined;
    const localSplit = () => {
      const roll=splitPlan?.roll ?? study?.roll;
      if (roll?.plannedCheck) {
        const hero=party.find(h=>h.playerId===roll.playerId);
        if (hero && !stageExplorationCheck(hero.id,roll.plannedCheck))
          return {text:"",toolEvents:[],missingOutcome:false,promptRejected:false};
      }
      const local=split ?? investigation;
      if (!local || split && !validSceneRoster(split.scenes,players) || unverifiedEnding(local.text)) return;
      const proposal=adjudication.decision(local.input,{text:local.text,story:local.story,
        clarify:false,guide:false,previous:decisionKey(answeredDecision?.question ?? "")});
      if (!proposal.ok || adjudication.missing(local.text,proposal.story).length) {
        logPlay(campaignId,messageId,"rejection",{local:true,...(proposal.ok?{missing:true}:rejectionKind(proposal.error))});
        return;
      }
      const check=structuredClone(play);
      if (split) setPartyScenes(check.session,split.scenes,players);
      if (!openDecision(check,proposal.input,players)) return;
      stagedScenes=split?.scenes;
      stagedDecision=proposal.input;
      storyUpdate=proposal.story;
      onEvent({type:"text",value:local.text});
      return {text:local.text,toolEvents:[],missingOutcome:false,promptRejected:false};
    };
    const localResult=initialInstruction ? localSplit() : undefined;
    const result = initialInstruction && (localResult ?? await measureGeneration(campaignId,messageId,"main",runDmTurn,{
      recordOutcomes,
      acceptedBattle:fighters && progression && (progression.phase==="final-battle" || progression.phase==="route-battle") &&
        progression.areaId===view.areaId && skillActions?.length && !secretActions.length &&
        skillActions[0].text===(progression.phase==="final-battle" ? play.plan?.mainStory.climax?.requiredBattle?.warning?.confront : "Confront the opposition")
        ? {index:progression.encounter,final:progression.phase==="final-battle",size:fighters.size} : undefined,
      localCheck: !currentScene && !secretActions.length && localSeats,
      previousDecisionKey: decisionKey(answeredDecision?.question ?? ""),
      preparedTest: !scheduledHandoff && !followers?.length && !secretActions.length ? move : undefined,
      ...turn,
      aftermath,
      recordQuestUpdate,
      recordStoryCheckpoint,
      recordCharacterKnowledge,
      tools: buildTools(context, (input, handoff, story) => {
        if (aftermath && !currentScene && !handoff && !play.session.partyScenes?.length && !secretActions.length &&
            play.plan && storyStages && input.playerId === null && !input.responders && !input.suggestionAudiences) {
          input = victoryDecision(play.plan,play.narrative,storyStages,progress,battleWon,view.witnesses,party) ?? input;
        }
        if (stagedDecision || stagedSkillCheck) return "A prompt is already queued.";
        const scenes = stagedScenes ?? play.session.partyScenes;
        const proposal=adjudication.decision(input,{text:draftText,move,prior:storyUpdate,story,
          clarify:!handoff && !handoffDue,previous:decisionKey(answeredDecision?.question ?? ""),
          guide:!battleWon && !handoff && !scenes?.length && !aftermath && !secretActions.length});
        if (!proposal.ok) return proposal.error;
        ({input,story}=proposal);
        const targeted = input.playerId !== null || input.responders;
        if (targeted && scenes?.length && handoffDue) {
          return "The next group is due. Ask the whole incoming scene with sceneHandoff if the recorded groups still match the scheduled cut.";
        }
        if (targeted && (aftermath || (scenes?.length && !currentScene))) {
          return "Ask one shared question for the heroes in the current scene.";
        }
        const check = { ...play, session: { ...play.session } };
        if (stagedScenes) setPartyScenes(check.session, scenes, players);
        if (!openDecision(check, input, players)) {
          return "Choose eligible players from one recorded scene. Each suggestion audience must use distinct seat IDs from this prompt, with one entry per suggestion.";
        }
        const next = check.session.decision!;
        next.purpose = story?.purpose;
        next.focus = story?.focus;
        next.situation = situation;
        if (handoff && (!scheduledHandoff || next.scene !== scheduledHandoff.location || targeted ||
          !sameSceneGroup(currentScene, scenes?.[0]) || !sameSceneGroup(scheduledHandoff, scenes?.[1]) ||
          !storyNarration(handoff).length)) {
          return "Only include sceneHandoff for a scheduled cut to the next whole group. Otherwise, ask the current scene without it.";
        }
        if (!handoff && next.scene !== scenes?.[0]?.location) {
          return "Only prompt heroes in the current scene. The table handles scene handoffs.";
        }
        if (repeatsAnsweredDecision(answeredDecision, next)) {
          return "These players already answered this prompt. Update the question or choices to reflect what changed.";
        }
        if (story?.milestone?.stage === "resolved" && story.milestone.index === (storyStages?.length ?? 0) - 1) {
          return "Use record_story_checkpoint with an epilogue for the ending.";
        }
        const priorProgress = updatedProgress;
        if (story?.journal) {
          const { questId, kind, text } = story.journal;
          const result = recordQuestUpdate?.(questId, { kind, text });
          if (!result?.ok) return result?.error ?? "Choose an active quest.";
        }
        if (story?.milestone) {
          const result = recordStoryCheckpoint?.(story.milestone.index, story.milestone.stage, undefined);
          if (!result?.ok) {
            updatedProgress = priorProgress;
            return result?.error ?? "Choose an active milestone.";
          }
        }
        for (const note of story?.knowledge ?? []) recordCharacterKnowledge(note.fact, note.characterIds);
        storyUpdate = { ...storyUpdate, ...story };
        stagedDecision = input;
        stagedHandoff = handoff;
        if (story?.outcomes?.some(o=>o.status!=="deferred") && skillRound && !handoff && !stagedScenes && !move && !rejectedEnding &&
            !unverifiedEnding(draftText) && !adjudication.missing(draftText, storyUpdate).length)
          releaseThrough(draftText.trimEnd().length);
        return null;
      }, decisionScope === "party", {
        storyMemory: true,
        outgoingProse: () => draftText,
        evidenceActors: skillActions?.map(a => {
          const hero = party.find(h => h.id === a.characterId);
          return { name: hero ? characterNarrationName(hero, party) : a.name, text: a.text };
        }),
        stagePuzzle: (puzzle, leadIn) => {
          const {error} = adjudication.assess([draftText,leadIn].join("\n\n"), { puzzle, outcomes: storyUpdate?.outcomes });
          if (!error) storyUpdate = { ...storyUpdate, puzzle };
          return error;
        },
         combatParty: () => encounterSceneParty(stagedScenes ?? play.session.partyScenes, party)
           .filter(h=>!fighters || !!h.playerId && fighters.has(h.playerId)),
         partyScenes: () => stagedScenes ?? play.session.partyScenes,
        manualInitiative: play.session.manualInitiative,
        storyPosition: (key,finale) => {
          const encounter = finale ? climax : play.plan?.encounters.find(e => e.areaId === view.areaId &&
            [e.monsterKeys,...e.prep?.partyVariants.map(v => v.monsterKeys) ?? []].some(keys => [...keys].sort().join(",") === key));
          usedCover = availableCover(play.narrative,view.areaId,view.witnesses)?.id;
          return {layout:encounter?.prep?.layout,cover:!!usedCover,opponentLabel:encounter?.prep?.opponentLabel};
        },
        storyEncounter: (key) => {
          const matches = play.plan?.encounters.flatMap((e, i) => e.kind === "combat" && e.areaId === view.areaId &&
            (!requiredBattle || i!==play.plan?.mainStory.climax?.encounterIndex) &&
            [e.monsterKeys, ...(e.prep?.partyVariants ?? []).map(v => v.monsterKeys)]
              .some(keys => [...keys].sort().join(",") === key) ? [i] : []);
          if (play.plan && progression && matches?.some(i=>earlierBattles(play.plan!).includes(i))) {
            // A validated move may summon a route encounter in the same turn.
            // The final battle still requires a committed result and warning.
            const event=storyUpdate?.puzzle;
            const current=event && (event.kind==="solved" || event.kind==="bypassed")
              ? storyProgression(play.plan,play.narrative,new Set([...resolvedPuzzles,event.index]),view.areaId,battleWon)
              : progression;
            const next=earlierEncounterHere(current,view.areaId);
            return next!==undefined && matches.includes(next) ? next : undefined;
          }
          return matches?.length === 1 ? matches[0] : undefined;
        },
        preparedRosters: play.plan?.encounters.flatMap(({ kind, monsterKeys, prep }) =>
          kind === "combat" ? [monsterKeys, ...(prep?.partyVariants ?? []).map((variant) => variant.monsterKeys)] : []),
        climaxBlocked: progression ? climaxBlock(progression) : undefined,
        climaxEncounter:climax?.areaId===view.areaId ? climax : undefined,
        afterBattle:!!play.plan && earlierBattles(play.plan).some(i=>play.narrative?.defeatedEncounters?.includes(i)),
        climaxRosters: climax?.kind === "combat" && climax.areaId === view.areaId
          ? [climax.monsterKeys, ...(climax.prep?.partyVariants ?? []).map(({ monsterKeys }) => monsterKeys)] : undefined,
        redirectDisruptiveActions: play.session.disruptiveActions === "redirect" && Boolean(decisionScope),
        ...(decisionScope === "party" && { freePlayCasterIds: skillActions?.map(({ characterId }) => characterId) ?? [] }),
         ...(skillRound && !before?.active && {
           stageSkillCheck: stageExplorationCheck,
           stageToolCheck: stageExplorationCheck,
        }),
        stageScenes: (scenes) => {
          if (individual(play)) return "Locations are server-controlled. Offer a separate Travel to <area> choice instead.";
          if (!validSceneRoster(scenes, players)) return "Assign each player with a character to exactly one scene.";
          if (scenes.length<2 && currentScene && play.plan?.length==="one-off" &&
              play.session.partyScenes?.some(s=>s!==currentScene && play.plan?.areas.some(a=>
                a.name===s.location && a.id!==progress.currentAreaId))) {
            return "Keep the groups separate. Offer Travel to <destination> to the group catching up so the route can be checked and their arrival recorded.";
          }
          if (scenes.length > 1 && followers?.some(({ playerId, leaderId }) => {
            const group = scenes.find(({ playerIds }) => playerIds.includes(playerId));
            return leaderId === null
              ? Boolean(currentScene && group?.location !== currentScene.location)
              : !group?.playerIds.includes(leaderId);
          })) {
            return "Keep each follower in their chosen leader's scene and keep players who stayed at their original location.";
          }
          const ordered: PartyScenes = [];
          for (const previous of play.session.partyScenes ?? []) {
            const available = scenes.filter((next) => !ordered.includes(next));
            const overlapping = available.filter(({ playerIds }) => playerIds.some((id) => previous.playerIds.includes(id)));
            const successor = overlapping.find((next) => sameSceneGroup(previous, next)) ??
              overlapping.find(({ location }) => location === previous.location) ?? overlapping[0];
            if (successor) ordered.push(successor);
          }
          stagedScenes = scenes.length > 1 ? [...new Set([...ordered, ...scenes])] : [];
          return null;
        },
      }),
      instruction: [
        initialInstruction,
        fighters ? `The fight was accepted by ${party.filter(h=>h.playerId && fighters.has(h.playerId)).map(h=>h.name).join(", ")}. Only they enter initiative. Other local heroes took cover outside the fight. Keep their locations unchanged.` : "",
        individual(play) ? "One hero acts at a time. Describe only this action and its immediate result in one or two short sentences. Never move other heroes or announce a cut. Locations are server-controlled. Offer movement as a separate no-roll Travel to <exact area> suggestion. Use playerId null for the next ordinary choice; the table rotates heroes." : "",
        move ? `Recorded physical result: ${JSON.stringify(move)}. Narrate its quote once, exactly, and explain its significance. The table records the move; still attribute the action.` : "",
        "Begin with what changes. Save room descriptions for arrivals. Acknowledge familiar clues briefly without repeating dialogue or findings. For identical results on the same task, name the heroes together and describe the result once; keep individual action receipts with matching together indices.",
        followers?.length ? [
          "Only the leaders submitted actions. Followers travel with their chosen leader along the path that hero actually takes, including staying with them if they do not leave. A null leaderId means stay at the original location. Following does not repeat the leader's action, grant automatic help, or reveal private intentions.",
          "If the resolved movement separates heroes, record the resulting groups with set_party_scenes before starting combat or asking the next question. Preserve followers' placements and leave unrelated scenes alone.",
          `Follower choices (player seat IDs): ${JSON.stringify(followers)}.`,
        ].join("\n") : "",
        before?.active ? "If combat ends this turn, show what stopped the fighting, a concrete detail of the scene just afterward, and an immediate consequence. Hand play back with ask_player unless the campaign concludes." : "",
        sceneChoiceContext(play, progress.currentAreaId, currentScene, players),
        skillRound ? [
          "A submitted action with a non-null plannedCheck calls for request_skill_check using that skill and base DC before you narrate its outcome or ask for the next decision, unless a result is already recorded or the situation materially changed. Resolve a null plannedCheck directly. If a planned no-roll choice now genuinely needs a skill check, explain the specific change in the tool's changedCircumstances field. For an action without a plan, use a matching prepared challenge or judge it against the current evidence, resistance, and hazards. Request a roll if the attempt is possible, the outcome is uncertain, and success and failure would meaningfully differ.",
           "For a consequential uncertain skill action, call request_skill_check by itself before narrating whether the action succeeds. This pauses the turn for that hero to roll. Do not call ask_player as a substitute for a roll.",
           "When a submitted action requires a tool check, confirm the tool is available in the scene and call request_tool_check by itself. Do not also request a skill check for the same task.",
          "Use only the submitted characters below for these checks. A single check can cover related parts of one hero's action. For simultaneous independent searches, request each outstanding Perception check in turn before revealing their shared outcome or moving the scene forward, even if the first roll succeeds. Use recorded checks as final; do not repeat them or replay outcomes already narrated. In the outcome, show what each lookout noticed or how the helper aided the search.",
          roundBrief(skillActions ?? [], skillRound.results, party, play.narrative),
        ].join("\n") : "",
        play.session.partyScenes?.length ? [
          `Recorded split: ${JSON.stringify(play.session.partyScenes)}.`,
          "The recorded locations remain in force until a movement tool succeeds. Never narrate a reunion or arrival from intent alone. For travel to another group offer one no-roll choice 'Travel to <exact location>'; if the route is unclear, ask for that choice before describing departure.",
          scene ? `Resolve only the submitted actions at ${scene}.` : "",
          scheduledHandoff ? [
             `A cut to ${JSON.stringify(scheduledHandoff)} is due once this group's actions and any required rolls are resolved, unless combat starts or the scene groups change. Do not queue a targeted follow-up.`,
            "Narrate only the current group's outcome. Call ask_player with playerId null and the incoming scene's exact location in both scene and sceneHandoff. The table announces the cut. Skip recaps; put the next question and choices only in the tool arguments.",
            sceneChoiceContext(play, progress.currentAreaId, scheduledHandoff, players),
          ].filter(Boolean).join("\n") : "Stay with the current group. The table schedules handoffs.",
        ].filter(Boolean).join(" ") : "",
      ].filter(Boolean).join("\n"),
      decisionScope,
      partyResponses,
      skillActions,
      recordedChecks: skillRound?.results,
    }));

    const finalResult = result || { text: "", toolEvents: [] };
    if (openingCombat && (rejectedEnding || unverifiedEnding(finalResult.text))) {
      // Initiative has already changed the engine. Keep the handoff alive, but discard
      // an unverified ending and any notes the rejected prose would have supported.
      if (unverifiedEnding(openingCombat)) openingCombat = encounterOpeningLine();
      finalResult.text = openingCombat;
      stagedDecision = undefined;
      storyUpdate = undefined;
      updatedProgress = undefined;
      characterKnowledge = play.characterKnowledge;
      heldCue = undefined;
    } else if (rejectedEnding) {
      const saved=getCampaignPlay(campaignId);
      if (saved.plan?.length==="one-off" && !saved.session.decision && !restricted && !currentScene &&
          !getCombat(campaignId)?.active && !campaignConclusion(saved)) {
        const prompt=recoveryDecision(saved.narrative,view.witnesses,
          party.flatMap(h=>h.playerId && heroStatus(h)==="standing" ? [h.playerId] : []),true,[],saved.plan);
        if (prompt && openDecision(saved,prompt,players)) {
          saveCampaignPlay(campaignId,saved);
          broadcastState(campaignId);
          return;
        }
      }
      broadcast(campaignId, { type: "error", message: "The proposed ending didn't meet the campaign requirements. The objective remains open." });
      return;
    }
    const returningToStory = Boolean(aftermath || toolVictory || (before?.active && !getCombat(campaignId)?.active));
    let narration = result ? storyNarration(result.text) : [];
    if (openingCombat) {
      const opening = narration.length && finalResult.text.includes(openingCombat)
        ? finalResult.text : [openingCombat, finalResult.text].filter(Boolean).join("\n\n");
      finalResult.text = opening;
      narration = storyNarration(finalResult.text);
    }
    // If a model stops before requesting a promised roll, keep the round open.
    if (result && !stagedSkillCheck && !openingCombat && skillRound && !before?.active && !conclusion) {
      const pending = skillActions?.find((action) => !alreadyDone(action) && action.plannedCheck &&
        !skillRound.results.some(({ playerId }) => playerId === action.playerId) &&
        !storyUpdate?.outcomes?.some((entry) => skillRound.actions[entry.action]?.playerId === action.playerId && entry.status === "blocked") &&
        party.some((hero) => hero.id === action.characterId && hero.hp > 0));
      if (pending?.plannedCheck) {
        stagedSkillCheck = { characterId: pending.characterId, check: pending.plannedCheck, round: skillRound };
        stagedDecision = undefined;
        stagedScenes = undefined;
        heldCue = undefined;
        finalResult.text = "";
        narration = [];
        storyUpdate = undefined;
        updatedProgress = undefined;
        characterKnowledge = play.characterKnowledge;
      }
    }
    let missingActors = env.mock ? [] : adjudication.missing(finalResult.text, storyUpdate);
    let outcomeMissing = false;
    if (result && !stagedSkillCheck && !openingCombat && (result.missingOutcome || missingActors.length ||
      (!narration.length && (returningToStory || answeredDecision || stagedDecision || skillRound?.results.length)))) {
      // Recover a missing outcome without replaying tools that changed game state.
      const leadIn = narration.length ? result.text : "";
      outcomeMissing = true;
      try {
        if (leadIn) onEvent({ type: "text", value: "\n\n" });
        else draftText = "";
        const outcome = await measureGeneration(campaignId,messageId,"repair",runDmTurn,{
          ...turn,
          recordOutcomes,
          scene: (stagedScenes ?? play.session.partyScenes)?.[0],
          tools: {},
          recordQuestUpdate,
          recordStoryCheckpoint,
          characterKnowledge,
          recordCharacterKnowledge,
          partyResponses: leadIn ? undefined : partyResponses,
          instruction: [
            initialInstruction,
            missingActors.length ? `Account for ${missingActors.join(", ")} by name. Use record_outcomes for the missing indices. If the lead-in already resolves one, quote it without repetition. Otherwise give only missing outcomes or explain what blocks or delays each.` : "",
            leadIn ? `Continue after the following already narrated passage. Supply only the missing consequences, without repeating the lead-in: ${JSON.stringify(leadIn)}` : "",
            returningToStory
              ? "Write the missing aftermath prose now. Use the recorded combat outcome and current scene. Do not replay the fight or ask a question; the table handles the next decision."
              : "Write the missing public narrative outcome now. Describe what happened because of the submitted actions. Use the completed tool results below as recorded facts. Do not replay resolved events, invent roll results, or ask a question; the table handles the next decision.",
            JSON.stringify({ toolEvents: result.toolEvents, actions: skillActions, recordedChecks: skillRound?.results }),
          ].join("\n"),
        });
        if (rejectedEnding) return;
        if (storyNarration(outcome.text).length || (leadIn && !result.missingOutcome && storyUpdate?.outcomes?.length)) {
          result.text = [leadIn, outcome.text].filter(Boolean).join("\n\n");
          narration = storyNarration(result.text);
          missingActors = adjudication.missing(result.text, storyUpdate);
          outcomeMissing = missingActors.length > 0;
        }
      } catch (error) {
        app.log.error(error, "Could not recover the DM's narrative outcome");
      }
      if (outcomeMissing) {
        stagedDecision = undefined;
        const message = returningToStory
          ? "The Dungeon Master didn't return a story outcome for the end of combat."
          : "The Dungeon Master didn't return a story outcome for the submitted actions.";
        broadcast(campaignId, { type: "error", message });
        if (hold) {
          finalResult.text = "";
          narration = [];
          storyUpdate = undefined;
          updatedProgress = undefined;
          characterKnowledge = play.characterKnowledge;
          stagedScenes = undefined;
        }
      }
    }

    if (move && !storyUpdate?.puzzle && !outcomeMissing && !stagedSkillCheck && !openingCombat && result && !result.toolEvents.length) {
      // A prepared response is not evidence that the action happened. Recovery
      // must pass the same gate as an ordinary decision, including its actor.
      const recovered = { ...storyUpdate, puzzle: move };
      const {error} = adjudication.assess(finalResult.text, recovered);
      if (error) {
        broadcast(campaignId,{type:"error",message:"The mechanism action could not be confirmed. Its setting has not changed."});
        return;
      }
      storyUpdate = recovered;
    }
    if (mayCombine && skillRound && storyUpdate && !openingCombat && !stagedSkillCheck && !outcomeMissing &&
        !stagedScenes && !updatedProgress && !released) {
      const joint = combineFindings(finalResult.text, storyUpdate, skillRound, party);
      if (joint && !adjudication.assess(joint.text, joint.update).error &&
          !adjudication.missing(joint.text, joint.update).length &&
          !consistencyError(joint.update, storyNarration(joint.text).join(" "), play.plan, play.narrative,
            skillRound.actions.map(a=>a.text), party, skillRound.actions.map(a=>a.playerId), view, adjudication.proof)) {
        finalResult.text = joint.text;
        storyUpdate = joint.update;
        narration = storyNarration(joint.text);
      }
    }
    const conflict = hold && !openingCombat && !stagedSkillCheck && consistencyError(storyUpdate ?? {},
      storyNarration(finalResult.text).join(" "), play.plan, play.narrative, skillRound?.actions.map(a => a.text) ?? [], party,
      skillRound?.actions.map(a => a.playerId),view,adjudication.proof);
    if (conflict) {
      broadcast(campaignId, { type: "error", message: "The narrated outcome conflicts with recorded events. The action remains unresolved." });
      return;
    }
    if (hold && !campaignConclusion(play, updatedProgress ?? progress) && unverifiedEnding(finalResult.text)) {
      broadcast(campaignId, { type: "error", message: "The story needs a verified closing checkpoint. The objective remains open." });
      return;
    }
    const outgoingStory = narration.length && !before?.active ? finalResult.text : "";
    const newBattle=openingCombat && (!currentScene || fighters) && !secretActions.length && getCombat(campaignId);
    const confronted=newBattle && skillRound ? confrontationActions(play.plan,view,skillRound,newBattle,party) : [];
    const outcomes=confronted.length ? [
      ...storyUpdate?.outcomes?.filter(o=>!confronted.includes(o.action)) ?? [],
      ...confronted.map(action=>({action,status:"resolved" as const,quote:openingCombat!.slice(0,400)})),
    ] : storyUpdate?.outcomes;
    const interrupted = (openingCombat || outcomeMissing) && !stagedSkillCheck
      ? skillActions?.flatMap((action) => {
          if(confronted.some(i=>skillRound?.actions[i].actionId===action.actionId)) return [];
          const hero = party.find(({ id }) => id === action.characterId);
          const missed = skillActions.length === 1 ? outcomeMissing : hero && missingActors.includes(characterNarrationName(hero, party));
          if (!hero || !missed) return [];
          return [`Unconfirmed intent only — ${hero.name}: ${action.text}`.slice(0, 400).trimEnd()];
        }) ?? [] : [];
    // Mechanical tools can advance the clock and fire a development mid-turn.
    const storyView=publicStory && outgoingStory ? {...view,witnesses:tableSeats} : view;
    const nextMemory = outgoingStory || interrupted.length || skillRound
      ? rememberScene(getCampaignPlay(campaignId).narrative, storyView, outgoingStory, storyUpdate, interrupted, play.plan,skillRound?.actions,view.witnesses) : undefined;
    if (nextMemory && play.plan && aftermath==="victory" && battleWon && !storyUpdate?.danger)
      retireOpposition(play.plan,nextMemory,view);
    const phase = openingCombat ? "combat" : stagedSkillCheck ? "check" : outcomeMissing ? "interrupted" : "complete";
    if (nextMemory) applyRoundEffects(nextMemory, {
      castResults:result ? result.toolEvents.filter(e=>e.name==="cast_spell").map(e=>e.result) : undefined,
      plan:play.plan, progress, view, party, actors:actingNames, round:skillRound, outcomes,
      settledBefore:new Set(resolvedPuzzles), sharedArea:!restricted && !currentScene && !secretActions.length,
      allowPreparation:!restricted, battleWon, phase, mock:env.mock,
      awaiting:party.find(({ id }) => id === stagedSkillCheck?.characterId)?.playerId ?? undefined,
    });
    if (nextMemory && openingCombat && usedCover) {
      const spent = nextMemory.benefits?.find(b => b.id === usedCover);
      if (spent) spent.spent = true;
    }
    if (nextMemory && play.plan && phase==="complete") {
      const condition = earned();
      if (condition && !restricted) {
        nextMemory.finale = condition;
        record(nextMemory, view, "objective", condition.condition, play.plan.mainStory.climax!.routes![condition.route].objective!.result);
      }
      linkEffects(play.plan,nextMemory,skillRound,storyUpdate);
      if (!restricted && !currentScene && !stagedScenes && !secretActions.length && !conclusion && skillRound && stagedDecision) {
        const follow=recoverAfterRound(play.plan,nextMemory,party,view.witnesses,skillRound,storyUpdate,stagedDecision,play.progress ?? undefined);
        const copy={...play,session:{...play.session}};
        if (follow && openDecision(copy,follow,players)) stagedDecision=follow;
      }
      // The objective may have been witnessed on an earlier turn. Check the
      // same post-action snapshot that will be saved, including withdrawals.
      if (!conclusion && storyStages && recordStoryCheckpoint && closingTurn({
          publicTable:!restricted && !currentScene && !stagedScenes && !secretActions.length,
          actions:skillRound?.actions.length ?? 0,danger:storyUpdate?.danger,next:nextMemory,
          earnedQuote:condition?.proof?.quote,text:finalResult.text,
          hadPendingFinale:!!play.narrative?.finale?.proof && (!!play.narrative.actions?.some(openAction) ||
            !!pendingRelease(play.plan,play.narrative))})) {
        const rescue=nextMemory.finale && play.plan.length==="one-off" && rescueDecision(party,view.witnesses);
        const target=!rescue && pendingRelease(play.plan,nextMemory);
        if (target) {
          const follow=releaseDecision(target);
          if (openDecision({...play,session:{...play.session}},follow,players)) stagedDecision=follow;
        }
        if (rescue && openDecision({...play,session:{...play.session}},rescue,players)) stagedDecision=rescue;
        const closing = !rescue && preparedEnding({...play,narrative:nextMemory},updatedProgress ?? progress,storyStages,battleWon,view.witnesses,party);
        if (closing && recordStoryCheckpoint(closing.index,"resolved","completed",closing.route,closing.evidence,nextMemory).ok) {
          finalResult.text += `\n\n${closing.epilogue}`;
          narration = storyNarration(finalResult.text);
          stagedDecision = undefined;
        } else if (!closing && !rescue && !target && hold && !getCombat(campaignId)?.active) {
          const live=liveVictory({...play,narrative:nextMemory},updatedProgress ?? progress,storyStages,battleWon,view.witnesses);
          if (live) {
            // Stage prose separately. A provider failure must not replay the
            // operation or commit an ending without its spoken evidence.
            let verified=false;
            try {
              const coda=await measureGeneration(campaignId,messageId,"ending",runDmTurn,{
                context,plan:play.plan,memory:nextMemory,battleWon,progress:turn.progress,
                storyDetail:turn.storyDetail,storyLanguage:turn.storyLanguage,
                history:[...history.filter(m=>!m.privateTo),dmMessage(campaignId,finalResult.text)],
                tools:{},onEvent(){},instruction:victoryInstruction(live.index,live.route,live.evidence,play.plan!,nextMemory),
                recordStoryCheckpoint(index,stage,status,route,evidence) {
                  verified=index===live.index && stage==="resolved" && status==="completed" &&
                    route===live.route && evidence===live.evidence;
                  return verified ? {ok:true} : {ok:false,error:"Use the earned route and exact witnessed result."};
                }
              });
              if (verified && storyNarration(coda.text).join(" ").includes(live.evidence) &&
                  recordStoryCheckpoint(live.index,"resolved","completed",live.route,live.evidence,nextMemory).ok) {
                finalResult.text+=`\n\n${coda.text}`;
                narration=storyNarration(finalResult.text);
                stagedDecision=undefined;
              }
            } catch (error) {
              app.log.warn(error,"Could not narrate the earned ending; preserving the action and next decision");
            }
          }
        }
      }
    }
    // Keep the individual receipts in narrative memory. Do not publish them
    // as dialogue, including when the next prompt belongs to another scene.
    if (skillRound && (scheduledHandoff || stagedDecision) && !stagedSkillCheck &&
        !finalResult.toolEvents.length && storyUpdate?.outcomes?.length===skillRound.actions.length &&
        storyUpdate.outcomes.every(o=>o.status==="deferred")) {
      const clarification=clarificationNarration(finalResult.text,skillRound.actions,party,
        scheduledHandoff ? null : stagedDecision!.playerId ?? skillRound.actions[0]?.playerId);
      if (clarification) {
        if (!scheduledHandoff && currentScene && nextMemory && !secretActions.length) {
          const recovery=sceneRecovery({...play,narrative:nextMemory},party);
          if (recovery?.playerId) stagedDecision=recovery;
        }
        const retry = !scheduledHandoff && stagedDecision && nextMemory && !secretActions.length &&
          guidedRetryMenu({...play,narrative:nextMemory},rosterIds(players),stagedDecision);
        finalResult.text=retry && retry!==stagedDecision ? retry.question : clarification;
        narration=storyNarration(finalResult.text);
        logPlay(campaignId,messageId,"clarification",{handoff:!!scheduledHandoff});
      }
    }
    if (hold && phase === "complete" && skillRound && storyUpdate && publicStory && finalResult.text) {
      shareDiscoveries(finalResult.text, storyUpdate, skillRound, party, view.witnesses, recordCharacterKnowledge);
    }
    const justConcluded = !conclusion && updatedProgress && campaignConclusion(play, updatedProgress);
    // Reveal scenery only after a verified inspection in the same scene.
    // Commit its witnesses with the message, including on journal recovery.
    let discoveryPlay:CampaignPlay|undefined;
    const inspection=storyUpdate?.outcomes?.length===1 && storyUpdate.outcomes[0];
    if(play.plan && nextMemory && phase==="complete" && publicStory && !aftermath && !justConcluded && !conclusion &&
        !battleWon && !stagedScenes && !hostCommand && skillRound && outgoingStory &&
        storyUpdate?.outcomes?.some(o=>o.status==="resolved" || o.status==="success")) {
      const callback=discoveryConnection(play.plan,play.narrative,nextMemory,storyView.areaId,storyView.witnesses);
      if(callback) {
        finalResult.text+=`\n\n${callback}`;
        narration.push(...storyNarration(callback));
      }
    }
    if(play.plan?.nearby && phase==="complete" && !before?.active && !aftermath && !justConcluded &&
        !conclusion && !stagedScenes && publicStory && !hostCommand && !openingCombat && !stagedSkillCheck &&
        skillRound?.actions.length===1 && !skillRound.results.length && !storyUpdate?.puzzle &&
        inspection && inspection.action===0 && inspection.status==="resolved" && storyUpdate?.fact &&
        inspection.quote.includes(storyUpdate.fact) && narration.join(" ").includes(storyUpdate.fact)){
      const current=getCampaignPlay(campaignId);
      const line=introduceSite(current,view.areaId,view.witnesses,party,skillRound.actions[0].text,storyUpdate.fact);
      if(line){
        discoveryPlay=current;
        finalResult.text+=`\n\n${line}`;
        narration.push(...storyNarration(line));
      }
    }
    if (hold && finalResult.text) {
      if (heldCue && !unverifiedEnding(heldCue)) illustrateScene(heldCue);
      draftText = released;
      publishEvent({ type: "text", value: finalResult.text.startsWith(released) ? finalResult.text.slice(released.length) : finalResult.text });
    }
    let nextScenes = stagedScenes ?? play.session.partyScenes;
    let spotlightRounds = currentScene && nextScenes?.length
      ? stagedSkillCheck ? play.session.spotlightRounds ?? 0 : nextSpotlightRounds
      : 0;
    if (!currentScene && nextScenes?.length && (stagedDecision?.playerId || stagedDecision?.responders)) {
      stagedDecision = undefined;
    }
    let handoffMessage: ChatMessage | undefined;
    if (handoffDue && !outcomeMissing && !stagedSkillCheck && !justConcluded && !conclusion && !getCombat(campaignId)?.active &&
      nextScenes && nextScenes.length > 1) {
      const [outgoing, incoming, ...waiting] = nextScenes;
      nextScenes = [incoming, ...waiting, outgoing];
      spotlightRounds = 0;
      const names = party.filter(({ playerId }) => playerId && incoming.playerIds.includes(playerId))
        .map(hero=>characterNarrationName(hero,party));
      const heroes = new Intl.ListFormat("en").format(names) || "the rest of the party";
      const transition = `Back at ${incoming.location}: ${heroes}.`;
      if (!stagedHandoff || scheduledHandoff?.location !== incoming.location || !sameSceneGroup(scheduledHandoff, incoming))
        stagedDecision = undefined;
      const recovery=sceneRecovery({...play,narrative:nextMemory ?? play.narrative,
        session:{...play.session,partyScenes:nextScenes}},party);
      if (recovery) stagedDecision=recovery;
      handoffMessage = { ...dmMessage(campaignId, transition, storyNarration(transition)), privateTo: incoming.playerIds };
    }

    // A provider may ask its own question after initiative, or individual
    // rotation may rebuild the menu. Keep the earned decision in either case.
    if(aftermath==="victory" && battleWon && play.plan && storyStages && !currentScene && !nextScenes?.length &&
        !secretActions.length && !stagedSkillCheck && !stagedDecision?.playerId && !stagedDecision?.responders &&
        !stagedDecision?.suggestionAudiences && !nextMemory?.actions?.some(openAction) && !rescueDecision(party,view.witnesses)) {
      stagedDecision=victoryDecision(play.plan,nextMemory??play.narrative,storyStages,updatedProgress??progress,
        true,view.witnesses,party) ?? stagedDecision;
    }
    let playback: Promise<void> | undefined;
    let checkPlay: CampaignPlay | undefined;
    let checkAnnouncement: string | undefined;
    const scenePlay = scene || stagedScenes || (aftermath && currentScene) ? discoveryPlay ?? getCampaignPlay(campaignId) : undefined;
    if (scenePlay) {
      setPartyScenes(scenePlay.session, nextScenes, players);
      scenePlay.session.spotlightRounds = individual(play) ? undefined : spotlightRounds || undefined;
      if (individual(play) && !stagedSkillCheck && !stagedDecision?.playerId && !stagedDecision?.responders &&
          !outcomeMissing && !getCombat(campaignId)?.active && focusNextHero(scenePlay,players,party)) {
        nextScenes=scenePlay.session.partyScenes;
        stagedDecision=individualMenu({...scenePlay,narrative:nextMemory??scenePlay.narrative},players,party);
        if (!stagedDecision.suggestions.length && play.session.disruptiveActions==="guided")
          stagedDecision={...stagedDecision,suggestions:["Look around","Listen carefully"],suggestionChecks:[null,null]};
      }
    }
    if (stagedSkillCheck && !getCombat(campaignId)?.active) {
      const current = scenePlay ?? getCampaignPlay(campaignId);
      const { characterId, check } = stagedSkillCheck;
      const hero = party.find(({ id }) => id === characterId);
      if (hero?.playerId && openDecision(current, {
        playerId: hero.playerId,
        question: check.reason,
        suggestions: [],
      }, getPlayers(campaignId))) {
        current.session.decision!.skillCheck = stagedSkillCheck;
        checkPlay = current;
        const label = "tool" in check ? check.tool : SKILL_LABELS[check.skill];
        const name = characterNarrationName(hero, party);
        const intent = stagedSkillCheck.round.actions.find(a=>a.playerId===hero.playerId)?.text.trim();
        const joint = !secretActions.length && !stagedScenes && "skill" in check &&
          (!narration.length || check.skill==="perception" || check.skill==="investigation") &&
          sharedCheck(stagedSkillCheck.round,party,hero.playerId,check,label);
        if (joint && joint.others.every(o => view.witnesses.includes(o.playerId) &&
            !storyUpdate?.outcomes?.some(entry=>stagedSkillCheck!.round.actions[entry.action]?.playerId===o.playerId) &&
            !stagedSkillCheck!.round.actions.some(a=>a.playerId===o.playerId && alreadyDone(a)))) {
          stagedSkillCheck.others = joint.others;
          checkAnnouncement = joint.announcement;
        } else checkAnnouncement=announceCheck(name,label,check.reason,intent,narration.some(line=>line.includes(name)));
      }
    }
    if (finalResult.text || finalResult.toolEvents.length > 0 || checkAnnouncement) {
      const text = [finalResult.text, checkAnnouncement].filter(Boolean).join("\n\n");
      if (checkAnnouncement) narration.push(...storyNarration(checkAnnouncement));
      const message: ChatMessage = {
        ...dmMessage(campaignId, text, narration),
        privateTo: publicStory && narration.length ? undefined : restricted,
        id: messageId,
        toolEvents: finalResult.toolEvents,
      };
      // The host queues both passages, so wait for the last one.
      if (shareScene) {
        message.sharedScene = true;
        if (handoffMessage) handoffMessage.sharedScene = true;
      }
      logPlay(campaignId,messageId,"validated",{run:play.session.storyRun ?? 1,elapsedMs:performance.now()-started,
        clips:narration.length,handoff:!!handoffMessage,check:!!checkAnnouncement,localSplit:!!localResult});
      playback = waitForNarration(shareScene && handoffMessage ? handoffMessage : message, getCampaignPlay(campaignId));
      if (playback) broadcastTurn(campaignId);
      const knowledgeChanged = characterKnowledge !== play.characterKnowledge;
      const updatedPlay = checkPlay ?? scenePlay ?? discoveryPlay ?? ((updatedProgress || knowledgeChanged || nextMemory) && getCampaignPlay(campaignId));
      if (updatedPlay) {
        if (nextMemory) updatedPlay.narrative = nextMemory;
        if (knowledgeChanged) updatedPlay.characterKnowledge = characterKnowledge;
        if (updatedProgress) {
          const saved = campaignProgress(updatedPlay);
          updatedPlay.progress = {
            ...saved, quests: updatedProgress.quests, storyCheckpoints: updatedProgress.storyCheckpoints,
            revision: saved.revision + updatedProgress.revision - progress.revision,
          };
        }
        // Timestamp ties preserve insertion order in paginated history.
        if (handoffMessage) handoffMessage.createdAt = message.createdAt;
        const next = stagedDecision && !justConcluded && !conclusion && !stagedSkillCheck && !openingCombat
          ? { input: stagedDecision, automatic: !!aftermath, purpose: storyUpdate?.purpose, focus: storyUpdate?.focus, situation }
          : undefined;
        if (playback && next && individual(updatedPlay)) {
          const preview={...updatedPlay,session:{...updatedPlay.session}};
          if (openDecision(preview,next.input,players,next.automatic)) preparePlayback(campaignId,preview);
        }
        saveStoryTurn(campaignId, { ...journal, phase: "validated", message, handoff: handoffMessage, play: updatedPlay, next });
        commitPlayUpdate(campaignId, updatedPlay, handoffMessage ? [message, handoffMessage] : message);
      } else {
        sceneImages.insertStoryMessage(message);
        clearStoryTurn(campaignId);
        broadcastMessage(message);
      }
      sceneImages.clearDraft(campaignId);
    } else if (scenePlay || nextMemory) {
      const current = scenePlay ?? getCampaignPlay(campaignId);
      if (nextMemory) current.narrative = nextMemory;
      commitPlayUpdate(campaignId, current, []);
      if (!outcomeMissing) clearStoryTurn(campaignId);
    }
    touchCampaign(campaignId);
    broadcastState(campaignId);

    // A cut without a prepared question uses the incoming scene's automatic
    // decision on release. Never hold up the table for a second generation.
    if (!env.mock && !individual(play) && !handoffMessage && !outcomeMissing && !stagedDecision && !stagedSkillCheck && !conclusion && !justConcluded &&
      (returningToStory || answeredDecision || skillRound) && narration.length && !getCombat(campaignId)?.active) {
      const nextScene = nextScenes?.[0];
      const promptPlay = { ...play, session: { ...(scenePlay?.session ?? play.session) } };
      const choice = returningToStory && !nextScene && !secretActions.length && play.plan && storyStages &&
        victoryDecision(play.plan,nextMemory ?? play.narrative,storyStages,updatedProgress ?? progress,battleWon,view.witnesses,party);
      const { ask_player } = buildTools(context, (input) => {
        if (input.playerId !== null || input.responders || (input.scene && input.scene !== nextScene?.location)) {
          return "Ask one shared question for the heroes in the current scene.";
        }
         if (!openDecision(promptPlay, input, players)) return "Choose a scene with eligible players and use only their seat IDs in suggestion audiences.";
        if (repeatsAnsweredDecision(answeredDecision, promptPlay.session.decision!)) {
          return "Update the question or choices to reflect what changed after the last answers.";
        }
        stagedDecision = { ...input, scene: nextScene?.location };
        return null;
      });
      try {
        if (choice && openDecision(promptPlay,choice,players) && !repeatsAnsweredDecision(answeredDecision,promptPlay.session.decision!))
          stagedDecision = choice;
        else await measureGeneration(campaignId,messageId,"prompt",runDmTurn,{
          ...turn,
          memory: nextMemory ?? play.narrative,
          scene: nextScene,
          characterKnowledge,
          history: sceneHistory(nextScene, nextMemory),
          earlierStory: undefined,
          tools: { ask_player },
          instruction: [
            "The last story beat is complete. Only call ask_player for the whole current scene. Ground the question and actions in what these heroes can now see or already know. Do not narrate, replay actions, or advance the story.",
            nextScene ? `Current scene: ${JSON.stringify(nextScene)}.` : "",
            sceneChoiceContext(play, (updatedProgress ?? progress).currentAreaId, nextScene, players),
          ].filter(Boolean).join("\n"),
          onEvent: () => {},
          onScene: undefined,
        });
      } catch (error) {
        app.log.warn(error, "Could not recover the DM's next decision");
      }
      if (!stagedDecision) {
        app.log.warn({
          campaignId,
          afterSkillCheck: Boolean(skillRound?.results.length),
          promptRejected: Boolean(result && result.promptRejected),
        }, "DM turn ended without a player prompt after recovery");
      }
    }
    if (playback) await playback;
    if (checkPlay) return;
    const opened = Boolean(openingCombat);
    openingCombat = undefined;
    await runAutomaticTurns(campaignId, opened ? null : before && combatTurn(before).id);
    if (stagedDecision && !justConcluded && !(returningToStory && conclusion) && !getCombat(campaignId)?.active) {
      const play = getCampaignPlay(campaignId);
      if (play.session.status === "active" &&
        (!play.session.decision || (returningToStory && emptyAutomaticDecision(play.session.decision))) &&
         openDecision(play, stagedDecision, getPlayers(campaignId), Boolean(aftermath))) {
        if (play.session.decision) Object.assign(play.session.decision, { purpose: storyUpdate?.purpose, focus: storyUpdate?.focus, situation });
        commitPlayUpdate(campaignId, play, []);
      }
    }
  } catch (error) {
    preparations.delete(campaignId);
    logPlay(campaignId,messageId,"error",{elapsedMs:performance.now()-started});
    app.log.error(error);
    if (openingCombat && getCombat(campaignId)?.active) {
      const opening = dmMessage(campaignId, openingCombat, storyNarration(openingCombat));
      opening.privateTo = getCampaignPlay(campaignId).session.partyScenes?.[0]?.playerIds;
      insertMessage(opening);
      clearStoryTurn(campaignId);
      await runAutomaticTurns(campaignId, null, opening);
    }
    broadcast(campaignId, { type: "error", message: errorMessage(error) });
  } finally {
    try { recoverStoryTurn(campaignId); } catch (error) { app.log.error(error, "Story recovery pending"); }
    sceneImages.clearDraft(campaignId);
    pendingVoiceWarmup.delete(campaignId);
    narrationDrafts.delete(campaignId);
    sharedNarration.get(campaignId)?.finish();
    logPlay(campaignId,messageId,"finish",{elapsedMs:performance.now()-started});
    releaseTurn(campaignId);
    broadcastState(campaignId);
  }
}

/* ------------------------------------------------------------------ */
/* Routes                                                              */
/* ------------------------------------------------------------------ */

app.get("/api/health", async () => ({
  ok: true,
  supertonic: Boolean(process.env.SUPERTONIC_PYTHON?.trim()),
  mode: env.mock ? "mock" : env.dmMode === "chatgpt" ? "chatgpt" : "openai",
  model: env.mock ? null : env.dmMode === "chatgpt" ? env.chatGptModel || null : env.model,
}));

registerChatGptRoutes(app);

app.post("/api/campaigns", async (request, reply) => {
  if (env.dmMode === "chatgpt" && !isLocalHostRequest(request)) {
    return reply.code(403).send({ error: "Create ChatGPT campaigns from the host machine." });
  }
  const input = NewCampaignSchema.parse(request.body);

  if (request.headers.accept !== CAMPAIGN_CREATION_STREAM) {
    const result = await createCampaign(input);
    if (!result.ok) return reply.code(502).send({ error: result.message });
    return result.session;
  }

  const stream = new PassThrough();
  const send = (event: CampaignCreationEvent) => {
    if (!stream.destroyed) stream.write(`${JSON.stringify(event)}\n`);
  };
  // Keep idle connections open while the model works on a long draft.
  const heartbeat = setInterval(() => stream.write("\n"), 15_000);
  stream.once("close", () => clearInterval(heartbeat));
  reply.raw.once("close", () => stream.destroy());

  void createCampaign(input, (stage) => send({ type: "progress", stage }))
    .then((result) => {
      if (result.ok) send({ type: "complete", session: result.session });
      else send({ type: "error", message: result.message });
    })
    .catch((error) => {
      request.log.error(error);
      send({ type: "error", message: errorMessage(error) });
    })
    .finally(() => stream.end());

  return reply
    .type(CAMPAIGN_CREATION_STREAM)
    .header("Cache-Control", "no-store, no-transform")
    .header("X-Accel-Buffering", "no")
    .send(stream);
});

async function createCampaign(
  input: z.output<typeof NewCampaignSchema>,
  reportProgress?: (stage: CampaignCreationStage) => void,
): Promise<{ ok: true; session: SessionResponse } | { ok: false; message: string }> {
  let generated: Awaited<ReturnType<typeof generateScenario>>;
  try {
    generated = await generateScenario(input, reportProgress);
  } catch (error) {
    return { ok: false, message: errorMessage(error) };
  }
  reportProgress?.("saving");
  const {campaign:metadata,dm,play}=campaignLobby(input,generated);
  const campaign:Campaign={...metadata,joinCode:uniqueJoinCode()};
  const token = randomUUID();
  const seatCode = inTransaction(() => {
    insertCampaign(campaign, null);
    saveCampaignPlay(campaign.id,play);
    const code = uniqueSeatCode(campaign.id);
    insertPlayer(dm, token, code);
    return code;
  });

  return { ok: true, session: { token, seatCode, state: buildState(dm) } };
}

app.post(
  "/api/campaigns/import",
  { bodyLimit: CAMPAIGN_ARCHIVE_LIMIT },
  async (request, reply) => {
    if (env.dmMode === "chatgpt" && !isLocalHostRequest(request)) {
      return reply.code(403).send({ error: "Import ChatGPT campaigns from the host machine." });
    }
    const result = importCampaign(request.body);
    if (!result.ok) return reply.code(400).send({ error: result.error });
    const { token, seatCode, player } = result;
    scheduleDecisionTimer(player.campaignId, getCampaignPlay(player.campaignId));
    return reply.code(201).send({ token, seatCode, state: buildState(player) });
  },
);

app.post("/api/join", async (request, reply) => {
  const input = JoinGameSchema.parse(request.body);
  const campaign = getCampaignByJoinCode(input.code);
  if (!campaign) {
    return reply.code(404).send({ error: "No game found with that code." });
  }

  if (input.seatCode) {
    const existing = getPlayerBySeatCode(campaign.id, input.seatCode);
    if (!existing) {
      return reply
        .code(404)
        .send({ error: "No seat matches that recovery code in this game." });
    }

    // Reclaiming rotates both credentials so the old device cannot keep
    // acting with a stale token, and the shared recovery code cannot be reused.
    const token = randomUUID();
    const seatCode = uniqueSeatCode(campaign.id);
    disconnectPlayer(campaign.id, existing.id);
    clearPlayerReady(campaign.id, existing.id);
    setPlayerToken(existing.id, token);
    setPlayerSeatCode(existing.id, seatCode);
    if (input.name && input.name !== existing.name) {
      setPlayerName(existing.id, input.name);
    }
    touchCampaign(campaign.id);
    const player = getPlayerById(existing.id) ?? existing;

    broadcast(campaign.id, {
      type: "players",
      players: getPlayers(campaign.id),
    });
    broadcastState(campaign.id);

    return { token, seatCode, state: buildState(player) };
  }

  const now = new Date().toISOString();
  const player: Player = {
    id: newId(),
    campaignId: campaign.id,
    name: input.name,
    role: "player",
    characterId: null,
    createdAt: now,
  };
  const token = randomUUID();
  const seatCode = uniqueSeatCode(campaign.id);
  insertPlayer(player, token, seatCode);

  broadcast(campaign.id, {
    type: "players",
    players: getPlayers(campaign.id),
  });
  syncLobbyReadiness(campaign.id);

  return { token, seatCode, state: buildState(player) };
});

app.get("/api/table", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  return buildState(auth.player);
});

app.get("/api/table/story/bestiary", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  return publicEnemyNames(auth.campaign.id);
});

app.get("/api/table/story/history", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { before, search, around } = z.object({
    before: z.string().min(1).max(128).optional(),
    search: z.string().trim().min(1).max(160).optional(),
    around: z.string().min(1).max(128).optional(),
  }).parse(request.query);
  const page = getStoryPage(auth.campaign.id, auth.player, search ? 20 : STORY_PAGE_SIZE, before, search, around);
  const present = transcriptView(auth.campaign.id);
  return { ...page, messages: page.messages.map(message => present(message, auth.player.role)) };
});

const partyLootResult = z.object({
  silverValue: z.number().int().positive().safe(),
  assignment: z.object({ recipient: z.string().nullable(), revision: z.number().int().positive().safe(),
    creditedTo: z.string().optional() }).optional(),
});

function partyLootEntry(message: ChatMessage) {
  if (message.role !== "assistant") return null;
  const parsed = partyLootResult.safeParse(message.toolEvents.find(({ name }) => name === "encounter_loot")?.result);
  if (!parsed.success) return null;
  const { silverValue, assignment } = parsed.data;
  return {
    messageId: message.id, createdAt: message.createdAt, silverValue,
    recipient: assignment?.recipient ?? null, revision: assignment?.revision ?? 0,
  };
}

app.get("/api/table/loot", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  return getLootMessages(auth.campaign.id).filter(m => canReadMessage(auth.player.id, auth.player.role, m.privateTo))
    .map(partyLootEntry).filter((entry) => entry !== null);
});

app.patch("/api/table/loot/:messageId", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can assign party treasure." });
  const { messageId } = z.object({ messageId: z.string().min(1).max(128) }).parse(request.params);
  const { characterId, revision } = z.object({
    characterId: z.string().min(1).max(128).nullable(), revision: z.number().int().nonnegative().safe(),
  }).parse(request.body);
  const campaignId = auth.campaign.id;
  const message = getMessage(campaignId, messageId);
  const entry = message && partyLootEntry(message);
  if (!message || !entry) return reply.code(404).send({ error: "That treasure is no longer in the campaign." });
  if (entry.revision !== revision) return reply.code(409).send({ error: "This treasure changed. Review the current assignment and try again." });
  const recipient = characterId ? getCharacterById(characterId) : null;
  if (characterId && recipient?.campaignId !== campaignId) {
    return reply.code(400).send({ error: "Choose a character from this campaign." });
  }
  const loot = message.toolEvents.find(({ name }) => name === "encounter_loot")!;
  const previousId = partyLootResult.parse(loot.result).assignment?.creditedTo;
  if (previousId && previousId === characterId) return reply.code(409).send({ error: "That hero already received this treasure." });
  const previous = previousId ? getCharacterById(previousId) : null;
  const debit = previous?.campaignId === campaignId && changeCoins(previous, -entry.silverValue * 10);
  if (previousId && !debit) return reply.code(409).send({ error: "The original recipient must have enough coins to return this treasure." });
  const credit = recipient && changeCoins(recipient, entry.silverValue * 10);
  if (recipient && !credit) return reply.code(409).send({ error: "That award exceeds the purse limit." });
  const assignment = { recipient: recipient?.name ?? null, revision: revision + 1 };
  loot.result = { ...partyLootResult.passthrough().parse(loot.result), assignment: { ...assignment, creditedTo: recipient?.id } };
  inTransaction(() => {
    if (debit) updateCharacter(debit);
    if (credit) updateCharacter(credit);
    updateMessageToolEvents(message);
    touchCampaign(campaignId);
  });
  broadcastState(campaignId);
  broadcast(campaignId, ({ playerId, role }) => canReadMessage(playerId, role, message.privateTo) ? { type: "party-loot" } : null);
  return { ...entry, ...assignment };
});

const sceneImages = registerSceneImageRoutes(app, { authenticate, unauthorized, canReadMessage, broadcast });

const NarrationRequestSchema = z.object({
  voice: z.custom<NarratorVoice>(isNarratorVoice, "Choose a narrator voice."),
  prefetch: z.literal(true).optional(),
  source: z.union([
    z.object({ warm: z.literal(true) }).strict(),
    z.object({ preview: z.literal(true), scene: z.custom<NarratorSample>(
      value => typeof value === "string" && Object.hasOwn(narratorSamples, value)).optional() }).strict(),
    z.object({ reminder: z.literal(true), part: z.number().int().nonnegative() }).strict(),
    z.object({ opening: z.literal(true) }).strict(),
    z.object({ messageId: z.string().min(1).max(128), part: z.number().int().nonnegative() }).strict(),
  ]),
});

app.post("/api/table/narration", { bodyLimit: 1024 }, async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const sharedMode = () => sharesNarration(getCampaignPlay(auth.campaign.id).session);
  const audioIsShared = () => auth.player.role !== "dm" && sharedMode();
  const sharedAudioError = { error: "Narration is playing from the DM’s screen." };
  if (audioIsShared()) return reply.code(403).send(sharedAudioError);
  const { voice, source, prefetch } = NarrationRequestSchema.parse(request.body);
  if ("warm" in source) {
    for (const client of connections.get(auth.campaign.id) ?? [])
      if (client.playerId === auth.player.id) client.warmVoice = {voice,until:Date.now()+120_000};
    prepareNarrator();
    pendingVoiceWarmup.get(auth.campaign.id)?.();
    return reply.code(204).send();
  }
  if ("opening" in source) {
    const play = getCampaignPlay(auth.campaign.id);
    const { pendingOpening, plan, session, narrative } = play;
    if (!prefetch) return reply.code(404).send({ error: "There is no story narration for this passage." });
    const parts = pendingOpening ? storyNarration(openingBackdrop(openingForDetail(pendingOpening,plan,session.storyDetail))).slice(0, narrationPrefetchParts) : [];
    // Warm only deterministic, public first clips. Playback still requires
    // a delivered message; a suggestion is never evidence for an action.
    const decision = session.decision;
    if (!pendingOpening && plan && decision && !session.partyScenes?.length && !decision.suggestionAudiences) {
      const party = getCharacters(auth.campaign.id);
      const hero = decision.playerId ? party.find(h => h.playerId === decision.playerId) : party.length === 1 ? party[0] : undefined;
      if (hero?.playerId && heroStatus(hero) === "standing") for (const [index,intent] of decision.suggestions.entries()) {
        if (decision.suggestionChecks?.[index] || parts.length >= 2) continue;
        const progress = campaignProgress(play);
        const name = characterNarrationName(hero,party);
        const completedStations=settledPuzzles(narrative,progress);
        const settled = unavailableStations(plan,narrative,completedStations);
        if (plan.length==="one-off" && climaxResolved(auth.campaign.id,play)) {
          const choice = victoryDecision(plan,narrative,campaignStoryStages(plan,progress),progress,true,party.flatMap(h=>h.playerId?[h.playerId]:[]));
          if (choice?.suggestions.includes(intent)) {
            const route = plan.mainStory.climax?.routes?.find(r=>r.objective?.commands[0]===intent);
            const line = route?.objective && objectivePassage(intent,route.objective,name);
            if (line) parts.push(storyNarration(line)[0]);
            continue;
          }
        }
        const move = preparedMove(plan,progress.currentAreaId,intent,settled,narrative?.mechanisms,undefined,completedStations);
        if (move) {
          const passage = preparedPassage(plan.preparation!.puzzles[move.index],move,name);
          if (passage) parts.push(storyNarration(passage)[0]);
          continue;
        }
        const controls = plan.preparation?.puzzles.filter((p,i) => p.areaId === progress.currentAreaId && !settled.has(i));
        const clue = controls?.length === 1 && writtenClue(controls[0],intent,name);
        if (clue && !superseded(narrative,clue.finding)) {
          const first = storyNarration(clue.quote)[0];
          if (first) parts.push(first);
          continue;
        }
        const observation = preparedObservation(plan,progress.currentAreaId,narrative,intent,
          name,undefined,party.flatMap(h => h.playerId ? [h.playerId] : []));
        if (observation) parts.push(storyNarration(observation.text)[0]);
      }
    }
    if (!pendingOpening && !parts.length) {
      // A throwaway preview occupies the single synthesis worker just when
      // the first real response is ready. Load the model without queuing it.
      prepareNarrator();
      return reply.code(202).send();
    }
    if (!parts.length) return reply.code(404).send({ error: "There is no story narration for this passage." });
    for (const part of parts) {
      void renderNarration(spokenNames(part, plan, narrative?.pronunciations), voice, { prefetch })?.catch((error) => request.log.warn(error, "Kokoro opening prefetch failed"));
    }
    return reply.code(202).send();
  }
  const draft = prefetch || (auth.player.role === "dm" && sharedMode()) ? narrationDrafts.get(auth.campaign.id) : undefined;
  const saved = "messageId" in source ? getMessage(auth.campaign.id, source.messageId) : null;
  const play = getCampaignPlay(auth.campaign.id);
  let text: string | undefined;
  if ("preview" in source) {
    text = narratorSamples[source.scene ?? "Dialogue"];
  } else if ("reminder" in source) {
    text = storyReminder(play, auth.player.id, auth.player.role === "dm", rosterIds(getPlayers(auth.campaign.id)))[source.part];
  } else {
    text = saved ? (!saved.privateTo || (saved.sharedScene && auth.player.role==="dm" && play.session.shareSceneNarration && sharedMode())
      ? saved.narration?.[source.part] : undefined)
      : draft?.messageId === source.messageId && (prefetch || source.part === 0) ? draft.parts[source.part] : undefined;
  }
  if (!text) return reply.code(404).send({ error: "There is no story narration for this passage." });

  const timing:NarrationTiming = {};
  const started=performance.now();
  const report=(ok:boolean)=> {
    if ("messageId" in source) logPlay(auth.campaign.id,source.messageId,"audio",{
      part:source.part,prefetch,ok,elapsedMs:performance.now()-started,characters:text.length,
      cached:timing.source==="cache",shared:timing.source==="shared",queueMs:timing.queueMs,
      modelMs:timing.modelMs,synthesisMs:timing.synthesisMs,
    });
  };
  const audio = renderNarration("preview" in source ? text : spokenNames(text, play.plan, play.narrative?.pronunciations), voice, { prefetch,timing });
  if (audio) void audio.then(()=>report(true),()=>report(false));
  else report(false);
  if (!audio) return reply.code(503).send({ error: "The host’s narrator is busy. Try again in a moment." });
  if (prefetch) {
    // The playback request shares the same in-flight render, or gets the
    // cached clip if it has already finished. Don't send audio twice.
    void audio.catch((error) => request.log.warn(error, "Kokoro narration prefetch failed"));
    return reply.code(202).send();
  }
  try {
    const bytes = await audio;
    if (audioIsShared()) return reply.code(403).send(sharedAudioError);
    reply.header("Server-Timing", [`voice;desc="${timing.source}"`, ...Object.entries(timing)
      .flatMap(([key,value]) => typeof value === "number" ? [`${key};dur=${value.toFixed(1)}`] : [])].join(", "));
    return reply.type("audio/wav").header("Cache-Control", "no-store").send(bytes);
  } catch (error) {
    request.log.error(error, "Local narration failed");
    return reply.code(503).send({
      error: voice.startsWith("st_") ? "Supertonic couldn’t generate audio. Choose a Kokoro voice or check the host setup."
        : "Kokoro couldn’t generate audio on the host. The first use requires an internet connection to download the model.",
    });
  }
});

app.post("/api/table/narration/clip", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the DM can share playback progress." });
  const {metrics,...clip} = z.object({
    metrics:z.object({
      gapMs:z.number().nonnegative().optional(),betweenMessages:z.boolean(),
      headersMs:z.number().nonnegative(),bufferMs:z.number().nonnegative(),waitMs:z.number().nonnegative(),
    }).optional(),
    messageId: z.string().min(1).max(128),
    part: z.number().int().nonnegative(),
    durationMs: z.number().positive().max(120_000),
    offsetMs: z.number().min(0).max(120_000).optional(),
    rate: z.union([z.literal(0), z.number().min(.75).max(1.5)]).optional(),
  }).refine(value => (value.offsetMs ?? 0) <= value.durationMs).parse(request.body);
  const { id } = auth.campaign;
  logPlay(id,clip.messageId,"playback",{part:clip.part,durationMs:clip.durationMs,paused:clip.rate===0,...metrics});
  const playback = sharedNarration.get(id);
  const draft = narrationDrafts.get(id);
  const active = playback?.messageId === clip.messageId ? playback
    : draft?.messageId === clip.messageId && clip.part === 0 ? draft : undefined;
  if (active && sharesNarration(getCampaignPlay(id).session) && (!active.clip || active.clip.clip.part <= clip.part)) {
    active.clip = { clip, startedAt: Date.now() };
    broadcast(id, ({ role }) => role === "player" ? { type: "narration-clip", clip } : null);
  }
  return reply.code(204).send();
});

app.post("/api/table/narration/finished", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the DM can finish shared narration." });
  const { messageId } = z.object({ messageId: z.string().min(1).max(128) }).parse(request.body);
  const playback = sharedNarration.get(auth.campaign.id);
  if (playback?.messageId === messageId) playback.finish();
  return reply.code(204).send();
});

app.patch("/api/table/narration-settings", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the DM can change table narration." });
  const { dmOnlyNarration, shareSceneNarration } = z.object({
    dmOnlyNarration: z.boolean(), shareSceneNarration:z.boolean().optional(),
  }).parse(request.body);
  const play = getCampaignPlay(auth.campaign.id);
  play.session.dmOnlyNarration = dmOnlyNarration;
  if (shareSceneNarration!==undefined) play.session.shareSceneNarration=shareSceneNarration;
  commitPlayUpdate(auth.campaign.id, play, []);
  if (!sharesNarration(play.session)) sharedNarration.get(auth.campaign.id)?.finish();
  return { dmOnlyNarration };
});

app.patch("/api/table/stream-mode", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change Stream mode." });
  }
  const { enabled } = z.object({ enabled: z.boolean() }).parse(request.body);
  const play = getCampaignPlay(auth.campaign.id);
  if (enabled !== Boolean(play.session.streamMode)) {
    play.session.streamMode = enabled;
    commitPlayUpdate(auth.campaign.id, play, []);
    if (!sharesNarration(play.session)) sharedNarration.get(auth.campaign.id)?.finish();
  }
  return { enabled };
});

app.patch("/api/table/progress", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const parsed = CampaignProgressCommandSchema.safeParse(request.body);
  const pinOnly = parsed.success && parsed.data.kind === "pin-quest";
  if (auth.player.role !== "dm" && !pinOnly) {
    return reply.code(403).send({ error: "Only the host can update campaign progress." });
  }
  const campaignId = auth.campaign.id;
  const play = getCampaignPlay(campaignId);
  const blocked = pinOnly ? play.session.status !== "active" && "Pin a lead during an active session."
    : playBlocked(campaignId, true);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId) || (!pinOnly && getCombat(campaignId)?.active)) {
    return reply.code(409).send({ error: pinOnly ? "Wait for the current action to resolve." : "Update the journal during free play." });
  }
  const command = parsed.success ? parsed.data : CampaignProgressCommandSchema.parse(request.body);
  const result = applyProgressCommand(play, command, getCharacters(campaignId));
  if (!result.ok) return reply.code(409).send({ error: result.error });
  const ending = campaignConclusion(play, result.progress);
  if (play.plan && ending && ending !== campaignConclusion(play)) {
    const stages = campaignStoryStages(play.plan, result.progress);
    const checkpoint = result.progress.storyCheckpoints?.find((entry) => entry.index === stages.length - 1);
    const error = endingError(play, result.progress, stages, ending, checkpoint?.route, checkpoint?.evidence, climaxResolved(campaignId,play),
      { confirmed: auth.player.role === "dm" && command.kind === "quest-status" &&
          command.questId === play.progress?.quests[0]?.id && command.status === ending ? ending : undefined });
    if (error) return reply.code(409).send({ error });
  }
  const returning = command.kind === "travel" && play.progress?.visitedAreaIds.includes(command.areaId);
  if (command.kind==="travel") {
    const crossing=arrive(play,result.progress,getCharacters(campaignId),rosterIds(getPlayers(campaignId)));
    if (crossing.length) result.log+=` ${crossing.join(" ")}`;
  } else play.progress=result.progress;
  if (pinOnly) {
    commitPlayUpdate(campaignId, play, []);
    return playView(play, auth.player.id, auth.player.role);
  }
  const recap = command.kind === "travel" && play.plan && !play.session.partyScenes?.length && !ending &&
    arrivalBrief(play.plan,play.narrative ??= emptyMemory(),command.areaId,rosterIds(getPlayers(campaignId)),
      !returning,settledPuzzles(play.narrative,result.progress),returning ? getStoryPage(campaignId,null,STORY_PAGE_SIZE).messages : []);
  const choice=returning && !ending && play.plan?.length==="one-off" && !play.session.partyScenes?.length &&
    !play.session.decision && victoryDecision(play.plan,play.narrative,campaignStoryStages(play.plan,result.progress),
      result.progress,climaxResolved(campaignId,play),rosterIds(getPlayers(campaignId)));
  const cue = [...(recap ? [recap.reminder] : []),
    ...(choice ? [choice.question] : recap && !play.session.decision ? [recap.question] : [])];
  if(command.kind==="travel" && returning && !ending && !play.session.partyScenes?.length) {
    const reminder=siteReturn(play.plan,result.progress,command.areaId);
    if(reminder) cue.unshift(reminder);
  }
  if (command.kind==="travel" && !returning && !ending && !play.session.partyScenes?.length) {
    const players=getPlayers(campaignId);
    const menu=firstArrival(play,rosterIds(players),recap || undefined);
    if (menu && openDecision(play,menu,players,true)) {
      const area=play.plan?.areas.find(a=>a.id===command.areaId);
      if (area && play.plan) cue.unshift(arrivalForDetail(arrivalDescription(play.plan,area),area,play.session.storyDetail));
      if (!cue.includes(menu.question)) cue.push(menu.question);
    }
  }
  const log = [result.log,...cue].join("\n\n");
  const arrival = command.kind === "travel" ? result.log.replace(/^\*\*Travel\.\*\* /, "") : "";
  const message = dmMessage(campaignId, log, arrival ? [arrival,...cue] : []);
  if (command.kind === "enchantment-event" || command.kind === "scene-magic-event") message.privateTo = [auth.player.id];
  if (result.toolEvent) message.toolEvents = [result.toolEvent];
  commitPlayUpdate(campaignId, play, message, result.character);
  // Clock advancement can change supplies on any hero, even without a direct target.
  if (!result.character && (command.kind === "advance-time" || command.kind === "travel")) broadcastState(campaignId);
  if (arrival) sceneImages.illustrateAutomatically(campaignId, message.id, arrival);
  return playView(play, auth.player.id, auth.player.role);
});

function openSession(campaignId: string, play: CampaignPlay, pendingOpening: string): void {
  play.originalOpening=pendingOpening;
  pendingOpening=openingForDetail(pendingOpening,play.plan,play.session.storyDetail);
  setPlayClock(play,true);
  play.session.status = "active";
  delete play.pendingOpening;
  play.openingDecision ??= play.pendingOpeningDecision ?? legacyOpeningDecision(pendingOpening);
  play.pendingOpeningDecision = play.openingDecision;
  const characters = new Map(getCharacters(campaignId).map((character) => [character.id, character]));
  const party = getPlayers(campaignId).flatMap(({ role, characterId }) => {
    const character = role === "player" && characterId ? characters.get(characterId) : undefined;
    return character ? [character] : [];
  });
  const content = openingWithParty(pendingOpening, party,play.session.storyDetail);
  const scene=pendingOpening.split("**Opening scene**")[1]?.trim();
  if (play.plan && scene && play.session.number===1)
    rememberOpening(play.plan,play.narrative ??= emptyMemory(),scene,viewpoint(play.plan,play.plan.openingAreaId,party).witnesses,
      pendingOpening.split("**Opening scene**")[0]);
  const opening = dmMessage(campaignId, content, storyNarration(content));
  const playback = waitForNarration(opening, play);
  if (playback) {
    resolving.add(campaignId);
    broadcastTurn(campaignId);
  } else {
    updateAutomaticDecision(campaignId, play);
  }
  try {
    commitPlayUpdate(campaignId, play, opening);
  } catch (error) {
    sharedNarration.get(campaignId)?.finish();
    resolving.delete(campaignId);
    broadcastTurn(campaignId);
    throw error;
  }
  clearLobbyReadiness(campaignId);
  broadcast(campaignId, { type: "lobby-readiness", lobby: lobbyView(campaignId) });
  if (playback) void playback.then(() => {
    resolving.delete(campaignId);
    broadcastTurn(campaignId);
  }).catch((error) => app.log.error(error, "Could not open the first decision"));
  const restored = getCombat(campaignId);
  if (restored && hasReadyContinuation(restored) && !pendingCombatReaction(restored)) {
    const resume = () => runAutomaticTurns(campaignId, combatTurn(restored).id);
    if (playback) void playback.then(resume).catch((error) => app.log.error(error, "Could not resume the combat handoff"));
    else void resume();
  }
  const [backdrop, hook] = pendingOpening.split(openingHookSeparator, 2);
  const setting = backdrop.split("**Opening scene**\n\n").at(-1);
  sceneImages.illustrateAutomatically(campaignId, opening.id, [setting, hook].filter(Boolean).join("\n\n"));
}

app.patch("/api/table/ready", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { campaign, player } = auth;
  if (player.role !== "player") {
    return reply.code(403).send({ error: "Only players mark themselves ready." });
  }
  const { ready } = z.object({ ready: z.boolean() }).parse(request.body);
  const play = getCampaignPlay(campaign.id);
  if (play.session.status !== "lobby") {
    return reply.code(409).send({ error: "Readiness can only be changed in the waiting room." });
  }
  if (ready && !player.characterId) {
    return reply.code(409).send({ error: "Set up your character before marking yourself ready." });
  }
  if (ready && !play.pendingOpening) {
    return reply.code(409).send({ error: "The opening scene is missing." });
  }
  if (ready) {
    let lobby = lobbyReadiness.get(campaign.id);
    if (!lobby) {
      lobby = { ready: new Set() };
      lobbyReadiness.set(campaign.id, lobby);
    }
    lobby.ready.add(player.id);
    syncLobbyReadiness(campaign.id);
  } else {
    clearPlayerReady(campaign.id, player.id);
  }
  return reply.code(204).send();
});

function sessionRecapSnapshot(campaignId: string, play: CampaignPlay) {
  const progress = campaignProgress(play);
  const combat = getCombat(campaignId);
  const decision = play.session.decision;
  return {
    number: play.session.number,
    pausedAt: new Date().toISOString(),
    location: play.plan?.areas.find(({ id }) => id === progress.currentAreaId)?.name ?? null,
    openQuests: progress.quests.filter(({ status }) => status === "active").map(({ title }) => title),
    pendingDecision: decision?.question ?? null,
    ...(decision?.playerId === null && !decision.scene && !decision.targeted ? { partyDecision: true as const } : {}),
    combatRound: combat?.active ? combat.round : null,
    latestOutcome: progress.exploration.at(-1)?.text ?? null,
  };
}

function publicRecapPreview(recap: ReturnType<typeof sessionRecapSnapshot>) {
  const { pausedAt, ...fields } = recap;
  const publicFields = { ...fields, pendingDecision: recap.partyDecision ? recap.pendingDecision : null };
  const reviewId = createHash("sha256").update(JSON.stringify(publicFields)).digest("hex");
  return { ...publicFields, pausedAt, reviewId };
}

app.get("/api/table/session/recap-preview", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can preview the session recap." });
  const play = getCampaignPlay(auth.campaign.id);
  if (play.session.status !== "active") return reply.code(409).send({ error: "Only an active session can be paused." });
  return publicRecapPreview(sessionRecapSnapshot(auth.campaign.id, play));
});

app.patch("/api/table/session", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can start, pause, or resume a session." });
  }
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId)) {
    return reply.code(409).send({ error: "Wait for the current action to resolve." });
  }
  const { status, recapReviewId } = z.object({
    status: z.enum(["active", "paused"]),
    recapReviewId: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).parse(request.body);
  const play = getCampaignPlay(campaignId);
  if (play.session.status === "lobby") {
    if (status === "active") {
      const { pendingOpening } = play;
       if (!pendingOpening) return reply.code(409).send({ error: "The opening scene is missing." });
       openSession(campaignId, play, pendingOpening);
    }
    return playView(getCampaignPlay(campaignId), auth.player.id, auth.player.role);
  }
  if (status !== play.session.status) {
    const { number, recaps } = play.session;
    const activeCombat = getCombat(campaignId);
    const recap = recaps?.find((recap) => recap.number === number) ?? sessionRecapSnapshot(campaignId, play);
    if (status === "paused") {
      if (recapReviewId && publicRecapPreview(recap).reviewId !== recapReviewId) {
        return reply.code(409).send({ error: "The recap changed. Close this preview and review it again before pausing." });
      }
      if (expireDecision(campaignId, play)) {
        return reply.code(409).send({ error: "Time ran out. Wait for the decision to resolve before pausing." });
      }
      const decision = play.session.decision;
      if (decision?.timer && "endsAt" in decision.timer) {
        decision.timer = { remainingMs: Math.max(0, decision.timer.endsAt - Date.now()) };
      }
      play.session.recaps = [...(play.session.recaps ?? []), recap].slice(-30);
      setPlayClock(play,false);
      play.session.status = status;
      commitPlayUpdate(campaignId, play, dmMessage(campaignId, `**Session ${number} paused.**`));
    } else {
      resolving.add(campaignId);
      broadcastTurn(campaignId);
      try {
        const previousPause = recaps?.find((entry) => entry.number === number - 1)?.pausedAt;
        const recapText = await describeSessionRecap(
          getRecapHistory(campaignId, previousPause),
          recap.partyDecision ? recap : { ...recap, pendingDecision: null },
          getCharacters(campaignId),
          previousPause,
          play.session.storyLanguage,
        );
        const summary = !campaignConclusion(play) && unverifiedEnding(recapText)
          ? storyReminder(play, auth.player.id, true, rosterIds(getPlayers(campaignId))).join(" ") || "The adventure continues."
          : recapText;
        const updated = getCampaignPlay(campaignId);
        setPlayClock(updated,true);
        updated.session = { ...updated.session, number: number + 1, status };
        const decision = updated.session.decision;
        if (decision?.timer && "remainingMs" in decision.timer) {
          decision.timer = { endsAt: Date.now() + decision.timer.remainingMs };
        }
        commitPlayUpdate(campaignId, updated, dmMessage(campaignId, `**Session ${number + 1} resumed.**\n\n${summary}`,
          Date.now() - Date.parse(recap.pausedAt) >= 30 * 60_000 ? storyNarration(summary).slice(0, 3) : []));
         if (activeCombat?.turn?.readyQueue || hasReadyContinuation(activeCombat) ||
           activeCombat?.combatants[activeCombat.turnIndex]?.surprised) {
           await runAutomaticTurns(campaignId);
         }
        return playView(updated, auth.player.id, auth.player.role);
      } finally {
        releaseTurn(campaignId);
      }
    }
  }
  return playView(play, auth.player.id, auth.player.role);
});

app.post("/api/table/story/restart", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can restart the story." });
  }
  // Older clients sent a choice of edition. All restarts now refresh library content.
  z.object({latest:z.boolean().optional()}).strict().parse(request.body ?? {});
  const { id: campaignId } = auth.campaign;
  if (resolving.has(campaignId)) {
    return reply.code(409).send({ error: "Wait for the current action to resolve." });
  }
  const play = getCampaignPlay(campaignId);
  const library=play.plan && (play.plan.prepared || preparedSource(play.plan));
  if (play.session.status === "lobby" && !library) return reply.code(204).send();
  const opening = getMessages(campaignId).find(({ role, privateTo, content }) =>
    role === "assistant" && !privateTo && /^\*\*(?:The world|Opening scene)\*\*\r?\n/i.test(content));
  if (!play.plan || (!opening && !play.originalOpening && !play.pendingOpening)) {
    return reply.code(409).send({ error: "This campaign has no saved opening scene to restart from." });
  }

  const { streamMode, dmOnlyNarration, difficulty, decisionTimeSeconds, decisionLeaderLimit, splitSceneTurns, storyDetail, storyLanguage, disruptiveActions, manualInitiative, playerExperience, storyRun = 1 } = play.session;
  const progress = campaignProgress(play);
  const savedOpening=play.originalOpening ?? play.pendingOpening ?? openingWithParty(opening!.content, []);
  let fresh:CampaignPlay|undefined;
  if(library) {
    const source=refreshAdventure(play.plan,auth.campaign);
    if(!source) return reply.code(409).send({error:"No compatible library edition was found. Your story is unchanged."});
    const prepared=prepareAdventure(source.input,source.scenario);
    fresh=campaignLobby(source.input,prepared).play;
  }
  const startingQuest = fresh?.progress?.quests[0] ?? progress.quests[0];
  const restarted: CampaignPlay = {
    plan: fresh?.plan ?? play.plan,
    authoring: fresh ? fresh.authoring : play.authoring,
    session: { number: 1, storyRun: storyRun + 1, status: "lobby", decision: null, streamMode, dmOnlyNarration, difficulty, decisionTimeSeconds, decisionLeaderLimit, splitSceneTurns, storyDetail, storyLanguage, disruptiveActions, manualInitiative, playerExperience },
    pendingOpening: fresh?.pendingOpening ?? savedOpening,
    openingDecision: fresh ? fresh.openingDecision : play.openingDecision ?? legacyOpeningDecision(savedOpening),
  };
  restarted.session.shareSceneNarration=play.session.shareSceneNarration;
  restarted.progress = {
    ...campaignProgress(restarted),
    revision: progress.revision + 1,
    quests: startingQuest ? [{ id: startingQuest.id, title: startingQuest.title, status: "active" }] : [],
  };
  inTransaction(() => {
    deleteCampaignMessages(campaignId);
    clearStoryTurn(campaignId);
    saveCombat(campaignId, null);
    for (const hero of getCharacters(campaignId)) {
      const start = getCharacterStart(hero.id);
      updateCharacter(restartCampaignCharacter(hero, campaignEntryLevel(restarted) ?? start?.level ?? 1, start));
    }
    saveCampaignPlay(campaignId, restarted);
    if(fresh && startingQuest) updateCampaignPremise(campaignId,startingQuest.title);
    updateCampaignSummary(campaignId, startingQuest ? `Quest: ${startingQuest.title}` : "");
  });
  clearDecisionTimer(campaignId);
  clearLobbyReadiness(campaignId);
  broadcast(campaignId, ({ playerId }) => {
    const player = getPlayerById(playerId);
    return player ? { type: "snapshot", state: buildState(player) } : null;
  });
  return reply.code(204).send();
});

app.patch("/api/table/decision-settings", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change the response timer settings." });
  }
  const { seconds } = z.object({ seconds: DecisionTimeSecondsSchema }).parse(request.body);
  const play = getCampaignPlay(auth.campaign.id);
  play.session.decisionTimeSeconds = seconds;
  commitPlayUpdate(auth.campaign.id, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/decision-leader-limit", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can change the shared prompt leader limit." });
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId)) return reply.code(409).send({ error: "Wait for the current prompt to resolve." });
  const { limit } = z.object({ limit: DecisionLeaderLimitSchema }).parse(request.body);
  const play = getCampaignPlay(campaignId);
  const switching=individual(play)!==(limit==="individual");
  const pending=play.session.decision;
  if (switching && getCombat(campaignId)?.active)
    return reply.code(409).send({error:"Wait until combat ends before changing exploration turns."});
  if (switching && pending && (pending.answers.length || pending.rotation?.choices.length || pending.skillCheck ||
      pending.playerId || pending.targeted || pending.timer))
    return reply.code(409).send({error:"Finish the current decision before switching turn modes."});
  play.session.decisionLeaderLimit = limit;
  if (switching) {
    const players=getPlayers(campaignId);
    setPartyScenes(play.session,play.session.partyScenes,players);
    play.session.decision=null;
    if (pending && !focusNextHero(play,players,getCharacters(campaignId))) {
      const {scene,question,suggestions,suggestionChecks,suggestionAudiences}=pending;
      if (!openDecision(play,{playerId:null,scene,question,suggestions,suggestionChecks,suggestionAudiences},players,pending.automatic))
        return reply.code(409).send({error:"Finish this decision before changing exploration turns."});
    }
  }
  updateAutomaticDecision(campaignId, play);
  commitPlayUpdate(campaignId, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/difficulty", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change the campaign difficulty." });
  }
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId)) {
    return reply.code(409).send({ error: "Wait for the current action to resolve before changing difficulty." });
  }
  const { difficulty } = z.object({ difficulty: CampaignDifficultySchema }).parse(request.body);
  const play = getCampaignPlay(campaignId);
  play.session.difficulty = difficulty;
  commitPlayUpdate(campaignId, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/split-scene-turns", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can change split-party pacing." });
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId)) return reply.code(409).send({ error: "Wait for the current action to resolve before changing split-party pacing." });
  const { splitSceneTurns } = z.object({ splitSceneTurns: SplitSceneTurnsSchema }).parse(request.body);
  const play = getCampaignPlay(campaignId);
  play.session.splitSceneTurns = splitSceneTurns;
  commitPlayUpdate(campaignId, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/initiative-settings", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change initiative settings." });
  }
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId)) return reply.code(409).send({ error: "Wait for the current action to resolve." });
  const { manualInitiative } = z.object({ manualInitiative: z.boolean() }).parse(request.body);
  const play = getCampaignPlay(campaignId);
  play.session.manualInitiative = manualInitiative;
  commitPlayUpdate(campaignId, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/story-detail", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change the story detail." });
  }
  const { storyDetail } = z.object({ storyDetail: StoryDetailSchema }).parse(request.body);
  const play = getCampaignPlay(auth.campaign.id);
  play.session.storyDetail = storyDetail;
  commitPlayUpdate(auth.campaign.id, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/story-language", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change the story language." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "Wait for the current action to resolve before changing the story language." });
  }
  const { storyLanguage } = z.object({ storyLanguage: StoryLanguageSchema }).parse(request.body);
  const play = getCampaignPlay(auth.campaign.id);
  play.session.storyLanguage = storyLanguage;
  commitPlayUpdate(auth.campaign.id, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/player-experience", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change the campaign's player experience setting." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "Wait for the current action to resolve before changing this setting." });
  }
  const { playerExperience } = z.object({ playerExperience: PlayerExperienceSchema }).parse(request.body);
  const play = getCampaignPlay(auth.campaign.id);
  play.session.playerExperience = playerExperience;
  commitPlayUpdate(auth.campaign.id, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.patch("/api/table/disruptive-actions", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can change player input settings." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "Wait for the current action to resolve before changing this setting." });
  }
  const { disruptiveActions } = z.object({ disruptiveActions: DisruptiveActionsSchema }).parse(request.body);
  const play = getCampaignPlay(auth.campaign.id);
  play.session.disruptiveActions = disruptiveActions;
  commitPlayUpdate(auth.campaign.id, play, []);
  return playView(play, auth.player.id, auth.player.role);
});

app.post("/api/table/decisions", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can request a decision." });
  }
  const campaignId = auth.campaign.id;
  const play = getCampaignPlay(campaignId);
  if (play.session.status !== "active" || resolving.has(campaignId) || getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Ask for decisions during active free play." });
  }
  if (play.session.decision && !emptyAutomaticDecision(play.session.decision)) {
    return reply.code(409).send({ error: "A player decision is already pending." });
  }
  const input = RequestDecisionSchema.parse(request.body);
  if (play.session.disruptiveActions==="guided" && !input.suggestions.length)
    return reply.code(400).send({error:"Offer at least one choice while custom actions are disabled."});
  if (input.suggestionChecks && input.suggestionChecks.length !== input.suggestions.length) {
    return reply.code(400).send({ error: "Provide one suggestionChecks entry per suggestion." });
  }
  if (!openDecision(play, input, getPlayers(campaignId))) {
    if (input.suggestionAudiences) return reply.code(400).send({ error: "Provide one suggestion audience per option, using only eligible seats for this prompt." });
    if (input.scene || input.responders) return reply.code(400).send({ error: "Select eligible players from the same scene." });
    return input.playerId === null
      ? reply.code(409).send({ error: "There are no player seats at the table." })
      : reply.code(404).send({ error: "Player seat not found." });
  }
  commitPlayUpdate(campaignId, play, []);
  return reply.code(201).send(playView(play, auth.player.id, auth.player.role));
});

app.delete("/api/table/decisions/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can withdraw a decision." });
  }
  const campaignId = auth.campaign.id;
  const play = getCampaignPlay(campaignId);
  const { id } = request.params as { id: string };
  if (play.session.decision?.id !== id) {
    return reply.code(409).send({ error: "This decision is no longer pending." });
  }
  if (play.session.status !== "active" || resolving.has(campaignId)) {
    return reply.code(409).send({ error: "Withdraw the decision during active free play." });
  }
  if (expireDecision(campaignId, play)) {
    return reply.code(409).send({ error: "Time ran out before the decision could be withdrawn." });
  }
  const subject = play.session.decision.skillCheck ? "skill check" : "decision";
  const paused=play.session.decision;
  withdrawCheck(play);
  play.session.decision = paused.nearbyReturn && paused.skillCheck ?
    resumeNearby(paused.nearbyReturn,paused.skillCheck.round,paused.scene) : null;
  commitPlayUpdate(campaignId, play, dmMessage(campaignId, `The host withdrew the pending ${subject}.`));
  syncAutomaticDecision(campaignId);
  return playView(getCampaignPlay(campaignId), auth.player.id, auth.player.role);
});

function submitDecisionAnswer(request: FastifyRequest, reply: FastifyReply, hostPass: boolean) {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (hostPass && auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can pass for another player." });
  }
  const { id } = request.params as { id: string };
  const playerId = hostPass ? z.object({ playerId: z.string().min(1) }).parse(request.body).playerId : auth.player.id;
  const input = hostPass ? { kind: "pass" as const } : AnswerDecisionSchema.parse(request.body);
  // Keep the field in the save format for pending answers from older tables.
  // Never downgrade an older client's private submission to a public action.
  if ("secret" in input && input.secret) {
    return reply.code(409).send({ error: "Private actions are disabled. Your answer was not submitted. Refresh before choosing a public action." });
  }
  return collectDecisionAnswer(auth, reply, id, playerId, input, hostPass);
}

function saveDecisionResponse(auth: Auth, reply: FastifyReply, play: CampaignPlay, decision: PlayerDecision) {
  const campaignId = auth.campaign.id;
  if (decision.answers.length < decisionPlayerIds(decision).length ||
    (decision.rotation && decisionGroups(decision).length>1 && decision.rotation.choices.length < decision.rotation.followerIds.length)) {
    commitPlayUpdate(campaignId, play, []);
  } else {
    finishDecision(campaignId, play, decision);
    play = getCampaignPlay(campaignId);
  }
  return reply.code(202).send(playView(play, auth.player.id, auth.player.role));
}

function collectDecisionFollow(auth: Auth, reply: FastifyReply, play: CampaignPlay, decision: PlayerDecision, playerId: string, leaderId: string | null) {
  const rotation = decision.rotation;
  if (!rotation?.followerIds.includes(playerId)) {
    return reply.code(403).send({ error: "Only waiting players in this scene can choose whom to follow." });
  }
  if (leaderId !== null && (rotation.battle ? leaderId!==decision.partyPlayerIds[0] : !decision.partyPlayerIds.includes(leaderId))) {
    return reply.code(400).send({ error: "Choose a player leading this prompt." });
  }
  if (decisionGroups(decision).length<2) {
    return reply.code(409).send({error:"Wait for a travel choice before choosing a group."});
  }
  if (play.session.status !== "active" || resolving.has(auth.campaign.id) || getCombat(auth.campaign.id)?.active) {
    return reply.code(409).send({ error: "Choose whom to follow during active free play." });
  }
  if (expireDecision(auth.campaign.id, play)) {
    return reply.code(409).send({ error: "Time ran out before this choice arrived." });
  }
  if (rotation.choices.some((choice) => choice.playerId === playerId)) {
    return reply.code(409).send({ error: "This player has already chosen." });
  }
  rotation.choices.push({ playerId, leaderId });
  return saveDecisionResponse(auth, reply, play, decision);
}

function collectDecisionAnswer(auth: Auth, reply: FastifyReply, id: string, playerId: string, input: AnswerDecisionInput, hostPass = false) {
  const campaignId = auth.campaign.id;
  const play = getCampaignPlay(campaignId);
  const decision = play.session.decision;
  if (decision?.id !== id) {
    return reply.code(409).send({ error: "This decision is no longer pending." });
  }
  if (hostPass && decision.rotation?.followerIds.includes(playerId)) {
    return collectDecisionFollow(auth, reply, play, decision, playerId, null);
  }
  const playerIds = decisionPlayerIds(decision);
  if (!playerIds.includes(playerId)) {
    return reply.code(403).send({ error: "This decision belongs to another player." });
  }
  if (play.session.status !== "active" || resolving.has(campaignId) || getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Answer decisions during active free play." });
  }
  if (expireDecision(campaignId, play)) {
    return reply.code(409).send({ error: "Time ran out before this answer arrived." });
  }
  if (decision.skillCheck) {
    const prompt = decision.skillCheck;
    const roller = prompt.others?.find(o=>o.playerId === playerId) ?? prompt;
    const { characterId, pendingRoll } = roller;
    const { check, round } = prompt;
    if (pendingRoll && input.kind !== "finish-skill-roll" && !hostPass) {
      return reply.code(409).send({ error: "Choose whether to use Bardic Inspiration on the saved roll." });
    }
    if (!pendingRoll && input.kind !== "roll") {
      return reply.code(input.kind === "finish-skill-roll" ? 409 : 400).send({ error: "Roll the requested skill check first." });
    }
    const hero = getCharacterById(characterId);
    if (!hero || hero.playerId !== playerId || hero.hp <= 0 || hero.supplies?.contactMadness) {
      return reply.code(409).send({ error: "This hero is no longer able to roll. Ask the host to withdraw the check." });
    }
    const toolCheck = "tool" in check ? check : undefined;
    const skillCheck = "skill" in check ? check : undefined;
    if (toolCheck && decision.nearbyReturn && !hasTools(hero)) {
      return reply.code(409).send({error:"This hero needs thieves’ tools. Ask the host to withdraw the check."});
    }
    if(decision.nearbyReturn && round.actions.some(a=>a.playerId===playerId && a.nearby==="mirror") && !hasMirror(hero))
      return reply.code(409).send({error:"This hero needs a steel mirror. Ask the host to withdraw the check."});
    if (toolCheck && !pendingRoll && hero.supplies?.carriedWildShape) {
      return reply.code(409).send({ error: "Revert from Wild Shape before using tools." });
    }
    const ability = "tool" in check ? check.ability : SKILL_ABILITY[check.skill];
    const rollOptions = explorationRollOptions(play, hero, ability);
    const submission = round.actions.find(a => a.playerId === playerId);
    const audience=play.session.partyScenes?.find(group=>group.playerIds.includes(playerId))?.playerIds;
    const patient=play.plan?.length==="one-off" && submission &&
      skillCheck?.skill==="medicine" && check.dc===10 && (!play.session.partyScenes?.length || audience)
      ? stabilizationTarget(getCharacters(campaignId),{...submission,characterId},audience) : undefined;
    const progress = campaignProgress(play);
    const die = inspirationAtMinute(hero, progress.elapsedMinutes + (progress.activityMinutes ?? 0));
    const spend = input.kind === "finish-skill-roll" && input.spend && !hostPass;
    if (spend && (!die || die.sides !== pendingRoll?.sides)) {
      return reply.code(409).send({ error: "That Bardic Inspiration die is no longer available. Keep the saved roll to continue." });
    }
    const inspiration = spend && die ? rollDice(1, die.sides) : undefined;
    const result = pendingRoll
      ? finishSkillRoll(hero, check, pendingRoll.roll, pendingRoll.dc, pendingRoll.proficient, pendingRoll.glibness, inspiration)
      : "tool" in check ? resolveToolCheck(hero, check, play.session.difficulty, rollOptions)
        : resolveSkillCheck(hero, check, patient ? undefined : play.session.difficulty, null, rollOptions.foresight,
          check.skill === "stealth" ? passWithoutTraceBonus(play, hero, getCharacters(campaignId)) : 0, rollOptions.glibness, rollOptions.enhanced);
    if (!pendingRoll && die) {
      roller.pendingRoll = { roll: result.check, dc: result.check.dc, proficient: result.proficient,
        glibness: rollOptions.glibness && ability === "cha", sides: die.sides };
      if (!prompt.others) decision.id = newId();
      commitPlayUpdate(campaignId, play, []);
      return reply.code(202).send(playView(play, auth.player.id, auth.player.role));
    }
    const stabilized = skillCheck ? recordedStabilization(patient, skillCheck, result.check.success) : undefined;
    const { summary } = result;
    const label = "tool" in check ? `${ABILITY_LABELS[check.ability]} (${check.tool})` : SKILL_LABELS[check.skill];
    const message = dmMessage(campaignId, `${hero.name} rolls ${label}.`);
    message.playerRollBy = hero.name;
    message.toolEvents.push({ name: toolCheck ? "tool_check" : "ability_check", input: { characterId, ...check }, result });
    message.privateTo = audience;
    if (audience && play.session.shareSceneNarration && sharesNarration(play.session)) message.sharedScene=true;
    const area = viewpoint(play.plan,campaignProgress(play).currentAreaId,[],play.session.partyScenes?.[0]).areaId;
    const continued = { ...round, results: [...round.results, { playerId,
      ...("tool" in check ? { tool: check.tool } : { skill: check.skill }), summary, total:result.check.total, success: result.check.success,
      challengeId: skillCheck && play.plan && area && submission ? actionCheckId(play.plan,area,submission,skillCheck) : null }] };
    if (round.actions.some(({ actionId }) => actionId)) {
      const location = viewpoint(play.plan, campaignProgress(play).currentAreaId, [], play.session.partyScenes?.[0]).location;
      trackActions(play.narrative ??= emptyMemory(), location, continued, undefined);
    }
    const supplies = inspiration ? characterSupplies(hero) : undefined;
    const spentHero = supplies ? { ...hero, supplies: { ...supplies, revision: supplies.revision + 1, carriedInspiration: undefined } } : undefined;
    const updates = [...(stabilized ? [stabilized] : []), ...(spentHero ? [spentHero] : [])];
    if (prompt.others?.length) {
      // Preserve the decision ID for simultaneous submissions. Removing the
      // finished seat from the prompt also makes a duplicate click ineligible.
      const remaining = [{playerId:decision.playerId!, characterId:prompt.characterId,
        pendingRoll:prompt.pendingRoll}, ...prompt.others].filter(o=>o.playerId!==playerId);
      const [next,...others] = remaining;
      decision.playerId = next.playerId;
      decision.skillCheck = {check, round:continued, characterId:next.characterId, pendingRoll:next.pendingRoll,
        others:others.length ? others : undefined};
      commitPlayUpdate(campaignId,play,message,updates);
      broadcastPlayerRoll(message);
      return reply.code(202).send({...playView(play,auth.player.id,auth.player.role),
        rollMessage:{id:message.id,toolEvents:message.toolEvents}});
    }
    if(decision.nearbyReturn){
      finishNearby(campaignId,play,decision.nearbyReturn,continued,decision.scene,[message],updates);
      broadcastPlayerRoll(message);
      return reply.code(202).send({...playView(play,auth.player.id,auth.player.role),
        rollMessage:{id:message.id,toolEvents:message.toolEvents}});
    }
    play.session.decision = null;
    commitPlayUpdate(campaignId, play, message, updates, continued);
    broadcastPlayerRoll(message);
    void runTurnChain(
      campaignId,
      "Continue the submitted actions using the recorded checks. Narrate their consequences and resolve any other intentions that have not been resolved. Do not repeat the opening description of the round's intentions.",
      playerId, round.party ? "party" : "individual", [], decision.scene, undefined,
      continued,
    );
    return reply.code(202).send({
      ...playView(getCampaignPlay(campaignId), auth.player.id, auth.player.role),
      rollMessage: { id: message.id, toolEvents: message.toolEvents },
    });
  }
  if (input.kind === "roll" || input.kind === "finish-skill-roll") return reply.code(400).send({ error: "No skill roll was requested." });
  if (input.kind==="custom" && play.session.disruptiveActions==="guided")
    return reply.code(409).send({error:"Custom actions are disabled outside combat. Choose a suggested action, wait or pass."});
  if (decision.answers.some((answer) => answer.playerId === playerId)) {
    return reply.code(409).send({ error: "This player has already answered." });
  }
  const heroId=auth.player.characterId;
  const hero=heroId && (input.kind==="explore" || input.kind==="custom") ? getCharacterById(heroId):undefined;
  if(input.kind==="custom" && hero){
    const option=siteRequest(nearbyMenu(play,decision,hero)?.options,input.content);
    if(option) input={kind:"explore",action:option.action};
  }
  if(input.kind==="explore"){
    const {action}=input;
    if(!hero || hero.playerId!==playerId || heroStatus(hero)!=="standing" ||
        !nearbyMenu(play,decision,hero)?.options.some(o=>o.action===action))
      return reply.code(409).send({error:"That nearby action is unavailable. Check the current choices."});
  } else if(exploring(decision) && input.kind!=="pass" && input.kind!=="nothing"){
    return reply.code(409).send({error:"The group is exploring nearby. Join in or wait to return to the main choices."});
  }
  if (input.kind === "suggestion" && !canChooseSuggestion(decision, input.index, playerId)) {
    return reply.code(400).send({ error: "Choose an offered suggestion." });
  }
  if((input.kind==="suggestion" || input.kind==="custom") &&
      blockedRequest(play,playerId,input.kind==="custom"?input.content:decision.suggestions[input.index]))
    return reply.code(409).send({error:"You need more evidence here first. Try another lead or describe a different approach."});
  if (input.kind==="suggestion" && decision.operations?.[input.index]) {
    const world=optionScene(play,campaignId);
    const text=decision.suggestions[input.index];
    const terms=selectedTerms(decision,playerId,text,input.index);
    if (!world || !terms || !currentOption(world,{...terms,text,playerId}))
      return reply.code(409).send({error:"The scene has changed. Choose another option or describe a fresh attempt."});
  }

  const confront=(input.kind==="suggestion" || input.kind==="custom") && !input.secret &&
    battleChoice(play,decision,decisionAnswerText(decision,input)??"");
  const warning=play.plan?.mainStory.climax?.requiredBattle?.warning;
  const containment=input.kind==="suggestion" && !input.secret && warning?.containment &&
    decision.suggestions[input.index]===warning.containment.command && decision.suggestions.includes(warning.confront) &&
    !decision.answers.some(a=>a.input.kind==="suggestion" || a.input.kind==="custom");
  const exclusive=input.kind==="suggestion" && (containment || firstDeviceChoice(play,decision));
  const stepAway=exclusive && input.kind==="suggestion" && decision.suggestions[input.index]==="Step away" &&
    !decision.operations?.[input.index];
  if(confront) {
    decision.partyPlayerIds=[playerId,...decision.answers.map(a=>a.playerId)];
    delete decision.rotation;
  } else if(exclusive && !stepAway) {
    // This request and finishDecision run synchronously. Later submissions
    // carry the old decision ID and cannot move the device a second time.
    decision.partyPlayerIds=[...decision.answers.map(a=>a.playerId),playerId];
    delete decision.rotation;
  }
  // Declining the backup leaves the device untouched for the next player.
  decision.answers.push({ playerId, input:stepAway ? {kind:"nothing"} : input, ...(hostPass ? { passedByHost: true } : {}) });
  // The final leader may use the entire clock. Give the group choice its own time.
  if (decision.timer && "endsAt" in decision.timer && decisionGroups(decision).length>1)
    decision.timer.endsAt=Date.now()+(play.session.decisionTimeSeconds ?? DEFAULT_DECISION_SECONDS)*1000;
  return saveDecisionResponse(auth, reply, play, decision);
}

// Local turns bypass runTurnChain but still let shared speech finish.
function commitNarratedTurn(campaignId:string,play:CampaignPlay,messages:ChatMessage[],updates?:Character|Character[]){
  const playback=waitForNarration(messages.at(-1)!,play);
  if(playback){
    preparePlayback(campaignId,play);
    resolving.add(campaignId);
    broadcastTurn(campaignId);
    void playback.finally(()=>releaseTurn(campaignId)).catch(error=>app.log.error(error,"Could not release narration"));
  }
  try {
    commitPlayUpdate(campaignId,play,messages,updates);
  } catch(error){
    preparations.delete(campaignId);
    if(playback) sharedNarration.get(campaignId)?.finish();
    throw error;
  }
}

function finishNearby(campaignId:string,play:CampaignPlay,resume:NonNullable<PlayerDecision["nearbyReturn"]>,
    round:SkillCheckRound,scene?:string,messages:ChatMessage[]=[],updates:Character[]=[]){
  const seats=[...round.actions,...round.followers??[]].map(a=>a.playerId);
  const party=getCharacters(campaignId).filter(h=>h.playerId && seats.includes(h.playerId))
    .map(h=>updates.find(u=>u.id===h.id)??h);
  const check=nextNearbyCheck(play,resume,round,party,scene);
  if(check) play.session.decision=check;
  else {
    const result=resolveNearby(play,resume,round,party,h=>{
      const options=explorationRollOptions(play,h,"wis");
      return !!(options.enhanced || options.foresight);
    });
    if(result.updated) updates=[...updates.filter(h=>h.id!==result.updated!.id),result.updated];
    // The finding is public even when only one hero is taking a turn.
    // Keep rolls, equipment and turn ownership with the actual participants.
    const text=scene ? `At ${scene}: ${result.text}` : result.text;
    const message=dmMessage(campaignId,text,storyNarration(text));
    message.toolEvents=result.events;
    messages.push(message);
    if (individual(play)) {
      const roster=getPlayers(campaignId);
      const heroes=getCharacters(campaignId).map(h=>updates.find(u=>u.id===h.id)??h);
      const queue=decisionLeaderOrder(play.session,rosterIds(roster));
      play.session.decisionLeaderQueue=[...queue.filter(id=>!seats.includes(id)),...seats];
      play.session.decision=null;
      const prompt=focusNextHero(play,roster,heroes) ? individualMenu(play,roster,heroes) :
        {playerId:null,scene,question:resume.question,suggestions:resume.suggestions,suggestionChecks:resume.suggestionChecks};
      openDecision(play,prompt,roster,true);
    } else play.session.decision=resumeNearby(resume,round,scene);
    commitNarratedTurn(campaignId,play,messages,updates);
    if(result.elapsed && !updates.length) broadcastState(campaignId);
    return;
  }
  commitPlayUpdate(campaignId,play,messages,updates);
}

function battleChoice(play:CampaignPlay,decision:PlayerDecision,text:string) {
  const index=decision.suggestions.indexOf(text);
  return decision.playerId===null && !decision.targeted && !decision.skillCheck && index>=0 &&
    !decision.suggestionChecks?.[index] && !decision.operations?.[index] &&
    confrontationCommand(play.plan,text);
}

function finishDecision(campaignId: string, play: CampaignPlay, decision: PlayerDecision, timeExpired = false): void {
  const start=performance.now();
  logPlay(campaignId,decision.id,"decision",{run:play.session.storyRun ?? 1,answers:decision.answers.length,timeExpired,split:!!decision.scene});
  if(exploring(decision)){
    const party=getCharacters(campaignId).filter(h=>h.playerId && decisionAudience(decision).includes(h.playerId));
    const {round,resume}=nearbyRound(play,decision,party);
    return finishNearby(campaignId,play,resume,round,decision.scene);
  }
  const players = new Map(getPlayers(campaignId).map((player) => [player.id, player]));
  const answers = new Map(decision.answers.map((answer) => [answer.playerId, answer]));
  const timedOutPlayerIds: string[] = [];
  const responses = decisionPlayerIds(decision).flatMap((id) => {
    const player = players.get(id)!;
    const answer = answers.get(id);
    if (!answer) {
      timedOutPlayerIds.push(id);
      return [];
    }
    const text=decisionAnswerText(decision, answer.input)!;
    return [{
      playerId: id,
      name: player.name,
      characterId: player.characterId,
      kind: answer.input.kind,
      text,
      ...(answer.input.kind==="suggestion" && selectedTerms(decision,id,text,answer.input.index)),
      passedByHost: answer.passedByHost,
      secret: "secret" in answer.input && answer.input.secret === true,
    }];
  });
  // Pause before rotating the queue or publishing the action. Prepared
  // answers also enter here. Recheck the route with the final travellers.
  const departure=decision.rotation?.travelDestination ? decision.rotation : undefined;
  const consent=departure?.choices.filter(c=>c.leaderId!==null).map(c=>c.playerId) ?? [];
  if (departure) decision={...decision,rotation:undefined};
  const solo=individual(play) && ordinaryTurn(decision) && (!timeExpired || !!departure);
  const actor=responses[0];
  const battle=decision.rotation?.battle ? decision.rotation : undefined;
  if(!battle && !departure && !timeExpired && actor?.characterId &&
      !actor.secret && !actor.plannedCheck && !actor.operation && battleChoice(play,decision,actor.text)) {
    const companions=encounterSceneParty(play.session.partyScenes,getCharacters(campaignId))
      .flatMap(h=>h.playerId && h.playerId!==actor.playerId && heroStatus(h)==="standing" ? [h.playerId] : []);
    if(companions.length) {
      delete decision.travelFollowers;
      decision.rotation={battle:true,followerIds:companions,choices:[]};
      if(decision.timer && "endsAt" in decision.timer)
        decision.timer.endsAt=Date.now()+(play.session.decisionTimeSeconds??DEFAULT_DECISION_SECONDS)*1000;
      commitPlayUpdate(campaignId,play,[]);
      return;
    }
  }
  const move=solo && actor?.characterId && !actor.secret && !actor.plannedCheck && !actor.operation &&
    (actor.kind==="custom" || actor.kind==="suggestion") &&
    !getCombat(campaignId)?.active && !campaignConclusion(play) && !pendingStoryTurn(campaignId)
    ? individualMove(play,getCharacters(campaignId),rosterIds([...players.values()]),actor.playerId,actor.text,consent)
    : undefined;
  if (!departure && move?.next && move.companions.length &&
      (actor.kind==="custom" || actor.suggestionIndex!==undefined && !decision.suggestionAudiences?.[actor.suggestionIndex])) {
    delete decision.travelFollowers;
    decision.rotation={travelDestination:move.to.name,followerIds:move.companions,choices:[]};
    if (decision.timer && "endsAt" in decision.timer)
      decision.timer.endsAt=Date.now()+(play.session.decisionTimeSeconds ?? DEFAULT_DECISION_SECONDS)*1000;
    commitPlayUpdate(campaignId,play,[]);
    return;
  }
  const rotation = battle ? undefined : decision.rotation;
  const groups=decisionGroups(decision);
  const followers = rotation?.followerIds.flatMap((playerId) => {
    const choice = rotation.choices.find((entry) => entry.playerId === playerId);
    if (choice) return [choice];
    if (groups.length<2) return [];
    timedOutPlayerIds.push(playerId);
    return [{ playerId, leaderId: null }];
  });
  if (decision.playerId === null && !decision.targeted) {
    const { session } = play;
    const scenes = session.partyScenes;
    const scene = scenes?.find(({ location }) => location === decision.scene);
    const leaders = decision.partyPlayerIds;
    if (individual(play)) {
      const queue=decisionLeaderOrder(session,rosterIds([...players.values()]));
      session.decisionLeaderQueue=[...queue.filter(id=>!leaders.includes(id)),...leaders];
    } else if (scene) {
      if (!session.sceneDecisionQueues) setPartyScenes(session, scenes, [...players.values()]);
      const queue = decisionLeaderOrder(session, scene.playerIds, scene.location);
      session.sceneDecisionQueues = session.sceneDecisionQueues?.map((entry) => entry.location === scene.location
        ? { ...entry, playerIds: [...queue.filter((id) => !leaders.includes(id)), ...queue.filter((id) => leaders.includes(id))] }
        : entry);
    } else if (!scenes?.length) {
      const seatIds = [...players.values()].filter(({ role }) => role === "player").map(({ id }) => id);
      const queue = decisionLeaderOrder(session, seatIds);
      session.decisionLeaderQueue = [...queue.filter((id) => !leaders.includes(id)), ...leaders];
      delete session.decisionLeadersServed;
    }
  }
  play.session.decision = null;
  const messages = responses.map((response): ChatMessage => response.passedByHost
    ? dmMessage(campaignId, `The host passed for ${response.name}.`)
    : {
        id: newId(),
        campaignId,
        role: "user",
        authorId: response.playerId,
        authorName: response.name,
        content: response.text,
        privateTo: response.secret ? [response.playerId] : play.session.partyScenes?.find((group) => group.playerIds.includes(response.playerId))?.playerIds,
        toolEvents: [],
        createdAt: new Date().toISOString(),
      });
  const group = decision.playerId === null;
  if (group && !decision.targeted && decision.suggestions.length) {
    const areaId = campaignProgress(play).currentAreaId;
    const playerIds = individual(play) ? play.session.partyScenes?.[0]?.playerIds ?? rosterIds([...players.values()]) : decisionAudience(decision);
    const attempted = new Set(responses.map(({ text }) => text.toLowerCase()));
    const { suggestionChecks } = decision;
    const unchosen = decision.suggestions.flatMap((suggestion, index) =>
      !decision.suggestionAudiences?.[index] && !(individual(play) && decision.operations?.[index]) && !attempted.has(suggestion.toLowerCase())
        ? [{ suggestion, index }] : []);
    play.recentSceneChoices = [
      {
        areaId, scene: decision.scene, playerIds, question: decision.question,
        suggestions: unchosen.map(({ suggestion }) => suggestion),
        suggestionChecks: suggestionChecks && unchosen.map(({ index }) => suggestionChecks[index]),
      },
      ...(play.recentSceneChoices ?? []).filter((prompt) => !sameChoiceAudience(prompt, areaId, decision.scene, playerIds)),
    ].slice(0, 8);
  }
  const publicResponses = responses.filter(({ secret }) => !secret);
  const secretActions = responses.flatMap(({ secret, plannedCheck }, index) =>
    secret ? [{ message: messages[index], plannedCheck }] : []);
  if (battle) {
    for(const id of battle.followerIds) {
      const choice=battle.choices.find(c=>c.playerId===id);
      if(!choice) timedOutPlayerIds.push(id);
      const hero=players.get(id)?.characterId;
      const name=hero && getCharacterById(hero)?.name || players.get(id)?.name;
      messages.push(dmMessage(campaignId,`${name} ${choice?.leaderId ? "joins the fight" : "runs to safety"}.`));
    }
  }
  if (followers?.length) {
    const heroName = (id: string) => {
      const player = players.get(id)!;
      const hero = player.characterId && getCharacterById(player.characterId);
      return hero ? hero.name : player.name;
    };
    messages.push(dmMessage(campaignId, followers.map(({ playerId, leaderId }) =>
      leaderId === null ? `${heroName(playerId)} stays put for this prompt.`
        : `${heroName(playerId)} chooses to follow ${heroName(leaderId)}.`).join("\n\n")));
  }
  if (timeExpired) {
    if (departure) timedOutPlayerIds.push(...departure.followerIds.filter(id=>!departure.choices.some(c=>c.playerId===id)));
    const names = timedOutPlayerIds.map((id) => players.get(id)?.name).join(", ");
    messages.unshift(dmMessage(campaignId, `**Time’s up.** No response from ${names}.`));
  }
  const actions = publicResponses.flatMap(({ kind, playerId, text, characterId, plannedCheck, suggestionIndex, operation }) =>
    characterId && (kind === "custom" || kind === "suggestion") ? [{ playerId, text, plannedCheck, suggestionIndex, operation, actionId: newId() }] : []);
  // A public, authored alternative can resolve the threat before initiative.
  // Require the actual warning menu and the witnessed opening. A puzzle
  // being marked complete alone is insufficient to grant a peaceful exit.
  const diversion=play.plan?.mainStory.climax?.requiredBattle?.warning?.containment;
  if(diversion && play.plan && play.progress && play.narrative && !timeExpired && !battle && !followers?.length &&
      !decision.scene && !play.session.partyScenes?.length && !secretActions.length && actions.length===1 &&
      !actions[0].plannedCheck && !actions[0].operation && actions[0].text===diversion.command &&
      !getCombat(campaignId)?.active && !campaignConclusion(play) && !pendingStoryTurn(campaignId) &&
      !climaxResolved(campaignId,play) && !play.narrative.actions?.some(openAction)) {
    const {plan,progress,narrative}=play;
    const roster=[...players.values()],party=getCharacters(campaignId),seats=rosterIds(roster);
    const hero=party.find(h=>h.playerId===actions[0].playerId && heroStatus(h)==="standing");
    const area=plan.areas.find(a=>a.id===progress.currentAreaId);
    const option=containmentOption(plan,narrative,progress,seats,decision.suggestions,actions[0].text);
    if(hero && area && option) {
      const copy=structuredClone(play),memory=copy.narrative!;
      const name=characterNarrationName(hero,party),quote=`${name} ${option.result}`;
      trackActions(memory,area.name,{actions,results:[],party:group},[{action:0,status:"resolved",quote}],
        undefined,false,false,seats,[name],area.id,plan);
      memory.containedEncounter=option.encounter;
      const index=plan.mainStory.milestones.length-1;
      const next=copy.progress!;
      if(campaignStoryStages(plan,next)[index]!=="resolved") {
        next.storyCheckpoints=[...(next.storyCheckpoints??[]).filter(c=>c.index!==index),{index,stage:"climax"}];
        next.revision++;
      }
      const menu=victoryDecision(plan,memory,campaignStoryStages(plan,next),next,true,seats,party);
      if(menu && openDecision(copy,menu,roster)) {
        const text=`${quote}\n\n${menu.question}`;
        messages.push(dmMessage(campaignId,text,storyNarration(text)));
        commitNarratedTurn(campaignId,copy,messages);
        return;
      }
    }
  }
  if (solo && !secretActions.length) {
    const roster=[...players.values()],party=getCharacters(campaignId);
    const seats=rosterIds(roster);
    const action=actions[0];
    if (move || !actions.length) {
      let menu:RequestDecisionInput|undefined;
      if (move && move.next) {
        const first=!play.progress?.visitedAreaIds.includes(move.to.id);
        setPartyScenes(play.session,move.next,roster);
        const passage=move.progress ? arrive(play,move.progress,party,seats).filter(line=>
          !play.plan?.routes.some(r=>r.to===move.to.id && r.description===line)) : [];
        const description=first && !decision.scene && play.plan &&
          arrivalForDetail(arrivalDescription(play.plan,move.to),move.to,play.session.storyDetail);
        // A split has no shared arrival yet. Never give the next hero
        // another group's puzzle menu when the queue changes locations.
        const recap=move.progress && play.plan && play.narrative ?
          arrivalBrief(play.plan,play.narrative,move.to.id,seats,first,settledPuzzles(play.narrative,move.progress),
            first ? [] : getStoryPage(campaignId,null,STORY_PAGE_SIZE).messages) : undefined;
        if(first && move.progress) menu=firstArrival(play,seats,recap);
        const content=[move.log,...passage,description,!first && siteReturn(play.plan,play.progress,move.to.id),
          recap?.reminder].filter(Boolean).join("\n\n");
        const arrival=dmMessage(campaignId,content,storyNarration(content));
        messages.push(arrival);
      } else if (move) {
        messages.push({...dmMessage(campaignId,move.error),privateTo:[action.playerId]});
      }
      focusNextHero(play,roster,party);
      openDecision(play,menu??individualMenu(play,roster,party),roster,true);
      if (move && move.next) commitNarratedTurn(campaignId,play,messages);
      else commitPlayUpdate(campaignId,play,messages);
      return;
    }
    const next=nextHero(play,roster,party);
    if (!battle && next?.playerId && next.playerId!==action.playerId) {
      const copy={...play,session:{...play.session}};
      const changed=focusNextHero(copy,roster,party);
      const preview=previewTurn(decision.id,copy,next,changed?individualMenu(copy,roster,party):decision,
        [action.text],changed?undefined:decision.operations);
      preparations.set(campaignId,preview);
    }
  }
  if (actions.length) {
    const party = getCharacters(campaignId);
    const roster=[...players.values()],seats=rosterIds(roster);
    // Compare against a freshly derived owner-only prompt before changing
    // anything. Keep the original action and its evidence in the ledger.
    if (decision.scene && decision.playerId && actions.length===1 && actions[0].suggestionIndex===1 &&
        !timeExpired && !secretActions.length && !getCombat(campaignId)?.active && !pendingStoryTurn(campaignId)) {
      const recovery=sceneRecovery(play,party);
      const copy=structuredClone(play);
      const witnesses=copy.session.partyScenes?.[0].playerIds;
      if (recovery?.playerId===decision.playerId && recovery.scene===decision.scene &&
          recovery.question===decision.question && recovery.suggestions[1]===actions[0].text &&
          witnesses && copy.narrative && withdrawIntent(copy.narrative,decision.playerId,actions[0].text,witnesses)) {
        const next=sceneRecovery(copy,party);
        if (next && openDecision(copy,next,roster)) {
          commitPlayUpdate(campaignId,copy,messages);
          logPlay(campaignId,decision.id,"recovery",{withdrawn:true});
          return;
        }
      }
    }
    const travel=!individual(play) && group && !timeExpired && !decision.targeted && !secretActions.length &&
      !getCombat(campaignId)?.active && !campaignConclusion(play) && !pendingStoryTurn(campaignId) &&
      (decision.scene ? reunionTravel(play,party,seats,decision.scene,actions,followers) :
        agreedTravel(play,party,seats,actions,followers));
    if (travel && travel.ok && play.plan && travel.progress.currentAreaId) {
      if (decision.scene) {
        const audience=play.session.partyScenes![0].playerIds;
        for (const message of messages) message.privateTo ??= audience;
        setPartyScenes(play.session,undefined,roster);
        delete play.session.spotlightRounds;
      }
      const areaId=travel.progress.currentAreaId;
      const first=!play.progress?.visitedAreaIds.includes(areaId);
      const crossing=arrive(play,travel.progress,party,seats);
      const memory=play.narrative??=emptyMemory();
      const recap=arrivalBrief(play.plan,memory,areaId,seats,first,settledPuzzles(memory,travel.progress),
        first ? [] : getStoryPage(campaignId,null,STORY_PAGE_SIZE).messages);
      const next=first ? firstArrival(play,seats,recap) :
        victoryDecision(play.plan,memory,campaignStoryStages(play.plan,travel.progress),travel.progress,climaxResolved(campaignId,play),seats);
      if (!next || !openDecision(play,next,roster,true)) updateAutomaticDecision(campaignId,play);
      const area=play.plan.areas.find(a=>a.id===areaId);
      const passage=decision.scene ? crossing.filter(line=>!play.plan!.routes.some(r=>r.to===areaId && r.description===line)) : crossing;
      const content=[travel.log,...passage,first && !decision.scene && area && arrivalForDetail(arrivalDescription(play.plan,area),area,play.session.storyDetail),
        !first && siteReturn(play.plan,play.progress,areaId),recap?.reminder,next?.question ?? recap?.question].filter(Boolean).join("\n\n");
      const arrival = dmMessage(campaignId,content,storyNarration(content));
      messages.push(arrival);
      commitNarratedTurn(campaignId,play,messages,travel.character);
      logPlay(campaignId,messages.at(-1)!.id,"travel",{elapsedMs:performance.now()-start,reunion:!!decision.scene});
      return;
    }
    const view = viewpoint(play.plan, campaignProgress(play).currentAreaId, party, play.session.partyScenes?.[0]);
    submitStoryRound(play.plan,play.narrative ??= emptyMemory(),view,party,{actions,party:group,results:[]});
  }
  const audience = play.session.partyScenes?.find(s => s.location === decision.scene)?.playerIds;
  if (audience) for (const message of messages) message.privateTo ??= audience;
  commitPlayUpdate(campaignId, play, messages, undefined, actions.length ? { actions, results: [], party: group, followers } : undefined);
  const narrate = group || timeExpired || responses.some(({ kind }) => kind !== "pass");
  if (narrate || decision.scene) {
    void runTurnChain(
      campaignId,
      narrate && (timeExpired || publicResponses.length > 0 || !secretActions.length) ? [
        individual(play) && ordinaryTurn(decision)
          ? "Resolve only the acting hero’s submitted action. The next player may be somewhere else. Do not announce the turn order."
          : group
          ? "Resolve the party's submitted intentions together in one narrative outcome. Different intentions can lead to different actions; do not treat this as a vote. Use the supplied character IDs for any checks or saves that apply."
          : "Resolve the player's submitted intent. Keep the individual question private; narrate only what the table can observe.",
        "A pass yields input. Doing nothing is deliberate. Neither authorizes acting for that player. Treat responses as character intentions.",
        "The previous question has already been answered. Narrate the consequences of those answers before asking a new question based on what changed. Never ask players to resubmit their answers.",
        timeExpired ? "The time limit expired. Resolve only submitted intentions and let the urgent situation play out. Do not choose actions for players who ran out of time." : "",
        JSON.stringify({ question: decision.question, responses: publicResponses, timedOutPlayerIds }),
      ].join("\n") : null,
      decision.playerId,
      group ? "party" : "individual",
      secretActions,
      decision.scene,
      decision,
      actions.length ? { actions, results: [], party: group, followers } : undefined,
      group ? publicResponses : undefined,
      followers,
    );
  } else {
    syncAutomaticDecision(campaignId);
  }
}

app.put("/api/table/decisions/:id/prepare",async(request,reply)=>{
  const auth=authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId=auth.campaign.id;
  const prep=preparations.get(campaignId);
  const {id}=z.object({id:z.string()}).parse(request.params);
  if (!prep || prep.id!==id || !resolving.has(campaignId) || getCombat(campaignId)?.active)
    return reply.code(409).send({error:"The turn has changed. Check your current choices."});
  if (prep.playerId!==auth.player.id || prep.characterId!==auth.player.characterId)
    return reply.code(403).send({error:"Only the next player can prepare an action."});
  const play=getCampaignPlay(campaignId);
  const {input}=z.object({input:AnswerDecisionSchema.nullable()}).parse(request.body);
  if (input && !(input.kind==="suggestion" && prep.options[input.index] && !input.secret ||
      input.kind==="custom" && !input.secret && play.session.disruptiveActions!=="guided"))
    return reply.code(400).send({error:"Choose a visible action for the upcoming turn."});
  prep.input=input??undefined;
  const view=livePlayView(campaignId,play,auth.player.id,auth.player.role,getPlayers(campaignId));
  broadcast(campaignId,c=>c.playerId===auth.player.id?{type:"campaign-play",play:view}:null);
  return view;
});

app.post("/api/table/decisions/:id/answer", async (request, reply) => submitDecisionAnswer(request, reply, false));
app.post("/api/table/decisions/:id/pass", async (request, reply) => submitDecisionAnswer(request, reply, true));
app.post("/api/table/decisions/:id/follow", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { id } = request.params as { id: string };
  const play = getCampaignPlay(auth.campaign.id);
  const decision = play.session.decision;
  if (decision?.id !== id) return reply.code(409).send({ error: "This decision is no longer pending." });
  const { leaderId } = z.object({ leaderId: z.string().min(1).nullable() }).parse(request.body);
  return collectDecisionFollow(auth, reply, play, decision, auth.player.id, leaderId);
});

app.patch("/api/table/party-scenes", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can edit party scenes." });
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId, true);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId) || getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Edit party scenes during free play." });
  }
  const scenes = PartyScenesSchema.parse(request.body);
  const players = getPlayers(campaignId);
  if (!validSceneRoster(scenes, players)) {
    return reply.code(400).send({ error: "Assign each player with a character to exactly one scene." });
  }
  const play = getCampaignPlay(campaignId);
  setPartyScenes(play.session, scenes, players);
  delete play.session.spotlightRounds;
  withdrawCheck(play);
  play.session.decision = null;
  commitPlayUpdate(campaignId, play, []);
  syncAutomaticDecision(campaignId);
  return playView(getCampaignPlay(campaignId), auth.player.id, auth.player.role);
});

app.get("/api/table/export", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can export a campaign." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  syncAutomaticDecision(auth.campaign.id);
  const backup = JSON.stringify(exportCampaign(auth.campaign));
  if (Buffer.byteLength(backup) > CAMPAIGN_ARCHIVE_LIMIT) {
    return reply.code(413).send({ error: "The campaign exceeds the 20 MiB backup limit." });
  }
  return reply
    .header("Cache-Control", "no-store")
    .header("Content-Disposition", `attachment; filename="lorekeeper-${auth.campaign.joinCode}.json"`)
    .type("application/json")
    .send(backup);
});

app.get("/api/table/invite-addresses", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can list invite addresses." });
  }
  const port = listeningPort();
  return {
    enabled: Boolean(lan),
    addresses: lan?.addresses.map(({ name, address }) => ({
      name,
      origin: httpOrigin(address, port),
    })) ?? [],
  };
});

app.get("/api/table/seat", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  return { seatCode: getPlayerSeatCode(auth.player.id) ?? "" };
});

app.get("/api/table/seats", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can inspect seats." });
  }
  return { seats: getSeats(auth.campaign.id) };
});

app.get("/api/table/events", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);

  reply.hijack();
  const raw = reply.raw;
  raw.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no",
  });
  raw.flushHeaders();
  raw.write("retry: 3000\n\n");

  const narrator = auth.player.role === "dm" && (request.query as { narrator?: string }).narrator === "1";
  const client: ClientConnection = { playerId: auth.player.id, role: auth.player.role, response: raw, narrator };
  const campaignId = auth.campaign.id;
  let set = connections.get(campaignId);
  if (!set) {
    set = new Set();
    connections.set(campaignId, set);
  }
  set.add(client);

  const snapshot: TableEvent = {
    type: "snapshot",
    state: buildState(auth.player),
  };
  raw.write(`data: ${JSON.stringify(snapshot)}\n\n`);
  const savedPlayback = sharedNarration.get(campaignId);
  const activeDraft = savedPlayback ? undefined : narrationDrafts.get(campaignId);
  if (client.role === "player" && activeDraft?.clip && sharesNarration(snapshot.state.play.session)) {
    const names = narrationNames(getCampaignPlay(campaignId).plan);
    for (const [part, text] of activeDraft.parts.entries()) {
      const event: TableEvent = { type: "narration-draft", messageId: activeDraft.messageId, part, text,
        ...names(activeDraft.parts.slice(0, part + 1)) };
      raw.write(`data: ${JSON.stringify(event)}\n\n`);
    }
    if (sceneImages.hasDraftImage(campaignId)) {
      const event: TableEvent = { type: "scene-image", messageId: activeDraft.messageId, draft: true };
      raw.write(`data: ${JSON.stringify(event)}\n\n`);
    }
  }
  const playback = savedPlayback?.clip ?? activeDraft?.clip;
  if (client.role === "player" && playback) {
    const event: TableEvent = { type: "narration-clip", clip: playback.clip,
      elapsedMs: (Date.now() - playback.startedAt) * (playback.clip.rate ?? 1) };
    raw.write(`data: ${JSON.stringify(event)}\n\n`);
  }
  broadcast(campaignId, {
    type: "presence",
    onlinePlayerIds: onlinePlayerIds(campaignId),
  });

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    const wasConnected = set.delete(client);
    if (set.size === 0 && connections.get(campaignId) === set) connections.delete(campaignId);
    if (wasConnected && ![...set].some(({ playerId }) => playerId === client.playerId)) {
      clearPlayerReady(campaignId, client.playerId);
    }
    if (client.narrator && ![...(set ?? [])].some(({ narrator }) => narrator)) {
      sharedNarration.get(campaignId)?.finish();
    }
    broadcast(campaignId, {
      type: "presence",
      onlinePlayerIds: onlinePlayerIds(campaignId),
    });
  };
  raw.on("close", cleanup);
  raw.on("error", cleanup);
});

app.post("/api/table/characters", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);

  if (auth.player.role === "dm") {
    return reply
      .code(403)
      .send({ error: "The host does not play a character in this build." });
  }
  if (auth.player.characterId) {
    return reply.code(409).send({ error: "You already have a character." });
  }
  if (resolving.has(auth.campaign.id) || getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Wait for the current combat to end before joining the party." });
  }

  const input = NewCharacterSchema.parse(request.body);
  const entryLevel = campaignEntryLevel(getCampaignPlay(auth.campaign.id));
  if (entryLevel !== undefined && input.level !== undefined && input.level !== entryLevel) {
    return reply.code(400).send({ error: `New characters in this campaign must start at level ${entryLevel}.` });
  }
  const error = characterStartError(input);
  if (error) return reply.code(400).send({error});
  const trained = startingTraining(createCharacterDraft({ ...input, level: input.level ?? entryLevel }), input);
  if (!trained.ok) return reply.code(400).send({ error: trained.error });
  const character: Character = {
    id: newId(),
    campaignId: auth.campaign.id,
    playerId: auth.player.id,
    ...trained.character,
    ...(input.gender && { gender: input.gender }),
    ...(input.profile && { profile: input.profile }),
    createdAt: new Date().toISOString(),
  };
  insertCharacter(character, {...input, level:character.level});
  setPlayerCharacter(auth.player.id, character.id);
  touchCampaign(auth.campaign.id);

  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  syncSceneRoster(auth.campaign.id);
  syncAutomaticDecision(auth.campaign.id);

  return character;
});

app.post("/api/table/characters/:id/claim", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role === "dm") {
    return reply.code(403).send({ error: "The host does not play a character." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (auth.player.characterId) {
    return reply.code(409).send({ error: "You already have a character." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Wait for combat to end before claiming a character." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  if (character.playerId) {
    return reply.code(409).send({ error: "That character already has a player." });
  }

  const claimed: Character = { ...character, playerId: auth.player.id };
  updateCharacter(claimed);
  setPlayerCharacter(auth.player.id, claimed.id);
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  syncSceneRoster(auth.campaign.id);
  syncAutomaticDecision(auth.campaign.id);
  return claimed;
});

app.delete("/api/table/characters/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (getCampaignPlay(auth.campaign.id).session.status === "paused") {
    return reply.code(409).send({ error: "Resume the session before retiring a character." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply.code(403).send({ error: "You can only remove your own character." });
  }
  const combat = getCombat(auth.campaign.id);
  if (combat && awaitingInitiative(combat)) return reply.code(409).send({ error: "Finish rolling initiative before retiring a character." });
  if (pendingCombatReaction(combat)) return reply.code(409).send({ error: REACTION_PENDING });
  if (combat?.active && combat.turn?.pendingAttack) return reply.code(409).send({ error: ATTACK_PENDING });
  if (!isHost && combat?.active) {
    return reply
      .code(409)
      .send({ error: "You cannot retire a character during combat." });
  }
  const decision = getCampaignPlay(auth.campaign.id).session.decision;
  if (character.playerId && decision && (decision.automatic || decision.scene || decision.skillCheck || decision.rotation) &&
    !emptyAutomaticDecision(decision) && (decisionAudience(decision).includes(character.playerId) ||
      decision.skillCheck?.round.followers?.some(({ playerId, leaderId }) =>
        playerId === character.playerId || leaderId === character.playerId))) {
    return reply.code(409).send({ error: "Finish the current prompt before retiring this hero." });
  }

  removeCombatantById(auth.campaign.id, character.id);
  if (character.playerId) {
    setPlayerCharacter(character.playerId, null);
    clearPlayerReady(auth.campaign.id, character.playerId);
  }
   inTransaction(() => {
     const play = getCampaignPlay(auth.campaign.id);
     const progress = campaignProgress(play);
       const remaining = progress.explorationSpells?.flatMap((effect) => {
         if (effect.casterId === character.id && (effect.spell === "astral_projection" || effect.spell === "magic_jar")) return [];
         if ((effect.casterId === character.id && effect.expiresMinute !== null && !keepsPhysicalResult(effect.spell) &&
           !["goodberry", "heroes_feast", "regenerate"].includes(effect.spell)) ||
           effect.wardTargetId === character.id || (effect.planar?.spell === "dream" && effect.planar.targetHeroId === character.id)) return [];
         if (effect.recovery && "heroIds" in effect.recovery && effect.recovery.heroIds.includes(character.id)) {
           const heroIds = effect.recovery.heroIds.filter((id) => id !== character.id);
           return heroIds.length ? [{ ...effect, recovery: { ...effect.recovery, heroIds },
             endurancePools: effect.endurancePools?.filter(({ heroId }) => heroId !== character.id) }] : [];
         }
          if (effect.planar?.spell === "etherealness" && effect.planar.companionIds?.includes(character.id)) {
           const etherealHeroIds = effect.etherealHeroIds?.filter((id) => id !== character.id);
           return etherealHeroIds?.length ? [{ ...effect, etherealHeroIds, planar: { ...effect.planar,
             companionIds: effect.planar.companionIds.filter((id) => id !== character.id) } }] : [];
          }
          if (effect.planar?.spell === "astral_projection" && effect.planar.companionIds?.includes(character.id)) {
            const astralHeroIds = effect.astralHeroIds?.filter((id) => id !== character.id);
            return astralHeroIds?.length ? [{ ...effect, astralHeroIds, planar: { ...effect.planar,
              companionIds: effect.planar.companionIds.filter((id) => id !== character.id) } }] : [];
          }
        const { travel } = effect;
        if (travel?.spell === "wind_walk" && travel.companionIds?.includes(character.id)) return [{ ...effect,
          travel: { ...travel, companionIds: travel.companionIds?.filter((id) => id !== character.id) },
          normalFormIds: effect.normalFormIds?.filter((id) => id !== character.id),
        }];
        if (travel?.spell === "pass_without_trace" && travel.recipientIds.includes(character.id)) {
          const recipientIds = travel.recipientIds.filter((id) => id !== character.id);
          return recipientIds.length ? [{ ...effect, travel: { ...travel, recipientIds } }] : [];
        }
        return [effect];
      });
      const sanctumRenewals = progress.sanctumRenewals?.filter(({ casterId }) => casterId !== character.id);
      const auraRenewals = progress.auraRenewals?.filter(({ casterId }) => casterId !== character.id);
       const recallSanctuaries = progress.recallSanctuaries?.filter(({ casterId }) => casterId !== character.id);
        const strongholdRenewals = progress.strongholdRenewals?.filter(({ casterId }) => casterId !== character.id);
        const imprisonmentResists = progress.imprisonmentResists?.filter(({ casterId }) => casterId !== character.id);
        const scryingBlocks = progress.scryingBlocks?.filter(({ casterId }) => casterId !== character.id);
        const ghostPossessionImmunities = progress.ghostPossessionImmunities?.filter(({ heroId }) => heroId !== character.id);
       const spellCompanions = progress.spellCompanions?.flatMap((entry) => entry.casterId !== character.id ? [entry]
         : entry.kind === "awakened" ? [{ ...entry, casterId: null }] : []);
       const demiplanes = progress.demiplanes?.map((room) => room.creatorId === character.id ? { ...room, creatorId: null } : room);
      if (remaining?.length !== progress.explorationSpells?.length || remaining?.some((effect, index) => effect !== progress.explorationSpells?.[index]) ||
        sanctumRenewals?.length !== progress.sanctumRenewals?.length || auraRenewals?.length !== progress.auraRenewals?.length ||
          recallSanctuaries?.length !== progress.recallSanctuaries?.length || strongholdRenewals?.length !== progress.strongholdRenewals?.length ||
          imprisonmentResists?.length !== progress.imprisonmentResists?.length ||
          scryingBlocks?.length !== progress.scryingBlocks?.length ||
          ghostPossessionImmunities?.length !== progress.ghostPossessionImmunities?.length ||
         demiplanes?.some((room, index) => room !== progress.demiplanes?.[index]) ||
         spellCompanions?.length !== progress.spellCompanions?.length ||
         spellCompanions?.some((entry, index) => entry !== progress.spellCompanions?.[index])) {
        saveCampaignPlay(auth.campaign.id, { ...play,
           progress: { ...progress, revision: progress.revision + 1, explorationSpells: remaining, sanctumRenewals, auraRenewals,
               recallSanctuaries, strongholdRenewals, imprisonmentResists, demiplanes, scryingBlocks, spellCompanions, ghostPossessionImmunities } });
     }
     deleteCharacter(character.id);
   });
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  syncSceneRoster(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return { ok: true };
});

app.patch("/api/table/characters/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply.code(403).send({ error: "You can only edit your own character." });
  }

  const input = UpdateCharacterSchema.parse(request.body);
  if (character.lineage && input.ancestry !== undefined && input.ancestry !== character.ancestry) {
    return reply.code(400).send({ error: "A character’s rules-based ancestry is set during creation." });
  }
  const updated: Character = {
    ...character,
    ...(input.name !== undefined ? { name: input.name } : {}),
    ...(input.gender !== undefined ? { gender: input.gender } : {}),
    ...(input.ancestry !== undefined ? { ancestry: input.ancestry } : {}),
    ...(input.backstory !== undefined ? { backstory: input.backstory } : {}),
    ...(input.notes !== undefined ? { notes: input.notes } : {}),
    ...("profile" in input ? { profile: input.profile } : {}),
  };
  updateCharacter(updated);

  // Keep the initiative roster in sync if the name changed mid-fight.
  const combat = getCombat(auth.campaign.id);
  if (combat?.active && updated.name !== character.name) {
    persistCombat(auth.campaign.id, {
      ...combat,
      combatants: combat.combatants.map((combatant) =>
        combatant.id === updated.id
          ? { ...combatant, name: updated.name }
          : combatant,
      ),
    });
  }

  touchCampaign(auth.campaign.id);
  broadcastState(auth.campaign.id);
  return updated;
});

app.post("/api/table/characters/:id/xp", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can award experience." });
  }
  if (getCampaignPlay(auth.campaign.id).session.status === "lobby") {
    return reply.code(409).send({ error: "Start the session before awarding experience." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Award experience after the current combat ends." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }

  const input = AwardXpSchema.parse(request.body);
  const { character: updated, levelsGained } = awardXp(character, input.amount);
  updateCharacter(updated);
  touchCampaign(auth.campaign.id);

  if (levelsGained > 0) {
    insertDmMessage(
      auth.campaign.id,
      `**Level up.** ${updated.name} reaches level ${updated.level}${
        input.reason ? ` — ${input.reason}` : ""
      }.`,
    );
  }
  broadcastState(auth.campaign.id);

  return { character: updated, levelsGained };
});

app.post("/api/table/characters/:id/ability-increase", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Spend ability score increases after the current combat ends." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply
      .code(403)
      .send({ error: "You can only raise your own character's abilities." });
  }

  const input = AbilityIncreaseSchema.parse(request.body);
  const result = applyAbilityIncrease(character, input.increases);
  if (!result.ok) {
    return reply.code(409).send({ error: result.error });
  }

  updateCharacter(result.character);
  touchCampaign(auth.campaign.id);
  broadcastState(auth.campaign.id);
  return result.character;
});

app.post("/api/table/characters/:id/feat", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply
      .code(409)
      .send({ error: "Take feats after the current combat ends." });
  }

  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const isHost = auth.player.role === "dm";
  const isOwner = character.playerId === auth.player.id;
  if (!isHost && !isOwner) {
    return reply
      .code(403)
      .send({ error: "You can only choose feats for your own character." });
  }

  const input = TakeFeatSchema.parse(request.body);
  const result = applyFeat(character, input.feat, { skills: input.skills });
  if (!result.ok) {
    return reply.code(409).send({ error: result.error });
  }

  updateCharacter(result.character);
  touchCampaign(auth.campaign.id);
  broadcastState(auth.campaign.id);
  return result.character;
});

app.post("/api/table/characters/:id/expertise", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId)) return reply.code(409).send({ error: "The turn is still resolving." });
  if (getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Choose Expertise after the current combat ends." });
  }
  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== campaignId) return reply.code(404).send({ error: "Character not found." });
  if (auth.player.role !== "dm" && character.playerId !== auth.player.id) {
    return reply.code(403).send({ error: "You can only choose Expertise for your own character." });
  }
  const { skills, thievesTools } = ChooseExpertiseSchema.parse(request.body);
  const result = chooseExpertise(character, skills, thievesTools);
  if (!result.ok) return reply.code(409).send({ error: result.error });
  updateCharacter(result.character);
  touchCampaign(campaignId);
  broadcastState(campaignId);
  return result.character;
});

app.post("/api/table/characters/:id/martial-training", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId) || getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Choose martial training outside combat once the turn has resolved." });
  }
  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== campaignId) return reply.code(404).send({ error: "Character not found." });
  if (auth.player.role !== "dm" && character.playerId !== auth.player.id) {
    return reply.code(403).send({ error: "You can only choose martial training for your own character." });
  }
  const result = chooseMartialTraining(character, ChooseMartialTrainingSchema.parse(request.body));
  if (!result.ok) return reply.code(409).send({ error: result.error });
  updateCharacter(result.character);
  touchCampaign(campaignId);
  broadcastState(campaignId);
  return result.character;
});

app.post("/api/table/characters/:id/divine-domain", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  if (resolving.has(campaignId) || getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Choose a divine domain outside combat once the turn has resolved." });
  }
  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== campaignId) return reply.code(404).send({ error: "Character not found." });
  if (auth.player.role !== "dm" && character.playerId !== auth.player.id) {
    return reply.code(403).send({ error: "You can only choose a divine domain for your own character." });
  }
  const { domain } = ChooseDivineDomainSchema.parse(request.body);
  if (!canChooseLifeDomain(character)) return reply.code(409).send({ error: "Only clerics without a domain can choose Life." });
  const trained = normalizePreparedSpells({ ...character, divineDomain: domain });
  updateCharacter(trained);
  touchCampaign(campaignId);
  broadcastState(campaignId);
  return trained;
});

app.post(
  "/api/table/characters/:id/prepared-spells",
  async (request, reply) => {
    const auth = authenticate(request);
    if (!auth) return unauthorized(reply);
    if (resolving.has(auth.campaign.id)) {
      return reply.code(409).send({ error: "The turn is still resolving." });
    }
    if (getCombat(auth.campaign.id)?.active) {
      return reply
        .code(409)
        .send({ error: "Prepare spells after the current combat ends." });
    }

    const { id } = request.params as { id: string };
    const character = getCharacterById(id);
    if (!character || character.campaignId !== auth.campaign.id) {
      return reply.code(404).send({ error: "Character not found." });
    }
    const isHost = auth.player.role === "dm";
    const isOwner = character.playerId === auth.player.id;
    if (!isHost && !isOwner) {
      return reply
        .code(403)
        .send({ error: "You can only prepare spells for your own character." });
    }

    const input = PrepareSpellsSchema.parse(request.body);
    const result = learnSpells(character, input.spells, input.cantrips, input.additions);
    if (!result.ok) {
      return reply.code(409).send({ error: result.error });
    }

    const minutes = preparationMinutes(character, result.character.preparedSpells);
    const supplies = characterSupplies(result.character);
    if (minutes && supplies.preparation === "spent") {
      return reply.code(409).send({ error: "Finish a long rest before changing prepared spells." });
    }
    const campaignId = auth.campaign.id;
    const play = getCampaignPlay(campaignId);
    if (minutes) {
      const blocked = playBlocked(campaignId, true);
      if (blocked || !character.hp) return reply.code(409).send({ error: blocked || "A conscious hero is required to prepare spells." });
      const advance = applyProgressCommand(play, { kind: "advance-time", revision: campaignProgress(play).revision, minutes }, []);
      if (!advance.ok) return reply.code(409).send({ error: advance.error });
      play.progress = advance.progress;
    }
    if (!learnsSpells(character.className) && input.spells.length && (!supplies.preparation || minutes)) {
      result.character.supplies = { ...supplies, preparation: "spent", revision: characterSupplies(character).revision + 1 };
    }
    inTransaction(() => {
      updateCharacter(result.character);
      if (minutes) saveCampaignPlay(campaignId, play);
      touchCampaign(campaignId);
    });
    broadcastState(auth.campaign.id);
    return minutes ? getCharacterById(id) : result.character;
  },
);

app.patch("/api/table/players/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can rename seats." });
  }

  const { id } = request.params as { id: string };
  const target = getPlayerById(id);
  if (!target || target.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Seat not found." });
  }
  const input = UpdatePlayerSchema.parse(request.body);
  setPlayerName(target.id, input.name);
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  return { ok: true, player: { ...target, name: input.name } };
});

app.post("/api/table/players/:id/seat-code", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply
      .code(403)
      .send({ error: "Only the host can issue recovery codes." });
  }

  const { id } = request.params as { id: string };
  const target = getPlayerById(id);
  if (!target || target.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Seat not found." });
  }
  const seatCode = uniqueSeatCode(auth.campaign.id);
  setPlayerSeatCode(target.id, seatCode);
  touchCampaign(auth.campaign.id);
  return { ok: true, seatCode };
});

app.delete("/api/table/players/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can remove seats." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }

  const { id } = request.params as { id: string };
  const { session } = getCampaignPlay(auth.campaign.id);
  const combat = getCombat(auth.campaign.id);
  if (combat && awaitingInitiative(combat)) return reply.code(409).send({ error: "Finish rolling initiative before removing a seat." });
  if (pendingCombatReaction(combat)) return reply.code(409).send({ error: REACTION_PENDING });
  if (combat?.active && combat.turn?.pendingAttack) return reply.code(409).send({ error: ATTACK_PENDING });
  if ((session.decision && !emptyAutomaticDecision(session.decision) &&
    (decisionAudience(session.decision).includes(id) || session.decision.skillCheck?.round.actions.some(({ playerId }) => playerId === id) ||
      session.decision.skillCheck?.round.followers?.some(({ playerId, leaderId }) => playerId === id || leaderId === id))) ||
    (session.status === "paused" && combat?.active)) {
    return reply.code(409).send({ error: "Resolve the player's pending decision or resume combat before removing the seat." });
  }
  const target = getPlayerById(id);
  if (!target || target.campaignId !== auth.campaign.id) {
    return reply.code(404).send({ error: "Seat not found." });
  }
  if (target.role === "dm") {
    return reply.code(403).send({ error: "The host cannot remove their own seat." });
  }

  for (const character of getCharacters(auth.campaign.id)) {
    if (character.playerId !== target.id) continue;
    removeCombatantById(auth.campaign.id, character.id);
    updateCharacter({ ...character, playerId: null });
  }
  disconnectPlayer(auth.campaign.id, target.id);
  deletePlayer(target.id);
  const play = getCampaignPlay(auth.campaign.id);
  if (play.session.decision?.travelFollowers)
    play.session.decision.travelFollowers=play.session.decision.travelFollowers.filter(id=>id!==target.id);
  if (play.session.decisionLeaderQueue?.includes(target.id) || play.session.decisionLeadersServed?.includes(target.id)) {
    play.session.decisionLeaderQueue = decisionLeaderOrder(play.session, getPlayers(auth.campaign.id)
      .filter(({ role }) => role === "player").map(({ id }) => id));
    delete play.session.decisionLeadersServed;
    saveCampaignPlay(auth.campaign.id, play);
  }
  lobbyReadiness.get(auth.campaign.id)?.ready.delete(target.id);
  touchCampaign(auth.campaign.id);
  broadcast(auth.campaign.id, {
    type: "players",
    players: getPlayers(auth.campaign.id),
  });
  broadcastState(auth.campaign.id);
  syncLobbyReadiness(auth.campaign.id);
  syncSceneRoster(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return { ok: true };
});

app.post("/api/table/combat/start", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can start combat." });
  }
  const blocked = playBlocked(auth.campaign.id, true);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  if (getCombat(auth.campaign.id)?.active) {
    return reply.code(409).send({ error: "Combat is already active." });
  }

  const input = StartCombatSchema.parse(request.body);
  if (!validRecurringGhosts(input.monsters)) {
    return reply.code(400).send({ error: "Use each recurring ghost key once, on a group containing exactly one ghost." });
  }
  const play = getCampaignPlay(auth.campaign.id);
  const session = play.session;
  const progress = campaignProgress(play);
  const allHeroes = getCharacters(auth.campaign.id).filter(({ id }) => !magicJarEffect(progress, id));
  const party = encounterSceneParty(session.partyScenes, allHeroes);
  const travel = prepareCombatTravel(session.partyScenes, allHeroes, input.approaches);
  if (travel.error) return reply.code(400).send({ error: travel.error });
  if (party.length === 0) {
    return reply.code(400).send({ error: "No player characters exist yet." });
  }
  if (!party.some((character) => character.hp > 0)) {
    return reply
      .code(400)
      .send({ error: "Every player character is down; combat cannot start." });
  }

  const encounter = input.balance ? balanceEncounter(party, input.monsters, session.difficulty) : null;
  if (input.balance && !encounter) {
    return reply.code(400).send({ error: "No suitable roster with these enemies. Choose weaker foes or use an exact roster." });
  }
  const roster = encounter?.monsters ?? input.monsters;
  if (input.surprise && input.ambushBy) return reply.code(400).send({ error: "Choose either an ambush roll or manual surprise." });
  const surpriseError = validateEncounterSurprise(input.surprise, party, roster.reduce((total, { count }) => total + count, 0));
  if (surpriseError) return reply.code(400).send({ error: surpriseError });
   const layout = input.layout ? encounterLayout(input.layout) : undefined;
   if (input.tasks?.some(task => !layout?.zones.some(zone => zone.id === task.zoneId))) {
     return reply.code(400).send({ error: "Every encounter task needs a zone on the selected map." });
   }
   if (layout && input.tasks?.length) layout.tasks = input.tasks.map(task => ({ ...task, id: randomUUID() }));
   if (input.divineSenseSites?.some(site => !layout?.zones.some(zone => zone.id === site.zoneId))) {
     return reply.code(409).send({ error: "Choose valid map zones for consecrated or desecrated sites." });
   }
   if (layout && input.divineSenseSites?.length) layout.divineSenseSites = input.divineSenseSites;
   const initiative = startCombat({
    characters: party,
    campaignMinute: progress.elapsedMinutes + (progress.activityMinutes ?? 0),
    ghostPossessionImmunities: progress.ghostPossessionImmunities,
    monsters: roster,
     layout,
    surprise: input.surprise,
    manualInitiative: session.manualInitiative,
    heroWards: encounterHeroWards(play),
  });
  const ambush = input.ambushBy ? resolveAmbush(initiative, party, input.ambushBy) : null;
  const summoned = deployJournalSummons({ ...(ambush?.state ?? initiative), ...travel },
    progress.explorationSpells ?? [], progress.elapsedMinutes + (progress.activityMinutes ?? 0));
  const combat = deployFamiliars(summoned, progress.spellCompanions ?? [], undefined, progress.elapsedMinutes + (progress.activityMinutes ?? 0));
  const recovery = party.map(recoverOnInitiative).filter((entry) => entry !== null);
  const order = combat.combatants
    .map((combatant) => `${combatant.name}${combatant.surprised ? " (surprised)" : ""}`)
    .join(", ");
  const leadIn = encounterOpeningLine(input.reason);
  const announcement = [
    `${leadIn}\n\n**Combat begins.** ${ambush ? `${describeAmbush(ambush.checks)} ` : ""}${awaitingInitiative(combat)
      ? "Roll initiative." : `Initiative: ${order}.`}`,
    ...recovery.map(({ summary }) => summary).filter(Boolean),
  ].join(" ");
  const opening = dmMessage(auth.campaign.id, announcement, storyNarration(leadIn));
  opening.privateTo = session.partyScenes?.[0]?.playerIds;
  if (ambush) opening.toolEvents = [{
    name: "ambush", input: { side: input.ambushBy }, result: { checks: ambush.checks, defenders: ambush.defenders },
  }];
  inTransaction(() => {
    for (const { character } of recovery) updateCharacter(character);
    persistCombat(auth.campaign.id, combat);
    insertMessage(opening);
  });
  void runAutomaticTurns(auth.campaign.id, null, opening);
  broadcastState(auth.campaign.id);
  return { ok: true, turn: computeTurn(auth.campaign.id), encounter };
});

app.post("/api/table/combat/initiative", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { campaign, player } = auth;
  const blocked = playBlocked(campaign.id, false, true);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaign.id)) return reply.code(409).send({ error: "Wait for the combat opening to finish." });
  const input = z.object({ encounterId: z.string().min(1), characterId: z.string().min(1),
    spendInspiration: z.boolean().optional() }).parse(request.body);
  const combat = getCombat(campaign.id);
  if (!combat || !awaitingInitiative(combat) || combatTurn(combat).id !== input.encounterId) {
    return reply.code(409).send({ error: "There are no initiative rolls pending for that encounter." });
  }
  const character = getCharacterById(input.characterId);
  if (!character || character.campaignId !== campaign.id) {
    return reply.code(404).send({ error: "That hero is not at this table." });
  }
  const hostRoll = player.role === "dm" && character.playerId && !onlinePlayerIds(campaign.id).includes(character.playerId);
  if (character.playerId !== player.id && !hostRoll) {
    return reply.code(403).send({ error: "Only the hero’s player can roll initiative while they are connected." });
  }
  if (hostRoll && input.spendInspiration) return reply.code(403).send({ error: "Only the die's owner may spend Bardic Inspiration." });
  const fighter = combat.combatants.find(entry => entry.id === character.id);
  if (input.spendInspiration !== undefined && !fighter?.pendingInitiative) {
    return reply.code(409).send({ error: "Roll initiative before choosing Bardic Inspiration." });
  }
  const choice = hostRoll ? "pass" : input.spendInspiration === undefined ? "offer" : input.spendInspiration ? "spend" : "pass";
  const result = submitInitiative(combat, character, undefined, choice);
  if (!result) return reply.code(409).send({ error: "That hero does not have an initiative roll pending." });
  const { roll, state } = result;
  if (result.pending) {
    persistCombat(campaign.id, state);
    broadcastState(campaign.id);
    return { ok: true, turn: computeTurn(campaign.id) };
  }
  const message = dmMessage(campaign.id, `${character.name} rolls **${roll.total}** for initiative.`);
  message.privateTo = getCampaignPlay(campaign.id).session.partyScenes?.[0]?.playerIds;
  message.playerRollBy = character.name;
  message.toolEvents = [{ name: "initiative", input: { characterId: character.id }, result: { roll, inspiration: result.inspiration } }];
  const order = awaitingInitiative(state) ? null : dmMessage(campaign.id,
    `**Initiative order:** ${state.combatants.filter(hasInitiative)
      .map(({ name, surprised }) => `${name}${surprised ? " (surprised)" : ""}`).join(", ")}.`);
  inTransaction(() => {
    persistCombat(campaign.id, state);
    insertMessage(message);
    if (order) {
      order.privateTo = message.privateTo;
      insertMessage(order);
    }
  });
  broadcastMessage(message);
  broadcastPlayerRoll(message);
  if (order) broadcastMessage(order);
  broadcastState(campaign.id);
  if (order) void runAutomaticTurns(campaign.id, null);
  broadcastTurn(campaign.id);
  return { ok: true, turn: computeTurn(campaign.id), rollMessage: { id: message.id, toolEvents: message.toolEvents } };
});

app.post("/api/table/combat/travel", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId)) return reply.code(409).send({ error: "Wait for the current turn to finish." });

  const { characterId, turnId, choice } = CombatTravelInputSchema.parse(request.body);
  const combat = getCombat(campaignId);
  const traveler = combat?.travel?.find((entry) => entry.characterId === characterId);
  if (!combat?.active || !traveler || turnId !== combatTurn(combat).id) {
    return reply.code(409).send({ error: "That hero has no travel choice pending for this round." });
  }
  const hero = getCharacterById(characterId);
  if (hero?.campaignId !== campaignId || !hero.playerId) {
    return reply.code(409).send({ error: "That hero is no longer at the table." });
  }
  const pending = pendingCombatTravel(combat);
  if (choice === "notify") {
    if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can record that a warning reached a hero." });
    if (traveler.aware) return reply.code(409).send({ error: "This hero is already aware of the fight." });
    const message = {
      ...dmMessage(campaignId, `${hero.name} learns that the others are in a fight.`),
      privateTo: [hero.playerId],
    };
    // An alert can join a travel phase already in progress. Otherwise the hero
    // gets their first choice next round, without interrupting a tactical turn.
    inTransaction(() => {
      saveCombat(campaignId, {
        ...combat,
        travel: combat.travel?.map((entry) => entry === traveler
          ? { ...entry, aware: true, actedRound: pending.length ? combat.round - 1 : combat.round } : entry),
      });
      insertMessage(message);
      touchCampaign(campaignId);
    });
    broadcastMessage(message);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true };
  }
  if (!pending.includes(traveler)) return reply.code(409).send({ error: "That hero has no travel choice pending for this round." });
  if (hero.playerId !== auth.player.id && !(auth.player.role === "dm" && choice === "hold")) {
    return reply.code(403).send({ error: "Only the hero’s player can choose to travel." });
  }
  if (choice !== "hold" && hero.hp <= 0) return reply.code(409).send({ error: "This hero cannot travel." });

   const play = getCampaignPlay(campaignId);
   const progress = campaignProgress(play);
   const shape = wildShapeAtMinute(hero, progress.elapsedMinutes + (progress.activityMinutes ?? 0));
   const beastSpeed = shape && shape.rounds > combat.round - 1 ? wildShapeStats({ wildShape: shape })?.speed : undefined;
   const distance = choice === "hold" ? 0 : (beastSpeed ?? walkingSpeedFor(hero)) * (choice === "dash" ? 2 : 1);
  const remainingFeet = Math.max(0, traveler.remainingFeet - distance);
  const travel = combat.travel!.flatMap((entry) => entry !== traveler ? [entry] : remainingFeet > 0
    ? [{ ...entry, remainingFeet, actedRound: combat.round }] : []);
  let next: CombatState = { ...combat, travel: travel.length ? travel : undefined };
  let arrival: ChatMessage | undefined;
  const recovery = remainingFeet === 0 ? recoverOnInitiative(hero) : null;
  if (remainingFeet === 0) {
     next = joinCombat(next, hero, undefined, progress.elapsedMinutes + (progress.activityMinutes ?? 0));
    const actor = next.combatants.find(({ id }) => id === hero.id)!;
    arrival = dmMessage(campaignId, [
      `${hero.name} reaches the fight and joins initiative (${actor.initiative}).`,
      recovery?.summary,
    ].filter(Boolean).join(" "));
    const scenes = play.session.partyScenes;
    if (scenes?.length) {
      arrival.privateTo = [...scenes[0].playerIds, hero.playerId];
      setPartyScenes(play.session, scenes.map((scene, index) => ({
        ...scene,
        playerIds: index === 0 ? [...new Set([...scene.playerIds, hero.playerId!])]
          : scene.playerIds.filter((id) => id !== hero.playerId),
      })).filter(({ playerIds }) => playerIds.length), getPlayers(campaignId));
      delete play.session.spotlightRounds;
    }
    const effects = progress.explorationSpells?.filter((effect) => !effect.concentration || effect.casterId !== hero.id);
    if (effects?.length !== progress.explorationSpells?.length) {
      play.progress = { ...progress, explorationSpells: effects, revision: progress.revision + 1 };
    }
  }
  inTransaction(() => {
    if (recovery) updateCharacter(recovery.character);
    persistCombat(campaignId, next);
    if (arrival) {
      saveCampaignPlay(campaignId, play);
      insertMessage(arrival);
    }
    touchCampaign(campaignId);
  });
  if (arrival) {
    broadcast(campaignId, ({ playerId, role }) => ({ type: "campaign-play", play: playView(play, playerId, role) }));
    broadcastMessage(arrival);
  }
  broadcastState(campaignId);
  if (!pendingCombatTravel(next).length) void runAutomaticTurns(campaignId, null);
  broadcastTurn(campaignId);
  return { ok: true };
});

app.post("/api/table/spells/message", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  const play = getCampaignPlay(campaignId);
  if (play.session.status !== "active" || resolving.has(campaignId)) {
    return reply.code(409).send({ error: "Wait for the table to be ready before casting Message." });
  }
  const input = CastMessageSpellSchema.parse(request.body);
  const caster = getCharacterById(auth.player.characterId ?? "");
  if (!caster || caster.campaignId !== campaignId || caster.playerId !== auth.player.id || caster.hp <= 0 ||
    !characterSpells(caster).some(({ key }) => key === "message")) {
    return reply.code(409).send({ error: "Your conscious character must know Message." });
  }
  const target = getCharacterById(input.targetId);
  if (!target || target.campaignId !== campaignId || !target.playerId || target.playerId === auth.player.id || target.hp <= 0) {
    return reply.code(409).send({ error: "Choose another conscious player character." });
  }

  const combat = getCombat(campaignId);
  let next: CombatState | undefined;
  let window: MessageSpellWindow;
  if (combat?.active) {
    if (pendingCombatTravel(combat).length) return reply.code(409).send({ error: COMBAT_TRAVEL_PENDING });
    const actor = currentCombatant(combat);
    const recipient = combat.combatants.find(({ id }) => id === target.id);
    const turn = combatTurn(combat);
     if (actor?.id !== caster.id || input.turnId !== turn.id || !canTakeCombatAction(actor) ||
      actor.rage || actor.wildShape || pendingCombatReaction(combat) || turn.proposal) {
      return reply.code(409).send({ error: "Cast Message on your turn when no combat prompt is pending." });
    }
     const marker = combat.combatants.find(({ kind }) => kind === "monster")?.id;
     if (isSilenced(combat, actor)) return reply.code(409).send({ error: "Message cannot be cast inside Silence." });
     if (!marker || !recipient || recipient.withdrawn || recipient.hp <= 0 || isSilenced(combat, recipient) ||
      combatConditions(recipient).some((condition) => condition === "deafened" || condition === "unconscious") ||
      (encounterDistance(combat, actor, recipient) ?? 0) > 120) {
      return reply.code(409).send({ error: "Choose a player character in the encounter who can hear and is within 120 feet." });
    }
    const spent = spendCombatAction(turn, SPELLS.message);
    if (!spent.ok) return reply.code(409).send({ error: spent.error });
    next = { ...combat, turn: spent.turn, combatants: combat.combatants.map((candidate) =>
      candidate.id === actor.id ? breakInvisibility(candidate) : candidate) };
    window = { kind: "combat", round: combat.round, marker };
  } else {
    if (input.turnId || !samePartyScene(caster, target, play.session.partyScenes)) {
      return reply.code(409).send({ error: "Choose a player character in your current scene." });
    }
    window = { kind: "exploration", expiresAt: Date.now() + 60_000 };
  }

  const message: ChatMessage = {
    id: newId(), campaignId, role: "user", authorId: auth.player.id, authorName: caster.name,
    content: input.content, privateTo: [auth.player.id, target.playerId],
    toolEvents: [{ name: "message_spell", input: {}, result: window }], createdAt: new Date().toISOString(),
  };
  inTransaction(() => {
    if (next) saveCombat(campaignId, next);
    insertMessage(message);
    touchCampaign(campaignId);
  });
  broadcastMessage(message);
  if (next) broadcastState(campaignId);
  return { ok: true };
});

app.post("/api/table/spells/message/:id/reply", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { id } = request.params as { id: string };
  const { content } = ReplyToMessageSpellSchema.parse(request.body);
  const campaignId = auth.campaign.id;
  const result = inTransaction(() => {
    const original = getMessage(campaignId, id);
    if (!original?.authorId || original.authorId === auth.player.id ||
      !original.privateTo?.includes(auth.player.id) || !original.privateTo.includes(original.authorId)) return null;
    const window = messageSpellWindow(original);
    const caster = getPlayerById(original.authorId);
    const character = getCharacterById(auth.player.characterId ?? "");
    if (!window || !caster || caster.campaignId !== campaignId || window.replied ||
      !character || character.campaignId !== campaignId || character.hp <= 0) return null;
    const combat = getCombat(campaignId);
    if (window.kind === "combat") {
      const casterIndex = combat?.combatants.findIndex((actor) => actor.id === caster.characterId) ?? -1;
      const responder = combat?.combatants.find(({ id }) => id === character.id);
      if (!combat?.active || !responder || responder.withdrawn || casterIndex < 0 || !combat.combatants.some(({ id }) => id === window.marker) ||
        combatConditions(responder).some((condition) => ["paralyzed", "petrified", "unconscious"].includes(condition)) ||
        (combat.round !== window.round && (combat.round !== window.round + 1 || combat.turnIndex >= casterIndex))) return null;
    } else if (combat?.active || Date.now() >= window.expiresAt) return null;
    original.toolEvents = [{ name: "message_spell", input: {}, result: { ...window, replied: true } }];
    updateMessageToolEvents(original);
    const response: ChatMessage = {
      id: newId(), campaignId, role: "user", authorId: auth.player.id, authorName: character.name,
      content, privateTo: [original.authorId, auth.player.id], toolEvents: [{ name: "message_spell_reply", input: {}, result: {} }],
      createdAt: new Date().toISOString(),
    };
    insertMessage(response);
    return { original, response };
  });
  if (!result) return reply.code(409).send({ error: "No Message reply is available." });
  broadcastMessage(result.original);
  broadcastMessage(result.response);
  return { ok: true };
});

app.post("/api/table/actions", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { content, turnId } = SendMessageSchema.parse(request.body);
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId, auth.player.role === "dm");
  if (blocked) return reply.code(409).send({ error: blocked });

  if (resolving.has(campaignId)) {
    return reply
      .code(409)
      .send({ error: "The table is resolving the current turn. Wait a moment." });
  }

  const pendingCombat = getCombat(campaignId);
  if (pendingCombatTravel(pendingCombat).length) return reply.code(409).send({ error: COMBAT_TRAVEL_PENDING });
  if (pendingCombatReaction(pendingCombat)) return reply.code(409).send({ error: REACTION_PENDING });
  if (pendingCombat?.active && pendingCombat.turn?.pendingAttack) return reply.code(409).send({ error: ATTACK_PENDING });
  const turn = computeTurn(campaignId);
  if (turnId && (!pendingCombat?.active || turnId !== combatTurn(pendingCombat).id)) {
    return reply.code(409).send({ error: "That combat turn has already changed." });
  }
  if (turn.mode === "exploration" && auth.player.role === "player") {
    return reply.code(409).send({ error: "Respond to the current free-play prompt to submit an action." });
  }
  if (auth.player.role !== "dm" && turn.mode === "combat") {
    if (!turn.activePlayerId) {
      return reply
        .code(409)
        .send({ error: "The Dungeon Master is resolving the enemy turns." });
    }
    if (turn.activePlayerId !== auth.player.id) {
      const active = getPlayerById(turn.activePlayerId);
      return reply
        .code(409)
        .send({ error: `It is ${active?.name ?? "another player"}'s turn.` });
    }
    const current = turn.activeCombatantId ? getCharacterById(turn.activeCombatantId) : null;
    if (current && isDying(current)) {
      return reply.code(409).send({ error: "Roll a death save before acting." });
    }
  }

  const message: ChatMessage = {
    id: newId(),
    campaignId,
    role: "user",
    authorId: auth.player.id,
    authorName: auth.player.name,
    content,
    toolEvents: [],
    createdAt: new Date().toISOString(),
  };
  const play = getCampaignPlay(campaignId);
  message.privateTo = play.session.partyScenes?.[0]?.playerIds;
  if (pendingCombat?.active && turn.mode === "combat" && auth.player.role === "player") {
    const combat = pendingCombat;
    const actor = currentCombatant(combat);
    if (!actor || !canTakeCombatAction(actor)) return reply.code(409).send({ error: "This hero cannot act right now." });
    if (combat.turn?.proposal) return reply.code(409).send({ error: "Resolve or withdraw the current proposal first." });
    inTransaction(() => {
      saveCombat(campaignId, {
        ...combat,
        turn: { ...combatTurn(combat), proposal: { id: newId(), content } },
      });
      insertMessage(message);
      touchCampaign(campaignId);
    });
    broadcastMessage(message);
    broadcastState(campaignId);
    return reply.code(202).send({ ok: true, turn });
  }

  if (emptyAutomaticDecision(play.session.decision) || play.pendingOpeningDecision) {
    play.session.decision = null;
    delete play.pendingOpeningDecision;
    commitPlayUpdate(campaignId, play, message);
  } else {
    insertMessage(message);
    broadcastMessage(message);
  }
  touchCampaign(campaignId);

  const instruction = `The host (${auth.player.name}) has sent a direction to the table: "${content}". Follow it while staying consistent with the fiction; resolve any required rolls with tools.`;

  void runTurnChain(
    campaignId,
    instruction,
    auth.player.id,
    undefined, [], undefined, undefined, undefined, undefined, undefined, content,
  );
  return reply.code(202).send({ ok: true, turn: computeTurn(campaignId) });
});

app.post("/api/table/combat/rulings/suggest", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth || auth.player.role !== "dm") return unauthorized(reply);
  if (env.mock) return reply.code(503).send({ error: "An AI provider is required for ruling suggestions." });
  const { id } = z.object({ id: z.string().min(1).max(200) }).parse(request.body);
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  const combat = getCombat(campaignId);
  const proposal = combat?.turn?.proposal;
  const actor = combat && currentCombatant(combat);
  const hero = actor && getCharacterById(actor.id);
  if (!combat?.active || proposal?.id !== id || !hero) {
    return reply.code(409).send({ error: "That combat proposal is no longer pending." });
  }
  try {
    const draft = await suggestCombatRuling({
      intent: proposal.content,
      hero: { name: hero.name, gender: hero.gender, className: hero.className, level: hero.level, skills: hero.skills },
      encounter: combat.combatants.filter(({ hp, withdrawn }) => hp > 0 && !withdrawn)
        .map(({ name, zoneId }) => {
          const zone = combat.layout?.zones.find(({ id }) => id === zoneId);
          return zone ? `${name} in ${zone.name}` : name;
        }).join("; "),
      recentStory: getMessages(campaignId).filter(({ narration, privateTo }) => !privateTo && narration?.length)
        .slice(-3).map(({ narration }) => narration!.join(" ").slice(0, 600)),
    });
    if (getCombat(campaignId)?.turn?.proposal?.id !== id) {
      return reply.code(409).send({ error: "That combat proposal is no longer pending." });
    }
    return draft;
  } catch (error) {
    request.log.warn({ err: error }, "Combat ruling suggestion failed");
    return reply.code(502).send({ error: "The AI couldn't suggest a ruling. You can still rule manually." });
  }
});

app.post("/api/table/combat/rulings", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const input = CombatRulingInputSchema.parse(request.body);
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  const combat = getCombat(campaignId);
  const proposal = combat?.turn?.proposal;
  const actor = combat && currentCombatant(combat);
  if (!combat?.active || proposal?.id !== input.id || actor?.kind !== "pc") {
    return reply.code(409).send({ error: "That combat proposal is no longer pending." });
  }
  const host = auth.player.role === "dm";
  if (!host && (input.kind !== "dismiss" || actor.playerId !== auth.player.id)) {
    return reply.code(403).send({ error: "Only the host can rule; only the host or proposing player can dismiss." });
  }
  if (resolving.has(campaignId) || pendingCombatReaction(combat) || combat.turn?.pendingAttack) {
    return reply.code(409).send({ error: "Finish the pending combat prompt or action first." });
  }
  const character = getCharacterById(actor.id);
  if (!character) return reply.code(409).send({ error: "This hero is no longer at the table." });

  const applied = inTransaction(() => {
    const next = input.kind === "dismiss"
      ? {
        ok: true as const,
        state: { ...combat, turn: { ...combatTurn(combat), proposal: undefined } },
        content: `${actor.name}'s proposal was ${host ? "dismissed by the host" : "withdrawn"}: ${input.reason}`,
        result: { summary: host ? "Dismissed" : "Withdrawn" },
      }
      : resolveCombatRuling(combat, character, input, getCampaignPlay(campaignId).session.difficulty);
    if (!next.ok) return next;
    const outcome = combatOutcome(next.state);
    const advanced = outcome !== "ongoing" || currentCombatant(next.state)?.hp === 0
      ? advanceTurn(next.state) : { state: next.state, outcome };
    persistCombat(campaignId, advanced.state);
    const message = dmMessage(campaignId, next.content);
    message.toolEvents = [{
      name: "combat_ruling",
      input: { ...input, intent: proposal.content, characterId: character.id, decidedBy: auth.player.name },
      result: next.result,
    }];
    const messages = [message];
    if (advanced.outcome !== "ongoing") messages.push(combatOutcomeMessage(campaignId, advanced.outcome, advanced.state));
    for (const entry of messages) insertCombatMessage(entry, combat);
    touchCampaign(campaignId);
    return { ok: true as const, messages, state: advanced.state, outcome: advanced.outcome };
  });
  if (!applied.ok) return reply.code(409).send({ error: applied.error });
  publishCombatMessages(campaignId, applied.messages, combat, applied.state, applied.outcome);
  void runAutomaticTurns(campaignId, combatTurn(combat).id);
  broadcastState(campaignId);
  broadcastTurn(campaignId);
  return { ok: true, turn: computeTurn(campaignId) };
});

app.post("/api/table/combat/vulnerabilities", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth || auth.player.role !== "dm") return unauthorized(reply);
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  const input = CombatVulnerabilityInputSchema.parse(request.body);
  const combat = getCombat(campaignId);
  if (pendingCombatTravel(combat).length) return reply.code(409).send({ error: COMBAT_TRAVEL_PENDING });
  if (!combat?.active || combatTurn(combat).id !== input.turnId || resolving.has(campaignId) ||
      pendingCombatReaction(combat) || combat.turn?.pendingAttack) {
    return reply.code(409).send({ error: "Wait for a current combat turn with no pending prompt." });
  }
  const target = combat.combatants.find(({ id, withdrawn }) => id === input.targetId && !withdrawn);
  if (target?.kind !== "pc") return reply.code(409).send({ error: "Choose a hero in the encounter." });

  const effects = target.vulnerabilities ?? [];
  const remaining = effects.filter(({ type, source }) => type !== input.type || source !== input.source);
  const exists = remaining.length < effects.length;
  const adding = input.operation === "add";
  if (adding === exists) return { ok: true };

  const vulnerabilities = adding ? [...effects, { type: input.type, source: input.source }] : remaining;
  const next = {
    ...combat,
    combatants: combat.combatants.map((candidate) => candidate.id === target.id
      ? { ...candidate, vulnerabilities: vulnerabilities.length ? vulnerabilities : undefined }
      : candidate),
  };
  const label = input.type === "all" ? "all damage" : `${input.type} damage`;
  const message = dmMessage(campaignId, adding
    ? `${target.name} gains vulnerability to ${label} (${input.source}).`
    : `${input.source} no longer makes ${target.name} vulnerable to ${label}.`);
  inTransaction(() => {
    saveCombat(campaignId, next);
    insertCombatMessage(message, combat, false);
  });
  broadcastMessage(message);
  broadcastState(campaignId);
  return { ok: true };
});

app.post("/api/table/combat/falls", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can confirm a fall." });
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  const input = CombatFallSchema.parse(request.body);
  const combat = getCombat(campaignId);
  if (!combat?.active || resolving.has(campaignId) || pendingCombatTravel(combat).length ||
    combatTurn(combat).id !== input.turnId || (combat.turn?.fallRevision ?? 0) !== input.revision ||
    input.revision >= Number.MAX_SAFE_INTEGER) {
    return reply.code(409).send({ error: "Confirm the fall from the current turn." });
  }
  const result = resolveFall({ ...combat, turn: { ...combatTurn(combat), fallRevision: input.revision + 1 } },
    input.falling, getCharacterById);
  if (!result.ok) return reply.code(409).send({ error: result.error });
  const resolved = result.state.pendingReaction
    ? { state: result.state, outcome: "ongoing" as const, action: null }
    : resumeDamageStep(result.state, undefined);
  persistMonsterTurn(campaignId, combat, { ...resolved, log: result.summary });
  void runAutomaticTurns(campaignId, input.turnId);
  broadcastState(campaignId);
  broadcastTurn(campaignId);
  return { ok: true };
});

app.post("/api/table/combat/saves", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth || auth.player.role !== "dm") return unauthorized(reply);
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  const combat = getCombat(campaignId);
  if (pendingCombatTravel(combat).length) return reply.code(409).send({ error: COMBAT_TRAVEL_PENDING });
  if (!combat?.active || resolving.has(campaignId) || pendingCombatReaction(combat) || combat.turn?.pendingAttack) {
    return reply.code(409).send({ error: "Wait for a combat turn with no pending prompt." });
  }
  const input = RequestCombatSaveSchema.parse(request.body);
  const target = combat.combatants.find(({ id }) => id === input.targetId);
  if (target?.kind !== "pc" || !target.playerId || target.withdrawn || target.hp <= 0) {
    return reply.code(409).send({ error: "Choose a living player character in the encounter." });
  }
  if ((input.againstPoison && hasPoisonImmunity(target)) ||
    (input.againstCharm && hasCharmImmunity(target, combat)) ||
    (input.againstFear && hasFearImmunity(target, combat))) {
    return reply.code(409).send({ error: "This hero is immune to the selected effect." });
  }
  saveCombat(campaignId, { ...combat, pendingReaction: { ...input, id: newId(), kind: "save" } });
  broadcastState(campaignId);
  return { ok: true };
});

app.post("/api/table/combat/ready-trigger", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can confirm a readied trigger." });
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  const { targetId } = z.object({ targetId: z.string().min(1).max(200) }).parse(request.body);
  const combat = getCombat(campaignId);
  const actor = combat?.combatants.find(({ id }) => id === targetId);
  const ready = actor && readiedAction(actor);
  if (!combat?.active || resolving.has(campaignId) || pendingCombatReaction(combat) || combat.turn?.pendingAttack || combat.turn?.proposal ||
    combat.timeStop || !actor?.playerId || !ready || automaticReadyDistance(ready) || !canReact(actor) ||
    (ready.kind === "ready-spell" && !canReleaseReadiedSpell(combat, actor))) {
    return reply.code(409).send({ error: "Choose an eligible hero with a readied action between combat rolls." });
  }
  saveCombat(campaignId, { ...combat, pendingReaction: { id: newId(), kind: ready.kind, targetId } });
  broadcastState(campaignId);
  broadcastTurn(campaignId);
  return { ok: true };
});

function tableDeathSave(campaignId: string, combat: CombatState, spend?: boolean) {
  const current = currentCombatant(combat);
  const offer = spend === undefined && current && getCharacterById(current.id)?.playerId && offerDeathSaveInspiration(combat);
  if (offer) return { state: offer.state, message: dmMessage(campaignId, offer.summary), outcome: "ongoing" as const, waiting: true };
  const saved = resolveCombatDeathSave(combat, undefined, next => advanceTableTurn(campaignId, next), spend);
  if (!saved) return null;
  const message = deathSaveMessage(campaignId, saved);
  const hazards = areaHazardMessage(campaignId, saved.areaEvents);
  if (hazards) {
    message.content += ` ${hazards.content}`;
    message.toolEvents.push(...hazards.toolEvents);
  }
  return { state: saved.state, message, outcome: saved.outcome, waiting: false };
}

function persistTableDeathSave(campaignId: string, combat: CombatState, spend?: boolean) {
  const save = tableDeathSave(campaignId, combat, spend);
  if (!save) return false;
  const messages = [save.message];
  if (save.outcome !== "ongoing") messages.push(combatOutcomeMessage(campaignId, save.outcome, save.state));
  inTransaction(() => {
    persistCombat(campaignId, save.state);
    for (const message of messages) insertCombatMessage(message, combat, !save.waiting);
  });
  publishCombatMessages(campaignId, messages, combat, save.state, save.outcome);
  return true;
}

type ManeuverChoice = Extract<NonNullable<CombatState["pendingReaction"]>, { kind: "maneuver-inspiration" }>;

function tableManeuver(campaignId: string, combat: CombatState, hero: Character,
  attempt: Exclude<ManeuverChoice["attempt"], { kind: "hold-grapple" }>,
  opponentId: string, useGuidance = false, saved?: { roll: ManeuverChoice["roll"]; inspiration?: ReturnType<typeof rollDice> }) {
  const actor = currentCombatant(combat)!;
  const input = { ...attempt, targetId: opponentId, turnId: combatTurn(combat).id, useGuidance };
  const offer = !saved && offerManeuverInspiration(combat, hero, opponentId, attempt, useGuidance);
  if (offer) {
    const message = dmMessage(campaignId, `${actor.name} rolls ${offer.roll.total}. Choose whether to spend Bardic Inspiration.`);
    message.toolEvents.push({ name: "check_roll", input, result: { roll: offer.roll, guidance: offer.guidance } });
    return { ok: true as const, state: offer.state, message };
  }
  const inspiration = saved?.inspiration;
  const prefix = inspiration ? `Bardic Inspiration adds ${inspiration.total}. ` : "";
  if (attempt.kind === "escape-grapple") {
    const escape = resolveHeroGrappleEscape(combat, actor, hero, attempt.skill, undefined, useGuidance, saved?.roll);
    if (!escape.ok) return escape;
    const engulfed = actor.grapple && "engulfed" in actor.grapple && actor.grapple.engulfed;
    const label = engulfed ? "Engulf" : "grapple";
    const check = engulfed ? "Strength" : SKILL_LABELS[attempt.skill];
    const message = dmMessage(campaignId, `${prefix}${actor.name} ${escape.success ? "escapes" : "fails to escape"} ${escape.source.name}'s ${label} (${check} ${escape.check.total}).`);
    message.toolEvents.push({ name: "escape_grapple", input, result: { check: escape.check, dc: escape.dc,
      success: escape.success, guidance: escape.guidance, inspiration } });
    return { ok: true as const, state: escape.state, message };
  }
  const maneuver = resolveManeuver(combat, actor, hero, attempt.kind, opponentId, attempt.kind === "shove" ? attempt.zoneId : undefined,
    undefined, useGuidance, saved?.roll);
  if (!maneuver.ok) return maneuver;
  const { target, check, opposition, defenseAbility, success, destination } = maneuver;
  const description = success
    ? attempt.kind === "pin" ? `is pinned; ${actor.name} is also restrained until the grapple ends`
      : attempt.kind === "grapple" ? "is grappled" : destination ? `is pushed to ${destination.name}` : "falls prone"
    : attempt.kind === "pin" ? "avoids the pin" : attempt.kind === "grapple" ? "avoids the grapple" : "stands firm";
  const contest = check && opposition ? `: Athletics ${check.total}${target.kind === "pc" ? ` vs ${defenseAbility === "str" ? "Athletics" : "Acrobatics"} ${opposition.total}` : ""}` : "";
  const message = dmMessage(campaignId, `${prefix}${actor.name} tries to ${attempt.kind} ${target.name}${contest} — ${target.name} ${description}.`);
  message.toolEvents.push({ name: attempt.kind, input, result: { check, opposition, success, guidance: maneuver.guidance, inspiration } });
  const hazards = areaHazardMessage(campaignId, maneuver.areaEvents);
  if (hazards) {
    message.content += ` ${hazards.content}`;
    message.toolEvents.push(...hazards.toolEvents);
  }
  return { ok: true as const, state: maneuver.state, message };
}

function finishSpellCheck(campaignId: string, combat: CombatState, challenge: SpellChallenge, roll: D20Result,
  dice: { guidance?: ReturnType<typeof rollDice>; inspiration?: ReturnType<typeof rollDice> }) {
  const actor = currentCombatant(combat)!;
  const { spell } = challenge;
  const prefix = dice.inspiration ? `Bardic Inspiration adds ${dice.inspiration.total}. ` : "";
  const turnId = combatTurn(combat).id;
  if (spell === "minor_illusion") {
    const result = inspectMinorIllusion(combat, actor, challenge.illusionId, "investigate", roll.modifier, undefined, false, undefined, roll);
    if (!result.ok) return result;
    const message = dmMessage(campaignId, prefix + result.summary);
    message.toolEvents.push({ name: "inspect-minor-illusion", input: { turnId, illusionId: challenge.illusionId, method: "investigate" },
      result: { check: result.check, success: result.success, dc: result.dc, ...dice } });
    return { ok: true as const, state: result.state, message };
  }
  const ability = spell === "black_tentacles" ? challenge.ability : "str";
  const escape = spell === "maze" ? escapeMaze(combat, actor, roll.modifier, undefined, roll)
    : resolveEntangleEscape(combat, actor, roll.modifier, undefined, spell, ability, roll);
  if (!escape.ok) return escape;
  const dc = "dc" in escape ? escape.dc : 20;
  const label = spell === "maze" ? "Intelligence" : ability === "str" ? "Strength" : "Dexterity";
  const outcome = spell === "maze" ? (escape.success ? "escapes the maze" : "fails to escape the maze")
    : escape.success ? "breaks free" : "remains restrained";
  const message = dmMessage(campaignId, `${prefix}${actor.name} rolls ${label} ${escape.check!.total} vs DC ${dc} — ${outcome}.`);
  message.toolEvents.push({ name: `escape_${spell}`, input: { turnId, kind: `escape-${spell.replaceAll("_", "-")}`,
    ...(spell === "black_tentacles" && { ability }) }, result: { check: escape.check, dc, success: escape.success, ...dice } });
  return { ok: true as const, state: escape.state, message };
}

type InspiredCheck = Extract<NonNullable<CombatState["pendingReaction"]>, { kind: "check-inspiration" }>;

function finishCombatCheck(state: CombatState, skill: Exclude<InspiredCheck["skill"], "encounter-task">, roll: InspiredCheck["roll"], patientId?: string) {
  const actor = currentCombatant(state)!;
  if (skill === "medicine") {
    const patient = stabilizationTargets(state, actor).find(candidate => candidate.id === patientId);
    const aid = patient && applyMedicineCheck(patient, roll);
    if (!patient || !aid) return null;
    return { name: "stabilize", state: { ...state, combatants: state.combatants.map(candidate =>
      candidate.id === patient.id ? withCombatantVitality(candidate, aid.target) : candidate) },
      result: { roll, dc: aid.dc, success: aid.success },
      summary: `${actor.name} tries to stabilize ${patient.name}: Medicine ${roll.total} vs DC ${aid.dc} — ${aid.success ? "stable at 0 HP" : "still dying"}.` };
  }
  if (skill === "perception") {
    const search = applySearchRoll(state, actor, roll);
    const found = search.found;
    return { name: "search", state: search.state, result: { roll, foundIds: found.map(({ id }) => id) },
      summary: `${actor.name} Searches (Perception ${roll.total}) and ${found.length
        ? `finds ${found.map(({ name }) => name).join(", ")}` : "finds no one"}.` };
  }
  const hidden = applyHideRoll(state, actor, roll);
  const hiddenFrom = hidden?.actor.hiding?.from ?? [];
  const count = hiddenFrom.length;
  return { name: "hide", state: { ...state, combatants: state.combatants.map(candidate =>
    candidate.id === actor.id && hidden ? hidden.actor : candidate) }, result: { roll, hiddenFrom },
    summary: `${actor.name} tries to Hide (Stealth ${roll.total}) and ${count
      ? `hides from ${count} ${count === 1 ? "enemy" : "enemies"}` : "fails to hide"}.` };
}

function finishTableEffectSave(campaignId: string, combat: CombatState, next: CombatState, hero: Character,
  pending: Extract<NonNullable<CombatState["pendingReaction"]>, { kind: "save" }>, roll: D20Result,
  message: ChatMessage, spent?: Character | null) {
  if (pending.monsterSave || pending.fallFocus) {
    const result = pending.fallFocus ? resumeFallFocus(next, pending, roll, getCharacterById)
      : resumeMonsterSave(next, spent ?? hero, pending, roll, undefined,
        getCampaignPlay(campaignId).session.difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
    persistMonsterTurn(campaignId, combat, result, undefined, { message, spent });
    if (message.playerRollBy) broadcastPlayerRoll(message);
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId), rollMessage: message.playerRollBy ? { id: message.id, toolEvents: message.toolEvents } : undefined };
  }
  const resume = pending.playerBurst ? resumePlayerBurst : pending.hazard ? resumeHazardSave : pending.initialSpell ? resumeInitialSave : pending.grease ? resumeGreaseSave : resumeEndTurnSave;
  const advanced = resume(next, spent ?? hero, pending, roll, undefined,
    getCampaignPlay(campaignId).session.difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
  const { state, outcome } = advanced;
  const messages = [message, conditionSaveMessage(campaignId, advanced.conditionSaves),
    acidArrowMessage(campaignId, advanced.acidArrow), areaHazardMessage(campaignId, advanced.areaEvents),
    legendaryAttackMessage(campaignId, advanced.legendaryAttacks),
    advanced.reactionLog ? dmMessage(campaignId, advanced.reactionLog) : null,
    outcome === "ongoing" ? null : combatOutcomeMessage(campaignId, outcome, state),
  ].filter((entry): entry is ChatMessage => Boolean(entry));
  inTransaction(() => {
    if (spent) updateCharacter(spent);
    persistCombat(campaignId, state);
    for (const entry of messages) insertCombatMessage(entry, combat, !pendingCombatReaction(state));
  });
  publishCombatMessages(campaignId, messages, combat, state, outcome);
  if (message.playerRollBy) broadcastPlayerRoll(message);
  void runAutomaticTurns(campaignId, combatTurn(combat).id);
  broadcastState(campaignId);
  broadcastTurn(campaignId);
  return { ok: true, turn: computeTurn(campaignId), rollMessage: message.playerRollBy ? { id: message.id, toolEvents: message.toolEvents } : undefined };
}

app.post("/api/table/combat/reactions", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId)) return reply.code(409).send({ error: "Wait for the current action to resolve." });
  const input = CombatReactionInputSchema.parse(request.body);
  const combat = getCombat(campaignId);
  const pending = pendingCombatReaction(combat);
  if (!combat?.active || !pending || pending.id !== input.id) {
    return reply.code(409).send({ error: "That reaction is no longer pending." });
  }
  const npcGazeTarget = pending.kind === "gaze-consent"
    ? combat.combatants.find(actor => actor.id === pending.targetId && actor.kind === "monster") : undefined;
  if (npcGazeTarget && pending.kind === "gaze-consent") {
    if (auth.player.role !== "dm") return reply.code(403).send({ error: "Only the host can respond for the NPC." });
    if (input.response !== "accept-gaze" && input.response !== "pass") {
      return reply.code(409).send({ error: "Accept or decline Gaze of Two Minds." });
    }
    const warlock = getCharacterById(pending.attackerId);
    const accepted = input.response === "accept-gaze";
    const state = warlock && respondGazeConsent(combat, warlock, pending, accepted);
    if (!state) return reply.code(409).send({ error: "That sensory link is no longer available." });
    const log = accepted ? `${npcGazeTarget.name} shares their senses through Gaze of Two Minds.` : `${npcGazeTarget.name} declines Gaze of Two Minds.`;
    persistMonsterTurn(campaignId, combat, { state, outcome: "ongoing", action: null, log });
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  const character = getCharacterById(pending.targetId);
  if (!character || character.campaignId !== campaignId) return reply.code(409).send({ error: "The target is no longer at this table." });
  const hostResponse = auth.player.role === "dm" && (input.response === "pass" || input.response === "roll-save" ||
    ((input.response === "finish-ready-attack" || input.response === "finish-ready-spell") && !input.spendInspiration) ||
    ((input.response === "roll-opportunity-damage" || input.response === "roll-ready-damage") &&
      input.smiteSlot === undefined && !input.stunningStrike));
   if (character.playerId !== auth.player.id && !hostResponse) {
    return reply.code(403).send({ error: "Only this hero's owner can choose a response. The host can pass on reactions or roll required saves." });
  }
  if (pending.kind === "gaze-consent") {
    if (input.response !== "accept-gaze" && input.response !== "pass") {
      return reply.code(409).send({ error: "Accept or decline Gaze of Two Minds." });
    }
    const warlock = getCharacterById(pending.attackerId);
    if (!warlock) return reply.code(409).send({ error: "The Warlock is no longer at this table." });
    const accept = input.response === "accept-gaze";
    const state = respondGazeConsent(combat, warlock, pending, accept);
    if (!state) return reply.code(409).send({ error: "That sensory link is no longer available." });
    const log = accept ? `${warlock.name} uses Gaze of Two Minds through ${character.name}'s senses.`
      : `${character.name} declines Gaze of Two Minds.`;
    persistMonsterTurn(campaignId, combat, { state, outcome: "ongoing", action: null, log });
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
   if (pending.kind === "cutting-words" || pending.kind === "cutting-words-area") {
    const response = (input.response === "cutting-words" || input.response === "pass") &&
      respondCuttingWords(combat, character, input.response === "cutting-words", undefined, getCampaignPlay(campaignId).session.difficulty,
         heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction,
         input.response === "cutting-words" ? input.damagePart : undefined);
    if (!response) return reply.code(409).send({ error: "Choose whether to use Cutting Words on this roll." });
    persistMonsterTurn(campaignId, combat, response.result, { input, kind: pending.kind, updatedCaster: response.updatedBard });
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "empowered-spell") {
    if (input.response !== "empower-spell" && input.response !== "pass") {
      return reply.code(409).send({ error: "Choose damage dice to reroll or keep the original damage." });
     }
     const original = pendingEmpoweredDamage(combat, character, pending);
     const indices = input.response === "empower-spell" ? input.dice : [];
     const missileDice = empoweredMissileDice(combat, pending);
     if (missileDice && indices.some(index => !missileDice[index] || missileDice[index]?.shielded)) {
       return reply.code(409).send({ error: "Choose dice for darts that reach their targets." });
     }
     const used = pending.rays?.empoweredDiceUsed ?? 0;
     const roll = original && resolveEmpoweredDamage(character, original, indices, used);
     if (!roll) return reply.code(409).send({ error: "Choose distinct damage dice within your Charisma limit for this spell." });
     if (pending.rays && pending.attack) {
       const firstSpend = indices.length > 0 && used === 0;
       const supplies = characterSupplies(character);
       const updatedCaster = firstSpend ? { ...character, supplies: { ...supplies, revision: supplies.revision + 1,
         sorceryPointsSpent: (supplies.sorceryPointsSpent ?? 0) + 1,
       } } : undefined;
       const next = { ...combat, pendingReaction: undefined };
       const result = resumeHeroRays(next, { ...pending.rays, empoweredDiceUsed: used + indices.length }, character.id,
         getCampaignPlay(campaignId).session.difficulty, {
           attack: pending.attack, uncannyDodge: Boolean(pending.uncannyDodge), damageRoll: roll,
         }, updatedCaster);
       const summary = indices.length ? `${character.name} uses Empowered Spell: ${roll.rolls.join(", ")}${firstSpend ? " (1 sorcery point)" : ""}.`
         : `${character.name} keeps the damage roll.`;
       persistMonsterTurn(campaignId, combat, { ...result, log: [summary, result.log].filter(Boolean).join(" ") },
         { input, kind: pending.kind, updatedCaster });
       void runAutomaticTurns(campaignId, combatTurn(combat).id);
       broadcastState(campaignId);
       broadcastTurn(campaignId);
       return { ok: true, turn: computeTurn(campaignId) };
     }
    const applied = inTransaction(() => {
      const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player,
        character.id, undefined, undefined, { ...combat, pendingReaction: undefined });
       const cast = {
         spell: pending.spell, slotLevel: pending.slotLevel || undefined, targetId: pending.recipientId, zoneId: pending.zoneId,
         targetIds: pending.missiles?.targetIds ?? pending.group?.selected,
         metamagic: pending.metamagic, heightenedTargetId: pending.heightenedTargetId, carefulIds: pending.carefulIds,
       };
       const missiles = pending.missiles;
       const result = buildTools(context, undefined, false, {
          counteredCast: "continue", empoweredDamage: { roll, spent: input.response === "empower-spell", group: pending.group },
         releasedSpell: pending.readied,
         missileCast: missiles && { ...missiles, readied: pending.readied, metamagic: pending.metamagic,
           declined: [...new Set(missiles.targetIds)].filter(id => !missiles.protection.some(ward => ward.targetId === id)) },
         defendedAttack: pending.attack && { attack: pending.attack, uncannyDodge: Boolean(pending.uncannyDodge) },
       }).cast_spell.resolve(cast);
       if (!result.ok) return result;
       let state = context.combat!;
       if (pending.readied) {
         const promoted = offerQueuedReady(state);
         if (promoted !== state) saveCombat(campaignId, promoted);
         state = promoted;
       }
      const waiting = pendingCombatReaction(state);
      const outcome = waiting ? "ongoing" : combatOutcome(state);
      const message = dmMessage(campaignId, result.summary);
      message.toolEvents.push({ name: "cast_spell", input: cast, result });
      const messages = [message];
      if (outcome !== "ongoing") {
        state = { ...state, active: false };
        persistCombat(campaignId, state);
        messages.push(combatOutcomeMessage(campaignId, outcome, state));
      }
      for (const entry of messages) insertCombatMessage(entry, combat, entry !== message || !waiting);
      return { ok: true as const, state, outcome, messages };
    });
    if (!applied.ok) return reply.code(409).send({ error: applied.error });
    publishCombatMessages(campaignId, applied.messages, combat, applied.state, applied.outcome);
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "protection") {
    const result = (input.response === "protection" || input.response === "pass") &&
      respondProtection(combat, character, input.response === "protection", undefined, getCampaignPlay(campaignId).session.difficulty,
        heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
    if (!result) return reply.code(409).send({ error: "Choose whether to protect the target of this attack." });
    persistMonsterTurn(campaignId, combat, result, { input, kind: pending.kind });
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "death-save-inspiration") {
    if ((input.response !== "inspire-save" && input.response !== "pass") ||
      !persistTableDeathSave(campaignId, combat, input.response === "inspire-save")) {
      return reply.code(409).send({ error: "Choose whether to use Bardic Inspiration on the death save." });
    }
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "check-inspiration" || pending.kind === "maneuver-inspiration" || pending.kind === "spell-check-inspiration") {
    const attempt = pending.kind === "maneuver-inspiration" ? pending.attempt : pending;
    if (attempt.kind === "hold-grapple") {
      const result = (input.response === "inspire-check" || input.response === "pass") &&
        resumeGrappleDefense(combat, character, input.response === "inspire-check", undefined, next => advanceTableTurn(campaignId, next));
      if (!result) return reply.code(409).send({ error: "Choose whether to add Bardic Inspiration to the grapple defense." });
      persistMonsterTurn(campaignId, combat, result);
      void runAutomaticTurns(campaignId, combatTurn(combat).id);
      broadcastState(campaignId);
      broadcastTurn(campaignId);
      return { ok: true, turn: computeTurn(campaignId) };
    }
    const actor = currentCombatant(combat);
    if (actor?.id !== character.id || !actor.inspiration || actor.inspiration.expiresRound <= combat.round ||
      (input.response !== "inspire-check" && input.response !== "pass")) {
      return reply.code(409).send({ error: "Choose whether to spend Bardic Inspiration on this check." });
    }
    if (pending.kind === "maneuver-inspiration" && !validManeuverInspiration(combat, character, pending)) {
      return reply.code(409).send({ error: "The maneuver can no longer be resolved." });
    }
    if (pending.kind === "spell-check-inspiration" && !validSpellCheckInspiration(combat, character, pending)) {
      return reply.code(409).send({ error: "The spell check can no longer be resolved." });
    }
    if (pending.kind === "check-inspiration" && pending.skill === "encounter-task" && !validEncounterTaskInspiration(combat, character, pending)) {
      return reply.code(409).send({ error: "The encounter task can no longer be resolved." });
    }
    const inspiration = input.response === "inspire-check" ? rollDice(1, actor.inspiration.sides) : undefined;
    const bonus = inspiration?.total ?? 0;
    const next = { ...combat, pendingReaction: undefined, combatants: combat.combatants.map(candidate =>
      inspiration && candidate.id === actor.id ? { ...candidate, inspiration: undefined } : candidate) };
    const roll = { ...pending.roll, modifier: pending.roll.modifier + bonus, total: pending.roll.total + bonus };
    let state: CombatState;
    let message: ChatMessage;
    if (attempt.kind === "spell-check-inspiration") {
      const result = finishSpellCheck(campaignId, next, attempt.challenge, roll, { inspiration });
      if (!result.ok) return reply.code(409).send({ error: result.error });
      state = result.state;
      message = result.message;
    } else if (attempt.kind !== "check-inspiration") {
      const result = tableManeuver(campaignId, next, character, attempt, pending.attackerId, false, { roll, inspiration });
      if (!result.ok) return reply.code(409).send({ error: result.error });
      state = result.state;
      message = result.message;
    } else if (attempt.skill === "encounter-task") {
      const task = encounterTask(next, actor, attempt.taskId);
      if (!task) return reply.code(409).send({ error: "The encounter task is no longer available." });
      const result = finishEncounterTask(next, actor, task, attempt.budget === "bonus", roll);
      state = result.state;
      message = dmMessage(campaignId, `${bonus ? `Bardic Inspiration adds ${bonus}. ` : ""}${result.summary}`);
      message.toolEvents.push({ name: result.name, input: { ...input, ...result.input }, result: { ...result.result, inspiration } });
    } else {
      const check = finishCombatCheck(next, attempt.skill, roll, attempt.patientId);
      if (!check) return reply.code(409).send({ error: "The patient is no longer eligible for stabilization." });
      state = check.state;
      message = dmMessage(campaignId, `${bonus ? `Bardic Inspiration adds ${bonus}. ` : ""}${check.summary}`);
      message.toolEvents.push({ name: check.name, input: attempt.patientId ? { ...input, targetId: attempt.patientId } : input,
        result: { ...check.result, inspiration } });
    }
    const waiting = pendingCombatReaction(state);
    const outcome = waiting ? "ongoing" : combatOutcome(state);
    const messages = [message];
    if (outcome !== "ongoing") {
      state = { ...state, active: false };
      messages.push(combatOutcomeMessage(campaignId, outcome, state));
    }
    inTransaction(() => {
      persistCombat(campaignId, state);
      for (const entry of messages) insertCombatMessage(entry, combat, !waiting);
    });
    publishCombatMessages(campaignId, messages, combat, state, outcome);
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "ray-inspiration") {
    const caster = combat.combatants.find(actor => actor.id === character.id);
    if (!caster?.inspiration || caster.inspiration.expiresRound <= combat.round ||
      (input.response !== "inspire-ray" && input.response !== "pass")) {
      return reply.code(409).send({ error: "Choose whether to spend Bardic Inspiration on this roll." });
    }
    const bonus = input.response === "inspire-ray" ? rollDice(1, caster.inspiration.sides).total : 0;
    const next = { ...combat, pendingReaction: undefined, combatants: combat.combatants.map(actor =>
      bonus && actor.id === caster.id ? { ...actor, inspiration: undefined } : actor) };
    const attack = { ...pending.attack, total: pending.attack.total + bonus, modifier: pending.attack.modifier + bonus };
    const result = resumeHeroRays(next, pending.cast, caster.id, getCampaignPlay(campaignId).session.difficulty,
      { attack, beforeDefense: true });
    const summary = bonus ? `Bardic Inspiration adds ${bonus}.` : `${caster.name} keeps the inspiration die.`;
    persistMonsterTurn(campaignId, combat, { ...result, log: [summary, result.log].filter(Boolean).join(" ") },
      { input, kind: pending.kind });
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "cleansing-touch") {
    if (input.response !== "accept-cleansing-touch" && input.response !== "pass") {
      return reply.code(409).send({ error: "Accept or decline Cleansing Touch." });
    }
    const paladin = getCharacterById(pending.attackerId);
    const prepared = paladin && paladin.campaignId === campaignId && prepareCleansingTouch(combat, paladin, pending);
    const accept = input.response === "accept-cleansing-touch";
    if (accept && (!prepared || !prepared.ok)) return reply.code(409).send({ error: "Cleansing Touch is no longer available." });
    const result = accept && prepared && prepared.ok ? prepared.apply() : undefined;
    const next = result?.state ?? { ...combat, pendingReaction: undefined };
    const message = dmMessage(campaignId, result
      ? `${result.caster.name} uses Cleansing Touch to end ${SPELLS[pending.effect].name} on ${character.name}.`
      : `${character.name} declines Cleansing Touch.`);
    inTransaction(() => {
      if (result) updateCharacter(result.caster);
      persistCombat(campaignId, next);
      insertCombatMessage(message, combat);
    });
    publishCombatMessages(campaignId, [message], combat, next);
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "ready-move" && input.response === "ready-move") {
    const actor = combat.combatants.find(({ id }) => id === pending.targetId);
    if (!actor) return reply.code(409).send({ error: "The mover is no longer in combat." });
    const difficulty = getCampaignPlay(campaignId).session.difficulty;
    const result = resolveReadiedMove({ ...combat, pendingReaction: undefined }, actor, input.zoneIds ?? [input.zoneId], undefined,
      difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
    if (!result.ok) return reply.code(409).send({ error: result.error });
    persistMonsterTurn(campaignId, combat, { ...result, action: null, opportunityAttacks: result.reactions });
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "ready-attack" || pending.kind === "ready-move" || pending.kind === "ready-spell") {
     const hit = pending.kind === "ready-attack" ? pending.hit : undefined;
     const inspired = pending.kind === "ready-attack" ? pending.bardicRoll : undefined;
     const spellRoll = pending.kind === "ready-spell" ? pending.spellRoll : undefined;
     if (spellRoll ? input.response !== "finish-ready-spell" : inspired ? input.response !== "finish-ready-attack" : hit ? input.response !== "roll-ready-damage" :
      input.response !== "pass" && !(pending.kind === "ready-attack" && input.response === "ready-attack") &&
      !(pending.kind === "ready-spell" && input.response === "ready-spell")) {
      return reply.code(409).send({ error: "Choose a response to the readied trigger or pass." });
    }
    const actor = combat.combatants.find(({ id }) => id === pending.targetId);
    const heldSpell = actor?.concentration?.readiedTrigger ? actor.concentration : undefined;
    if (!actor || !(pending.kind === "ready-attack" ? hit || (inspired && actor.inspiration) || actor.readiedAttack
       : pending.kind === "ready-move" ? actor.readiedMove : spellRoll
         ? actor.reactionSpent && actor.inspiration && actor.inspiration.expiresRound > combat.round : heldSpell)) {
      return reply.code(409).send({ error: "That action is no longer readied." });
    }
    const ready = { ...combat, pendingReaction: undefined };
    const applied = inTransaction(() => {
      let state: CombatState = ready;
      let message = dmMessage(campaignId, `${actor.name} lets the trigger pass.`);
      if (input.response === "ready-spell" && heldSpell) {
        if (!canReleaseReadiedSpell(combat, actor)) return { ok: false as const, error: "That spell can no longer be released." };
        const initial = { ...ready, combatants: ready.combatants.map((entry) => entry.id === actor.id
          ? { ...entry, reactionSpent: true, concentration: undefined } : entry) };
        const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player,
          actor.id, undefined, undefined, initial);
          const cast = { spell: heldSpell.spell, slotLevel: heldSpell.slotLevel, metamagic: heldSpell.readiedMetamagic,
            targetId: input.targetId, targetIds: input.targetIds, zoneId: input.zoneId, repellingBeams: input.repellingBeams,
            sculptedIds: input.sculptedIds, condition: input.condition, restoreCondition: input.restoreCondition };
        const result = buildTools(context, undefined, false, { releasedSpell: true }).cast_spell.resolve(cast);
        if (!result.ok) return result;
        state = context.combat!;
        message = { ...dmMessage(campaignId, result.summary), playerRollBy: actor.name,
          toolEvents: [{ name: "cast_spell", input: cast, result }] };
       } else if (input.response === "finish-ready-spell" && spellRoll) {
         const inspiration = input.spendInspiration ? rollDice(1, actor.inspiration!.sides).total : 0;
         const attack = { ...spellRoll.attack, modifier: spellRoll.attack.modifier + inspiration, total: spellRoll.attack.total + inspiration };
         const initial = inspiration ? { ...ready, combatants: ready.combatants.map(entry =>
           entry.id === actor.id ? { ...entry, inspiration: undefined } : entry) } : ready;
         const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player,
           actor.id, undefined, undefined, initial);
         const cast = { spell: spellRoll.spell, slotLevel: spellRoll.slotLevel, metamagic: spellRoll.metamagic, targetId: spellRoll.victimId };
         const result = buildTools(context, undefined, false, { releasedSpell: true, spellAttack: { interactive: false, inspiredRoll: attack } })
           .cast_spell.resolve(cast);
         if (!result.ok) return result;
         state = context.combat!;
         message = { ...dmMessage(campaignId, result.summary), playerRollBy: actor.name,
           toolEvents: [{ name: "cast_spell", input: cast, result }] };
       } else if (input.response === "ready-attack" || input.response === "finish-ready-attack" || input.response === "roll-ready-damage") {
        const initial = { ...ready, combatants: ready.combatants.map((entry) => entry.id === actor.id
          ? { ...entry, readiedAttack: undefined } : entry) };
        const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player,
          actor.id, undefined, undefined, initial);
        const tools = buildTools(context, undefined, false, {
            weaponAttack: { readied: true, naturalAttack: input.response === "ready-attack" ? input.naturalAttack : (inspired ?? hit)?.naturalAttack,
              ...(input.response === "ready-attack" ? { thrown: input.thrown }
              : input.response === "finish-ready-attack" ? { thrown: inspired!.thrown } : {
             damageId: input.id, smiteSlot: input.smiteSlot, stunningStrike: input.stunningStrike }) },
          defendedAttack: hit && { attack: hit.attack, uncannyDodge: Boolean(hit.uncannyDodge) },
          readiedWeaponRoll: input.response === "finish-ready-attack" ? { attack: inspired!.attack, spend: input.spendInspiration } : undefined,
        });
         const attack = { attackerId: actor.id, targetId: input.response === "ready-attack" ? input.targetId : (inspired ?? hit)!.victimId,
           reason: "readied attack" };
        const result = tools.attack.resolve(attack);
        if (!result.ok) return result;
        state = context.combat!;
        message = { ...dmMessage(campaignId, result.summary), playerRollBy: actor.name,
           toolEvents: [{ name: hit ? "attack_damage" : "attack", input: {
             ...attack, ...(input.response === "ready-attack" && input.thrown && { thrown: true }),
           }, result }] };
      }
      const promoted = offerQueuedReady(state);
      if (input.response === "pass" || promoted !== state) saveCombat(campaignId, promoted);
      state = promoted;
      const nextPrompt = pendingCombatReaction(state);
      const outcome = nextPrompt ? "ongoing" : combatOutcome(state);
      const messages = [message];
      if (outcome !== "ongoing") {
        state = { ...state, active: false };
        persistCombat(campaignId, state);
        messages.push(combatOutcomeMessage(campaignId, outcome, state));
      }
      for (const entry of messages) insertCombatMessage(entry, combat, entry !== message || (input.response !== "pass" && !nextPrompt));
      return { ok: true as const, messages, state, outcome, message };
    });
    if (!applied.ok) return reply.code(409).send({ error: applied.error });
    publishCombatMessages(campaignId, applied.messages, combat, applied.state, applied.outcome);
    broadcastPlayerRoll(applied.message);
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    const { id, toolEvents } = applied.message;
    return { ok: true, turn: computeTurn(campaignId),
      rollMessage: toolEvents.length ? { id, toolEvents: toolEvents.map((event) => playerToolEvent(event)) } : undefined };
  }
  if (pending.kind === "retaliation" || pending.kind === "return-missile") {
    const returning = pending.kind === "return-missile";
     const readiedProjectile = returning && pending.next === "readied-attack";
     const heroProjectile = returning && (pending.next === "hero-turn" || readiedProjectile);
    const giantKiller = pending.kind === "retaliation" && pending.giantKiller;
    if (input.response !== "pass" && input.response !== (returning ? "return-missile" : "retaliate")) {
      return reply.code(409).send({ error: "That reaction was not offered." });
    }
    const difficulty = getCampaignPlay(campaignId).session.difficulty;
    let next: CombatState = { ...combat, pendingReaction: undefined };
    const reason = returning ? "Deflect Missiles" : giantKiller ? "Giant Killer" : "Retaliation";
    let summary = returning ? `${character.name} declines the return attack.` : `${character.name} passes on ${reason}.`;
    let attack: ChatMessage["toolEvents"][number] | undefined;
    let updatedCaster: Character | undefined;
    if (input.response === "retaliate" || input.response === "return-missile") {
      let missile: ReturnType<typeof returnedMissile> | undefined;
      if (returning && input.response === "return-missile") {
        const actor = next.combatants.find(candidate => candidate.id === character.id);
         const source = readiedProjectile ? next.combatants.find(actor => actor.id === pending.attackerId) : currentCombatant(next);
        const shooter = source && heroProjectile ? getCharacterById(source.id) : undefined;
         const projectile = heroProjectile ? actor && shooter && caughtHeroProjectile(next, shooter, actor, pending.thrownHand, readiedProjectile)
          : source && missileWeapon(source);
         if (!actor?.reactionSpent || !canTakeCombatAction(actor) || !source || source.id !== pending.attackerId ||
            !projectile || !(heroProjectile ? hasMissileCatchingHand(next, character, actor)
              : canCatchMissile(next, character, source, actor)) ||
            !missileTargets(next, actor).some(target => target.id === input.targetId)) {
          return reply.code(409).send({ error: "Choose an eligible enemy within range of the caught missile." });
        }
        updatedCaster = spendKi(character) ?? undefined;
        if (!updatedCaster) return reply.code(409).send({ error: "Returning a missile requires 1 ki." });
        missile = returnedMissile(character, projectile);
      } else if (!(giantKiller ? canGiantKiller : canRetaliate)(next, character, pending.attackerId)) {
        return reply.code(409).send({ error: `${reason} is no longer available.` });
      }
      const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player,
        character.id, difficulty, undefined, next);
      // Commit the reaction attack and its interrupted turn together.
      context.saveCombat = state => { if (state) next = updateGrapples(reconcileSpellConditions(state)); };
      if (giantKiller) context.saveCharacter = hero => { updatedCaster = hero; };
      const action = { attackerId: character.id, targetId: input.response === "return-missile" ? input.targetId : pending.attackerId, reason };
      const result = buildTools(context, undefined, false, { weaponAttack: missile ? { missile } : {
        retaliation: true, ...(giantKiller && { giantKiller: true }),
      } }).attack.resolve(action);
      if (!result.ok) return reply.code(409).send({ error: result.error });
      summary = `${reason}: ${result.summary}`;
      attack = { name: "attack", input: action, result };
    }
    if (giantKiller && input.response === "pass" && giantKiller.tookDamage && pending.kind === "retaliation") {
      const offered = offerHellishRebuke(next, next, pending.attackerId, pending.targetId, character);
      if (offered.pendingReaction?.kind === "hellish-rebuke") next = {
        ...offered, pendingReaction: { ...offered.pendingReaction, continuation: pending.continuation },
      };
    }
     if (readiedProjectile && combatOutcome(next) === "ongoing") next = offerQueuedReady(next);
     const resumed = next.pendingReaction ? { state: next, outcome: "ongoing" as const, log: null, action: null } :
        returning ? resumeDamageStep(next, pending.next === "hero-turn" || pending.next === "readied-attack" ? undefined : {
          kind: "after-monster-attack", next: currentCombatant(next)?.hp ? pending.next : "advance",
        }, undefined, difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction) : resumeMagicResponse(next, pending, difficulty);
    persistMonsterTurn(campaignId, combat, { ...resumed, log: [summary, resumed.log].filter(Boolean).join(" ") },
      { input, kind: pending.kind, attack, updatedCaster });
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "hellish-rebuke" || pending.kind === "feather-fall" || pending.kind === "slow-fall") {
    if (input.response === "cast" && pending.kind !== "slow-fall" && !(pending.kind === "hellish-rebuke" && pending.empowered)) {
      const prepared = prepareMagicReaction(combat, character, pending, input);
      if (!prepared.ok) return reply.code(409).send({ error: prepared.error });
      const offered = offerCounterspellPrompt(combat, prepared.actor, {
        spell: prepared.key, slotLevel: prepared.rebuke?.slotLevel ?? input.slotLevel, spellTargetId: pending.targetId,
         magicCast: { prompt: pending, protectedIds: prepared.protectedIds && [...prepared.protectedIds], metamagic: input.metamagic,
           ...(input.slotLevel === 0 && { innate: true as const }) },
      }, offerHeroCounterspell);
      if (offered) {
        persistMonsterTurn(campaignId, combat, offered);
        broadcastState(campaignId);
        broadcastTurn(campaignId);
        return { ok: true, turn: computeTurn(campaignId) };
      }
    }
    const resolved = pending.kind === "slow-fall" ? respondSlowFall(combat, input, getCharacterById)
      : resolveMagicReaction(combat, character, pending, input, reactionDexteritySave, undefined, false, getCharacterById);
    if (!resolved.ok) return reply.code(409).send({ error: resolved.error });
    const difficulty = getCampaignPlay(campaignId).session.difficulty;
    const result = "waiting" in resolved && resolved.waiting ? { state: resolved.state, outcome: "ongoing" as const, action: null, log: null }
      : resumeMagicResponse(resolved.state, pending, difficulty);
    persistMonsterTurn(campaignId, combat, { ...result, log: [resolved.summary, result.log].filter(Boolean).join(" ") },
      { input, kind: pending.kind, updatedCaster: resolved.caster });
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "counterspell") {
    if (input.response !== "counterspell" && input.response !== "pass") {
      return reply.code(409).send({ error: "Choose whether to cast Counterspell or pass." });
    }
    const level = input.response === "counterspell" ? input.slotLevel : undefined;
    const chain = advanceCounterspellChain(combat, character, level, getCharacterById, offerHeroCounterspell);
    if (!chain) return reply.code(409).send({ error: "This Counterspell reaction is no longer available." });
    const { root, state, log, updatedCaster } = chain;
    if (chain.waiting) {
      persistMonsterTurn(campaignId, combat, { state, outcome: "ongoing", action: null, log },
        { input, kind: "counterspell", updatedCaster });
      broadcastState(campaignId);
      broadcastTurn(campaignId);
      return { ok: true, turn: computeTurn(campaignId) };
    }
    const counterspell = chain.result;
    const difficulty = getCampaignPlay(campaignId).session.difficulty;
    if (root.shieldCast) {
      const caster = getCharacterById(root.attackerId);
      const spent = caster && spendSpellSlot(caster, root.slotLevel);
      if (!spent?.ok) return reply.code(409).send({ error: "The original Shield slot is unavailable." });
      const shield = root.shieldCast;
      const resolved = finishDefensiveReaction(auth, combat, { ...state, pendingReaction: shield }, shield,
        { id: shield.id, response: "cast", slotLevel: root.slotLevel }, "shield", spent.character,
        { input, summary: log, result: counterspell, updatedCaster });
      if (!resolved.ok) return reply.code(409).send({ error: resolved.error });
    } else if (root.magicCast) {
      const caster = getCharacterById(root.attackerId);
       const { prompt, protectedIds, metamagic, innate } = root.magicCast;
      if (!caster) return reply.code(409).send({ error: "The original reaction caster is unavailable." });
      const resolved = resolveMagicReaction({ ...state, pendingReaction: prompt }, caster, prompt,
         { id: prompt.id, response: "cast", slotLevel: innate ? 0 : root.slotLevel, protectedIds, metamagic },
         reactionDexteritySave, undefined, counterspell.interrupted, getCharacterById);
      if (!resolved.ok) return reply.code(409).send({ error: resolved.error });
      const result = resolved.waiting ? { state: resolved.state, outcome: "ongoing" as const, action: null, log: null }
        : resumeMagicResponse(resolved.state, prompt, difficulty);
      persistMonsterTurn(campaignId, combat, { ...result, log: [log, resolved.summary, result.log].filter(Boolean).join(" "), counterspell },
        { input, kind: "counterspell", updatedCaster, reactionSpellCaster: resolved.caster });
    } else if (root.heroCast) {
      const cast = root.heroCast;
      const applied = inTransaction(() => {
        const party = getCharacters(campaignId).map((hero) => hero.id === updatedCaster?.id ? updatedCaster : hero);
        const context = createToolContext(auth.campaign, getPlayers(campaignId), party, auth.player,
          root.attackerId, undefined, undefined, state);
        const tools = buildTools(context, undefined, false, {
          counteredCast: counterspell.interrupted ? "interrupted" : "continue",
          spellAttack: { interactive: Boolean(cast.interactive) },
          readySpell: cast.readyTrigger ? { trigger: cast.readyTrigger, enemyTurnWithinFeet: cast.readyEnemyTurnWithinFeet,
            enemyEntersWithinFeet: cast.readyEnemyEntersWithinFeet, enemyCastsWithinFeet: cast.readyEnemyCastsWithinFeet,
            enemyAttacksWithinFeet: cast.readyEnemyAttacksWithinFeet } : undefined,
        });
        const castInput = {
            spell: root.spell, wishDuplicate: cast.duplicate, advantage: cast.advantage, metamagic: cast.metamagic, familiarId: cast.familiarId,
           slotLevel: cast.duplicate || root.slotLevel === 0 ? undefined : root.slotLevel, repellingBeams: cast.repellingBeams,
          ...(!cast.readyTrigger && (cast.grouped ? { targetIds: cast.targetIds } : { targetId: cast.targetIds[0] })),
        };
        const result = tools.cast_spell.resolve(castInput);
        if (!result.ok) return result;
        const counterCaster = context.party.find(({ id }) => id === updatedCaster?.id);
        if (counterCaster) updateCharacter({ ...getCharacterById(counterCaster.id)!, slotsUsed: counterCaster.slotsUsed });
        let finished = context.combat!;
        const prompt = pendingCombatReaction(finished);
        const outcome = prompt ? "ongoing" : combatOutcome(finished);
        const message: ChatMessage = { ...dmMessage(campaignId, [log, result.summary].filter(Boolean).join(" ")),
          toolEvents: [{ name: "counterspell_reaction", input, result: counterspell }, { name: "cast_spell", input: castInput, result }] };
        const messages = [message];
        if (outcome !== "ongoing") {
          finished = { ...finished, active: false };
          persistCombat(campaignId, finished);
          messages.push(combatOutcomeMessage(campaignId, outcome, finished));
        }
        for (const entry of messages) insertCombatMessage(entry, combat, entry !== message || (!prompt && !finished.turn?.pendingAttack));
        return { ok: true as const, state: finished, outcome, messages };
      });
      if (!applied.ok) return reply.code(409).send({ error: applied.error });
      publishCombatMessages(campaignId, applied.messages, combat, applied.state, applied.outcome);
    } else {
      const result = finishMonsterCounterspell(state, root, counterspell.interrupted, undefined, offerHeroAttackReaction,
        difficulty, heroCombatSave, offerHeroDamageReaction);
      if (!result) return reply.code(409).send({ error: "This cast is no longer available." });
      persistMonsterTurn(campaignId, combat, { ...result, log: [log, result.log].filter(Boolean).join(" "), counterspell },
        { input, kind: "counterspell", updatedCaster });
    }
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    return { ok: true, turn: computeTurn(campaignId) };
  }
  if (pending.kind === "save") {
    const effectSave = pending.playerBurst ? pendingPlayerBurst(combat, pending, character, getCharacterById(pending.playerBurst.sourceId))
      : pending.hazard ? pendingHazardSave(combat, pending, character)
      : pending.fallFocus ? pendingFallFocus(combat, pending)
      : pending.monsterSave ? pendingMonsterSave(combat, pending, character)
      : pending.initialSpell ? pendingInitialSave(combat, pending)
      : pending.grease ? pendingGreaseSave(combat, pending, character) : pending.endTurn && pendingEndSave(combat, pending);
    if ((pending.playerBurst || pending.hazard || pending.fallFocus || pending.monsterSave || pending.initialSpell || pending.endTurn || pending.grease) && !effectSave) return reply.code(409).send({ error: "This effect save is no longer pending." });
    const saveInput = { ...pending, initialSpell: undefined, monsterSave: undefined, fallFocus: undefined, hazard: undefined, playerBurst: undefined };
    if (pending.danceConcentrationId && !validDanceSave(combat, pending)) {
      return reply.code(409).send({ error: "This attempt to stop dancing is no longer available." });
    }
    if (pending.failed) {
      if (input.response !== "reroll-save" && input.response !== "pass") {
        return reply.code(409).send({ error: "Choose whether to reroll the failed save." });
      }
      const reroll = input.response === "reroll-save";
      const feature = saveReroll(character);
      const spent = reroll ? spendSaveReroll(character) : null;
      if (reroll && !spent) return reply.code(409).send({ error: "The reroll is unavailable." });
      const { dc, modifier, mode } = pending.failed;
      const save = reroll ? savingThrow({ dc, modifier, mode, lucky: hasHalflingLuck(character.lineage) }) : undefined;
      const message = dmMessage(campaignId, save
        ? `${character.name} uses ${feature} for ${pending.reason}: d20 ${save.natural}${formatModifier(modifier)} = ${save.total} vs DC ${dc} — ${save.success ? "SUCCESS" : "FAILURE"}.`
        : `${character.name} keeps the failed save for ${pending.reason}.`);
      if (save) {
        message.playerRollBy = character.name;
        message.toolEvents = [{ name: "saving_throw", input: saveInput, result: { save, dc, modifier, success: save.success, feature } }];
      }
      const cleared = { ...combat, pendingReaction: undefined };
      if (effectSave) {
        const kept = { natural: pending.failed.natural, discarded: pending.failed.discarded ?? null,
          modifier, mode, total: pending.failed.natural + modifier };
        return finishTableEffectSave(campaignId, combat, cleared, character, pending, save ?? kept, message, spent);
      }
      const next = pending.danceConcentrationId && save?.success ? finishDanceSave(cleared, pending) : cleared;
      if (pending.danceConcentrationId) message.content += save?.success ? " The dance ends." : " The dance continues.";
      inTransaction(() => {
        if (spent) updateCharacter(spent);
        saveCombat(campaignId, next);
        insertCombatMessage(message, combat);
      });
      publishCombatMessages(campaignId, [message], combat, next);
      if (save) broadcastPlayerRoll(message);
      broadcastState(campaignId);
      broadcastTurn(campaignId);
      return { ok: true, turn: computeTurn(campaignId), rollMessage: save ? { id: message.id, toolEvents: message.toolEvents } : undefined };
    }
    const held = pending.inspired;
    if (held ? input.response !== "inspire-save" && input.response !== "pass" : input.response !== "roll-save") {
      return reply.code(409).send({ error: held ? "Choose whether to spend Bardic Inspiration." : "This prompt requires a saving throw." });
    }
    const target = combat.combatants.find(({ id }) => id === pending.targetId);
    if (!target || target.withdrawn) return reply.code(409).send({ error: "That hero is no longer in this encounter." });
    const useResistance = input.response === "roll-save" && input.useResistance;
    if (useResistance && character.playerId !== auth.player.id) {
      return reply.code(403).send({ error: "Only the hero's owner can spend Resistance." });
    }
    if (useResistance && !rollCantripSource(combat, target.id, "resistance")) {
      return reply.code(409).send({ error: "This hero no longer has Resistance available." });
    }
    const dc = held?.dc ?? (pending.danceConcentrationId || effectSave ? pending.dc : heroDifficultyClass(pending.dc, getCampaignPlay(campaignId).session.difficulty));
    const automaticFailure = automaticallyFailsCombatSave(target, pending.ability);
    const resistance = spendRollCantrip(combat, target.id, "resistance", useResistance && !automaticFailure);
    const auraBonus = auraOfProtectionBonus(combat, target);
    const die = target.inspiration && target.inspiration.expiresRound > combat.round ? target.inspiration : undefined;
    if (held && !die) return reply.code(409).send({ error: "Bardic Inspiration has expired." });
    const inspiration = die && input.response === "inspire-save" ? rollDice(1, die.sides) : undefined;
    const modifier = held ? held.modifier + (inspiration?.total ?? 0)
      : (effectSave?.modifier ?? (savingThrowModifier(character, pending.ability, target) + auraBonus)) + (resistance.roll?.total ?? 0);
    const save = held ? { ...held, modifier, total: held.natural + modifier, success: held.natural + modifier >= dc }
      : automaticFailure ? null :
       combatSavingThrow(combat, target, { ability: pending.ability, modifier, dc, mode: effectSave?.mode ?? combatSaveMode(target, pending.ability,
        pending.againstPoison ? "poison" : pending.magical ? "spell" : undefined,
        false, pending.againstCharm ? "charmed" : pending.againstFear ? "frightened" : undefined, pending.magical,
        pending.visibleEffect && dangerSenseAdvantage(combat, target, pending.ability)), lucky: hasHalflingLuck(character.lineage) });
    if (!held && save && die) {
      const { natural, discarded, modifier, total, mode } = save;
      saveCombat(campaignId, { ...resistance.state, pendingReaction: {
        ...pending, id: newId(), inspired: { natural, discarded, modifier, total, mode, dc },
      } });
      broadcastState(campaignId);
      broadcastTurn(campaignId);
      return { ok: true, turn: computeTurn(campaignId) };
    }
    const result = save ? `d20 ${save.natural}${formatModifier(save.modifier)} = ${save.total} vs DC ${dc} — ${save.success ? "SUCCESS" : "FAILURE"}.`
      : `automatically fails (DC ${dc}).`;
    const bonuses = (resistance.roll ? ` Resistance adds ${resistance.roll.total}.` : "") +
      (inspiration ? ` Bardic Inspiration adds ${inspiration.total}.` : "") +
      (save && auraBonus ? ` Aura of Protection adds ${auraBonus}.` : "");
    const message = dmMessage(campaignId, `${character.name} — ${ABILITY_LABELS[pending.ability]} save for ${pending.reason}: ${result}${bonuses}`);
    if (auth.player.role === "player") message.playerRollBy = character.name;
    message.toolEvents = [{ name: "saving_throw", input: saveInput, result: { save, dc, modifier, success: save?.success ?? false,
      resistance: resistance.roll, inspiration, ...(save && auraBonus && { auraBonus }) } }];
    const feature = save && !save.success && saveReroll(character);
    let next: CombatState = { ...resistance.state, pendingReaction: feature && save ? {
      ...pending, inspired: undefined, id: newId(), failed: { natural: save.natural, discarded: save.discarded, modifier: save.modifier, mode: save.mode, dc },
    } : undefined };
    if (inspiration) next.combatants = next.combatants.map((actor) =>
      actor.id === target.id ? { ...actor, inspiration: undefined } : actor);
    if (feature) message.content += ` ${feature} can reroll this save.`;
    if (effectSave && save && !feature) return finishTableEffectSave(campaignId, combat, next, character, pending, save, message);
    if (pending.danceConcentrationId && !feature) {
      if (save?.success) next = finishDanceSave(next, pending);
      message.content += save?.success ? " The dance ends." : " The dance continues.";
    }
    inTransaction(() => {
      saveCombat(campaignId, next);
      insertCombatMessage(message, combat);
    });
    publishCombatMessages(campaignId, [message], combat, next);
    broadcastPlayerRoll(message);
    broadcastState(campaignId);
    return { ok: true, turn: computeTurn(campaignId), rollMessage: { id: message.id, toolEvents: message.toolEvents } };
  }
  if (pending.kind === "opportunity") {
    if (pending.hit ? input.response !== "roll-opportunity-damage"
      : input.response !== "pass" && input.response !== "opportunity-attack") {
      if (pending.hit) return reply.code(409).send({ error: "Roll damage for the opportunity attack." });
      return reply.code(409).send({ error: "Choose whether to make the opportunity attack." });
    }
    const applied = inTransaction(() => {
      let message: ChatMessage;
      let state = combat;
      if (input.response === "pass") {
        const turn = combatTurn(combat);
        saveCombat(campaignId, {
          ...combat, pendingReaction: undefined,
          turn: { ...turn, opportunityPassed: [...(turn.opportunityPassed ?? []), character.id] },
        });
        message = dmMessage(campaignId, `${character.name} passes on the opportunity attack.`);
      } else {
        const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player, character.id);
        const tools = buildTools(context, undefined, false, { weaponAttack: {
           opportunity: true, interactive: true, smiteSlot: input.response === "roll-opportunity-damage" ? input.smiteSlot : undefined,
           naturalAttack: input.response === "opportunity-attack" ? input.naturalAttack : pending.hit?.naturalAttack,
          stunningStrike: input.response === "roll-opportunity-damage" ? input.stunningStrike : undefined,
        } });
        const attack = { attackerId: character.id, targetId: pending.attackerId, reason: "opportunity attack" };
        const result = tools.attack.resolve(attack);
        if (!result.ok) return result;
        state = context.combat ?? combat;
        message = dmMessage(campaignId, result.summary);
        if (auth.player.role === "player") message.playerRollBy = character.name;
        message.toolEvents = [{ name: pending.hit ? "attack_damage" : "opportunity_attack",
          input: { ...attack, ...input }, result }];
      }
      const outcome = combatOutcome(state);
      const messages = [message];
      if (outcome !== "ongoing") {
        persistCombat(campaignId, { ...state, active: false });
        messages.push(combatOutcomeMessage(campaignId, outcome, state));
      }
      for (const entry of messages) insertCombatMessage(entry, combat,
        entry !== message || (input.response !== "pass" && pendingCombatReaction(state)?.kind !== "opportunity"));
      return { ok: true as const, message, messages, state, outcome };
    });
    if (!applied.ok) return reply.code(409).send({ error: applied.error });
    publishCombatMessages(campaignId, applied.messages, combat, applied.state, applied.outcome);
    broadcastPlayerRoll(applied.message);
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    broadcastState(campaignId);
    broadcastTurn(campaignId);
    const { id, toolEvents } = applied.message;
    return { ok: true, turn: computeTurn(campaignId), rollMessage: { id, toolEvents: auth.player.role === "dm" ? toolEvents : toolEvents.map((event) => playerToolEvent(event)) } };
  }
  const response = input.response === "cast" ? "shield" : input.response;
  const kind = pending.kind === "magic-missile-shield" ? "shield" : pending.kind;
  if (response !== "pass" && kind !== response) {
    return reply.code(409).send({ error: "That reaction was not offered." });
  }
   let updatedCaster: Character | undefined;
   if (input.response === "cast") {
     const subtle = input.metamagic === "subtle";
     const shield = applyAttackReaction(combat, "shield", false, subtle);
     if (!shield || (pending.kind !== "shield" && pending.kind !== "magic-missile-shield")) {
       return reply.code(409).send({ error: "That Shield reaction cannot be resolved." });
     }
     const source = combat.combatants.find(({ id }) => id === character.id)!;
     const spent = spendReactionSpell(combat, source, character, "shield", input.slotLevel, input.metamagic);
     if (!spent.ok) return reply.code(409).send({ error: spent.error });
     updatedCaster = spent.character;
    const cast = {
      spell: "shield", slotLevel: input.slotLevel, spellTargetId: character.id,
      shieldCast: pending.kind === "magic-missile-shield" ? pending : { ...pending, kind: "shield" as const },
    } as const;
     const offered = !isSubtleCastingUnnoticeable(SPELLS.shield, input.metamagic) &&
       offerCounterspellPrompt({ ...combat, pendingShield: undefined }, source, cast, (candidate) => {
      const observer = getCharacterById(candidate.id);
      return Boolean(observer?.playerId && !candidate.antimagicSuppressed &&
        counterspellResponseSlots(observer, { ...cast, attackerId: source.id }).length);
    });
    if (offered) {
      persistMonsterTurn(campaignId, combat, offered);
      broadcastState(campaignId);
      broadcastTurn(campaignId);
      return { ok: true, turn: computeTurn(campaignId) };
    }
  }
  if (input.response === "uncanny-dodge" && !hasUncannyDodge(character)) {
    return reply.code(409).send({ error: "This character does not have Uncanny Dodge." });
  }
  const result = finishDefensiveReaction(auth, combat, combat, pending, input, response, updatedCaster);
  if (!result.ok) return reply.code(409).send({ error: result.error });
  void runAutomaticTurns(campaignId, combatTurn(combat).id);
  broadcastState(campaignId);
  broadcastTurn(campaignId);
  return { ok: true, turn: computeTurn(campaignId) };
});

app.post("/api/table/combat/concentration/end", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  const { characterId, id } = EndConcentrationSchema.parse(request.body);
  const character = getCharacterById(characterId);
  if (!character || character.campaignId !== campaignId) {
    return reply.code(404).send({ error: "Hero not found." });
  }
  if (auth.player.role !== "dm" && character.playerId !== auth.player.id) {
    return reply.code(403).send({ error: "Only the caster's owner or the host can end their concentration." });
  }
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId)) return reply.code(409).send({ error: "Wait for the current action to resolve." });
  const combat = getCombat(campaignId);
  if (pendingCombatReaction(combat)) return reply.code(409).send({ error: REACTION_PENDING });
  if (combat?.active && combat.turn?.pendingAttack) return reply.code(409).send({ error: ATTACK_PENDING });
  const caster = combat?.combatants.find(({ id }) => id === characterId);
  if (!combat?.active || caster?.concentration?.id !== id) {
    return reply.code(409).send({ error: "That spell is no longer active." });
  }
   let next = reconcileSpellConditions({
    ...combat,
    combatants: combat.combatants.map((candidate) =>
      candidate.id === characterId ? { ...candidate, concentration: undefined } : candidate),
   });
   const spell = caster.concentration.spell;
   const ending = spell === "delayed_blast_fireball" ? " The bead explodes." : spell === "reverse_gravity" ? " Suspended creatures fall." : "";
   const message = dmMessage(campaignId, `${caster.name} ends concentration on ${SPELLS[spell].name}.${ending}`);
   const outcome = combatOutcome(next);
   const messages = [message];
   inTransaction(() => {
     if (outcome !== "ongoing") {
       next = { ...next, active: false };
       messages.push(combatOutcomeMessage(campaignId, outcome, next));
     }
     persistCombat(campaignId, next);
     for (const entry of messages) insertCombatMessage(entry, combat);
   });
   publishCombatMessages(campaignId, messages, combat, next, outcome);
  broadcastState(campaignId);
  return { ok: true };
});

app.post("/api/table/combat/actions", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const input = CombatActionSchema.parse(request.body);
  const hostPass = auth.player.role === "dm" && input.kind === "finish-inspired-attack" && !input.spend;
  if (auth.player.role !== "player" && !hostPass) {
    return reply.code(403).send({ error: "Only the active player can take a combat action." });
  }
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  const combat = getCombat(campaignId);
  if (pendingCombatTravel(combat).length) return reply.code(409).send({ error: COMBAT_TRAVEL_PENDING });
  if (pendingCombatReaction(combat)) return reply.code(409).send({ error: REACTION_PENDING });
  if (combat && hasReadyContinuation(combat)) {
    void runAutomaticTurns(campaignId, combatTurn(combat).id);
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  const actor = combat ? currentCombatant(combat) : null;
  if (!combat?.active || !actor) return reply.code(409).send({ error: "There is no active combat turn." });
  const character = getCharacterById(actor.id);
  if (
    actor.kind !== "pc" ||
    character?.campaignId !== campaignId ||
    (character.playerId !== auth.player.id && !hostPass)
  ) {
    return reply.code(403).send({ error: `It is ${actor.name}'s turn.` });
  }
  if (input.turnId !== combatTurn(combat).id) {
    return reply.code(409).send({ error: "That turn has already changed." });
  }
  const pending = combat.turn?.pendingAttack;
  if (pending && input.kind !== "finish-inspired-attack" && input.kind !== "roll-attack-damage") {
    return reply.code(409).send({ error: ATTACK_PENDING });
  }
  if (actor.withdrawn || (actor.hp <= 0 && input.kind !== "death-save")) {
    return reply.code(409).send({ error: "This character cannot take a combat action." });
  }
  const rageThroughSurprise = input.kind === "rage" && canRageThroughSurprise(combat, actor, character);
   if (input.kind !== "death-save" && input.kind !== "end-turn" && input.kind !== "escape-maze" && !rageThroughSurprise && !canTakeCombatAction(actor)) {
     return reply.code(409).send({ error: "This character cannot take a combat action." });
   }
   const bonusSpell = "spell" in input && SPELLS[input.spell].castingTime === "bonus action";
    const bonusAttack = input.kind === "attack" ? input.offhand || input.frenzy || input.pounce :
     (input.kind === "roll-attack-damage" || input.kind === "finish-inspired-attack") &&
      (combat.turn?.pendingAttack?.offhand || combat.turn?.pendingAttack?.frenzy || combat.turn?.pendingAttack?.pounce);
    const fastHands = (input.kind === "change-weapon" || input.kind === "stabilize" || input.kind === "encounter-task") && input.fastHands;
   if (fastHands && (!isThief(character) || (input.kind === "stabilize" && !input.useKit))) {
     return reply.code(409).send({ error: "Fast Hands requires a Thief using an object." });
   }
   const actionKind = bonusSpell || bonusAttack || fastHands ? "bonus-action" : input.kind;
   if (!controlAllows(combat, actionKind, "targetId" in input ? input.targetId : undefined)) {
     return reply.code(409).send({ error: "The spell controlling this turn prevents that action." });
   }
   if (input.kind === "end-turn" && !hostPass) {
     const required = requiredControlAction(combat, actor);
     if (required) return reply.code(409).send({ error: required });
   }
   if ((input.kind === "drink-potion" || (input.kind === "haste-action" && input.action === "drink-potion")) &&
     combatConditions(actor).includes("feebleminded")) {
     return reply.code(409).send({ error: "Feeblemind prevents using magic items." });
   }
  if ("useGuidance" in input && input.useGuidance && !rollCantripSource(combat, actor.id, "guidance")) {
    return reply.code(409).send({ error: "This hero no longer has Guidance available." });
  }
  const possessive = character.gender ? CHARACTER_GENDERS[character.gender].possessive : "their";

  const applied = inTransaction(() => {
    const messages: ChatMessage[] = [];
    let message: ChatMessage;
    let narrateAction = true;
    let outcomeState = combat;
    let outcome = combatOutcome(combat);
    if (input.kind === "death-save") {
      const saved = tableDeathSave(campaignId, combat);
      if (!saved) return { error: "This character does not need a death saving throw." };
      outcome = saved.outcome;
      outcomeState = saved.state;
      persistCombat(campaignId, saved.state);
      message = saved.message;
      narrateAction = !saved.waiting;
    } else if (input.kind === "wake-venom") {
      const target = venomSleepTargets(combat, actor).find(({ id }) => id === input.targetId);
      if (!target) return { error: "Choose a creature within 5 feet that can be shaken awake." };
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      persistCombat(campaignId, { ...combat, turn: spent.turn, combatants: combat.combatants.map((candidate) =>
        candidate.id === target.id ? wakeCreature(candidate) : candidate) });
       message = dmMessage(campaignId, `${actor.name} shakes ${target.name} ${target.spellConditions?.some(({ spell }) => spell === "hypnotic_pattern") ? "out of the pattern's trance" : "awake"}.`);
    } else if (input.kind === "detach-stirge") {
      const target = attachedStirgesInReach(combat, actor).find(({ id }) => id === input.targetId);
      if (!target) return { error: "Choose an attached stirge within 5 feet." };
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      persistCombat(campaignId, { ...combat, turn: spent.turn, combatants: combat.combatants.map((candidate) =>
        candidate.id === target.id ? { ...candidate, bloodDrain: undefined } : candidate) });
      message = dmMessage(campaignId, `${actor.name} detaches ${target.name}.`);
    } else if (input.kind === "stabilize" && input.useKit) {
      const target = stabilizationTargets(combat, actor).find(({ id }) => id === input.targetId);
      if (!target) return { error: "Choose a dying ally within 5 feet." };
      const spent = input.fastHands ? spendBonusAction(combatTurn(combat)) : spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      if (actor.wildShape) return { error: "Revert from Wild Shape before using equipment." };
      if (input.useGuidance) return { error: "A healer's kit requires no Medicine check." };
      const medic = spendHealersKit(character);
      if (!medic) return { error: "You have no healer's kit uses left." };
      const treated = stabilizeHero(target);
      if (!treated) return { error: "That ally no longer needs stabilization." };
      updateCharacter(medic);
      persistCombat(campaignId, {
        ...combat,
        turn: spent.turn,
        combatants: combat.combatants.map((candidate) =>
          candidate.id === target.id ? withCombatantVitality(candidate, treated) : candidate,
        ),
      });
      message = {
        ...dmMessage(campaignId, `${actor.name} uses a healer's kit${input.fastHands ? " with Fast Hands" : ""} to stabilize ${target.name} at 0 HP.`),
        toolEvents: [{ name: "stabilize", input, result: { success: true, kitUsesSpent: 1 } }],
      };
     } else if (input.kind === "cast-summon") {
       const summoned = combatSummon(combat, character, input.summoning, input.slotLevel, input.zoneId);
       if (!summoned.ok) return { error: summoned.error };
       updateCharacter(summoned.character);
       persistCombat(campaignId, summoned.state);
       outcomeState = summoned.state;
       message = dmMessage(campaignId, `${actor.name} casts ${SPELLS[input.summoning.spell].name}; ${summoned.cohort.length} creatures enter the encounter.`);
     } else if (input.kind === "order-summons") {
        const ordered = orderCombatSummons(combat, actor, input.memberIds, input.order, character);
       if (!ordered.ok) return { error: ordered.error };
       persistCombat(campaignId, ordered.state);
       outcomeState = ordered.state;
         const name = ordered.members.length === 1 ? ordered.members[0].name : `${ordered.members.length} creatures`;
         message = dmMessage(campaignId, `${actor.name} orders ${name} to ${input.order.kind}.`);
     } else if (input.kind === "dismiss-insect") {
       const insect = combat.combatants.find(({ id, hp, withdrawn, summoned }) => id === input.memberId && hp > 0 && !withdrawn &&
         summoned?.casterId === actor.id && summoned.spell === "giant_insect");
       if (!insect) return { error: "Choose one of your active giant insects." };
       const spent = spendCombatAction(combatTurn(combat));
       if (!spent.ok) return { error: spent.error };
       outcomeState = { ...combat, turn: spent.turn, combatants: combat.combatants.map((entry) => entry === insect ?
         { ...entry, withdrawn: true } : entry) };
       persistCombat(campaignId, outcomeState);
       message = dmMessage(campaignId, `${insect.name} reverts to its natural size.`);
       } else if (input.kind === "chain-familiar-attack") {
         const result = chainFamiliarAttack(combat, character, input.familiarId, input.targetId, input.ranged, undefined, heroCombatSave);
         if (!result.ok) return { error: result.error };
         outcome = combatOutcome(result.state);
         outcomeState = { ...result.state, active: outcome === "ongoing" };
         persistCombat(campaignId, outcomeState);
         message = dmMessage(campaignId, result.log);
         if (result.action) message.toolEvents.push({ name: "attack", input: { attackerId: input.familiarId, targetId: input.targetId },
           result: result.action });
       } else if (input.kind === "ready-spell") {
         const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player, actor.id);
          const cast = { spell: input.spell, slotLevel: input.slotLevel, metamagic: input.metamagic };
         if (hasMultipleAutomaticReadyTriggers(input)) return { error: "Choose one automatic trigger." };
         const readySpell = { trigger: readyTriggerDescription(input), enemyTurnWithinFeet: input.enemyTurnWithinFeet,
           enemyEntersWithinFeet: input.enemyEntersWithinFeet, enemyCastsWithinFeet: input.enemyCastsWithinFeet,
           enemyAttacksWithinFeet: input.enemyAttacksWithinFeet };
         const result = buildTools(context, undefined, false, { readySpell }).cast_spell.resolve(cast);
         if (!result.ok) return { error: result.error };
         outcomeState = context.combat!;
         narrateAction = !pendingCombatReaction(outcomeState);
         message = { ...dmMessage(campaignId, result.summary), toolEvents: [{ name: "cast_spell", input, result }] };
       } else if (input.kind === "ready-attack" || input.kind === "ready-move") {
         if (!character.playerId || combat.timeStop) return { error: "Only a player hero can use Ready outside stopped time." };
          const moving = input.kind === "ready-move";
          if (!moving && wildShapeStats(actor)?.harmless) return { error: "This form has no effective attacks." };
         const { enemyTurnWithinFeet, enemyEntersWithinFeet, enemyCastsWithinFeet, enemyAttacksWithinFeet } = input;
         if (hasMultipleAutomaticReadyTriggers(input)) return { error: "Choose one automatic trigger." };
         if ((moving || automaticReadyDistance(input)) && (!combat.layout || !actor.zoneId)) {
           return { error: "This Ready action requires a position on the encounter map." };
         }
         const spent = spendCombatAction(combatTurn(combat));
         if (!spent.ok) return { error: spent.error };
         const readied = { trigger: readyTriggerDescription(input), enemyTurnWithinFeet, enemyEntersWithinFeet,
           enemyCastsWithinFeet, enemyAttacksWithinFeet };
         outcomeState = { ...combat, turn: spent.turn, combatants: combat.combatants.map((entry) => entry.id === actor.id
           ? { ...entry, readiedAttack: moving ? undefined : readied, readiedMove: moving ? readied : undefined,
             ...(entry.concentration?.readiedTrigger && { concentration: undefined }) } : entry) };
         persistCombat(campaignId, outcomeState);
         message = dmMessage(campaignId, `${actor.name} readies ${moving ? "movement" : "one weapon attack"}: “${readied.trigger}”`);
      } else if (input.kind === "end-turn") {
        const advanced = advanceTableTurn(campaignId, combat);
      outcome = advanced.outcome;
      outcomeState = advanced.state;
      persistCombat(campaignId, advanced.state);
      const saves = conditionSaveMessage(campaignId, advanced.conditionSaves);
       const turnMessages = [saves, acidArrowMessage(campaignId, advanced.acidArrow), areaHazardMessage(campaignId, advanced.areaEvents),
          legendaryAttackMessage(campaignId, advanced.legendaryAttacks),
          advanced.reactionLog ? dmMessage(campaignId, advanced.reactionLog) : null].filter((entry): entry is ChatMessage => entry !== null);
        narrateAction = !pendingCombatReaction(advanced.state);
       message = turnMessages.shift() ?? dmMessage(campaignId, "");
       for (const entry of turnMessages) {
         message.content += ` ${entry.content}`;
         message.toolEvents.push(...entry.toolEvents);
       }
      if (actor.surprised) message.content = `${actor.name} is surprised and cannot act this turn. ${message.content}`.trimEnd();
    } else if (input.kind === "move" || input.kind === "retreat") {
      if (input.expectedMovementSpent !== (combat.turn?.movementSpent ?? 0)) {
        return { error: "Your position already changed. Choose a path from your current position." };
      }
      const difficulty = getCampaignPlay(campaignId).session.difficulty;
      const departure = input.kind === "move"
         ? resolvePlayerMove(combat, actor, input.zoneId, undefined, difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction)
         : resolveRetreat(combat, actor, undefined, difficulty, heroCombatSave, offerHeroAttackReaction, offerHeroDamageReaction);
      if (!departure.ok) return { error: departure.error };
      outcome = departure.outcome;
       outcomeState = departure.state;
       narrateAction = !pendingCombatReaction(departure.state);
      persistCombat(campaignId, departure.state);
      for (const { action, log } of departure.reactions) {
        messages.push({
          ...dmMessage(campaignId, log),
          toolEvents: [{
            name: "opportunity_attack",
            input: { attackerId: action.monsterId, targetId: action.targetId },
            result: action,
          }],
        });
      }
      message = dmMessage(campaignId, departure.log);
      const hazards = areaHazardMessage(campaignId, departure.areaEvents);
      if (hazards) {
        message.content += ` ${hazards.content}`;
        message.toolEvents.push(...hazards.toolEvents);
      }
    } else if (input.kind === "inspect-minor-illusion" && input.method === "touch") {
      const result = inspectMinorIllusion(combat, actor, input.illusionId, input.method, 0);
      if (!result.ok) return { error: result.error };
      persistCombat(campaignId, result.state);
      message = {
        ...dmMessage(campaignId, result.summary),
        toolEvents: [{ name: input.kind, input, result: { check: result.check, success: result.success, dc: result.dc, guidance: result.guidance } }],
      };
    } else if (input.kind === "dismiss-minor-illusion") {
      if (!actor.minorIllusion || actor.minorIllusion.expiresRound <= combat.round) return { error: "There is no illusion to dismiss." };
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      persistCombat(campaignId, { ...combat, turn: spent.turn, combatants: combat.combatants.map((target) =>
        target.id === actor.id ? { ...target, minorIllusion: undefined } : target) });
      message = dmMessage(campaignId, `${actor.name} dismisses Minor Illusion.`);
    } else if (input.kind === "move-moonbeam") {
      const moved = moveMoonbeam(combat, actor, input.zoneId);
      if (!moved.ok) return { error: moved.error };
      persistCombat(campaignId, moved.state);
      message = dmMessage(campaignId, `${actor.name} moves Moonbeam to ${moved.destination.name}.`);
    } else if (input.kind === "move-dancing-lights") {
      const moved = moveDancingLights(combat, actor, input.zoneIds);
      if (!moved.ok) return { error: moved.error };
      persistCombat(campaignId, moved.state);
      message = dmMessage(campaignId, `${actor.name} moves ${possessive} Dancing Lights.`);
    } else if (input.kind === "dismiss-light") {
      const light = input.spell === "light";
      const expiresRound = light ? actor.lightSpell?.expiresRound : actor.produceFlameExpiresRound;
      if (expiresRound === undefined || expiresRound <= combat.round) return { error: "There is no light from that spell to dismiss." };
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      persistCombat(campaignId, {
        ...combat, turn: spent.turn,
        combatants: combat.combatants.map((candidate) => candidate.id === actor.id
          ? { ...candidate, ...(light ? { lightSpell: undefined } : { produceFlameExpiresRound: undefined }) } : candidate),
      });
      message = dmMessage(campaignId, `${actor.name} dismisses ${SPELLS[input.spell].name}.`);
    } else if (input.kind === "action-surge") {
      const turn = combatTurn(combat);
      if (turn.actionSurged) return { error: "Action Surge can only be used once per turn." };
      const updated = spendActionSurge(character);
      if (!updated) return { error: "No Action Surge uses are available." };
      updateCharacter(updated);
      persistCombat(campaignId, { ...combat, turn: { ...turn, actionSurged: true } });
      message = dmMessage(campaignId, `${actor.name} uses Action Surge to gain another action.`);
    } else if (input.kind === "flexible-casting") {
      const spent = spendBonusAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      const result = useFlexibleCasting(character, input.conversion);
      if (!result.ok) return { error: result.error };
      updateCharacter(result.character);
      persistCombat(campaignId, { ...combat, turn: spent.turn });
      message = {
        ...dmMessage(campaignId, `${actor.name} ${result.action}.`),
        toolEvents: [{ name: input.kind, input, result: { pointsChanged: result.pointsChanged } }],
      };
        } else if (input.kind === "familiar-senses") {
          const state = useFamiliarSenses(combat, character, input.targetId);
          if (!state) return { error: "Borrowing senses requires an available action and a present familiar within range." };
          outcomeState = state;
          persistCombat(campaignId, state);
          message = dmMessage(campaignId, `${actor.name} borrows their familiar’s sight and hearing until their next turn.`);
        } else if (input.kind === "gaze-of-two-minds" || input.kind === "maintain-gaze" || input.kind === "end-gaze") {
         const state = input.kind === "gaze-of-two-minds" ? offerGazeConsent(combat, character, input.targetId)
            : input.kind === "maintain-gaze" ? maintainGaze(combat, character) : endGaze(combat, actor);
         if (!state) return { error: input.kind === "gaze-of-two-minds"
           ? "Gaze of Two Minds requires an available action and another conscious humanoid hero within touch range."
           : input.kind === "maintain-gaze" ? "Maintaining Gaze of Two Minds requires an active link and an available action."
             : "You are not borrowing another creature’s senses." };
         outcomeState = state;
         persistCombat(campaignId, state);
         const subject = state.pendingReaction?.kind === "gaze-consent" ? combat.combatants.find(entry => entry.id === state.pendingReaction!.targetId) : undefined;
         message = dmMessage(campaignId, subject ? `${actor.name} asks to borrow ${subject.name}'s senses.`
           : `${actor.name} ${input.kind === "maintain-gaze" ? "maintains" : "ends"} Gaze of Two Minds.`);
         narrateAction = !subject;
       } else if (input.kind === "conjure-pact-weapon" || input.kind === "dismiss-pact-weapon" || input.kind === "retrieve-pact-weapon") {
        const changed = changePactWeapon(combat, character, input);
       if (!changed.ok) return { error: changed.error };
       persistCombat(campaignId, changed.state);
       message = dmMessage(campaignId, `${actor.name} ${changed.label}.`);
      } else if (input.kind === "beast-multiattack") {
        const started = startBeastMultiattack(combat, actor);
        if (!started.ok) return { error: started.error };
        outcomeState = started.state;
        persistCombat(campaignId, outcomeState);
        message = dmMessage(campaignId, `${actor.name} uses the beast’s Multiattack action.`);
      } else if (input.kind === "ink-cloud") {
        const cloud = releaseInkCloud(combat, actor, Boolean(input.dash));
        if (!cloud.ok) return { error: cloud.error };
        outcomeState = cloud.state;
        persistCombat(campaignId, outcomeState);
        message = dmMessage(campaignId, `${actor.name} releases a cloud of ink${input.dash ? " and Dashes" : ""}.`);
      } else if (input.kind === "wild-shape" || input.kind === "revert-wild-shape") {
      const turn = combatTurn(combat);
      const transforming = input.kind === "wild-shape";
      const spent = transforming ? spendCombatAction(turn) : spendBonusAction(turn);
      if (!spent.ok) return { error: spent.error };
       if (!transforming && (!actor.wildShape || actor.wildShape.magic)) return { error: "This hero is not in Wild Shape." };
      const shape = transforming ? assumeWildShape(character, actor, input.form, combat.round) : undefined;
      if (transforming && !shape) return { error: "Choose a Wild Shape form this druid can use and check the remaining uses." };
      const changed = shape?.actor ?? revertWildShape(actor);
      if (shape && shape.character !== character) updateCharacter(shape.character);
       let next: CombatState = { ...combat, turn: { ...spent.turn, chargeFrom: undefined },
        combatants: combat.combatants.map((candidate) => candidate.id === actor.id ? changed : candidate) };
      if (transforming) {
        for (const target of combat.combatants) {
          if (target.grapple?.sourceId === actor.id) next = releaseGrapple(next, actor, target.id) ?? next;
        }
      }
      persistCombat(campaignId, next);
      message = dmMessage(campaignId, `${actor.name} ${transforming
        ? `takes ${wildShapeStats(changed)?.name} form with ${changed.hp} HP using Wild Shape.`
        : "reverts from Wild Shape."}`);
    } else if (input.kind === "intimidating-presence") {
      const result = resolveIntimidatingPresence(combat, character, input.targetId, input.extend);
      if (!result.ok) return { error: result.error };
      const { target, save, legendaryResistance, immune } = result;
      const outcome = immune ? "is immune to fear" : save?.success
        ? `resists${legendaryResistance ? " with Legendary Resistance" : ""} and is protected from this Berserker for 24 hours`
        : `is frightened until the end of ${actor.name}'s next turn`;
      persistCombat(campaignId, result.state);
      message = dmMessage(campaignId, `${actor.name} ${input.extend ? "extends" : "uses"} Intimidating Presence. ${target.name} ${outcome}.`);
      if (save) message.toolEvents = [{ name: "intimidating_presence", input, result: { save, legendaryResistance } }];
    } else if (input.kind === "quivering-palm") {
      const result = resolveQuiveringPalm(combat, character, input.id, input.dismiss, heroCombatSave);
      if (!result.ok) return { error: result.error };
      if (result.dismissed) {
        outcomeState = result.state;
        message = dmMessage(campaignId, `${actor.name} ends Quivering Palm harmlessly.`);
      } else {
        const { target, dc, save, legendaryResistance, damageRoll, impact } = result;
        outcomeState = offerHeroDamageReaction(result.state, actor.id, [{ targetId: target.id, damage: impact?.damage ?? 0 }]);
        const after = outcomeState.combatants.find(({ id }) => id === target.id);
        const effect = impact ? `takes ${impact.damage} necrotic damage.${describeDamageEffects(target.name, impact, target.kind === "monster")}`
          : after?.hp ? "survives the drop to zero." : "drops to 0 HP.";
        message = dmMessage(campaignId, `${actor.name} ends Quivering Palm. ${target.name} ${effect}`);
        message.toolEvents = [{ name: input.kind, input, result: { targetId: target.id, dc, save, legendaryResistance, damageRoll, damage: impact?.damage } }];
      }
      narrateAction = !pendingCombatReaction(outcomeState);
      outcome = narrateAction ? combatOutcome(outcomeState) : "ongoing";
      persistCombat(campaignId, { ...outcomeState, active: outcome === "ongoing" });
    } else if (input.kind === "stillness-of-mind") {
      if (character.className !== "monk" || character.level < 7 || actor.wildShape) return { error: "Stillness of Mind requires a level 7 monk." };
      const effect = stillnessOptions(actor, combat).find(({ key }) => key === input.effect);
      if (!effect) return { error: "Choose an active effect causing charm or fear." };
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      persistCombat(campaignId, reconcileSpellConditions({ ...combat, turn: spent.turn,
        combatants: combat.combatants.map((candidate) => candidate.id === actor.id ? effect.clear() : candidate) }));
      message = dmMessage(campaignId, `${actor.name} uses Stillness of Mind to end ${effect.label}.`);
    } else if (input.kind === "empty-body") {
      if (character.className !== "monk" || character.level < 18) {
        return { error: "Empty Body requires a level 18 monk." };
      }
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      const monk = spendKi(character, EMPTY_BODY_KI_COST);
      if (!monk) return { error: `Empty Body requires ${EMPTY_BODY_KI_COST} ki points.` };
      updateCharacter(monk);
      persistCombat(campaignId, {
        ...combat, turn: spent.turn, combatants: combat.combatants.map((candidate) =>
          candidate.id === actor.id ? { ...candidate, emptyBodyExpiresRound: combat.round + 10 } : candidate),
      });
      message = dmMessage(campaignId, `${actor.name} uses Empty Body and becomes invisible for 1 minute.`);
    } else if (input.kind === "breath-weapon") {
      const result = resolveBreathWeapon(combat, actor, character, input.aim, heroCombatSave);
      if (!result.ok) return { error: result.error };
      updateCharacter(result.character);
      outcomeState = result.state;
      outcome = combatOutcome(outcomeState);
      persistCombat(campaignId, { ...outcomeState, active: outcome === "ongoing" });
      const effects = result.affected.map((target) => `${target.name} takes ${target.damage} ${result.damageType} damage.` +
        describeDamageEffects(target.name, target, !getCharacterById(target.targetId)));
      message = {
        ...dmMessage(campaignId, `${actor.name} uses Breath Weapon. ${effects.join(" ")}`),
        toolEvents: [{ name: "breath-weapon", input, result: { damageRoll: result.damageRoll, dc: result.dc, targets: result.affected } }],
      };
    } else if (input.kind === "divine-sense" || input.kind === "holy-nimbus") {
      const result = activatePaladinAura(combat, character, input.kind);
      if (!result.ok) return { error: result.error };
      updateCharacter(result.character);
      outcomeState = result.state;
      persistCombat(campaignId, outcomeState);
      message = dmMessage(campaignId, input.kind === "divine-sense" ? `${actor.name} uses Divine Sense.`
        : `${actor.name} radiates sunlight with Holy Nimbus.`);
    } else if (input.kind === "sacred-weapon" || input.kind === "end-sacred-weapon") {
      const result = resolveSacredWeapon(combat, character, input.kind === "sacred-weapon" ? input.offhand : null);
      if (!result.ok) return { error: result.error };
      updateCharacter(result.character);
      outcomeState = result.state;
      persistCombat(campaignId, outcomeState);
      message = dmMessage(campaignId, input.kind === "sacred-weapon"
        ? `${actor.name} uses Sacred Weapon on their ${input.offhand ? "offhand" : "main-hand"} weapon.`
        : `${actor.name} ends Sacred Weapon.`);
    } else if (input.kind === "turn-undead" || input.kind === "turn-unholy") {
      const unholy = input.kind === "turn-unholy";
      const result = unholy ? resolveTurnUnholy(combat, character) : resolveTurnUndead(combat, character);
      if (!result.ok) return { error: result.error };
      updateCharacter(result.character);
      outcomeState = result.state;
      outcome = combatOutcome(outcomeState);
      persistCombat(campaignId, { ...outcomeState, active: outcome === "ongoing" });
      const effects = result.targets.map((target) => target.destroyed ? `${target.name} is destroyed.`
        : target.success ? `${target.name} resists.` : `${target.name} is turned.`);
      message = {
        ...dmMessage(campaignId, `${actor.name} uses ${unholy ? "Turn the Unholy" : "Turn Undead"}. ${effects.join(" ") || "No creatures are affected."}`),
        toolEvents: [{ name: input.kind, input, result: { dc: result.dc, targets: result.targets } }],
      };
    } else if (input.kind === "cleansing-touch") {
      const prepared = prepareCleansingTouch(combat, character, input);
      if (!prepared.ok) return { error: prepared.error };
      const spellName = SPELLS[input.effect].name;
      if (input.targetId === actor.id) {
        const result = prepared.apply();
        updateCharacter(result.caster);
        outcomeState = result.state;
        message = dmMessage(campaignId, `${actor.name} uses Cleansing Touch to end ${spellName} on themselves.`);
      } else {
        narrateAction = false;
        outcomeState = { ...combat, pendingReaction: { kind: "cleansing-touch", id: newId(), attackerId: actor.id,
          targetId: input.targetId, effect: input.effect, instance: input.instance } };
        message = dmMessage(campaignId, `${actor.name} offers to end ${spellName} on ${prepared.target.name} with Cleansing Touch.`);
      }
      persistCombat(campaignId, outcomeState);
    } else if (input.kind === "lay-on-hands-cure") {
      const target = combat.combatants.find(entry => entry.id === input.targetId);
      if (!target) return { error: "Choose a hero within touch range." };
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      const result = cureWithLayOnHands(combat, character, actor, target, input.cures);
      if (!result.ok) return { error: result.error };
      updateCharacter(result.caster);
      persistCombat(campaignId, { ...combat, turn: spent.turn,
        combatants: combat.combatants.map(entry => entry.id === target.id ? result.target : entry) });
      message = { ...dmMessage(campaignId, `${actor.name} spends ${result.cost} Lay on Hands points to cure ${target.name}: ${result.labels.join(", ")}.`),
        toolEvents: [{ name: input.kind, input, result: { cost: result.cost, cured: result.labels } }] };
    } else if (input.kind === "lay-on-hands") {
      const target = layOnHandsTargets(combat, actor).find(({ id }) => id === input.targetId);
      const recipient = target && getCharacterById(target.id);
      if (!target || !recipient || recipient.campaignId !== campaignId) return { error: "Choose a wounded hero within 5 feet." };
      if (healingBlocked(target)) return { error: "Chill Touch prevents that hero from regaining HP." };
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
       const temporaryHealth = target.wildShape || target.aid;
       const result = layOnHands({ ...character, hp: actor.hp, maxHp: actor.maxHp },
         temporaryHealth ? { ...recipient, hp: target.hp, maxHp: target.maxHp } : recipient, input.points);
       if (!result.ok) return { error: result.error };
       updateCharacter({ ...result.caster, hp: Math.min(character.maxHp, result.caster.hp), maxHp: character.maxHp });
       if (result.target.id !== character.id && !temporaryHealth) updateCharacter(result.target);
      persistCombat(campaignId, {
        ...combat,
        turn: spent.turn,
        combatants: combat.combatants.map((candidate) => candidate.id === target.id
          ? withCombatantVitality(candidate, result.target) : candidate),
      });
      message = {
        ...dmMessage(campaignId, `${actor.name} uses Lay on Hands to restore ${input.points} HP to ${target.name}.`),
        toolEvents: [{ name: "lay-on-hands", input, result: { hpRestored: input.points } }],
      };
      } else if (input.kind === "revivify" || input.kind === "spiritual-weapon" || input.kind === "dispel-area" || input.kind === "sustained-spell" ||
        input.kind === "defensive-magic" || input.kind === "battlefield-magic" || input.kind === "form-spell" || input.kind === "wish-duplicate") {
       const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player, actor.id);
        const tools = buildTools(context);
         const result = input.kind === "form-spell" ? tools.use_form_spell.resolve({ use: input.use })
           : input.kind === "wish-duplicate" ? tools.cast_spell.resolve({ spell: "wish", wishDuplicate: input.spell,
             targetId: input.targetId, targetIds: input.targetIds, zoneId: input.zoneId })
           : input.kind === "battlefield-magic" ? tools.use_battlefield_magic.resolve({ use: input.use })
           : input.kind === "defensive-magic" ? tools.use_defensive_magic.resolve({ use: input.use })
           : input.kind === "sustained-spell" ? tools.sustain_spell.resolve(input) : tools.cast_spell.resolve(input.kind === "revivify"
         ? { spell: "revivify", targetId: input.targetId, slotLevel: input.slotLevel, revival: input.revival }
         : input.kind === "dispel-area"
            ? { spell: input.disintegrate ? "disintegrate" : "dispel_magic", slotLevel: input.slotLevel,
              dispelArea: { spell: input.areaSpell, sourceId: input.sourceId, originId: input.zoneId } }
           : { spell: "spiritual_weapon", targetId: input.targetId, slotLevel: input.slotLevel, zoneId: input.zoneId,
           ...(input.moving && { moveSpiritualWeapon: true }) });
       if (!result.ok) return { error: result.error };
        outcomeState = context.combat ?? combat;
        narrateAction = !pendingCombatReaction(outcomeState);
        outcome = narrateAction ? combatOutcome(outcomeState) : "ongoing";
       if (outcome !== "ongoing") persistCombat(campaignId, { ...outcomeState, active: false });
        message = { ...dmMessage(campaignId, result.summary),
           toolEvents: [{ name: input.kind === "form-spell" ? "use_form_spell" :
             input.kind === "battlefield-magic" ? "use_battlefield_magic" : input.kind === "defensive-magic" ? "use_defensive_magic" :
             input.kind === "sustained-spell" ? "sustain_spell" : "cast_spell", input, result }] };
     } else if (input.kind === "allocate-healing") {
       if (input.source === "preserve_life") {
         const result = resolveAllocatedHealing(combat, character, input.source, input.allocations);
         if (!result.ok) return { error: result.error };
         updateCharacter(result.character);
         persistCombat(campaignId, result.state);
         message = {
           ...dmMessage(campaignId, `${actor.name} uses Preserve Life. ${result.targets.map(({ name, recovered }) => `${name} regains ${recovered} HP.`).join(" ")}`),
           toolEvents: [{ name: "preserve_life", input, result: { targets: result.targets } }],
         };
       } else {
         const context = createToolContext(auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player, actor.id);
         const result = buildTools(context).cast_spell.resolve({ spell: "mass_heal", healingAllocations: input.allocations });
         if (!result.ok) return { error: result.error };
         message = { ...dmMessage(campaignId, result.summary), toolEvents: [{ name: "cast_spell", input, result }] };
       }
     } else if (input.kind === "rage" || input.kind === "end-rage" || input.kind === "inspire") {
      const spent = spendBonusAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      if (input.kind === "inspire") {
        const target = inspirationTargets(combat, actor).find(({ id }) => id === input.targetId);
        if (!target) return { error: "Choose another conscious ally who can hear you within 60 feet and has no inspiration die." };
        const updated = spendClassUse(character, "inspiration");
        if (!updated) return { error: "No Bardic Inspiration uses are available." };
        const sides = inspirationDie(character.level);
        updateCharacter(updated);
        persistCombat(campaignId, {
          ...combat,
          turn: spent.turn,
          combatants: combat.combatants.map((candidate) => candidate.id === target.id
            ? { ...candidate, inspiration: { sides, expiresRound: combat.round + 100 } } : candidate),
        });
        message = dmMessage(campaignId, `${actor.name} gives ${target.name} a d${sides} Bardic Inspiration die.`);
      } else {
        const starting = input.kind === "rage";
        if (starting === Boolean(actor.rage)) {
          return { error: starting ? "This character is already raging." : "This character is not raging." };
        }
        if (starting) {
          if (input.frenzy && (!isBerserker(character) || actor.wildShape)) return { error: "Frenzy requires Path of the Berserker." };
          if (input.relentless && character.level < 11) return { error: "Relentless Rage requires barbarian level 11." };
          const updated = spendClassUse(character, "rage");
          if (!updated) return { error: "No Rage uses are available." };
          if (updated !== character) updateCharacter(updated);
        }
        const changed = starting ? { ...actor,
          rage: { expiresRound: combat.round + 10, persistent: character.level >= 15,
            ...(input.frenzy && { frenzyFromRound: combat.round + 1 }),
            ...(input.relentless && { relentless: true as const }) },
          concentration: undefined,
          ...(rageThroughSurprise && { surprised: undefined }),
        } : endRage(actor);
        outcomeState = { ...combat, turn: spent.turn,
          combatants: combat.combatants.map(candidate => candidate.id === actor.id ? changed : candidate) };
        if (!changed.hp) outcome = combatOutcome(outcomeState);
        persistCombat(campaignId, outcome === "ongoing" ? outcomeState : { ...outcomeState, active: false });
        const description = rageThroughSurprise ? "enters a Rage and overcomes surprise"
          : starting ? "enters a Rage" : `ends ${possessive} Rage`;
        const frenzy = starting && input.frenzy ? " Frenzy grants a bonus melee attack starting next turn." :
          actor.rage?.frenzyFromRound ? ` Frenzy ends with exhaustion level ${(actor.exhaustion ?? 0) + 1}.` : "";
        message = dmMessage(campaignId, `${actor.name} ${description}.${frenzy}${starting && input.relentless ? " Relentless Rage saves enabled." : ""}`);
      }
     } else if (input.kind === "dismiss-mirror-image" || input.kind === "dismiss-fire-shield") {
       const mirror = input.kind === "dismiss-mirror-image";
       const spell = mirror ? "Mirror Image" : "Fire Shield";
       if (!(mirror ? actor.mirrorImage : actor.timedEffects?.some(({ spell: key }) => key === "fire_shield"))) {
         return { error: `There is no active ${spell} to dismiss.` };
       }
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      persistCombat(campaignId, { ...combat, turn: spent.turn, combatants: combat.combatants.map((candidate) =>
         candidate.id !== actor.id ? candidate : mirror ? { ...candidate, mirrorImage: undefined } :
           { ...candidate, timedEffects: candidate.timedEffects?.filter(({ spell: key }) => key !== "fire_shield") }) });
       message = dmMessage(campaignId, `${actor.name} dismisses ${spell}.`);
    } else if (input.kind === "retarget-hunters-mark") {
      const target = huntersMarkTargets(combat, actor).find(({ id }) => id === input.targetId);
      if (!target || !actor.concentration) return { error: "Choose a visible target within range after the marked creature drops." };
      const spent = spendBonusAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      const concentration = { ...actor.concentration, targetId: target.id };
      persistCombat(campaignId, { ...combat, turn: spent.turn, combatants: combat.combatants.map((candidate) =>
        candidate.id === actor.id ? { ...candidate, concentration, huntersMarkTurnId: spent.turn.id } : candidate) });
      message = dmMessage(campaignId, `${actor.name} moves Hunter's Mark to ${target.name}.`);
    } else if (input.kind === "drink-potion" || (input.kind === "haste-action" && input.action === "drink-potion")) {
      if (actor.wildShape || actor.antimagicSuppressed) return { error: "You cannot use a potion in your current state." };
      const recipientId = input.kind === "drink-potion" ? input.targetId ?? actor.id : actor.id;
      const recipient = potionRecipients(combat, actor).find(({ id }) => id === recipientId);
      if (!recipient) return { error: "Choose an injured hero within 5 feet who can regain HP." };
      const spent = input.kind === "haste-action" ? spendHasteAction(combatTurn(combat)) : spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      const potion = spendHealingPotion(characterSupplies(character), input.kind === "drink-potion" ? input.tier : undefined,
        hasBeaconOfHope(recipient) ? () => 1 - Number.EPSILON : undefined);
      if (!potion.ok) return { error: potion.error };
      const healed = healHero(recipient, potion.roll.total);
      const hpRestored = healed.hp - recipient.hp;
      updateCharacter({ ...character, supplies: potion.supplies });
      persistCombat(campaignId, { ...combat, turn: spent.turn, combatants: combat.combatants.map((candidate) =>
        candidate.id === recipient.id ? withCombatantVitality(candidate, healed) : candidate) });
      const summary = recipient.id === actor.id ? `${actor.name} drinks a ${potion.name} and regains ${hpRestored} HP.`
        : `${actor.name} administers a ${potion.name} to ${recipient.name}, who regains ${hpRestored} HP.`;
      message = { ...dmMessage(campaignId, summary),
        toolEvents: [{ name: input.kind, input, result: { roll: potion.roll, hpRestored } }] };
    } else if (input.kind === "second-wind" || input.kind === "wholeness-of-body") {
      if (actor.wildShape) return { error: "Revert from Wild Shape before using equipment." };
      if (healingBlocked(actor)) return { error: "Chill Touch prevents you from regaining HP." };
      const spent = input.kind === "second-wind" ? spendBonusAction(combatTurn(combat)) : spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
       const result = useSupplies({ ...character, hp: actor.hp, maxHp: actor.maxHp },
         { kind: input.kind, revision: characterSupplies(character).revision },
         hasBeaconOfHope(actor) ? () => 1 - Number.EPSILON : undefined);
      if (!result.ok) return { error: result.error };
       updateCharacter({ ...result.target, hp: Math.min(character.maxHp, result.target.hp), maxHp: character.maxHp });
      persistCombat(campaignId, {
        ...combat,
        turn: spent.turn,
        combatants: combat.combatants.map((candidate) =>
          candidate.id === actor.id ? withCombatantVitality(candidate, result.target) : candidate),
      });
       const hpRestored = result.target.hp - actor.hp;
      message = {
        ...dmMessage(campaignId, `${character.name} ${result.action} and regains ${hpRestored} HP.`),
        toolEvents: [{ name: input.kind, input, result: { roll: result.roll, hpRestored } }],
      };
     } else if (input.kind === "ride-steed") {
       const riding = rideSteed(combat, actor, input.action);
       if (!riding.ok) return { error: riding.error };
       outcomeState = riding.state;
       persistCombat(campaignId, outcomeState);
        const log = input.action === "land-on-feet"
          ? `${actor.name} ${actor.landOnFeetFromMount ? "will no longer use" : "will use"} an available reaction to land on their feet if their mount is knocked prone.`
          : input.action === "share-spell"
         ? `${actor.name} ${riding.state.turn.shareSteedSpell ? "chooses" : "declines"} to share supported self-targeted spells with ${riding.mount.name} this turn.`
         : input.action === "mount" || input.action === "dismount"
           ? `${actor.name} ${input.action}s ${riding.mount.name}.` : `${riding.mount.name} takes the ${input.action} action.`;
       message = dmMessage(campaignId, log);
     } else if (input.kind === "stand") {
      const upright = standUp(combat, actor);
      if (!upright) return { error: "Stand Up requires being prone and having at least half your speed left." };
      persistCombat(campaignId, upright);
      message = dmMessage(campaignId, `${actor.name} stands up.`);
      } else if (input.kind === "escape-maze" || input.kind === "inspect-minor-illusion" ||
        input.kind === "escape-entangle" || input.kind === "escape-web" || input.kind === "escape-black-tentacles") {
        const challenge: SpellChallenge = input.kind === "inspect-minor-illusion" ? { spell: "minor_illusion", illusionId: input.illusionId }
          : input.kind === "escape-black-tentacles" ? { spell: "black_tentacles", ability: input.ability }
          : { spell: input.kind === "escape-maze" ? "maze" : input.kind === "escape-web" ? "web" : "entangle" };
        const started = beginSpellCheck(combat, character, challenge, input.useGuidance);
        if (!started.ok) return { error: started.error };
        if (started.state.pendingReaction) {
          narrateAction = false;
          outcomeState = started.state;
          message = dmMessage(campaignId, `${actor.name} rolls ${started.roll.total} against ${SPELLS[challenge.spell].name}. Choose whether to spend Bardic Inspiration.`);
          message.toolEvents.push({ name: "check_roll", input, result: { roll: started.roll, guidance: started.guidance } });
        } else {
          const result = finishSpellCheck(campaignId, started.state, challenge, started.roll, { guidance: started.guidance });
          if (!result.ok) return { error: result.error };
          outcomeState = result.state;
          message = result.message;
        }
        persistCombat(campaignId, outcomeState);
      } else if (input.kind === "escape-dance") {
        const effect = actor.spellConditions?.find(({ spell }) => spell === "irresistible_dance");
        if (!effect?.dc || !effect.concentrationId || !combatConditions(actor).includes("dancing")) return { error: "This hero is not dancing." };
        const spent = spendCombatAction(combatTurn(combat));
        if (!spent.ok) return { error: spent.error };
        outcomeState = { ...combat, turn: spent.turn, pendingReaction: {
          kind: "save", id: newId(), targetId: actor.id, ability: "wis", dc: effect.dc, magical: true, againstCharm: true,
          reason: "Irresistible Dance", danceConcentrationId: effect.concentrationId,
        } };
        narrateAction = false;
        persistCombat(campaignId, outcomeState);
        message = dmMessage(campaignId, `${actor.name} spends an action to stop dancing. Roll a Wisdom saving throw.`);
      } else if (input.kind === "encounter-task") {
        const task = encounterTask(combat, actor, input.taskId);
        if (!task) return { error: "There is no available task within reach in your current form." };
        const profile = task.dc === undefined ? undefined : encounterTaskCheck(combat, character, actor, task);
        if (profile === null) return { error: "You need thieves’ tools for this task." };
        const spent = fastHands ? spendBonusAction(combatTurn(combat)) : spendCombatAction(combatTurn(combat));
        if (!spent.ok) return { error: spent.error };
        const state = { ...combat, turn: spent.turn };
        const roll = profile && rollD20(profile.modifier, profile.mode, undefined, profile.minimumFace, hasHalflingLuck(character.lineage));
        if (roll && actor.inspiration && actor.inspiration.expiresRound > combat.round) {
          narrateAction = false;
          outcomeState = { ...state, pendingReaction: { kind: "check-inspiration", id: newId(), skill: "encounter-task",
            taskId: task.id, budget: fastHands ? "bonus" : "action", attackerId: actor.id, targetId: actor.id, roll } };
          message = dmMessage(campaignId, `${actor.name} rolls ${roll.total} for ${ENCOUNTER_TASK_LABELS[task.kind]}: ${task.name}. Choose whether to spend Bardic Inspiration.`);
          message.toolEvents.push({ name: "check_roll", input, result: { roll } });
        } else {
          const result = finishEncounterTask(state, actor, task, Boolean(fastHands), roll);
          outcomeState = result.state;
          message = { ...dmMessage(campaignId, result.summary), toolEvents: [{ name: result.name,
            input: { ...input, ...result.input }, result: result.result }] };
        }
        persistCombat(campaignId, outcomeState);
      } else if (input.kind === "free-net") {
        const result = resolveNetEscape(combat, actor, character, input.targetId, input.method);
        if (!result.ok) return { error: result.error };
        if (result.destroyedBy) {
          const owner = getCharacterById(result.destroyedBy);
          if (owner?.campaignId === campaignId && gearQuantity(owner.supplies?.equipment, "net")) {
            const supplies = characterSupplies(owner);
            const count = gearQuantity(supplies.equipment, "net") - 1;
            const equipment = setGearQuantity(supplies.equipment, "net", count);
            if (!count && equipment.weapon === "net") equipment.weapon = null;
            updateCharacter({ ...owner, supplies: { ...supplies, equipment, revision: supplies.revision + 1 } });
            result.state.combatants = result.state.combatants.map(entry => {
              if (entry.id !== owner.id) return entry;
              if (!entry.thrownStowed?.net) return { ...entry, thrownMain: (entry.thrownMain ?? 1) > 1 ? entry.thrownMain! - 1 : undefined };
              const thrownStowed = { ...entry.thrownStowed };
              if (entry.thrownStowed.net > 1) thrownStowed.net = entry.thrownStowed.net - 1;
              else delete thrownStowed.net;
              return { ...entry, thrownStowed: Object.keys(thrownStowed).length ? thrownStowed : undefined };
            });
          }
        }
        persistCombat(campaignId, result.state);
        message = { ...dmMessage(campaignId, result.summary), toolEvents: [{ name: "free_net", input,
          result: { attack: result.attack, check: result.check, damage: result.damage } }] };
       } else if (input.kind === "exit-swallowed") {
        const escaped = exitSwallowed(combat, actor);
        if (!escaped) return { error: "Climbing out requires a dead creature and 5 feet of movement." };
        outcomeState = escaped;
        persistCombat(campaignId, escaped);
        message = dmMessage(campaignId, `${actor.name} spends 5 feet of movement to climb out and lands prone.`);
       } else if (input.kind === "freedom-escape") {
       const escaped = escapeWithFreedom(combat, actor);
       if (!escaped) return { error: "Escaping requires an active Freedom of Movement spell, a grapple, and 5 feet of movement." };
       persistCombat(campaignId, escaped);
       message = dmMessage(campaignId, `${actor.name} spends 5 feet of movement to escape the grapple with Freedom of Movement.`);
    } else if (input.kind === "change-weapon") {
      if (input.revision !== characterSupplies(character).revision) return { error: "Your equipment has changed. Try again." };
      const changed = changeCombatWeapon(combat, character, input.hand, input.item, input.fastHands);
      if (!changed.ok) return { error: changed.error };
      if (changed.spendAction !== input.spendAction) return { error: "The interaction cost changed. Review your turn." };
      updateCharacter(changed.character);
      outcomeState = changed.state;
      persistCombat(campaignId, outcomeState);
      narrateAction = false;
      message = dmMessage(campaignId, `${actor.name}: ${changed.label} (${input.fastHands ? "Fast Hands · bonus action" : changed.spendAction ? "action" : "free interaction"}).`);
    } else if (input.kind === "change-grip") {
      if (actor.wildShape) return { error: "Return to your own form to change grip." };
       if (input.twoHanded && combat.combatants.some(({ grapple }) => grapple?.sourceId === actor.id)) {
         return { error: "Release the grapple before using both hands." };
       }
       if (actor.pactWeapon) {
         const supplies = characterSupplies(character);
         if (input.revision !== supplies.revision || !versatileDamage(actor.pactWeapon) || actor.antimagicSuppressed ||
           (input.twoHanded && (supplies.equipment?.shield || supplies.equipment?.offhand))) {
           return { error: "You cannot change your pact weapon's grip right now." };
         }
         const changed = { ...actor, pactWeaponTwoHanded: input.twoHanded ? true as const : undefined };
         persistCombat(campaignId, { ...combat, combatants: combat.combatants.map(candidate => candidate.id === actor.id ? changed : candidate) });
         message = dmMessage(campaignId, `${actor.name} holds their pact weapon in ${input.twoHanded ? "both hands" : "one hand"}.`);
       } else {
         const changed = useSupplies(character, input);
         if (!changed.ok) return { error: changed.error };
         updateCharacter(changed.target);
         message = dmMessage(campaignId, `${actor.name} ${changed.action}.`);
       }
    } else if (input.kind === "release-grapple") {
      const released = releaseGrapple(combat, actor, input.targetId);
      if (!released) return { error: "You are not grappling that target." };
      persistCombat(campaignId, { ...released, turn: { ...combatTurn(released), flurryReady: undefined } });
      const target = combat.combatants.find(({ id }) => id === input.targetId);
      message = dmMessage(campaignId, `${actor.name} releases ${target?.name ?? "the grapple"}.`);
    } else if (input.kind === "shove" || input.kind === "grapple" || input.kind === "pin" || input.kind === "escape-grapple") {
      const attempt = input.kind === "escape-grapple" ? { kind: input.kind, skill: input.skill }
        : input.kind === "shove" ? { kind: input.kind, zoneId: input.zoneId } : { kind: input.kind };
      const opponent = input.kind === "escape-grapple" ? actor.grapple?.sourceId : input.targetId;
      if (!opponent) return { error: "This character is not held by a monster." };
      const maneuver = tableManeuver(campaignId, combat, character, attempt, opponent, input.useGuidance);
      if (!maneuver.ok) return { error: maneuver.error };
      narrateAction = !pendingCombatReaction(maneuver.state);
      outcome = narrateAction ? combatOutcome(maneuver.state) : "ongoing";
      outcomeState = outcome === "ongoing" ? maneuver.state : { ...maneuver.state, active: false };
      persistCombat(campaignId, outcomeState);
      message = maneuver.message;
    } else if (input.kind === "help-check" || input.kind === "carry-ally" || input.kind === "pass-supply") {
      const recipient = getCharacterById(input.targetId);
      if (!recipient || recipient.campaignId !== campaignId) return { error: "Choose a teammate in this encounter." };
      const result = resolveTeamwork(combat, character, recipient, input);
      if (!result.ok) return { error: result.error };
      for (const changed of result.updated ?? []) updateCharacter(changed);
      outcomeState = result.state;
      persistCombat(campaignId, outcomeState);
      message = dmMessage(campaignId, result.summary);
    } else if (input.kind === "help") {
      const spent = spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      const target = nearbyEnemies(combat, actor).find(({ id }) => id === input.targetId);
      if (!target) return { error: "Choose an enemy within 5 feet to distract." };
      persistCombat(campaignId, {
        ...combat, turn: spent.turn,
        combatants: combat.combatants.map((candidate) => candidate.id === target.id
          ? { ...target, helpedBy: [...new Set([...(target.helpedBy ?? []), actor.id])] } : candidate),
      });
      message = dmMessage(campaignId, `${actor.name} distracts ${target.name}. The next ally to attack it has advantage before ${actor.name}’s next turn.`);
    } else if (input.kind === "dodge" || input.kind === "patient-defense") {
      const patientDefense = input.kind === "patient-defense";
      const turn = combatTurn(combat);
      const spent = patientDefense ? spendBonusAction(turn) : spendCombatAction(turn);
      if (!spent.ok) return { error: spent.error };
      if (patientDefense) {
        const monk = spendKi(character);
        if (!monk) return { error: "Patient Defense requires 1 available ki point." };
        updateCharacter(monk);
      }
      persistCombat(campaignId, {
        ...combat,
        turn: spent.turn,
        combatants: combat.combatants.map((candidate) =>
          candidate.id === actor.id && !candidate.conditions.includes("dodging")
            ? { ...candidate, conditions: [...candidate.conditions, "dodging"] } : candidate),
      });
      message = dmMessage(campaignId, `${actor.name} ${patientDefense ? "uses Patient Defense and " : ""}Dodges until the start of ${possessive} next turn.`);
      message.toolEvents.push({ name: "dodge", input: { characterId: actor.id }, result: {} });
    } else if (input.kind === "stabilize" || input.kind === "search" || input.kind === "hide" || (input.kind === "haste-action" && input.action === "hide")) {
      const patientId = input.kind === "stabilize" ? input.targetId : undefined;
      if (patientId && !stabilizationTargets(combat, actor).some(patient => patient.id === patientId)) {
        return { error: "Choose a dying ally within 5 feet." };
      }
      if (input.kind === "hide" && input.bonus && !bonusHideFeature(character)) {
        return { error: "Hiding as a bonus action requires Cunning Action or Vanish." };
      }
      const turn = combatTurn(combat);
      const budget = input.kind === "haste-action" ? "haste" : input.kind === "hide" && input.bonus ? "bonus" : "action";
      const spent = budget === "haste" ? spendHasteAction(turn) : budget === "bonus" ? spendBonusAction(turn) : spendCombatAction(turn);
      if (!spent.ok) return { error: spent.error };
      if ((input.kind === "hide" || input.kind === "haste-action") && input.supremeSneak) {
        if (!isThief(character, 9) || !canSupremeSneak(combat, actor)) {
          return { error: "Supreme Sneak requires a level 9 Thief who has spent at most half their speed." };
        }
        spent.turn = { ...spent.turn, supremeSneak: true };
      }
      const guidance = spendRollCantrip(combat, actor.id, "guidance", input.kind !== "haste-action" && input.useGuidance);
      const assistance = patientId ? { kind: "medicine" as const, patientId }
        : input.kind === "search" ? { kind: "search" as const } : undefined;
      const assisted = assistance && checkHelpers(combat, actor, assistance).length > 0;
      const state = { ...(assistance ? consumeCheckHelp(guidance.state, actor, assistance) : guidance.state), turn: spent.turn };
      const checking = currentCombatant(state)!;
      const skill = input.kind === "stabilize" ? "medicine" : input.kind === "search" ? "perception" : "stealth";
      if (skill === "stealth" && !hidingObservers(state, checking).length) {
        return { error: "You need a place where at least one enemy cannot see you clearly." };
      }
      const roll = skill === "stealth" ? rollHeroStealth(checking, character, undefined, guidance.roll?.total, state)
        : skill === "medicine" ? rollMedicineCheck(character, combatCheckMode(checking, "wis", assisted, false, state),
          undefined, guidance.roll?.total, checking)
        : rollSearchCheck(state, checking, undefined, skillCheckModifier(character, skill, checking) + (guidance.roll?.total ?? 0),
          reliableTalentMinimum(character, skill), assisted);
      if (checking.inspiration && checking.inspiration.expiresRound > combat.round) {
        narrateAction = false;
        outcomeState = { ...state, pendingReaction: { kind: "check-inspiration", id: newId(), skill, budget,
          attackerId: actor.id, targetId: actor.id, roll, patientId } };
        message = dmMessage(campaignId, `${actor.name} rolls ${roll.total} for ${skill}. Choose whether to spend Bardic Inspiration.`);
        message.toolEvents.push({ name: "check_roll", input, result: { roll, guidance: guidance.roll } });
      } else {
        const check = finishCombatCheck(state, skill, roll, patientId);
        if (!check) return { error: "The patient is no longer eligible for stabilization." };
        outcomeState = check.state;
        message = dmMessage(campaignId, check.summary);
        message.toolEvents.push({ name: check.name, input, result: { ...check.result, guidance: guidance.roll } });
      }
      persistCombat(campaignId, outcomeState);
    } else if (input.kind === "dash" || input.kind === "disengage" || input.kind === "step-of-the-wind" || input.kind === "haste-action") {
      if (!combat.layout) return { error: "Dash and Disengage require a positioned encounter." };
      const stepOfTheWind = input.kind === "step-of-the-wind";
      const dash = stepOfTheWind ? input.movement === "dash" : input.kind === "haste-action" ? input.action === "dash" : input.kind === "dash";
      const bonus = stepOfTheWind || ("bonus" in input && input.bonus);
      const cunningAction = character.className === "rogue" && character.level >= 2;
      const expeditiousDash = dash && isConcentratingOn(actor, "expeditious_retreat");
      if (bonus && !stepOfTheWind && !cunningAction && !expeditiousDash) {
        return { error: dash ? "A bonus-action Dash requires Cunning Action, Expeditious Retreat, or Step of the Wind."
          : "A bonus-action Disengage requires Cunning Action or Step of the Wind." };
      }
      const spent = input.kind === "haste-action" ? spendHasteAction(combatTurn(combat))
        : bonus ? spendBonusAction(combatTurn(combat)) : spendCombatAction(combatTurn(combat));
      if (!spent.ok) return { error: spent.error };
      if (stepOfTheWind) {
        const monk = spendKi(character);
        if (!monk) return { error: "Step of the Wind requires 1 available ki point." };
        updateCharacter(monk);
      }
      const budget = stepOfTheWind ? { ...spent.turn, stepOfTheWind: true as const } : spent.turn;
      const turn = dash ? dashTurn(budget) : { ...budget, disengaged: true };
      persistCombat(campaignId, { ...combat, turn });
      message = dmMessage(campaignId, dash
        ? `${actor.name} uses ${stepOfTheWind ? "Step of the Wind to Dash" : "Dash"}, gaining additional movement this turn.`
        : `${actor.name} ${stepOfTheWind ? "uses Step of the Wind to Disengage" : "Disengages"}; ${possessive} movement will not provoke opportunity attacks this turn.`);
      message.toolEvents.push({ name: dash ? "dash" : "disengage", input: { characterId: actor.id }, result: {} });
    } else {
      const deciding = input.kind === "finish-inspired-attack";
      if (deciding && (!pending || pending.damage || pending.id !== input.id || !actor.inspiration || actor.inspiration.expiresRound <= combat.round)) {
        return { error: "That attack is no longer waiting for Bardic Inspiration." };
      }
      const rollingDamage = input.kind === "roll-attack-damage";
      if (rollingDamage && (!pending?.damage || pending.id !== input.id)) {
        return { error: "That attack is no longer waiting for damage." };
      }
      const pendingSpell = rollingDamage || deciding ? pending?.spell : undefined;
      if (pendingSpell && rollingDamage && input.quiveringPalm) return { error: "Quivering Palm requires an unarmed hit." };
      if (pendingSpell && rollingDamage && input.openHand) return { error: "Open Hand Technique requires a Flurry of Blows hit." };
      if (pendingSpell && rollingDamage && input.smiteSlot !== undefined) {
        return { error: "Divine Smite requires a melee weapon hit." };
      }
      if (pendingSpell && rollingDamage && input.stunningStrike) {
        return { error: "Stunning Strike requires a melee weapon hit." };
      }
       const baseSpell = pendingSpell ? SPELLS[pendingSpell.key] : "spell" in input ? SPELLS[input.spell] : undefined;
       const twinned = baseSpell && "metamagic" in input && input.metamagic === "twinned";
       const spell = twinned && baseSpell
         ? metamagicSpell(baseSpell, "twinned", "slotLevel" in input ? input.slotLevel : undefined) : baseSpell;
       if (twinned && !spell) return { error: "Twinned Spell requires a spell that can target only one creature at the chosen slot level." };
      if (spell && !supportsCombatSpell(spell)) {
        return { error: `${spell.name} needs DM adjudication. Describe your intent to the host.` };
      }
      const hasCenter = input.kind === "area-spell" || (input.kind === "multi-spell" && input.zoneId !== undefined);
      if (spellUsesZones(spell) !== hasCenter) {
        return { error: spellUsesZones(spell)
          ? `Choose ${spell?.teleport ? "a destination zone" : spell?.directionalArea ? "an aim zone" : "a center zone"} for this spell.`
          : "This spell does not target a zone." };
      }
      const focusedDarts = spell?.group?.kind === "darts" && input.kind === "spell";
      if (!focusedDarts && Boolean(spell?.group) !== (input.kind === "multi-spell")) {
        return { error: spell?.group ? "Choose a target list for this spell." : "This spell does not take a target list." };
      }
       const targetId = input.kind === "finish-inspired-attack" || rollingDamage ? pending?.targetId
         : "targetId" in input ? input.targetId : undefined;
       const familiarId = deciding || rollingDamage ? pendingSpell?.familiarId : "familiarId" in input ? input.familiarId : undefined;
       const origin = familiarId ? combat.combatants.find(({ id }) => id === familiarId) : undefined;
       if (input.kind !== "area-spell" && input.kind !== "multi-spell" &&
         !combatActionTargets(combat, spell, origin).some(({ id }) => id === targetId)) {
        return { error: "Choose a valid target for this action." };
      }
      // Resume after the attack die, before Parry or a defensive reaction. Only the
      // successful cast resolver persists the cleared prompt and the die choice.
      const held = deciding && pendingSpell ? pending!.attack : undefined;
      const inspiration = held && deciding && input.spend ? rollDice(1, actor.inspiration!.sides) : undefined;
      const inspiredRoll = held && inspiration ? { ...held, total: held.total + inspiration.total,
        modifier: held.modifier + inspiration.total } : held;
       let resumed:CombatState|undefined = held ? { ...combat, turn: { ...combatTurn(combat), pendingAttack: undefined },
        combatants: combat.combatants.map(candidate => inspiration && candidate.id === actor.id
          ? { ...candidate, inspiration: undefined } : candidate) } : undefined;
      let approachLine="";
      if(input.kind==="attack" && input.approach) {
        const route=meleeApproach(combat,character,input.targetId);
        if(!route || input.thrown || input.offhand || input.frenzy || input.monkStrike || input.pounce ||
            input.naturalAttack!==undefined || input.whirlwind || input.volleyZoneId || input.hordeBreaker ||
            route.expectedMovementSpent!==input.approach.expectedMovementSpent || route.cost!==input.approach.cost ||
            JSON.stringify(route.path)!==JSON.stringify(input.approach.path))
          return {error:"That approach is no longer available. Check the target and your movement."};
        // Stage movement in memory. Only the normal attack resolver may
        // commit it, so a rejected attack never spends the hero's movement.
        let moved=combat;
        for(const zone of route.path) {
          const step=resolvePlayerMove(moved,currentCombatant(moved)!,zone);
          if(!step.ok || step.outcome!=="ongoing" || step.reactions.length || step.areaEvents?.length ||
              pendingCombatReaction(step.state) || currentCombatant(step.state)?.zoneId!==zone)
            return {error:"That path needs a separate move before attacking."};
          moved=step.state;
        }
        resumed=moved;
        const enemy=combat.combatants.find(c=>c.id===input.targetId)!;
        approachLine=`${actor.name} moves ${route.feet} ft to ${route.destination} to attack ${enemy.name.replace(/^The /,"the ")}.`;
      }
      const context = createToolContext(
        auth.campaign, getPlayers(campaignId), getCharacters(campaignId), auth.player, actor.id, undefined, undefined, resumed,
      );
      const tools = buildTools(context, undefined, false, {
        weaponAttack: deciding && !pendingSpell ? { interactive: true, inspiration: { id: input.id, spend: input.spend } }
           : input.kind === "attack" ? { interactive: true, reckless: input.reckless, monkStrike: input.monkStrike, offhand: input.offhand,
                thrown: input.thrown, frenzy: input.frenzy, pounce: input.pounce, naturalAttack: input.naturalAttack,
                volleyZoneId: input.volleyZoneId, whirlwind: input.whirlwind, hordeBreaker: input.hordeBreaker }
            : rollingDamage ? { interactive: true, damageId: input.id, smiteSlot: input.smiteSlot, stunningStrike: input.stunningStrike,
              openHand: input.openHand, quiveringPalm: input.quiveringPalm } : undefined,
        spellAttack: { interactive: true, inspiredRoll, ...(rollingDamage && { damageId: input.id }) },
      });
      const weaponAttack = input.kind === "attack" || ((deciding || rollingDamage) && !pendingSpell);
      const name = rollingDamage ? "attack_damage" : weaponAttack ? "attack" : "cast_spell";
      const result = weaponAttack
        ? tools.attack.resolve({ attackerId: actor.id, targetId: targetId! })
          : rollingDamage || deciding ? tools.cast_spell.resolve({ spell: pendingSpell!.key, slotLevel: pendingSpell!.slotLevel,
            metamagic: pendingSpell!.metamagic, targetId, familiarId })
          : tools.cast_spell.resolve({
           spell: input.spell,
           slotLevel: input.slotLevel,
            metamagic: input.metamagic,
            familiarId,
          ...(input.kind === "area-spell" ? { zoneId: input.zoneId, upcastDamageType: input.upcastDamageType,
            companionId: input.companionId, additionalLightZones: input.additionalLightZones, minorIllusion: input.minorIllusion,
                exemptIds: input.exemptIds, guardianDamageType: input.guardianDamageType, areaPlacement: input.areaPlacement,
                sculptedIds: input.sculptedIds, carefulIds: input.carefulIds, heightenedTargetId: input.heightenedTargetId,
              componentsConfirmed: input.componentsConfirmed }
               : input.kind === "multi-spell" ? { targetIds: input.targetIds, zoneId: input.zoneId, condition: input.condition, control: input.control,
                   componentsConfirmed: input.componentsConfirmed, heightenedTargetId: input.heightenedTargetId,
                   repellingBeams: input.repellingBeams, carefulIds: input.carefulIds, sizeChange: input.sizeChange }
              : { targetId: input.targetId, ...(input.kind === "spell" && {
                 condition: input.condition, restoreCondition: input.restoreCondition, energyType: input.energyType,
                  greaterRestoration: input.greaterRestoration, componentsConfirmed: input.componentsConfirmed, sizeChange: input.sizeChange, control: input.control,
              }) }),
        });
      if (!result.ok) return { error: result.error };
      const updated = context.combat ?? combat;
       narrateAction = !updated.turn?.pendingAttack && !pendingCombatReaction(updated);
      outcomeState = updated;
       outcome = pendingCombatReaction(updated) ? "ongoing" : combatOutcome(updated);
      if (outcome !== "ongoing") persistCombat(campaignId, { ...updated, active: false });
      message = {
        ...dmMessage(campaignId, `${approachLine ? approachLine+" " : ""}${inspiration ? `Bardic Inspiration adds ${inspiration.total}. ` : ""}${result.summary}`),
        toolEvents: [{ name, input: { ...input, ...(targetId && { targetId }) },
           result: held ? { ...result, attackAlreadyRolled: true, inspiration } : result }],
      };
      if(approachLine) message.narration=storyNarration(narrateAction
        ? `${approachLine} ${combatFallback(resumed!,updated,message.toolEvents)}` : approachLine);
    }
    if (auth.player.role === "player" && input.kind !== "end-turn" && message.toolEvents.length) {
      message.playerRollBy = actor.name;
    }
    if (message.content) messages.push(message);
    if (outcome !== "ongoing") {
      messages.push(combatOutcomeMessage(campaignId, outcome, outcomeState));
    }
    for (const entry of messages) insertCombatMessage(entry, combat, entry !== message || narrateAction);
    return { message, messages, state: outcomeState, outcome };
  });
  if ("error" in applied) return reply.code(409).send({ error: applied.error });
  publishCombatMessages(campaignId, applied.messages, combat, applied.state, applied.outcome);
  broadcastPlayerRoll(applied.message);
  void runAutomaticTurns(campaignId, combatTurn(combat).id);
  broadcastState(campaignId);
  broadcastTurn(campaignId);
  if (!applied.message.content) return { ok: true, turn: computeTurn(campaignId) };
  const { id, toolEvents } = applied.message;
  const rollMessage = {
    id, toolEvents: auth.player.role === "dm" ? toolEvents : toolEvents.map(playerToolEvent),
  };
  return { ok: true, turn: computeTurn(campaignId), rollMessage };
});

app.post("/api/table/characters/:id/supplies", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const campaignId = auth.campaign.id;
  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== campaignId) {
    return reply.code(404).send({ error: "Hero not found." });
  }
  if (auth.player.role !== "dm" && character.playerId !== auth.player.id) {
    return reply.code(403).send({ error: "Only the hero's owner or the host can use their supplies." });
  }
  const blocked = playBlocked(campaignId, true);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId) || getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Use supplies during free play." });
  }
  const input = UseSuppliesSchema.parse(request.body);
   if ((input.kind === "found-spell" || input.kind === "lose-book" || input.kind === "grant-pact-relic") && auth.player.role !== "dm") {
     return reply.code(403).send({ error: "Only the host can grant written spells or record the loss of a spellbook." });
  }
  if (input.kind === "trade" && !getCampaignPlay(campaignId).progress?.marketOpen) {
    return reply.code(409).send({ error: "The market is closed." });
  }
  if (input.kind === "lay-on-hands" || input.kind==="healing-spell") {
    if (input.revision !== characterSupplies(character).revision) {
      return reply.code(409).send({ error: "Supplies changed. Try again from the updated sheet." });
    }
    const recipient = getCharacterById(input.targetId);
    if (!recipient || recipient.campaignId !== campaignId) return reply.code(404).send({ error: "Hero not found." });
    const play=getCampaignPlay(campaignId);
    if (!samePartyScene(character, recipient, play.session.partyScenes)) {
      return reply.code(409).send({ error: "The recipient is in a different scene." });
    }
    if(input.kind==="healing-spell"){
      if(recipient.hp!==input.targetHp || (character.slotsUsed[0]??0)!==input.slotsUsed)
        return reply.code(409).send({error:"Hit points or slots changed. Check the updated sheet."});
      const party=getCharacters(campaignId).filter(h=>samePartyScene(character,h,play.session.partyScenes));
      const healing=castPartyHealing({campaign:auth.campaign,players:getPlayers(campaignId),actor:auth.player},
        party,character,recipient,input.spell);
      if(!healing.ok) return reply.code(409).send({error:healing.error});
      const message=dmMessage(campaignId,healing.result.summary);
      message.toolEvents=[{name:"cast_spell",input:healing.cast,result:healing.result}];
      message.privateTo=play.session.partyScenes?.find(s=>s.playerIds.includes(character.playerId!))?.playerIds;
      commitPlayUpdate(campaignId,play,message,healing.party.filter((h,i)=>h!==party[i]));
      return healing.party.find(h=>h.id===id);
    }
    const result = layOnHands(character, recipient, input.points);
    if (!result.ok) return reply.code(409).send({ error: result.error });
    const message = {
      ...dmMessage(campaignId, `${character.name} uses Lay on Hands to restore ${input.points} HP to ${recipient.name}.`),
      toolEvents: [{ name: "lay-on-hands", input, result: { hpRestored: input.points } }],
    };
    inTransaction(() => {
      updateCharacter(result.caster);
      if (result.target.id !== character.id) updateCharacter(result.target);
      insertMessage(message);
      touchCampaign(campaignId);
    });
    broadcast(campaignId, { type: "message", message });
    broadcastState(campaignId);
    return result.caster;
  }
  const play = getCampaignPlay(campaignId);
  const rest = input.kind === "short-rest" ? input : undefined;
  const joining = rest?.joinRestId ? shortRestWindow(getStoryPage(campaignId, null, 1).messages[0]) : undefined;
  const leader = joining && getCharacterById(joining.leaderId);
  if (rest) {
    const revision = campaignProgress(play).revision;
    if ((rest.progressRevision !== undefined && rest.progressRevision !== revision) ||
        (rest.joinRestId && (!joining || joining.id !== rest.joinRestId || joining.progressRevision !== revision ||
          !joining.remainingIds.includes(id) || !leader || leader.campaignId !== campaignId || leader.id === id ||
          !samePartyScene(character, leader, play.session.partyScenes)))) {
      return reply.code(409).send({ error: "The shared rest changed. Check the current rest on your sheet." });
    }
  }
   const progress = campaignProgress(play);
   const result = useSupplies(character, input, undefined, joining?.song && leader ? leader : undefined,
     progress.elapsedMinutes + (progress.activityMinutes ?? 0));
   if (!result.ok) return reply.code(409).send({ error: result.error });
  const wards = input.kind === "equip" && mageArmorClass(result.target) === undefined
    ? progress.explorationSpells?.filter(effect => effect.spell !== "mage_armor" || effect.wardTargetId !== id) : undefined;
  const endedWard = wards !== undefined && wards.length !== progress.explorationSpells?.length;
  if (endedWard) play.progress = { ...progress, revision: progress.revision + 1, explorationSpells: wards };
   const minutes = "bookMinutes" in result ? result.bookMinutes : input.kind === "copy-spell" ? spellCopyCost(character, SPELLS[input.spell]).minutes
    : rest && !joining ? 60 : input.kind === "recover-ammunition" || input.kind === "eldritch-master" ? 1 : 0;
  if (minutes) {
    const advance = applyProgressCommand(play, { kind: "advance-time", revision: campaignProgress(play).revision, minutes }, []);
    if (!advance.ok) return reply.code(409).send({ error: advance.error });
    play.progress = advance.progress;
  }
   const hpRestored = result.target.supplies?.carriedWildShape && character.supplies?.carriedWildShape ?
     explorationVitality(result.target).hp - explorationVitality(character).hp : result.target.hp - character.hp;
  const window = rest && (joining ? { ...joining, remainingIds: joining.remainingIds.filter(other => other !== id) } : {
    id: newId(), leaderId: id, progressRevision: campaignProgress(play).revision, song: rest.performSong,
    remainingIds: getCharacters(campaignId).filter(other => other.id !== id && other.hp > 0 &&
      samePartyScene(character, other, play.session.partyScenes)).map(other => other.id),
  });
  const songRoll = "songRoll" in result ? result.songRoll : undefined;
  const regainedWind = "regainedSecondWind" in result && result.regainedSecondWind;
  const regainedPact = "regainedPactSlots" in result && result.regainedPactSlots;
  const regainedInspiration = "regainedInspiration" in result && result.regainedInspiration;
  const regainedSurge = "regainedActionSurge" in result && result.regainedActionSurge;
  const regainedKi = "regainedKi" in result && result.regainedKi;
  const regainedChannelDivinity = "regainedChannelDivinity" in result && result.regainedChannelDivinity;
  const regainedWildShape = "regainedWildShape" in result && result.regainedWildShape;
  const regainedSorceryPoints = "regainedSorceryPoints" in result && result.regainedSorceryPoints;
  const regainedBreathWeapon = "regainedBreathWeapon" in result && result.regainedBreathWeapon;
  const pointsChanged = "pointsChanged" in result ? result.pointsChanged : undefined;
  const recoveredSlotLevels = "recoveredSlotLevels" in result ? result.recoveredSlotLevels : 0;
  const recovery = [
    rest?.performSong && ` ${character.name} performs Song of Rest.`,
    songRoll && ` Song of Rest adds ${songRoll.total} to the healing roll.`,
    joining && leader && ` Shares ${leader.name}’s hour of rest.`,
    regainedWind && " Second Wind is available again.",
    regainedPact && " Pact Magic slots are restored.",
    regainedInspiration && " Bardic Inspiration uses are restored.",
    regainedSurge && " Action Surge uses are restored.",
    regainedKi && " Ki points are restored.",
    regainedChannelDivinity && " Channel Divinity uses are restored.",
    "resetRelentlessRage" in result && result.resetRelentlessRage && " Relentless Rage resets to DC 10.",
    regainedWildShape && " Wild Shape uses are restored.",
    regainedBreathWeapon && " Breath Weapon is available again.",
    regainedSorceryPoints && ` Sorcerous Restoration restores ${regainedSorceryPoints} sorcery ${regainedSorceryPoints === 1 ? "point" : "points"}.`,
    recoveredSlotLevels ? ` ${character.className === "druid" ? "Natural" : "Arcane"} Recovery restores ${recoveredSlotLevels} spell slot ${recoveredSlotLevels === 1 ? "level" : "levels"}.` : "",
  ].filter(Boolean).join("");
  const healing = (input.kind === "short-rest" || input.kind === "drink-potion" || input.kind === "second-wind" || input.kind === "wholeness-of-body") &&
    (hpRestored > 0 || !recovery) ? ` and regains ${hpRestored} HP` : "";
  const message: ChatMessage = {
    ...dmMessage(campaignId, `${character.name} ${result.action}${healing}.${recovery}${endedWard ? " Mage Armor ends." : ""}`),
    ...(auth.player.role === "player" && result.roll && { playerRollBy: character.name }),
    toolEvents: [{ name: input.kind, input: { ...input, characterId: id }, result: { roll: result.roll, hpRestored, recoveredSlotLevels, pointsChanged,
      ...(window && { rest: window, songRoll }) } }],
  };
  inTransaction(() => {
    updateCharacter(result.target);
    if (minutes || endedWard) saveCampaignPlay(campaignId, play);
    insertMessage(message);
    touchCampaign(campaignId);
  });
  broadcastMessage(message);
  broadcastPlayerRoll(message);
  broadcastState(campaignId);
  if (minutes || endedWard) broadcast(campaignId, ({ playerId, role }) => ({ type: "campaign-play", play: playView(play, playerId, role) }));
  return minutes ? getCharacterById(id) : result.target;
});

app.post("/api/table/characters/:id/recovery", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can advance recovery time outside combat." });
  }
  const campaignId = auth.campaign.id;
  const blocked = playBlocked(campaignId, true);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (resolving.has(campaignId) || getCombat(campaignId)?.active) {
    return reply.code(409).send({ error: "Use the initiative controls while combat is active or resolving." });
  }
  const { id } = request.params as { id: string };
  const character = getCharacterById(id);
  if (!character || character.campaignId !== campaignId) {
    return reply.code(404).send({ error: "Character not found." });
  }
  const input = RecoveryInputSchema.parse(request.body);
  const life = lifeAtZero(character);
  let target: Character;
  let message: ChatMessage;
  if (input.kind === "death-save") {
    if (life?.status !== "dying" || life.successes !== input.successes || life.failures !== input.failures) {
      return reply.code(409).send({ error: "The hero's death saves have changed." });
    }
    const save = rollDeathSave(character);
    if (!save) return reply.code(409).send({ error: "This hero is not dying." });
    target = save.target;
    message = {
      ...dmMessage(campaignId, describeDeathSave(target.name, save.natural, target)),
       toolEvents: [{ name: "death_save", input: { characterId: id }, result: {
         natural: save.natural, life: target.life, hp: target.hp, ...(save.roll && { roll: save.roll }),
       } }],
    };
  } else {
    if (getCharacters(campaignId).some(isDying)) {
      return reply.code(409).send({ error: "Resolve any dying heroes before waiting hours for recovery." });
    }
    const recovery = recoverStableHero(character);
    if (!recovery) return reply.code(409).send({ error: "Only a stable hero at 0 HP can wait for natural recovery." });
    target = recovery.target;
    const elapsed = `${recovery.hours} ${recovery.hours === 1 ? "hour" : "hours"}`;
    message = {
      ...dmMessage(campaignId, `${target.name} regains 1 HP after ${elapsed} of recovery.`),
      toolEvents: [{ name: "stable_recovery", input: { characterId: id }, result: { hours: recovery.hours, hp: target.hp } }],
    };
  }
  inTransaction(() => {
    updateCharacter(target);
    insertMessage(message);
    touchCampaign(campaignId);
  });
  broadcast(campaignId, { type: "message", message });
  broadcastState(campaignId);
  return target;
});

app.post("/api/table/advance", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const blocked = playBlocked(auth.campaign.id);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can advance the turn." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  const combat = getCombat(auth.campaign.id);
  if (pendingCombatTravel(combat).length) return reply.code(409).send({ error: COMBAT_TRAVEL_PENDING });
  if (!combat?.active) {
    return reply.code(409).send({ error: "There is no active combat." });
  }

  if (pendingCombatReaction(combat)) return reply.code(409).send({ error: REACTION_PENDING });
  if (combat.turn?.pendingAttack) return reply.code(409).send({ error: ATTACK_PENDING });
  const current = currentCombatant(combat);
  if (hasReadyContinuation(combat) || current?.kind === "monster" || (current?.surprised && !isDying(current))) {
    const result = resolveAutomaticTurn(auth.campaign.id, combat);
    if (result) persistMonsterTurn(auth.campaign.id, combat, result);
  } else if (current && isDying(current)) {
    persistTableDeathSave(auth.campaign.id, combat);
  } else {
    const campaignId = auth.campaign.id;
      const { state, outcome, conditionSaves, legendaryAttacks, acidArrow, areaEvents, reactionLog } = advanceTableTurn(campaignId, combat);
    const messages = [
        conditionSaveMessage(campaignId, conditionSaves), acidArrowMessage(campaignId, acidArrow), areaHazardMessage(campaignId, areaEvents),
        legendaryAttackMessage(campaignId, legendaryAttacks), reactionLog ? dmMessage(campaignId, reactionLog) : null,
      outcome === "ongoing" ? null : combatOutcomeMessage(campaignId, outcome, state),
    ].filter((message): message is ChatMessage => Boolean(message));
    inTransaction(() => {
      persistCombat(campaignId, state);
       for (const message of messages) insertCombatMessage(message, combat, message.content !== reactionLog);
    });
    publishCombatMessages(campaignId, messages, combat, state, outcome);
  }

  // Keep handing enemy turns to the engine until a hero is up again.
  void runAutomaticTurns(auth.campaign.id, combatTurn(combat).id);
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return {
    ok: true,
    outcome: getCombat(auth.campaign.id)?.active ? "ongoing" : "ended",
    turn: computeTurn(auth.campaign.id),
  };
});

app.post("/api/table/end-combat", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const blocked = playBlocked(auth.campaign.id, false, true);
  if (blocked) return reply.code(409).send({ error: blocked });
  if (auth.player.role !== "dm") {
    return reply.code(403).send({ error: "Only the host can end combat." });
  }
  if (resolving.has(auth.campaign.id)) {
    return reply.code(409).send({ error: "The turn is still resolving." });
  }
  const combat = getCombat(auth.campaign.id);
  if (!combat?.active) {
    return reply.code(409).send({ error: "There is no active combat." });
  }
  const message = combatOutcomeMessage(auth.campaign.id, "ended", combat);
  inTransaction(() => {
    persistCombat(auth.campaign.id, { ...combat, active: false });
    insertCombatMessage(message, combat);
  });
  publishCombatMessages(auth.campaign.id, [message], combat, { ...combat, active: false }, "ended");
  void runAutomaticTurns(auth.campaign.id);
  broadcastState(auth.campaign.id);
  broadcastTurn(auth.campaign.id);
  return { ok: true };
});

app.delete("/api/campaigns/:id", async (request, reply) => {
  const auth = authenticate(request);
  if (!auth) return unauthorized(reply);
  const { id } = request.params as { id: string };
  if (auth.player.role !== "dm" || auth.campaign.id !== id) {
    return reply.code(403).send({ error: "Only the host can delete this campaign." });
  }
  deleteCampaign(id);
  clearDecisionTimer(id);
  clearLobbyReadiness(id);
  return { ok: true };
});

/* ------------------------------------------------------------------ */
/* Static web build (production)                                       */
/* ------------------------------------------------------------------ */

const webDist = path.resolve(here, "../../web/dist");
if (existsSync(webDist)) {
  await app.register(fastifyStatic, { root: webDist });
  app.setNotFoundHandler((request, reply) => {
    if (request.url.startsWith("/api/")) {
      return reply.code(404).send({ error: "Not found." });
    }
    if (request.url === "/favicon.ico") {
      // The icon is declared inline in index.html.
      return reply.code(204).send();
    }
    return reply.sendFile("index.html");
  });
} else if (lan) {
  throw new Error("Run npm run build before starting a LAN server.");
} else {
  app.log.info(
    "No web build found (apps/web/dist). In development use the Vite server.",
  );
}

let sceneImageCleanup: ReturnType<typeof setInterval>;
app.addHook("onReady", async () => {
  for (const { id } of listCampaigns()) {
    recoverStoryTurn(id);
    const play=getCampaignPlay(id);
    if (play.session.decision?.scene && !pendingStoryTurn(id) && !getCombat(id)?.active && !campaignConclusion(play)) {
      const recovery=resumeSceneRecovery(play,getCharacters(id));
      if (recovery && openDecision(play,recovery,getPlayers(id))) {
        commitPlayUpdate(id,play,[]);
        logPlay(id,play.session.decision.id,"recovery",{resume:true});
      }
    }
    if (emptyAutomaticDecision(play.session.decision) && !play.session.decision?.suggestions.length &&
        play.narrative?.actions?.some(a=>a.status==="interrupted") && !pendingStoryTurn(id) &&
        !getCombat(id)?.active && !campaignConclusion(play)) {
      const page=getStoryPage(id,null,STORY_PAGE_SIZE);
      const recovered=!page.olderCursor && recoverOpening(play,getCharacters(id),page.messages);
      if (recovered && openDecision(play,recovered.next,getPlayers(id),true)) {
        play.narrative=recovered.memory;
        commitPlayUpdate(id,play,dmMessage(id,recovered.text,storyNarration(recovered.text)));
      }
    }
    scheduleDecisionTimer(id, play);
  }
  sceneImages.cleanUpSceneImages();
  sceneImageCleanup = setInterval(sceneImages.cleanUpSceneImages, 60_000).unref();
});
app.addHook("onClose", async () => {
  for (const id of decisionTimers.keys()) clearDecisionTimer(id);
  clearInterval(sceneImageCleanup);
});

// Tests import the app and drive it with app.inject, so they skip the listener,
// the SSE heartbeat and the startup banner.
if (process.env.LOREKEEPER_NO_LISTEN !== "1") {
  const heartbeat = setInterval(() => {
    for (const set of connections.values()) {
      for (const client of set) {
        try {
          client.response.write(": ping\n\n");
        } catch {
          // Ignore; the connection will be cleaned up.
        }
      }
    }
  }, 20_000);
  heartbeat.unref();

  await app.listen({ port: env.port, host: lan ? "0.0.0.0" : "127.0.0.1" });
  const port = listeningPort();
  app.log.info(`Host console: ${httpOrigin("127.0.0.1", port)}/#/dm`);
  if (lan) {
    for (const { name, address } of lan.addresses) {
      app.log.info(`Player address (${name}): ${httpOrigin(address, port)}/#/play`);
    }
    if (!lan.addresses.length) app.log.warn("No LAN address found. Connect to Wi-Fi or Ethernet and restart.");
  }

  if (env.mock) {
    app.log.warn(
      "Running in MOCK mode: narration is canned. Set OPENAI_API_KEY in .env for the real DM.",
    );
  } else if (env.dmMode === "chatgpt") {
    app.log.info("ChatGPT mode: use the host console address on this machine to connect.");
  } else {
    app.log.info(`Dungeon Master ready on model ${env.model}.`);
  }
}
