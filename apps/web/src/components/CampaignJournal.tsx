import { useState, type FormEvent } from "react";
import {
  QuestStatusSchema,
  type CampaignPlan,
  type CampaignPlayView,
  type CampaignProgressCommand,
} from "@dnd/shared";

interface Props {
  progress: CampaignPlayView["progress"];
  plan?: CampaignPlan;
  disabled: boolean;
  onUpdate?: (command: CampaignProgressCommand) => Promise<boolean>;
}

export default function CampaignJournal({ progress, plan, disabled, onUpdate }: Props) {
  const [destination, setDestination] = useState("");
  const [title, setTitle] = useState("");
  const locations = new Map(progress.areas.map((area) => [area.id, area.name]));
  const current = progress.currentAreaId ? locations.get(progress.currentAreaId) : null;
  const reachable = new Set(plan?.routes.flatMap(({ from, to }) => {
    if (from === progress.currentAreaId) return [to];
    if (to === progress.currentAreaId) return [from];
    return [];
  }));
  const options = plan?.areas.filter(({ id }) => reachable.has(id)) ?? [];
  const { revision } = progress;

  const addQuest = async (event: FormEvent) => {
    event.preventDefault();
    if (!onUpdate || disabled || !title.trim()) return;
    if (await onUpdate({ kind: "add-quest", revision, title: title.trim() })) setTitle("");
  };

  return (
    <section className="panel campaign-journal">
      <header className="panel-head"><h2>Campaign journal</h2></header>
      {current && <p><strong>Party location:</strong> {current}</p>}
      {progress.areas.length > 0 && (
        <details>
          <summary>Discovered map ({progress.areas.length})</summary>
          <ul>
            {progress.areas.map((area) => <li key={area.id}>{area.name}{area.id === progress.currentAreaId ? " (here)" : ""}</li>)}
          </ul>
          <ul>
            {progress.paths.map(({ from, to }, index) => (
              <li key={index}>{locations.get(from)} ↔ {locations.get(to)}</li>
            ))}
          </ul>
        </details>
      )}
      {onUpdate && options.length > 0 && (
        <div className="journal-controls">
          <label className="field">
            <span>Next area</span>
            <select value={reachable.has(destination) ? destination : ""} disabled={disabled} onChange={(event) => setDestination(event.target.value)}>
              <option value="">Choose a connected area</option>
              {options.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
            </select>
          </label>
          <button
            type="button"
            className="ghost-button"
            disabled={disabled || !reachable.has(destination)}
            onClick={async () => {
              if (await onUpdate({ kind: "travel", revision, areaId: destination })) setDestination("");
            }}
          >
            Record travel
          </button>
        </div>
      )}
      <h3>Quests</h3>
      {progress.quests.length === 0 && <p className="muted small">No recorded quests.</p>}
      <ul>
        {progress.quests.map((quest) => (
          <li key={quest.id}>
            {onUpdate ? (
              <label className="field">
                <span>{quest.title}</span>
                <select value={quest.status} disabled={disabled} onChange={(event) => void onUpdate({
                  kind: "quest-status",
                  revision,
                  questId: quest.id,
                  status: QuestStatusSchema.parse(event.target.value),
                })}>
                  {QuestStatusSchema.options.map((status) => <option key={status} value={status}>{status}</option>)}
                </select>
              </label>
            ) : <span>{quest.title} · <strong>{quest.status}</strong></span>}
          </li>
        ))}
      </ul>
      {onUpdate && (
        <form className="journal-controls" onSubmit={(event) => void addQuest(event)}>
          <label className="field">
            <span>New public quest</span>
            <input value={title} maxLength={300} disabled={disabled} onChange={(event) => setTitle(event.target.value)} required />
          </label>
          <button type="submit" className="ghost-button" disabled={disabled || !title.trim()}>Add quest</button>
        </form>
      )}
    </section>
  );
}
