import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ABILITIES,
  ABILITY_LABELS,
  CHARACTER_GENDERS,
  CLASS_NAMES,
  DRAGON_ANCESTRIES,
  DragonAncestrySchema,
  HIGH_ELF_CANTRIPS,
  HighElfCantripSchema,
  HuntersPreySchema,
  LINEAGE_KEYS,
  SKILLS,
  SKILL_LABELS,
  TRACKED_ITEMS,
  STARTING_LOADOUTS,
  gearQuantity,
  randomCharacterName,
  type Ability,
  type AbilityScores,
  type CharacterGender,
  type CharacterProfile,
  type ClassName,
  type FightingStyle,
  type NewCharacterInput,
  type Lineage,
  type Skill,
} from "@dnd/shared";
import {
  CLASS_PRESETS,
  LINEAGES,
  DRACONIC_ANCESTRIES,
  MAX_LEVEL,
  POINT_BUY_BUDGET,
  POINT_BUY_SCORES,
  SPELLS,
  characterSpells,
  characterWeapon,
  availableFightingStyles,
  startingTraining,
  FIGHTING_STYLES,
  classSkillOptions,
  createCharacterDraft,
  defaultClassSkills,
  gearName,
  pointBuyCost,
  rollAbilitiesFor,
  standardArrayFor,
  walkingSpeedFor,
} from "@dnd/rules-engine";
import { api } from "../api";
import { characterProfileAppearance, characterProfileBackground, randomCharacterBackstory, randomCharacterProfile } from "../character-profiles";
import { Portrait } from "./CombatantToken";
import { mod, signed } from "../format";
import { CharacterProfileDetails, CharacterProfileFields } from "./CharacterProfile";
import { CharacterGenderField } from "./CharacterGenderField";
import { SpellHelp } from "./RuleHelp";
import ActionIcon, { spellSymbol, weaponSymbol } from "./ActionIcon";
import { DraconicBloodlineField } from "./DraconicBloodlineChoices";
import { characterClassAbilityHelp } from "../class-ability-help";

const HALF_ELF_ABILITIES = ["str", "dex", "con", "int", "wis"] as const;
const STEPS = ["Basics", "Ability scores", "Skills & story", "Review"] as const;
// Learning curve across the first few levels, independent of campaign difficulty.
const DIFFICULTY = ["Easy", "Moderate", "Advanced"] as const;
const CLASS_GUIDE = {
  fighter: { tier: 0, tip: "A good first hero. Attack with your weapon and use Second Wind to heal yourself." },
  barbarian: { tier: 0, tip: "Fight up close and use Rage to hit harder and shrug off weapon damage." },
  rogue: { tier: 0, tip: "Look for enemies next to your allies to land a Sneak Attack for extra damage." },
  ranger: { tier: 1, tip: "Start with weapon attacks, then learn when to spend spells to track or fight enemies." },
  paladin: { tier: 1, tip: "Fight up close, share your healing pool and decide when to spend spells for extra damage." },
  monk: { tier: 1, tip: "Choose between extra strikes, defense and quick escapes while managing a limited pool of ki." },
  cleric: { tier: 1, tip: "Prepare spells each day and decide when to heal, protect or attack." },
  warlock: { tier: 1, tip: "Rely on repeatable spells and save your few stronger spells for key moments between rests." },
  bard: { tier: 1, tip: "Balance casting spells with giving allies inspiration before a big roll." },
  wizard: { tier: 2, tip: "Choose spells from your spellbook each day and stay out of reach while casting." },
  sorcerer: { tier: 2, tip: "Learn a small set of spells and decide how to spend points to change how they work." },
  druid: { tier: 2, tip: "Prepare spells each day and learn the strengths of different animal forms." },
} satisfies Record<ClassName, { tier: 0 | 1 | 2; tip: string }>;
const byDifficulty = (a: ClassName, b: ClassName) => CLASS_GUIDE[a].tier - CLASS_GUIDE[b].tier;
const CLASS_CHOICES = [...CLASS_NAMES].sort(byDifficulty);
const classLabel = (key: ClassName) => `${CLASS_PRESETS[key].label} · ${DIFFICULTY[CLASS_GUIDE[key].tier]}`;
const PLAY_STYLES = [
  { className: "fighter", icon: "shield", label: "Protect the party", description: "Stand up front and hold your ground." },
  { className: "rogue", icon: "piercing", label: "Sneak and scout", description: "Slip past danger and strike from cover." },
  { className: "cleric", icon: "heal", label: "Heal and support", description: "Keep allies standing and shield them from harm." },
  { className: "wizard", icon: "magic", label: "Cast spells", description: "Use magic to solve problems and control the fight." },
] as const;
const STARTER_ABILITIES: Partial<Record<ClassName, string>> = {
  barbarian: "Rage", bard: "Bardic Inspiration", druid: "Wild Shape", fighter: "Second Wind",
  monk: "Martial Arts", paladin: "Lay on Hands", rogue: "Sneak Attack",
};
const PATHS: Partial<Record<ClassName, { key: NonNullable<NewCharacterInput["startingPath"]>; label: string }>> = {
  cleric: { key: "life", label: "Life Domain — stronger healing and domain spells" },
  fighter: { key: "champion", label: "Champion — improved weapon criticals" },
  rogue: { key: "thief", label: "Thief — Fast Hands and quicker climbing" },
  ranger: { key: "hunter", label: "Hunter — Hunter’s Prey, defensive tactics and Multiattack" },
  barbarian: { key: "berserker", label: "Path of the Berserker — Frenzy during Rage" },
  monk: { key: "open_hand", label: "Way of the Open Hand — techniques on Flurry hits" },
  paladin: { key: "devotion", label: "Oath of Devotion — oath spells and Channel Divinity" },
  wizard: { key: "evocation", label: "School of Evocation — protect creatures from your area spells" },
};

