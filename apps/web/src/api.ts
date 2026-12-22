import { CAMPAIGN_CREATION_STREAM } from "@dnd/shared";
import type {
  AbilityIncreaseInput,
  ChooseExpertiseInput,
  ChooseMartialTrainingInput,
  AnswerDecisionInput,
  AwardXpResponse,
  CampaignCreationEvent,
  CampaignCreationStage,
  CampaignDifficulty,
  CampaignPlayView,
  CampaignProgressCommand,
  CastMessageSpellInput,
  Character,
  ChatMessage,
  ChatGptModelSettings,
  CombatActionInput,
  CombatRulingDraft,
  CombatRulingInput,
  CombatVulnerabilityInput,
  DecisionLeaderLimit,
  DisruptiveActions,
  EndConcentrationInput,
  JoinGameInput,
  NarrationClip,
  NarrationSource,
  NarratorVoice,
  NewCampaignInput,
  NewCharacterInput,
  PartyLootEntry,
  PartyScenes,
  PrepareSpellsInput,
  RequestDecisionInput,
  RecoveryInput,
  SeatInfo,
  SessionResponse,
  SessionStatus,
  CombatReactionInput,
  RequestCombatSaveInput,
  CombatFallInput,
  StartCombatInput,
  CombatTravelInput,
  StoryDetail,
  StoryLanguage,
  PlayerExperience,
  StoryPage,
  TableState,
  TakeFeatInput,
  TurnInfo,
  UpdateCharacterInput,
  UseSuppliesInput,
} from "@dnd/shared";

type RollFeedback = { rollMessage?: Pick<ChatMessage, "id" | "toolEvents"> };

function authHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function sceneImageUrl(messageId: string) {
  return `/api/table/scene-images/${encodeURIComponent(messageId)}`;
}

async function request<T>(
  url: string,
  init: RequestInit = {},
  token?: string,
): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? authHeaders(token) : {}),
      ...init.headers,
    },
  });
  await checkResponse(response);
  return (await response.json()) as T;
}

async function checkResponse(response: Response): Promise<void> {
  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const body = (await response.json()) as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // Keep the status message when the body is not JSON.
    }
    throw new Error(message);
  }
}

export type PlaybackMetrics = {
  headersMs:number; bufferMs:number; waitMs:number; gapMs?:number; betweenMessages:boolean;
};

async function requestNarration(
  token: string,
  voice: NarratorVoice,
  source: NarrationSource | { opening: true } | { warm: true },
  options: { prefetch?: true; signal?: AbortSignal } = {},
): Promise<Response> {
  const response = await fetch("/api/table/narration", {
    method: "POST",
    headers: { ...authHeaders(token), "Content-Type": "application/json" },
    body: JSON.stringify({ voice, source, prefetch: options.prefetch }),
    signal: options.signal,
  });
  await checkResponse(response);
  return response;
}

async function createCampaign(
  input: NewCampaignInput,
  onProgress: (stage: CampaignCreationStage) => void,
): Promise<SessionResponse> {
  const response = await fetch("/api/campaigns", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: CAMPAIGN_CREATION_STREAM },
    body: JSON.stringify(input),
  });
  await checkResponse(response);
  if (!response.body || !response.headers.get("content-type")?.startsWith(CAMPAIGN_CREATION_STREAM)) {
    throw new Error("The server did not return a campaign progress stream.");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) throw new Error("The connection closed before campaign creation could be confirmed.");
      const lines = (pending + value).split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue; // Keep-alive.
        const event = JSON.parse(line) as CampaignCreationEvent;
        if (event.type === "complete") return event.session;
        if (event.type === "error") throw new Error(event.message);
        if (event.type === "progress") onProgress(event.stage);
      }
    }
  } finally {
    void reader.cancel().catch(() => {});
  }
}

