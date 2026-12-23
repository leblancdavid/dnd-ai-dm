import { randomInt, randomUUID } from "node:crypto";
import { advanceDevelopments } from "./story-state";
import { journalGraph } from "./story-graph";
import {includePreparedDetails} from "./adventures/opening-leads";
import {restoreExplorationMenu} from "./story-journey";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { campaignProgress, CampaignSessionSchema, CharacterGenderSchema, CharacterStartSchema, type CharacterStart, CombatLogTurnSchema, fixSentenceSpacing, upgradeEquipment } from "@dnd/shared";
import { clearCombatConditions, combatClassFeatures, encumbrancePenalty, walkingSpeedFor, updateGrapples, reconcileDevotion } from "@dnd/rules-engine";
import { battlefieldSaves, grantPrimalChampion, recordGhostPossessionImmunities } from "@dnd/rules-engine";
import type {
  AbilityScores,
  Campaign,
  CampaignPlay,
  Character,
  CharacterSupplies,
  ChatMessage,
  ClassName,
  CombatState,
  FeatKey,
  LifeState,
  Player,
  PlayerRole,
  RequestDecisionInput,
  SeatInfo,
  Skill,
  SkillCheckRound,
  SpellKey,
  ToolEvent,
} from "@dnd/shared";
import { env } from "./env";
import { legacyNarration } from "./story-narration";
import { finishRecoveryClock } from "./recovery-spells";
import { expireExplorationWildShape } from "@dnd/rules-engine";

const here = path.dirname(fileURLToPath(import.meta.url));
const dbFile = env.dbPath === ":memory:" ? ":memory:" : env.dbPath
  ? path.resolve(process.cwd(), env.dbPath)
  : path.resolve(here, "../../../data/lorekeeper.db");

mkdirSync(path.dirname(dbFile), { recursive: true });

const db = new DatabaseSync(dbFile);
const foldStoryText = (text: string) => text.normalize("NFC").toLowerCase();
db.function("fold_story_text", { deterministic: true }, (value) => typeof value === "string" ? foldStoryText(value) : "");

try {
  db.exec("PRAGMA journal_mode = WAL;");
} catch {
  // WAL is an optimisation; ignore filesystems that do not support it.
}

db.exec(`
  CREATE TABLE IF NOT EXISTS campaigns (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    setting TEXT NOT NULL DEFAULT '',
    tone TEXT NOT NULL DEFAULT '',
    premise TEXT NOT NULL DEFAULT '',
    summary TEXT NOT NULL DEFAULT '',
    join_code TEXT NOT NULL DEFAULT '',
    combat_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS players (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    token TEXT NOT NULL UNIQUE,
    seat_code TEXT NOT NULL DEFAULT '',
    character_id TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS characters (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    player_id TEXT,
    name TEXT NOT NULL,
    gender TEXT,
    ancestry TEXT NOT NULL DEFAULT '',
    class_name TEXT NOT NULL,
    level INTEGER NOT NULL DEFAULT 1,
    xp INTEGER NOT NULL DEFAULT 0,
    slots_used_json TEXT NOT NULL DEFAULT '[]',
    prepared_spells_json TEXT NOT NULL DEFAULT '[]',
    asi_taken INTEGER NOT NULL DEFAULT 0,
    feats_json TEXT NOT NULL DEFAULT '[]',
    abilities_json TEXT NOT NULL,
    max_hp INTEGER NOT NULL,
    hp INTEGER NOT NULL,
    ac INTEGER NOT NULL,
    proficiency_bonus INTEGER NOT NULL,
    skills_json TEXT NOT NULL,
    expertise_json TEXT,
    notes TEXT NOT NULL DEFAULT '',
    backstory TEXT NOT NULL DEFAULT '',
    profile_json TEXT,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS story_turns (
    campaign_id TEXT PRIMARY KEY, data TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    campaign_id TEXT NOT NULL,
    role TEXT NOT NULL,
    author_id TEXT,
    author_name TEXT,
    content TEXT NOT NULL,
    narration_json TEXT,
    tool_events_json TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_characters_campaign ON characters(campaign_id);
  CREATE INDEX IF NOT EXISTS idx_players_campaign ON players(campaign_id);
  CREATE INDEX IF NOT EXISTS idx_messages_campaign ON messages(campaign_id, created_at);
`);

type Row = Record<string, unknown>;

