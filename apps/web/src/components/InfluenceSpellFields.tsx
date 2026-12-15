import type { SpellKey } from "@dnd/rules-engine";
import { DOMINATION_SPELLS } from "@dnd/shared";

const domination = new Set<string>(DOMINATION_SPELLS);

export function influenceDraft(spell: SpellKey, form: FormData) {
  const image = form.get("image");
  const trigger = form.get("image-trigger");
  const course = form.get("suggested-course");
  const targets = form.get("influence-targets");
  const condition = form.get("suggestion-condition");
  const aura = form.get("false-aura");
  const mask = form.get("aura-mask");
  if (image) return `Image (${form.get("image-size")}-foot cube): ${image}.${trigger
    ? ` Trigger: ${trigger}. The performance lasts ${form.get("performance-minutes")} minute(s).` : ""}`;
  if (course) return `Suggested course: ${course}.${targets ? ` Targets: ${targets}.` : ""}${condition ? ` If ${condition}.` : ""}`;
  if (spell === "seeming") return `Disguises: ${form.get("disguises")}.`;
  if (spell === "arcanists_magic_aura") return [
    aura && `False aura: ${aura}.`, mask && `Mask as ${mask}.`,
    aura && form.has("handling") && "The false aura is apparent when the object is handled.",
  ].filter(Boolean).join(" ");
  const order = form.get("enchantment-order");
  if (order) return `Command: ${order}.`;
  if (spell === "modify_memory") return `Memory changes: ${form.get("memory-edit")}. The event was ${
    form.get("memory-age")} minutes ago and lasted ${form.get("memory-duration")} minutes.`;
  if (spell === "calm_emotions") return `Intended effects for each humanoid: ${form.get("calm-intent")}.`;
  if (spell === "antipathy_sympathy") return `Use ${form.get("aura-mode")} for ${form.get("creature-kind")}. Focus: ${form.get("aura-focus")}.`;
}

export default function InfluenceSpellFields({ spell, disabled }: { spell: SpellKey; disabled: boolean }) {
  if (spell === "silent_image" || spell === "major_image" || spell === "programmed_illusion") {
    const size = spell === "silent_image" ? 15 : spell === "major_image" ? 20 : 30;
    return <>
      <label className="field"><span>Describe the image{spell === "programmed_illusion" && " and its scripted performance"}</span>
        <textarea name="image" maxLength={500} required disabled={disabled} />
      </label>
      <label className="field"><span>Width of the cube in feet</span>
        <input name="image-size" type="number" min={0.1} max={size} step="any" defaultValue={size} required disabled={disabled} />
      </label>
      {spell === "programmed_illusion" && <>
        <label className="field"><span>Visible or audible trigger within 30 feet</span>
          <input name="image-trigger" maxLength={160} required disabled={disabled} />
        </label>
        <label className="field"><span>Performance duration in minutes</span>
          <input name="performance-minutes" type="number" min={1} max={5} defaultValue={1} required disabled={disabled} />
        </label>
      </>}
    </>;
  }
  if (spell === "suggestion" || spell === "mass_suggestion") return <>
    {spell === "mass_suggestion" && <label className="field"><span>Up to twelve targets (comma-separated)</span>
      <input name="influence-targets" maxLength={500} required disabled={disabled} />
    </label>}
    <label className="field"><span>Suggested course of action (one or two sentences)</span>
      <textarea name="suggested-course" maxLength={500} required disabled={disabled} />
    </label>
    <label className="field"><span>Condition for the instruction (optional)</span>
      <input name="suggestion-condition" maxLength={160} disabled={disabled} />
    </label>
  </>;
  if (spell === "seeming") return <label className="field"><span>Creature names and their intended appearances</span>
    <textarea name="disguises" maxLength={500} required disabled={disabled} />
  </label>;
  if (spell === "arcanists_magic_aura") return <>
    <label className="field"><span>False aura, if used</span><input name="false-aura" maxLength={160} disabled={disabled} /></label>
    <label className="field"><span>False creature type or alignment, if used</span><input name="aura-mask" maxLength={160} disabled={disabled} /></label>
    <label><input type="checkbox" name="handling" disabled={disabled} /> Make the object's false aura apparent when handled.</label>
  </>;
  if (spell === "geas" || domination.has(spell)) return <label className="field">
    <span>{spell === "geas" ? "Command or prohibition" : "Initial telepathic command (optional)"}</span>
    <textarea name="enchantment-order" maxLength={500} required={spell === "geas"} disabled={disabled} />
  </label>;
  if (spell === "modify_memory") return <>
    <label className="field"><span>Describe the change to the memory</span>
      <textarea name="memory-edit" maxLength={500} required disabled={disabled} />
    </label>
    <label className="field"><span>How many minutes ago the event happened</span>
      <input name="memory-age" type="number" min={0} max={Number.MAX_SAFE_INTEGER} step="any" required disabled={disabled} />
    </label>
    <label className="field"><span>Event duration in minutes</span>
      <input name="memory-duration" type="number" min={0.01} max={10} step="any" required disabled={disabled} />
    </label>
  </>;
  if (spell === "calm_emotions") return <label className="field">
    <span>For each target, suppress charm and fear or specify whom they become indifferent toward</span>
    <textarea name="calm-intent" maxLength={500} required disabled={disabled} />
  </label>;
  if (spell === "antipathy_sympathy") return <>
    <label className="field"><span>Aura effect</span><select name="aura-mode" disabled={disabled}>
      <option value="antipathy">Antipathy (repel)</option><option value="sympathy">Sympathy (attract)</option>
    </select></label>
    <label className="field"><span>Kind of intelligent creature affected</span>
      <input name="creature-kind" maxLength={160} required disabled={disabled} />
    </label>
    <label className="field"><span>Focus kind and size (up to Huge, or a 200-foot cube)</span>
      <input name="aura-focus" maxLength={160} required disabled={disabled} />
    </label>
  </>;
  return null;
}
