import { useState } from "react";
import { ScryingConnectionSchema, ScryingKnowledgeSchema } from "@dnd/shared";
import type { SpellKey } from "@dnd/rules-engine";

export function planarDraft(spell: SpellKey, form: FormData) {
  const value = (name: string) => String(form.get(name) ?? "").trim();
  switch (spell) {
    case "scrying": return value("scry-kind") === "location" ? "Observe a place I have seen before." :
      `Observe a creature known ${value("scry-knowledge")}. Connection: ${value("scry-connection")}.`;
    case "dream": return `Messenger: ${value("dream-messenger") || "myself"}. ${value("dream-kind") === "nightmare"
      ? `Nightmare message: “${value("dream-message")}”${form.has("dream-connection") ? " I have a body part from the target." : ""}`
      : "Speak with the target in their dream."}`;
    case "etherealness": return value("ethereal-companions") && `Willing companions within 10 feet: ${value("ethereal-companions")}.`;
    case "astral_projection": return `Project from this plane${value("astral-companions") ?
      ` with these willing companions within 10 feet: ${value("astral-companions")}` : " alone"}.`;
    case "contingency": return `Store ${value("contingent-spell")} using a level ${value("contingent-slot")} slot.
      Statuette: ${value("contingent-statuette")}. First triggering circumstance: ${value("contingent-trigger")}.`;
    case "magic_jar": return `Transfer my soul to this container: ${value("magic-jar-container")}.`;
    case "sequester": return `Hide this ${value("sequester-kind")}.${value("sequester-trigger") ? ` Release condition: ${value("sequester-trigger")}.` : ""}`;
    case "planar_binding": return `Bind this ${value("binding-kind")}. Instructions: ${value("binding-orders")}.`;
    case "gate": return `Open a ${value("gate-width")}-foot portal facing ${value("gate-facing")} to ${value("gate-destination")} on ${value("gate-plane")}.` +
      (value("gate-name") ? ` Call the creature by its true name: ${value("gate-name")}.` : "");
    case "secret_chest": return `Use the replica named ${value("chest-replica")}. Contents (${value("chest-volume")} cubic feet): ${value("chest-contents") || "empty"}.`;
    case "instant_summons": return `Sapphire: ${value("summon-sapphire")}. The object weighs ${value("summon-weight")} lb and is ${value("summon-length")} ft long.`;
    case "planar_ally": return `${value("ally-request") ? `Request ${value("ally-request")}. ` : ""}Proposed task and payment: ${value("ally-task")}.`;
  }
}

export default function PlanarSpellFields({ spell, disabled }: { spell: SpellKey; disabled: boolean }) {
  const [scryKind, setScryKind] = useState("creature");
  const [dreamKind, setDreamKind] = useState("conversation");
  const field = (label: string, name: string, required = true, maxLength = 160) =>
    <label className="field"><span>{label}</span><input name={name} required={required} maxLength={maxLength} disabled={disabled} /></label>;
  const select = (label: string, name: string, options: readonly string[]) => <label className="field">
    <span>{label}</span><select name={name} disabled={disabled}>{options.map((option) => <option key={option}>{option}</option>)}</select>
  </label>;
  const number = (label: string, name: string, min: number, max: number) =>
    <label className="field"><span>{label}</span><input name={name} type="number" min={min} max={max} step="any" required disabled={disabled} /></label>;
  switch (spell) {
    case "scrying": return <>
      <label className="field"><span>Observe</span><select name="scry-kind" value={scryKind} disabled={disabled}
        onChange={(event) => setScryKind(event.target.value)}><option>creature</option><option>location</option></select></label>
      {scryKind === "creature" && <>
        {select("How you know the target", "scry-knowledge", ScryingKnowledgeSchema.options)}
        {select("Physical connection", "scry-connection", ScryingConnectionSchema.options)}
      </>}
    </>;
    case "dream": return <>
      {field("Willing messenger (leave blank for yourself)", "dream-messenger", false)}
      <label className="field"><span>Dream approach</span><select name="dream-kind" value={dreamKind} disabled={disabled}
        onChange={(event) => setDreamKind(event.target.value)}><option>conversation</option><option>nightmare</option></select></label>
      {dreamKind === "nightmare" && <>
        <label className="field"><span>Message (up to ten words)</span>
          <input name="dream-message" maxLength={160} pattern="\s*\S+(?:\s+\S+){0,9}\s*" required disabled={disabled} /></label>
        <label><input name="dream-connection" type="checkbox" disabled={disabled} /> I have a body part from the target.</label>
      </>}
    </>;
    case "etherealness": return field("Willing companions (slots 8–9 only, exclude yourself)", "ethereal-companions", false, 500);
    case "astral_projection": return field("Willing companions within 10 feet (up to eight)", "astral-companions", false, 500);
    case "magic_jar": return field("Container worth at least 500 gp", "magic-jar-container");
    case "contingency": return <>
      {select("Companion spell", "contingent-spell", ["False Life", "Mage Armor", "Mirror Image", "Cure Wounds"])}
      {select("Companion spell slot", "contingent-slot", ["1", "2", "3", "4", "5"])}
      {field("Ivory statuette", "contingent-statuette")}
      {field("First triggering circumstance", "contingent-trigger", true, 500)}
    </>;
    case "sequester": return <>
      {select("Target", "sequester-kind", ["creature", "object"])}
      {field("Release condition within one mile (optional)", "sequester-trigger", false)}
    </>;
    case "planar_binding": return <>
      {select("Creature type", "binding-kind", ["celestial", "elemental", "fey", "fiend"])}
      {field("Instructions if bound", "binding-orders", true, 500)}
    </>;
    case "gate": return <>
      {field("Destination plane", "gate-plane")}{field("Precise destination", "gate-destination")}
      {number("Diameter in feet", "gate-width", 5, 20)}{field("Direction the portal faces", "gate-facing")}
      {field("Creature's true name (optional)", "gate-name", false)}
    </>;
    case "secret_chest": return <>
      {field("Name or identifier of the replica", "chest-replica")}
      {number("Volume of nonliving contents in cubic feet", "chest-volume", 0, 12)}
      {field("Contents", "chest-contents", false, 500)}
    </>;
    case "instant_summons": return <>
      {field("Identifier of the fresh sapphire", "summon-sapphire")}
      {number("Object weight in pounds", "summon-weight", 0.01, 10)}
      {number("Longest dimension in feet", "summon-length", 0.01, 6)}
    </>;
    case "planar_ally": return <>
      {field("Specific creature to request (optional)", "ally-request", false)}
      {field("Proposed task and payment", "ally-task", true, 500)}
    </>;
    default: return null;
  }
}
