import { useEffect, useState, type FormEvent } from "react";
import {
  CAMPAIGN_LENGTHS,
  CAMPAIGN_LENGTH_LABELS,
  CampaignLengthSchema,
  CHRISTMAS_ADVENTURES,
  DEFAULT_CAMPAIGN_LEVEL_RANGE,
  DEFAULT_DECISION_LEADER_LIMIT,
  DEFAULT_ONE_OFF_HOURS,
  DEFAULT_PARTY_RANGE,
  DEFAULT_STORY_LANGUAGE,
  MAX_CAMPAIGN_PLAYERS,
  MAX_CHARACTER_LEVEL,
  MAX_SCENARIO_PROMPT_LENGTH,
  MIN_CAMPAIGN_PLAYERS,
  ONE_OFF_HOURS,
  PREPARED_ADVENTURES,
  OneOffHoursSchema,
  PLAYER_EXPERIENCE_LABELS,
  PlayerExperienceSchema,
  STORY_LANGUAGE_LABELS,
  StoryLanguageSchema,
  type CampaignCreationStage,
} from "@dnd/shared";
import type { StoredSession } from "../session";
import { toStoredSession } from "../session";
import { api } from "../api";
import Brand from "./Brand";
import ThemeSelect from "./ThemeSelect";
import "./campaign-source.css";
import { ATMOSPHERE_IDEAS, CAMPAIGN_TEMPLATE_GROUPS, CAMPAIGN_TEMPLATES, SETTING_IDEAS } from "./campaign-templates";

interface Props {
  onCreated: (session: StoredSession) => void;
  onCancel: () => void;
}

const CUSTOM_SCENARIO = "custom";
type Adventure = (typeof PREPARED_ADVENTURES)[number];

function supportedHours(entry: Adventure): readonly number[] {
  return "supportedHours" in entry ? entry.supportedHours : [entry.hours];
}

function useTableSettings(adventure?: Adventure) {
  const [hours, setHours] = useState(adventure?.hours ?? DEFAULT_ONE_OFF_HOURS);
  const [level, setLevel] = useState(String(adventure ? 3 : DEFAULT_CAMPAIGN_LEVEL_RANGE.min));
  const [min, setMin] = useState(String(adventure?.minPlayers ?? DEFAULT_PARTY_RANGE.min));
  const [max, setMax] = useState(String(adventure?.maxPlayers ?? DEFAULT_PARTY_RANGE.max));
  return { hours, setHours, level, setLevel, min, setMin, max, setMax };
}

function randomTemplate(excludeId?: string) {
  const choices = CAMPAIGN_TEMPLATES.filter(({ id }) => id !== excludeId);
  return choices[Math.floor(Math.random() * choices.length)];
}

const CREATION_PROGRESS = {
  starting: { percent: 5, message: "Sending your campaign brief…" },
  story: { percent: 8, message: "Writing the story and tracing what caused each event…" },
  editing: { percent: 15, message: "Checking motives, timelines and possible solutions…" },
  discoveries: { percent: 22, message: "Planning what the party can discover and how…" },
  drafting: { percent: 28, message: "Building scenes, actions and consequences…" },
  retrying: { percent: 85, message: "Rewriting the draft so it meets the campaign requirements…" },
  checking: { percent: 85, message: "Checking the campaign plan and encounter rosters…" },
  endings: { percent: 87, message: "Preparing consequences and endings…" },
  rehearsing: { percent: 90, message: "Testing the spoken clues and checking each route to the finale…" },
  reading: { percent: 93, message: "Checking what players can understand without the DM’s notes…" },
  saving: { percent: 95, message: "Saving your campaign and setting up the host seat…" },
} satisfies Record<CampaignCreationStage | "starting", { percent: number; message: string }>;

const ONE_OFF_PROGRESS:Partial<Record<keyof typeof CREATION_PROGRESS,string>> = {
  starting:"Sending your adventure brief…",
  drafting:"Writing the opening, characters and locations. This can take a few minutes.",
  checking:"Checking the adventure and balancing encounters for your party…",
  retrying:"Revising the adventure after a playability check…",
  saving:"Saving your adventure and preparing the table…",
};

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface BriefFieldProps {
  label: "Setting" | "Atmosphere";
  value: string;
  ideas: string[];
  templateValue?: string;
  onChange: (value: string) => void;
}

