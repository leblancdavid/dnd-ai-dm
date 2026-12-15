import { isSummoningSpell, type SpellKey } from "@dnd/rules-engine";

export function summonDraft(spell: SpellKey, form: FormData) {
  if (!isSummoningSpell(spell)) return;
  const details = String(form.get("summon-details") ?? "").trim();
  return `${details}${spell === "create_undead" ? " It is night." : ""}`;
}

export default function SummonSpellFields({ spell, disabled }: { spell: SpellKey; disabled: boolean }) {
  if (!isSummoningSpell(spell)) return null;
  const instructions = {
    animate_dead: "List distinct bones or corpses and whether they become skeletons or zombies, or name the servants whose control you renew.",
    create_undead: "List distinct corpses and their new forms, or name the servants whose control you renew.",
    animate_objects: "List the unattended nonmagical objects, their sizes, and whether they walk, fly, or are fastened in place.",
    conjure_animals: "Choose the base tier (1 of CR 2, 2 of CR 1, 4 of CR ½, or 8 of CR ¼) and propose beast forms for the DM.",
    conjure_celestial: "Propose a celestial within the slot's challenge limit for the DM.",
    conjure_elemental: "Choose air, earth, fire, or water and describe the 10-foot source cube and the proposed elemental.",
    conjure_fey: "Propose a fey or beast form within the slot's challenge limit for the DM.",
    conjure_minor_elementals: "Choose the base tier (1 of CR 2, 2 of CR 1, 4 of CR ½, or 8 of CR ¼) and propose elemental forms.",
    conjure_woodland_beings: "Choose the base tier and propose fey forms. Confirm one holly berry per creature.",
    giant_insect: "Choose up to ten centipedes, three spiders, five wasps, or one scorpion.",
  }[spell];
  return <>
    <label className="field"><span>{instructions}</span>
      <textarea name="summon-details" required maxLength={700} disabled={disabled} />
    </label>
    {spell === "create_undead" && <label><input type="checkbox" required disabled={disabled} /> It is night.</label>}
  </>;
}
