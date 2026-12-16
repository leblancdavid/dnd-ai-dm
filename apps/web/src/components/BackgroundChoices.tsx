import { useState } from "react";
import { BackgroundSchema, characterSupplies, LanguageSchema, SKILLS, SKILL_LABELS, ToolProficiencySchema,
  type Character, type UseSuppliesInput } from "@dnd/shared";
import { ancestryTrainingOptions, characterTraining, classToolOptions } from "@dnd/rules-engine";

export default function BackgroundChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [custom, setCustom] = useState(false);
  const [skills, setSkills] = useState<string[]>([]);
  const [training, setTraining] = useState<string[]>([]);
  const { background, revision } = characterSupplies(character);
  const ancestry = ancestryTrainingOptions(character);
  const classTools = classToolOptions(character);
  const [choice, setChoice] = useState("");
  const [classChoice, setClassChoice] = useState("");
  const racialPick = ancestry.find((option) => option === choice);
  const classPick = classTools.find((option) => option === classChoice);
  const current = characterTraining(character);
  const choices = [...LanguageSchema.options, ...(custom ? ToolProficiencySchema.options : [])]
    .filter((choice) => !current.languages.includes(choice) && !current.tools.includes(choice));
  const available = SKILLS.filter((skill) => !character.skills.includes(skill));
  const fixed = custom ? [] : available.filter((skill) => skill === "insight" || skill === "religion");
  const picks = [...fixed, ...skills];
  const result = BackgroundSchema.safeParse({ name: custom ? "Custom" : "Acolyte", skills: picks, training });
  return <>
    {!!(ancestry.length || classTools.length) && <details>
      <summary>Language and tool training</summary>
      <fieldset disabled={disabled || !character.hp} className="combat-action-fields">
        {ancestry.length > 0 && <>
          <label className="field">Ancestry proficiency
            <select value={racialPick ?? ""} onChange={(event) => setChoice(event.target.value)}>
              <option value="" disabled>Choose proficiency</option>
              {ancestry.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <button type="button" className="ghost-button" disabled={!racialPick}
            onClick={() => racialPick && onUse({ kind: "ancestry-training", revision, choice: racialPick })}>Confirm ancestry proficiency</button>
        </>}
        {classTools.length > 0 && <>
          <label className="field">Class tool proficiency
            <select value={classPick ?? ""} onChange={(event) => setClassChoice(event.target.value)}>
              <option value="" disabled>Choose proficiency</option>
              {classTools.map((option) => <option key={option}>{option}</option>)}
            </select>
          </label>
          <button type="button" className="ghost-button" disabled={!classPick}
            onClick={() => classPick && onUse({ kind: "class-tool", revision, choice: classPick })}>Confirm class tool</button>
        </>}
      </fieldset>
    </details>}
    {!background && <details>
    <summary>Choose a background</summary>
    <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
      <label className="field">Background
        <select value={custom ? "Custom" : "Acolyte"} onChange={(event) => {
          setCustom(event.target.value === "Custom"); setSkills([]); setTraining([]);
        }}><option>Acolyte</option><option>Custom</option></select>
      </label>
      <p className="small">{custom ? "Choose two skills and two languages or tools. Arrange starting gear with the host."
        : "Insight and Religion (replace duplicates), two languages, Shelter of the Faithful, temple gear and 15 gp."}</p>
      {fixed.map((skill) => <span key={skill}>{SKILL_LABELS[skill]}</span>)}
      {Array.from({ length: 2 - fixed.length }, (_, i) => <label key={i} className="field">Skill {fixed.length + i + 1}
        <select value={skills[i] ?? ""} onChange={(event) => {
          const next = skills.slice(); next[i] = event.target.value; setSkills(next);
        }}>
          <option value="" disabled>Choose skill</option>
          {available.filter((skill) => !fixed.some((key) => key === skill)).map((skill) =>
            <option key={skill} value={skill} disabled={skills.includes(skill) && skills[i] !== skill}>{SKILL_LABELS[skill]}</option>)}
        </select>
      </label>)}
      {[0, 1].map((i) => <label key={i} className="field">{custom ? "Language or tool" : "Language"} {i + 1}
        <select aria-label={`${custom ? "Language or tool" : "Language"} ${i + 1}`} value={training[i] ?? ""} onChange={(event) => {
          const next = training.slice(); next[i] = event.target.value; setTraining(next);
        }}>
          <option value="" disabled>Choose proficiency</option>
          {choices.map((choice) => <option key={choice} disabled={training[1-i] === choice}>{choice}</option>)}
        </select>
      </label>)}
      <button type="button" className="ghost-button" disabled={!result.success}
        onClick={() => result.success && onUse({ kind: "background", revision, background: result.data })}>
        Confirm permanent background
      </button>
    </fieldset>
    </details>}
  </>;
}
