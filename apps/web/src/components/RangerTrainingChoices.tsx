import { useState } from "react";
import { characterSupplies, FavoredCreatureSchema, LanguageSchema, RangerTerrainSchema, type Character, type UseSuppliesInput } from "@dnd/shared";
import { characterTraining, rangerTrainingLimit } from "@dnd/rules-engine";

export default function RangerTrainingChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const { revision, favoredEnemies = [], favoredTerrains = [] } = characterSupplies(character);
  const limit = rangerTrainingLimit(character);
  const [enemyType, setEnemyType] = useState<"humanoid" | typeof FavoredCreatureSchema.options[number]>("beast");
  const [firstPeople, setFirstPeople] = useState("");
  const [secondPeople, setSecondPeople] = useState("");
  const [language, setLanguage] = useState("");
  const [terrain, setTerrain] = useState<typeof RangerTerrainSchema.options[number]>("forest");
  const knownLanguages = characterTraining(character).languages;
  const languageChoice = LanguageSchema.safeParse(language).data;
  const people = [firstPeople.trim(), secondPeople.trim()] as [string, string];
  const validEnemy = enemyType === "humanoid"
    ? people.every(Boolean) && people[0].toLowerCase() !== people[1].toLowerCase() &&
      !favoredEnemies.some(({ enemy }) => enemy.type === "humanoid" &&
        enemy.peoples.some(name => people.some(choice => choice.toLowerCase() === name.toLowerCase())))
    : !favoredEnemies.some(({ enemy }) => enemy.type === enemyType);

  return <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
    <legend>Ranger training</legend>
    <p className="small"><strong>Favored Enemy ({favoredEnemies.length}/{limit}):</strong>{" "}
      {favoredEnemies.length ? favoredEnemies.map(({ enemy, language }) =>
        `${enemy.type === "humanoid" ? enemy.peoples.join(" and ") : enemy.type}${language ? ` (${language})` : ""}`).join(", ") : "None chosen"}</p>
    {favoredEnemies.length < limit && <>
      <label className="field">Enemy type
        <select value={enemyType} onChange={event =>
          setEnemyType(event.target.value === "humanoid" ? "humanoid" : FavoredCreatureSchema.parse(event.target.value))}>
          {FavoredCreatureSchema.options.map(type => <option key={type}>{type}</option>)}
          <option value="humanoid">Two kinds of humanoids</option>
        </select>
      </label>
      {enemyType === "humanoid" && <>
        <label className="field">First kind of humanoid
          <input value={firstPeople} maxLength={60} onChange={event => setFirstPeople(event.target.value)} />
        </label>
        <label className="field">Second kind of humanoid
          <input value={secondPeople} maxLength={60} onChange={event => setSecondPeople(event.target.value)} />
        </label>
      </>}
      <label className="field">New language spoken by the enemy (confirm with the DM)
        <select value={languageChoice && !knownLanguages.includes(languageChoice) ? languageChoice : ""}
          onChange={event => setLanguage(event.target.value)}>
          <option value="">No new language</option>
          {LanguageSchema.options.filter(choice => !knownLanguages.includes(choice)).map(choice => <option key={choice}>{choice}</option>)}
        </select>
      </label>
      <button type="button" className="ghost-button" disabled={!validEnemy} onClick={() => onUse({
        kind: "favored-enemy", revision, choice: {
          enemy: enemyType === "humanoid" ? { type: enemyType, peoples: people } : { type: enemyType },
          language: languageChoice && !knownLanguages.includes(languageChoice) ? languageChoice : undefined,
        },
      })}>Permanently choose favored enemy</button>
    </>}
    <p className="small"><strong>Natural Explorer ({favoredTerrains.length}/{limit}):</strong>{" "}
      {favoredTerrains.join(", ") || "No favored terrain chosen"}</p>
    {favoredTerrains.length < limit && <>
      <label className="field">Favored terrain
        <select value={terrain} onChange={event => setTerrain(RangerTerrainSchema.parse(event.target.value))}>
          {RangerTerrainSchema.options.map(choice => <option key={choice} disabled={favoredTerrains.includes(choice)}>{choice}</option>)}
        </select>
      </label>
      <button type="button" className="ghost-button" disabled={favoredTerrains.includes(terrain)}
        onClick={() => onUse({ kind: "favored-terrain", terrain, revision })}>Permanently choose favored terrain</button>
    </>}
  </fieldset>;
}
