import type { SpellKey } from "@dnd/rules-engine";
import { useState } from "react";

export function sceneMagicDraft(spell: SpellKey, form: FormData) {
  const value = (key: string) => String(form.get(`scene-${key}`) ?? "").trim();
  const password = value("password") && `Password: ${value("password")}.`;
  switch (spell) {
    case "forbiddance": return `Ward ${value("size")} square feet. Deal ${value("damage")} damage to ${value("creature-types")}. ${password}`;
    case "hallow": return `Radius: ${value("size")} feet.${value("creature-types") ? ` Exclude these types: ${value("creature-types")}.` : ""}${
      value("extra") ? ` Bind this additional effect: ${value("extra")}.` : ""}`;
    case "glyph_of_warding":
    case "symbol": return `Inscribe ${value("inscription") === "object" ? "inside a closable object" : `a surface ${value("size")} feet across`}. ` +
      `Trigger: ${value("trigger")}. ${password} ${spell === "symbol" ? `Effect: ${value("symbol")}.` :
        value("payload") === "spell" ? `Store ${value("stored")} using an additional level ${value("stored-slot")} slot.` :
          `Explosive runes dealing ${value("damage")} damage.`}`;
    case "imprisonment": return `Use ${value("prison")}, with ${value("vessel")} as the special component for a target with ${value("hit-dice")} Hit Dice.${
      value("release") ? ` Release condition: ${value("release")}.` : ""}`;
    case "gaseous_form": return "The subject is willing and corporeal.";
    case "levitate": return `The subject is a ${value("subject")}, weighs ${value("weight")} pounds, and rises ${value("rise")} feet.`;
    case "clone": return `Use the sealed vessel ${value("vessel")}.${form.has("scene-younger") ? " Grow a younger form." : ""}`;
    case "simulacrum": return `The original is a ${value("original")} with ${value("max-hp")} maximum HP.`;
  }
}

export default function SceneMagicFields({ spell, disabled }: { spell: SpellKey; disabled: boolean }) {
  const [inscription, setInscription] = useState("surface");
  const [payload, setPayload] = useState("explosive");
  const text = (key: string, label: string, required = true, maxLength = 160) =>
    <label className="field"><span>{label}</span><input name={`scene-${key}`} maxLength={maxLength} required={required} disabled={disabled} /></label>;
  const number = (key: string, label: string, min: number, max: number) =>
    <label className="field"><span>{label}</span>
      <input name={`scene-${key}`} type="number" min={min} max={max} required disabled={disabled} />
    </label>;
  const select = (key: string, label: string, choices: string[]) =>
    <label className="field"><span>{label}</span><select name={`scene-${key}`} disabled={disabled}>
      {choices.map((choice) => <option key={choice}>{choice}</option>)}
    </select></label>;
  switch (spell) {
    case "forbiddance": return <>
      {number("size", "Floor space in square feet (up to 40,000)", 1, 40_000)}
      {text("creature-types", "Affected kinds: celestial, elemental, fey, fiend, undead")}
      {select("damage", "Damage type", ["radiant", "necrotic"])}
      {text("password", "Optional damage exemption password", false)}
    </>;
    case "hallow": return <>
      {number("size", "Radius in feet", 1, 60)}
      {text("creature-types", "Creature types to exclude from the ward (optional)", false)}
      {text("extra", "Optional extra effect and who it affects", false, 500)}
    </>;
    case "glyph_of_warding":
    case "symbol": return <>
      <label className="field"><span>Inscription</span><select name="scene-inscription" value={inscription}
        onChange={(event) => setInscription(event.target.value)} disabled={disabled}>
        <option value="surface">Surface</option><option value="object">Inside a closable object</option>
      </select></label>
      {inscription === "surface" && number("size", "Inscription diameter in feet", 1, 10)}
      {text("trigger", "Trigger and any exemptions", true, 500)}
      {text("password", "Optional password", false)}
      {spell === "symbol" ? select("symbol", "Symbol effect", ["death", "discord", "fear", "hopelessness", "insanity", "pain", "sleep", "stunning"]) : <>
        <label className="field"><span>Glyph effect</span><select name="scene-payload" value={payload}
          onChange={(event) => setPayload(event.target.value)} disabled={disabled}>
          <option value="explosive">Explosive runes</option><option value="spell">Store a prepared spell</option>
        </select></label>
        {payload === "spell" ? <>
          {text("stored", "Prepared spell that targets one creature or an area")}
          {number("stored-slot", "Additional slot level for stored spell", 1, 9)}
        </> : select("damage", "Damage type", ["acid", "cold", "fire", "lightning", "thunder"])}
      </>}
    </>;
    case "imprisonment": return <>
      {select("prison", "Prison form", ["burial", "chaining", "hedged prison", "minimus containment", "slumber"])}
      {text("vessel", "Name the form's special component")}
      {number("hit-dice", "Target Hit Dice (500 gp per die for the special component)", 1, 200)}
      {text("release", "Optional observable release condition", false, 500)}
    </>;
    case "gaseous_form": return <label><input type="checkbox" required disabled={disabled} /> The subject is willing and corporeal.</label>;
    case "levitate": return <>
      {select("subject", "Subject", ["willing creature", "unwilling creature", "object"])}
      {number("weight", "Weight in pounds", 1, 500)}
      {number("rise", "Initial rise in feet", 0, 20)}
    </>;
    case "clone": return <>
      {text("vessel", "Sealed vessel")}
      <label><input type="checkbox" name="scene-younger" disabled={disabled} /> Grow a younger form.</label>
    </>;
    case "simulacrum": return <>
      {select("original", "Original creature type", ["beast", "humanoid"])}
      {number("max-hp", "Original maximum HP", 2, 10_000)}
    </>;
    default: return null;
  }
}
