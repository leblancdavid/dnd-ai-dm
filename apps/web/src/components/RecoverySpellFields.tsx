import { useState } from "react";
import { FamiliarFormSchema, OrdinaryFamiliarFormSchema, SpiritTypeSchema } from "@dnd/shared";
import type { SpellKey } from "@dnd/rules-engine";

const enhancements = ["Bull’s Strength", "Cat’s Grace", "Bear’s Endurance", "Fox’s Cunning", "Owl’s Wisdom", "Eagle’s Splendor"];

export function recoveryDraft(spell: SpellKey, form: FormData) {
  const value = (key: string) => String(form.get(key) ?? "").trim();
  switch (spell) {
    case "goodberry": return `Create ${value("berries")} berries.`;
    case "heroes_feast": return `Diners: ${value("recovery-heroes")}. We spend an hour eating.`;
    case "regenerate": return value("limb") && `Severed body part: ${value("limb")}.${form.has("reattach") ? " I hold it to the stump." : ""}`;
    case "enhance_ability": return `Use ${value("enhancement")} on ${value("recovery-heroes")}.`;
    case "alter_self": return `Choose ${value("alter-form")}.${value("alter-detail") ? ` ${value("alter-detail")}.` : ""}`;
    case "find_familiar": return `Use the form of a ${value("companion-form")} and make the spirit ${value("spirit-type")}.`;
    case "find_steed": return `Use a ${value("companion-form")} form and ${value("spirit-type")} spirit that understands ${value("companion-language")}.`;
    case "awaken": return `Awaken a ${value("awaken-size")} ${value("awaken-kind")} that will speak ${value("companion-language")}.`;
    case "faithful_hound": return `Password: ${value("hound-password")}.`;
  }
}

export default function RecoverySpellFields({ spell, disabled, pactChain }: { spell: SpellKey; disabled: boolean; pactChain: boolean }) {
  const [form, setForm] = useState("aquatic");
  const field = (label: string, name: string, required = true, maxLength = 160) =>
    <label className="field"><span>{label}</span><input name={name} required={required} maxLength={maxLength} disabled={disabled} /></label>;
  const picker = (label: string, name: string, values: readonly string[]) =>
    <label className="field"><span>{label}</span><select name={name} disabled={disabled}>
      {values.map((value) => <option key={value}>{value}</option>)}
    </select></label>;
  switch (spell) {
    case "goodberry": return <label className="field"><span>Berries to create</span>
      <input name="berries" type="number" min={1} max={10} defaultValue={10} required disabled={disabled} /></label>;
    case "heroes_feast": return field("Diners (up to twelve others, plus yourself)", "recovery-heroes", true, 500);
    case "regenerate": return <>
      {field("Body part to regrow (optional)", "limb", false)}
      <label><input type="checkbox" name="reattach" disabled={disabled} /> I can hold the severed part to the stump.</label>
    </>;
    case "enhance_ability": return <>
      {picker("Enhancement", "enhancement", enhancements)}
      {field("Heroes touched", "recovery-heroes", true, 500)}
    </>;
    case "alter_self": return <>
      <label className="field"><span>New form</span><select name="alter-form" value={form} disabled={disabled} onChange={(event) => setForm(event.target.value)}>
        <option>aquatic</option><option>appearance</option><option>natural weapon</option>
      </select></label>
      {form === "appearance" && field("Describe the new appearance", "alter-detail", true, 500)}
      {form === "natural weapon" && field("Describe the natural weapon and its damage type", "alter-detail")}
    </>;
    case "find_familiar":
    case "find_steed": return <>
      {spell === "find_familiar" ? picker("Familiar form", "companion-form", (pactChain ? FamiliarFormSchema : OrdinaryFamiliarFormSchema).options)
        : field("Steed form (for example, warhorse or elk)", "companion-form")}
      {picker("Spirit type", "spirit-type", SpiritTypeSchema.options)}
      {spell === "find_steed" && field("Language understood by a new steed", "companion-language")}
    </>;
    case "awaken": return <>
      {picker("Target kind", "awaken-kind", ["beast", "plant"])}
      {picker("Target size", "awaken-size", ["Tiny", "Small", "Medium", "Large", "Huge"])}
      {field("A language you know", "companion-language")}
    </>;
    case "faithful_hound": return field("Watchdog password", "hound-password");
    default: return null;
  }
}
