import { EncounterAftermathSchema, type ChatMessage } from "@dnd/shared";

const rescueOutcome = {
  saved: "Full rescue!",
  partial: "Partial rescue. You saved what you could.",
  lost: "Too late for the rescue. You can still choose how the story ends.",
};

export function latestEncounterAftermath(messages: ChatMessage[]) {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message.role === "user" || message.combatTurn?.announcement ||
      message.toolEvents.some(({ name }) => name === "start_combat") || message.content.includes("**Combat begins.**")) return;
    const result = EncounterAftermathSchema.safeParse(message.toolEvents.find(({ name }) => name === "encounter_aftermath")?.result);
    const legacyOutcome = /^\*\*(Victory|Defeat|Retreat|Combat ends)\.\*\*/.exec(message.content)?.[1];
    const aftermath = result.success ? result.data : legacyOutcome ? {
      outcome: legacyOutcome === "Combat ends" ? "ended" : legacyOutcome.toLowerCase(),
      downedHeroes: [],
      mission: undefined,
    } : undefined;
    if (aftermath) {
      const loot = message.toolEvents.find(({ name }) => name === "encounter_loot")?.result;
      const value = loot && typeof loot === "object" && "silverValue" in loot ? loot.silverValue : undefined;
      return { id: message.id, ...aftermath, silverValue: typeof value === "number" && value > 0 ? value : 0 };
    }
  }
}

export default function EncounterAftermath({ result, question, nextHero, injured, onSupplies, onTreasure, onContinue }: {
  result: NonNullable<ReturnType<typeof latestEncounterAftermath>>;
  question?: string | null;
  nextHero?: string;
  injured?: string[];
  onSupplies?: () => void;
  onTreasure: () => void;
  onContinue: () => void;
}) {
  const title = result.outcome === "victory" ? "Victory"
    : result.outcome === "defeat" ? "Defeat" : result.outcome === "retreat" ? "Retreat" : "Encounter ended";
  const gold = Math.floor(result.silverValue / 10);
  const silver = result.silverValue % 10;
  const treasure = [gold ? `${gold} gp` : "", silver ? `${silver} sp` : ""].filter(Boolean).join(" and ");
  return (
    <section className="encounter-aftermath" aria-label="Encounter aftermath">
      <p className="eyebrow">Encounter aftermath</p>
      <h2>{result.outcome==="victory" && (question || nextHero) ? "Battle won · The story continues" : title}</h2>
      {nextHero && <p role="status"><strong>{nextHero}</strong> has the next decision.</p>}
      {question && <p><strong>Your next decision:</strong> {question}</p>}
      {result.outcome === "victory" && result.mission && <p>
        <strong>{result.mission.subject}:</strong> {rescueOutcome[result.mission.result]}
      </p>}
      {result.downedHeroes.length > 0 && <p>
        <strong>{result.outcome === "retreat" ? "Down when the party retreated:" : "Down when combat ended:"}</strong> {result.downedHeroes.join(", ")}
      </p>}
      {injured?.length && result.outcome==="victory" ? <p>
        <strong>Check wounds before moving on:</strong> {injured.join(", ")}.
        Open supplies for healing spells or a short rest. Heroes at 0 HP need help first.
      </p> : null}
      {treasure && <details>
        <summary>Review loot</summary>
        <p>The story log recorded party treasure worth <strong>{treasure}</strong>.</p>
        <button type="button" className="ghost-button" onClick={onTreasure}>Open party treasure</button>
      </details>}
      <div className="aftermath-actions">
        {onSupplies && <button type="button" className="ghost-button" onClick={onSupplies}>Open supplies</button>}
        <button type="button" className="ghost-button" onClick={onContinue}>Continue the story</button>
      </div>
    </section>
  );
}