/** Adds a column if an older database from the solo prototype is present. */
function ensureColumn(table: string, column: string, definition: string): void {
  const columns = db
    .prepare(`PRAGMA table_info(${table})`)
    .all() as unknown as Row[];
  if (!columns.some((row) => str(row, "name") === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  }
}

ensureColumn("campaigns", "join_code", "join_code TEXT NOT NULL DEFAULT ''");
ensureColumn("campaigns", "play_json", "play_json TEXT");
ensureColumn("characters", "player_id", "player_id TEXT");
ensureColumn("characters", "xp", "xp INTEGER NOT NULL DEFAULT 0");
ensureColumn("characters", "life_json", "life_json TEXT");
ensureColumn("characters", "supplies_json", "supplies_json TEXT");
ensureColumn("characters", "start_json", "start_json TEXT");
ensureColumn("characters", "lineage_json", "lineage_json TEXT");
ensureColumn("characters", "profile_json", "profile_json TEXT");
ensureColumn("characters", "gender", "gender TEXT");
ensureColumn("characters", "cantrips_json", "cantrips_json TEXT");
ensureColumn("characters", "expertise_json", "expertise_json TEXT");
ensureColumn("characters", "martial_training_json", "martial_training_json TEXT");
ensureColumn("characters", "divine_domain", "divine_domain TEXT");
ensureColumn(
  "characters",
  "slots_used_json",
  "slots_used_json TEXT NOT NULL DEFAULT '[]'",
);
ensureColumn(
  "characters",
  "prepared_spells_json",
  "prepared_spells_json TEXT NOT NULL DEFAULT '[]'",
);
ensureColumn(
  "characters",
  "asi_taken",
  "asi_taken INTEGER NOT NULL DEFAULT 0",
);
ensureColumn(
  "characters",
  "feats_json",
  "feats_json TEXT NOT NULL DEFAULT '[]'",
);
ensureColumn("messages", "author_id", "author_id TEXT");
ensureColumn("messages", "author_name", "author_name TEXT");
ensureColumn("messages", "narration_json", "narration_json TEXT");
ensureColumn("messages", "combat_turn_json", "combat_turn_json TEXT");
ensureColumn("messages", "player_roll_by", "player_roll_by TEXT");
ensureColumn("messages", "shared_scene", "shared_scene INTEGER");
ensureColumn("messages", "private_to_json", "private_to_json TEXT");
ensureColumn("messages", "scene_image", "scene_image BLOB");
ensureColumn("messages", "scene_image_saved_at", "scene_image_saved_at INTEGER");
ensureColumn("players", "seat_code", "seat_code TEXT NOT NULL DEFAULT ''");

db.exec(`
  CREATE INDEX IF NOT EXISTS idx_players_seat ON players(campaign_id, seat_code);
  CREATE INDEX IF NOT EXISTS idx_messages_scene_images ON messages(scene_image_saved_at)
    WHERE scene_image IS NOT NULL;
`);

backfillSeatCodes();

function str(row: Row, key: string): string {
  const value = row[key];
  if (value == null) return "";
  return typeof value === "string" ? value : String(value);
}

function nullableStr(row: Row, key: string): string | null {
  const value = row[key];
  return typeof value === "string" && value ? value : null;
}

function num(row: Row, key: string): number {
  const value = row[key];
  return typeof value === "number" ? value : Number(value ?? 0);
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== "string" || !value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}

function rowToCampaign(row: Row): Campaign {
  return {
    id: str(row, "id"),
    name: str(row, "name"),
    setting: str(row, "setting"),
    tone: str(row, "tone"),
    premise: str(row, "premise"),
    summary: str(row, "summary"),
    joinCode: str(row, "join_code"),
    createdAt: str(row, "created_at"),
    updatedAt: str(row, "updated_at"),
  };
}

function rowToPlayer(row: Row): Player {
  return {
    id: str(row, "id"),
    campaignId: str(row, "campaign_id"),
    name: str(row, "name"),
    role: (str(row, "role") === "dm" ? "dm" : "player") as PlayerRole,
    characterId: nullableStr(row, "character_id"),
    createdAt: str(row, "created_at"),
  };
}

function rowToCharacter(row: Row): Character {
  const life = parseJson<LifeState | null>(row.life_json, null);
  const supplies = upgradeEquipment(parseJson(row.supplies_json, null)) as CharacterSupplies | null;
  const lineage = parseJson<Character["lineage"]>(row.lineage_json, undefined);
  const profile = parseJson<Character["profile"]>(row.profile_json, undefined);
  const expertise = parseJson<Character["expertise"]>(row.expertise_json, undefined);
  const martialTraining = parseJson<Character["martialTraining"]>(row.martial_training_json, undefined);
  const { data: gender } = CharacterGenderSchema.safeParse(row.gender);
  return {
    id: str(row, "id"),
    campaignId: str(row, "campaign_id"),
    playerId: nullableStr(row, "player_id"),
    name: str(row, "name"),
    ...(gender && { gender }),
    ancestry: str(row, "ancestry"),
    ...(lineage && { lineage }),
    className: str(row, "class_name") as ClassName,
    level: num(row, "level"),
    xp: num(row, "xp"),
    slotsUsed: parseJson<number[]>(row.slots_used_json, []),
    preparedSpells: parseJson<SpellKey[]>(row.prepared_spells_json, []),
    cantrips: row.cantrips_json ? parseJson<SpellKey[] | undefined>(row.cantrips_json, undefined) : undefined,
    asiTaken: num(row, "asi_taken"),
    feats: parseJson<FeatKey[]>(row.feats_json, []),
    abilities: parseJson<AbilityScores>(row.abilities_json, {
      str: 10,
      dex: 10,
      con: 10,
      int: 10,
      wis: 10,
      cha: 10,
    }),
    maxHp: num(row, "max_hp"),
    hp: num(row, "hp"),
    ...(life && { life }),
    ...(supplies && { supplies }),
    ac: num(row, "ac"),
    proficiencyBonus: num(row, "proficiency_bonus"),
    skills: parseJson<Skill[]>(row.skills_json, []),
    ...(expertise && { expertise }),
    ...(martialTraining && { martialTraining }),
    ...(row.divine_domain === "life" && { divineDomain: "life" }),
    notes: str(row, "notes"),
    backstory: str(row, "backstory"),
    ...(profile && { profile }),
    createdAt: str(row, "created_at"),
  };
}

function rowToMessage(row: Row): ChatMessage {
  const role = str(row, "role") === "user" ? "user" : "assistant";
  const content = str(row, "content");
  const toolEvents = parseJson<ToolEvent[]>(row.tool_events_json, []);
  const combatTurn = CombatLogTurnSchema.safeParse(parseJson(row.combat_turn_json, null)).data;
  const playerRollBy = nullableStr(row, "player_roll_by");
  let narration: string[] | undefined;
  let displayContent = content;
  if (role === "assistant") {
    narration = row.narration_json === null ? legacyNarration(content, toolEvents) : parseJson<string[]>(row.narration_json, []);
    if (narration.length) {
      displayContent = fixSentenceSpacing(content);
      if (displayContent !== content && row.narration_json !== null) narration = narration.map(fixSentenceSpacing);
    }
  }
  return {
    id: str(row, "id"),
    campaignId: str(row, "campaign_id"),
    role,
    authorId: nullableStr(row, "author_id"),
    authorName: nullableStr(row, "author_name"),
    content: displayContent,
    ...(row.private_to_json !== null && { privateTo: parseJson<string[]>(row.private_to_json, []) }),
    ...(row.has_scene_image === 1 && { hasSceneImage: true }),
    ...(narration && { narration }),
    ...(combatTurn && { combatTurn }),
    ...(playerRollBy && { playerRollBy }),
    ...(row.shared_scene === 1 && {sharedScene:true}),
    toolEvents,
    createdAt: str(row, "created_at"),
  };
}

/* ------------------------------------------------------------------ */
/* Campaigns                                                           */
/* ------------------------------------------------------------------ */

const JOIN_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode(length: number): string {
  let code = "";
  for (let index = 0; index < length; index += 1) {
    code += JOIN_ALPHABET[randomInt(JOIN_ALPHABET.length)];
  }
  return code;
}

export function uniqueJoinCode(): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const code = randomCode(5);
    if (!getCampaignByJoinCode(code)) return code;
  }
  throw new Error("Could not allocate a join code. Try again.");
}

