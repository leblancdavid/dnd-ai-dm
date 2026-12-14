import { useRef, useState, type FormEvent } from "react";
import {
  QuestStatusSchema,
  EXPLORATION_LABELS,
  type CampaignPlan,
  type CampaignPlayView,
  type CampaignProgressCommand,
  type CampaignQuest,
  type CampaignSession,
  type Character,
} from "@dnd/shared";
import { SPELLS } from "@dnd/rules-engine";
import ExplorationPanel from "./ExplorationPanel";
import FieldMark from "./FieldMark";
import InventoryJournalControls from "./InventoryJournalControls";

interface Props {
  progress: CampaignPlayView["progress"];
  plan?: CampaignPlan;
  characters: Character[];
  recaps: CampaignSession["recaps"];
  disabled: boolean;
  onUpdate?: (command: CampaignProgressCommand) => Promise<boolean>;
  onPin?: (questId: string | null) => void;
  pinDisabled?: boolean;
}

function searchText(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function SessionRecap({ recap }: { recap: NonNullable<CampaignSession["recaps"]>[number] }) {
  return (
    <article className="journal-recap">
      <p className="eyebrow">Session {recap.number} · {new Date(recap.pausedAt).toLocaleDateString()}</p>
      {recap.location && <p>Party location: {recap.location}</p>}
      {recap.latestOutcome && <p>Latest exploration outcome: {recap.latestOutcome}</p>}
      {recap.openQuests.length > 0 && <p>Open quests: {recap.openQuests.join("; ")}</p>}
      {recap.pendingDecision && <p>Pending decision: {recap.pendingDecision}</p>}
      {recap.combatRound !== null && <p>Paused in combat, round {recap.combatRound}.</p>}
      {!recap.location && !recap.latestOutcome && !recap.openQuests.length && !recap.pendingDecision && recap.combatRound === null && (
        <p className="muted small">No journal progress was recorded for this session.</p>
      )}
    </article>
  );
}

export default function CampaignJournal({ progress, plan, characters, recaps, disabled, onUpdate, onPin, pinDisabled }: Props) {
  const [destination, setDestination] = useState("");
  const [minutes, setMinutes] = useState("");
  const [activity, setActivity] = useState("");
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const [outcomeKind, setOutcomeKind] = useState("all");
  const searchField = useRef<HTMLInputElement>(null);
  const locations = new Map(progress.areas.map((area) => [area.id, area.name]));
  const current = progress.currentAreaId ? locations.get(progress.currentAreaId) : null;
  const reachable = new Set(plan?.routes.flatMap(({ from, to }) => {
    if (from === progress.currentAreaId) return [to];
    if (to === progress.currentAreaId) return [from];
    return [];
  }));
  const options = plan?.areas.filter(({ id }) => reachable.has(id)) ?? [];
  const { revision } = progress;
  const now = progress.elapsedMinutes + (progress.activityMinutes ?? 0);
  const activeQuests = progress.quests.filter(({ status }) => status === "active");
  const pinnedQuest = activeQuests.find(({ id }) => id === progress.pinnedQuestId);
  const pastQuests = progress.quests.filter(({ status }) => status !== "active");
  const recap = recaps?.at(-1);
  const olderRecaps = recaps?.slice(0, -1).reverse() ?? [];
  const recentClues = progress.exploration.filter(({ kind }) => kind === "clue").slice(-3).reverse();
  const recentPeople = progress.exploration.filter(({ kind }) => kind === "npc").slice(-3).reverse();
  const recordedKinds = [...new Set(progress.exploration.map(({ kind }) => kind))];
  const kindFilter = recordedKinds.some((kind) => kind === outcomeKind) ? outcomeKind : "all";
  const searchTerms = searchText(query.trim()).split(/\s+/).filter(Boolean);
  const filteredOutcomes = progress.exploration.map((entry, position) => ({ entry, position })).reverse()
    .filter(({ entry: { kind, areaId, text, mechanicalResult } }) => {
      if (kindFilter !== "all" && kind !== kindFilter) return false;
      if (!searchTerms.length) return true;
      const searchable = searchText([EXPLORATION_LABELS[kind], locations.get(areaId), text, mechanicalResult].join(" "));
      return searchTerms.every((term) => searchable.includes(term));
    });
  const questClues = activeQuests.flatMap(({ id, title, updates }) => {
    const discovery = updates?.filter(({ kind }) => kind === "discovery").at(-1);
    return discovery ? [{ id, title, text: discovery.text }] : [];
  }).slice(0, 3);

  const addQuest = async (event: FormEvent) => {
    event.preventDefault();
    if (!onUpdate || disabled || !title.trim()) return;
    if (await onUpdate({ kind: "add-quest", revision, title: title.trim() })) setTitle("");
  };

  const questList = (quests: CampaignQuest[]) => (
    <ul>
      {quests.map((quest) => (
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
          ) : quest.status === "active" ? quest.title : <span>{quest.title} · <strong>{quest.status}</strong></span>}
          {quest.status === "active" && onPin && (
            <button type="button" className="ghost-button journal-pin" aria-label={`Pin ${quest.title}`} disabled={pinDisabled}
              aria-pressed={pinnedQuest?.id === quest.id} onClick={() => onPin(pinnedQuest?.id === quest.id ? null : quest.id)}>
              {pinnedQuest?.id === quest.id ? "Pinned" : "Pin lead"}
            </button>
          )}
          {!!quest.updates?.length && (
            <details className="journal-quest-updates">
              <summary>Quest updates ({quest.updates.length})</summary>
              <ul>
                {[...quest.updates].reverse().map(({ kind, text }) => (
                  <li key={text}><strong>{kind === "discovery" ? "Discovery" : "Milestone"}:</strong> {text}</li>
                ))}
              </ul>
            </details>
          )}
        </li>
      ))}
    </ul>
  );

  return (
    <section className="panel campaign-journal">
      <header className="panel-head"><h2 id="campaign-journal-heading" tabIndex={-1}>Campaign journal</h2></header>
      {pinnedQuest && <section className="journal-pinned">
        <FieldMark kind="clue" />
        <div>
          <h3 id="journal-pinned-lead" tabIndex={-1}>Pinned lead</h3>
          <p>{pinnedQuest.title}</p>
        </div>
        {onPin && <button type="button" className="ghost-button" disabled={pinDisabled} onClick={() => onPin(null)}>Unpin lead</button>}
      </section>}
      <div className="journal-overview">
        <section className="journal-overview-card">
          <h3>Where we left off</h3>
          {current && <p><FieldMark kind="place" /><strong>Current location:</strong> {current}</p>}
          {now > 0 && <p className="muted small">Recorded time: {now} min ({progress.elapsedMinutes} min travel)</p>}
          {recap ? <SessionRecap recap={recap} /> : <p className="muted small">A recap appears here after the host pauses a session.</p>}
        </section>
        <section className="journal-overview-card">
          <h3>Active quests</h3>
          {activeQuests.length ? questList(activeQuests) : <p className="muted small">No active quests.</p>}
        </section>
        <section className="journal-overview-card">
          <h3>Recent clues</h3>
          {recentClues.length > 0 ? (
            <ul>{recentClues.map(({ areaId, index, text }) => (
              <li key={`${areaId}:${index}`}><FieldMark kind="clue" />{locations.has(areaId) && <strong>{locations.get(areaId)}: </strong>}{text}</li>
            ))}</ul>
          ) : questClues.length > 0 ? (
            <ul>{questClues.map(({ id, title, text }) => <li key={id}><FieldMark kind="clue" /><strong>{title}: </strong>{text}</li>)}</ul>
          ) : <p className="muted small">No clues recorded yet.</p>}
        </section>
        {recentPeople.length > 0 && <section className="journal-overview-card">
          <h3>Recent NPC notes</h3>
          <ul>{recentPeople.map(({ areaId, text }, index) => (
            <li key={index}><FieldMark kind="person" />{locations.has(areaId) && <strong>{locations.get(areaId)}: </strong>}{text}</li>
          ))}</ul>
        </section>}
      </div>
      {onUpdate && characters.length > 0 && (
        <InventoryJournalControls characters={characters} revision={revision} disabled={disabled} onUpdate={onUpdate} />
      )}
      {onUpdate && (
        <form className="journal-controls" onSubmit={(event) => void addQuest(event)}>
          <label className="field">
            <span>New public quest</span>
            <input value={title} maxLength={300} disabled={disabled} onChange={(event) => setTitle(event.target.value)} required />
          </label>
          <button type="submit" className="ghost-button" disabled={disabled || !title.trim()}>Add quest</button>
        </form>
      )}
      {Boolean(progress.explorationSpells?.length) && (
        <details open>
          <summary>Active exploration spells ({progress.explorationSpells?.length})</summary>
          <ul>
            {progress.explorationSpells?.map((effect) => (
              <li key={effect.id}>
                <strong>{SPELLS[effect.spell].name}</strong> · {effect.target}
                {" · "}{characters.find(({ id }) => id === effect.casterId)?.name ?? "Former caster"}
                {effect.areaId && locations.has(effect.areaId) && ` · ${locations.get(effect.areaId)}`}
                {" · "}{effect.expiresMinute - now} min left
                {effect.concentration && " · Concentration"}
                {effect.alarm && ` · ${effect.alarm.mode} alarm`}
                {effect.loadPounds !== undefined && ` · ${effect.loadPounds} lb initial load`}
                {effect.recipients && ` · Recipients: ${effect.recipients.join(", ")}`}
                {effect.messenger && ` · To ${effect.messenger.recipient} at ${effect.messenger.destination}: “${effect.messenger.message}”`}
                {onUpdate && <button type="button" className="ghost-button" disabled={disabled}
                  onClick={() => void onUpdate({ kind: "end-exploration-spell", revision, effectId: effect.id })}>
                  End {SPELLS[effect.spell].name}
                </button>}
              </li>
            ))}
          </ul>
        </details>
      )}
      {onUpdate && (
        <form className="journal-controls" onSubmit={async (event) => {
          event.preventDefault();
          if (!disabled && activity && await onUpdate({ kind: "advance-time", revision, minutes: Number(activity) })) setActivity("");
        }}>
          <label className="field"><span>Minutes spent waiting or working</span>
            <input type="number" min={1} max={43200} value={activity} disabled={disabled}
              onChange={(event) => setActivity(event.target.value)} required />
          </label>
          <button type="submit" className="ghost-button" disabled={disabled || !activity}>Advance time</button>
        </form>
      )}
      {progress.areas.length > 0 && (
        <details>
          <summary>Discovered map ({progress.areas.length})</summary>
          <ul>
            {progress.areas.map((area) => <li key={area.id}><FieldMark kind="place" />{area.name}{area.id === progress.currentAreaId ? " (here)" : ""}</li>)}
          </ul>
          <ul>
            {progress.paths.map(({ from, to }, index) => (
              <li key={index}>{locations.get(from)} ↔ {locations.get(to)}</li>
            ))}
          </ul>
        </details>
      )}
      {onUpdate && options.length > 0 && (
        <form className="journal-controls" onSubmit={async (event) => {
          event.preventDefault();
          if (disabled || !reachable.has(destination)) return;
          if (await onUpdate({ kind: "travel", revision, areaId: destination, minutes: minutes ? Number(minutes) : undefined })) {
            setDestination("");
            setMinutes("");
          }
        }}>
          <label className="field">
            <span>Next area</span>
            <select value={reachable.has(destination) ? destination : ""} disabled={disabled} onChange={(event) => setDestination(event.target.value)}>
              <option value="">Choose a connected area</option>
              {options.map((area) => <option key={area.id} value={area.id}>{area.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Travel minutes (optional)</span>
            <input type="number" min={1} max={43200} value={minutes} disabled={disabled} onChange={(event) => setMinutes(event.target.value)} />
          </label>
          <button type="submit" className="ghost-button" disabled={disabled || !reachable.has(destination)}>Record travel</button>
        </form>
      )}
      {progress.exploration.length > 0 && (
        <details>
          <summary>Exploration outcomes ({progress.exploration.length})</summary>
          <div className="journal-outcome-controls">
            <label className="field">
              <span>Search journal entries</span>
              <input ref={searchField} type="search" value={query} onChange={(event) => setQuery(event.target.value)}
                placeholder="Name, place, or clue" />
            </label>
            <label className="field">
              <span>Entry type</span>
              <select value={kindFilter} onChange={(event) => setOutcomeKind(event.target.value)}>
                <option value="all">All types</option>
                {recordedKinds.map((kind) => <option key={kind} value={kind}>{EXPLORATION_LABELS[kind]}</option>)}
              </select>
            </label>
            {(searchTerms.length > 0 || kindFilter !== "all") && <button className="ghost-button" type="button" onClick={() => {
              setQuery("");
              setOutcomeKind("all");
              searchField.current?.focus();
            }}>Clear filters</button>}
          </div>
          <p className="small muted" role="status">
            {filteredOutcomes.length === 0 ? "No matching journal entries." :
              `Showing ${filteredOutcomes.length} of ${progress.exploration.length} · newest first`}
          </p>
          {filteredOutcomes.length > 0 && <ul className="journal-outcomes" aria-label="Recorded journal entries">
            {filteredOutcomes.map(({ entry: { kind, areaId, text, mechanicalResult }, position }) => (
              <li key={position}>
                <p className="journal-outcome-meta">
                  {kind === "npc" && <FieldMark kind="person" />}{kind === "clue" && <FieldMark kind="clue" />}
                  <strong>{EXPLORATION_LABELS[kind]}</strong>{locations.has(areaId) && ` · ${locations.get(areaId)}`}
                </p>
                <p>{text}{mechanicalResult && ` ${mechanicalResult}`}</p>
              </li>
            ))}
          </ul>}
        </details>
      )}
      {onUpdate && plan && <ExplorationPanel progress={progress} plan={plan} characters={characters} disabled={disabled} onUpdate={onUpdate} />}
      {pastQuests.length > 0 && (
        <details>
          <summary>Past quests ({pastQuests.length})</summary>
          {questList(pastQuests)}
        </details>
      )}
      {olderRecaps.length > 0 && (
        <details>
          <summary>Earlier sessions ({olderRecaps.length})</summary>
          {olderRecaps.map((entry) => <SessionRecap key={entry.number} recap={entry} />)}
        </details>
      )}
    </section>
  );
}
