import { useEffect, useId, useState } from "react";
import { api } from "../api";
import { storyNamePattern, type TableState } from "@dnd/shared";
import { partySide } from "@dnd/rules-engine";
import { Portrait } from "./CombatantToken";
import FieldMark from "./FieldMark";

export function PartyStrip({ state, waiting, lobby = false }: {
  state: TableState; waiting: string[]; lobby?: boolean;
}) {
  const id = useId();
  const decision = state.play.session.decision;
  const members = state.players.filter(p => p.role === "player").map(player => {
    const hero = state.characters.find(c => c.playerId === player.id);
    const online = state.onlinePlayerIds.includes(player.id);
    const status = lobby ? state.lobby.readyPlayerIds.includes(player.id) ? "Ready" : hero ? "Getting ready" : "Creating hero"
      : waiting.includes(player.id) ? "Choosing" : decision?.playerIds.includes(player.id) ? "Answered"
      : state.turn.activePlayerId === player.id ? "Acting" : "";
    return { id: player.id, hero, online, status, name: hero?.name ?? player.name };
  });
  if (!members.length) return null;
  const roster = <ul className="party-presence" aria-label="Player availability" aria-live="polite">
    {members.map(({ id, hero, name, status, online }) => <li key={id}>
      <Portrait name={name} hero={hero} />
      <span><strong>{name}</strong><small>{online ? "Online" : "Offline"}{status && ` · ${status}`}</small></span>
    </li>)}
  </ul>;
  if (lobby) return roster;
  return <>
    <button type="button" className="party-strip" aria-label="Who’s at the table?" {...{ popovertarget: id }}>
      {members.slice(0, 4).map(({ id, name, hero, status, online }) =>
        <span key={id} title={`${name} · ${online ? "Online" : "Offline"} ${status}`} data-status={status} data-online={online}>
          <Portrait name={name} hero={hero} />
        </span>)}
      {members.length > 4 && <small className="wide-count">+{members.length - 4}</small>}
      {members.length > 2 && <small className="narrow-count">+{members.length - 2}</small>}
    </button>
    <div id={id} className="party-popover" {...{ popover: "auto" }}>{roster}</div>
  </>;
}

// Only index already-visible records. A stat block can contain unexplored weaknesses.
export function AdventureBook({ state, token }: { state: TableState; token: string }) {
  const [archive, setArchive] = useState<string[] | null>();
  useEffect(() => {
    const controller = new AbortController();
    api.bestiary(token, controller.signal).then(names => {
      if (!controller.signal.aborted) setArchive(names);
    }, () => { if (!controller.signal.aborted) setArchive(null); });
    return () => controller.abort();
  }, [token, state.play.session.storyRun]);
  const { progress } = state.play;
  const people = new Set(progress.storyNames?.filter(n => n.kind === "npc").map(n => n.name));
  const foes = new Set([...(archive ?? []), ...state.messages.flatMap(m => m.privateTo ? [] : m.combatTurn?.enemyNames ?? [])]);
  const visible = state.combat?.active ? state.combat.combatants.filter(c => !partySide(c) && !c.hiding) : [];
  visible.forEach(c => foes.add(c.name));
  const entries = (names: Set<string>, enemy: boolean) => Array.from(names, name => {
    const pattern = storyNamePattern([name]);
    const notes = progress.exploration.filter(n => n.text.search(pattern) >= 0);
    const weaknesses = new Set(visible.filter(c => enemy && c.name === name).flatMap(c => c.vulnerabilities?.map(v => v.type) ?? []));
    return <article key={name}>
      <Portrait name={name} npc={!enemy} enemy={enemy} /><strong>{name}</strong>
      {weaknesses.size > 0 && <p>Currently vulnerable to {Array.from(weaknesses).join(", ")} damage.</p>}
      {notes.map((n, i) => <p key={i}>{n.text}</p>)}
    </article>;
  });
  return <nav aria-label="Journal chapters" className="adventure-book">
    {(["Quests", "Locations", "Chronicle", "Treasure"] as const).map(chapter =>
      <button key={chapter} type="button" className="chip" disabled={chapter === "Locations" && !progress.areas.length} onClick={() => {
        const target = document.getElementById(chapter === "Treasure" ? "party-treasure" : `journal-${chapter}`);
        if (target instanceof HTMLDetailsElement) target.open = true;
        target?.focus();
        target?.scrollIntoView({ block: "start" });
      }}><FieldMark kind={chapter === "Locations" ? "place" : "clue"} />{chapter}</button>)}
    <details><summary>People · {people.size}</summary>
      {people.size ? entries(people, false) : <p>Names appear here as you meet people in the story.</p>}
    </details>
    <details><summary>Bestiary · {foes.size}</summary>
      <p className="small muted">{archive === null ? "Older encounters couldn’t load. Reopen the journal to retry."
        : "Creatures seen in public encounters. Active vulnerabilities are shown during combat."}</p>
      {entries(foes, true)}
    </details>
  </nav>;
}
