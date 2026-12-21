import { useEffect, useState, type ReactNode } from "react";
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
  FIGHTING_STYLES,
  SKILL_ABILITY,
  characterSpells,
  characterTraining,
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
  highElfCantrip,
  lineageTraitNotes,
  walkingSpeedFor,
  exhaustedSpeed,
  wildShapeStats,
  xpForLevel,
  xpToNextLevel,
} from "@dnd/rules-engine";
import { lifeLabel, mod, signed } from "../format";
import { characterClassAbilityHelp } from "../class-ability-help";
import CharacterAtTable from "./CharacterAtTable";
import { CharacterProfileDetails } from "./CharacterProfile";
import RuleHelp, { SpellHelp } from "./RuleHelp";
import ActionIcon, { spellSymbol, weaponSymbol } from "./ActionIcon";
import { Portrait } from "./CombatantToken";

interface Props {
  character: Character;
  armorClass?: number;
  wildShape?: Combatant;
  combatant?: Combatant;
  conditions?: string[];
  concentration?: string;
  onChoosePinnedAction?: (action: string) => void;
  ownerName?: string | null;
  onEdit?: () => void;
  supplies?: ReactNode;
  visible?: boolean;
}

export default function CharacterSheet({
  character, armorClass = character.ac, wildShape, combatant, conditions = [], concentration, onChoosePinnedAction,
  ownerName, onEdit, supplies, visible = true,
}: Props) {
  const preset = CLASS_PRESETS[character.className];
  const carried = combatant ? undefined : character.supplies?.carriedWildShape;
  const form = wildShapeStats(wildShape ?? (carried && { wildShape: carried }));
  const activeHealth = wildShape ?? (form && carried ? { hp: carried.hp, maxHp: form.hp } : character);
  const health = lifeLabel(lifeAtZero(activeHealth));
  const hpPercent = Math.max(
    0,
    Math.min(100, Math.round((activeHealth.hp / Math.max(1, activeHealth.maxHp)) * 100)),
  );
  const weapon = characterWeapon(character, combatant ?? wildShape);
  const { name: weaponName, damage: weaponDamage, attackBonus, modifier: weaponMod, fixedDamage, net } = weapon;

  const spells = characterSpells(character);
  const training = characterTraining(character);
  const slots = spellSlotCapacity(character);
  const preparedCap = prepareCapFor(character);
  const spellDc = spellSaveDC(character);
  const spellAttack = spellAttackBonus(character);
  const slotUsage = slots.map((max, index) => Math.min(max, Math.max(0, character.slotsUsed[index] ?? 0)));
  const slotKey = slotUsage.join(",");
  const conditionKey = [...new Set(conditions)].sort().join(",");
  const formKey = form?.name ?? "";
  const [last, setLast] = useState(() => ({ hp: activeHealth.hp, formKey, slotKey, conditionKey }));
  const [recentChanges, setRecentChanges] = useState<{ hp?: string; slots?: string[]; conditions?: string[] }>({});
  if (last.hp !== activeHealth.hp || last.formKey !== formKey || last.slotKey !== slotKey || last.conditionKey !== conditionKey) {
    const next = { ...recentChanges };
    if (last.formKey !== formKey) next.hp = undefined;
    else if (last.hp !== activeHealth.hp) next.hp = `${signed(activeHealth.hp - last.hp)} HP`;
    if (last.slotKey !== slotKey) {
      const before = last.slotKey ? last.slotKey.split(",").map(Number) : [];
      next.slots = slotUsage.flatMap((used, index) => {
        const delta = used - (before[index] ?? 0);
        if (!delta) return [];
        const label = character.className === "warlock" ? "Pact" : `Level ${index + 1}`;
        return [`${label} · ${Math.abs(delta)} ${Math.abs(delta) === 1 ? "slot" : "slots"} ${delta > 0 ? "spent" : "restored"}`];
      });
    }
    if (last.conditionKey !== conditionKey) {
      const before = last.conditionKey ? last.conditionKey.split(",") : [];
      next.conditions = [
        ...conditions.filter((condition) => !before.includes(condition)).map((condition) => `Gained ${condition}`),
        ...before.filter((condition) => !conditions.includes(condition)).map((condition) => `Cleared ${condition}`),
      ];
    }
    setLast({ hp: activeHealth.hp, formKey, slotKey, conditionKey });
    setRecentChanges(next);
  }
  const changes = [recentChanges.hp, ...(recentChanges.slots ?? []), ...(recentChanges.conditions ?? [])].filter(Boolean);
  const hasChanges = changes.length > 0;
  useEffect(() => {
    if (!visible || !hasChanges) return;
    const timer = window.setTimeout(() => setRecentChanges({}), 10_000);
    return () => window.clearTimeout(timer);
  }, [hasChanges, recentChanges, visible]);
  const traits = lineageTraitNotes(character.lineage);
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
        <div className="sheet-masthead">
          <p className="eyebrow">Your character</p>
          {onEdit && (
            <button type="button" className="ghost-button" onClick={onEdit}>
              Edit
            </button>
          )}
        </div>
        <div className="hero-medallion"><Portrait name={character.name} hero={character} />
          <ActionIcon kind={({ fighter: "slashing", barbarian: "bludgeoning", paladin: "shield", ranger: "bow",
            bard: "thunder", druid: "leaf", cleric: "heal", wizard: "magic", sorcerer: "lightning", rogue: "piercing",
            warlock: "psychic", monk: "force" } as const)[character.className]} />
        </div>
        <h2>{character.name}</h2>
        <p className="sheet-identity">
           Level {character.level} {preset.label}{character.martialTraining?.archetype === "champion" && " (Champion)"}
           {character.martialTraining?.archetype === "open_hand" && " (Way of the Open Hand)"}
           {character.martialTraining?.archetype === "berserker" && " (Path of the Berserker)"}
           {character.martialTraining?.archetype === "thief" && " (Thief)"}
           {character.martialTraining?.archetype === "hunter" && " (Hunter)"}
           {character.martialTraining?.archetype === "devotion" && " (Oath of Devotion)"} · {character.ancestry}
           {character.divineDomain === "life" && " · Life Domain"}
          {character.gender && ` · ${CHARACTER_GENDERS[character.gender].label}`}
          {ownerName ? ` · played by ${ownerName}` : ""}
        </p>
        {Boolean(character.martialTraining?.styles.length) && (
          <p className="muted small">Fighting styles: {character.martialTraining?.styles.map((style) => FIGHTING_STYLES[style].name).join(", ")}</p>
        )}
        <div className="sheet-changes" role="status" aria-label="Recent character changes">
          {hasChanges && <ul role="list">{changes.map((change) => <li key={change}>{change}</li>)}</ul>}
        </div>
      </header>

      <div className="sheet-stats">
        <div className={`stat sheet-vitality${hpPercent <= 25 ? " sheet-hp-low" : ""}`}>
          <span>Hit points</span>
          <strong>{activeHealth.hp}/{activeHealth.maxHp}</strong>
          <div className="hp-track" aria-hidden="true">
            <span style={{ width: `${hpPercent}%` }} />
          </div>
        </div>
        <div className="stat">
          <span>Armor class</span>
           <strong>{carried && form ? form.ac : armorClass}</strong>
        </div>
        <div className="stat">
          <span>Speed</span>
          <strong>{exhaustedSpeed(wildShape ? encounterSpeed(wildShape) : walkingSpeedFor(character), character.supplies?.exhaustion)} ft.</strong>
        </div>
        <div className="stat">
          <span>Proficiency</span>
          <strong>{signed(character.proficiencyBonus)}</strong>
        </div>
      </div>

      {character.supplies?.exhaustion && <p className="small">Exhaustion {character.supplies.exhaustion} · Disadvantage on checks
        {character.supplies.exhaustion >= 3 && ", attacks and saves"}
        {character.supplies.exhaustion >= 4 && " · Maximum HP halved"}
        {character.supplies.exhaustion >= 5 ? " · Speed zero" : character.supplies.exhaustion >= 2 && " · Speed halved"}.</p>}
      {(form || health || conditions.length > 0) && (
        <div className="sheet-status small">
          {form && <p>Wild Shape · {form.name}. Normal form: {character.hp}/{character.maxHp} HP.</p>}
          {health && <p>{health}</p>}
          {conditions.length > 0 && <p>Conditions: {conditions.join(" · ")}</p>}
        </div>
      )}

      <details className="hero-guide">
        <summary>What can I do?</summary>
        <p>In Story, describe what you want to try. The Dungeon Master will ask for a roll if the outcome is uncertain.</p>
        <p>In combat, choose {weaponName}, select an enemy in reach and roll to hit. Dodge makes you harder to hit. Dash lets you move farther.</p>
        {spells.length > 0 && <p>Open a spell’s info for its range and effect. Cantrips cost no spell slots.</p>}
        <p>Strength helps you lift and climb. Dexterity helps you sneak. Constitution helps you endure.
          Intelligence helps you recall clues, Wisdom helps you notice them, and Charisma helps you persuade people.</p>
      </details>
      <CharacterAtTable character={character} weaponName={weaponName} spells={spells}
        slots={slots} slotUsage={slotUsage} concentration={concentration} onChoose={onChoosePinnedAction} />

      <div className="sheet-quick-reference">
        <div className="sheet-quick-card">
          <h3>Basic attack</h3>
          <p className="sheet-weapon-name"><ActionIcon kind={weaponSymbol(weapon)} />{weaponName}</p>
          <p><strong>{signed(attackBonus)}</strong> to hit <span aria-hidden="true">·</span>{" "}
            {net ? "Restrains · 5/15 ft." : <><strong>{fixedDamage === undefined ? `${weaponDamage}${signed(weaponMod)}` :
              Math.max(0, fixedDamage + weaponMod)}</strong> damage</>}</p>
        </div>
        {spellDc !== null && (
          <div className="sheet-quick-card">
            <h3>Spellcasting</h3>
            <p>Spell save DC <strong>{spellDc}</strong>
              {spellAttack !== null && <> · <strong>{signed(spellAttack)}</strong> to hit</>}
            </p>
            {preparedCap > 0 && (
              <p>Prepared: {spells.filter((spell) => spell.level > 0 && !mysticArcanumStatus(character, spell)).length}/{preparedCap}</p>
            )}
          </div>
        )}
      </div>

       {character.supplies?.resurrectionPenalty && (
         <p className="small">Recovering from resurrection: −{character.supplies.resurrectionPenalty} to attack rolls, saving throws, and ability checks. This penalty decreases by 1 after a long rest.</p>
       )}
       {supplies}

      {spells.length > 0 && (
        <div className="sheet-line">
          <span>Spells</span>
          <p className="spell-list sheet-spellbook">
            {spells.map((spell) => {
              const arcanum = mysticArcanumStatus(character, spell);
              return (
                <span key={spell.key} className={`spell-chip spell-level-${spell.level}`}>
                  <small>{spell.level ? `Level ${spell.level}` : "Cantrip"} · {spell.range}</small>
                  <ActionIcon kind={spellSymbol(spell)} />{spell.name}{arcanum && ` · Mystic Arcanum (${arcanum})`} <SpellHelp spell={spell} />
                  {spell.key === highElfCantrip(character.lineage) && " · High Elf (INT)"}
                </span>
              );
            })}
          </p>
        </div>
      )}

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

      <h3 className="sheet-section-title">Ability scores</h3>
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

      <div className="sheet-check-tables">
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

        {character.supplies?.background && <p>Background: {character.supplies.background.name} · {character.supplies.background.skills.map((skill) => SKILL_LABELS[skill]).join(", ")}</p>}
        <p>Languages: {training.languages.join(", ")}</p>
        {training.tools.length > 0 && <p>Tool proficiencies: {training.tools.map((tool) =>
          tool === "Thieves’ tools" && character.supplies?.thievesExpertise ? `${tool} (Expertise)` : tool).join(", ")}</p>}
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
      </div>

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

      {traits.length > 0 && (
        <div className="sheet-line">
          <span>Ancestry traits</span>
          <ul className="small">{traits.map((trait) => <li key={trait}>{trait}</li>)}</ul>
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
