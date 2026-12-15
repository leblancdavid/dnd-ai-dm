import type { SpellKey } from "@dnd/rules-engine";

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
  return null;
}
