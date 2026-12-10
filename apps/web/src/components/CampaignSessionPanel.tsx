import { useState, type FormEvent } from "react";
import type { CampaignPlayView, Player, RequestDecisionInput, SessionStatus } from "@dnd/shared";

interface Props {
  session: CampaignPlayView["session"];
  players: Player[];
  busy: boolean;
  canPrompt: boolean;
  onStatus: (status: SessionStatus) => void;
  onPrompt: (input: RequestDecisionInput) => Promise<boolean>;
  onWithdraw: (id: string) => void;
  onPass: (id: string, playerId: string) => void;
}

export default function CampaignSessionPanel({
  session, players, busy, canPrompt, onStatus, onPrompt, onWithdraw, onPass,
}: Props) {
  const [playerId, setPlayerId] = useState("");
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState("");
  const paused = session.status === "paused";
  const prompt = session.decision;
  const suggestions = options.split("\n").map((text) => text.trim()).filter(Boolean);
  const invalidSuggestions = suggestions.length > 4 || suggestions.some((text) => text.length > 160);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !canPrompt || invalidSuggestions || !playerId || !question.trim()) return;
    if (await onPrompt({ playerId: playerId === "party" ? null : playerId, question: question.trim(), suggestions })) {
      setQuestion("");
      setOptions("");
    }
  };

  return (
    <section className="panel">
      <header className="panel-head"><h2>Session {session.number}</h2></header>
      <p className="muted small">{paused ? "Paused. The table will resume from this point." : "In progress"}</p>
      <button className="ghost-button" type="button" disabled={busy} onClick={() => onStatus(paused ? "active" : "paused")}>
        {paused ? "Resume session" : "Pause session"}
      </button>
      {prompt && (
        <div className="decision-progress">
          <h3>{prompt.playerId === null ? "Party decision" : "Individual decision"}</h3>
          <p>{prompt.question}</p>
          <ul className="roster">
            {prompt.playerIds.map((id) => {
              const name = players.find((player) => player.id === id)?.name ?? "Player";
              const waiting = prompt.waitingPlayerIds.includes(id);
              return (
                <li key={id} className="roster-item">
                  <span className="roster-main"><strong>{name}</strong> · {waiting ? "Waiting" : "Responded"}</span>
                  {waiting && (
                    <button className="ghost-button" type="button" disabled={busy || paused} onClick={() => onPass(prompt.id, id)}>
                      Pass for {name}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <button className="ghost-button" type="button" disabled={busy || paused} onClick={() => onWithdraw(prompt.id)}>
            Withdraw decision
          </button>
        </div>
      )}
      {canPrompt && players.length > 0 && (
        <details className="campaign-plan">
          <summary>Ask for a decision</summary>
          <form onSubmit={(event) => void submit(event)}>
            <label className="field">
              <span>Who should answer?</span>
              <select value={playerId} onChange={(event) => setPlayerId(event.target.value)} required>
                <option value="">Choose who should answer</option>
                <option value="party">Whole party</option>
                {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
              </select>
            </label>
            <label className="field">
              <span>Question</span>
              <textarea value={question} onChange={(event) => setQuestion(event.target.value)} rows={2} maxLength={500} required />
            </label>
            <label className="field">
              <span>Suggestions (optional, one per line)</span>
              <textarea value={options} onChange={(event) => setOptions(event.target.value)} rows={3} maxLength={644} />
            </label>
            {invalidSuggestions && <p className="form-error">Use at most four suggestions of up to 160 characters each.</p>}
            <button className="primary-button" type="submit" disabled={busy || invalidSuggestions}>Request decision</button>
          </form>
        </details>
      )}
    </section>
  );
}
