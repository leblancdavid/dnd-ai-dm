import {
  ABILITIES,
  ABILITY_LABELS,
  CHARACTER_GENDERS,
  SKILLS,
  SKILL_LABELS,
  type Character,
  type Combatant,
} from "@dnd/shared";
import {
  CLASS_PRESETS,
  FEATS,
  SKILL_ABILITY,
  characterSpells,
  characterWeapon,
  encounterSpeed,
  lifeAtZero,
  passiveSkillScore,
  pendingAbilityIncreases,
  prepareCapFor,
  savingThrowModifier,
  hasSavingThrowProficiency,
  skillCheckModifier,
  spellAttackBonus,
  spellSaveDC,
  spellSlotCapacity,
  mysticArcanumStatus,
  walkingSpeedFor,
  wildShapeStats,
  xpForLevel,
  xpToNextLevel,
} from "@dnd/rules-engine";
import { lifeLabel, mod, signed } from "../format";
import { characterClassAbilityHelp } from "../class-ability-help";
import { CharacterProfileDetails } from "./CharacterProfile";
import RuleHelp, { SpellHelp } from "./RuleHelp";

interface Props {
  character: Character;
  armorClass?: number;
  wildShape?: Combatant;
  conditions?: string[];
  ownerName?: string | null;
  onEdit?: () => void;
}

