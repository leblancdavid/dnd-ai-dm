import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from "react";
import {
  ABILITY_LABELS,
  CAMPAIGN_DIFFICULTIES,
  CampaignDifficultySchema,
  DEFAULT_CAMPAIGN_DIFFICULTY,
  DEFAULT_DISRUPTIVE_ACTIONS,
  DEFAULT_PLAYER_EXPERIENCE,
  DEFAULT_SPLIT_SCENE_TURNS,
  DEFAULT_STORY_DETAIL,
  DEFAULT_STORY_LANGUAGE,
  DisruptiveActionsSchema,
  PLAYER_EXPERIENCE_LABELS,
  PlayerExperienceSchema,
  SKILL_LABELS,
  STORY_LANGUAGE_LABELS,
  shortRestWindow,
  StoryDetailSchema,
  StoryLanguageSchema,
  automaticReadyDistance,
  defaultNarratorVoice,
  isNarratorVoice,
  narratorVoiceGroups,
  narratorPresets,
  narratorSamples,
  type NarratorSample,
} from "@dnd/shared";
import type {
  ChatMessage,
  CombatActionInput,
  CombatReactionInput,
  CombatTravelInput,
  NarrationClip,
  NarrationSource,
  NarratorVoice,
  TableEvent,
  TableState,
  ToolEvent,
} from "@dnd/shared";
import { auraOfProtectionBonus, brutalCriticalDice, characterWeapon, combatArmorClass, combatConditions, combatTurn, currentCombatant, encounterSceneParty, formatModifier, hasImprovedDivineSmite, isDying, isSilenced, lifeAtZero, parseDice, pendingAbilityIncreases, pendingCombatReaction, pendingCombatTravel, pendingExpertise, prepareCapFor, rollCantripSource, samePartyScene, SPELLS, walkingSpeedFor } from "@dnd/rules-engine";
import { api } from "../api";
import { lifeLabel, signed } from "../format";
import { connectLiveTable, initialLiveTable, reconcileLiveTable } from "../live-table";
import { rollOutcome, toolDice, type DiceResult } from "../roll-results";
import { removeSession, saveSession, type StoredSession } from "../session";
import { createStoryHighlights } from "../story-highlights";
import { narrationSupported, playNarration, prepareNarration, setNarrationTempo, stopNarration } from "../voice";
import AppearanceSettings from "./AppearanceSettings";
import AwardXpPanel from "./AwardXpPanel";
import Brand from "./Brand";
import ThemeSelect from "./ThemeSelect";
import TypographySelect from "./TypographySelect";
import CampaignPlanPanel from "./CampaignPlanPanel";
import CampaignProgressPanel from "./CampaignProgressPanel";
import CampaignSessionPanel from "./CampaignSessionPanel";
import CampaignJournal, { SessionRecap } from "./CampaignJournal";
import ChatGptModelPicker from "./ChatGptModelPicker";
import SuppliesPanel from "./SuppliesPanel";
import AttackReactionPanel from "./AttackReactionPanel";
import MessageCantripPanel from "./MessageCantripPanel";
import PromptDialog, { useConfirmation } from "./PromptDialog";
import CombatRulingPanel from "./CombatRulingPanel";
import CombatVulnerabilities from "./CombatVulnerabilities";
import CharacterCreator from "./CharacterCreator";
import CharacterEditor from "./CharacterEditor";
import CharacterSheet from "./CharacterSheet";
import CombatActionsPanel, { type CombatTargetPreview } from "./CombatActionsPanel";
import { canReact, canReleaseReadiedSpell, readiedAction } from "@dnd/rules-engine";
import CombatPartyStatus from "./CombatPartyStatus";
import CombatTracker from "./CombatTracker";
import Composer from "./Composer";
import DecisionPrompt, { DecisionOptions, DepartureIcon } from "./DecisionPrompt";
import DecisionCountdown, { useDecisionCountdown } from "./DecisionCountdown";
import DiceRollOverlay from "./DiceRollOverlay";
import DieIcon from "./DieIcon";
import DivineSmiteControls from "./DivineSmiteControls";
import StunningStrikeControl from "./StunningStrikeControl";
import EncounterLayoutPanel from "./EncounterLayoutPanel";
import EncounterAftermath, { latestEncounterAftermath } from "./EncounterAftermath";
import FieldMark from "./FieldMark";
import LevelUpChoicePanel from "./LevelUpChoicePanel";
import ExpertisePanel from "./ExpertisePanel";
import MartialTrainingPanel from "./MartialTrainingPanel";
import { hasMartialChoices, canChooseLifeDomain, hasBookOfAncientSecrets, lifeDivineStrikeDice } from "@dnd/rules-engine";
import LifeDomainChoice from "./LifeDomainChoice";
import LevelUpPanel from "./LevelUpPanel";
import PartyPanel from "./PartyPanel";
import { GrantWrittenSpell } from "./FoundSpells";
import { GrantPactRelic } from "./WarlockChoices";
import PreparedSpellsPanel from "./PreparedSpellsPanel";
import RecoveryPanel from "./RecoveryPanel";
import RequestCombatSave from "./RequestCombatSave";
import { isOpenHand, kiRemaining, openHandPushes } from "@dnd/rules-engine";
import type { OpenHandTechnique } from "@dnd/shared";
import ConfirmFall from "./ConfirmFall";
import RollResults from "./RollResults";
import SeatManager from "./SeatManager";
import SpellPreparationPanel from "./SpellPreparationPanel";
import StartCombatPanel from "./StartCombatPanel";
import StoryHistory from "./StoryHistory";
import PartyLoot from "./PartyLoot";
import StoryStream, { type DraftTurn, type StoryPlayback, type TimedClip } from "./StoryStream";
import StreamStory from "./StreamStory";
import { SceneCard, StoryDetails } from "./StoryDetails";
import { AdventureBook, PartyStrip } from "./AdventureBook";
import PlayerTutorial from "./PlayerTutorial";
import { JournalMark, LoadingTip, StageCue, useStreamControls } from "./TablePresentation";
import { useTableEffects } from "./TableEffects";
import "./table-presentation.css";

interface Props {
  session: StoredSession;
  onLeave: () => void;
}

type PlayerRoll = { id: string; characterName: string; dice: DiceResult[] };
const tableTabs = ["Story", "History", "Character", "Journal", "Host", "Settings"] as const;
const narratorVoiceKey = "lorekeeper.narratorVoice";
const readAloudKey = "lorekeeper.readAloud";
const showPlayerNamesKey = "lorekeeper.showPlayerNames";

function loadReadAloud(): boolean {
  if (!narrationSupported()) return false;
  try {
    return localStorage.getItem(readAloudKey) !== "off";
  } catch {
    return true;
  }
}

function loadNarratorVoice(): NarratorVoice {
  try {
    const saved = localStorage.getItem(narratorVoiceKey);
    if (isNarratorVoice(saved)) return saved;
  } catch {
    // The default works when storage is unavailable.
  }
  return defaultNarratorVoice;
}

