import { useMemo, useState, type FormEvent } from "react";
import {
  ABILITIES,
  ABILITY_LABELS,
  CLASS_NAMES,
  LINEAGE_KEYS,
  SKILLS,
  SKILL_LABELS,
  type Ability,
  type AbilityScores,
  type ClassName,
  type Lineage,
  type Skill,
} from "@dnd/shared";
import {
  CLASS_PRESETS,
  LINEAGES,
  POINT_BUY_BUDGET,
  POINT_BUY_SCORES,
  characterWeapon,
  classSkillOptions,
  createCharacterDraft,
  defaultClassSkills,
  pointBuyCost,
  rollAbilitiesFor,
  standardArrayFor,
  walkingSpeedFor,
} from "@dnd/rules-engine";
import { api } from "../api";
import { mod, signed } from "../format";

const HALF_ELF_ABILITIES = ["str", "dex", "con", "int", "wis"] as const;

interface Props {
  token: string;
  playerName: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function CharacterCreator({ token, playerName }: Props) {
  const [name, setName] = useState("");
  const [lineageKey, setLineageKey] = useState<Lineage["key"] | "custom">("human");
  const [customAncestry, setCustomAncestry] = useState("");
  const [halfElfAbilities, setHalfElfAbilities] = useState<Extract<Lineage, { key: "half_elf" }>["abilityChoices"]>(["dex", "con"]);
  const [halfElfSkills, setHalfElfSkills] = useState<[Skill, Skill]>(["perception", "persuasion"]);
  const [skillPicks, setSkillPicks] = useState<Skill[]>();
  const [className, setClassName] = useState<ClassName>("fighter");
  const [method, setMethod] = useState<"standard" | "rolled" | "point-buy">("standard");
  const [pointBuy, setPointBuy] = useState<AbilityScores>({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 });
  const [rolls, setRolls] = useState<Record<string, AbilityScores>>({});
  const [assigned, setAssigned] = useState<AbilityScores>();
  const [backstory, setBackstory] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preset = CLASS_PRESETS[className];
  const abilities = useMemo(() => {
    if (method === "point-buy") return pointBuy;
    if (assigned) return assigned;
    if (method === "rolled" && rolls[className]) return rolls[className];
    return standardArrayFor(preset);
  }, [assigned, method, rolls, className, preset, pointBuy]);

  const lineage: Lineage | undefined = lineageKey === "custom" ? undefined
    : lineageKey === "half_elf" ? { key: lineageKey, abilityChoices: halfElfAbilities, skillChoices: halfElfSkills }
    : { key: lineageKey };
  const ancestry = lineage ? LINEAGES[lineage.key].name : customAncestry.trim();
  const classSkills = skillPicks ?? defaultClassSkills(className, lineage);
  const skillOptions = classSkillOptions(className, lineage);
  const preview = createCharacterDraft({
    name: name.trim() || "Your hero",
    ancestry,
    className,
    abilities,
    lineage,
    classSkills,
  });
  const weapon = characterWeapon(preview);

  const assignScore = (ability: Ability, score: number) => {
    if (method === "point-buy") {
      const next = { ...abilities, [ability]: score };
      if (pointBuyCost(next) <= POINT_BUY_BUDGET) setPointBuy(next);
      return;
    }
    const swap = ABILITIES.find((other) => abilities[other] === score);
    if (swap) setAssigned({ ...abilities, [ability]: score, [swap]: abilities[ability] });
  };

  const rollStats = () => {
    setRolls((current) => ({ ...current, [className]: rollAbilitiesFor(preset) }));
    setAssigned(undefined);
    setMethod("rolled");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !ancestry.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.createCharacter(token, {
        name: name.trim(),
        ancestry: ancestry.trim(),
        className,
        abilities,
        abilityMethod: method,
        lineage,
        classSkills,
        backstory: backstory.trim() || undefined,
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form className="creator" onSubmit={(event) => void submit(event)}>
      <div className="creator-intro">
        <p className="eyebrow">Welcome, {playerName}</p>
        <h2>Build your hero</h2>
        <p className="muted">
          Choose your ancestry, class, ability scores, and skill proficiencies.
          Your sheet updates as you build.
        </p>
      </div>

      <div className="field-grid">
        <label className="field">
          <span>Name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Kaelen Voss"
            maxLength={60}
            required
            autoFocus
          />
        </label>
        <label className="field">
          <span>Ancestry</span>
          <select value={lineageKey} onChange={(event) => {
            setLineageKey(event.target.value as typeof lineageKey);
            setSkillPicks(undefined);
          }}>
            {LINEAGE_KEYS.map((key) => (
              <option key={key} value={key}>{LINEAGES[key].name}</option>
            ))}
            <option value="custom">Custom (no rules bonuses)</option>
          </select>
        </label>
        {!lineage && (
          <label className="field">
            <span>Custom ancestry name</span>
            <input value={customAncestry} onChange={(event) => setCustomAncestry(event.target.value)} maxLength={60} required />
          </label>
        )}
      </div>

      {lineage?.key === "half_elf" && (
        <fieldset className="class-fieldset">
          <legend>Half-Elf choices</legend>
          <div className="field-grid">
            {([0, 1] as const).map((index) => (
              <label className="field" key={`ability-${index}`}>
                <span>Ability bonus +1 ({index + 1})</span>
                <select value={halfElfAbilities[index]} onChange={(event) => {
                  const next = [...halfElfAbilities] as typeof halfElfAbilities;
                  next[index] = event.target.value as typeof next[number];
                  setHalfElfAbilities(next);
                }}>
                  {HALF_ELF_ABILITIES.map((ability) => (
                    <option key={ability} value={ability} disabled={halfElfAbilities[1 - index] === ability}>{ABILITY_LABELS[ability]}</option>
                  ))}
                </select>
              </label>
            ))}
            {([0, 1] as const).map((index) => (
              <label className="field" key={`skill-${index}`}>
                <span>Ancestry skill ({index + 1})</span>
                <select value={halfElfSkills[index]} onChange={(event) => {
                  const next = [...halfElfSkills] as typeof halfElfSkills;
                  next[index] = event.target.value as Skill;
                  setHalfElfSkills(next);
                  setSkillPicks(undefined);
                }}>
                  {SKILLS.map((skill) => (
                    <option key={skill} value={skill} disabled={halfElfSkills[1 - index] === skill}>{SKILL_LABELS[skill]}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="class-fieldset">
        <legend>Class</legend>
        <div className="class-grid">
          {CLASS_NAMES.map((key) => {
            const option = CLASS_PRESETS[key];
            return (
              <button
                key={key}
                type="button"
                className={`class-card${className === key ? " active" : ""}`}
                onClick={() => {
                  if (key === className) return;
                  setClassName(key);
                  setSkillPicks(undefined);
                  setAssigned(undefined);
                  if (!rolls[key]) setMethod("standard");
                }}
                aria-pressed={className === key}
              >
                <span className="class-title">
                  {option.label}
                  <span className="class-die">d{option.hitDie}</span>
                </span>
                <span className="class-blurb">{option.blurb}</span>
              </button>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="class-fieldset">
        <legend>Class skills</legend>
        <div className="field-grid">
          {classSkills.map((skill, index) => (
            <label className="field" key={index}>
              <span>Class proficiency {index + 1}</span>
              <select value={skill} onChange={(event) => {
                const next = [...classSkills];
                next[index] = event.target.value as Skill;
                setSkillPicks(next);
              }}>
                {skillOptions.map((option) => (
                  <option key={option} value={option} disabled={option !== skill && classSkills.includes(option)}>
                    {SKILL_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <p className="muted small">Total proficiencies: {preview.skills.map((skill) => SKILL_LABELS[skill]).join(", ")}</p>
      </fieldset>

      <div className="stat-method">
        <div>
          <span className="field-label">Ability scores</span>
          <p className="muted small">
            {method === "rolled"
              ? "Rolled 4d6, drop the lowest. Swap base scores using the selectors."
              : method === "point-buy"
                ? `Point buy: ${POINT_BUY_BUDGET - pointBuyCost(abilities)} of ${POINT_BUY_BUDGET} points remaining.`
                : "Standard array. Swap base scores using the selectors."}
          </p>
        </div>
        <div className="stat-method-actions">
          <button
            type="button"
            className={`chip${method === "standard" ? " chip-active" : ""}`}
            onClick={() => { setMethod("standard"); setAssigned(undefined); }}
          >
            Standard
          </button>
          <button type="button" className="chip" onClick={rollStats}>
            Roll 4d6
          </button>
          <button type="button" className={`chip${method === "point-buy" ? " chip-active" : ""}`} onClick={() => setMethod("point-buy")}>
            Point buy
          </button>
        </div>
      </div>

      <div className="ability-grid ability-grid-wide">
        {ABILITIES.map((ability) => (
          <label className="ability" key={ability}>
            <span className="ability-label">{ability.toUpperCase()}</span>
            <select aria-label={`${ABILITY_LABELS[ability]} base score`} value={abilities[ability]} onChange={(event) => assignScore(ability, Number(event.target.value))}>
              {method === "point-buy"
                ? POINT_BUY_SCORES.map((score) => <option key={score} disabled={pointBuyCost({ ...abilities, [ability]: score }) > POINT_BUY_BUDGET}>{score}</option>)
                : [...new Set(Object.values(abilities))].sort((a, b) => b - a).map((score) => <option key={score}>{score}</option>)}
            </select>
            <strong className="ability-score">{preview.abilities[ability]}</strong>
            <span className="ability-mod">{signed(mod(preview.abilities[ability]))}</span>
          </label>
        ))}
      </div>

      <dl className="preview-stats">
        <div>
          <dt>Hit points</dt>
          <dd>{preview.maxHp}</dd>
        </div>
        <div>
          <dt>Armor class</dt>
          <dd>{preview.ac}</dd>
        </div>
        <div>
          <dt>Weapon</dt>
          <dd>{weapon.name}</dd>
        </div>
        <div>
          <dt>Damage</dt>
          <dd>
            {weapon.damage}
            {signed(weapon.modifier)}
          </dd>
        </div>
        <div><dt>Walking speed</dt><dd>{walkingSpeedFor(preview)} ft.</dd></div>
      </dl>

      <label className="field">
        <span>Backstory (optional)</span>
        <textarea
          value={backstory}
          onChange={(event) => setBackstory(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="A debt, a vow, a name you left behind…"
        />
      </label>

      {error && <p className="form-error">{error}</p>}

      <button
        type="submit"
        className="primary-button"
        disabled={submitting || !name.trim() || !ancestry.trim()}
      >
        {submitting ? "Joining the party…" : "Enter the story"}
      </button>
    </form>
  );
}
