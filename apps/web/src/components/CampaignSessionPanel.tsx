import { useState, type FormEvent } from "react";
import { DEFAULT_DECISION_LEADER_LIMIT, DEFAULT_DECISION_SECONDS, MAX_DECISION_SECONDS, MIN_DECISION_SECONDS } from "@dnd/shared";
import type { CampaignPlayView, DecisionLeaderLimit, PartyScenes, Player, RequestDecisionInput } from "@dnd/shared";

interface Props {
  session: CampaignPlayView["session"];
  players: Player[];
  playerLabel?: (id: string) => string;
  onlinePlayerIds: string[];
  busy: boolean;
  canPrompt: boolean;
  onPause: () => void;
  onPrompt: (input: RequestDecisionInput) => Promise<boolean>;
  onWithdraw: (id: string) => void;
  onPass: (id: string, playerId: string) => void;
  onSetScenes: (scenes: PartyScenes) => Promise<boolean>;
  onSetDecisionTime: (seconds: number) => Promise<boolean>;
  onSetDecisionLeaderLimit: (limit: DecisionLeaderLimit) => Promise<boolean>;
}

export default function CampaignSessionPanel({
  session, players, onlinePlayerIds, busy, canPrompt, onPause, onPrompt, onWithdraw, onPass, onSetScenes, onSetDecisionTime,
  onSetDecisionLeaderLimit, playerLabel = (id) => players.find((player) => player.id === id)?.name ?? "Player",
}: Props) {
  const [playerId, setPlayerId] = useState("");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState("");
  const [locations, setLocations] = useState<Record<string, string>>({});
  const [responders, setResponders] = useState<string[]>([]);
  const [timed, setTimed] = useState(false);
  const [seconds, setSeconds] = useState<string | null>(null);
  const [defaultSecondsDraft, setDefaultSecondsDraft] = useState<string | null>(null);
  const [leaderLimitDraft, setLeaderLimitDraft] = useState<string | null>(null);
  const defaultSeconds = session.decisionTimeSeconds ?? DEFAULT_DECISION_SECONDS;
  const leaderLimit = session.decisionLeaderLimit ?? DEFAULT_DECISION_LEADER_LIMIT;
  const waiting = session.status !== "active";
  const prompt = session.decision;
  const scenes = session.partyScenes ?? [];
  const heroes = players.filter(({ characterId }) => characterId);
  const selectedScene = scenes.find(({ location }) => playerId === `scene:${location}`);
  const locationFor = (id: string) => locations[id] ??
    scenes.find(({ playerIds }) => playerIds.includes(id))?.location ?? "";
  const suggestions = options.split("\n").map((text) => text.trim()).filter(Boolean);
  const invalidSuggestions = suggestions.length > 4 || suggestions.some((text) => text.length > 160);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !canPrompt || invalidSuggestions || !playerId || !question.trim()) return;
    const scene = selectedScene?.location;
    if (await onPrompt({
      playerId: playerId === "party" || scene ? null : playerId,
      scene, question: question.trim(), suggestions,
      ...(scene && responders.length > 0 && { responders }),
      ...(timed && { timed: true, timeLimitSeconds: seconds === null ? undefined : Number(seconds) }),
    })) {
      setQuestion("");
      setOptions("");
      setTimed(false);
      setSeconds(null);
    }
  };

  const saveDecisionTime = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || defaultSecondsDraft === null) return;
    if (await onSetDecisionTime(Number(defaultSecondsDraft))) setDefaultSecondsDraft(null);
  };

  const saveDecisionLeaderLimit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || leaderLimitDraft === null) return;
    if (await onSetDecisionLeaderLimit(leaderLimitDraft === "" ? "all" : Number(leaderLimitDraft))) setLeaderLimitDraft(null);
  };

  const saveScenes = async (event: FormEvent) => {
    event.preventDefault();
    const groups = new Map<string, PartyScenes[number]>();
    for (const { id } of heroes) {
      const location = locationFor(id).trim();
      if (!location) return;
      const key = location.toLowerCase();
      const group = groups.get(key) ?? { location, playerIds: [] };
      group.playerIds.push(id);
      groups.set(key, group);
    }
    if (await onSetScenes([...groups.values()])) setLocations({});
  };

  return (
    <section className="panel">
      <header className="panel-head"><h2>Session {session.number}</h2></header>
      <p className="muted small">
        {session.status === "lobby" ? "Waiting for the first session." : waiting ? "Paused at the current scene." : "In progress"}
      </p>
      {waiting ? (
        <ul className="roster" aria-label="Player attendance">
          {players.map(({ id, name }) => (
            <li key={id} className="roster-item">
              <span className="roster-main"><strong>{name}</strong> · {onlinePlayerIds.includes(id) ? "Connected" : "Offline"}</span>
            </li>
          ))}
        </ul>
      ) : (
        <button className="ghost-button" type="button" disabled={busy} onClick={onPause}>Pause session</button>
      )}
      {prompt && (
        <div className="decision-progress">
          <h3>{prompt.scene ?? (prompt.skillCheck ? "Skill check" : prompt.playerId === null ? "Party decision" : "Individual decision")}</h3>
          <p>{prompt.question}</p>
          {prompt.rotation && <p className="muted small">Leaders rotate after each prompt. Everyone else chooses a group only if the party splits.</p>}
          <ul className="roster">
            {prompt.playerIds.map((id) => {
              const name = playerLabel(id);
               const needsAnswer = prompt.waitingPlayerIds.includes(id);
              return (
                <li key={id} className="roster-item">
                  <span className="roster-main"><strong>{name}</strong> · {needsAnswer ? "Waiting" : "Responded"}</span>
                   {needsAnswer && !prompt.skillCheck && (
                    <button className="ghost-button" type="button" disabled={busy || waiting} onClick={() => onPass(prompt.id, id)}>
                      Pass for {name}
                    </button>
                  )}
                </li>
              );
            })}
            {prompt.rotation?.followerIds.map((id) => {
              const name = playerLabel(id);
              const needsChoice = prompt.rotation?.waitingFollowerIds.includes(id);
              return (
                <li key={id} className="roster-item">
                  <span className="roster-main"><strong>{name}</strong> · {needsChoice ? "Choosing a group" : prompt.rotation?.groups ? "Group chosen" : "No action needed"}</span>
                  {needsChoice && (
                    <button className="ghost-button" type="button" disabled={busy || waiting} onClick={() => onPass(prompt.id, id)}>
                      Stay put for {name}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {(!prompt.automatic || !canPrompt) && (
            <button className="ghost-button" type="button" disabled={busy || waiting} onClick={() => onWithdraw(prompt.id)}>
              {prompt.skillCheck ? "Withdraw check" : "Withdraw decision"}
            </button>
          )}
        </div>
      )}
      {leaderLimit!=="individual" && <details className="campaign-plan">
        <summary>Shared prompt leaders ({leaderLimit === "all" ? "everyone" : leaderLimit})</summary>
        <form onSubmit={(event) => void saveDecisionLeaderLimit(event)}>
          <label className="field">
            <span>Players who can answer each shared prompt</span>
            <input type="number" min={1} step={1} placeholder="All players" disabled={busy}
              value={leaderLimitDraft ?? (leaderLimit === "all" ? "" : String(leaderLimit))}
              onChange={(event) => setLeaderLimitDraft(event.target.value)} />
          </label>
          <p className="muted small">Leave blank to let everyone in the scene answer. Changes apply to upcoming shared prompts.</p>
          <button className="primary-button" type="submit" disabled={busy || leaderLimitDraft === null}>Save leader limit</button>
        </form>
      </details>}
      <details className="campaign-plan">
        <summary>Response timer ({defaultSeconds}s)</summary>
        <form onSubmit={(event) => void saveDecisionTime(event)}>
          <label className="field">
            <span>Default seconds for timed prompts</span>
            <input type="number" min={MIN_DECISION_SECONDS} max={MAX_DECISION_SECONDS} step={1} required
              value={defaultSecondsDraft ?? String(defaultSeconds)} disabled={busy}
              onChange={(event) => setDefaultSecondsDraft(event.target.value)} />
          </label>
          <p className="muted small">More time makes urgent choices easier. New timed prompts use this default; the host can override it for a single prompt.</p>
          <button className="primary-button" type="submit"
            disabled={busy || defaultSecondsDraft === null || Number(defaultSecondsDraft) === defaultSeconds}>
            Save response time
          </button>
        </form>
      </details>
      {canPrompt && players.length > 0 && (
        <details className="campaign-plan">
          <summary>Ask for a decision</summary>
          <form onSubmit={(event) => void submit(event)}>
            <label className="field">
              <span>Who should answer?</span>
              <select value={playerId} onChange={(event) => {
                setPlayerId(event.target.value);
                setResponders([]);
              }} required>
                <option value="">Choose who should answer</option>
                {scenes.length ? scenes.map(({ location }) => (
                  <option key={location} value={`scene:${location}`}>Group at {location}</option>
                )) : <option value="party">Whole party</option>}
                {players.map(({ id }) => <option key={id} value={id}>{playerLabel(id)}</option>)}
              </select>
            </label>
            {selectedScene && selectedScene.playerIds.length > 1 && (
              <fieldset>
                <legend>Limit to selected players (optional)</legend>
                {players.filter(({ id }) => selectedScene.playerIds.includes(id)).map(({ id }) => (
                  <label key={id} className="small">
                    <input type="checkbox" checked={responders.includes(id)} onChange={(event) => {
                      setResponders(event.target.checked ? [...responders, id] : responders.filter((seat) => seat !== id));
                    }} /> {playerLabel(id)}{" "}
                  </label>
                ))}
              </fieldset>
            )}
            <label className="field">
              <span>Question</span>
              <textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={2} maxLength={500} required />
            </label>
            <label className="field">
              <span>Suggestions (optional, one per line)</span>
              <textarea value={options} onChange={(event) => setOptions(event.target.value)} rows={3} maxLength={644} />
            </label>
            {invalidSuggestions && <p className="form-error">Use at most four suggestions of up to 160 characters each.</p>}
            <label className="small">
              <input type="checkbox" checked={timed} onChange={(event) => setTimed(event.target.checked)} />
              {" "}Set a response timer
            </label>
            {timed && (
              <label className="field">
                <span>Seconds to respond</span>
                <input type="number" min={MIN_DECISION_SECONDS} max={MAX_DECISION_SECONDS} step={1} required
                  value={seconds ?? String(defaultSeconds)} onChange={(event) => setSeconds(event.target.value)} />
                <span className="muted small">Use for rare, urgent choices. The scene advances without missing answers when time runs out.</span>
              </label>
            )}
            <button className="primary-button" type="submit" disabled={busy || invalidSuggestions}>Request decision</button>
          </form>
        </details>
      )}
      {heroes.length > 1 && (
        <details className="campaign-plan">
          <summary>Party scenes{scenes.length ? ` (${scenes.length})` : ""}</summary>
          {scenes.length > 0 && <p>Current scene: {scenes[0].location}</p>}
          <form onSubmit={(event) => void saveScenes(event)}>
            <p className="muted small">Give players the same location to group them together.</p>
            {heroes.map(({ id }) => (
              <label className="field" key={id}>
                <span>{playerLabel(id)}</span>
                <input value={locationFor(id)} required maxLength={120} disabled={busy || !canPrompt}
                  onChange={(event) => setLocations((previous) => ({ ...previous, [id]: event.target.value }))} />
              </label>
            ))}
            <button type="submit" className="primary-button" disabled={busy || !canPrompt}>Save scenes</button>
            {scenes.length > 0 && (
              <button type="button" className="ghost-button" disabled={busy || !canPrompt}
                onClick={() => void onSetScenes([]).then((ok) => { if (ok) setLocations({}); })}>Reunite party</button>
            )}
          </form>
        </details>
      )}
    </section>
  );
}
