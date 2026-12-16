import { useEffect, useState } from "react";
import type { Character } from "@dnd/shared";
import { availableFightingStyles, canChooseChampion, canChooseDevotion, canChooseOpenHand, canChooseLifeDomain, pendingAbilityIncreases, pendingExpertise } from "@dnd/rules-engine";
import LevelUpChoicePanel from "./LevelUpChoicePanel";
import ExpertisePanel from "./ExpertisePanel";
import MartialTrainingPanel from "./MartialTrainingPanel";
import LifeDomainChoice from "./LifeDomainChoice";

interface Props {
  token: string;
  characters: Character[];
  onError: (message: string) => void;
}

/**
 * Host view for spending unspent level-up choices on any hero, including
 * unclaimed ones. Each choice can be an Ability Score Improvement or a feat.
 */
export default function LevelUpPanel({
  token,
  characters,
  onError,
}: Props) {
  const pending = characters.filter(
    (character) => pendingAbilityIncreases(character) > 0 || pendingExpertise(character) > 0 ||
      canChooseChampion(character) || canChooseDevotion(character) || canChooseOpenHand(character) || availableFightingStyles(character).length > 0 || canChooseLifeDomain(character),
  );
  const [selectedId, setSelectedId] = useState(pending[0]?.id ?? "");

  useEffect(() => {
    if (!pending.some((character) => character.id === selectedId)) {
      setSelectedId(pending[0]?.id ?? "");
    }
  }, [characters, selectedId]);

  if (pending.length === 0) return null;

  const selected =
    pending.find((character) => character.id === selectedId) ?? pending[0];

  return (
    <section className="panel level-up-panel">
      <header className="panel-head">
        <h2>Level-up choices</h2>
        <span className="panel-count">
          {pending.length} hero{pending.length === 1 ? "" : "es"}
        </span>
      </header>

      {pending.length > 1 && (
        <label className="field">
          <span>Hero</span>
          <select
            value={selected.id}
            onChange={(event) => setSelectedId(event.target.value)}
          >
            {pending.map((character) => (
              <option key={character.id} value={character.id}>
                {character.name} — level {character.level}
              </option>
            ))}
          </select>
        </label>
      )}

      {pendingAbilityIncreases(selected) > 0 &&
        <LevelUpChoicePanel key={selected.id} token={token} character={selected} onError={onError} />}
      {pendingExpertise(selected) > 0 &&
        <ExpertisePanel key={`expertise-${selected.id}`} token={token} character={selected} onError={onError} />}
      {(canChooseChampion(selected) || canChooseDevotion(selected) || canChooseOpenHand(selected) || availableFightingStyles(selected).length > 0) &&
        <MartialTrainingPanel key={`martial-${selected.id}`} token={token} character={selected} onError={onError} />}
      {canChooseLifeDomain(selected) && <LifeDomainChoice key={selected.id} token={token} character={selected} onError={onError} />}
    </section>
  );
}
