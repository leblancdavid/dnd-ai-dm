import { useState, type FormEvent } from "react";
import { SKILL_LABELS, type Character, type Skill } from "@dnd/shared";
import { pendingExpertise } from "@dnd/rules-engine";
import { api } from "../api";

interface Props {
  token: string;
  character: Character;
  onError: (message: string) => void;
}

export default function ExpertisePanel({ token, character, onError }: Props) {
  const [selection, setSelection] = useState<Skill[]>([]);
  const [tools, setTools] = useState(false);
  const canChooseTools = character.className === "rogue" && !character.supplies?.thievesExpertise;
  const [saving, setSaving] = useState(false);
  const available = character.skills.filter((skill) => !character.expertise?.includes(skill));
  const skills = selection.filter((skill) => available.includes(skill));
  const pending = pendingExpertise(character);
  const count = skills.length + Number(canChooseTools && tools);
  if (!pending) return null;

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving || !count || count > pending) return;
    setSaving(true);
    try {
      await api.chooseExpertise(token, character.id, { skills, ...(canChooseTools && tools && { thievesTools: true }) });
      setTools(false);
      setSelection([]);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="level-up-choice" aria-label="Choose Expertise">
      <p className="small">{pending} {pending === 1 ? "choice" : "choices"} available. Expertise doubles the proficiency bonus for your choices.</p>
      <div className="feat-skill-grid">
        {available.map((skill) => (
          <label className="feat-skill" key={skill}>
            <input type="checkbox" checked={skills.includes(skill)}
              disabled={saving || (count >= pending && !skills.includes(skill))}
              onChange={(event) => setSelection(event.target.checked ? [...skills, skill] : skills.filter((item) => item !== skill))} />
            {SKILL_LABELS[skill]}
          </label>
        ))}
        {canChooseTools && <label className="feat-skill">
          <input type="checkbox" checked={tools} disabled={saving || (count >= pending && !tools)}
            onChange={(event) => setTools(event.target.checked)} />
          Thieves’ tools
        </label>}
      </div>
      <button className="primary-button" type="submit" disabled={saving || !count || count > pending}>Save Expertise</button>
    </form>
  );
}