function BriefField({ label, value, ideas, templateValue, onChange }: BriefFieldProps) {
  const [editingCustom, setEditingCustom] = useState(false);
  const custom = editingCustom || (value !== "" && value !== templateValue && !ideas.includes(value));
  const fieldName = label.toLowerCase();

  return (
    <>
      <label className="field">
        <span>{label}{!templateValue && " (optional)"}</span>
        <select
          value={custom ? CUSTOM_SCENARIO : value}
          onChange={(event) => {
            const selected = event.target.value;
            setEditingCustom(selected === CUSTOM_SCENARIO);
            if (selected !== CUSTOM_SCENARIO) onChange(selected);
          }}
          required={!!templateValue}
        >
          <option value="" disabled={!!templateValue}>
            {templateValue ? `Choose a ${fieldName}` : "Let the DM decide"}
          </option>
          {templateValue && <option value={templateValue}>Template: {templateValue}</option>}
          {ideas.filter((idea) => idea !== templateValue).map((idea) => (
            <option key={idea} value={idea}>{idea}</option>
          ))}
          <option value={CUSTOM_SCENARIO}>Custom {fieldName}…</option>
        </select>
      </label>
      {custom && (
        <label className="field">
          <span>Custom {fieldName}</span>
          <input
            value={value}
            onChange={(event) => onChange(event.target.value)}
            maxLength={80}
            required={!!templateValue}
          />
        </label>
      )}
    </>
  );
}