/** Seat codes are unique within a campaign and used to reclaim a lost seat. */
export function uniqueSeatCode(campaignId: string): string {
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const code = randomCode(6);
    if (!getPlayerBySeatCode(campaignId, code)) return code;
  }
  throw new Error("Could not allocate a seat recovery code. Try again.");
}

export function listCampaigns(): Campaign[] {
  const rows = db
    .prepare("SELECT * FROM campaigns ORDER BY updated_at DESC")
    .all() as unknown as Row[];
  return rows.map(rowToCampaign);
}

export function getCampaign(id: string): Campaign | null {
  const row = db
    .prepare("SELECT * FROM campaigns WHERE id = ?")
    .get(id) as unknown as Row | undefined;
  return row ? rowToCampaign(row) : null;
}

export function getCampaignByJoinCode(code: string): Campaign | null {
  const row = db
    .prepare("SELECT * FROM campaigns WHERE join_code = ?")
    .get(code.trim().toUpperCase()) as unknown as Row | undefined;
  return row ? rowToCampaign(row) : null;
}

export function insertCampaign(campaign: Campaign, combat: CombatState | null): void {
  db.prepare(
    `INSERT INTO campaigns
      (id, name, setting, tone, premise, summary, join_code, combat_json, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    campaign.id,
    campaign.name,
    campaign.setting,
    campaign.tone,
    campaign.premise,
    campaign.summary,
    campaign.joinCode,
    combat ? JSON.stringify(updateGrapples(combat)) : null,
    campaign.createdAt,
    campaign.updatedAt,
  );
}

export function touchCampaign(id: string): void {
  db.prepare("UPDATE campaigns SET updated_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    id,
  );
}

export function updateCampaignPremise(id:string,premise:string):void {
  db.prepare("UPDATE campaigns SET premise = ? WHERE id = ?").run(premise,id);
}

export function updateCampaignSummary(id: string, summary: string): void {
  db.prepare("UPDATE campaigns SET summary = ?, updated_at = ? WHERE id = ?").run(
    summary,
    new Date().toISOString(),
    id,
  );
}

export function getCampaignPlay(id: string): CampaignPlay {
  const row = db.prepare("SELECT play_json FROM campaigns WHERE id = ?").get(id);
  const play = parseJson<CampaignPlay>(row?.play_json, {
    plan: null,
    session: { number: 1, status: "active", decision: null },
  });
  // Older saves stored a single target without a responder list or answers.
  if (play.session.decision && !play.session.decision.answers) {
    play.session = CampaignSessionSchema.parse(play.session);
  }
  if(play.plan?.prepared) {
    includePreparedDetails(play.plan.prepared.id,play.plan);
    const d=play.session.decision;
    if(d?.suggestions.length)
      restoreExplorationMenu(play,[...d.partyPlayerIds,...d.rotation?.followerIds??[]]);
  }
  return play;
}

export function saveCampaignPlay(id: string, play: CampaignPlay): void {
  const write = () => {
    if (play.progress) {
      const previous = getCampaignPlay(id);
      const before = previous.progress;
      if (previous.session.storyRun === play.session.storyRun) advanceDevelopments(play, before);
      journalGraph(previous,play);
      const now = play.progress.elapsedMinutes + (play.progress.activityMinutes ?? 0);
      if (now > (before?.elapsedMinutes ?? 0) + (before?.activityMinutes ?? 0)) {
        for (const hero of getCharacters(id)) {
          const updated = before ? finishRecoveryClock(hero, before, now) : expireExplorationWildShape(hero, now);
          if (updated !== hero) updateCharacter(updated);
        }
      }
    }
    db.prepare("UPDATE campaigns SET play_json = ?, updated_at = ? WHERE id = ?").run(JSON.stringify(play), new Date().toISOString(), id);
  };
  if (db.isTransaction || !play.progress) write();
  else inTransaction(write);
}

export function deleteCampaign(id: string): void {
  clearStoryTurn(id);
  deleteCampaignMessages(id);
  db.prepare("DELETE FROM characters WHERE campaign_id = ?").run(id);
  db.prepare("DELETE FROM players WHERE campaign_id = ?").run(id);
  db.prepare("DELETE FROM campaigns WHERE id = ?").run(id);
}

/* ------------------------------------------------------------------ */
/* Players                                                             */
/* ------------------------------------------------------------------ */

export function getPlayers(campaignId: string): Player[] {
  const rows = db
    .prepare(
      `SELECT * FROM players WHERE campaign_id = ?
       ORDER BY CASE role WHEN 'dm' THEN 0 ELSE 1 END, created_at ASC, rowid ASC`,
    )
    .all(campaignId) as unknown as Row[];
  return rows.map(rowToPlayer);
}

export function getPlayerById(id: string): Player | null {
  const row = db
    .prepare("SELECT * FROM players WHERE id = ?")
    .get(id) as unknown as Row | undefined;
  return row ? rowToPlayer(row) : null;
}

export function getPlayerByToken(token: string): Player | null {
  const row = db
    .prepare("SELECT * FROM players WHERE token = ?")
    .get(token) as unknown as Row | undefined;
  return row ? rowToPlayer(row) : null;
}

export function getPlayerBySeatCode(
  campaignId: string,
  seatCode: string,
): Player | null {
  const row = db
    .prepare("SELECT * FROM players WHERE campaign_id = ? AND seat_code = ?")
    .get(campaignId, seatCode.trim().toUpperCase()) as unknown as
    | Row
    | undefined;
  return row ? rowToPlayer(row) : null;
}

export function getPlayerSeatCode(playerId: string): string | null {
  const row = db
    .prepare("SELECT seat_code FROM players WHERE id = ?")
    .get(playerId) as unknown as { seat_code?: unknown } | undefined;
  return row ? nullableStr(row, "seat_code") : null;
}

export function getSeats(campaignId: string): SeatInfo[] {
  const rows = db
    .prepare(
      `SELECT id, name, role, seat_code FROM players WHERE campaign_id = ?
       ORDER BY CASE role WHEN 'dm' THEN 0 ELSE 1 END, created_at ASC`,
    )
    .all(campaignId) as unknown as Row[];
  return rows.map((row) => ({
    playerId: str(row, "id"),
    name: str(row, "name"),
    role: (str(row, "role") === "dm" ? "dm" : "player") as PlayerRole,
    seatCode: str(row, "seat_code"),
  }));
}

export function insertPlayer(
  player: Player,
  token: string,
  seatCode: string,
): void {
  db.prepare(
    `INSERT INTO players
      (id, campaign_id, name, role, token, seat_code, character_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    player.id,
    player.campaignId,
    player.name,
    player.role,
    token,
    seatCode,
    player.characterId,
    player.createdAt,
  );
}

export function setPlayerCharacter(
  playerId: string,
  characterId: string | null,
): void {
  db.prepare("UPDATE players SET character_id = ? WHERE id = ?").run(
    characterId,
    playerId,
  );
}

export function setPlayerName(playerId: string, name: string): void {
  db.prepare("UPDATE players SET name = ? WHERE id = ?").run(name, playerId);
}

export function setPlayerToken(playerId: string, token: string): void {
  db.prepare("UPDATE players SET token = ? WHERE id = ?").run(token, playerId);
}

export function setPlayerSeatCode(playerId: string, seatCode: string): void {
  db.prepare("UPDATE players SET seat_code = ? WHERE id = ?").run(
    seatCode,
    playerId,
  );
}

export function deletePlayer(playerId: string): void {
  db.prepare("DELETE FROM players WHERE id = ?").run(playerId);
}

function backfillSeatCodes(): void {
  const rows = db
    .prepare("SELECT id, campaign_id FROM players WHERE seat_code = ''")
    .all() as unknown as Row[];
  for (const row of rows) {
    const id = str(row, "id");
    const campaignId = str(row, "campaign_id");
    setPlayerSeatCode(id, uniqueSeatCode(campaignId));
  }
}

/* ------------------------------------------------------------------ */
/* Combat                                                              */
/* ------------------------------------------------------------------ */

export function getCombat(campaignId: string): CombatState | null {
  const row = db
    .prepare("SELECT combat_json FROM campaigns WHERE id = ?")
    .get(campaignId) as unknown as { combat_json?: unknown } | undefined;
  if (!row) return null;
  const combat = parseJson<CombatState | null>(row.combat_json, null);
  if (!combat?.active) return combat;
  if (!combat.combatants.some((actor) => actor.kind === "pc" &&
    (actor.heavilyEncumbered || actor.evasion === undefined || actor.blindsense === undefined || actor.elusive === undefined ||
      actor.purityOfBody === undefined || actor.divineHealth === undefined || actor.auraOfCourage === undefined ||
      actor.devotionLevel === undefined || actor.diamondSoulBonus === undefined || actor.landsStride === undefined || actor.thiefLevel === undefined ||
      actor.escapeTheHorde === undefined || actor.steelWill === undefined || actor.strengthCheckFloor === undefined || actor.dangerSense === undefined || actor.mindlessRage === undefined ||
      actor.feralSenses === undefined || actor.protectionAura === undefined || actor.lineage === undefined))) return reconcileDevotion(combat);
  const heroes = new Map(getCharacters(campaignId).map((character) => [character.id, character]));
  return reconcileDevotion({ ...combat, combatants: combat.combatants.map((actor) => {
    const character = actor.kind === "pc" ? heroes.get(actor.id) : undefined;
    if (!character) return actor;
    const features = combatClassFeatures(character);
    const immune = features.purityOfBody ? clearCombatConditions(actor, ["poisoned", "diseased"]).actor :
      features.divineHealth ? clearCombatConditions(actor, ["diseased"]).actor : actor;
    return { ...immune, ...features, lineage: character.lineage ?? null,
      ...(features.relentlessRageAttempts !== undefined && !actor.wildShape && { battlefieldSaves: battlefieldSaves(character, actor) }),
      ...(character.supplies?.variantEncumbrance && { speed: walkingSpeedFor(character),
        heavilyEncumbered: encumbrancePenalty(character) === 20 ? true as const : undefined }),
      relentlessEnduranceSpent: actor.relentlessEnduranceSpent ?? character.supplies?.relentlessEnduranceSpent };
  }) });
}

export function saveCombat(campaignId: string, combat: CombatState | null): void {
  db.prepare(
    "UPDATE campaigns SET combat_json = ?, updated_at = ? WHERE id = ?",
  ).run(
    combat ? JSON.stringify(updateGrapples(combat)) : null,
    new Date().toISOString(),
    campaignId,
  );
}

export function carryGhostPossessionImmunities(play: CampaignPlay, closing: CombatState): CampaignPlay {
  const progress = campaignProgress(play);
  const records = recordGhostPossessionImmunities(progress.ghostPossessionImmunities ?? [], closing,
    progress.elapsedMinutes + (progress.activityMinutes ?? 0));
  if (!records.length && !progress.ghostPossessionImmunities?.length) return play;
  return { ...play, progress: { ...progress, revision: progress.revision + 1, ghostPossessionImmunities: records.length ? records : undefined } };
}

/* ------------------------------------------------------------------ */
/* Characters                                                          */
/* ------------------------------------------------------------------ */

export function getCharacters(campaignId: string): Character[] {
  const rows = db
    .prepare("SELECT * FROM characters WHERE campaign_id = ? ORDER BY created_at ASC")
    .all(campaignId) as unknown as Row[];
  return rows.map(rowToCharacter);
}

export function getCharacterById(id: string): Character | null {
  const row = db
    .prepare("SELECT * FROM characters WHERE id = ?")
    .get(id) as unknown as Row | undefined;
  return row ? rowToCharacter(row) : null;
}

export function getCharacterStart(id:string): CharacterStart | undefined {
  const row=db.prepare("SELECT start_json FROM characters WHERE id = ?").get(id);
  return row?.start_json ? CharacterStartSchema.parse(JSON.parse(String(row.start_json))) : undefined;
}

export function insertCharacter(character: Character, start?:CharacterStart): void {
  db.prepare(
    `INSERT INTO characters
      (id, campaign_id, player_id, name, gender, ancestry, class_name, level, xp, slots_used_json, prepared_spells_json, asi_taken, feats_json, abilities_json,
       max_hp, hp, life_json, supplies_json, ac, proficiency_bonus, skills_json, notes, backstory, profile_json, created_at, lineage_json, cantrips_json, expertise_json, martial_training_json, divine_domain, start_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    character.id,
    character.campaignId,
    character.playerId,
    character.name,
    character.gender ?? null,
    character.ancestry,
    character.className,
    character.level,
    character.xp,
    JSON.stringify(character.slotsUsed),
    JSON.stringify(character.preparedSpells),
    character.asiTaken,
    JSON.stringify(character.feats),
    JSON.stringify(character.abilities),
    character.maxHp,
    character.hp,
    character.life ? JSON.stringify(character.life) : null,
    character.supplies ? JSON.stringify(character.supplies) : null,
    character.ac,
    character.proficiencyBonus,
    JSON.stringify(character.skills),
    character.notes,
    character.backstory,
    character.profile ? JSON.stringify(character.profile) : null,
    character.createdAt,
    character.lineage ? JSON.stringify(character.lineage) : null,
    character.cantrips ? JSON.stringify(character.cantrips) : null,
    character.expertise ? JSON.stringify(character.expertise) : null,
    character.martialTraining ? JSON.stringify(character.martialTraining) : null,
    character.divineDomain ?? null,
    start ? JSON.stringify(CharacterStartSchema.parse(start)) : null,
  );
}

export function deleteCharacter(characterId: string): void {
  db.prepare("DELETE FROM characters WHERE id = ?").run(characterId);
}

export function updateCharacter(character: Character): void {
  if (character.life?.status === "dead" && character.supplies?.pactBondId) {
    const supplies = character.supplies;
    character = { ...character, supplies: { ...supplies, revision: supplies.revision + 1,
      pactBondId: undefined, conjuredPactWeapon: undefined } };
  }
  if (character.life?.status === "dead" && character.supplies?.pactTome && !character.supplies.shadowsLost) {
    const supplies = character.supplies;
    character = { ...character, supplies: { ...supplies, revision: supplies.revision + 1,
      shadowsLost: true, ancientRituals: supplies.ancientRituals?.slice(0, 2) } };
  }
  db.prepare(
    `UPDATE characters SET
      player_id = ?, name = ?, gender = ?, ancestry = ?, class_name = ?, level = ?, xp = ?, slots_used_json = ?, prepared_spells_json = ?, asi_taken = ?, feats_json = ?, abilities_json = ?,
       max_hp = ?, hp = ?, life_json = ?, supplies_json = ?, ac = ?, proficiency_bonus = ?, skills_json = ?,
         notes = ?, backstory = ?, profile_json = ?, lineage_json = ?, cantrips_json = ?, expertise_json = ?, martial_training_json = ?, divine_domain = ?
     WHERE id = ?`,
  ).run(
    character.playerId,
    character.name,
    character.gender ?? null,
    character.ancestry,
    character.className,
    character.level,
    character.xp,
    JSON.stringify(character.slotsUsed),
    JSON.stringify(character.preparedSpells),
    character.asiTaken,
    JSON.stringify(character.feats),
    JSON.stringify(character.abilities),
    character.maxHp,
    character.hp,
    character.life ? JSON.stringify(character.life) : null,
    character.supplies ? JSON.stringify(character.supplies) : null,
    character.ac,
    character.proficiencyBonus,
    JSON.stringify(character.skills),
    character.notes,
    character.backstory,
     character.profile ? JSON.stringify(character.profile) : null,
     character.lineage ? JSON.stringify(character.lineage) : null,
     character.cantrips ? JSON.stringify(character.cantrips) : null,
    character.expertise ? JSON.stringify(character.expertise) : null,
    character.martialTraining ? JSON.stringify(character.martialTraining) : null,
    character.divineDomain ?? null,
    character.id,
  );
}

/* ------------------------------------------------------------------ */
/* Messages                                                            */
/* ------------------------------------------------------------------ */

const messageColumns = `id, campaign_id, role, author_id, author_name, content,
  narration_json, combat_turn_json, tool_events_json, created_at, private_to_json, player_roll_by, shared_scene,
  scene_image IS NOT NULL AS has_scene_image`;

export const sceneImageLifetimeMs = 24 * 60 * 60 * 1000;
const sceneImageSavedAt = "coalesce(scene_image_saved_at, unixepoch(created_at) * 1000, 0)";

export function deleteCampaignMessages(campaignId: string): void {
  clearStoryTurn(campaignId);
  db.prepare("DELETE FROM messages WHERE campaign_id = ?").run(campaignId);
}

export function getMessages(campaignId: string): ChatMessage[] {
  const rows = db
    .prepare(
      `SELECT ${messageColumns} FROM messages WHERE campaign_id = ? ORDER BY created_at ASC, rowid ASC`,
    )
    .all(campaignId) as unknown as Row[];
  return rows.map(rowToMessage);
}

// Combat logs already record which names were public at the time. Don't infer
// discoveries from encounter plans, current stats, or private messages.
export function publicEnemyNames(campaignId: string): string[] {
  const rows = db.prepare(`
    SELECT DISTINCT enemy.value AS name
    FROM messages, json_each(messages.combat_turn_json, '$.enemyNames') AS enemy
    WHERE messages.campaign_id = ? AND messages.private_to_json IS NULL
      AND messages.role = 'assistant' AND enemy.type = 'text'
    ORDER BY name COLLATE NOCASE
  `).all(campaignId);
  return rows.map(row => String(row.name));
}

export function getStoryPage(
  campaignId: string, viewer: Pick<Player, "id" | "role"> | null, limit: number,
  before?: string, search?: string, around?: string,
) {
  const visible = viewer?.role === "dm" ? "" : viewer
    ? `AND (private_to_json IS NULL OR EXISTS (
         SELECT 1 FROM json_each(private_to_json) WHERE value = ?
       ))`
    : "AND private_to_json IS NULL";
  const visibilityArgs = viewer && viewer.role !== "dm" ? [viewer.id] : [];
  const base = `SELECT ${messageColumns} FROM messages WHERE campaign_id = ? ${visible}`;
  const anchor = `(SELECT created_at, rowid FROM messages WHERE campaign_id = ? AND id = ? ${visible})`;
  if (around) {
    const args = [campaignId, ...visibilityArgs, campaignId, around, ...visibilityArgs, 5];
    const earlier = db.prepare(`${base} AND (created_at, rowid) < ${anchor} ORDER BY created_at DESC, rowid DESC LIMIT ?`)
      .all(...args) as unknown as Row[];
    const following = db.prepare(`${base} AND (created_at, rowid) >= ${anchor} ORDER BY created_at ASC, rowid ASC LIMIT ?`)
      .all(...args) as unknown as Row[];
    return { messages: [...earlier.reverse(), ...following].map(rowToMessage), olderCursor: null };
  }
  const cursor = before ? `AND (created_at, rowid) < ${anchor}` : "";
  const matching = search ? `AND (
    instr(fold_story_text(content), ?) > 0 OR instr(fold_story_text(author_name), ?) > 0 OR EXISTS (
      SELECT 1 FROM json_each(narration_json) WHERE instr(fold_story_text(value), ?) > 0
    )
  )` : "";
  const terms = search ? Array<string>(3).fill(foldStoryText(search)) : [];
  const rows = db.prepare(
    `${base} ${cursor} ${matching} ORDER BY created_at DESC, rowid DESC LIMIT ?`,
  ).all(campaignId, ...visibilityArgs, ...(before ? [campaignId, before, ...visibilityArgs] : []), ...terms, limit + 1) as unknown as Row[];
  const page = rows.slice(0, limit).reverse().map(rowToMessage);
  return { messages: page, olderCursor: rows.length > limit ? page[0]!.id : null };
}

/** Keep the narrative leading into a long fight available even beyond the story page. */
export function getPublicStoryBeats(campaignId: string, subgroup: string[] = []): ChatMessage[] {
  const rows = db.prepare(
    `SELECT ${messageColumns} FROM messages
     WHERE campaign_id = ? AND (private_to_json IS NULL OR (
       private_to_json = ? AND EXISTS (SELECT 1 FROM json_each(tool_events_json)
         WHERE json_extract(value, '$.name') = 'start_combat')
     )) AND role = 'assistant'
       AND combat_turn_json IS NULL AND json_array_length(narration_json) > 0
     ORDER BY created_at DESC, rowid DESC LIMIT 2`,
  ).all(campaignId, JSON.stringify(subgroup)) as unknown as Row[];
  return rows.reverse().map(rowToMessage);
}

/** Reserve room for the story even if a fight spans several transcript pages. */
export function getRecapHistory(campaignId: string, since?: string): ChatMessage[] {
  const rows = db.prepare(`SELECT ${messageColumns} FROM messages WHERE rowid IN (
    SELECT seq FROM (SELECT rowid AS seq, combat_turn_json IS NOT NULL AS combat, row_number() OVER (
      PARTITION BY combat_turn_json IS NOT NULL ORDER BY created_at DESC, rowid DESC
    ) AS rank FROM messages WHERE campaign_id = ? AND private_to_json IS NULL
      AND role = 'assistant' AND created_at >= ?
      AND (combat_turn_json IS NULL OR json_array_length(narration_json) > 0
           OR instr(tool_events_json, '"encounter_aftermath"') > 0)
    ) WHERE rank <= CASE WHEN combat THEN 6 ELSE 44 END
  ) ORDER BY created_at, rowid`)
    .all(campaignId, since ?? "") as unknown as Row[];
  return rows.map(rowToMessage);
}

export function getMessage(campaignId: string, id: string): ChatMessage | null {
  const row = db.prepare(`SELECT ${messageColumns} FROM messages WHERE id = ? AND campaign_id = ?`).get(id, campaignId) as Row | undefined;
  return row ? rowToMessage(row) : null;
}

export function wonStoryClimax(campaignId: string): boolean {
  return !!db.prepare(`SELECT 1 FROM messages
    WHERE campaign_id = ? AND role = 'assistant'
      AND instr(tool_events_json, '"storyClimax"') > 0 AND EXISTS (
      SELECT 1 FROM json_each(tool_events_json) WHERE json_extract(value, '$.name') = 'encounter_aftermath'
        AND json_extract(value, '$.result.outcome') = 'victory'
        AND json_extract(value, '$.result.storyClimax') = 1
    ) LIMIT 1`).get(campaignId);
}

export function getLootMessages(campaignId: string): ChatMessage[] {
  const rows = db.prepare(
    `SELECT ${messageColumns} FROM messages WHERE campaign_id = ? AND role = 'assistant'
      AND EXISTS (SELECT 1 FROM json_each(tool_events_json) WHERE json_extract(value, '$.name') = 'encounter_loot')
      ORDER BY created_at DESC, rowid DESC`,
  ).all(campaignId) as unknown as Row[];
  return rows.map(rowToMessage);
}

export function updateMessageToolEvents(message: ChatMessage): void {
  db.prepare("UPDATE messages SET tool_events_json = ? WHERE campaign_id = ? AND id = ?")
    .run(JSON.stringify(message.toolEvents), message.campaignId, message.id);
}

export function saveMessageNarration(message: ChatMessage): boolean {
  return db.prepare(
    "UPDATE messages SET content = ?, narration_json = ? WHERE campaign_id = ? AND id = ?",
  ).run(message.content, JSON.stringify(message.narration), message.campaignId, message.id).changes === 1;
}

export function getSceneImage(campaignId: string, messageId: string): Buffer | null {
  const row = db.prepare(
    `SELECT scene_image FROM messages
     WHERE id = ? AND campaign_id = ? AND role = 'assistant' AND private_to_json IS NULL
       AND ${sceneImageSavedAt} > ?`,
  ).get(messageId, campaignId, Date.now() - sceneImageLifetimeMs);
  return row?.scene_image instanceof Uint8Array ? Buffer.from(row.scene_image) : null;
}

export function saveSceneImage(campaignId: string, messageId: string, image: Buffer): boolean {
  const result = db.prepare(
    "UPDATE messages SET scene_image = ?, scene_image_saved_at = ? WHERE id = ? AND campaign_id = ? AND scene_image IS NULL",
  ).run(image, Date.now(), messageId, campaignId);
  return result.changes === 1;
}

export function expireSceneImages(now = Date.now()): { campaign_id: string; id: string }[] {
  return db.prepare(
    `UPDATE messages SET scene_image = NULL, scene_image_saved_at = NULL
     WHERE scene_image IS NOT NULL AND ${sceneImageSavedAt} <= ?
     RETURNING campaign_id, id`,
  ).all(now - sceneImageLifetimeMs) as { campaign_id: string; id: string }[];
}

export function insertMessage(message: ChatMessage, sceneImage?: Buffer): void {
  db.prepare(
    `INSERT INTO messages
      (id, campaign_id, role, author_id, author_name, content, narration_json, combat_turn_json, tool_events_json, created_at, private_to_json, player_roll_by, shared_scene, scene_image)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    message.id,
    message.campaignId,
    message.role,
    message.authorId,
    message.authorName,
    message.content,
    message.narration ? JSON.stringify(message.narration) : null,
    message.combatTurn ? JSON.stringify(message.combatTurn) : null,
    JSON.stringify(message.toolEvents),
    message.createdAt,
    message.privateTo ? JSON.stringify(message.privateTo) : null,
    message.playerRollBy ?? null,
    message.sharedScene ? 1 : null,
    sceneImage ?? null,
  );
}

export function newId(): string {
  return randomUUID();
}

export type PendingStoryTurn = {
  id: string; round?: SkillCheckRound; privateTo?: string[]; operations: ToolEvent[];
  direction?: string; phase: "submitted" | "executed" | "validated";
  message?: ChatMessage; play?: CampaignPlay; handoff?: ChatMessage;
  next?: { input: RequestDecisionInput; automatic: boolean; purpose?: string; focus?: string; situation?: string };
};
export function saveStoryTurn(id: string, turn: PendingStoryTurn) {
  db.prepare("INSERT OR REPLACE INTO story_turns(campaign_id,data) VALUES (?,?)").run(id, JSON.stringify(turn));
}
export function pendingStoryTurn(id: string): PendingStoryTurn | undefined {
  const row = db.prepare("SELECT data FROM story_turns WHERE campaign_id=?").get(id);
  return row && JSON.parse(String(row.data));
}
export function clearStoryTurn(id: string) {
  db.prepare("DELETE FROM story_turns WHERE campaign_id=?").run(id);
}

export function inTransaction<T>(write: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = write();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

/** Called within the database upgrade or archive import transaction. */
export function upgradePrimalChampions(campaignId: string) {
  const upgrades = getCharacters(campaignId).filter(hero =>
    hero.className === "barbarian" && hero.level === 20 && !hero.supplies?.primalChampion);
  if (!upgrades.length) return;
  const combat = getCombat(campaignId);
  for (const hero of upgrades) {
    const updated = grantPrimalChampion(hero);
    updateCharacter(updated);
    const actor = combat?.active && combat.combatants.find(entry => entry.id === hero.id);
    if (!actor) continue;
    const gain = updated.maxHp - hero.maxHp;
    actor.strengthScore = actor.strengthCheckFloor = updated.abilities.str;
    const form = actor.wildShape;
    if (form) {
      if (form.normalHp) form.normalHp += gain;
      form.normalMaxHp += gain;
      form.normalAc = updated.ac;
      form.normalBattlefieldSaves = battlefieldSaves(updated);
    } else {
      if (actor.hp) actor.hp += gain;
      actor.maxHp += gain;
      actor.ac = updated.ac;
      actor.battlefieldSaves = battlefieldSaves(updated);
    }
  }
  if (combat?.active) saveCombat(campaignId, combat);
}

inTransaction(() => {
  const rows = db.prepare("SELECT DISTINCT campaign_id FROM characters WHERE class_name = 'barbarian' AND level = 20").all();
  for (const row of rows) upgradePrimalChampions(str(row, "campaign_id"));
});
