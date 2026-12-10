import { useEffect, useState } from "react";
import type { Character } from "@dnd/shared";
import { prepareCapFor } from "@dnd/rules-engine";
import PreparedSpellsPanel from "./PreparedSpellsPanel";

interface Props {
  token: string;
  characters: Character[];
  onPrepared: (character: Character) => void;
  onError: (message: string) => void;
}

/** Host view for preparing spells on any caster, including unclaimed heroes. */
export default function SpellPreparationPanel({
  token,
  characters,
  onPrepared,
  onError,
}: Props) {
  const casters = characters.filter((character) => prepareCapFor(character) > 0);
  const [selectedId, setSelectedId] = useState(casters[0]?.id ?? "");

  useEffect(() => {
    if (!casters.some((character) => character.id === selectedId)) {
      setSelectedId(casters[0]?.id ?? "");
    }
  }, [characters, selectedId]);

  if (casters.length === 0) return null;

  const selected =
    casters.find((character) => character.id === selectedId) ?? casters[0];

  return (
    <div className="spell-prep">
      {casters.length > 1 && (
        <label className="field">
          <span>Hero</span>
          <select
            value={selected.id}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {casters.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name} · level {character.level}{" "}
                {character.className}
              </option>
            ))}
          </select>
        </label>
      )}

      <PreparedSpellsPanel
        key={selected.id}
        token={token}
        character={selected}
        onPrepared={onPrepared}
        onError={onError}
      />
    </div>
  );
}
