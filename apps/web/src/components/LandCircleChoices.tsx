import { useState } from "react";
import { characterSupplies, LandTerrainSchema, type Character, type LandTerrain, type SpellKey, type UseSuppliesInput } from "@dnd/shared";
import { characterSpells, classCantripOptions, landCircleFor, landCircleSpells, SPELLS } from "@dnd/rules-engine";

export default function LandCircleChoices({ character, disabled, onUse }: {
  character: Character; disabled: boolean; onUse: (input: UseSuppliesInput) => void;
}) {
  const [terrain, setTerrain] = useState<LandTerrain>("forest");
  const [cantripPick, setCantripPick] = useState<SpellKey>();
  const trained = landCircleFor(character);
  const { revision } = characterSupplies(character);
  const known = new Set(characterSpells(character).map(spell => spell.key));
  const options = classCantripOptions(character).filter(spell => !known.has(spell.key));
  const cantrip = options.find(spell => spell.key === cantripPick)?.key ?? options[0]?.key;
  const circleSpells = landCircleSpells(trained?.terrain ?? terrain, Math.max(3, character.level));

  return <details className="sheet-supplies">
    <summary>Circle of the Land{trained && ` · ${trained.terrain}`}</summary>
    <fieldset className="combat-action-fields" disabled={disabled || !character.hp}>
      <legend>{trained ? "Circle spells and bonus cantrip" : "Choose your circle permanently"}</legend>
      {!trained && <label className="field">Terrain
        <select value={terrain} onChange={event => setTerrain(LandTerrainSchema.parse(event.target.value))}>
          {LandTerrainSchema.options.map(key => <option key={key} value={key}>{key[0].toUpperCase() + key.slice(1)}</option>)}
        </select>
      </label>}
      <p className="small">{character.level < 3 ? "Always prepared from level 3" : "Always prepared"}: {circleSpells.map(spell => spell.name).join(", ")}.</p>
      {trained ? <p className="small">Bonus cantrip: {SPELLS[trained.cantrip].name}.</p> :
        <label className="field">Bonus cantrip
          <select value={cantrip ?? ""} onChange={event => setCantripPick(options.find(spell => spell.key === event.target.value)?.key)}>
            {options.map(spell => <option key={spell.key} value={spell.key}>{spell.name}</option>)}
          </select>
        </label>}
      <p className="small">Natural Recovery lets you restore chosen spell slots during a short rest once per long rest.</p>
      {!trained && <button type="button" className="ghost-button" disabled={!cantrip}
        onClick={() => cantrip && onUse({ kind: "land-circle", revision, terrain, cantrip })}>Choose Circle of the Land</button>}
    </fieldset>
  </details>;
}