function narrationSources(message: ChatMessage) {
  return (message.narration ?? []).map((_, part) => ({ messageId: message.id, part }));
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function upsertTool(tools: ToolEvent[], name: string, result: unknown): ToolEvent[] {
  const copy = [...tools];
  for (let index = copy.length - 1; index >= 0; index -= 1) {
    if (copy[index].name === name && copy[index].result == null) {
      copy[index] = { ...copy[index], result };
      return copy;
    }
  }
  copy.push({ name, input: null, result });
  return copy;
}

export default function TableView({ session, onLeave }: Props) {
  const [{ state, connection, lootVersion, loadError }, dispatchTable] = useReducer(reconcileLiveTable, initialLiveTable);
  const [technique, setTechnique] = useState<{ id: string; choice: OpenHandTechnique }>();
  const [palmHit, setPalmHit] = useState<string>();
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<DraftTurn | null>(null);
  const [sending, setSending] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lastRoll, setRoll] = useState<{ id: string; dice: DiceResult[]; outcome: string[]; phase: "rolling" | "settled" | "complete"; inCombat: boolean } | null>(null);
  const [recapPreview, setRecapPreview] = useState<Awaited<ReturnType<typeof api.previewSessionRecap>> | null>(null);
  const [dismissedRecap, setDismissedRecap] = useState("");
  const [dismissedAftermath, setDismissedAftermath] = useState("");
  const settleRoll = useCallback((id: string) => setRoll((current) =>
    current?.id === id && current.phase === "rolling" ? { ...current, phase: "settled" } : current), []);
  const dismissRoll = useCallback((id: string) => setRoll((current) =>
    current?.id === id ? { ...current, phase: "complete" } : current), []);
  const [playerRolls, setPlayerRolls] = useState<{ pending: PlayerRoll[]; latest?: PlayerRoll }>({ pending: [] });
  const dismissPlayerRoll = useCallback((id: string) => setPlayerRolls((current) => {
    const [latest, ...pending] = current.pending;
    return latest?.id === id ? { latest, pending } : current;
  }), []);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<(typeof tableTabs)[number]>("Story");
  const [showScene, setShowScene] = useState(false);
  const confirmation = useConfirmation();
  const [promptPreference, setPromptPreference] = useState<{ key: string; open: boolean } | null>(null);
  const [targetPreview, setTargetPreview] = useState<CombatTargetPreview | null>(null);
  const [turnPlan, setTurnPlan] = useState<{ key: string; open: boolean } | null>(null);
  const combatViewKey = "lorekeeper.combatView";
  const [combatView, setCombatView] = useState(() => {
    try { return localStorage.getItem(combatViewKey); } catch { return null; }
  });
  const [actionShortcut, setActionShortcut] = useState<{ key: string; action: string } | null>(null);
  const [transcriptDrawer, setTranscriptDrawer] = useState<{
    view: "live" | "archive";
    context: string;
  } | null>(null);
  const [readAloud, setReadAloud] = useState(loadReadAloud);
  const [syncReading, setSyncReading] = useState(() => {
    try { return localStorage.getItem("lorekeeper.syncReading") !== "off"; } catch { return true; }
  });
  const [playerNameMode, setPlayerNameMode] = useState(() => {
    try {
      const mode=localStorage.getItem(showPlayerNamesKey);
      return mode==="on" || mode==="off" ? mode : "transcript";
    } catch {
      return "transcript";
    }
  });
  const showPlayerNames=playerNameMode==="on";
  const [waitingForAudio, setWaitingForAudio] = useState(false);
  const [narrationError, setNarrationError] = useState<string | null>(null);
  const [preparingNarration, setPreparingNarration] = useState(false);
  const [speaking, setSpeaking] = useState<TimedClip | null>(null);
  useTableEffects(Boolean(speaking && speaking.rate !== 0));
  const [speed, setSpeed] = useState(1);
  const [tv, setTv] = useState(false);
  const [reading, setReading] = useState(false);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) { setReading(false); setTv(false); }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const [queuedNarration, setQueuedNarration] = useState(new Set<string>());
  const [narratorVoice, setNarratorVoice] = useState(loadNarratorVoice);
  const [sample, setSample] = useState<NarratorSample>("Dialogue");
  const [previewing, setPreviewing] = useState(false);
  const [supertonic, setSupertonic] = useState(false);
  const [changingNarrationSettings, setChangingNarrationSettings] = useState(false);
  const [changingStreamMode, setChangingStreamMode] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [copied, setCopied] = useState<"code" | "link" | "seat" | null>(null);
  const [inviteNetwork, setInviteNetwork] =
    useState<Awaited<ReturnType<typeof api.inviteAddresses>> | null>();
  const [inviteOrigin, setInviteOrigin] = useState("");
  const [seatCode, setSeatCode] = useState<string | null>(
    session.seatCode ?? null,
  );
  const [editingCharacterId, setEditingCharacterId] = useState<string | null>(
    null,
  );

  const readAloudRef = useRef(readAloud);
  const sharedAudioRef = useRef(false);
  const narratorVoiceRef = useRef(narratorVoice);
  useEffect(() => {
    void api.health().then(info => {
      setSupertonic(!!info.supertonic);
      if (!info.supertonic && narratorVoiceRef.current.startsWith("st_")) {
        narratorVoiceRef.current = defaultNarratorVoice;
        setNarratorVoice(defaultNarratorVoice);
      }
    }).catch(() => {});
  }, []);
  const spokenRef = useRef<Set<string>>(new Set());
  const storyRunRef = useRef<number>();
  const sessionRef = useRef(session);
  const submittedAt = useRef<number | undefined>(undefined);
  const pendingDecision = useRef<{ start: number; id?: string } | undefined>(undefined);
  const startStory = () => {
    submittedAt.current = performance.now();
    pendingDecision.current = { start: submittedAt.current, id: state?.play.session.decision?.id };
    for (const key of ["submission","first-text","first-audio","audio-ready","turn","decision",
      "audio-headers","audio-buffer","queueMs","modelMs","synthesisMs"])
      performance.clearMeasures(`story:${key}`);
  };
  useEffect(() => {
    const pending = pendingDecision.current;
    const decision = state?.play.session.decision;
    if (!pending || !decision || pending.id === decision.id || state?.turn.mode === "resolving") return;
    const frame = requestAnimationFrame(() => {
      performance.measure("story:decision", { start: pending.start });
      pendingDecision.current = undefined;
    });
    return () => cancelAnimationFrame(frame);
  }, [state?.play.session.decision?.id, state?.turn.mode]);
  const storyLayoutRef = useRef<HTMLElement>(null);
  const encounterRef = useRef<HTMLElement>(null);
  const encounterReturn = useRef<{ button: HTMLButtonElement; scrollTop: number } | null>(null);
  const viewEncounter = (button: HTMLButtonElement) => {
    encounterReturn.current = { button, scrollTop: storyLayoutRef.current?.scrollTop ?? 0 };
    encounterRef.current?.focus({ preventScroll: true });
    encounterRef.current?.scrollIntoView({ block: "start" });
  };
  const returnFromEncounter = (confirm = false) => {
    const origin = encounterReturn.current;
    encounterReturn.current = null;
    storyLayoutRef.current?.scrollTo({ top: origin?.scrollTop ?? 0 });
    const button = origin?.button;
    if (confirm) {
      window.requestAnimationFrame(() => {
        const action = storyLayoutRef.current?.querySelector<HTMLButtonElement>(".combat-submit .primary-button:not(:disabled)");
        (action ?? button)?.focus({ preventScroll: true });
      });
    } else if (button?.isConnected && button.getClientRects().length) button.focus({ preventScroll: true });
    else storyLayoutRef.current?.querySelector<HTMLElement>(".story-column")?.focus({ preventScroll: true });
  };
  const previousSession = useRef<{ status: TableState["play"]["session"]["status"]; number: number } | null>(null);
  const sessionStatus = state?.play.session.status;
  const sessionNumber = state?.play.session.number;
  const encounterActive = Boolean(state?.combat?.active);
  // The final action response can arrive after the live combat-ended event.
  const roll = lastRoll?.inCombat === encounterActive ? lastRoll : null;
  const sharedAudio = state?.me.role === "player" &&
    Boolean(state.play.session.dmOnlyNarration || state.play.session.streamMode);
  const secondsLeft = useDecisionCountdown(state?.play.session.decision?.timer);
  const lobbySecondsLeft = useDecisionCountdown(state?.lobby.countdown ?? undefined);

  useEffect(() => {
    setRoll(null);
    setPlayerRolls({ pending: [] });
    if (!encounterActive) {
      setTurnPlan(null);
      setActionShortcut(null);
    }
  }, [encounterActive]);

  useEffect(() => {
    if (readAloud && !sharedAudio && (sessionStatus === "lobby" || sessionStatus === "active")) {
      void api.prefetchNarration(session.token, narratorVoice, { opening: true }).catch(() => {});
    }
  }, [narratorVoice, readAloud, session.token, sessionStatus, sharedAudio, state?.play.session.decision?.id]);

  useEffect(() => {
    if (!readAloud || sharedAudio) return;
    // Browser autoplay rules can require a click or keypress before audio can start.
    const stopListening = () => {
      window.removeEventListener("click", unlock, true);
      window.removeEventListener("keydown", unlock, true);
    };
    function unlock() {
      void prepareNarration().then(stopListening, () => {});
    }
    window.addEventListener("click", unlock, true);
    window.addEventListener("keydown", unlock, true);
    if (navigator.userActivation?.hasBeenActive) unlock();
    return stopListening;
  }, [readAloud, sharedAudio, waitingForAudio]);

  useEffect(() => {
    if (!sessionStatus || sessionNumber === undefined) return;
    const before = previousSession.current;
    previousSession.current = { status: sessionStatus, number: sessionNumber };
    if (sessionStatus === "lobby" && before?.status !== "lobby") setTab("Story");
    if (sessionStatus !== "active") {
      setSessionNotice(null);
    } else if (before && (before.status !== "active" || before.number < sessionNumber)) {
      setSessionNotice(before.status === "lobby" ? "The session has started." : `Session ${sessionNumber} has resumed.`);
    }
  }, [sessionStatus, sessionNumber]);

  const onNarrationError = useCallback((message: string) => {
    readAloudRef.current = false;
    setReadAloud(false);
    setNarrationError(message);
  }, []);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    if (session.role !== "dm") return;
    let active = true;
    void api.inviteAddresses(session.token).then(
      (network) => { if (active) setInviteNetwork(network); },
      () => { if (active) setInviteNetwork(null); },
    );
    return () => { active = false; };
  }, [session.role, session.token]);

  useEffect(() => {
    let narratesForTable = false;
    let pendingSharedMessage:string|undefined;
    let draftPlayback: {
      messageId: string;
      supplySavedParts: (parts: NarrationSource[]) => void;
      settled: boolean;
      acknowledge?: () => void;
    } | undefined;

    const syncSharedAudio = (enabled: boolean | undefined, role: StoredSession["role"]) => {
      const shared = Boolean(enabled) && role === "player";
      if (shared && !sharedAudioRef.current) {
        stopNarration();
        setNarrationError(null);
      } else if (!shared && sharedAudioRef.current) {
        setSpeaking(null);
      }
      sharedAudioRef.current = shared;
      narratesForTable = Boolean(enabled) && role === "dm";
    };
    const discardDraft = () => {
      draftPlayback?.supplySavedParts([]);
      draftPlayback = undefined;
    };
    const acknowledgeNarration = (messageId: string) => {
      if (pendingSharedMessage===messageId) pendingSharedMessage=undefined;
      void api.finishNarration(session.token, messageId).catch(() => {});
    };
    // The server may release a turn on timeout or on another host tab's
    // acknowledgement. Never play that expired queue on a later click.
    const syncNarrationTurn = ({ narrationMessageId: id, mode }: TableState["turn"]) => {
      if (pendingSharedMessage && pendingSharedMessage!==id) {
        discardDraft();
        stopNarration();
      }
      pendingSharedMessage=narratesForTable ? id : undefined;
      // A reconnect snapshot can be the first news that the passage ended.
      if (sharedAudioRef.current && (id || mode !== "resolving")) {
        setSpeaking((previous) => previous?.messageId === id ? previous : null);
      }
      if (mode !== "resolving") {
        discardDraft();
        setDraft(null);
      }
    };
    let resolvingSince: number | undefined;
    let firstText = false;
    let firstAudio = false;
    let audioStart: number | undefined;
    const markStory = (name: string) => {
      if (resolvingSince === undefined) return;
      performance.clearMeasures(name);
      performance.measure(name, { start: resolvingSince });
    };
    let sharedUpdates = Promise.resolve();
    setNarrationTempo(1, false);
    const showClip = (source: NarrationSource, durationMs: number, elapsedMs: () => number, rate: number, offsetMs: number, metrics?:import("../api").PlaybackMetrics) => {
      if (!("messageId" in source)) return;
      if (!firstAudio && audioStart !== undefined) {
        performance.clearMeasures("story:first-audio");
        performance.measure("story:first-audio", { start: audioStart });
        firstAudio = true;
      }
      const clip: NarrationClip = { ...source, durationMs, rate, offsetMs };
      setSpeaking({ ...clip, elapsedMs });
      if (narratesForTable) {
        // A quick pause and resume must reach the server in the order heard.
        sharedUpdates = sharedUpdates.then(() => api.shareNarrationClip(session.token, {
          ...clip, offsetMs: elapsedMs(), metrics,
        })).catch(() => {});
      }
    };
    const completePresentation = (messageId: string) => {
      setSpeaking((previous) => previous?.messageId === messageId ? null : previous);
      setQueuedNarration((previous) => {
        if (!previous.has(messageId)) return previous;
        const next = new Set(previous);
        next.delete(messageId);
        return next;
      });
    };

    const syncStoredSession = (snapshot: TableState) => {
      const current = sessionRef.current;
      if (
        current.campaignName === snapshot.campaign.name &&
        current.joinCode === snapshot.campaign.joinCode &&
        current.playerName === snapshot.me.name &&
        current.playerId === snapshot.me.id &&
        current.role === snapshot.me.role
      ) {
        return;
      }
      const updated: StoredSession = {
        ...current,
        campaignName: snapshot.campaign.name,
        joinCode: snapshot.campaign.joinCode,
        playerName: snapshot.me.name,
        playerId: snapshot.me.id,
        role: snapshot.me.role,
        updatedAt: new Date().toISOString(),
      };
      sessionRef.current = updated;
      saveSession(updated);
    };

    const handle = (event: TableEvent) => {
      switch (event.type) {
        case "snapshot": {
          syncSharedAudio(event.state.play.session.dmOnlyNarration || event.state.play.session.streamMode, event.state.me.role);
          syncNarrationTurn(event.state.turn);
          const storyRun = event.state.play.session.storyRun ?? 1;
          if (storyRunRef.current !== undefined && storyRun !== storyRunRef.current) {
            discardDraft();
            stopNarration();
            spokenRef.current.clear();
            setSpeaking(null);
            setQueuedNarration(new Set());
            setDraft(null);
            setPlayerRolls({ pending: [] });
            setReading(false);
            setShowScene(false);
            setRoll(null);
          }
          storyRunRef.current = storyRun;
          syncStoredSession(event.state);
          break;
        }
        case "narration-draft": {
          setDraft((previous) => {
            const narration = previous?.messageId === event.messageId ? [...(previous.narration ?? [])] : [];
            narration[event.part] = event.text;
            return { text: "", tools: [], ...previous, messageId: event.messageId, narration, storyNames: event.storyNames };
          });
          if (readAloudRef.current && !sharedAudioRef.current) {
            const source = { messageId: event.messageId, part: event.part };
            if (narratesForTable && event.part === 0) {
              let supplySavedParts!: (parts: NarrationSource[]) => void;
              const continuation = new Promise<NarrationSource[]>((resolve) => { supplySavedParts = resolve; });
              const playback: NonNullable<typeof draftPlayback> = {
                messageId: event.messageId, supplySavedParts, settled: false,
              };
              draftPlayback = playback;
              playNarration(session.token, narratorVoiceRef.current, [source], {
                queue: true, continuation, onPreparing: setPreparingNarration,
                onWaitingForAudio: setWaitingForAudio, onError: onNarrationError, onPart: showClip,
                onSettled: () => {
                  playback.settled = true;
                  completePresentation(event.messageId);
                  playback.acknowledge?.();
                },
              });
            } else {
              void api.prefetchNarration(session.token, narratorVoiceRef.current, source).catch(() => {});
            }
          }
          break;
        }
        case "narration-clip": {
          if (!sharedAudioRef.current) break;
          const startedAt = performance.now();
          const offset = (event.clip.offsetMs ?? 0) + (event.elapsedMs ?? 0);
          setSpeaking((previous) => previous?.messageId === event.clip.messageId && previous.part > event.clip.part
            ? previous : { ...event.clip, elapsedMs: () => offset + (performance.now() - startedAt) * (event.clip.rate ?? 1) });
          break;
        }
        case "scene-image": {
          if (event.draft) {
            setDraft((previous) => ({
              text: "", tools: [], ...previous, messageId: event.messageId, hasSceneImage: true,
            }));
          }
          break;
        }
        case "message": {
          if (event.message.role === "assistant") {
            if (!firstText && event.message.narration?.length && !event.message.privateTo) {
              markStory("story:first-text");
              firstText = true;
            }
            if (!event.updated) setDraft(null);
            const messageId = event.message.id;
            const acknowledge = narratesForTable ? () => acknowledgeNarration(messageId) : undefined;
            const playback = draftPlayback?.messageId === messageId ? draftPlayback : undefined;
            if (playback) draftPlayback = undefined;
            if (
              event.message.narration?.length &&
              (!event.message.privateTo || (event.message.sharedScene && narratesForTable)) &&
              readAloudRef.current &&
              !sharedAudioRef.current &&
              !spokenRef.current.has(messageId)
            ) {
              spokenRef.current.add(messageId);
              setQueuedNarration((previous) => new Set([...previous, messageId]));
              const sources = narrationSources(event.message);
              if (playback && !playback.settled) {
                playback.acknowledge = acknowledge;
                playback.supplySavedParts(sources);
              } else {
                playback?.supplySavedParts([]);
                playNarration(session.token, narratorVoiceRef.current, sources, {
                  queue: true, onPreparing: setPreparingNarration, onWaitingForAudio: setWaitingForAudio,
                  onError: onNarrationError, onPart: showClip, onSettled: () => {
                    completePresentation(messageId);
                    acknowledge?.();
                  },
                });
              }
            } else if (playback || event.message.narration?.length) {
              playback?.supplySavedParts([]);
              if (!spokenRef.current.has(messageId)) acknowledge?.();
            }
          }
          break;
        }
        case "player-roll": {
          const dice = event.toolEvents.flatMap(toolDice).filter(({ faces }) => faces.length > 0);
          if (dice.length) {
            const next = { id: event.messageId, characterName: event.characterName, dice };
            setPlayerRolls((current) => ({ ...current, pending: [...current.pending, next] }));
          }
          break;
        }
        case "turn": {
          syncNarrationTurn(event.turn);
          if (event.turn.mode === "resolving") {
            if (resolvingSince === undefined) {
              resolvingSince = performance.now();
              audioStart = resolvingSince;
              if (readAloudRef.current && !sharedAudioRef.current) {
                void api.prefetchNarration(session.token, narratorVoiceRef.current, { warm: true })
                  .catch(() => {});
              }
              if (submittedAt.current !== undefined) {
                performance.measure("story:submission", { start: submittedAt.current, end: resolvingSince });
                submittedAt.current = undefined;
              }
              firstAudio = firstText = false;
            }
          } else {
            markStory("story:turn");
            resolvingSince = undefined;
          }
          break;
        }
        case "campaign-play": {
          syncSharedAudio(event.play.session.dmOnlyNarration || event.play.session.streamMode, sessionRef.current.role);
          break;
        }
        case "text": {
          if (!firstText && event.value.trim()) {
            markStory("story:first-text");
            firstText = true;
          }
          setDraft((previous) => ({
            ...previous,
            text: (previous?.text ?? "") + event.value,
            publicTable: event.publicTable === true && (!previous?.text || previous.publicTable === true),
            tools: previous?.tools ?? [],
          }));
          break;
        }
        case "tool-call": {
          setDraft((previous) => ({
            ...previous,
            text: previous?.text ?? "",
            tools: [
              ...(previous?.tools ?? []),
              { name: event.name, input: event.input, result: null },
            ],
          }));
          break;
        }
        case "tool-result": {
          setDraft((previous) => ({
            ...previous,
            text: previous?.text ?? "",
            tools: upsertTool(previous?.tools ?? [], event.name, event.result),
          }));
          break;
        }
        case "error": {
          discardDraft();
          setError(event.message);
          setDraft(null);
          break;
        }
        default:
          break;
      }
    };

    const disconnect = connectLiveTable(session.token, dispatchTable, {
      onEvent: handle,
      onSeat(fresh) {
        setSeatCode(fresh || null);
        if (fresh && fresh !== sessionRef.current.seatCode) {
          const updated: StoredSession = {
            ...sessionRef.current,
            seatCode: fresh,
            updatedAt: new Date().toISOString(),
          };
          sessionRef.current = updated;
          saveSession(updated);
        }
      },
      onDisconnect() {
        if (draftPlayback) {
          discardDraft();
          stopNarration();
          setDraft(null);
        }
      },
    });

    return () => {
      disconnect();
      discardDraft();
      stopNarration();
    };
  }, [session.token, onNarrationError]);

  const copy = async (value: string, kind: "code" | "link" | "seat") => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(kind);
      window.setTimeout(() => setCopied(null), 1600);
    } catch {
      // Plain HTTP on a LAN does not generally have access to the clipboard API.
      if (kind === "link") window.prompt("Copy this player link:", value);
    }
  };

  const characters = state?.characters;
  const storyCombat = state?.combat;
  useStreamControls(Boolean(state?.me.role === "dm" && state.play.session.streamMode));
  const storyNames = state?.play.progress.storyNames;
  const transcriptPlayers=playerNameMode==="off" ? undefined : state?.players;
  const highlights = useMemo(() => createStoryHighlights(characters ?? [], storyCombat ?? null, storyNames,transcriptPlayers),
    [characters, storyCombat, storyNames,transcriptPlayers]);

  if (!state) {
    return (
      <div className="page loading-page">
        <header className="topbar">
          <Brand compact />
          <div className="topbar-actions">
            <ThemeSelect />
            <button type="button" className="ghost-button" onClick={onLeave}>
              ← Leave
            </button>
          </div>
        </header>
        <main className="loading-main">
          <span className="loading-sigil">20</span>
          <h1>Opening the table…</h1>
          {loadError ? (
            <>
              <p className="form-error">{loadError}</p>
              <p className="muted small">
                The server may still be starting. If this persists, leave and join
                again.
              </p>
            </>
          ) : (
            <><p className="muted small">Connecting to the campaign feed.</p><LoadingTip /></>
          )}
          <div className="loading-actions">
            <button
              type="button"
              className="ghost-button"
              onClick={() => window.location.reload()}
            >
              Retry
            </button>
            <button type="button" className="ghost-button" onClick={onLeave}>
              Back to the lobby
            </button>
            {loadError && (
              <button
                type="button"
                className="ghost-button danger"
                onClick={() => {
                  removeSession(session.token);
                  onLeave();
                }}
              >
                Forget this table
              </button>
            )}
          </div>
        </main>
      </div>
    );
  }

  const isDm = state.me.role === "dm";
  const combat = state.combat?.active ? state.combat : null;
  const readiedActors = combat?.combatants.flatMap((actor) => {
    const ready = readiedAction(actor);
    return ready && !actor.withdrawn ? [{ actor, ready }] : [];
  }) ?? [];
  const current = combat && currentCombatant(combat);
  const waitingForInitiative = combat?.combatants.filter(({ awaitingInitiative }) => awaitingInitiative) ?? [];
  const initiativePending = waitingForInitiative.length > 0;
  const myCharacter =
    state.characters.find((character) => character.id === state.me.characterId) ??
    state.characters.find((character) => character.playerId === state.me.id) ??
    null;
  const myCombatant = combat?.combatants.find(({ id }) => id === myCharacter?.id);
  const travelChoices = pendingCombatTravel(combat);
  const travelPending = travelChoices.length > 0;
  const myTravel = combat?.travel?.find(({ characterId }) => characterId === myCharacter?.id);
  const canChooseTravel = myTravel && travelChoices.includes(myTravel);
  const pendingReaction = pendingCombatReaction(combat);
  const pendingAttack = combat?.turn?.pendingAttack;
  const proposal = combat?.turn?.proposal;
  const reactionTarget = state.characters.find(({ id }) => id === pendingReaction?.targetId);
  const reactingCombatant = combat?.combatants.find(({ id }) => id === reactionTarget?.id);
  const resistanceAvailable = Boolean(combat && pendingReaction?.kind === "save" &&
    rollCantripSource(combat, pendingReaction.targetId, "resistance"));
  const ownsReaction = reactionTarget?.playerId === state.me.id;
   const choosingInspiration = pendingReaction?.kind === "ray-inspiration" || pendingReaction?.kind === "check-inspiration" ||
     pendingReaction?.kind === "death-save-inspiration" || pendingReaction?.kind === "maneuver-inspiration" ||
     pendingReaction?.kind === "spell-check-inspiration";
   const reactionTitle = pendingReaction?.kind === "save" ? "Saving throw"
     : choosingInspiration ? "Spend Bardic Inspiration?"
     : pendingReaction?.kind === "cleansing-touch" ? "Cleansing Touch"
      : pendingReaction?.kind === "cutting-words" || pendingReaction?.kind === "cutting-words-area" ? "Cutting Words"
      : pendingReaction?.kind === "protection" ? "Protection"
      : pendingReaction?.kind === "empowered-spell" ? "Empowered Spell"
      : pendingReaction?.kind === "retaliation" && pendingReaction.giantKiller ? "Giant Killer"
     : pendingReaction?.kind === "counterspell" ? "Counterspell"
     : pendingReaction?.kind === "ready-attack" && pendingReaction.hit ? "Readied attack hits"
    : pendingReaction?.kind === "opportunity" ? (pendingReaction.hit ? "Opportunity attack hits" : "Opportunity attack") : "Your reaction";
  const editingCharacter = editingCharacterId
    ? (state.characters.find(
        (character) => character.id === editingCharacterId,
      ) ?? null)
    : null;
  const isMyTurn =
    !isDm && !travelPending && state.turn.activePlayerId !== null && state.turn.activePlayerId === state.me.id;
  const needsDeathSave = current?.kind === "pc" && isDying(current);
  const withdrew = combat?.combatants.some(({ id, withdrawn }) => id === myCharacter?.id && withdrawn);
  const { session: campaignSession, openingArea } = state.play;
  const playerExperience = campaignSession.playerExperience ?? DEFAULT_PLAYER_EXPERIENCE;
  const focusedCombat = combatView === "focused" || (combatView !== "full" && playerExperience === "beginner");
  const difficulty = campaignSession.difficulty ?? DEFAULT_CAMPAIGN_DIFFICULTY;
  const { heroDcModifier, monsterDamagePercent, monsterTactics } = CAMPAIGN_DIFFICULTIES[difficulty];
  const streamMode = isDm && Boolean(campaignSession.streamMode);
  const decision = campaignSession.decision;
  const rotation = decision?.rotation;
  const departure = rotation?.groups?.length===2 && rotation.groups[1].leaderIds.length===0
    ? rotation.groups[0] : undefined;
  const isWaitingToFollow = rotation?.waitingFollowerIds.includes(state.me.id);
  const pendingDecisionIds = [...(decision?.waitingPlayerIds ?? []), ...(rotation?.waitingFollowerIds ?? [])];
  const countdown = secondsLeft === null ? null :
    <DecisionCountdown seconds={secondsLeft} paused={campaignSession.status === "paused"} />;
  const decisionBlocksHost = Boolean(decision &&
    (!decision.automatic || decision.waitingPlayerIds.length !== decision.playerIds.length));
  const isMyDecision = decision?.waitingPlayerIds.includes(state.me.id);
  const answeredDecision = decision?.playerIds.includes(state.me.id) && !isMyDecision;
  const inLobby = campaignSession.status === "lobby";
  const paused = campaignSession.status !== "active";
  const tablePlayers = state.players.filter(({ role }) => role === "player");
  const characterLabel = ({ name, playerId }: { name: string; playerId?: string | null }) => {
    const owner = showPlayerNames && playerId ? tablePlayers.find(({ id }) => id === playerId) : undefined;
    return owner ? `${name} (${owner.name})` : name;
  };
  const currentLabel = current && characterLabel(current);
  const reactionTargetLabel = reactionTarget && characterLabel(reactionTarget);
  const chosenLeaderId = rotation?.ownChoice?.leaderId;
  const heroLabelForSeat = (id: string) => {
    const hero = state.characters.find(({ playerId }) => playerId === id);
    return hero ? characterLabel(hero) : tablePlayers.find((player) => player.id === id)?.name ?? "Player";
  };
  const storyAuthorLabel = transcriptPlayers ? ({ role, authorId }: ChatMessage) => {
    if (role !== "user" || !authorId) return;
    const hero = state.characters.find(({ playerId }) => playerId === authorId);
    const player=transcriptPlayers.find(p=>p.id===authorId && p.role==="player");
    if (hero && player) return hero.name===player.name ? hero.name : `${hero.name} (${player.name})`;
  } : undefined;
  const connectedPlayers = tablePlayers.filter(({ id }) => state.onlinePlayerIds.includes(id)).length;
  const resolving = state.turn.mode === "resolving";
  const narrating = Boolean(state.turn.narrationMessageId);
  const storyPlayback: StoryPlayback = {
    unlockAudio: waitingForAudio && !sharedAudio ? () => {
      void prepareNarration().catch(error=>onNarrationError(errorMessage(error)));
    } : undefined,
    part: speaking,
    queued: queuedNarration,
    sharedMessageId: sharedAudio ? state.turn.narrationMessageId : undefined,
    paceDraft: readAloud || sharedAudio,
    previewFirst: readAloud && !sharedAudio && !streamMode && !syncReading,
    resolving: resolving && !narrating,
  };
  const campaignResult = !resolving && !narrating && !queuedNarration.size && state.play.conclusion && (
    <section className="panel" role="status">
      <header className="panel-head">
        <h2>{{ completed: "Campaign complete — Success", failed: "Campaign concluded — Failed",
          partial: "Campaign concluded — Partial victory", abandoned: "Campaign concluded — Abandoned" }[state.play.conclusion]}</h2>
      </header>
      <p>{{ completed: "The party achieved the main objective.", failed: "The party’s attempt to achieve the main objective failed.",
        partial: "The party secured a lesser goal at a cost.", abandoned: "The party chose to leave the main objective behind." }[state.play.conclusion]}</p>
    </section>
  );
  const visibleTabs = tableTabs.filter((name) =>
    (isDm || name !== "Host") && (!inLobby || (name !== "History" && name !== "Journal")));
  const canAct =
    !paused && !resolving && !pendingReaction && !pendingAttack && !travelPending &&
    (isDm ? !decisionBlocksHost : Boolean(combat && isMyTurn && !current?.surprised && !needsDeathSave && !proposal));
  const inviteAddresses = inviteNetwork?.addresses ?? [];
  const selectedOrigin =
    inviteAddresses.find(({ origin }) => origin === inviteOrigin)?.origin ??
    inviteAddresses.find(({ origin }) => origin === window.location.origin)?.origin ??
    inviteAddresses[0]?.origin;
  const joinUrl = !inviteNetwork || (inviteNetwork.enabled && !selectedOrigin)
    ? null
    : `${selectedOrigin ?? window.location.origin}${window.location.pathname}#/play?code=${state.campaign.joinCode}`;

  const activePlayer = state.turn.activePlayerId
    ? state.players.find((player) => player.id === state.turn.activePlayerId) ?? null
    : null;
  const myScene = campaignSession.partyScenes?.find(({ playerIds }) => playerIds.includes(state.me.id));
  const groupStatus = myScene && myScene.location !== decision?.scene ? `Your group: ${myScene.location}` : null;
  const listHeroes = (ids: string[]) => new Intl.ListFormat("en").format(ids.map(heroLabelForSeat));
  const spotlight = (name: string) => <strong className="turn-actor">{name}</strong>;
  const initiativeNames = new Intl.ListFormat("en").format(waitingForInitiative.map(characterLabel));
  const travelerNames = new Intl.ListFormat("en").format(travelChoices.flatMap(({ characterId }) => {
    const hero = state.characters.find(({ id }) => id === characterId);
    return hero ? [characterLabel(hero)] : [];
  })) || "Separated heroes";
  const decisionStatus = decision && <>
    {!streamMode && decision.scene && `${decision.scene} · `}
    {pendingDecisionIds.length ? <>
      {rotation?.battle ? "Deciding whether to fight" : rotation?.groups ? "Choosing a group" : decision.skillCheck ? "Waiting for a roll from" : "Waiting for"}: {spotlight(listHeroes(pendingDecisionIds))}
    </> : "All responses in"}
    {groupStatus && ` · ${groupStatus}`}
  </>;
  const groupOverview = isDm && rotation?.groups && !paused && !narrating && !resolving &&
    (!streamMode || !campaignSession.partyScenes?.length) && (
      <div className="decision-groups">
        {rotation.groups.map(group=><span key={group.leaderIds[0] ?? "stay"}>
          <strong>{group.destination ?? (rotation.battle ? "Running away" : "Staying here")}</strong> · {listHeroes([...group.leaderIds,...group.memberIds]) || "No one yet"}
        </span>)}
      </div>
    );

  let turnClass = "turn-free";
  let turnKicker = "Free play";
  let turnText: ReactNode = isDm
    ? "Direct the scene, voice an NPC, or let the players drive."
    : "Describe what you do. The Dungeon Master will call for rolls when it matters.";

  if (paused) {
    turnClass = "turn-wait";
    turnKicker = "Session paused";
    turnText = isDm
      ? `${connectedPlayers} of ${tablePlayers.length} joined players connected. Resume when everyone you’re expecting is here.`
      : "The host will resume when the table is ready.";
  } else if (!combat && resolving && campaignSession.preparation) {
    turnClass="turn-your";
    turnKicker="You’re next";
    turnText=`Prepare your action at ${campaignSession.preparation.location} or wait for the narration.`;
  } else if (narrating) {
    turnClass = "turn-resolving";
    turnKicker = "Narration";
    turnText = "The next prompt will appear after the DM’s narration.";
  } else if (initiativePending && !resolving) {
    turnClass = myCombatant?.awaitingInitiative ? "turn-your" : "turn-wait";
    turnKicker = "Initiative";
    turnText = <>{spotlight(initiativeNames)} · {myCombatant?.awaitingInitiative ? "Roll initiative for your hero." : "Waiting for initiative."}</>;
  } else if (decision) {
    turnClass = isMyDecision || isWaitingToFollow ? "turn-your" : "turn-wait";
    turnKicker = isDm ? "Player decisions" : isMyDecision ? "Your decision"
      : isWaitingToFollow ? rotation?.battle ? "Join the fight?" : "Choose whom to follow" : answeredDecision || rotation?.ownChoice ? "Answer submitted" : "Decision pending";
    if (isWaitingToFollow) {
      turnText = <>{spotlight(listHeroes(pendingDecisionIds))} · {rotation?.battle ? "Choose whether to fight or run away." : departure ? "Choose whether to follow or stay here." : "Choose which group to join or stay here."}</>;
    } else if (isDm || isMyDecision) {
      turnText = decisionStatus;
    } else {
      const responderNames = tablePlayers.filter(({ id }) => pendingDecisionIds.includes(id))
        .map(({ id, name }) => showPlayerNames ? heroLabelForSeat(id) : name);
      const responders = new Intl.ListFormat("en").format(responderNames) || "the other players";
      const waiting = pendingDecisionIds.length
        ? <>Waiting for {spotlight(responders)} to respond. No action needed from you.</>
        : "The DM is preparing the next prompt.";
      turnText = groupStatus ? <>{waiting} · {groupStatus}</> : waiting;
    }
  } else if (resolving) {
    turnClass = "turn-resolving";
    turnKicker = "Resolving";
    turnText = "The Dungeon Master is rolling dice and narrating…";
  } else if (pendingReaction) {
    turnClass = ownsReaction ? "turn-your" : "turn-wait";
    turnKicker = ownsReaction ? reactionTitle : "Combat prompt";
    turnText = ownsReaction ? pendingReaction.kind === "save"
      ? pendingReaction.inspired ? "Choose whether to add Bardic Inspiration."
        : pendingReaction.failed ? "Choose whether to reroll your save." : "Roll your saving throw."
       : choosingInspiration ? "Choose whether to add Bardic Inspiration to this roll."
       : pendingReaction.kind === "empowered-spell" ? "Choose which damage dice to reroll, or keep the roll."
      : pendingReaction.kind === "cleansing-touch" ? "Choose whether to accept Cleansing Touch." : "Choose whether to use your reaction."
      : "Waiting for a response.";
    if (reactionTargetLabel) turnText = <>{spotlight(reactionTargetLabel)} · {turnText}</>;
  } else if (pendingAttack) {
    turnClass = isMyTurn ? "turn-your" : "turn-wait";
    turnKicker = pendingAttack.damage ? "Damage roll" : "Bardic Inspiration";
    turnText = <>{spotlight(currentLabel ?? "Attacker")} · {pendingAttack.damage
      ? isMyTurn ? "Your attack hit. Roll for damage." : "Waiting for damage."
      : isMyTurn ? "Spend or keep your die to finish the attack." : "Waiting for a choice."}</>;
  } else if (travelPending) {
    turnClass = canChooseTravel ? "turn-your" : "turn-wait";
    turnKicker = canChooseTravel ? "Your travel turn" : `Round ${combat?.round}`;
    turnText = <>{spotlight(travelerNames)} · {canChooseTravel ? "Decide whether to head back toward the party." : "Travel decision pending."}</>;
  } else if (proposal) {
    turnClass = isDm ? "turn-dm" : "turn-wait";
    turnKicker = "Waiting for host ruling";
    turnText = <>{spotlight(`${currentLabel ?? "Active hero"}’s turn`)}{isDm && " · Review the proposal."}</>;
  } else if (combat && current) {
    if (needsDeathSave) {
      turnClass = isMyTurn ? "turn-your" : "turn-wait";
      turnKicker = "Death saving throw";
      turnText = <>{spotlight(currentLabel!)} · {isMyTurn ? "Roll a death save to resolve your turn." : "Death save pending."}</>;
    } else if (isDm) {
      turnClass = "turn-dm";
      turnKicker = `Round ${combat.round}`;
      turnText = <>{spotlight(`${currentLabel}’s turn`)} · Advance when the scene is resolved.</>;
    } else if (isMyTurn) {
      turnClass = "turn-your";
      turnKicker = "Your turn";
      turnText = <>{spotlight(currentLabel!)}{tab !== "Story" && " · Open Story to take your turn."}</>;
    } else {
      turnClass = "turn-wait";
      turnKicker = withdrew ? "You retreated" : "Combat";
      turnText = spotlight(`${currentLabel}’s turn`);
    }
  }

  let placeholder = myCharacter ? `What does ${myCharacter.name} do?` : "What do you do?";
  if (paused) placeholder = inLobby ? "Waiting for the session to start." : "The session is paused.";
  else if (resolving) placeholder = "The table is resolving…";
  else if (isDm && decisionBlocksHost) placeholder = "Waiting for players to answer…";
  else if (proposal && isMyTurn) placeholder = "Your proposal is waiting for the host.";
  else if (!canAct) placeholder = "Waiting for your turn…";
  else if (isDm) placeholder = "Direct the scene, voice an NPC, or narrate a consequence…";
  else if (combat) placeholder = "Describe a different action to the host…";

  const hint = combat
    ? isDm
      ? "You can also advance the turn from the initiative panel."
      : canAct
        ? "Send an improvised action for the host to rule on."
        : proposal && isMyTurn
          ? "Ending your turn closes the pending proposal."
        : "Only the active hero acts during combat."
    : undefined;

  const send = async (content: string): Promise<boolean> => {
    setSending(true);
    setError(null);
    try {
      if (!combat) startStory();
      await api.sendAction(session.token, content, !isDm && combat ? combatTurn(combat).id : undefined);
      return true;
    } catch (caught) {
      setError(errorMessage(caught));
      return false;
    } finally {
      setSending(false);
    }
  };

  const runControl = async (action: () => Promise<unknown>, onError: (message: string) => void = setError) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (caught) {
      onError(errorMessage(caught));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const presentRoll = (message: Pick<ChatMessage, "id" | "toolEvents"> | undefined) => {
    if (!message) return;
    const dice = message.toolEvents.flatMap(toolDice).filter(({ faces }) => faces.length > 0);
    const outcome = rollOutcome(message.toolEvents);
    if (!dice.length && !outcome.length) return;
    setRoll({ id: message.id, dice, outcome, phase: dice.length ? "rolling" : "complete", inCombat: encounterActive });
  };

  const takeCombatAction = (input: CombatActionInput, onError?: (message: string) => void) => runControl(async () => {
    const { rollMessage } = await api.combatAction(session.token, input);
    presentRoll(rollMessage);
  }, onError);

  const respondToReaction = (input: CombatReactionInput) => runControl(async () => {
    const { rollMessage } = await api.combatReaction(session.token, input);
    presentRoll(rollMessage);
  });

  const restartStory = () => confirmation.ask("Restart campaign",
    (state.play.libraryAdventure ? "Restart with the latest library opening, clues and encounters. " : "") +
    "Everyone returns to the lobby at the starting level with full health. Stats, spells, and inventory reset to starting values. Older heroes without saved creation choices use class defaults. This clears loot, conditions, story history, journal progress, and combat. Names and personal notes stay. Export a backup first to undo this.",
    async () => { if (await runControl(() => api.restartStory(session.token))) setTab("Story"); });

  const combatInputDisabled = paused || resolving || busy || connection !== "live";
  const travelPanel = combat && !paused && !resolving && !initiativePending && (isDm ? Boolean(combat.travel?.length) : myTravel) && (
    <section className="panel initiative-panel" aria-label="Split-party travel">
      <header className="panel-head"><h2>{isDm ? "Separated heroes" : `Travel turn · Round ${combat.round}`}</h2></header>
      {(isDm ? combat.travel ?? [] : myTravel ? [myTravel] : []).map((entry) => {
        const hero = state.characters.find(({ id }) => id === entry.characterId);
        if (!hero) return null;
        const canChoose = travelChoices.includes(entry);
        const choose = (choice: CombatTravelInput["choice"]) => void runControl(() => api.combatTravel(session.token, {
          turnId: combatTurn(combat).id, characterId: hero.id, choice,
        }));
        const walkFeet = walkingSpeedFor(hero);
        const dashFeet = 2 * walkFeet;
        const rounds = Math.ceil(entry.remainingFeet / dashFeet);
        return <div key={hero.id}>
          <p><strong>{characterLabel(hero)}</strong> · About {entry.remainingFeet.toLocaleString()} ft to the party
            {dashFeet > 0 && ` · ${rounds} ${rounds === 1 ? "Dash" : "Dashes"} to arrive`}</p>
          {!entry.aware ? <div className="decision-actions">
            <p className="muted small">Unaware of the fight.</p>
            <button type="button" className="ghost-button" disabled={combatInputDisabled}
              onClick={() => choose("notify")}>Record warning for {hero.name}</button>
          </div> : canChoose ? <div className="decision-actions">
            {!isDm && <>
              <button type="button" className="primary-button" disabled={combatInputDisabled || hero.hp <= 0 || !walkFeet}
                onClick={() => choose("walk")}>Head back ({walkFeet} ft)</button>
              <button type="button" className="ghost-button" disabled={combatInputDisabled || hero.hp <= 0 || !dashFeet}
                onClick={() => choose("dash")}>Dash back ({dashFeet} ft)</button>
            </>}
            <button type="button" className="ghost-button" disabled={combatInputDisabled}
              onClick={() => choose("hold")}>{isDm ? `Hold for ${hero.name}` : "Hold position"}</button>
          </div> : <p className="muted small">{entry.actedRound === combat.round ? "Next travel choice opens next round." : "Travel choice opens after the combat prompt."}</p>}
        </div>;
      })}
    </section>
  );
  const pendingDamage = pendingAttack?.damage;
  const damageDice = pendingDamage && parseDice(pendingDamage.expression);
  const multiplier = pendingDamage?.critical ? 2 : 1;
  const pendingWeapon = myCharacter && pendingAttack && !pendingAttack.spell
    ? characterWeapon(myCharacter, myCombatant, Boolean(pendingAttack.monkStrike), pendingAttack.offhand, pendingAttack.thrown) : undefined;
  const meleeWeaponHit = myCharacter && pendingWeapon && !pendingWeapon.range ? myCharacter : undefined;
  const brutalDice = pendingDamage?.critical && meleeWeaponHit ? brutalCriticalDice(meleeWeaponHit) : 0;
  const damageExpression = damageDice ? `${damageDice.count * multiplier}d${damageDice.sides}${formatModifier(damageDice.modifier)}`
    : pendingDamage?.expression;
  const damageControlsDisabled = combatInputDisabled || roll?.phase === "rolling";
  const flurryTarget = combat && myCharacter && isOpenHand(myCharacter) &&
    (pendingAttack?.monkStrike === "flurry-of-blows" || pendingAttack?.monkStrike === "flurry-follow-up")
    ? combat.combatants.find(({ id }) => id === pendingAttack.targetId) : undefined;
  const openHand = flurryTarget && technique && technique.id === pendingAttack?.id ? technique.choice : undefined;
  const palmKi = meleeWeaponHit && isOpenHand(meleeWeaponHit, 17) && pendingAttack?.monkStrike
    ? kiRemaining(meleeWeaponHit) - Number(pendingAttack.monkStrike === "flurry-of-blows") : 0;
  const quiveringPalm = palmKi >= 3 && palmHit === pendingAttack?.id ? true : undefined;
  const damagePrompt = !paused && !resolving && combat && !ownsReaction && isMyTurn && pendingAttack && pendingDamage && (
    <PromptDialog key={pendingAttack.id} title={pendingDamage.critical ? "Critical hit!" : "Attack hits"} error={error}
      inline={tab === "Story"} onDismiss={dismissActionPrompt} dismissLabel="Close prompt">
      <p>Attack total <strong>{pendingAttack.attack.total}</strong> · {combat.combatants.find(({ id }) => id === pendingAttack.targetId)?.name}</p>
      <p>
        Damage: {damageExpression}{pendingDamage.sneakDice ? ` + ${pendingDamage.sneakDice * multiplier}d6 Sneak Attack` : ""}
        {brutalDice > 0 && damageDice && ` + ${brutalDice}d${damageDice.sides} Brutal Critical`}
         {pendingDamage.critical && meleeWeaponHit?.lineage?.key === "half_orc" && !pendingAttack.monkStrike && damageDice &&
          ` + 1d${damageDice.sides} Savage Attacks`}
         {meleeWeaponHit && hasImprovedDivineSmite(meleeWeaponHit) && ` + ${multiplier}d8 radiant (Improved Divine Smite)`}
         {!pendingAttack.spell && myCombatant?.concentration?.spell === "divine_favor" && ` + ${multiplier}d4 radiant (Divine Favor)`}
         {myCharacter && !pendingAttack.spell && !pendingAttack.monkStrike && !combat.turn?.lifeDivineStrikeSpent &&
           lifeDivineStrikeDice(myCharacter, pendingDamage.critical) > 0 &&
           ` + ${lifeDivineStrikeDice(myCharacter, pendingDamage.critical)}d8 radiant (Divine Strike)`}
      </p>
       {pendingWeapon?.rerollWeaponDice && <p className="small">Great Weapon Fighting rerolls each 1 or 2 on the weapon dice once.</p>}
       {palmKi >= 3 && <label>
         <input type="checkbox" checked={!!quiveringPalm} disabled={damageControlsDisabled}
           onChange={(event) => setPalmHit(event.target.checked ? pendingAttack.id : undefined)} />
         Quivering Palm (3 ki){myCombatant?.quiveringPalm && " · replaces your previous mark"}
       </label>}
       {flurryTarget && myCombatant && <label className="field">Open Hand Technique
         <select disabled={damageControlsDisabled} value={typeof openHand === "object" ? `push:${openHand.pushTo}` : openHand ?? ""}
           onChange={(event) => {
             const value = event.target.value;
             setTechnique(!value ? undefined : { id: pendingAttack.id, choice:
               value === "prone" || value === "deny-reactions" ? value : { pushTo: value.slice(5) } });
           }}>
           <option value="">No technique</option>
           <option value="prone">Knock prone (DEX save)</option>
           <option value="deny-reactions">Prevent reactions through your next turn</option>
           {openHandPushes(combat, myCombatant, flurryTarget).map(({ zoneId, feet }) =>
             <option key={zoneId} value={`push:${zoneId}`}>Push {feet} ft to {combat.layout?.zones.find((zone) => zone.id === zoneId)?.name} (STR save)</option>)}
         </select>
       </label>}
       {meleeWeaponHit && (
        <>
          <DivineSmiteControls character={meleeWeaponHit} critical={pendingDamage.critical} disabled={damageControlsDisabled}
           onSmite={(smiteSlot) => void takeCombatAction({
             kind: "roll-attack-damage", turnId: combatTurn(combat).id, id: pendingAttack.id, smiteSlot,
           })} />
           <StunningStrikeControl character={meleeWeaponHit} flurry={pendingAttack.monkStrike === "flurry-of-blows"}
             disabled={damageControlsDisabled || (!!quiveringPalm && palmKi < 4)} onStun={() => void takeCombatAction({
              kind: "roll-attack-damage", turnId: combatTurn(combat).id, id: pendingAttack.id, stunningStrike: true, openHand, quiveringPalm,
            })} />
        </>
      )}
      <button className="primary-button" type="button" disabled={damageControlsDisabled}
        onClick={() => void takeCombatAction({ kind: "roll-attack-damage", turnId: combatTurn(combat).id, id: pendingAttack.id, openHand, quiveringPalm })}>
        {damageDice && <DieIcon sides={damageDice.sides} className="roll-die-icon" />}
        Roll damage
      </button>
    </PromptDialog>
  );
  const combatDialog = !paused && !resolving && combat && !damagePrompt && (pendingReaction && reactionTarget && ownsReaction ? (
    <PromptDialog key={pendingReaction.id} title={reactionTitle} error={error}
      onDismiss={dismissActionPrompt} dismissLabel="Close prompt">
       <AttackReactionPanel key={pendingReaction.id} reaction={pendingReaction} target={reactionTarget} combatant={reactingCombatant} combat={combat} difficulty={difficulty}
        auraBonus={auraOfProtectionBonus(combat, reactingCombatant ?? null)}
        resistanceAvailable={resistanceAvailable}
         attackerName={(("attackerId" in pendingReaction) && combat?.combatants.find(({ id }) => id === pendingReaction.attackerId)?.name) ||
           currentLabel || "The monster"} isOwner disabled={combatInputDisabled}
        onRespond={(input) => void respondToReaction(input)} />
    </PromptDialog>
  ) : isMyTurn && pendingAttack && current?.inspiration ? (
    <PromptDialog key={pendingAttack.id} title="Spend Bardic Inspiration?" error={error}
      onDismiss={dismissActionPrompt} dismissLabel="Close prompt">
      <p><strong>{pendingAttack.spell ? SPELLS[pendingAttack.spell.key].name : "Attack"} roll: {pendingAttack.attack.total}.</strong> Add your d{current.inspiration.sides} before finding out whether it hits?</p>
      <div className="decision-actions">
        {[true, false].map((spend) => (
          <button key={String(spend)} className={spend ? "primary-button" : "ghost-button"} type="button"
            disabled={combatInputDisabled}
            onClick={() => void takeCombatAction({
              kind: "finish-inspired-attack", turnId: combatTurn(combat).id, id: pendingAttack.id, spend,
            })}>{spend ? "Spend inspiration" : "Keep the die"}</button>
        ))}
      </div>
    </PromptDialog>
  ) : isMyTurn && needsDeathSave && current && !pendingReaction ? (
    <PromptDialog key={combatTurn(combat).id} title="Death saving throw" error={error}
      onDismiss={dismissActionPrompt} dismissLabel="Close prompt">
      <p>{currentLabel} · {lifeLabel(lifeAtZero(current))} · d20{formatModifier(auraOfProtectionBonus(combat, current))}</p>
      <button className="primary-button" type="button" disabled={combatInputDisabled}
        onClick={() => void takeCombatAction({
          kind: "death-save", turnId: combatTurn(combat).id,
        })}>Roll death save</button>
    </PromptDialog>
  ) : null);
  const combatPrompt = Boolean(combatDialog || damagePrompt);
  const showPlayerPrompt = Boolean(isMyDecision && !combatPrompt && !paused && !resolving);
  const showDecisionPrompt = showPlayerPrompt && !decision?.skillCheck;
  const actionPrompt = combatDialog ? {
    key: `combat:${combatDialog.key}`,
    label: ownsReaction ? pendingReaction?.kind === "save" ? "Review saving throw" : "Choose a reaction"
      : pendingAttack ? "Review inspiration choice" : "Review death save",
  } : damagePrompt && tab !== "Story" ? { key: `damage:${damagePrompt.key}`, label: "Review damage roll" }
    : showPlayerPrompt && decision?.skillCheck ? { key: `check:${decision.id}`, label: "Review skill check" }
    : null;
  const showActionPrompt = Boolean(actionPrompt && connection === "live" &&
    (promptPreference?.key === actionPrompt.key ? promptPreference.open : tab === "Story"));
  const hasDecisionReceipt = Boolean(answeredDecision && decision?.ownAnswer && !combat);

  function dismissActionPrompt() {
    if (!actionPrompt) return;
    setPromptPreference({ key: actionPrompt.key, open: false });
    window.requestAnimationFrame(() => document.getElementById("table-action-shortcut")?.focus());
  }

  const jumpToStoryControl = (id: string) => {
    setTab("Story");
    window.requestAnimationFrame(() => {
      const control = document.getElementById(id);
      const heading = control?.querySelector<HTMLElement>("h2[tabindex]");
      (heading ?? control ?? document.getElementById("tab-Story"))?.focus();
    });
  };
  const hasCombatTurn = Boolean(combat && current?.id === myCharacter?.id && isMyTurn && !needsDeathSave);
  const showCombatControls = hasCombatTurn && !combatPrompt && !showPlayerPrompt &&
    !pendingReaction && !pendingAttack && !paused && !resolving && !narrating && !proposal;
  const heroIndex = combat && myCombatant ? combat.combatants.indexOf(myCombatant) : -1;
  // The draft and the live picker share a key across the handoff into this hero’s next turn.
  const heroTurnKey = combat && heroIndex >= 0
    ? `${campaignSession.storyRun}:${myCombatant?.id}:${combat.round + Number(heroIndex < combat.turnIndex)}` : "";
  const canPlanTurn = Boolean(combat && heroIndex >= 0 && heroIndex !== combat.turnIndex &&
    myCombatant && myCombatant.hp > 0 && !myCombatant.withdrawn);
  const hasTurnPlan = Boolean(heroTurnKey && turnPlan?.key === heroTurnKey);
  const showPlanToggle = canPlanTurn && !paused && !combatPrompt && !showPlayerPrompt;
  const showTurnPlan = showPlanToggle && hasTurnPlan && Boolean(turnPlan?.open);
  const concentration = myCombatant ? myCombatant.concentration?.spell
    : state.play.progress.explorationSpells?.find((effect) => effect.casterId === myCharacter?.id && effect.concentration)?.spell;
  const openPinnedAction = showCombatControls || showPlanToggle ? (action: string) => {
    setActionShortcut({ key: heroTurnKey, action });
    if (showPlanToggle) setTurnPlan({ key: heroTurnKey, open: true });
    jumpToStoryControl("player-turn-picker");
  } : undefined;
  const preparation=!combat && !paused && resolving ? campaignSession.preparation : undefined;
  const storyInFocus = !isDm && !preparation && !isWaitingToFollow && !showCombatControls && !showTurnPlan && !combatPrompt && !showPlayerPrompt && !(isMyTurn && proposal);
  const aftermath = !isDm && !combat && !paused && !decision?.skillCheck ? latestEncounterAftermath(state.messages) : undefined;
  const { areas, currentAreaId, pinnedQuestId, quests } = state.play.progress;
  const sceneLocation = myScene?.location || areas.find(({ id }) => id === currentAreaId)?.name;
  const sceneMessage = showScene && !myScene && state.messages.filter(message => !message.privateTo && message.narration?.length).at(-1);
  const pinnedLead = quests.find(({ id, status }) => id === pinnedQuestId && status === "active");
  const openPinnedLead = () => {
    setTab("Journal");
    window.requestAnimationFrame(() => {
      const heading = document.getElementById("journal-pinned-lead") ?? document.getElementById("campaign-journal-heading");
      heading?.focus();
    });
  };
  const previousRecap = campaignSession.recaps?.find(({ number }) => number === campaignSession.number - 1);
  const recapKey = `${campaignSession.storyRun}:${previousRecap?.number}`;
  const skillCheck = decision?.skillCheck;
  const skillLabel = skillCheck && (skillCheck.tool
    ? `${ABILITY_LABELS[skillCheck.ability]} (${skillCheck.tool})` : SKILL_LABELS[skillCheck.skill]);
  const transcriptContext = `${campaignSession.storyRun}:${decision?.id ?? combat?.turn?.id ?? "story"}`;
  const drawerView = transcriptDrawer?.context === transcriptContext ? transcriptDrawer.view : null;
  // Return to the latest entry when a new prompt or turn starts.
  if (transcriptDrawer && !drawerView) setTranscriptDrawer(null);
  const transcriptExpanded = !isDm && drawerView !== null;
  const archiveOpen = transcriptExpanded && drawerView === "archive";
  const playerStoryTab = !isDm && !inLobby && tab === "Story";

  const claimCharacter = (characterId: string) => {
    void runControl(() => api.claimCharacter(session.token, characterId));
  };

  const removeCharacter = (characterId: string) => {
    const character = state.characters.find(
      (candidate) => candidate.id === characterId,
    );
    if (!character) return;
    confirmation.ask("Remove character", `Remove ${character.name} from the party? This cannot be undone.`,
      () => void runControl(() => api.deleteCharacter(session.token, characterId)));
  };

  const onCharacterSaved = () => {
    setEditingCharacterId(null);
    setError(null);
  };

  const changeNarratorVoice = (voiceURI: string) => {
    if (!isNarratorVoice(voiceURI)) return;
    narratorVoiceRef.current = voiceURI;
    setNarratorVoice(voiceURI);
    setNarrationError(null);
    try {
      localStorage.setItem(narratorVoiceKey, voiceURI);
    } catch {
      // The selection still applies at this table if storage is unavailable.
    }
  };

  const latestPublic = state.messages.filter(message =>
    message.role === "assistant" && !message.privateTo && message.narration?.length).at(-1);
  const replay = (message=latestPublic) => {
    if (!message || message.privateTo || narrating || resolving || queuedNarration.size) return;
    setNarrationError(null);
    playNarration(session.token, narratorVoice, narrationSources(message), {
      onPreparing: setPreparingNarration, onWaitingForAudio: setWaitingForAudio, onError: onNarrationError,
      onPart: (source, durationMs, elapsedMs, rate) => {
        if ("messageId" in source) setSpeaking({ ...source, durationMs, elapsedMs, rate });
      },
      onSettled: () => setSpeaking(null),
    });
  };
  const toggleReadAloud = () => {
    const enabled = !readAloudRef.current;
    readAloudRef.current = enabled;
    setReadAloud(enabled);
    setNarrationError(null);
    try {
      localStorage.setItem(readAloudKey, enabled ? "on" : "off");
    } catch {
      // The selection still applies on this page when storage is unavailable.
    }
    if (!enabled) {
      stopNarration();
      return;
    }

    if (!latestPublic) {
      void prepareNarration().catch((error) => onNarrationError(errorMessage(error)));
      return;
    }
    replay();
  };

  const toggleStreamMode = async () => {
    const enabled = !streamMode;
    setChangingStreamMode(true);
    setStreamError(null);
    setError(null);
    try {
      await api.setStreamMode(session.token, enabled);
      dispatchTable({ type: "stream-mode", enabled });
      setTv(false);
      if (enabled) setTab("Story");
    } catch (caught) {
      setStreamError(errorMessage(caught));
    } finally {
      setChangingStreamMode(false);
    }
  };

  const previewNarrator = () => {
    if (previewing) return stopNarration();
    setNarrationError(null);
    setPreviewing(true);
    playNarration(session.token, narratorVoice, [{ preview: true, scene: sample }], {
      onPreparing: setPreparingNarration, onError: setNarrationError,
      onSettled: () => setPreviewing(false),
    });
  };

  const narrationStatus = narrationError ?? (waitingForAudio ? "Click or press a key to start narration."
    : preparingNarration ? "Preparing audio on the host…" : null);
  const syncControl = readAloud && !streamMode && !sharedAudio && <label className="small"><input type="checkbox" checked={syncReading}
    onChange={event => {
      const sync = event.target.checked;
      setSyncReading(sync);
      try { localStorage.setItem("lorekeeper.syncReading", sync ? "on" : "off"); } catch { /* Session only */ }
    }} /> Sync first line to speech</label>;
  const narrationControls = sharedAudio ? (
    <div className="story-narration"><p role="status">Narration plays from the DM’s screen.</p></div>
  ) : narrationSupported() && (
    <div className="story-narration">
      <button
        type="button"
        className={`ghost-button icon-toggle${readAloud ? " active" : ""}`}
        aria-label="Read aloud"
        aria-pressed={readAloud}
        title={readAloud ? "Mute narration" : "Turn on narration"}
        onClick={toggleReadAloud}
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
          <path d="M11 4 5 9H2v6h3l6 5z" />
          {readAloud ? <path d="M15 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14" />
            : <path d="m16 9 6 6m0-6-6 6" />}
        </svg>
      </button>
      {isDm && syncControl}
      {readAloud && speaking && <button type="button" className="ghost-button small-button transport"
        aria-label={speaking.rate === 0 ? "Resume narration" : "Pause narration"}
        onClick={() => setNarrationTempo(speed, speaking.rate !== 0)}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
          <path d={speaking.rate === 0 ? "M6 3v18l15-9Z" : "M5 3h5v18H5zm9 0h5v18h-5Z"} />
        </svg><span>{speaking.rate === 0 ? "Resume" : "Pause"}</span>
      </button>}
      {readAloud && latestPublic && !speaking && !narrating && !resolving && !queuedNarration.size &&
        <button type="button" className="ghost-button small-button transport" aria-label="Replay" disabled={preparingNarration} onClick={()=>replay()}>
          <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none">
            <path d="M3 11a9 9 0 1 1 2 8M3 4v7h7"/>
          </svg><span>Replay</span>
        </button>}
      {readAloud && (isDm || reading || transcriptExpanded || storyInFocus) && <label className="tempo">
        <select aria-label="Narration speed" value={speed} onChange={e => {
          const rate = Number(e.target.value);
          setSpeed(rate);
          setNarrationTempo(rate, speaking?.rate === 0);
        }}>{[.85, 1, 1.15, 1.25].map(rate => <option key={rate} value={rate}>{rate}×</option>)}</select>
      </label>}
      <p role="status">{streamMode && narrationError
        ? "Audio couldn’t play. Select the speaker to try again."
        : narrationStatus}</p>
    </div>
  );
  const messageCantrip = myCharacter && campaignSession.status === "active" && (
    <MessageCantripPanel
      token={session.token} character={myCharacter} characters={state.characters} messages={state.messages} combat={combat}
      canAct={!combat || (isMyTurn && !current?.surprised && !pendingReaction && !pendingAttack && !proposal)} disabled={combatInputDisabled}
    />
  );

  const readyPlayerIds = state.lobby.readyPlayerIds;
  const amReady = readyPlayerIds.includes(state.me.id);
  const readiness = (
    <div>
      {!streamMode && <PartyStrip state={state} waiting={[]} lobby />}
      <p role="status">
        {lobbySecondsLeft === null
          ? `${readyPlayerIds.length} of ${tablePlayers.length} players ready.`
          : "Everyone is ready."}
      </p>
      {lobbySecondsLeft !== null && (
        <p><span className="decision-countdown" role="timer">
          {lobbySecondsLeft > 0 ? `Starting in ${lobbySecondsLeft}s` : "Starting…"}
        </span></p>
      )}
    </div>
  );

  const inviteCard = (
    <section className={`panel join-panel${inLobby ? " waiting-room-card" : ""}`}>
      <header className="panel-head">
        <h2>{inLobby ? "Waiting room" : "Invite the table"}</h2>
      </header>
      {inLobby && (
        <>
          <p role="status">{connectedPlayers} of {tablePlayers.length} joined players connected.</p>
          {readiness}
        </>
      )}
      <button
        type="button"
        className="join-code"
        onClick={() => void copy(state.campaign.joinCode, "code")}
        title="Copy the join code"
      >
        {state.campaign.joinCode}
      </button>
      <p className="muted small">
        {copied === "code" ? "Code copied." : "Players enter this code at the join screen."}
      </p>
      {inviteAddresses.length > 1 && (
        <label className="field">
          <span>Player network</span>
          <select value={selectedOrigin} onChange={(event) => setInviteOrigin(event.target.value)}>
            {inviteAddresses.map(({ name, origin }) => (
              <option key={origin} value={origin}>{name} · {new URL(origin).hostname}</option>
            ))}
          </select>
        </label>
      )}
      {joinUrl && (
        <>
          <label className="field">
            <span>Player invite link</span>
            <input readOnly value={joinUrl} onFocus={(event) => event.currentTarget.select()} />
          </label>
          <button type="button" className="ghost-button" onClick={() => void copy(joinUrl, "link")}>
            {copied === "link" ? "Link copied" : "Copy player link"}
          </button>
        </>
      )}
      <p className="muted small">
        {inviteNetwork === undefined ? "Looking up player addresses…"
          : inviteNetwork === null ? "Could not look up LAN addresses. Use the player address printed on the server."
          : selectedOrigin ? "Share this link with players on the same local network."
          : inviteNetwork.enabled ? "No LAN address found. Connect the server to Wi-Fi or Ethernet and restart Lorekeeper."
          : <>For other devices, start Lorekeeper with <code>npm run start:lan</code>.</>}
      </p>
      {inLobby && (
        <button type="button" className="primary-button" disabled={busy || resolving || connection !== "live"}
          onClick={() => void runControl(() => api.setSessionStatus(session.token, "active"))}>
          {busy || resolving ? "Please wait…" : "Start session"}
        </button>
      )}
      {inLobby && <PlayerTutorial compact />}
    </section>
  );

  const playerWaitingCard = (
    <section className="panel waiting-room-card">
      <header className="panel-head">
        <h2>{myCharacter ? "Ready to play" : "Set up your character"}</h2>
      </header>
      <PlayerTutorial compact />
      <p>
        {myCharacter ? "The session starts in 10 seconds once everyone is ready. The DM can also start it at any time."
          : "Set up your character before marking yourself ready."}
      </p>
      {readiness}
      <div className="editor-actions">
        {myCharacter && (
          <button type="button" className="primary-button" disabled={busy || connection !== "live"}
            onClick={() => void runControl(() => api.setReady(session.token, !amReady))}>
            {amReady ? "Cancel ready" : "Ready"}
          </button>
        )}
        <button type="button" className={myCharacter ? "ghost-button" : "primary-button"} onClick={() => setTab("Character")}>
          {myCharacter ? "View character" : "Set up character"}
        </button>
      </div>
    </section>
  );

  const header = (
    <header className="app-header">
      <div className="header-left">
        <Brand compact />
        <div className="campaign-heading">
          <h1>{state.campaign.name}</h1>
          <p>
            {state.campaign.setting} · {state.campaign.tone}
          </p>
        </div>
      </div>
      <div className="header-actions">
        <span className={`conn conn-${connection}`}>
          <i aria-hidden="true" />
          {connection === "live"
            ? "Live"
            : connection === "connecting"
              ? "Connecting"
              : "Reconnecting"}
        </span>
        <ThemeSelect />
        {streamMode && <TypographySelect preference="streamFontSize" compact />}
        {streamMode && <button type="button" className="ghost-button" aria-pressed={tv} onClick={() => setTv(!tv)}>TV mode</button>}
        {!streamMode && !inLobby && tab === "Story" && <button type="button" className="ghost-button small-button reading-toggle"
          aria-pressed={reading} onClick={() => setReading(!reading)}>{reading ? "Exit reading" : "Read"}</button>}
        {isDm && (
          <button
            type="button"
            className="ghost-button stream-toggle"
            disabled={changingStreamMode}
            onClick={() => void toggleStreamMode()}
          >
            {streamMode ? "Exit stream mode" : "Stream mode"}
          </button>
        )}
        {!streamMode && (
          <>
            <span className="role-badge">{isDm ? "DM console" : "Player"}</span>
            <a className="ghost-button" href="#/rules" target="_blank" rel="noreferrer">Rules</a>
            <button type="button" className="ghost-button" onClick={onLeave}>Leave</button>
          </>
        )}
      </div>
    </header>
  );

  const playerRoll = playerRolls.pending[0];
  const playerRollOverlay = playerRoll && <DiceRollOverlay key={playerRoll.id} id={playerRoll.id}
    rolls={playerRoll.dice} characterName={playerRoll.characterName} onDismiss={dismissPlayerRoll} />;
  const latestPlayerRoll = playerRolls.latest;
  const localRollAnimating = roll && roll.phase !== "complete";
  const localRollOverlay = localRollAnimating && (
    <DiceRollOverlay key={roll.id} id={roll.id} rolls={roll.dice} inline={playerStoryTab} onSettled={settleRoll} onDismiss={dismissRoll} />
  );
  const localRollResult = roll && !localRollAnimating && (
    <section className="latest-roll roll-outcome" aria-label="Your latest roll">
      <p role="status">{roll.outcome.length ? roll.outcome.join(" · ")
        : roll.dice.map(({ label, total, outcome }) => `${label} · ${total}${outcome ? ` · ${outcome}` : ""}`).join(" · ")}</p>
      {roll.dice.length > 0 && <details key={roll.id}>
        <summary>Dice breakdown</summary>
        <RollResults dice={roll.dice} />
      </details>}
    </section>
  );
  const storyLog = (
    <StoryStream
      key={campaignSession.storyRun}
      messages={state.messages}
      authorLabel={storyAuthorLabel}
      replayPassage={isDm && readAloud && !resolving && !narrating && !speaking && !preparingNarration &&
        !queuedNarration.size ? replay : undefined}
      draft={draft}
      myPlayerId={state.me.id}
      visible={tab === "Story"}
      token={session.token}
      playback={storyPlayback}
      highlights={highlights}
      canIllustrate={state.sceneImagesEnabled && (isDm || transcriptExpanded)}
      pinSceneImage={isDm}
      showImages={isDm || transcriptExpanded || storyInFocus}
      latestOnly={!isDm && !transcriptExpanded}
    />
  );
  const hostCombatAttention = pendingReaction
    ? `${reactionTargetLabel ?? "A combatant"} · ${pendingReaction.kind === "save" ? "saving throw pending" : "reaction pending"}`
    : pendingAttack ? `${currentLabel ?? "The attacker"} · ${pendingAttack.damage ? "damage roll pending" : "Bardic Inspiration choice pending"}`
    : proposal ? `${currentLabel ?? "A player"} · ruling needed`
    : travelPending ? "Waiting for separated heroes to choose whether to travel."
    : current ? `${currentLabel} is acting in round ${combat?.round}.` : null;

  if (streamMode) {
    const sharedCombat = campaignSession.partyScenes?.length ? null : combat;
    const actor = activePlayer ? heroLabelForSeat(activePlayer.id)
      : sharedCombat && current && (current.kind === "pc" || !current.hiding) ? currentLabel : null;
    const remaining = pendingDecisionIds.length;
    const [heading, status] = paused ? ["Paused", "The session is paused."]
      : narrating ? ["Narration", "The next prompt will appear after narration."]
      : resolving ? ["Dungeon Master", "Resolving the scene…"]
      : initiativePending ? ["Roll initiative", spotlight(initiativeNames)]
      : decision ? [remaining ? `${remaining} left to ${decision.skillCheck ? "roll" : "decide"}` : "Decision complete", decisionStatus]
      : pendingReaction ? [pendingReaction.kind === "save" ? "Saving throw" : "Reaction", spotlight(reactionTargetLabel ?? "Targeted player")]
      : pendingAttack ? [pendingAttack.damage ? "Damage roll" : "Bardic Inspiration", spotlight(actor ?? "Attacker")]
      : travelPending ? ["Travel decision", spotlight(travelerNames)]
      : proposal ? ["Waiting for host ruling", actor ? spotlight(`${actor}’s turn`) : "Dungeon Master"]
      : actor ? [needsDeathSave ? "Death saving throw" : `Round ${combat?.round}`, spotlight(`${actor}’s turn`)]
      : ["Free play", "Follow along here and play on your own device."];
    const ending = !sharedCombat && !campaignSession.partyScenes?.length
      ? latestEncounterAftermath(state.messages.filter(message => !message.privateTo)) : undefined;
    return (
      <div className="page table-page table-page-stream" data-tv={tv || undefined}>
        <StageCue round={sharedCombat?.round} victory={ending?.outcome === "victory" ? ending.id : undefined} />
        {header}
        <main className="table-workspace">
          {!inLobby && <div className={`turn-banner ${paused ? "turn-wait" : "turn-free"}`}>
            <div className="turn-status" role="status" aria-atomic="true">
              <span className="turn-kicker">{heading}</span>
              <span className="turn-text">{status}</span>
              {groupOverview}
            </div>
            {countdown}
            {paused && (
              <button type="button" className="primary-button" disabled={busy || resolving || connection !== "live"}
                onClick={() => void runControl(() => api.setSessionStatus(session.token, "active"))}>
                Resume session
              </button>
            )}
            {combat && !paused && (
                 <button type="button" className="ghost-button" disabled={busy || resolving || travelPending || Boolean(pendingReaction || pendingAttack) || connection !== "live"}
                onClick={() => void runControl(() => api.advanceTurn(session.token))}>
                Advance turn
              </button>
            )}
          </div>}
          {travelPanel}
          {(streamError || error) && (
            <div className="banner banner-error" role="alert">
              <span>{streamError ? "Couldn’t exit Stream mode. Try again." : "That table action couldn’t be completed."}</span>
              <button type="button" aria-label="Dismiss" onClick={() => { setStreamError(null); setError(null); }}>×</button>
            </div>
          )}
          {inLobby ? inviteCard : (
            <StoryDetails key={campaignSession.storyRun} art={state.characters.map(({ id, name, ancestry, className, profile }) =>
              ({ id, name, ancestry, className, profile: { portrait: profile?.portrait } }))}>
            <StreamStory messages={campaignSession.shareSceneNarration ? state.messages.map(m=>
              m.sharedScene ? {...m,privateTo:undefined} : m) : state.messages}
               combat={sharedCombat} characterLabel={characterLabel}
               draft={draft?.publicTable ? draft : null} playback={storyPlayback}
               token={session.token} highlights={highlights} footer={campaignResult}>
              {narrationControls}
            </StreamStory></StoryDetails>
          )}
          {playerRollOverlay}
        </main>
      </div>
    );
  }

  return (
    <StoryDetails key={campaignSession.storyRun} table={state}>
    {confirmation.dialog}
    <div className={`page table-page${playerStoryTab ? " table-page-player-story" : ""}`} data-player={!isDm && !inLobby || undefined}
      data-reading={reading && tab === "Story" && !inLobby || undefined}>
      {!inLobby && <StageCue round={combat?.round} location={sceneLocation} level={myCharacter?.level} victory={aftermath?.outcome === "victory" ? aftermath.id : undefined} />}
      {reading && tab === "Story" && !inLobby && <PromptDialog title="Reading view" error={null}
        onDismiss={() => setReading(false)} dismissLabel="Exit reading">
        {narrationControls}
        <StoryStream messages={state.messages} token={session.token} playback={storyPlayback} highlights={highlights}
          myPlayerId={state.me.id} visible draft={draft} authorLabel={storyAuthorLabel} pinSceneImage />
      </PromptDialog>}
      {showScene && <SceneCard location={sceneLocation} objective={pinnedLead?.title ?? quests.find(q => q.status === "active")?.title}
        illustration={sceneMessage && sceneMessage.hasSceneImage ? { token: session.token, messageId: sceneMessage.id } : undefined}
        situation={decision?.question || turnText || turnKicker} onClose={() => setShowScene(false)} />}
      {header}

      {(streamError || error) && (
        <div className="banner banner-error" role="alert">
          <span>{streamError ?? error}</span>
          <button type="button" onClick={() => { setStreamError(null); setError(null); }} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}

      <div role="status">
        {sessionNotice && (
          <div className="banner banner-session">
            <span>{sessionNotice}{tab !== "Story" && " Open the Story tab to follow along."}</span>
            <button type="button" onClick={() => setSessionNotice(null)} aria-label="Dismiss session announcement">×</button>
          </div>
        )}
      </div>

      <main className="table-workspace">
        <div className="table-tabs" role="tablist" aria-label="Game table">
          {visibleTabs.map((name, index) => (
            <button
              key={name}
              id={`tab-${name}`}
              data-attention={name === "Story" && turnClass === "turn-your" || undefined}
              role="tab"
              type="button"
              aria-selected={name === tab}
              aria-controls={`view-${name}`}
              tabIndex={name === tab ? 0 : -1}
              onClick={() => setTab(name)}
              onKeyDown={(event) => {
                let destination: number;
                switch (event.key) {
                  case "ArrowLeft": destination = (index + visibleTabs.length - 1) % visibleTabs.length; break;
                  case "ArrowRight": destination = (index + 1) % visibleTabs.length; break;
                  case "Home": destination = 0; break;
                  case "End": destination = visibleTabs.length - 1; break;
                  default: return;
                }
                event.preventDefault();
                const next = visibleTabs[destination];
                setTab(next);
                document.getElementById(`tab-${next}`)?.focus();
              }}
            >
              {!isDm && !inLobby && name !== "Host" && <FieldMark kind={name === "Story" && combat ? "Combat" : name} />}
              {inLobby && name === "Story" ? "Waiting room" : name}
              {name === "Journal" && <JournalMark revision={state.play.progress.revision} open={tab === "Journal"} />}
            </button>
          ))}
        </div>
        {!inLobby && <div className={`turn-banner ${turnClass}`}>
          <PartyStrip state={state} waiting={pendingDecisionIds} />
          <div className="turn-status" role="status" aria-atomic="true">
            <span className="turn-kicker">{turnKicker}</span>
            {turnText && <span className="turn-text">{turnText}</span>}
            {groupOverview}
          </div>
          {(!showDecisionPrompt || tab !== "Story") && countdown}
          {isDm && paused && (
            <button
              type="button"
              className="primary-button"
              disabled={busy || resolving || connection !== "live"}
              onClick={() => void runControl(() => api.setSessionStatus(session.token, "active"))}
            >
              {busy || resolving ? "Please wait…" : "Resume session"}
            </button>
          )}
          {actionPrompt ? (
            <button id="table-action-shortcut" type="button" className="primary-button turn-shortcut" aria-haspopup="dialog"
              disabled={connection !== "live"} onClick={() => setPromptPreference({ key: actionPrompt.key, open: true })}>
              {actionPrompt.label}
            </button>
          ) : tab !== "Story" && showDecisionPrompt ? (
            <button type="button" className="primary-button turn-shortcut" onClick={() => jumpToStoryControl("decision-question")}>
              Answer the decision
            </button>
          ) : tab !== "Story" && isWaitingToFollow && !paused && !resolving ? (
            <button type="button" className="primary-button turn-shortcut" onClick={() => jumpToStoryControl("follow-question")}>
               {rotation?.battle ? "Join the fight?" : "Choose whom to follow"}
            </button>
          ) : tab !== "Story" && hasDecisionReceipt ? (
            <button type="button" className="ghost-button turn-shortcut" onClick={() => jumpToStoryControl("decision-receipt")}>
              View your submitted answer
            </button>
          ) : tab !== "Story" && showCombatControls ? (
            <button type="button" className="primary-button turn-shortcut" disabled={connection !== "live"}
              onClick={() => jumpToStoryControl("player-turn-picker")}>Review your turn</button>
          ) : combat && tab !== "Story" && (
            <button type="button" className="ghost-button" onClick={() => {
              setTab("Story");
              document.getElementById("tab-Story")?.focus();
            }}>
              View encounter
            </button>
          )}
          {combat && !initiativePending && tab === "Story" && (
            <button type="button" className="ghost-button encounter-jump"
              aria-controls="table-encounter" onClick={(event) => viewEncounter(event.currentTarget)}>
              Jump to encounter
            </button>
          )}
          {!isDm && !myCharacter && !combat && tab === "Story" && !isMyDecision && (
            <button type="button" className="ghost-button" onClick={() => setTab("Character")}>Set up character</button>
          )}
        </div>}

        {combat && initiativePending && !paused && !resolving && (
          <section className="panel initiative-panel" aria-label="Roll initiative">
            <header className="panel-head"><h2>Roll initiative</h2></header>
            <p role="status">Waiting for {new Intl.ListFormat().format(waitingForInitiative.map(characterLabel))}.</p>
            <div className="decision-actions">
              {waitingForInitiative.map((hero) => {
                const { id, playerId } = hero;
                const own = playerId === state.me.id;
                if (!own && (!isDm || !playerId || state.onlinePlayerIds.includes(playerId))) return null;
                 const fighter = combat.combatants.find(actor => actor.id === id);
                 const held = fighter?.pendingInitiative;
                 const roll = (spend?: boolean) => void runControl(async () => {
                    const { rollMessage } = await api.rollInitiative(session.token, combatTurn(combat).id, id, spend);
                    if (own) presentRoll(rollMessage);
                  });
                 if (held && own) return <div key={id} className="decision-actions">
                   <span>Initiative: {held.total}</span>
                   <button type="button" className="ghost-button" disabled={combatInputDisabled} onClick={() => roll(false)}>Keep roll</button>
                   <button type="button" className="primary-button" disabled={combatInputDisabled} onClick={() => roll(true)}>
                     Add Bardic Inspiration (d{fighter?.inspiration?.sides})
                   </button>
                 </div>;
                 return <button key={id} type="button" className="primary-button" disabled={combatInputDisabled}
                  onClick={() => roll()}>
                  <DieIcon sides={20} className="roll-die-icon" />
                   {own ? "Roll initiative" : `Roll for ${characterLabel(hero)} (offline)`}
                </button>;
              })}
              {isDm && <button type="button" className="ghost-button" disabled={combatInputDisabled}
                onClick={() => void runControl(() => api.endCombat(session.token))}>End encounter</button>}
            </div>
          </section>
        )}

        {travelPanel}
        {isDm && recapPreview && !paused && (
          <PromptDialog title="Review the session recap" error={error} onDismiss={() => !busy && setRecapPreview(null)}>
            <p className="muted small">This recap will appear in the party’s journal when you pause.</p>
            <SessionRecap recap={recapPreview} />
            <div className="recap-actions">
              <button type="button" className="ghost-button" disabled={busy} onClick={() => setRecapPreview(null)}>Keep playing</button>
              <button type="button" className="primary-button" disabled={busy || resolving || connection !== "live"} onClick={async () => {
                if (await runControl(() => api.setSessionStatus(session.token, "paused", recapPreview.reviewId))) setRecapPreview(null);
              }}>Pause and share recap</button>
            </div>
          </PromptDialog>
        )}
        {showActionPrompt && (combatDialog || (tab !== "Story" && damagePrompt))}
        {showActionPrompt && showPlayerPrompt && decision && skillCheck && (
          <PromptDialog key={decision.id} title={`${skillLabel} check`} error={error}
            onDismiss={dismissActionPrompt} dismissLabel="Close prompt">
            <div className="skill-roll-prompt">
              <p>{decision.question}</p>
              <details className="turn-guide"><summary>Why am I rolling?</summary>
                <p>There’s a chance your attempt won’t work. Roll a 20-sided die and add your {skillLabel} modifier
                  ({signed(skillCheck.modifier)}). Meeting or beating the difficulty succeeds. The narrator describes what changes next.</p>
                {Boolean(skillCheck.advantage) !== Boolean(skillCheck.disadvantage) &&
                  <p>Roll twice and keep the {skillCheck.advantage ? "higher" : "lower"} result. The table does this for you.</p>}
              </details>
               {skillCheck.pendingRoll ? <div className="skill-roll-actions">
                 <span className="skill-roll-preview">d20 {skillCheck.pendingRoll.natural} · Total {skillCheck.pendingRoll.total}</span>
                 {([false, true] as const).filter(spend => !spend || skillCheck.pendingRoll?.sides).map(spend =>
                   <button key={String(spend)} type="button" className={spend ? "primary-button" : "ghost-button"}
                     disabled={busy || connection !== "live"} onClick={() => void runControl(async () => {
                       startStory();
                       const { rollMessage } = await api.answerDecision(session.token, decision.id, { kind: "finish-skill-roll", spend });
                       presentRoll(rollMessage);
                     })}>{spend ? `Add Bardic Inspiration (d${skillCheck.pendingRoll?.sides})` : "Keep roll"}</button>)}
               </div> : <div className="skill-roll-actions">
                <span className="skill-roll-preview">
                  d20 {signed(skillCheck.modifier)}
                  {skillCheck.advantage && !skillCheck.disadvantage && " · Advantage"}
                  {skillCheck.disadvantage && !skillCheck.advantage && " · Disadvantage"}
                </span>
                <button type="button" className="primary-button" disabled={busy || connection !== "live"}
                  onClick={() => void runControl(async () => {
                    startStory();
                    const { rollMessage } = await api.answerDecision(session.token, decision.id, { kind: "roll" });
                    presentRoll(rollMessage);
                  })}>
                  {busy ? "Rolling…" : `Roll ${skillLabel}`}
                </button>
               </div>}
            </div>
          </PromptDialog>
        )}
        {playerRollOverlay ?? (!playerStoryTab && localRollOverlay)}

        {inLobby ? (
          <section id="view-Story" role="tabpanel" aria-labelledby="tab-Story" hidden={tab !== "Story"} className="table-panels">
            {isDm ? inviteCard : playerWaitingCard}
          </section>
        ) : <section id="view-Story" role="tabpanel" aria-labelledby="tab-Story" hidden={tab !== "Story"} ref={storyLayoutRef}
          className={`table-layout${combat ? " table-layout-combat" : ""}${isDm ? "" : " player-story-layout"}${transcriptExpanded ? " player-story-reading" : ""}${storyInFocus ? " player-story-following" : ""}`}>
          <div className="story-column" tabIndex={-1}>
            {!!state.play.reminder?.length && !resolving && !narrating && (!combat || isDm || transcriptExpanded) && (
              <details className="session-opening-recap" key={`reminder:${campaignSession.storyRun}`}>
                <summary>Remind me what’s happening</summary>
                {state.play.reminder.map((line) => <p key={line}>{line}</p>)}
                {decision?.question && !state.play.reminder.includes(decision.question) && <p>{decision.question}</p>}
                {!sharedAudio && narrationSupported() && <button type="button" className="ghost-button"
                  disabled={preparingNarration} onClick={() => playNarration(session.token, narratorVoice,
                    state.play.reminder!.map((_, part) => ({ reminder: true, part })),
                    { onPreparing: setPreparingNarration, onError: setNarrationError })}>Read reminder aloud</button>}
              </details>
            )}
             {isDm && <div className="dm-table-controls">
             {hostCombatAttention && (pendingReaction || pendingAttack || proposal) && (
               <header className="host-story-attention">
                 <h2 id="host-story-attention" tabIndex={-1}>Needs attention</h2>
                 <p className="small">{hostCombatAttention}</p>
               </header>
             )}
             {narrationControls}
             {campaignResult}
              {combat && readiedActors.length > 0 && (
                <section className="combat-actions" aria-label="Readied actions">
                  <strong>Readied actions</strong>
                  {readiedActors.map(({ actor, ready }) => {
                    const held = actor.concentration?.readiedTrigger ? actor.concentration : undefined;
                    const action = held ? `holds ${SPELLS[held.spell].name}` : actor.readiedMove ? "readies movement" : "readies an attack";
                    return <div key={actor.id}>
                      <p>{actor.name} {action}: {ready.trigger}</p>
                      {automaticReadyDistance(ready)
                        ? <p className="small">Automatic trigger</p> : <button type="button" className="ghost-button"
                        disabled={combatInputDisabled || Boolean(pendingReaction || pendingAttack || combat.timeStop || proposal) ||
                          !(held ? canReleaseReadiedSpell(combat, actor) : canReact(actor))}
                       onClick={() => void runControl(() => api.confirmReadyTrigger(session.token, actor.id))}>
                       Confirm trigger for {actor.name}
                      </button>}
                    </div>;
                  })}
               </section>
             )}
            {!resolving && pendingReaction && reactionTarget && isDm && !ownsReaction && (
               <AttackReactionPanel
                key={pendingReaction.id}
                reaction={pendingReaction}
                target={reactionTarget}
                combatant={reactingCombatant}
                auraBonus={auraOfProtectionBonus(combat, reactingCombatant ?? null)}
                resistanceAvailable={resistanceAvailable}
                difficulty={difficulty}
                 combat={combat ?? undefined}
                 attackerName={(("attackerId" in pendingReaction) && combat?.combatants.find(({ id }) => id === pendingReaction.attackerId)?.name) ||
                    currentLabel || "The monster"}
                isOwner={ownsReaction}
                disabled={paused || resolving || busy}
                onRespond={(input) => void runControl(() => api.combatReaction(session.token, input))}
              />
            )}
            {!resolving && isDm && pendingReaction?.kind === "gaze-consent" && !reactionTarget && (
              <section className="combat-actions" aria-label="NPC Gaze of Two Minds consent">
                <p>{combat?.combatants.find(actor => actor.id === pendingReaction.targetId)?.name ?? "The humanoid"} can consent to share their senses.</p>
                <button type="button" className="primary-button" disabled={paused || busy}
                  onClick={() => void runControl(() => api.combatReaction(session.token, { id: pendingReaction.id, response: "accept-gaze" }))}>
                  Accept for NPC
                </button>
                <button type="button" className="ghost-button" disabled={paused || busy}
                  onClick={() => void runControl(() => api.combatReaction(session.token, { id: pendingReaction.id, response: "pass" }))}>
                  Decline for NPC
                </button>
              </section>
            )}
            {!narrating && combat && isDm && pendingAttack && !pendingAttack.damage && (
              <div className="combat-actions">
                 <p>{currentLabel} rolled {pendingAttack.attack.total} and can spend Bardic Inspiration.</p>
                <button className="ghost-button" type="button" disabled={paused || resolving || busy}
                  onClick={() => void runControl(() => api.combatAction(session.token, {
                    kind: "finish-inspired-attack", turnId: combatTurn(combat).id, id: pendingAttack.id, spend: false,
                  }))}>
                  Resolve attack without spending the die
                </button>
              </div>
            )}

            {combat && current && proposal && isDm && (
              <CombatRulingPanel
                key={proposal.id}
                proposal={proposal}
                 actorName={characterLabel(current)}
                targets={combat.combatants.filter(({ hp, withdrawn }) => hp > 0 && !withdrawn)}
                   disabled={combatInputDisabled || travelPending || Boolean(pendingReaction || pendingAttack)}
                onResolve={(input) => void runControl(() => api.combatRuling(session.token, input))}
                onSuggest={state.combatRulingSuggestionsEnabled ? () => api.suggestCombatRuling(session.token, proposal.id) : undefined}
              />
            )}
              {latestPlayerRoll && (
                <details className="latest-roll">
                  <summary>{latestPlayerRoll.characterName} · Latest roll</summary>
                  <RollResults dice={latestPlayerRoll.dice} />
                </details>
              )}
              <Composer disabled={!canAct || tab !== "Story"} sending={sending} placeholder={placeholder} hint={hint} onSend={send} />
            </div>}
            {isDm ? storyLog : <>
            {!paused && !combat && !skillCheck && (storyInFocus || pinnedLead || myScene) && (sceneLocation || pinnedLead) && (
              <div className="story-scene-context" role="group" aria-label="Current scene">
                {sceneLocation && <button type="button" className="story-scene-location" title="Where are we?" onClick={() => setShowScene(true)}>
                  <FieldMark kind="place" /><span><span className="small muted">Location</span><strong>{sceneLocation}</strong></span>
                </button>}
                {pinnedLead && <button type="button" className="ghost-button story-scene-lead" onClick={openPinnedLead}>
                  <FieldMark kind="clue" /><span><span className="small">Pinned lead</span><strong>{pinnedLead.title}</strong></span>
                </button>}
              </div>
            )}
            {storyInFocus && !paused && previousRecap && dismissedRecap !== recapKey && (
              <details className="session-opening-recap" open>
                <summary>Previously on · Session {previousRecap.number}</summary>
                <SessionRecap recap={previousRecap} />
                <button type="button" className="ghost-button" onClick={() => setDismissedRecap(recapKey)}>Dismiss recap</button>
              </details>
            )}
            <div className="player-story-actions">
              <div className="player-action-controls">
                {aftermath && aftermath.id !== dismissedAftermath && (
                  <EncounterAftermath result={aftermath} question={isMyDecision ? decision?.question : undefined}
                    nextHero={!isMyDecision && pendingDecisionIds.length===1 ? heroLabelForSeat(pendingDecisionIds[0]) : undefined}
                    injured={myCharacter ? state.characters.filter(h=>samePartyScene(myCharacter,h,campaignSession.partyScenes) &&
                      h.hp*2<=h.maxHp && lifeAtZero(h)?.status!=="dead").map(h=>`${h.name} (${h.hp}/${h.maxHp} HP)`) : undefined}
                    onTreasure={() => {
                      setTab("Journal");
                      window.requestAnimationFrame(() => document.getElementById("party-treasure")?.focus());
                    }}
                    onContinue={() => {
                      setDismissedAftermath(aftermath.id);
                      window.requestAnimationFrame(() => {
                        const question = document.getElementById("decision-question");
                        (question?.getClientRects().length ? question : document.getElementById("tab-Story"))?.focus();
                      });
                    }}
                    onSupplies={myCharacter ? () => {
                      setTab("Character");
                      window.requestAnimationFrame(() => {
                        const supplies = document.querySelector<HTMLDetailsElement>("#view-Character .sheet-supplies");
                        if (supplies) {
                          supplies.open = true;
                          supplies.querySelector("summary")?.focus();
                        }
                      });
                    } : undefined}
                  />
                )}
                 {hasDecisionReceipt && decision?.ownAnswer && (
                   <section id="decision-receipt" className="decision-receipt" aria-label="Your submitted decision" role="status" tabIndex={-1}>
                    <p><strong>{decision.ownAnswer.passedByHost ? "Passed by the host" : "You chose:"}</strong>
                      {!decision.ownAnswer.passedByHost && <> {decision.ownAnswer.text}</>}
                    </p>
                    <p className="small muted">{decision.ownAnswer.private ? "Private to you and the DM. " : ""}
                      {paused ? "Your answer is saved for when the session resumes." : "Waiting for the rest of the party."}</p>
                  </section>
                )}
                {localRollOverlay}
                 {tab === "Story" && connection === "live" && damagePrompt}
                {proposal && isMyTurn && (
                  <div className="combat-actions">
                    <p>Waiting for a ruling: {proposal.content}</p>
                    <button type="button" className="ghost-button"
                      disabled={combatInputDisabled || Boolean(pendingReaction || pendingAttack)}
                      onClick={() => void runControl(() => api.combatRuling(session.token, {
                        kind: "dismiss", id: proposal.id, reason: "Player withdrew the action.",
                      }))}>Withdraw proposal</button>
                  </div>
                )}

                 {showPlanToggle && (
                   <div className="turn-plan-toggle">
                     <button type="button" className="ghost-button" aria-expanded={showTurnPlan} aria-controls="player-turn-picker"
                       onClick={() => setTurnPlan({ key: heroTurnKey, open: !showTurnPlan })}>
                       {showTurnPlan ? "Hide turn plan" : hasTurnPlan ? "Review turn plan" : "Plan your turn"}
                     </button>
                   </div>
                 )}
                 {decision && rotation?.groups && (isWaitingToFollow || rotation.ownChoice) && !combat && (
                   <section className="panel" aria-labelledby="follow-question">
                     <h2 id="follow-question" tabIndex={-1}>{rotation.battle && departure ? `Join ${listHeroes(departure.leaderIds)} in the fight?` : departure
                       ? `Follow ${listHeroes(departure.leaderIds)} to ${departure.destination}?`
                       : "Choose your group"}</h2>
                     {rotation.ownChoice ? (
                        <p role="status">{rotation.battle ? chosenLeaderId ? "You chose to fight." : "You chose to run away." : chosenLeaderId ? `You chose to follow ${heroLabelForSeat(chosenLeaderId)}.` : "You chose to stay put."}</p>
                     ) : departure ? (
                       <>
                         <p className="muted small">{rotation.battle ? "If you run away, you’ll sit out this fight and regroup here afterward." : "Following won’t use your turn. If you stay, you can leave on your own turn."}</p>
                         <div className="decision-actions">
                           <button type="button" className="primary-button" disabled={busy || paused || resolving || secondsLeft===0 || connection!=="live"}
                             onClick={()=>void runControl(()=>api.followDecision(session.token,decision.id,departure.leaderIds[0]))}>
                             {rotation.battle ? "Join the fight" : <><DepartureIcon /> Follow</>}
                           </button>
                           <button type="button" className="ghost-button" disabled={busy || paused || resolving || secondsLeft===0 || connection!=="live"}
                             onClick={()=>void runControl(()=>api.followDecision(session.token,decision.id,null))}>{rotation.battle ? "Run away" : "Stay here"}</button>
                         </div>
                       </>
                     ) : (
                       <>
                         <p>{decision.question}</p>
                         <p className="muted small">The heroes have different plans. Pick a group to go with.</p>
                         <ul className="roster">
                           {rotation.groups.map(({destination,leaderIds,memberIds}) => {
                             const id=leaderIds[0] ?? null;
                             return (
                               <li key={id ?? "stay"} className="roster-item">
                                 <span className="roster-main"><strong>{destination ?? "Staying here"}</strong> · {listHeroes([...leaderIds,...memberIds]) || "No one yet"}</span>
                                 <button type="button" className="ghost-button" disabled={busy || paused || resolving || secondsLeft === 0}
                                   onClick={() => void runControl(() => api.followDecision(session.token, decision.id, id))}>
                                   {destination ? <><DepartureIcon /> Go to {destination}</> : "Stay here"}
                                 </button>
                               </li>
                             );
                           })}
                         </ul>
                       </>
                     )}
                   </section>
                 )}
                  {combat && myCombatant && !showCombatControls && !showTurnPlan && (
                    <CombatPartyStatus combat={combat} hero={myCombatant} characterLabel={showPlayerNames ? characterLabel : undefined} />
                  )}
                  {combat && myCharacter && (hasCombatTurn || canPlanTurn || hasTurnPlan) && (
                    <div id="player-turn-picker" hidden={!showCombatControls && !showTurnPlan} tabIndex={-1}>
                     <CombatActionsPanel
                       key={heroTurnKey}
                       character={myCharacter}
                       party={state.characters}
                       combat={combat}
                       characterLabel={showPlayerNames ? characterLabel : undefined}
                        planning={!hasCombatTurn}
                        focused={focusedCombat}
                       hasPlan={hasTurnPlan}
                       shortcut={actionShortcut?.key === heroTurnKey ? actionShortcut : undefined}
                       disabled={combatInputDisabled || sending || Boolean(pendingReaction || pendingAttack)}
                      onTargetPreview={setTargetPreview}
                      onViewEncounter={viewEncounter}
                      rollResult={showCombatControls ? localRollResult : undefined}
                       onAction={takeCombatAction}
                    />
                  </div>
                )}

                {preparation && <section key={`prepare:${preparation.id}`} className="panel decision-card">
                  <p className="eyebrow">Up next · {preparation.location}</p>
                  <h2>Prepare your turn</h2>
                  <p className="preparation-notice small" role="status">More options may appear when narration ends.</p>
                  <p className="muted small">You can wait or queue an action. It’ll run if it’s still available.</p>
                  {preparation.queued && <p role="status">Queued: {preparation.queued}</p>}
                  <DecisionOptions choices={preparation.suggestions.map((text,index)=>{
                    const skill=preparation.suggestionSkills?.[index];
                    return <button key={index} type="button" className="ghost-button"
                      aria-pressed={preparation.queued===text} disabled={busy || connection!=="live"}
                      onClick={()=>void runControl(()=>api.prepareDecision(session.token,preparation.id,{kind:"suggestion",index}))}>
                      <span>{text}{skill && <small className="decision-check">{SKILL_LABELS[skill]} check required</small>}</span>
                    </button>;
                  })} />
                  {campaignSession.disruptiveActions!=="guided" && <Composer
                    disabled={connection!=="live"} sending={busy} placeholder="Describe your next action…" submitLabel="Queue action"
                    onSend={content=>runControl(()=>api.prepareDecision(session.token,preparation.id,{kind:"custom",content}))}/>}
                  {preparation.queued && <button className="ghost-button" disabled={busy} type="button"
                    onClick={()=>void runControl(()=>api.prepareDecision(session.token,preparation.id,null))}>Cancel queued action</button>}
                </section>}
                {decision && isMyDecision && (
                  <DecisionPrompt
                    key={`${decision.id}:${campaignSession.disruptiveActions==="guided"}`}
                    guided={campaignSession.disruptiveActions==="guided"}
                    decision={decision}
                    character={myCharacter}
                    secondsLeft={secondsLeft}
                    hidden={!showDecisionPrompt || tab !== "Story"}
                    onAnswer={(input) => {
                      startStory();
                      return api.answerDecision(session.token, decision.id, input);
                    }}
                  />
                )}
                {combat && canAct && showCombatControls && (
                  <details className="improvised-action">
                    <summary>Propose a different action</summary>
                    <Composer disabled={tab !== "Story"} sending={sending} placeholder={placeholder} hint={hint} onSend={send} />
                  </details>
                )}
                {!showCombatControls && localRollResult}
              </div>
              {messageCantrip}{campaignResult}
            </div>
            <div className="player-transcript-toolbar">
              <span className="transcript-label">{transcriptExpanded ? "Transcript" : storyInFocus ? "Follow the story" : "Latest entry"}</span>
              <button type="button" className="ghost-button transcript-toggle" aria-expanded={transcriptExpanded}
                aria-controls="player-transcript"
                onClick={() => setTranscriptDrawer(transcriptExpanded ? null : { view: "live", context: transcriptContext })}>
                {transcriptExpanded ? "Collapse transcript" : "Expand transcript"}
                <span aria-hidden="true">{transcriptExpanded ? "▴" : "▾"}</span>
              </button>
              {transcriptExpanded && (
                <button type="button" className="ghost-button" onClick={() =>
                  setTranscriptDrawer({ view: archiveOpen ? "live" : "archive", context: transcriptContext })}>
                  {archiveOpen ? "Back to live transcript" : "Browse transcript history"}
                </button>
              )}
              {narrationControls}
            </div>
            <div id="player-transcript" className={`player-transcript${archiveOpen ? " player-transcript-archive" : ""}`}>
              {archiveOpen ? <StoryHistory key={campaignSession.storyRun} token={session.token} playerId={state.me.id}
                highlights={highlights} authorLabel={storyAuthorLabel} /> : storyLog}
            </div>
            </>}
          </div>
           {combat && !initiativePending && (
            <aside className="sidebar" id="table-encounter" aria-label="Encounter" ref={encounterRef} tabIndex={-1}>
              <button type="button" className="ghost-button encounter-jump encounter-return"
                 onClick={() => returnFromEncounter()}>
                Back to story
              </button>
              {combat.layout && (
                <EncounterLayoutPanel combat={combat} viewerId={myCombatant?.id}
                  characterLabel={characterLabel}
                  showMovement={showCombatControls}
                   targetPreview={(showCombatControls || showTurnPlan) && targetPreview?.combat === combat ? targetPreview : undefined}
                  onChoose={() => { if (encounterReturn.current) returnFromEncounter(true); }} />
              )}
              <section className="panel initiative-panel">
                <CombatTracker
                  combat={combat}
                  players={state.players}
                  characterLabel={showPlayerNames ? characterLabel : undefined}
                  isDm={isDm}
                  viewerId={state.me.id}
                  busy={busy || paused || resolving}
                  onAdvance={() => void runControl(() => api.advanceTurn(session.token))}
                  onEndConcentration={(input) => void runControl(() => api.endConcentration(session.token, input))}
                  onEndCombat={() => void runControl(() => api.endCombat(session.token))}
                />
              </section>
              {isDm && (
                <RequestCombatSave
                  targets={combat.combatants.filter(({ kind, playerId, hp, withdrawn }) => kind === "pc" && playerId && hp > 0 && !withdrawn)}
                  disabled={combatInputDisabled || Boolean(pendingReaction || pendingAttack)}
                  onRequest={(input) => void runControl(() => api.requestCombatSave(session.token, input))} />
              )}
              {isDm && <ConfirmFall key={`${combatTurn(combat).id}:${combat.turn?.fallRevision ?? 0}`} combat={combat}
                disabled={combatInputDisabled || travelPending || Boolean(pendingReaction || pendingAttack)}
                onConfirm={(input) => void runControl(() => api.confirmFall(session.token, input))} />}
              {isDm && (
                <CombatVulnerabilities
                  turnId={combatTurn(combat).id}
                  targets={combat.combatants.filter(({ kind, withdrawn }) => kind === "pc" && !withdrawn)}
                  disabled={combatInputDisabled || travelPending || Boolean(pendingReaction || pendingAttack)}
                  onUpdate={(input) => void runControl(() => api.updateCombatVulnerability(session.token, input))} />
              )}
            </aside>
          )}
        </section>}

        {!inLobby && <section id="view-History" role="tabpanel" aria-labelledby="tab-History" hidden={tab !== "History"} className="table-panels">
          {tab === "History" && <StoryHistory key={campaignSession.storyRun} token={session.token} playerId={state.me.id}
            highlights={highlights} authorLabel={storyAuthorLabel} />}
        </section>}

        <section id="view-Settings" role="tabpanel" aria-labelledby="tab-Settings" hidden={tab !== "Settings"} className="table-panels">
          <AppearanceSettings canStream={isDm} />
          {!inLobby && <PlayerTutorial narration={Boolean(speaking || narrating || preparingNarration)} />}
          {!isDm && syncControl && <section className="panel">
            <header className="panel-head"><h2>Narration</h2></header>
            {syncControl}
          </section>}
          <section className="panel">
            <header className="panel-head"><h2>Combat display</h2></header>
            {isDm && <label className="field">
              <span>Player experience</span>
              <select value={playerExperience} disabled={busy || resolving || connection !== "live"}
                onChange={(event) => {
                  const experience = PlayerExperienceSchema.parse(event.target.value);
                  void runControl(() => api.setPlayerExperience(session.token, experience));
                }}>
                {PlayerExperienceSchema.options.map((level) => (
                  <option key={level} value={level}>{PLAYER_EXPERIENCE_LABELS[level]}</option>
                ))}
              </select>
              <small>Beginner starts new heroes in Quick build and defaults to Focused combat. Intermediate starts with Guided build and Full combat.</small>
            </label>}
            <label className="field">
              <span>My combat view</span>
              <select value={combatView === "focused" || combatView === "full" ? combatView : "campaign"}
                onChange={(event) => {
                  const view = event.target.value;
                  setCombatView(view);
                  try { localStorage.setItem(combatViewKey, view); } catch { /* Session only */ }
                }}>
                <option value="campaign">Campaign default ({playerExperience === "beginner" ? "Focused" : "Full"})</option>
                <option value="focused">Focused</option>
                <option value="full">Full</option>
              </select>
              <small>Focused puts common actions first. More actions opens the full set. This preference applies in this browser.</small>
            </label>
          </section>
          <section className="panel">
            <header className="panel-head"><h2>Character names</h2></header>
            <label className="field">
              <span>Show player names beside character names</span>
              <select value={playerNameMode} aria-describedby="character-names-help"
                onChange={(event) => {
                  const mode = event.target.value;
                  setPlayerNameMode(mode);
                  try {
                    localStorage.setItem(showPlayerNamesKey, mode);
                  } catch {
                    // The setting still applies for this visit.
                  }
                }}>
                <option value="off">Off</option>
                <option value="transcript">Transcript only</option>
                <option value="on">Transcript, party and encounters</option>
              </select>
            </label>
            <p id="character-names-help" className="muted small">
              Shows names like Thorin (Ada) in this browser, including shared story screens. The narrator only reads the original story.
            </p>
          </section>
          {isDm && (
            <section className="panel">
              <header className="panel-head"><h2>Campaign difficulty</h2></header>
              <label className="field">
                <span>Difficulty</span>
                <select
                  value={difficulty}
                  disabled={busy || resolving || connection !== "live"}
                  aria-describedby="difficulty-effects"
                  onChange={(event) => {
                    const next = CampaignDifficultySchema.parse(event.target.value);
                    void runControl(() => api.setDifficulty(session.token, next));
                  }}
                >
                  {CampaignDifficultySchema.options.map((level) => (
                    <option key={level} value={level}>{CAMPAIGN_DIFFICULTIES[level].label}</option>
                  ))}
                </select>
              </label>
              <p id="difficulty-effects" className="muted">
                {heroDcModifier === 0
                  ? "Uses the usual DCs for hero ability checks and DM-called saves, and the usual monster attack damage."
                  : `${heroDcModifier > 0 ? "+" : ""}${heroDcModifier} to the DC of hero ability checks and DM-called saves, including traps. Monsters deal ${monsterDamagePercent}% of their rolled attack damage before rounding.`}
                {` ${monsterTactics} Changes take effect on upcoming decisions and rolls, even during an encounter.`}
              </p>
            </section>
          )}
          {isDm && tab === "Settings" && <ChatGptModelPicker />}
          {isDm && (
            <section className="panel">
              <header className="panel-head"><h2>Player actions</h2></header>
              <label className="field">
                <span>Exploration turns</span>
                <select value={campaignSession.decisionLeaderLimit==="individual"?"individual":"shared"}
                  disabled={busy || resolving || !!combat || connection!=="live"}
                  onChange={event=>{const limit=event.target.value==="individual"?"individual":"all";
                    void runControl(()=>api.setDecisionLeaderLimit(session.token,limit));}}>
                  <option value="individual">One player at a time</option>
                  <option value="shared">Shared decisions</option>
                </select>
              </label>
              {campaignSession.decisionLeaderLimit==="individual" ?
                <p className="muted">Turns rotate across locations. The next player can queue an action during narration.</p> : <>
              <label className="field">
                <span>Turns per split-party group</span>
                <select
                  value={campaignSession.splitSceneTurns ?? DEFAULT_SPLIT_SCENE_TURNS}
                  disabled={busy || resolving || connection !== "live"}
                  aria-describedby="split-scene-turns-help"
                  onChange={(event) => {
                    const turns = Number(event.target.value);
                    void runControl(() => api.setSplitSceneTurns(session.token, turns));
                  }}
                >
                  <option value={1}>1 turn</option>
                  <option value={2}>2 turns</option>
                  <option value={3}>3 turns</option>
                </select>
              </label>
              <p id="split-scene-turns-help" className="muted">
                During free play, the DM switches to the next group after this many decisions. Follow-ups count, and any required rolls finish before the switch.
              </p>
              </>}
              <label className="field">
                <span>Player actions outside combat</span>
                <select
                  value={campaignSession.disruptiveActions ?? DEFAULT_DISRUPTIVE_ACTIONS}
                  disabled={busy || resolving || connection !== "live"}
                  aria-describedby="disruptive-actions-help"
                  onChange={(event) => {
                    const mode = DisruptiveActionsSchema.parse(event.target.value);
                    void runControl(() => api.setDisruptiveActions(session.token, mode));
                  }}
                >
                  <option value="guided">Suggested actions only</option>
                  <option value="consequences">Allow custom actions with consequences</option>
                  <option value="redirect">Allow custom actions with redirection</option>
                </select>
              </label>
              <p id="disruptive-actions-help" className="muted">
                {campaignSession.disruptiveActions === "guided"
                  ? "Players choose from the prompt, wait or pass. Rolls, following a group and combat controls stay available."
                  : campaignSession.disruptiveActions === "redirect"
                  ? "The DM declines unprovoked attacks on bystanders and attempts to sabotage fellow heroes, then offers alternatives."
                  : "The DM allows unexpected actions and plays out what follows. Attacking another hero requires host approval."}
              </p>
              <label>
                <input type="checkbox" checked={Boolean(campaignSession.manualInitiative)}
                  disabled={busy || resolving || connection !== "live"}
                  onChange={(event) => void runControl(() => api.setManualInitiative(session.token, event.target.checked))} />
                {" "}Players roll initiative
              </label>
              <p className="muted">When enabled, each participating player rolls for their hero before the first turn. Changes apply to the next encounter.</p>
            </section>
          )}
          <section className="panel">
            <header className="panel-head"><h2>Narrator</h2></header>
            {isDm && (
              <>
                <label className="field">
                  <span>Story detail</span>
                  <select
                    value={campaignSession.storyDetail ?? DEFAULT_STORY_DETAIL}
                    disabled={busy || resolving || connection !== "live"}
                    aria-describedby="story-detail-help"
                    onChange={(event) => {
                      const detail = StoryDetailSchema.parse(event.target.value);
                      void runControl(() => api.setStoryDetail(session.token, detail));
                    }}
                  >
                    <option value="concise">Concise</option>
                    <option value="balanced">Balanced</option>
                    <option value="rich">Rich</option>
                  </select>
                </label>
                <p id="story-detail-help" className="muted">Changes upcoming narration, including prepared openings, travel and discoveries. Clues stay the same. Earlier passages stay as written.</p>
                <label className="field">
                  <span>Story language</span>
                  <select
                    value={campaignSession.storyLanguage ?? DEFAULT_STORY_LANGUAGE}
                    disabled={busy || resolving || connection !== "live"}
                    aria-describedby="story-language-help"
                    onChange={(event) => {
                      const level = StoryLanguageSchema.parse(event.target.value);
                      void runControl(() => api.setStoryLanguage(session.token, level));
                    }}
                  >
                    {StoryLanguageSchema.options.map((level) => (
                      <option key={level} value={level}>{STORY_LANGUAGE_LABELS[level]}</option>
                    ))}
                  </select>
                </label>
                <p id="story-language-help" className="muted">Changes the wording of new narration, dialogue, recaps, and choices. Existing story text stays as written.</p>
              </>
            )}
            {isDm && (
              <label className="field">
                <span>Narration playback</span>
                <select value={campaignSession.dmOnlyNarration ? "dm" : "devices"}
                  disabled={changingNarrationSettings || connection !== "live"}
                  onChange={async (event) => {
                    const dmOnly = event.target.value === "dm";
                    setChangingNarrationSettings(true);
                    try {
                      await api.setNarrationSettings(session.token, dmOnly);
                    } catch (error) {
                      setError(errorMessage(error));
                    } finally {
                      setChangingNarrationSettings(false);
                    }
                  }}>
                  <option value="dm">DM only (local table)</option>
                  <option value="devices">On each device</option>
                </select>
              </label>
            )}
            {isDm && campaignSession.dmOnlyNarration && (
              <p className="muted">Player devices stay silent. The next prompt appears after the DM’s audio finishes.</p>
            )}
            {isDm && <label className="small">
              <input type="checkbox" checked={!!campaignSession.shareSceneNarration}
                disabled={changingNarrationSettings || connection!=="live"}
                onChange={async event=>{
                  setChangingNarrationSettings(true);
                  try { await api.setNarrationSettings(session.token,!!campaignSession.dmOnlyNarration,event.target.checked); }
                  catch(error) { setError(errorMessage(error)); }
                  finally { setChangingNarrationSettings(false); }
                }}/>
              Narrate both groups’ rolls and turn transitions on the shared screen. Everyone always hears story discoveries.
            </label>}
            {sharedAudio ? (
              <p className="muted">Narration plays from the DM’s screen.</p>
            ) : narrationSupported() ? (
              <>
                <p className="muted">Choose a voice for this browser. Try the same scene with different storytellers. The first preview may take longer while the host downloads Kokoro.</p>
                <div className="narrator-presets" role="group" aria-label="Narrator personalities">
                  {narratorPresets.map(({ name, voice }) =>
                    <button key={voice} type="button" className="ghost-button small-button"
                      aria-pressed={voice === narratorVoice} onClick={() => {
                        if (previewing) stopNarration();
                        changeNarratorVoice(voice);
                      }}>{name}</button>)}
                </div>
                <div className="narrator-settings">
                  <label className="field">
                    <span>Narrator voice</span>
                    <select value={narratorVoice} onChange={(event) => {
                      if (previewing) stopNarration();
                      changeNarratorVoice(event.target.value);
                    }}>
                      {Object.entries(narratorVoiceGroups).map(([group, voices]) =>
                        group === "Supertonic" && !supertonic && !narratorVoice.startsWith("st_") ? null : (
                        <optgroup key={group} label={group}>
                          {Object.entries(voices).map(([id, name]) => (
                            <option key={id} value={id}>{name}</option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>Preview scene</span>
                    <select value={sample} onChange={event => {
                      if (previewing) stopNarration();
                      setSample(event.target.value as NarratorSample);
                    }}>
                      {Object.keys(narratorSamples).map(scene => <option key={scene}>{scene}</option>)}
                    </select>
                  </label>
                  <button type="button" className="ghost-button"
                    disabled={!previewing && (resolving || narrating || !!speaking || preparingNarration || !!queuedNarration.size)}
                    onClick={previewNarrator}>
                    {previewing ? "Stop preview" : "Preview voice"}
                  </button>
                </div>
                <p>{narratorSamples[sample]}</p>
                <p role="status" className="muted">{narrationStatus ?? "Use the speaker on the Story tab to turn story and dialogue audio on or off."}</p>
              </>
            ) : (
              <p className="muted">Speech playback is unavailable in this browser.</p>
            )}
          </section>
        </section>

        {!inLobby && <section id="view-Journal" role="tabpanel" aria-labelledby="tab-Journal" hidden={tab !== "Journal"} className="table-panels">
          <button type="button" className="ghost-button scene-button" onClick={() => setShowScene(true)}><FieldMark kind="place" />Where are we?</button>
          {tab === "Journal" && <AdventureBook state={state} token={session.token} />}
          <CampaignJournal
            progress={state.play.progress}
            plan={isDm ? state.plan : undefined}
            characters={state.characters}
            recaps={campaignSession.recaps}
            disabled={busy || paused || resolving || Boolean(combat) || decisionBlocksHost}
            onUpdate={isDm ? (command) => runControl(() => api.updateProgress(session.token, command)) : undefined}
            pinDisabled={busy || paused || resolving || connection !== "live"}
            onPin={(questId) => {
              void runControl(() => api.updateProgress(session.token, { kind: "pin-quest", questId, revision: state.play.progress.revision }));
            }}
          />
          {tab === "Journal" && <PartyLoot token={session.token} characters={state.characters}
            isDm={isDm} live={connection === "live"} version={lootVersion} />}
          {tab === "Journal" && isDm && state.characters.filter(hero => hero.className === "wizard" || hasBookOfAncientSecrets(hero)).map((hero) =>
            <GrantWrittenSpell key={hero.id} character={hero}
              disabled={busy || paused || resolving || Boolean(combat) || decisionBlocksHost}
              onUse={(input) => void runControl(() => api.useSupplies(session.token, hero.id, input))} />)}
          {tab === "Journal" && isDm && state.characters.filter(hero => hero.supplies?.pactBlade).map(hero =>
            <GrantPactRelic key={hero.id} character={hero}
              disabled={busy || paused || resolving || Boolean(combat) || decisionBlocksHost}
              onUse={(input) => void runControl(() => api.useSupplies(session.token, hero.id, input))} />)}
          {openingArea && !isDm && (
            <section className="panel">
              <header className="panel-head"><h2>Opening area</h2></header>
              <p><strong>{openingArea.name}</strong></p>
              <p className="muted small">{openingArea.description}</p>
            </section>
          )}
        </section>}

        {isDm && (
          <section id="view-Host" role="tabpanel" aria-labelledby="tab-Host" hidden={tab !== "Host"} className="table-panels">
            <section className="panel host-attention">
              <header className="panel-head"><h2>Needs attention</h2></header>
              {hostCombatAttention && (
                <div className="host-attention-item">
                  <p>{hostCombatAttention}</p>
                  <button type="button" className="ghost-button" onClick={() => {
                    setTab("Story");
                    document.getElementById("tab-Story")?.focus();
                    window.requestAnimationFrame(() => document.getElementById("host-story-attention")?.focus());
                  }}>{pendingReaction || pendingAttack || proposal ? "Review in Story" : "View encounter"}</button>
                   {current && !travelPending && !state.turn.activePlayerId && !pendingReaction && !pendingAttack && !proposal && (
                    <button type="button" className="primary-button" disabled={combatInputDisabled || narrating}
                      onClick={() => void runControl(() => api.advanceTurn(session.token))}>Advance turn</button>
                  )}
                </div>
              )}
               {pendingDecisionIds.length > 0 && (
                 <p>{pendingDecisionIds.length} {pendingDecisionIds.length === 1 ? "player response" : "player responses"} pending. Review them under Session {campaignSession.number}.</p>
               )}
               {!hostCombatAttention && !pendingDecisionIds.length && <p className="muted">No rulings, saves, or turns to review.</p>}
            </section>
            <CampaignSessionPanel
              session={campaignSession}
              players={tablePlayers}
              playerLabel={showPlayerNames ? heroLabelForSeat : undefined}
              onlinePlayerIds={state.onlinePlayerIds}
              busy={busy || resolving}
              canPrompt={!paused && !combat && !decisionBlocksHost}
              onPause={() => void runControl(async () => setRecapPreview(await api.previewSessionRecap(session.token)))}
              onPrompt={(input) => runControl(() => api.requestDecision(session.token, input))}
              onWithdraw={(id) => void runControl(() => api.withdrawDecision(session.token, id))}
              onPass={(id, playerId) => void runControl(() => api.passDecision(session.token, id, playerId))}
              onSetScenes={(scenes) => runControl(() => api.setPartyScenes(session.token, scenes))}
               onSetDecisionTime={(seconds) => runControl(() => api.setDecisionTime(session.token, seconds))}
                onSetDecisionLeaderLimit={(limit) => runControl(() => api.setDecisionLeaderLimit(session.token, limit))}
            />
            {state.plan && (!inLobby || state.play.libraryAdventure) && (
              <section className="panel">
                <header className="panel-head"><h2>Replay from the beginning</h2></header>
                <p className="muted small">{state.play.libraryAdventure && "Loads the latest library edition. "}{inLobby && "Clears ready checks. "}Players keep their seats. Heroes return to full health with starting stats and equipment. Loot and earned XP are cleared.</p>
                <button type="button" className="ghost-button danger" disabled={busy || sending || resolving || connection !== "live"}
                  onClick={() => void restartStory()}>Restart campaign</button>
              </section>
            )}
            {!combat && (
              <section className="panel">
                <header className="panel-head"><h2>Start combat</h2></header>
                <StartCombatPanel
                  token={session.token}
                  disabled={resolving || paused || decisionBlocksHost}
                  plan={state.plan}
                    party={encounterSceneParty(campaignSession.partyScenes, state.characters)}
                  characterLabel={characterLabel}
                   scenes={campaignSession.partyScenes}
                  difficulty={campaignSession.difficulty}
                  onStarted={() => setError(null)}
                  onError={setError}
                />
              </section>
            )}
            <details className="panel host-bookkeeping">
              <summary>Campaign setup and bookkeeping</summary>
              <div>
            {!inLobby && state.plan && state.play.progress.storyStages && (
              <CampaignProgressPanel
                stages={state.play.progress.storyStages}
                visitedAreas={state.play.progress.areas.length}
                totalAreas={state.plan.areas.length}
              />
            )}
            {state.plan && (
              <CampaignPlanPanel plan={state.plan} partySize={state.characters.length} entryLevel={state.play.entryLevel} />
            )}
            {!combat && (
              <RecoveryPanel
                characters={state.characters}
                disabled={paused || resolving || busy || decisionBlocksHost}
                onRecovery={(id, input) => void runControl(() => api.resolveRecovery(session.token, id, input))}
              />
            )}
            {!inLobby && inviteCard}

            <section className="panel">
              <header className="panel-head">
                <h2>Seats &amp; recovery</h2>
              </header>
              <SeatManager
                token={session.token}
                myPlayerId={state.me.id}
                onlinePlayerIds={state.onlinePlayerIds}
                onError={setError}
              />
            </section>

            {!combat && state.characters.length > 0 && (
              <section className="panel">
                <header className="panel-head"><h2>Award experience</h2></header>
                <AwardXpPanel
                  token={session.token}
                  characters={state.characters}
                  onError={setError}
                />
              </section>
            )}

            {!combat && (
              <LevelUpPanel
                token={session.token}
                characters={state.characters}
                onError={setError}
              />
            )}

            {!combat && state.characters.some((character) => prepareCapFor(character) > 0) && (
              <section className="panel">
                <header className="panel-head"><h2>Prepare spells</h2></header>
                <SpellPreparationPanel
                  token={session.token}
                  characters={state.characters}
                  onError={setError}
                />
              </section>
            )}

            <details className="panel summary-details">
              <summary><h2>Private campaign notes</h2></summary>
              <pre className="summary-text">{state.campaign.summary || "No notes yet."}</pre>
            </details>
              </div>
            </details>
          </section>
        )}

        <section id="view-Character" role="tabpanel" aria-labelledby="tab-Character" hidden={tab !== "Character"} className="table-panels">
          {!isDm && myCharacter && (
            <section className="panel character-dossier">
               <CharacterSheet
                 key={myCharacter.id}
                 visible={tab === "Character"}
                 character={myCharacter}
                 concentration={concentration ? SPELLS[concentration]?.name : undefined}
                 onChoosePinnedAction={openPinnedAction}
                wildShape={myCombatant?.wildShape ? myCombatant : undefined}
                combatant={combat?.active ? myCombatant : undefined}
                armorClass={combat && myCombatant ? combatArmorClass(combat, myCombatant) : myCharacter.ac}
                 conditions={combat && myCombatant ? [
                   ...combatConditions(myCombatant), ...(isSilenced(combat, myCombatant) ? ["silenced"] : []),
                 ] : undefined}
                ownerName={state.me.name}
                onEdit={
                  editingCharacterId === myCharacter.id
                    ? undefined
                    : () => setEditingCharacterId(myCharacter.id)
                }
                supplies={
                  <SuppliesPanel
                    key={myCharacter.id}
                    carriedClues={state.play.progress.carriedClues}
                    marketOpen={Boolean(state.play.progress.marketOpen)}
                    rest={shortRestWindow(state.messages.slice().reverse().find(message => !message.privateTo))}
                    progressRevision={state.play.progress.revision}
                    character={myCharacter}
                    party={state.characters.filter((hero) => samePartyScene(myCharacter, hero, campaignSession.partyScenes))}
                    disabled={busy || paused || resolving || Boolean(combat) || decisionBlocksHost}
                    onUse={(input) => void runControl(() => api.useSupplies(session.token, myCharacter.id, input))}
                  />
                }
              />
            </section>
          )}

          {!isDm &&
            myCharacter &&
            !combat &&
            prepareCapFor(myCharacter) > 0 && (
              <section className="panel">
                <header className="panel-head">
                  <h2>Prepare spells</h2>
                  <span className="panel-count">
                    {myCharacter.preparedSpells.length}/{prepareCapFor(myCharacter)}
                  </span>
                </header>
                <PreparedSpellsPanel
                  key={`${myCharacter.id}-${myCharacter.level}`}
                  token={session.token}
                  character={myCharacter}
                  onError={setError}
                />
              </section>
            )}

          {!isDm &&
            myCharacter &&
            !combat &&
            pendingAbilityIncreases(myCharacter) > 0 && (
              <section className="panel level-up-panel">
                <header className="panel-head">
                  <h2>Level-up choice</h2>
                  <span className="panel-count">
                    {pendingAbilityIncreases(myCharacter)} available
                  </span>
                </header>
                <LevelUpChoicePanel
                  token={session.token}
                  character={myCharacter}
                  onError={setError}
                />
              </section>
            )}

          {!isDm && myCharacter && !combat && pendingExpertise(myCharacter) > 0 && (
            <section className="panel level-up-panel">
              <header className="panel-head"><h2>Expertise</h2></header>
              <ExpertisePanel key={myCharacter.id} character={myCharacter} token={session.token} onError={setError} />
            </section>
          )}
          {!isDm && myCharacter && !combat && hasMartialChoices(myCharacter) && (
            <section className="panel level-up-panel">
              <header className="panel-head"><h2>Martial training</h2></header>
              <MartialTrainingPanel key={myCharacter.id} character={myCharacter} token={session.token} onError={setError} />
            </section>
          )}
          {!isDm && myCharacter && !combat && canChooseLifeDomain(myCharacter) && (
            <section className="panel level-up-panel">
              <header className="panel-head"><h2>Divine domain</h2></header>
              <LifeDomainChoice key={myCharacter.id} character={myCharacter} token={session.token} onError={setError} />
            </section>
          )}

          {!isDm && !myCharacter && combat && (
            <section className="panel">
              <header className="panel-head">
                <h2>Your character</h2>
              </header>
              <p className="empty">
                You can join the party once the current combat ends. Watch the
                initiative order until then.
              </p>
            </section>
          )}

          {!isDm && !myCharacter && !combat && (
            <section className="panel creator-panel">
              <CharacterCreator
                beginner={playerExperience === "beginner"}
                token={session.token}
                playerName={state.me.name}
                entryLevel={state.play.entryLevel}
              />
            </section>
          )}

          {editingCharacter && (
            <section className="panel">
              <header className="panel-head">
                <h2>Edit character</h2>
                <span className="panel-count">{editingCharacter.name}</span>
              </header>
              <CharacterEditor
                token={session.token}
                character={editingCharacter}
                onSaved={onCharacterSaved}
                onCancel={() => setEditingCharacterId(null)}
                onError={setError}
              />
            </section>
          )}

          <section className="panel">
            <header className="panel-head">
              <h2>The party</h2>
            </header>
            <PartyPanel
              characters={state.characters}
              players={state.players}
              characterLabel={showPlayerNames ? characterLabel : undefined}
              activeCombatantId={current?.id ?? null}
              waitingPlayerIds={pendingDecisionIds}
              myPlayerId={state.me.id}
              isDm={isDm}
              combatActive={Boolean(combat)}
              busy={busy || paused || resolving}
              onClaim={
                !isDm && !myCharacter && !combat ? claimCharacter : undefined
              }
              onEdit={isDm ? setEditingCharacterId : undefined}
              onRemove={removeCharacter}
            />
          </section>

          <section className="panel">
            <header className="panel-head">
              <h2>At the table</h2>
              <span className="panel-count">
                {state.onlinePlayerIds.length}/{state.players.length} online
              </span>
            </header>
            <ul className="roster">
              {state.players.map((player) => {
                const character = state.characters.find(
                  (candidate) => candidate.playerId === player.id,
                );
                const online = state.onlinePlayerIds.includes(player.id);
                return (
                  <li key={player.id} className="roster-item">
                    <span
                      className={`online-dot${online ? " online" : ""}`}
                      title={online ? "Online" : "Offline"}
                    />
                    <div className="roster-main">
                      <strong>
                        {player.name}
                        {player.id === state.me.id && (
                          <span className="you-tag">you</span>
                        )}
                      </strong>
                      <p>
                        {player.role === "dm"
                          ? "Dungeon Master"
                          : character
                            ? `${character.name} · ${character.hp}/${character.maxHp} HP`
                            : "No character yet"}
                      </p>
                    </div>
                    <span className={`role-tag ${player.role}`}>
                      {player.role === "dm" ? "DM" : "PC"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {!isDm && (
            <section className="panel">
              <header className="panel-head"><h2>Your seat</h2></header>
              {seatCode ? (
                <>
                  <button type="button" className="join-code seat-own-code" onClick={() => void copy(seatCode, "seat")} title="Copy your recovery code">
                    {seatCode}
                  </button>
                  <p className="muted small">
                    {copied === "seat"
                      ? "Recovery code copied."
                      : "Save this code. On another device, enter it at the join screen to reclaim this seat and your character."}
                  </p>
                </>
              ) : (
                <p className="muted small">No recovery code available.</p>
              )}
            </section>
          )}
        </section>
      </main>
    </div>
    </StoryDetails>
  );
}
