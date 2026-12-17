import type { CampaignProgressCommand, Character, ExplorationSpellEffect, SpellCompanion } from "@dnd/shared";

type JournalControls = { revision: number; disabled: boolean; onUpdate?: (command: CampaignProgressCommand) => Promise<boolean> };

export function RecoveryJournal({ effect, characters, revision, disabled, onUpdate, now }: JournalControls & {
  effect: ExplorationSpellEffect; characters: Character[]; now: number;
}) {
  const details = effect.recovery;
  switch (details?.spell) {
    case "goodberry": return <>
      <p className="small">{details.berries} enchanted {details.berries === 1 ? "berry" : "berries"} left.</p>
      {onUpdate && <form className="journal-controls" onSubmit={(event) => {
        event.preventDefault();
        const heroId = String(new FormData(event.currentTarget).get("berry-eater") ?? "");
        if (heroId) void onUpdate({ kind: "eat-goodberry", revision, effectId: effect.id, heroId, possessionConfirmed: true });
      }}>
        <label className="field"><span>Hero eating a berry</span>
          <select name="berry-eater" required disabled={disabled} defaultValue="">
            <option value="" disabled>Choose a hero</option>
            {characters.filter(({ hp }) => hp > 0).map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label><input type="checkbox" required disabled={disabled} /> The hero has the berry.</label>
        <button className="ghost-button" type="submit" disabled={disabled}>Eat Goodberry</button>
      </form>}
    </>;
    case "regenerate": return <p className="small">Restores 10 HP per exploration minute.
      {details.limb && ` ${details.limb}: ${details.reattach || (effect.regenerateStart ?? now) + 2 <= now ? "Restored" : "Regrowing"}.`}</p>;
    case "heroes_feast": return <p className="small">Diners: {details.heroIds.map((id) => characters.find((hero) => hero.id === id)?.name).filter(Boolean).join(", ")}.</p>;
    case "enhance_ability": return <p className="small">{details.ability.toUpperCase()} checks have advantage for {
      details.heroIds.map((id) => characters.find((hero) => hero.id === id)?.name).filter(Boolean).join(", ")}.
      {effect.endurancePools?.map(({ heroId, hp }) => ` ${characters.find(({ id }) => id === heroId)?.name ?? "Hero"}: ${hp} temporary HP.`)}</p>;
    case "alter_self": return <p className="small">{details.form.mode}
      {details.form.mode === "appearance" && ` · ${details.form.appearance}`}
      {details.form.mode === "natural weapon" && ` · ${details.form.weapon} · 1d6 ${details.form.damageType}`}</p>;
    case "faithful_hound": return <p className="small">Password: {details.password} · Bite attack bonus: {effect.houndAttackBonus}</p>;
    default: return null;
  }
}

export function CompanionJournal({ companions, revision, now, disabled, onUpdate }: JournalControls & {
  companions: SpellCompanion[]; now: number;
}) {
  return <details open><summary>Magical companions</summary>
    <ul>{companions.map((entry) => <li key={entry.id}><strong>{entry.name}</strong>
       {entry.kind === "awakened" ? ` · Awakened ${entry.originalKind} · Intelligence 10 · ${entry.language}${
         (entry.charmedUntilMinute ?? 0) > now ? " · Charmed" : ""}` : ` · ${entry.kind} · ${entry.form} (${entry.spirit}) · ${entry.status}`}
       {entry.kind === "familiar" && entry.hp !== undefined && ` · ${entry.hp} HP remaining`}
      {onUpdate && entry.kind !== "awakened" && <form className="journal-controls" onSubmit={(event) => {
        event.preventDefault();
        const action = new FormData(event.currentTarget).get("companion-action");
        if (action === "dismiss" || action === "recall" || action === "lost" || action === "release") {
          void onUpdate({ kind: "change-companion", revision, companionId: entry.id, action, sceneConfirmed: true });
        }
      }}>
        <label className="field"><span>Companion action</span>
          <select name="companion-action" disabled={disabled}>
            {entry.status === "present" && <><option value="dismiss">Dismiss</option><option value="lost">Mark lost at 0 HP</option></>}
            {entry.kind === "familiar" && entry.status === "dismissed" && <option value="recall">Recall</option>}
            <option value="release">Release the bond</option>
          </select>
        </label>
        <button className="ghost-button" type="submit" disabled={disabled}>Apply</button>
      </form>}
    </li>)}</ul>
  </details>;
}
