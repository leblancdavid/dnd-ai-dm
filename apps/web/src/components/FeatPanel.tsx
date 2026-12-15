import { useEffect, useState, type FormEvent } from "react";
import {
  FEAT_KEYS,
  SKILLS,
  SKILL_LABELS,
  type Character,
  type FeatKey,
  type Skill,
} from "@dnd/shared";
import { FEATS, meetsFeatPrerequisite, pendingAbilityIncreases } from "@dnd/rules-engine";
import { api } from "../api";

interface Props {
  token: string;
  character: Character;
  onError: (message: string) => void;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function FeatPanel({
  token,
  character,
  onError,
}: Props) {
  const owned = character.feats ?? [];
  const available = FEAT_KEYS.filter((key) => !owned.includes(key));
  const [selected, setSelected] = useState<FeatKey>(
    available[0] ?? FEAT_KEYS[0],
  );
  const [skills, setSkills] = useState<Skill[]>([]);
  const [saving, setSaving] = useState(false);

  // Keep the choice valid as the character gains feats or levels.
  useEffect(() => {
    if (!available.includes(selected)) {
      setSelected(available[0] ?? FEAT_KEYS[0]);
    }
    setSkills([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [character.id, character.level, character.asiTaken, owned.join(",")]);

  const pending = pendingAbilityIncreases(character);
  const feat = FEATS[selected];
  const skillChoices = feat?.skillChoices ?? 0;

  const toggleSkill = (skill: Skill) => {
    setSkills((current) =>
      current.includes(skill)
        ? current.filter((entry) => entry !== skill)
        : current.length < skillChoices
          ? [...current, skill]
          : current,
    );
  };

  const valid =
    pending > 0 &&
    available.length > 0 &&
    Boolean(feat) && meetsFeatPrerequisite(character, selected) &&
    (skillChoices === 0 || skills.length === skillChoices);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    try {
      await api.takeFeat(token, character.id, {
        feat: selected,
        ...(skillChoices > 0 ? { skills } : {}),
      });
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  if (available.length === 0) {
    return (
      <p className="muted small">
        This hero already has every feat in the current list.
      </p>
    );
  }

  const unproficient = SKILLS.filter(
    (skill) => !character.skills.includes(skill),
  );

  return (
    <form className="feat-panel" onSubmit={(event) => void submit(event)}>
      <p className="muted small">
        Spend one level-up choice on a feat instead of raising abilities. Feats
        cannot be taken twice.
      </p>

      <div className="feat-list">
        {available.map((key) => {
          const option = FEATS[key];
          return (
            <button
              key={key}
              disabled={!meetsFeatPrerequisite(character, key)}
              type="button"
              className={`feat-option${selected === key ? " chosen" : ""}`}
              onClick={() => {
                setSelected(key);
                setSkills([]);
              }}
            >
              <strong>{option.name}</strong>
              <span>{option.description}</span>
            </button>
          );
        })}
      </div>

      {skillChoices > 0 && (
        <fieldset className="feat-skills">
          <legend>
            Choose {skillChoices} skill{skillChoices === 1 ? "" : "s"} (
            {skills.length}/{skillChoices})
          </legend>
          <div className="feat-skill-grid">
            {unproficient.map((skill) => (
              <label key={skill} className="feat-skill">
                <input
                  type="checkbox"
                  checked={skills.includes(skill)}
                  onChange={() => toggleSkill(skill)}
                  disabled={
                    !skills.includes(skill) && skills.length >= skillChoices
                  }
                />
                <span>{SKILL_LABELS[skill]}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <button type="submit" className="primary-button" disabled={!valid || saving}>
        {saving ? "Taking feat…" : `Take ${feat?.name ?? "feat"}`}
      </button>
    </form>
  );
}
