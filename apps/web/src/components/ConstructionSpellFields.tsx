import { CircleCreatureTypeSchema, CreationMaterialSchema, PassageMaterialSchema, SanctumProtectionSchema } from "@dnd/shared";
import type { SpellKey } from "@dnd/rules-engine";

export function constructionDraft(spell: SpellKey, form: FormData): string | null {
  const values = (name: string) => form.getAll(name).join(", ");
  switch (spell) {
    case "arcane_lock": {
      const names = form.get("lock-authorized");
      const password = form.get("lock-password");
      return [names && `Authorized creatures: ${names}.`, password && `Spoken password: “${password}”.`].filter(Boolean).join(" ");
    }
    case "magic_mouth":
      return `Trigger within 30 feet: ${form.get("mouth-trigger")}. Say “${form.get("mouth-message")}”. ${form.has("mouth-repeat") ? "Repeat on each trigger." : "Deliver once."}`;
    case "private_sanctum":
      return `A ${form.get("construction-size")}-foot cube. Block: ${values("sanctum-protections")}.`;
    case "magic_circle":
      return `${form.has("circle-reversed") ? "Reverse the circle to contain" : "Ward the circle against"}: ${values("circle-creatures")}.`;
    case "creation":
      return `The object fits a ${form.get("construction-size")}-foot cube. Materials: ${values("creation-materials")}.`;
    case "fabricate":
      return `Raw material: ${form.get("fabricate-material")} (${form.has("fabricate-mineral") ? "mineral" : "non-mineral"}). The result occupies ${form.get("fabricate-cubes")} connected 5-foot cubes.`;
    case "stone_shape":
      return `Shape it into ${form.get("stone-shape")}. The stone is at most ${form.get("construction-size")} ft across, with ${form.get("stone-hinges")} hinges${form.has("stone-latch") ? " and a latch" : ""}.`;
    case "passwall":
      return `Open a passage in ${form.get("passage-material")}: ${form.get("passage-width")} ft wide, ${form.get("passage-height")} ft tall, and ${form.get("passage-depth")} ft deep.`;
    case "hallucinatory_terrain":
      return `Make the terrain appear to be ${form.get("terrain-appearance")}.`;
    default:
      return null;
  }
}

function NumberField({ label, name, min = 1, max, initial, disabled, fractions }: {
  label: string; name: string; min?: number; max: number; initial: number; disabled: boolean; fractions?: boolean;
}) {
  return <label className="field"><span>{label}</span>
    <input name={name} type="number" min={min} max={max} step={fractions ? "any" : 1} defaultValue={initial} required disabled={disabled} />
  </label>;
}

function Choices({ label, name, options, disabled }: { label: string; name: string; options: readonly string[]; disabled: boolean }) {
  return <label className="field"><span>{label}</span>
    <select name={name} multiple size={options.length} defaultValue={options.slice(0, 1)} required disabled={disabled}>
      {options.map((option) => <option key={option} value={option}>{option}</option>)}
    </select>
  </label>;
}

export default function ConstructionSpellFields({ spell, disabled }: { spell: SpellKey; disabled: boolean }) {
  switch (spell) {
    case "arcane_lock": return <>
      <label className="field"><span>Authorized creatures (optional, comma-separated)</span>
        <input name="lock-authorized" maxLength={500} disabled={disabled} />
      </label>
      <label className="field"><span>Spoken password (optional)</span>
        <input name="lock-password" maxLength={80} disabled={disabled} />
      </label>
    </>;
    case "magic_mouth": return <>
      <label className="field"><span>Visual or audible trigger within 30 feet</span>
        <input name="mouth-trigger" maxLength={160} required disabled={disabled} />
      </label>
      <label className="field"><span>Message (up to 25 words)</span>
        <input name="mouth-message" maxLength={500} pattern="\s*\S+(?:\s+\S+){0,24}\s*" required disabled={disabled} />
      </label>
      <label><input name="mouth-repeat" type="checkbox" disabled={disabled} /> Repeat on every trigger</label>
    </>;
    case "private_sanctum": return <>
      <NumberField label="Cube side in feet (100 at base level)" name="construction-size" min={5} max={600} initial={5} disabled={disabled} />
      <Choices label="Protections (choose one or more)" name="sanctum-protections" options={SanctumProtectionSchema.options} disabled={disabled} />
    </>;
    case "magic_circle": return <>
      <Choices label="Affected creature types (choose one or more)" name="circle-creatures" options={CircleCreatureTypeSchema.options} disabled={disabled} />
      <label><input name="circle-reversed" type="checkbox" disabled={disabled} /> Reverse the circle to contain these creatures</label>
    </>;
    case "creation": return <>
      <NumberField label="Cube side in feet (5 at base level)" name="construction-size" min={0.1} max={25} initial={5} disabled={disabled} fractions />
      <Choices label="Materials (choose one or more)" name="creation-materials" options={CreationMaterialSchema.options} disabled={disabled} />
    </>;
    case "fabricate": return <>
      <label className="field"><span>Available raw materials</span><input name="fabricate-material" maxLength={160} required disabled={disabled} /></label>
      <label><input name="fabricate-mineral" type="checkbox" disabled={disabled} /> Metal, stone, or other mineral (one cube maximum)</label>
      <NumberField label="Connected 5-foot cubes" name="fabricate-cubes" max={8} initial={1} disabled={disabled} />
    </>;
    case "stone_shape": return <>
      <label className="field"><span>Desired shape</span><input name="stone-shape" maxLength={160} required disabled={disabled} /></label>
      <NumberField label="Largest dimension in feet" name="construction-size" min={0.1} max={5} initial={5} disabled={disabled} fractions />
      <NumberField label="Hinges" name="stone-hinges" min={0} max={2} initial={0} disabled={disabled} />
      <label><input name="stone-latch" type="checkbox" disabled={disabled} /> Add a latch</label>
    </>;
    case "passwall": return <>
      <label className="field"><span>Surface material</span>
        <select name="passage-material" disabled={disabled}>
          {PassageMaterialSchema.options.map((material) => <option key={material} value={material}>{material}</option>)}
        </select>
      </label>
      <NumberField label="Width in feet" name="passage-width" min={0.1} max={5} initial={5} disabled={disabled} fractions />
      <NumberField label="Height in feet" name="passage-height" min={0.1} max={8} initial={8} disabled={disabled} fractions />
      <NumberField label="Depth in feet" name="passage-depth" min={0.1} max={20} initial={20} disabled={disabled} fractions />
    </>;
    case "hallucinatory_terrain": return <label className="field"><span>Illusory terrain</span>
      <input name="terrain-appearance" maxLength={160} required disabled={disabled} />
    </label>;
    default: return null;
  }
}
