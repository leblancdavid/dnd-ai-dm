import {
  ABILITIES,
  ABILITY_LABELS,
  SKILL_LABELS,
  type Character,
} from "@dnd/shared";
import { CLASS_PRESETS } from "@dnd/rules-engine";
import { mod, signed } from "../format";

interface Props {
  character: Character;
  ownerName?: string | null;
}

export default function CharacterSheet({ character, ownerName }: Props) {
  const preset = CLASS_PRESETS[character.className];
  const hpPercent = Math.max(
    0,
    Math.min(100, Math.round((character.hp / Math.max(1, character.maxHp)) * 100)),
  );
  const weaponMod = mod(character.abilities[preset.weapon.ability]);
  const attackBonus = character.proficiencyBonus + weaponMod;

  return (
    <section className="sheet">
      <header className="sheet-head">
        <div>
          <h3>{character.name}</h3>
          <p>
            Level {character.level} {preset.label} · {character.ancestry}
            {ownerName ? ` · played by ${ownerName}` : ""}
          </p>
        </div>
        <span className={`sheet-hp${hpPercent <= 25 ? " sheet-hp-low" : ""}`}>
          {character.hp}/{character.maxHp}
        </span>
      </header>

      <div className="hp-track" aria-hidden="true">
        <span style={{ width: `${hpPercent}%` }} />
      </div>

      <div className="sheet-stats">
        <div className="stat">
          <span>Armor</span>
          <strong>{character.ac}</strong>
        </div>
        <div className="stat">
          <span>Prof.</span>
          <strong>{signed(character.proficiencyBonus)}</strong>
        </div>
        <div className="stat">
          <span>Level</span>
          <strong>{character.level}</strong>
        </div>
      </div>

      <div className="ability-grid">
        {ABILITIES.map((ability) => (
          <div className="ability" key={ability} title={ABILITY_LABELS[ability]}>
            <span className="ability-label">{ability.toUpperCase()}</span>
            <strong className="ability-score">
              {character.abilities[ability]}
            </strong>
            <span className="ability-mod">{signed(mod(character.abilities[ability]))}</span>
          </div>
        ))}
      </div>

      <div className="sheet-line">
        <span>Weapon</span>
        <p>
          {preset.weapon.name} · {preset.weapon.damage}
          {signed(weaponMod)} · {signed(attackBonus)} to hit
        </p>
      </div>

      <div className="sheet-line">
        <span>Skills</span>
        <p>
          {character.skills.length
            ? character.skills.map((skill) => SKILL_LABELS[skill]).join(" · ")
            : "None"}
        </p>
      </div>

      {character.backstory && (
        <details className="sheet-backstory">
          <summary>Backstory</summary>
          <p>{character.backstory}</p>
        </details>
      )}
    </section>
  );
}
