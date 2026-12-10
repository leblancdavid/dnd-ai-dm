import { useState } from "react";
import type { Character } from "@dnd/shared";
import AbilityIncreasePanel from "./AbilityIncreasePanel";
import FeatPanel from "./FeatPanel";

interface Props {
  token: string;
  character: Character;
  onImproved: (character: Character) => void;
  onError: (message: string) => void;
}

type Mode = "ability" | "feat";

/** Choose between an Ability Score Improvement and a feat for one pending slot. */
export default function LevelUpChoicePanel({
  token,
  character,
  onImproved,
  onError,
}: Props) {
  const [mode, setMode] = useState<Mode>("ability");

  return (
    <div className="level-up-choice">
      <div className="asi-modes">
        <button
          type="button"
          className={`chip${mode === "ability" ? " chip-active" : ""}`}
          onClick={() => setMode("ability")}
        >
          Ability scores
        </button>
        <button
          type="button"
          className={`chip${mode === "feat" ? " chip-active" : ""}`}
          onClick={() => setMode("feat")}
        >
          Feat
        </button>
      </div>

      {mode === "ability" ? (
        <AbilityIncreasePanel
          token={token}
          character={character}
          onImproved={onImproved}
          onError={onError}
        />
      ) : (
        <FeatPanel
          token={token}
          character={character}
          onTookFeat={onImproved}
          onError={onError}
        />
      )}
    </div>
  );
}