export default function CharacterSheet({ character, armorClass = character.ac, wildShape, conditions = [], ownerName, onEdit }: Props) {
  const preset = CLASS_PRESETS[character.className];
  const activeHealth = wildShape ?? character;
  const form = wildShapeStats(wildShape);
  const health = lifeLabel(lifeAtZero(activeHealth));
  const hpPercent = Math.max(
    0,
    Math.min(100, Math.round((activeHealth.hp / Math.max(1, activeHealth.maxHp)) * 100)),
  );
  const { name: weaponName, damage: weaponDamage, attackBonus, modifier: weaponMod } = characterWeapon(character, wildShape);

  const spells = characterSpells(character);
  const slots = spellSlotCapacity(character);
  const preparedCap = prepareCapFor(character);
  const spellDc = spellSaveDC(character);
  const spellAttack = spellAttackBonus(character);
  const pendingAsis = pendingAbilityIncreases(character);
  const feats = character.feats ?? [];
  const classAbilities = characterClassAbilityHelp(character);
  const passivePerception = passiveSkillScore(character, "perception");
  const passiveInvestigation = passiveSkillScore(character, "investigation");

  const level = character.level;
  const nextThreshold = xpToNextLevel(character.xp);
  const levelFloor = xpForLevel(level);
  const xpPercent =
    nextThreshold === null
      ? 100
      : Math.max(
          0,
          Math.min(
            100,
            Math.round(
              ((character.xp - levelFloor) / Math.max(1, nextThreshold - levelFloor)) *
                100,
            ),
          ),
        );

  return (
    <section className="sheet">
      <header className="sheet-head">
        <div>
          <h3>{character.name}</h3>
          <p>
            Level {character.level} {preset.label} · {character.ancestry}
            {character.gender && ` · ${CHARACTER_GENDERS[character.gender].label}`}
            {" · "}{wildShape ? encounterSpeed(wildShape) : walkingSpeedFor(character)} ft.
            {ownerName ? ` · played by ${ownerName}` : ""}
          </p>
        </div>
        <div className="sheet-head-side">
          <span className={`sheet-hp${hpPercent <= 25 ? " sheet-hp-low" : ""}`}>
            {activeHealth.hp}/{activeHealth.maxHp}
          </span>
          {onEdit && (
            <button
              type="button"
              className="ghost-button small-button"
              onClick={onEdit}
            >
              Edit
            </button>
          )}
        </div>
      </header>

      <div className="hp-track" aria-hidden="true">
        <span style={{ width: `${hpPercent}%` }} />
      </div>
      {form && <p className="muted small">Wild Shape · {form.name}. Normal form: {character.hp}/{character.maxHp} HP.</p>}
      {health && <p className="muted small">{health}</p>}
      {conditions.length > 0 && <p className="muted small">Conditions: {conditions.join(" · ")}</p>}

      <div className="sheet-stats">
        <div className="stat">
          <span>Armor</span>
          <strong>{armorClass}</strong>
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

      <div className="sheet-xp">
        <div className="sheet-xp-head">
          <span>Experience</span>
          <span className="sheet-xp-value">{character.xp} XP</span>
        </div>
        <div className="xp-track" aria-hidden="true">
          <span style={{ width: `${xpPercent}%` }} />
        </div>
        <p className="muted small">
          {nextThreshold === null
            ? "Maximum level reached."
            : `${nextThreshold - character.xp} XP to level ${character.level + 1}.`}
        </p>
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
          {weaponName} · {weaponDamage}
          {signed(weaponMod)} · {signed(attackBonus)} to hit
        </p>
      </div>

      <table className="sheet-checks">
        <caption>Saving throws</caption>
        <thead>
          <tr><th scope="col">Ability</th><th scope="col">Proficient</th><th scope="col">Modifier</th></tr>
        </thead>
        <tbody>
          {ABILITIES.map((ability) => (
            <tr key={ability}>
              <th scope="row">{ABILITY_LABELS[ability]}</th>
              <td>{hasSavingThrowProficiency(character, ability) ? "Yes" : "—"}</td>
              <td>{signed(savingThrowModifier(character, ability, wildShape))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <table className="sheet-checks">
        <caption>Skills</caption>
        <thead>
          <tr><th scope="col">Skill</th><th scope="col">Ability</th><th scope="col">Proficient</th><th scope="col">Modifier</th></tr>
        </thead>
        <tbody>
          {SKILLS.map((skill) => (
            <tr key={skill}>
              <th scope="row">{SKILL_LABELS[skill]}</th>
              <td><abbr title={ABILITY_LABELS[SKILL_ABILITY[skill]]}>{SKILL_ABILITY[skill].toUpperCase()}</abbr></td>
              <td>{character.expertise?.includes(skill) ? "Expertise" : character.skills.includes(skill) ? "Yes" : "—"}</td>
              <td>{signed(skillCheckModifier(character, skill, wildShape))}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="sheet-line">
        <span>Passive</span>
        <p>
          Perception {passivePerception} · Investigation {passiveInvestigation}
        </p>
      </div>

      {classAbilities.length > 0 && (
        <div className="sheet-line">
          <span>Class abilities</span>
          <p className="spell-list">
            {classAbilities.map(({ name, description }) => (
              <span key={name} className="spell-chip">
                {name} <RuleHelp name={name} description={description} />
              </span>
            ))}
          </p>
        </div>
      )}

      {feats.length > 0 && (
        <div className="sheet-line">
          <span>Feats</span>
          <p className="feat-list-inline">
            {feats.map((feat) => (
              <span
                key={feat}
                className="spell-chip"
                title={FEATS[feat]?.description}
              >
                {FEATS[feat]?.name ?? feat}
              </span>
            ))}
          </p>
        </div>
      )}

      {pendingAsis > 0 && (
        <div className="sheet-line">
          <span>Level up</span>
          <p className="sheet-levelup">
            {pendingAsis} level-up choice{pendingAsis === 1 ? "" : "s"} available
            — raise abilities or take a feat below.
          </p>
        </div>
      )}

      {spellDc !== null && (
        <div className="sheet-line">
          <span>Magic</span>
          <p>
            Spell save DC {spellDc}
            {spellAttack !== null ? ` · ${signed(spellAttack)} to hit` : ""}
            {preparedCap > 0
              ? ` · prepared ${spells.filter((spell) => spell.level > 0 && !mysticArcanumStatus(character, spell)).length}/${preparedCap}`
              : ""}
          </p>
        </div>
      )}

      {spells.length > 0 && (
        <div className="sheet-line">
          <span>Spells</span>
          <p className="spell-list">
            {spells.map((spell) => {
              const arcanum = mysticArcanumStatus(character, spell);
              return (
                <span key={spell.key} className={`spell-chip spell-level-${spell.level}`}>
                  {spell.name}{arcanum && ` · Mystic Arcanum (${arcanum})`} <SpellHelp spell={spell} />
                </span>
              );
            })}
          </p>
        </div>
      )}

      {slots.length > 0 && (
        <div className="sheet-line">
          <span>{character.className === "warlock" ? "Pact slots" : "Slots"}</span>
          <div className="slot-rows">
            {slots.map((max, index) => {
              if (max === 0) return null;
              const used = Math.min(
                max,
                Math.max(0, character.slotsUsed[index] ?? 0),
              );
              return (
                <div className="slot-row" key={index + 1}>
                  <span className="slot-level">L{index + 1}</span>
                  <span className="slot-pips">
                    {max <= 10 && Array.from({ length: max }, (_, pip) => (
                      <span
                        key={pip}
                        className={`slot-pip${pip < used ? " used" : ""}`}
                      />
                    ))}
                  </span>
                  <span className="slot-count">
                    {max - used}/{max}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {character.notes && (
        <div className="sheet-line">
          <span>Notes</span>
          <p>{character.notes}</p>
        </div>
      )}

      <CharacterProfileDetails profile={character.profile} />
      {character.backstory && (
        <details className="sheet-backstory">
          <summary>Backstory</summary>
          <p>{character.backstory}</p>
        </details>
      )}
    </section>
  );
}