export const api = {
  health: () =>
    request<{ ok: boolean; mode: string; model: string | null; supertonic?: boolean }>("/api/health"),

  chatGptStatus: () => request<{
    activeClientId?: string;
    connected: boolean;
    needsConsent: boolean;
    accounts: { clientId: string; email?: string }[];
  }>("/api/chatgpt"),

  chatGptModels: () => request<ChatGptModelSettings | null>("/api/chatgpt/models"),

  setChatGptModel: (clientId: string, model: string | null) => request<ChatGptModelSettings>("/api/chatgpt/models", {
    method: "PATCH", body: JSON.stringify({ clientId, model }),
  }),

  connectChatGpt: (clientId?: string) => request<{ url: string }>("/api/chatgpt/connect", {
    method: "POST", body: JSON.stringify({ clientId }),
  }),

  disconnectChatGpt: () => request<{ revoked: boolean }>("/api/chatgpt/disconnect", { method: "POST" }),

  createCampaign,

  importCampaign: (backup: File) =>
    request<SessionResponse>("/api/campaigns/import", { method: "POST", body: backup }),

  exportCampaign: (token: string) =>
    request<unknown>("/api/table/export", {}, token),

  joinGame: (input: JoinGameInput) =>
    request<{ token: string; seatCode: string; state: TableState }>(
      "/api/join",
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    ),

  table: (token: string) => request<TableState>("/api/table", {}, token),

  inviteAddresses: (token: string) =>
    request<{ enabled: boolean; addresses: { name: string; origin: string }[] }>(
      "/api/table/invite-addresses", {}, token,
    ),

  sceneImage: async (token: string, messageId: string, signal: AbortSignal) => {
    const response = await fetch(sceneImageUrl(messageId), { headers: authHeaders(token), signal });
    await checkResponse(response);
    return response.blob();
  },
  illustratePassage: async (token: string, messageId: string) => {
    const response = await fetch(sceneImageUrl(messageId), { method: "POST", headers: authHeaders(token) });
    await checkResponse(response);
  },
  storyPage: (token: string, before: string | null, signal: AbortSignal, search?: string, around?: string) => {
    const query = new URLSearchParams();
    if (before) query.set("before", before);
    if (search) query.set("search", search);
    if (around) query.set("around", around);
    return request<StoryPage>(`/api/table/story/history?${query}`, { signal }, token);
  },
  bestiary: (token: string, signal: AbortSignal) => request<string[]>("/api/table/story/bestiary", { signal }, token),
  partyLoot: (token: string, signal: AbortSignal) => request<PartyLootEntry[]>("/api/table/loot", { signal }, token),
  assignLoot: (token: string, messageId: string, characterId: string | null, revision: number) =>
    request<PartyLootEntry>(`/api/table/loot/${encodeURIComponent(messageId)}`, {
      method: "PATCH", body: JSON.stringify({ characterId, revision }),
    }, token),

  prefetchNarration: async (token: string, voice: NarratorVoice, source: NarrationSource | { opening: true } | { warm: true }) => {
    await requestNarration(token, voice, source, { prefetch: true });
  },

  narration: async (token: string, voice: NarratorVoice, source: NarrationSource, signal: AbortSignal) => {
    const start = performance.now();
    const response = await requestNarration(token, voice, source, { signal });
    const headersAt = performance.now();
    const audio = await response.arrayBuffer();
    const bufferMs=performance.now()-headersAt;
    if ("messageId" in source && source.part === 0) {
      performance.measure("story:audio-headers", { start, end: headersAt });
      performance.measure("story:audio-buffer", { start: headersAt });
      for (const [, phase, duration] of (response.headers.get("Server-Timing") ?? "").matchAll(/\b(queueMs|modelMs|synthesisMs);dur=([\d.]+)/g)) {
        performance.measure(`story:${phase}`, { start, duration: Number(duration) });
      }
      performance.clearMeasures("story:audio-ready");
      performance.measure("story:audio-ready", { start });
    }
    return {audio,headersMs:headersAt-start,bufferMs};
  },

  finishNarration: async (token: string, messageId: string) => {
    await checkResponse(await fetch("/api/table/narration/finished", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ messageId }),
    }));
  },

  shareNarrationClip: async (token: string, clip: NarrationClip & {metrics?:PlaybackMetrics}) => {
    await checkResponse(await fetch("/api/table/narration/clip", {
      method: "POST",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify(clip),
    }));
  },

  setNarrationSettings: (token: string, dmOnlyNarration: boolean, shareSceneNarration?:boolean) =>
    request<{ dmOnlyNarration: boolean }>(
      "/api/table/narration-settings",
      { method: "PATCH", body: JSON.stringify({ dmOnlyNarration, shareSceneNarration }) },
      token,
    ),

  setStoryDetail: (token: string, storyDetail: StoryDetail) =>
    request<CampaignPlayView>(
      "/api/table/story-detail", { method: "PATCH", body: JSON.stringify({ storyDetail }) }, token,
    ),

  setStoryLanguage: (token: string, storyLanguage: StoryLanguage) =>
    request<CampaignPlayView>(
      "/api/table/story-language", { method: "PATCH", body: JSON.stringify({ storyLanguage }) }, token,
    ),

  setPlayerExperience: (token: string, playerExperience: PlayerExperience) =>
    request<CampaignPlayView>(
      "/api/table/player-experience", { method: "PATCH", body: JSON.stringify({ playerExperience }) }, token,
    ),

  setDisruptiveActions: (token: string, disruptiveActions: DisruptiveActions) =>
    request<CampaignPlayView>(
      "/api/table/disruptive-actions", { method: "PATCH", body: JSON.stringify({ disruptiveActions }) }, token,
    ),

  setSplitSceneTurns: (token: string, splitSceneTurns: number) =>
    request<CampaignPlayView>(
      "/api/table/split-scene-turns", { method: "PATCH", body: JSON.stringify({ splitSceneTurns }) }, token,
    ),

  setManualInitiative: (token: string, manualInitiative: boolean) =>
    request<CampaignPlayView>(
      "/api/table/initiative-settings", { method: "PATCH", body: JSON.stringify({ manualInitiative }) }, token,
    ),

  updateProgress: (token: string, command: CampaignProgressCommand) =>
    request<CampaignPlayView>(
      "/api/table/progress",
      { method: "PATCH", body: JSON.stringify(command) },
      token,
    ),

  useSupplies: (token: string, id: string, input: UseSuppliesInput) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(id)}/supplies`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  previewSessionRecap: (token: string) =>
    request<NonNullable<CampaignPlayView["session"]["recaps"]>[number] & { reviewId: string }>(
      "/api/table/session/recap-preview", {}, token,
    ),

  setSessionStatus: (token: string, status: Exclude<SessionStatus, "lobby">, recapReviewId?: string) =>
    request<CampaignPlayView>(
      "/api/table/session",
      { method: "PATCH", body: JSON.stringify({ status, recapReviewId }) },
      token,
    ),

  setReady: async (token: string, ready: boolean) => {
    await checkResponse(await fetch("/api/table/ready", {
      method: "PATCH",
      headers: { ...authHeaders(token), "Content-Type": "application/json" },
      body: JSON.stringify({ ready }),
    }));
  },

  restartStory: async (token: string) => {
    await checkResponse(await fetch("/api/table/story/restart", {
      method: "POST", headers: authHeaders(token),
    }));
  },

  setStreamMode: (token: string, enabled: boolean) =>
    request<{ enabled: boolean }>(
      "/api/table/stream-mode",
      { method: "PATCH", body: JSON.stringify({ enabled }) },
      token,
    ),

  setPartyScenes: (token: string, scenes: PartyScenes) =>
    request<CampaignPlayView>(
      "/api/table/party-scenes", { method: "PATCH", body: JSON.stringify(scenes) }, token,
    ),

  setDecisionTime: (token: string, seconds: number) =>
    request<CampaignPlayView>(
      "/api/table/decision-settings", { method: "PATCH", body: JSON.stringify({ seconds }) }, token,
    ),

  setDifficulty: (token: string, difficulty: CampaignDifficulty) =>
    request<CampaignPlayView>(
      "/api/table/difficulty", { method: "PATCH", body: JSON.stringify({ difficulty }) }, token,
    ),

  setDecisionLeaderLimit: (token: string, limit: DecisionLeaderLimit) =>
    request<CampaignPlayView>(
      "/api/table/decision-leader-limit",
      { method: "PATCH", body: JSON.stringify({ limit }) },
      token,
    ),

  requestDecision: (token: string, input: RequestDecisionInput) =>
    request<CampaignPlayView>(
      "/api/table/decisions",
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  prepareDecision: (token:string,id:string,input:AnswerDecisionInput|null) =>
    request<CampaignPlayView>(`/api/table/decisions/${id}/prepare`,{method:"PUT",body:JSON.stringify({input})},token),
  followTravel: (token:string,id:string,follow:boolean) =>
    request<CampaignPlayView>(`/api/table/decisions/${id}/travel-follow`,{method:"PUT",body:JSON.stringify({follow})},token),
  answerDecision: (token: string, id: string, input: AnswerDecisionInput) =>
    request<CampaignPlayView & RollFeedback>(
      `/api/table/decisions/${encodeURIComponent(id)}/answer`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  passDecision: (token: string, id: string, playerId: string) =>
    request<CampaignPlayView>(
      `/api/table/decisions/${encodeURIComponent(id)}/pass`,
      { method: "POST", body: JSON.stringify({ playerId }) },
      token,
    ),

  followDecision: (token: string, id: string, leaderId: string | null) =>
    request<CampaignPlayView>(
      `/api/table/decisions/${encodeURIComponent(id)}/follow`,
      { method: "POST", body: JSON.stringify({ leaderId }) },
      token,
    ),

  withdrawDecision: (token: string, id: string) =>
    request<CampaignPlayView>(
      `/api/table/decisions/${encodeURIComponent(id)}`,
      { method: "DELETE" },
      token,
    ),

  seat: (token: string) =>
    request<{ seatCode: string }>("/api/table/seat", {}, token),

  seats: (token: string) =>
    request<{ seats: SeatInfo[] }>("/api/table/seats", {}, token),

  renamePlayer: (token: string, playerId: string, name: string) =>
    request<{ ok: boolean }>(
      `/api/table/players/${encodeURIComponent(playerId)}`,
      { method: "PATCH", body: JSON.stringify({ name }) },
      token,
    ),

  rotateSeatCode: (token: string, playerId: string) =>
    request<{ ok: boolean; seatCode: string }>(
      `/api/table/players/${encodeURIComponent(playerId)}/seat-code`,
      { method: "POST" },
      token,
    ),

  kickPlayer: (token: string, playerId: string) =>
    request<{ ok: boolean }>(
      `/api/table/players/${encodeURIComponent(playerId)}`,
      { method: "DELETE" },
      token,
    ),

  claimCharacter: (token: string, characterId: string) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}/claim`,
      { method: "POST" },
      token,
    ),

  deleteCharacter: (token: string, characterId: string) =>
    request<{ ok: boolean }>(
      `/api/table/characters/${encodeURIComponent(characterId)}`,
      { method: "DELETE" },
      token,
    ),

  startCombat: (token: string, input: StartCombatInput) =>
    request<{ ok: boolean; turn: TurnInfo }>(
      "/api/table/combat/start",
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  rollInitiative: (token: string, encounterId: string, characterId: string, spendInspiration?: boolean) =>
    request<{ ok: boolean; turn: TurnInfo } & RollFeedback>(
      "/api/table/combat/initiative", { method: "POST", body: JSON.stringify({ encounterId, characterId, spendInspiration }) }, token,
    ),

  combatTravel: (token: string, input: CombatTravelInput) =>
    request<{ ok: boolean }>(
      "/api/table/combat/travel", { method: "POST", body: JSON.stringify(input) }, token,
    ),

  updateCharacter: (
    token: string,
    characterId: string,
    input: UpdateCharacterInput,
  ) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}`,
      { method: "PATCH", body: JSON.stringify(input) },
      token,
    ),

  createCharacter: (token: string, input: NewCharacterInput) =>
    request<Character>(
      "/api/table/characters",
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  awardXp: (
    token: string,
    characterId: string,
    input: { amount: number; reason?: string },
  ) =>
    request<AwardXpResponse>(
      `/api/table/characters/${encodeURIComponent(characterId)}/xp`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  improveAbility: (
    token: string,
    characterId: string,
    input: AbilityIncreaseInput,
  ) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}/ability-increase`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  takeFeat: (token: string, characterId: string, input: TakeFeatInput) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}/feat`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  chooseExpertise: (token: string, characterId: string, input: ChooseExpertiseInput) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}/expertise`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  chooseMartialTraining: (token: string, characterId: string, input: ChooseMartialTrainingInput) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}/martial-training`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  chooseLifeDomain: (token: string, characterId: string) =>
    request<Character>(`/api/table/characters/${encodeURIComponent(characterId)}/divine-domain`,
      { method: "POST", body: JSON.stringify({ domain: "life" }) }, token),

  prepareSpells: (
    token: string,
    characterId: string,
    input: PrepareSpellsInput,
  ) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}/prepared-spells`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  sendAction: (token: string, content: string, turnId?: string) =>
    request<{ ok: boolean; turn: TurnInfo }>(
      "/api/table/actions",
      { method: "POST", body: JSON.stringify({ content, turnId }) },
      token,
    ),

  castMessage: (token: string, input: CastMessageSpellInput) =>
    request<{ ok: true }>("/api/table/spells/message", { method: "POST", body: JSON.stringify(input) }, token),

  replyToMessage: (token: string, messageId: string, content: string) =>
    request<{ ok: true }>(`/api/table/spells/message/${encodeURIComponent(messageId)}/reply`,
      { method: "POST", body: JSON.stringify({ content }) }, token),

  combatAction: (token: string, input: CombatActionInput) =>
    request<{ ok: boolean; turn: TurnInfo } & RollFeedback>(
      "/api/table/combat/actions",
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  combatReaction: (token: string, input: CombatReactionInput) =>
    request<{ ok: boolean; turn: TurnInfo } & RollFeedback>(
      "/api/table/combat/reactions",
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  requestCombatSave: (token: string, input: RequestCombatSaveInput) =>
    request<{ ok: boolean }>("/api/table/combat/saves", { method: "POST", body: JSON.stringify(input) }, token),
  confirmFall: (token: string, input: CombatFallInput) =>
    request<{ ok: boolean }>("/api/table/combat/falls", { method: "POST", body: JSON.stringify(input) }, token),
  confirmReadyTrigger: (token: string, targetId: string) =>
    request<{ ok: boolean }>("/api/table/combat/ready-trigger", { method: "POST", body: JSON.stringify({ targetId }) }, token),

  updateCombatVulnerability: (token: string, input: CombatVulnerabilityInput) =>
    request<{ ok: boolean }>("/api/table/combat/vulnerabilities", { method: "POST", body: JSON.stringify(input) }, token),

  combatRuling: (token: string, input: CombatRulingInput) =>
    request<{ ok: boolean; turn: TurnInfo }>("/api/table/combat/rulings", { method: "POST", body: JSON.stringify(input) }, token),

  suggestCombatRuling: (token: string, id: string) =>
    request<CombatRulingDraft>("/api/table/combat/rulings/suggest", { method: "POST", body: JSON.stringify({ id }) }, token),

  endConcentration: (token: string, input: EndConcentrationInput) =>
    request<{ ok: boolean }>(
      "/api/table/combat/concentration/end",
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  resolveRecovery: (token: string, characterId: string, input: RecoveryInput) =>
    request<Character>(
      `/api/table/characters/${encodeURIComponent(characterId)}/recovery`,
      { method: "POST", body: JSON.stringify(input) },
      token,
    ),

  advanceTurn: (token: string) =>
    request<{ ok: boolean; turn: TurnInfo }>(
      "/api/table/advance",
      { method: "POST" },
      token,
    ),

  endCombat: (token: string) =>
    request<{ ok: boolean }>("/api/table/end-combat", { method: "POST" }, token),
};
