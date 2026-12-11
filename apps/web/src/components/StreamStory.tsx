import type { ReactNode } from "react";
import type { ChatMessage, CombatState } from "@dnd/shared";
import StoryStream, { type DraftTurn, type StoryPlayback } from "./StoryStream";

interface Props {
  messages: ChatMessage[];
  combat: CombatState | null;
  token: string;
  playback: StoryPlayback;
  draft: DraftTurn | null;
  children: ReactNode;
  footer?: ReactNode;
}

export default function StreamStory({ messages, combat, token, playback, draft, children, footer }: Props) {
  // Use the saved narration used for read-aloud. The full log also contains
  // host directions, individual decision answers, and mechanical results.
  const story = messages.flatMap((message) =>
    message.role === "assistant" && message.narration?.length
      ? [{ ...message, content: message.narration.join("\n\n"), toolEvents: [] }]
      : [],
  );

  return (
    <section aria-label="Shared story" className={`table-layout${combat ? " table-layout-combat" : ""}`}>
      <div className="story-column">
        {children}
        {story.length > 0 || draft || playback.resolving
          ? <StoryStream messages={story} draft={draft ? { ...draft, tools: [] } : null}
              myPlayerId="" visible token={token} playback={playback} narrationOnly />
          : <p className="empty">Story narration will appear here.</p>}
        {footer}
      </div>
      {combat && (
        <aside className="sidebar" aria-label="Encounter">
          <section className="panel">
            <header className="panel-head">
              <h2>Initiative</h2>
              <span className="panel-count">Round {combat.round}</span>
            </header>
            <ol className="combat-list">
              {combat.combatants.map(({ id, name, withdrawn }, index) => {
                const current = index === combat.turnIndex;
                return (
                  <li key={id} className={`combatant${current ? " current" : ""}`} aria-current={current || undefined}>
                    <strong className="combatant-main">{name}</strong>
                    {withdrawn && <span className="muted small">Retreated</span>}
                    {current && <span className="turn-tag">Turn</span>}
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
