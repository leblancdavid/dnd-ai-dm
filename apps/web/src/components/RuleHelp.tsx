import { useId } from "react";
import type { Spell } from "@dnd/rules-engine";

export default function RuleHelp({ name, description, detail, descriptionId }: {
  name: string;
  description: string;
  detail?: string;
  descriptionId?: string;
}) {
  const id = useId();
  return (
    <>
      <button type="button" className="rule-help" aria-label={`About ${name}`} {...{ popovertarget: id }}>?</button>
      <span id={id} className="rule-help-popover" {...{ popover: "auto" }}>
        <strong>{name}</strong>
        {detail && <span className="muted">{detail}</span>}
        <span id={descriptionId}>{description}</span>
      </span>
    </>
  );
}

export function SpellHelp({ spell }: { spell: Spell }) {
  const level = spell.level === 0 ? "Cantrip" : `Level ${spell.level}`;
  const concentration = spell.concentration && !spell.duration.toLowerCase().includes("concentration") ? " · Concentration" : "";
  const purpose = spell.resolution === "heal" ? "Restore hit points." : spell.resolution === "ward"
    ? "Protect a target." : spell.damageType ? `Deals ${spell.damageType} damage.` : "";
  const basics = [purpose, spell.level === 0 && "Costs no spell slot.",
    spell.concentration && "You can keep only one concentration spell going at a time."].filter(Boolean).join(" ");
  return (
    <RuleHelp name={spell.name} description={spell.description}
      detail={`${basics} ${level} · ${spell.school} · ${spell.castingTime}${spell.ritual ? " (ritual)" : ""} · Range: ${spell.range} · Duration: ${spell.duration}${concentration}`} />
  );
}
