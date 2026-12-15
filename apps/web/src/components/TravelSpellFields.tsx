import { TeleportFamiliaritySchema } from "@dnd/shared";
import type { SpellKey } from "@dnd/rules-engine";

export function travelDraft(spell: SpellKey, form: FormData): string | null {
  const party = form.get("travelers");
  const companions = party ? ` Companions: ${party}.` : "";
  const stay = form.has("stay-behind") ? " I stay behind." : "";
  switch (spell) {
    case "teleport": {
      const object = form.get("teleport-object");
      return `Destination familiarity: ${form.get("teleport-familiarity")}.${object
        ? ` Send only ${object}, fitting within a 10-foot cube.` : companions}`;
    }
    case "teleportation_circle": return `Use the known circle sigils.${companions}${stay}`;
    case "plane_shift": return `Destination plane: ${form.get("travel-plane")}.${companions}`;
    case "word_of_recall":
      return form.get("recall-mode") === "designate" ? "Designate this site as my sanctuary." : `Recall to my designated sanctuary.${companions}`;
    case "transport_via_plants": return `Link the nearby ${form.get("source-plant")} to the destination plant.${companions}${stay}`;
    case "wind_walk": return `Take cloud form.${companions}`;
    case "pass_without_trace": return `Protect these heroes within 30 feet: ${party}.`;
    case "rope_trick": return `Use ${form.get("rope-feet")} feet of rope.`;
    default: return null;
  }
}

function Travelers({ limit, disabled, portals, recipients }: {
  limit: number; disabled: boolean; portals?: boolean; recipients?: boolean;
}) {
  return <>
    <label className="field">
      <span>{recipients ? "Heroes to protect (include yourself if chosen)" : `Companions (up to ${limit}, comma-separated)`}</span>
      <input name="travelers" maxLength={500} required={recipients} disabled={disabled} />
    </label>
    {portals && <label><input name="stay-behind" type="checkbox" disabled={disabled} /> I stay behind.</label>}
  </>;
}

export default function TravelSpellFields({ spell, disabled }: { spell: SpellKey; disabled: boolean }) {
  switch (spell) {
    case "teleport": return <>
      <label className="field">
        <span>Destination familiarity</span>
        <select name="teleport-familiarity" defaultValue="" required disabled={disabled}>
          <option value="" disabled>Choose familiarity</option>
          {TeleportFamiliaritySchema.options.map((option) => <option key={option}>{option}</option>)}
        </select>
      </label>
      <Travelers limit={8} disabled={disabled} />
      <label className="field"><span>Or send only one object that fits a 10-foot cube</span>
        <input name="teleport-object" maxLength={160} disabled={disabled} />
      </label>
    </>;
    case "teleportation_circle": return <Travelers limit={20} portals disabled={disabled} />;
    case "plane_shift": return <>
      <label className="field"><span>Destination plane</span><input name="travel-plane" maxLength={160} required disabled={disabled} /></label>
      <Travelers limit={8} disabled={disabled} />
    </>;
    case "word_of_recall": return <>
      <label className="field"><span>Use</span><select name="recall-mode" disabled={disabled}>
        <option value="return">Return to my sanctuary</option><option value="designate">Designate this site as my sanctuary</option>
      </select></label>
      <Travelers limit={5} disabled={disabled} />
    </>;
    case "transport_via_plants": return <>
      <label className="field"><span>Nearby Large or larger plant</span><input name="source-plant" maxLength={160} required disabled={disabled} /></label>
      <Travelers limit={20} portals disabled={disabled} />
    </>;
    case "wind_walk": return <Travelers limit={10} disabled={disabled} />;
    case "pass_without_trace": return <Travelers limit={20} recipients disabled={disabled} />;
    case "rope_trick": return <label className="field"><span>Length of rope in feet</span>
      <input name="rope-feet" type="number" min={0.1} max={60} step="any" required disabled={disabled} />
    </label>;
    default: return null;
  }
}