export default function NewCampaign({ onCreated, onCancel }: Props) {
  const [name, setName] = useState("");
  const [template, setTemplate] = useState(randomTemplate);
  const [ready, setReady] = useState(true);
  const [adventure, setAdventure] = useState<Adventure>(CHRISTMAS_ADVENTURES[0]);
  const prepared = ready ? adventure : undefined;
  const [alternatePuzzles,setAlternatePuzzles]=useState(false);
  const flexible=prepared && "supportedHours" in prepared;
  const [flavor,setFlavor]=useState("");
  const [isCustom, setIsCustom] = useState(false);
  const [customBrief, setCustomBrief] = useState({ setting: "", tone: "", premise: "" });
  const [showHook, setShowHook] = useState(false);
  const [dmName, setDmName] = useState("");
  const [generatedLength, setLength] = useState<(typeof CAMPAIGN_LENGTHS)[number]>("one-off");
  const length = ready ? "one-off" : generatedLength;
  const readySettings = useTableSettings(adventure);
  const generatedSettings = useTableSettings();
  const { hours: oneOffHours, setHours: setOneOffHours, level: startingLevel, setLevel: setStartingLevel,
    min: minPlayers, setMin: setMinPlayers, max: maxPlayers, setMax: setMaxPlayers } = ready ? readySettings : generatedSettings;
  const [finalLevel, setFinalLevel] = useState<string | null>(null);
  const [storyLanguage, setStoryLanguage] = useState(DEFAULT_STORY_LANGUAGE);
  const [playerExperience, setPlayerExperience] = useState(() => PlayerExperienceSchema.parse("beginner"));
  const [decisionLeaderLimit, setDecisionLeaderLimit] = useState(String(DEFAULT_DECISION_LEADER_LIMIT));
  const [individualTurns,setIndividualTurns]=useState(true);
  const [stage, setStage] = useState<CampaignCreationStage | "starting" | null>(null);
  const [draftTime, setDraftTime] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const creating = stage !== null;
  const progress = stage ? CREATION_PROGRESS[stage] : null;
  const percent = stage === "drafting"
    ? Math.min(75, CREATION_PROGRESS.drafting.percent + draftTime)
    : progress?.percent;
  const brief = isCustom ? customBrief : template;
  const scenarioId = isCustom ? CUSTOM_SCENARIO : template.id;
  const templateDefaults = isCustom ? undefined : CAMPAIGN_TEMPLATES.find(({ id }) => id === template.id);

  const updateBrief = (field: "setting" | "tone" | "premise", value: string) => {
    if (isCustom) {
      setCustomBrief((draft) => ({ ...draft, [field]: value }));
    } else {
      setTemplate((draft) => ({ ...draft, [field]: value }));
    }
  };

  const selectAdventure = (entry: Adventure) => {
    setAdventure(entry);
    setAlternatePuzzles(false);
    setError(null);
    if (!supportedHours(entry).includes(oneOffHours)) setOneOffHours(entry.hours);
    if (!entry.levels.some(level => String(level) === startingLevel)) setStartingLevel("3");
    if (entry.maxPlayers !== adventure.maxPlayers || entry.minPlayers !== adventure.minPlayers) {
      setMinPlayers(String(entry.minPlayers));
      setMaxPlayers(String(entry.maxPlayers));
    }
  };

  const selectTemplate = (id: string) => {
    setShowHook(false);
    setError(null);
    if (id === CUSTOM_SCENARIO) {
      setIsCustom(true);
      return;
    }
    const selected = CAMPAIGN_TEMPLATES.find((option) => option.id === id);
    if (selected) {
      if (selected.id !== template.id) setTemplate(selected);
      setIsCustom(false);
    }
  };

  useEffect(() => {
    if (stage !== "drafting") return;
    // The model returns the whole draft at once. Reserve the later steps
    // for server milestones even if drafting takes longer than estimated.
    const timer = window.setInterval(() => setDraftTime((time) => Math.min(60, time + 1)), 3000);
    return () => window.clearInterval(timer);
  }, [stage]);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (creating) return;
    const setting = brief.setting.trim();
    const tone = brief.tone.trim();
    const prompt = brief.premise.trim();
    if (!prepared && (isCustom ? !prompt : !setting || !tone)) {
      setError(isCustom ? "Enter a custom scenario prompt." : "Enter a setting and atmosphere.");
      return;
    }
    const partyRange = { min: Number(minPlayers), max: Number(maxPlayers) };
    if (partyRange.min > partyRange.max) {
      setError("Maximum players must be at least the minimum.");
      return;
    }
    const levelRange = {
      min: Number(startingLevel),
      max: Number(length === "one-off" ? startingLevel : finalLevel ?? startingLevel),
    };
    if (levelRange.min > levelRange.max) {
      setError("Final level must be at least the starting level.");
      return;
    }
    setDraftTime(0);
    setStage("starting");
    setError(null);
    try {
      const { token, seatCode, state } = await api.createCampaign({
        name: name.trim() || undefined,
        ...(prepared ? {preparedAdventure:prepared.id,flavor:flavor.trim() || undefined,
          alternatePuzzles:flexible && alternatePuzzles ? true : undefined} : {
          setting: setting || undefined,
          tone: tone || undefined,
          premise: isCustom ? undefined : prompt || undefined,
          scenarioPrompt: isCustom ? prompt : undefined,
        }),
        dmName: dmName.trim() || undefined,
        length,
        oneOffHours: length === "one-off" ? oneOffHours : undefined,
        storyLanguage:prepared?.language ?? storyLanguage,
        playerExperience,
        decisionLeaderLimit: individualTurns ? "individual" : decisionLeaderLimit === "" ? "all" : Number(decisionLeaderLimit),
        partyRange,
        levelRange,
      }, setStage);
      onCreated(toStoredSession(state, token, seatCode));
    } catch (caught) {
      setError(errorMessage(caught));
      setStage(null);
    }
  };

  return (
    <div className="page form-page">
      <header className="topbar">
        <Brand compact />
        <div className="topbar-actions">
          <ThemeSelect />
          <button type="button" className="ghost-button" onClick={onCancel} disabled={creating}>
            ← Back
          </button>
        </div>
      </header>

      <main className="form-main">
        <form className="form-card" onSubmit={(event) => void submit(event)}>
          <p className="eyebrow">New campaign</p>
          <h1>Choose your adventure</h1>
          <div className="campaign-source" role="group" aria-label="Campaign type">
            <button type="button" aria-pressed={ready} disabled={creating}
              onClick={() => { setReady(true); setShowHook(false); setError(null); }}>
              <strong>Ready to play</strong>
              <span>Load a prepared adventure immediately.</span>
            </button>
            <button type="button" aria-pressed={!ready} disabled={creating}
              onClick={() => { setReady(false); setError(null); }}>
              <strong>Generate a campaign</strong>
              <span>Start from a template or write your own brief. Takes a few minutes.</span>
            </button>
          </div>
          {prepared ? <>
            <label className="field">
              <span>Campaign template</span>
              <select value={prepared.id} disabled={creating} onChange={(event) => {
                const entry = PREPARED_ADVENTURES.find(item => item.id === event.target.value);
                if (entry) selectAdventure(entry);
              }}>
                {PREPARED_ADVENTURES.map(({ id, title }) => <option key={id} value={id}>{title}</option>)}
              </select>
            </label>
            <div className="adventure-preview" aria-live="polite">
              <p>{prepared.description}</p>
              <small>{prepared.minPlayers}–{prepared.maxPlayers} players · Levels {prepared.levels[0]}–{prepared.levels.at(-1)} · {prepared.language==="children" ? "Family-friendly" : "Adult"}</small>
            </div>
          </> : <>
          <div className="campaign-template-picker">
            <label className="field">
              <span>Scenario template</span>
              <select value={scenarioId} onChange={(event) => selectTemplate(event.target.value)}>
                <option value={CUSTOM_SCENARIO}>Custom scenario</option>
                {CAMPAIGN_TEMPLATE_GROUPS.map((group) => (
                  <optgroup key={group.name} label={group.name}>
                    {group.templates.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>
            <button
              type="button"
              className="ghost-button"
              onClick={() => selectTemplate(randomTemplate(template.id).id)}
            >
              Surprise me
            </button>
          </div>
          <details className="setup-options" key={scenarioId} open={isCustom || undefined}>
          <summary>{isCustom ? "Describe your adventure" : "Customize the setting and story"}</summary>

          <BriefField
            key={`${scenarioId}-setting`}
            label="Setting"
            value={brief.setting}
            ideas={SETTING_IDEAS}
            templateValue={templateDefaults?.setting}
            onChange={(value) => updateBrief("setting", value)}
          />
          <BriefField
            key={`${scenarioId}-atmosphere`}
            label="Atmosphere"
            value={brief.tone}
            ideas={ATMOSPHERE_IDEAS}
            templateValue={templateDefaults?.tone}
            onChange={(value) => updateBrief("tone", value)}
          />

          {!isCustom && (
            <label className="campaign-hook-toggle">
              <input type="checkbox" checked={showHook} onChange={(event) => setShowHook(event.target.checked)} />
              Show campaign hook and story details (spoilers)
            </label>
          )}
          {(isCustom || showHook) && (
            <label className="field">
              <span>{isCustom ? "Custom scenario prompt" : "Story brief (optional)"}</span>
              <textarea
                value={brief.premise}
                onChange={(event) => updateBrief("premise", event.target.value)}
                rows={isCustom ? 5 : 4}
                maxLength={isCustom ? MAX_SCENARIO_PROMPT_LENGTH : 500}
                required={isCustom}
                placeholder={isCustom
                  ? "Where does the party begin? What is changing, and what should the adventure feel like?"
                  : "Private notes for the GM: where play begins, what's behind the trouble, and what choices might follow…"}
              />
            </label>
          )}

          </details>
          </>}
          <label className="field">
            <span>Campaign length</span>
            <select value={length} disabled={creating} onChange={(event) => setLength(CampaignLengthSchema.parse(event.target.value))}>
              {CAMPAIGN_LENGTHS.map((option) => (
                <option key={option} value={option} disabled={ready && option !== "one-off"}>{CAMPAIGN_LENGTH_LABELS[option]}</option>
              ))}
            </select>
          </label>

          {length === "one-off" && (
            <>
              <label className="field">
                <span>Target session duration</span>
                <select value={oneOffHours} disabled={creating} aria-describedby="one-off-duration-help"
                  onChange={(event) => setOneOffHours(OneOffHoursSchema.parse(Number(event.target.value)))}>
                  {ONE_OFF_HOURS.map((hours) => (
                    <option key={hours} value={hours} disabled={prepared && !supportedHours(prepared).includes(hours)}>
                      {hours} {hours === 1 ? "hour" : "hours"}
                    </option>
                  ))}
                </select>
              </label>
              <p id="one-off-duration-help" className="muted small">
                {prepared && !flexible
                  ? "This template supports a one-hour session only."
                  : "Longer sessions add puzzles and more involved fights. Actual play time varies by table."}
              </p>
            </>
          )}

          {prepared && <>
            {flexible && <label className="campaign-hook-toggle">
              <input type="checkbox" checked={alternatePuzzles} onChange={event=>setAlternatePuzzles(event.target.checked)} />
              Use alternate puzzles for a returning group
            </label>}
            <label className="field">
              <span>Mood and setting (optional)</span>
              <input value={flavor} maxLength={240} placeholder="A quiet winter morning with an eerie mood"
                onChange={event=>setFlavor(event.target.value)} />
              <small>Leave blank to load immediately. If available, AI picks matching details for the opening. The clues and outcomes stay the same.</small>
            </label>
          </>}
          <details className="setup-options">
          <summary>Character levels · {startingLevel}{length !== "one-off" && finalLevel && `–${finalLevel}`}</summary>
          <div className="campaign-party-range">
            <label className="field">
              <span>{length === "one-off" ? "Character level" : "Starting level"}</span>
              {prepared ? <select value={startingLevel} onChange={event=>setStartingLevel(event.target.value)}>
                {prepared.levels.map(level=><option key={level} value={level}>{level}</option>)}
              </select> : <input type="number" min={1} max={MAX_CHARACTER_LEVEL} required disabled={creating}
                value={startingLevel} onChange={(event) => setStartingLevel(event.target.value)} />}
            </label>
            {length !== "one-off" && (
              <label className="field">
                <span>Final level</span>
                <input type="number" min={1} max={MAX_CHARACTER_LEVEL} required disabled={creating}
                  value={finalLevel ?? startingLevel} onChange={(event) => setFinalLevel(event.target.value)} />
              </label>
            )}
          </div>
          <p className="muted small">
            {length === "one-off"
              ? "Every new character starts at this level."
              : "New characters begin at the starting level. Their entry level rises as the party completes story acts, reaching the final level for the finale."}
          </p>

          </details>
          <label className="field">
            <span>Player experience</span>
            <select value={playerExperience} disabled={creating} aria-describedby="player-experience-help"
              onChange={(event) => setPlayerExperience(PlayerExperienceSchema.parse(event.target.value))}>
              {PlayerExperienceSchema.options.map((level) => (
                <option key={level} value={level}>{PLAYER_EXPERIENCE_LABELS[level]}</option>
              ))}
            </select>
          </label>
          <p id="player-experience-help" className="muted small">
            {playerExperience === "beginner" ? "Quick build sets up each hero. Focused combat shows the main actions first."
              : "Guided build lets players customize their heroes. Full combat shows more options."} Players can switch views.
          </p>

          {!prepared && <>
          <label className="field">
            <span>Story language</span>
            <select
              value={storyLanguage}
              onChange={(event) => setStoryLanguage(StoryLanguageSchema.parse(event.target.value))}
              aria-describedby="new-story-language-help"
              disabled={creating}
            >
              {StoryLanguageSchema.options.map((level) => (
                <option key={level} value={level}>{STORY_LANGUAGE_LABELS[level]}</option>
              ))}
            </select>
          </label>
          <p id="new-story-language-help" className="muted small">
            Youth uses familiar words and shorter sentences. Children uses everyday words and very short sentences.
          </p>
          </>}

          <div className="campaign-party-range">
            <label className="field">
              <span>Minimum players</span>
              <input type="number" min={prepared?.minPlayers ?? MIN_CAMPAIGN_PLAYERS} max={prepared?.maxPlayers ?? MAX_CAMPAIGN_PLAYERS} required
                value={minPlayers} onChange={(event) => setMinPlayers(event.target.value)} />
            </label>
            <label className="field">
              <span>Maximum players</span>
              <input type="number" min={prepared?.minPlayers ?? MIN_CAMPAIGN_PLAYERS} max={prepared?.maxPlayers ?? MAX_CAMPAIGN_PLAYERS} required
                value={maxPlayers} onChange={(event) => setMaxPlayers(event.target.value)} />
            </label>
          </div>
          <p className="muted small">Use the same number for a fixed-size party. The host is excluded.</p>
          <label className="field">
            <span>Exploration turns</span>
            <select value={individualTurns?"individual":"shared"} onChange={e=>setIndividualTurns(e.target.value==="individual")}>
              <option value="individual">One player at a time</option>
              <option value="shared">Shared decisions</option>
            </select>
            {individualTurns && <small>Players take turns across locations. The next player can prepare an action during narration.</small>}
          </label>
          <details className="setup-options">
          <summary>Names and shared decisions</summary>
          {!individualTurns && <>
          <label className="field">
            <span>Players who can answer each shared prompt</span>
            <input type="number" min={1} step={1} placeholder="All players" value={decisionLeaderLimit}
              onChange={(event) => setDecisionLeaderLimit(event.target.value)} />
            <small>Leave blank to let everyone in the scene answer.</small>
          </label>
          </>}

          <label className="field">
            <span>Campaign name (optional)</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Leave blank and the DM will title it"
              maxLength={80}
            />
          </label>

          <label className="field">
            <span>Your name at the table (optional)</span>
            <input
              value={dmName}
              onChange={(event) => setDmName(event.target.value)}
              placeholder="Dungeon Master"
              maxLength={40}
            />
          </label>

          </details>
          {error && <p className="form-error" role="alert">{error}</p>}

          <button type="submit" className="primary-button" disabled={creating}>
            {creating ? (prepared ? "Loading adventure…" : "Preparing campaign…") : prepared ? "Load adventure" : "Generate campaign"}
          </button>
          {progress && (
            <div className="campaign-creation-progress">
              <div className="campaign-creation-status">
                <span role="status">{length==="one-off" && stage ? ONE_OFF_PROGRESS[stage] ?? progress.message : progress.message}</span>
                <span aria-hidden="true">~{percent}%</span>
              </div>
              <progress max={100} value={percent} aria-label="Estimated campaign creation progress" />
              {!prepared && <p className="muted small">Longer campaigns can take a few minutes.</p>}
            </div>
          )}
        </form>
      </main>
    </div>
  );
}
