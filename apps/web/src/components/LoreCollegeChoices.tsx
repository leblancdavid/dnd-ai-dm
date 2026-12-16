import { useState } from "react";
import { characterSupplies, SKILLS, SKILL_LABELS, type Character, type Skill, type UseSuppliesInput } from "@dnd/shared";

export default function LoreCollegeChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [picks, setPicks] = useState<Skill[]>([]);
  const { revision, loreCollege } = characterSupplies(character);
  const options = SKILLS.filter(skill => !character.skills.includes(skill));
  const selected = picks.filter(skill => options.includes(skill));
  const [first, second, third] = selected;

  return <details className="sheet-supplies">
    <summary>College of Lore</summary>
    <p className="small">Choose three bonus skill proficiencies. Cutting Words spends a reaction and one Bardic Inspiration use to subtract the die from a monster’s attack roll.</p>
    {loreCollege ? <p className="small">Bonus proficiencies: {loreCollege.map(skill => SKILL_LABELS[skill]).join(", ")}.</p> :
      <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
        <legend>Bonus proficiencies · {selected.length}/3</legend>
        <div className="prepared-grid">
          {options.map(skill => <label className="prepared-option" key={skill}>
            <input type="checkbox" checked={selected.includes(skill)} disabled={selected.length === 3 && !selected.includes(skill)}
              onChange={event => setPicks(event.target.checked ? [...selected, skill] : selected.filter(key => key !== skill))} />
            {SKILL_LABELS[skill]}
          </label>)}
        </div>
        <button type="button" className="ghost-button" disabled={!first || !second || !third}
          onClick={() => first && second && third && onUse({ kind: "lore-college", revision, skills: [first, second, third] })}>
          Choose College of Lore permanently
        </button>
      </fieldset>}
  </details>;
}
