import { useMemo, useState, type FormEvent } from "react";
import {
  ABILITIES,
  CLASS_NAMES,
  type AbilityScores,
  type Character,
  type ClassName,
} from "@dnd/shared";
import {
  CLASS_PRESETS,
  createCharacterDraft,
  rollAbilitiesFor,
  standardArrayFor,
} from "@dnd/rules-engine";
import { api } from "../api";
import { mod, signed } from "../format";

interface Props {
  token: string;
  playerName: string;
  onCreated: (character: Character) => void;
}

const ANCESTRIES = [
  "Human",
  "Elf",
  "Half-elf",
  "Dwarf",
  "Halfling",
  "Gnome",
  "Half-orc",
  "Tiefling",
  "Dragonborn",
  "Aasimar",
];

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function CharacterCreator({ token, playerName, onCreated }: Props) {
  const [name, setName] = useState("");
  const [ancestry, setAncestry] = useState("Human");
  const [className, setClassName] = useState<ClassName>("fighter");
  const [method, setMethod] = useState<"standard" | "rolled">("standard");
  const [rolls, setRolls] = useState<Record<string, AbilityScores>>({});
  const [backstory, setBackstory] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const preset = CLASS_PRESETS[className];
  const abilities = useMemo(() => {
    if (method === "rolled" && rolls[className]) return rolls[className];
    return standardArrayFor(preset);
  }, [method, rolls, className, preset]);

  const preview = useMemo(
    () =>
      createCharacterDraft({
        name: name.trim() || "Your hero",
        ancestry: ancestry.trim() || "Human",
        className,
        abilities,
      }),
    [name, ancestry, className, abilities],
  );

  const rollStats = () => {
    setRolls((current) => ({ ...current, [className]: rollAbilitiesFor(preset) }));
    setMethod("rolled");
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim() || !ancestry.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const character = await api.createCharacter(token, {
        name: name.trim(),
        ancestry: ancestry.trim(),
        className,
        abilities,
        backstory: backstory.trim() || undefined,
      });
      onCreated(character);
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
          The Dungeon Master will track this sheet during play. Choose a class and
          a name; everything else is ready to go.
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
          <input
            value={ancestry}
            onChange={(event) => setAncestry(event.target.value)}
            list="ancestry-options"
            maxLength={60}
            required
          />
          <datalist id="ancestry-options">
            {ANCESTRIES.map((option) => (
              <option key={option} value={option} />
            ))}
          </datalist>
        </label>
      </div>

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
                onClick={() => setClassName(key)}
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

      <div className="stat-method">
        <div>
          <span className="field-label">Ability scores</span>
          <p className="muted small">
            {method === "rolled"
              ? "Rolled 4d6, drop the lowest, arranged for this class."
              : "Standard array arranged for this class."}
          </p>
        </div>
        <div className="stat-method-actions">
          <button
            type="button"
            className={`chip${method === "standard" ? " chip-active" : ""}`}
            onClick={() => setMethod("standard")}
          >
            Standard
          </button>
          <button type="button" className="chip" onClick={rollStats}>
            Roll 4d6
          </button>
        </div>
      </div>

      <div className="ability-grid ability-grid-wide">
        {ABILITIES.map((ability) => (
          <div className="ability" key={ability}>
            <span className="ability-label">{ability.toUpperCase()}</span>
            <strong className="ability-score">{abilities[ability]}</strong>
            <span className="ability-mod">{signed(mod(abilities[ability]))}</span>
          </div>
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
          <dd>{preset.weapon.name}</dd>
        </div>
        <div>
          <dt>Damage</dt>
          <dd>
            {preset.weapon.damage}
            {signed(mod(abilities[preset.weapon.ability]))}
          </dd>
        </div>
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