interface Props {
  beginner: boolean;
  token: string;
  playerName: string;
  entryLevel?: number;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default function CharacterCreator({ token, playerName, entryLevel, beginner }: Props) {
  const [quick, setQuick] = useState(beginner);
  const [step, setStep] = useState(0);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const [name, setName] = useState<string>();
  const [gender, setGender] = useState<CharacterGender>();
  const [generatedName, setGeneratedName] = useState("");
  const [selectedLevel, setSelectedLevel] = useState(1);
  const [lineageKey, setLineageKey] = useState<Lineage["key"] | "custom">();
  const [dragon, setDragon] = useState<ReturnType<typeof DragonAncestrySchema.parse>>("red");
  const [elfCantrip, setElfCantrip] = useState<ReturnType<typeof HighElfCantripSchema.parse>>("light");
  const [customAncestry, setCustomAncestry] = useState("");
  const [halfElfAbilities, setHalfElfAbilities] = useState<Extract<Lineage, { key: "half_elf" }>["abilityChoices"]>(["dex", "con"]);
  const [halfElfSkills, setHalfElfSkills] = useState<[Skill, Skill]>(["perception", "persuasion"]);
  const [skillPicks, setSkillPicks] = useState<Skill[]>();
  const [className, setClassName] = useState<ClassName>("fighter");
  const [startingLoadout, setStartingLoadout] = useState("");
  const [style, setStyle] = useState<FightingStyle>();
  const [takePath, setTakePath] = useState(false);
  const [bloodline, setBloodline] = useState<NewCharacterInput["startingDraconicBloodline"]>();
  const [multiattack, setMultiattack] = useState<NewCharacterInput["startingMultiattack"]>();
  const [tactics, setTactics] = useState<NewCharacterInput["startingDefensiveTactics"]>();
  const [prey, setPrey] = useState<NewCharacterInput["startingHuntersPrey"]>();
  const [defense, setDefense] = useState<NewCharacterInput["startingSuperiorDefense"]>();
  const [method, setMethod] = useState<"standard" | "rolled" | "point-buy">("standard");
  const [pointBuy, setPointBuy] = useState<AbilityScores>({ str: 8, dex: 8, con: 8, int: 8, wis: 8, cha: 8 });
  const [rolls, setRolls] = useState<Partial<Record<ClassName, AbilityScores>>>({});
  const [assigned, setAssigned] = useState<AbilityScores>();
  const [backstory, setBackstory] = useState(randomCharacterBackstory);
  const [profileDraft, setProfileDraft] = useState<CharacterProfile>({});
  const [{ appearanceVariant, backgroundVariant }, setProfileVariants] = useState<{
    appearanceVariant?: number;
    backgroundVariant?: number;
  }>(() => randomCharacterProfile("human"));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    stepHeading.current?.focus();
  }, [quick, step]);

  const preset = CLASS_PRESETS[className];
  const level = entryLevel ?? selectedLevel;
  const abilities = method === "point-buy" ? pointBuy
    : assigned ?? (method === "rolled" ? rolls[className] : undefined) ?? standardArrayFor(preset);

  const ancestryChoice = quick && lineageKey === "custom" ? "human" : lineageKey;
  const profileAncestry = ancestryChoice ?? "human";
  const profile = {
    ...profileDraft,
    ...(appearanceVariant !== undefined && { appearance: characterProfileAppearance(profileAncestry, appearanceVariant, gender) }),
    ...(backgroundVariant !== undefined && { background: characterProfileBackground(backgroundVariant, gender) }),
  };
  const displayName = name ?? (quick ? generatedName : "");
  const [firstBonus, secondBonus] = preset.abilityPriority.filter((ability) => ability !== "cha");
  const lineage: Lineage | undefined = !ancestryChoice || ancestryChoice === "custom" ? undefined
    : ancestryChoice === "half_elf" ? {
        key: ancestryChoice,
        abilityChoices: quick ? [firstBonus, secondBonus] : halfElfAbilities,
        skillChoices: quick ? ["perception", "persuasion"] : halfElfSkills,
      }
    : ancestryChoice === "dragonborn" ? { key: ancestryChoice, dragon }
    : ancestryChoice === "high_elf" ? { key: ancestryChoice, cantrip: elfCantrip }
    : { key: ancestryChoice };
  const ancestry = lineage ? LINEAGES[lineage.key].name : ancestryChoice === "custom" ? customAncestry.trim() : "";
  const classSkills = (quick ? undefined : skillPicks) ?? defaultClassSkills(className, lineage);
  const skillOptions = classSkillOptions(className, lineage);
  const styles = availableFightingStyles({ className, level });
  const path = level >= 3 || className === "cleric" || (className === "wizard" && level >= 2) ? PATHS[className] : undefined;
  const hunter = !quick && takePath && path?.key === "hunter";
  const input = {
    name: displayName.trim(),
    gender,
    ancestry,
    className,
    level,
    abilities: quick ? undefined : abilities,
    startingLoadout: quick ? undefined : startingLoadout || undefined,
    startingStyle: !quick && style && styles.includes(style) ? style : undefined,
    startingPath: !quick && takePath ? path?.key : undefined,
    startingDraconicBloodline: !quick && className === "sorcerer" ? bloodline : undefined,
    startingDefensiveTactics: hunter && level >= 7 ? tactics : undefined,
    startingHuntersPrey: hunter ? prey : undefined,
    startingMultiattack: hunter && level >= 11 ? multiattack : undefined,
    startingSuperiorDefense: hunter && level >= 15 ? defense : undefined,
    abilityMethod: quick ? undefined : method,
    lineage,
    classSkills,
    backstory: backstory.trim() || undefined,
    profile,
  };
  const draft = createCharacterDraft(input);
  const trained = startingTraining(draft, input);
  const preview = trained.ok ? trained.character : draft;
  const weapon = characterWeapon(preview);
  const reviewSpells = characterSpells(preview);
  const starterSpells = [
    reviewSpells.find(({ level, damage }) => level === 0 && damage) ?? reviewSpells.find(({ level }) => level === 0),
    reviewSpells.find(({ key }) => key === preview.preparedSpells[0]),
  ].flatMap((spell) => spell ? [spell] : []);
  const starterAbility = characterClassAbilityHelp(preview).find(({ name }) => name === STARTER_ABILITIES[className]);
  const equipment = preview.supplies?.equipment;
  const startingGear = equipment?.items.map(item => {
    const count = gearQuantity(equipment, item);
    return `${count > 1 ? `${count} × ` : ""}${gearName(item)}`;
  }) ?? [];
  const startingItems = preview.supplies?.inventory?.map(({ item, quantity }) =>
    `${quantity > 1 ? `${quantity} × ` : ""}${TRACKED_ITEMS.get(item)?.name ?? item}`) ?? [];
  const startingPotions = preview.supplies?.healingPotions ?? 0;
  if (startingPotions > 0) startingItems.push(`${startingPotions} × Potion of Healing`);
  const validBasics = Boolean(input.name && ancestry && gender);
  const atReview = step === STEPS.length - 1;
  const chooseClass = (next: ClassName) => {
    if (next === className) return;
    setClassName(next);
    setStartingLoadout("");
    setStyle(undefined);
    setTakePath(false);
    setBloodline(undefined);
    setMultiattack(undefined);
    setTactics(undefined);
    setPrey(undefined);
    setDefense(undefined);
    setSkillPicks(undefined);
    setAssigned(undefined);
    if (method === "rolled" && !rolls[next]) setMethod("standard");
  };

  const updateProfile = (next: CharacterProfile) => {
    setProfileVariants({
      appearanceVariant: next.appearance === profile.appearance ? appearanceVariant : undefined,
      backgroundVariant: next.background === profile.background ? backgroundVariant : undefined,
    });
    setProfileDraft(next);
  };

  const rollProfile = () => {
    if (submitting) return;
    setProfileVariants(randomCharacterProfile(profileAncestry, profile, gender));
    setProfileDraft({ portrait: profile.portrait });
  };

  const changeMode = (nextQuick: boolean) => {
    if (quick === nextQuick) return;
    setQuick(nextQuick);
    setStep(0);
    setError(null);
  };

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
    if (!validBasics || submitting) return;
    if (!quick && !atReview) {
      setStep(step + 1);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      await api.createCharacter(token, input);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  const profileFields = (
    <>
      <CharacterProfileFields profile={profile} onChange={updateProfile} onRandomize={rollProfile} />
      <label className="field">
        <span>Backstory (optional)</span>
        <textarea
          value={backstory}
          onChange={(event) => setBackstory(event.target.value)}
          rows={3}
          maxLength={2000}
          placeholder="More about your hero's past. This won't be read at the opening."
        />
      </label>
    </>
  );

  return (
    <form className="creator" onSubmit={(event) => void submit(event)}>
      <div className="creator-intro">
        <p className="eyebrow">Welcome, {playerName}</p>
        <h2>Build your hero</h2>
        <p className="muted">{quick ? "Pick a play style. We’ll handle your skills, gear and spells." : "Customize your hero step by step, or use Quick build for ready-made choices."}</p>
        {entryLevel !== undefined && <p className="muted small">New characters in this campaign start at level {entryLevel}.</p>}
      </div>

      <div className="stat-method-actions" role="group" aria-label="Build type">
        <button type="button" className={`chip${quick ? " chip-active" : ""}`} aria-pressed={quick}
          disabled={submitting} onClick={() => changeMode(true)}>Quick build</button>
        <button type="button" className={`chip${!quick ? " chip-active" : ""}`} aria-pressed={!quick}
          disabled={submitting} onClick={() => changeMode(false)}>Guided build</button>
      </div>

      <h3 className="creator-step" tabIndex={-1} ref={stepHeading}>
        {quick ? "How do you want to play?" : `Step ${step + 1} of ${STEPS.length}: ${STEPS[step]}`}
      </h3>

      {(quick || step === 0) && <>
        <div className="creator-play-styles" role="group" aria-label="How do you want to play?">
          {!quick && <h4>How do you want to play?</h4>}
          {PLAY_STYLES.map(({ className: suggestedClass, label, description, icon }) => (
            <button key={suggestedClass} type="button" className="ghost-button" disabled={submitting}
              aria-pressed={className === suggestedClass} onClick={() => chooseClass(suggestedClass)}>
              <strong><ActionIcon kind={icon} />{label}</strong>
              <span className="small creator-class-rating">{classLabel(suggestedClass)}</span>
              <span className="small">{description}</span>
            </button>
          ))}
        </div>
        <div className="creator-class-choice">
          <label className="field">
            <span>Class</span>
            <select value={className} disabled={submitting} aria-describedby="class-difficulty class-tip"
              onChange={(event) => chooseClass(event.target.value as ClassName)}>
              {CLASS_CHOICES.map(key => <option key={key} value={key}>{classLabel(key)}</option>)}
            </select>
          </label>
          <div>
            <p id="class-difficulty" className="small muted">Easiest first. Difficulty reflects how much you’ll need to keep track of as you learn.</p>
            <p id="class-tip" className="small" role="status"><strong>{preset.label}:</strong> {CLASS_GUIDE[className].tip}</p>
          </div>
        </div>
        {quick && <p className="muted small">Choose a gender and ancestry to get a name. You can change it.</p>}
        <fieldset className="class-fieldset field-grid" disabled={submitting} aria-label="Character basics">
          <CharacterGenderField gender={gender} onChange={(next) => {
            setGender(next);
            if (ancestryChoice) setGeneratedName(randomCharacterName(ancestryChoice === "custom" ? "human" : ancestryChoice, next));
          }} required />
          <label className="field">
            <span>Ancestry</span>
            <select value={ancestryChoice ?? ""} required onChange={(event) => {
              const next = event.target.value as NonNullable<typeof lineageKey>;
              setLineageKey(next);
              if (gender) setGeneratedName(randomCharacterName(next === "custom" ? "human" : next, gender));
              setSkillPicks(undefined);
            }}>
              <option value="" disabled>Choose ancestry</option>
              {LINEAGE_KEYS.map((key) => (
                <option key={key} value={key}>{LINEAGES[key].name}</option>
              ))}
              {!quick && <option value="custom">Custom (no rules bonuses)</option>}
            </select>
          </label>
          {ancestryChoice === "dragonborn" && (
            <label className="field">
              <span>Draconic ancestry</span>
              <select value={dragon} onChange={(event) => setDragon(DragonAncestrySchema.parse(event.target.value))}>
                {DRAGON_ANCESTRIES.map((entry) => (
                  <option key={entry} value={entry}>{entry[0].toUpperCase() + entry.slice(1)} · {DRACONIC_ANCESTRIES[entry].damageType}</option>
                ))}
              </select>
            </label>
          )}
          {ancestryChoice === "high_elf" && (
            <label className="field">
              <span>High Elf cantrip</span>
              <select value={elfCantrip} onChange={(event) => setElfCantrip(HighElfCantripSchema.parse(event.target.value))}>
                {HIGH_ELF_CANTRIPS.map((key) => <option key={key} value={key}>{SPELLS[key].name}</option>)}
              </select>
            </label>
          )}
          {ancestryChoice === "custom" && (
            <label className="field">
              <span>Custom ancestry name</span>
              <input value={customAncestry} onChange={(event) => setCustomAncestry(event.target.value)} maxLength={60} required />
            </label>
          )}
          <div className="portrait-picker" role="group" aria-label="Hero portrait">
            {(["helm", "hood", "crown", "hat"] as const).map(style =>
              <button key={style} type="button" aria-label={`Portrait: ${style}`} aria-pressed={profile.portrait === style}
                onClick={() => updateProfile({ ...profile, portrait: profile.portrait === style ? undefined : style })}>
                <Portrait name={displayName} hero={{ ancestry, className, profile: { portrait: style } }} />
              </button>)}
          </div>
          <div className={quick ? "creator-name" : undefined}>
            <label className="field">
              <span>Name</span>
              <input
                value={displayName}
                onChange={(event) => setName(event.target.value)}
                placeholder={quick ? undefined : "Kaelen Voss"}
                maxLength={60}
                required
              />
            </label>
            {quick && (
              <button type="button" className="chip" disabled={!gender || !ancestryChoice} onClick={() => {
                if (!gender || !ancestryChoice || ancestryChoice === "custom") return;
                setGeneratedName(randomCharacterName(ancestryChoice, gender, displayName));
                setName(undefined);
              }}>Random name</button>
            )}
          </div>
          <label className="field">
            <span>Starting level</span>
            {entryLevel !== undefined ? <input type="number" value={entryLevel} readOnly /> : (
              <select value={level} onChange={(event) => setSelectedLevel(Number(event.target.value))}>
                {Array.from({ length: MAX_LEVEL }, (_, index) => (
                  <option key={index + 1} value={index + 1}>{index + 1}</option>
                ))}
              </select>
            )}
          </label>
        </fieldset>
        <p className="muted small">{preset.blurb}{entryLevel === undefined && " Level 1 is a good starting point for new players."}</p>
      </>}
      {quick && (
        <details className="creator-options">
          <summary>Character profile (optional)</summary>
          {profileFields}
        </details>
      )}

      {!quick && step === 1 && <>
        <p className="muted small">Use the recommended scores for your class or customize them below.</p>
        <div className="ability-grid ability-grid-wide">
          {ABILITIES.map((ability) => (
            <div className="ability" key={ability}>
              <span className="ability-label">{ability.toUpperCase()}</span>
              <strong className="ability-score">{preview.abilities[ability]}</strong>
              <span className="ability-mod">{signed(mod(preview.abilities[ability]))}</span>
            </div>
          ))}
        </div>
        <details className="creator-options">
          <summary>Customize ability scores</summary>
          {lineage?.key === "half_elf" && (
            <fieldset className="class-fieldset">
              <legend>Half-Elf bonuses</legend>
              <div className="field-grid">
                {([0, 1] as const).map((index) => (
                  <label className="field" key={index}>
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
              </div>
            </fieldset>
          )}

          <div className="stat-method">
            <div>
              <span className="field-label">Base scores</span>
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
              <button type="button" className="chip" onClick={rollStats}>Roll 4d6</button>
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
              </label>
            ))}
          </div>
        </details>
      </>}

      {!quick && step === 2 && <>
        <p className="muted small">Your skill proficiencies: {preview.skills.map((skill) => SKILL_LABELS[skill]).join(", ")}.</p>
        <details className="creator-options">
          <summary>Customize skill proficiencies</summary>
          <div className="field-grid">
            {lineage?.key === "half_elf" && ([0, 1] as const).map((index) => (
              <label className="field" key={`ancestry-${index}`}>
                <span>Ancestry skill {index + 1}</span>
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
            {classSkills.map((skill, index) => (
              <label className="field" key={`class-${index}`}>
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
        </details>
        {profileFields}
      </>}

      {((quick && ancestryChoice) || atReview) && <section className="creator-review" aria-label="Starting hero">
        <h4>Ready for the table</h4>
        <p>{preview.name && <><strong>{preview.name}</strong> · </>}Level {preview.level} {ancestry} {preset.label}{gender && ` · ${CHARACTER_GENDERS[gender].label}`}</p>
        {!quick && <label className="field">
          <span>Starting equipment</span>
          <select value={startingLoadout} onChange={event => setStartingLoadout(event.target.value)}>
            <option value="">Standard {preset.label.toLowerCase()} kit</option>
            {STARTING_LOADOUTS[className].map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select>
        </label>}
        {!quick && styles.length > 0 && <label className="field">
          <span>Fighting style (permanent)</span>
          <select value={input.startingStyle ?? ""} onChange={event => setStyle(styles.find(s => s === event.target.value))}>
            <option value="">Choose later on my sheet</option>
            {styles.map(s => <option key={s} value={s}>{FIGHTING_STYLES[s].name}</option>)}
          </select>
          {input.startingStyle && <small>{FIGHTING_STYLES[input.startingStyle].description}</small>}
        </label>}
        {!quick && path && <label className="field">
          <span>Subclass (permanent)</span>
          <select value={input.startingPath ?? ""} onChange={event => setTakePath(Boolean(event.target.value))}>
            <option value="">Choose later on my sheet</option>
            <option value={path.key}>{path.label}</option>
          </select>
        </label>}
         {!quick && className === "sorcerer" && <DraconicBloodlineField dragon={bloodline} onChange={setBloodline} />}
         {hunter && <label className="field">
           <span>Hunter’s Prey (permanent)</span>
           <select value={prey ?? ""} onChange={event => setPrey(HuntersPreySchema.safeParse(event.target.value).data)}>
             <option value="">Choose later on my sheet (Colossus Slayer for now)</option>
             <option value="colossus_slayer">Colossus Slayer</option>
             <option value="giant_killer">Giant Killer</option>
             <option value="horde_breaker">Horde Breaker</option>
           </select>
         </label>}
        {hunter && level >= 7 && <label className="field">
          <span>Defensive Tactics (permanent)</span>
          <select value={tactics ?? ""} onChange={event => setTactics(event.target.value === "steel_will" ? "steel_will" : event.target.value === "escape_the_horde" ? "escape_the_horde" : undefined)}>
            <option value="">Choose later on my sheet (Escape the Horde for now)</option>
            <option value="escape_the_horde">Escape the Horde — disadvantage on opportunity attacks against you</option>
            <option value="steel_will">Steel Will — advantage on saves against fear</option>
          </select>
        </label>}
        {hunter && level >= 11 && <label className="field">
          <span>Hunter Multiattack (permanent)</span>
          <select value={multiattack ?? ""} onChange={event => setMultiattack(event.target.value === "whirlwind" ? "whirlwind" : event.target.value === "volley" ? "volley" : undefined)}>
            <option value="">Choose later on my sheet (Volley for now)</option>
            <option value="volley">Volley — shoot enemies within 10 ft of a point</option>
            <option value="whirlwind">Whirlwind Attack — strike enemies within 5 ft of you</option>
          </select>
        </label>}
        {hunter && level >= 15 && <label className="field">
          <span>Superior Hunter’s Defense (permanent)</span>
          <select value={defense ?? ""} onChange={event => setDefense(event.target.value === "uncanny_dodge" ? "uncanny_dodge" : event.target.value === "evasion" ? "evasion" : undefined)}>
            <option value="">Choose later on my sheet (Evasion for now)</option>
            <option value="evasion">Evasion — reduce damage on Dexterity saves</option>
            <option value="uncanny_dodge">Uncanny Dodge — react to halve a visible attacker’s hit</option>
          </select>
        </label>}
        <details className="creator-options" open={!quick || undefined}>
        <summary>Stats and starting gear</summary>
        <dl className="preview-stats">
          <div><dt>Hit points</dt><dd>{preview.maxHp}</dd></div>
          <div><dt>Armor class</dt><dd>{preview.ac}</dd></div>
          <div><dt>Weapon</dt><dd>{weapon.name}</dd></div>
          <div><dt>Damage</dt><dd>{weapon.damage}{signed(weapon.modifier)}</dd></div>
          <div><dt>Walking speed</dt><dd>{walkingSpeedFor(preview)} ft.</dd></div>
        </dl>
        <p className="muted small"><strong>Starting gear:</strong> {[...startingGear, ...startingItems].join(", ")}.</p>
        </details>
        <div className="creator-first-actions">
          <h4>Actions to try</h4>
          <ul>
            <li><ActionIcon kind={weaponSymbol(weapon)} /><strong>Attack with {weapon.name}</strong> · {signed(weapon.attackBonus)} to hit</li>
            {equipment?.offhand && <li>After attacking, use a bonus action to attack with your offhand {gearName(equipment.offhand)}.</li>}
            {equipment?.shield && <li>Your equipped shield adds 2 to the armor class shown above.</li>}
            {starterAbility && <li><strong>{starterAbility.name}</strong> · {starterAbility.description}</li>}
            {starterSpells.map((spell) => <li key={spell.key}><ActionIcon kind={spellSymbol(spell)} /><strong>{spell.name}</strong> · {spell.level === 0 ? "Cantrip" : "Prepared spell"} <SpellHelp spell={spell} /></li>)}
          </ul>
        </div>
        {!quick && <details className="creator-options">
          <summary>Full character details</summary>
          <p className="muted small">{ABILITIES.map((ability) => `${ability.toUpperCase()} ${preview.abilities[ability]}`).join(" · ")}</p>
          <p className="muted small">Skills: {preview.skills.map((skill) => SKILL_LABELS[skill]).join(", ")}.</p>
          {reviewSpells.length > 0 && (
            <div>
              <p className="muted small">Starting spells</p>
              <p className="spell-list">
                {reviewSpells.map(spell => (
                  <span key={spell.key} className="spell-chip">{spell.name} <SpellHelp spell={spell} /></span>
                ))}
              </p>
            </div>
          )}
          <CharacterProfileDetails profile={profile} />
          {backstory.trim() && <p className="muted small creator-backstory">{backstory.trim()}</p>}
        </details>}
        {preview.asiTaken > 0 && <p className="muted small">Starting ability improvements are assigned automatically for your class.</p>}
      </section>}

      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="editor-actions">
        {!quick && step > 0 && (
          <button type="button" className="ghost-button" disabled={submitting} onClick={() => {
            setError(null);
            setStep(step - 1);
          }}>Back</button>
        )}
        <button type="submit" className="primary-button" disabled={submitting || !validBasics}>
          {submitting ? "Joining the party…" : quick ? "Create character" : atReview ? "Enter the story" : "Next"}
        </button>
      </div>
    </form>
  );
}
