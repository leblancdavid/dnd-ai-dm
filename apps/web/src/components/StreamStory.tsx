import type { ReactNode } from "react";
import { storyNarrationParts, type ChatMessage, type CombatState } from "@dnd/shared";
import StoryStream, { type DraftTurn, type SpokenPart } from "./StoryStream";

interface Props {
  messages: ChatMessage[];
  combat: CombatState | null;
  token: string;
  canIllustrate?: boolean;
  speaking: SpokenPart | null;
  draft: DraftTurn | null;
  children: ReactNode;
}

export default function StreamStory({ messages, combat, token, canIllustrate, speaking, draft, children }: Props) {
  // Use the saved narration used for read-aloud. The full log also contains
  // host directions, individual decision answers, and mechanical results.
  const story = messages.flatMap((message) =>
    message.role === "assistant" && message.narration?.length
      ? [{ ...message, content: message.narration.join("\n\n"), toolEvents: [] }]
      : [],
  );
  const draftText = draft && storyNarrationParts(draft.text).map(({ text }) => text).join("\n\n");

  return (
    <section aria-label="Shared story" className={`table-layout${combat ? " table-layout-combat" : ""}`}>
      <div className="story-column">
        {children}
        {story.length > 0 || draftText
          ? <StoryStream messages={story} draft={draftText ? { text: draftText, tools: [] } : null}
              myPlayerId="" visible token={token} canIllustrate={canIllustrate} speaking={speaking} narrationOnly />
          : <p className="empty">Story narration will appear here.</p>}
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
