import { CombatVulnerabilityInputSchema, DamageTypeSchema, type Combatant, type CombatVulnerabilityInput } from "@dnd/shared";

interface Props {
  turnId: string;
  targets: Combatant[];
  disabled: boolean;
  onUpdate: (input: CombatVulnerabilityInput) => void;
}

export default function CombatVulnerabilities({ turnId, targets, disabled, onUpdate }: Props) {
  if (!targets.length) return null;
  return (
    <details className="panel">
      <summary>Manage hero damage vulnerabilities</summary>
      <p className="small">Effects last until removed or the encounter ends.</p>
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const input = CombatVulnerabilityInputSchema.safeParse({
          turnId,
          operation: "add",
          targetId: fields.get("targetId"),
          type: fields.get("type"),
          source: fields.get("source"),
        });
        if (input.success) onUpdate(input.data);
      }}>
        <fieldset disabled={disabled}>
          <label className="field">
            <span>Hero</span>
            <select name="targetId" required defaultValue="">
              <option value="" disabled>Choose a hero</option>
              {targets.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Damage type</span>
            <select name="type">
              {DamageTypeSchema.options.map((type) => <option key={type} value={type}>{type}</option>)}
              <option value="all">All damage types</option>
            </select>
          </label>
          <label className="field">
            <span>Source</span>
            <input name="source" maxLength={100} pattern=".*\S.*" placeholder="Spell, curse, or item" required />
          </label>
          <button type="submit" className="primary-button">Add vulnerability</button>
        </fieldset>
      </form>
      {targets.map(({ id, name, vulnerabilities }) => vulnerabilities?.map(({ type, source }) => {
        const label = `${name}: ${type === "all" ? "all damage types" : type} (${source})`;
        return (
          <p key={JSON.stringify([id, type, source])}>
            {label}{" "}
            <button type="button" className="ghost-button" disabled={disabled} aria-label={`Remove vulnerability from ${label}`}
              onClick={() => onUpdate({ turnId, operation: "remove", targetId: id, type, source })}>Remove</button>
          </p>
        );
      }))}
    </details>
  );
}
