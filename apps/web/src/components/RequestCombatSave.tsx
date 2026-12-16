import { ABILITIES, ABILITY_LABELS, RequestCombatSaveSchema, type Combatant, type RequestCombatSaveInput } from "@dnd/shared";

export default function RequestCombatSave({ targets, disabled, onRequest }:
  { targets: Combatant[]; disabled: boolean; onRequest: (input: RequestCombatSaveInput) => void }) {
  if (!targets.length) return null;
  return (
    <details className="panel">
      <summary>Request a saving throw</summary>
      <form onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const input = RequestCombatSaveSchema.safeParse({
          targetId: fields.get("targetId"),
          ability: fields.get("ability"),
          dc: Number(fields.get("dc")),
          reason: fields.get("reason"),
          againstPoison: fields.has("againstPoison"),
          magical: fields.has("magical"),
          againstCharm: fields.has("againstCharm"),
          againstFear: fields.has("againstFear"),
          visibleEffect: fields.has("visibleEffect"),
        });
        if (input.success) onRequest(input.data);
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
            <span>Saving throw ability</span>
            <select name="ability" defaultValue="dex">
              {ABILITIES.map((ability) => <option key={ability} value={ability}>{ABILITY_LABELS[ability]}</option>)}
            </select>
          </label>
          <label className="field">
            <span>Base DC</span>
            <input name="dc" type="number" min={1} max={40} defaultValue={10} required />
          </label>
          <label className="field">
            <span>What forced the save?</span>
            <input name="reason" maxLength={200} pattern=".*\S.*" required />
          </label>
          <label>
            <input name="againstPoison" type="checkbox" /> Failure can inflict the poisoned condition
          </label>
          <label><input name="magical" type="checkbox" /> Magical effect</label>
          <label><input name="againstCharm" type="checkbox" /> Resist being charmed</label>
          <label><input name="againstFear" type="checkbox" /> Resist being frightened</label>
          <label><input name="visibleEffect" type="checkbox" /> Hero can see the effect (Danger Sense on Dexterity saves)</label>
          <button className="primary-button" type="submit">Send saving throw</button>
        </fieldset>
      </form>
    </details>
  );
}
