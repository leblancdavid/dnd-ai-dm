import type { ReactNode } from "react";
import { combatantReadiness, playerToolEvent, type ChatMessage, type Combatant, type CombatState } from "@dnd/shared";
import { combatConditions } from "@dnd/rules-engine";
import type { StoryHighlights } from "../story-highlights";
import { InitiativeHeading } from "./CombatTracker";
import CombatantToken from "./CombatantToken";
import StoryStream, { type DraftTurn, type StoryPlayback } from "./StoryStream";

interface Props {
  messages: ChatMessage[];
  combat: CombatState | null;
  characterLabel: (combatant: Combatant) => string;
  token: string;
  playback: StoryPlayback;
  draft: DraftTurn | null;
  highlights?: StoryHighlights;
  children: ReactNode;
  footer?: ReactNode;
}

export default function StreamStory({ messages, combat, characterLabel, token, playback, draft, highlights, children, footer }: Props) {
  if (combat) {
    const acting = combat.combatants[combat.turnIndex];
    const combatants = combat.combatants.filter(f => f.kind === "pc" || !f.hiding);
    combat = acting && combatants.includes(acting) ? { ...combat, combatants, turnIndex: combatants.indexOf(acting) } : null;
  }
  // The shared screen uses saved read-aloud prose and public player rolls.
  const story = messages.flatMap((message) =>
    message.role === "assistant" && !message.privateTo && (message.narration?.length || message.playerRollBy)
      ? [{
          ...message,
          content: message.narration?.join("\n\n") ?? "",
          toolEvents: message.playerRollBy ? message.toolEvents.map(playerToolEvent) : [],
        }]
      : [],
  );

  return (
    <section aria-label="Shared story" className={`table-layout${combat ? " table-layout-combat" : ""}`}>
      <div className="story-column">
        {children}
        {story.length > 0 || draft || playback.resolving
          ? <StoryStream messages={story} draft={draft ? { ...draft, tools: [] } : null}
              myPlayerId="" visible token={token} playback={playback} highlights={highlights} narrationOnly pinSceneImage />
          : <p className="empty">Story narration will appear here.</p>}
        {footer}
      </div>
      {combat && (
        <aside className="sidebar" aria-label="Encounter">
          <section className="panel initiative-panel">
            <InitiativeHeading combat={combat} characterLabel={characterLabel} />
            <ol className="combat-list" role="list" aria-label="Turn order">
              {combat.combatants.map((fighter, index) => {
                const current = index === combat.turnIndex;
                const position = combat.layout?.zones.find(({ id }) => id === fighter.zoneId)?.name;
                const status = [combatantReadiness(fighter), position, ...combatConditions(fighter)].filter(Boolean).join(" · ");
                return (
                  <li key={fighter.id} className={`combatant${current ? " current" : ""}`} aria-current={current || undefined}>
                    <CombatantToken combatant={fighter} />
                    <div className="combatant-main">
                      <div className="combatant-line"><strong>{characterLabel(fighter)}</strong></div>
                      <div className="combatant-meta">{status}</div>
                    </div>
                    {current && <span className="turn-tag" aria-hidden="true">Acting</span>}
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      )}
    </section>
  );
}
