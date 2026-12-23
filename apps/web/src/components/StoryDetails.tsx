import { createContext, useContext, useState, type ReactNode } from "react";
import { storyNamePattern, type TableState } from "@dnd/shared";
import { Portrait, PortraitParty, type HeroArt } from "./CombatantToken";
import PromptDialog from "./PromptDialog";
import FieldMark from "./FieldMark";
import SceneIllustration from "./SceneIllustration";

const labels = { hero: "Adventurer", enemy: "Enemy", npc: "Person", object: "Item" };
type Detail = { kind: keyof typeof labels; name: string; excerpt: string };
const Inspect = createContext<((detail: Detail) => void) | null>(null);

export function StoryName({ kind, children, playerName }: { kind: Detail["kind"]; children: ReactNode; playerName?:string }) {
  const inspect = useContext(Inspect);
  const className = `story-mention-${kind}`;
  // Keep the owner outside the name button: its text is the character lookup key.
  const name = !inspect ? <span className={className}>{children}</span> : <button type="button" className={`story-name ${className}`} aria-haspopup="dialog"
    title={kind === "npc" ? "View character notes" : kind === "object" ? "View item notes" : undefined}
    onClick={e => {
      const button = e.currentTarget;
      inspect({ kind, name: button.textContent ?? "", excerpt: button.closest("p")?.textContent ?? "" });
    }}>{children}</button>;
  return <>{name}{playerName && <span className="story-player-name"> ({playerName})</span>}</>;
}

export function StoryDetails({ children, table, art }: { children: ReactNode; table?: TableState; art?: HeroArt[] }) {
  const [selected, select] = useState<Detail | null>(null);
  // Shared screens only receive the passage already on screen, never the host's state.
  const key = selected?.name.toLowerCase();
  const matches = table?.characters.filter(c => c.name.toLowerCase().split(" ")[0] === key);
  const hero = selected?.kind === "hero" && (table?.characters.find(c => c.name.toLowerCase() === key)
    ?? (matches?.length === 1 ? matches[0] : undefined));
  const pattern = key && storyNamePattern([key]);
  const notes = pattern && table?.play.progress.exploration
    .filter(entry => entry.text.search(pattern) >= 0).slice(-2);
  return <Inspect.Provider value={select}>
    <PortraitParty.Provider value={table?.characters ?? art ?? []}>{children}</PortraitParty.Provider>
    {selected && <PromptDialog title={hero ? hero.name : selected.name} error={null} onDismiss={() => select(null)} dismissLabel="Close">
      <div className="field-entry">
        {selected.kind === "object" ? <FieldMark kind="clue" /> :
          <Portrait name={hero ? hero.name : selected.name} hero={hero || undefined} enemy={selected.kind === "enemy"} npc={selected.kind === "npc"} />}
        <strong>{hero ? `Level ${hero.level} · ${hero.ancestry} ${hero.className}` : labels[selected.kind]}</strong>
      </div>
      <blockquote>{selected.excerpt}</blockquote>
      {notes && notes.length > 0 && <><h3>From the journal</h3>{notes.map(({ text }, i) => <p key={i}>{text}</p>)}</>}
    </PromptDialog>}
  </Inspect.Provider>;
}

export function SceneCard({ location, objective, situation, illustration, onClose }: {
  location?: string; objective?: string; situation?: ReactNode; illustration?: { token: string; messageId: string }; onClose: () => void;
}) {
  return <PromptDialog title="Where are we?" error={null} onDismiss={onClose} dismissLabel="Back to the table">
    <div className="location-plate">
      {illustration && <SceneIllustration key={illustration.messageId} {...illustration} />}
      <strong>{location || "Location unknown"}</strong>
    </div>
    <h3>Current lead</h3><p>{objective || "No active lead. Ask the Dungeon Master what stands out."}</p>
    {situation && <><h3>Right now</h3><p>{situation}</p></>}
  </PromptDialog>;
}
