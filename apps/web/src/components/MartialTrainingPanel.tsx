import { useState } from "react";
import type { Character, ChooseMartialTrainingInput, FightingStyle } from "@dnd/shared";
import { availableFightingStyles, canChooseBerserker, canChooseChampion, canChooseDevotion, canChooseHunter, canChooseMultiattack, canChooseOpenHand, canChooseThief, FIGHTING_STYLES } from "@dnd/rules-engine";
import { api } from "../api";

interface Props {
  token: string;
  character: Character;
  onError: (message: string) => void;
}

export default function MartialTrainingPanel({ token, character, onError }: Props) {
  const [style, setStyle] = useState<FightingStyle>();
  const [saving, setSaving] = useState(false);
  const options = availableFightingStyles(character);
  const selected = style && options.includes(style) ? style : undefined;

  async function choose(input: ChooseMartialTrainingInput) {
    setSaving(true);
    try {
      await api.chooseMartialTraining(token, character.id, input);
      setStyle(undefined);
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="level-up-choice">
      {canChooseMultiattack(character) && (
        <div>
          <p className="small">Choose Hunter Multiattack permanently. Volley shoots each enemy within 10 ft of a point. Whirlwind Attack strikes each enemy within 5 ft of you. Until you choose, you can use Volley.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "multiattack", multiattack: "volley" })}>Choose Volley</button>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "multiattack", multiattack: "whirlwind" })}>Choose Whirlwind Attack</button>
        </div>
      )}
      {canChooseHunter(character) && (
        <div>
          <p className="small">Colossus Slayer adds 1d8 damage against a wounded creature once per turn. This permanent Hunter path includes Escape the Horde at level 7, Volley or Whirlwind Attack at level 11 and Evasion at level 15.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "archetype", archetype: "hunter" })}>Choose Hunter</button>
        </div>
      )}
      {canChooseThief(character) && (
        <div>
          <p className="small">Thieves climb without extra movement and can use a healer’s kit or change weapons as a bonus action. At level 9, Supreme Sneak grants advantage on Hide when moving at half speed. This choice is permanent.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "archetype", archetype: "thief" })}>Choose Thief</button>
        </div>
      )}
      {canChooseBerserker(character) && (
        <div>
          <p className="small">Frenzy trades a level of exhaustion for bonus melee attacks while raging. Gain Mindless Rage at level 6, Intimidating Presence at level 10 and Retaliation at level 14. This choice is permanent.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "archetype", archetype: "berserker" })}>Choose Path of the Berserker</button>
        </div>
      )}
      {canChooseChampion(character) && (
        <div>
          <p className="small">Champion improves weapon critical hits and grants athletic and defensive benefits as you level up.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "archetype", archetype: "champion" })}>Choose Champion</button>
        </div>
      )}
      {canChooseOpenHand(character) && (
        <div>
          <p className="small">Way of the Open Hand adds a technique to each Flurry of Blows hit and grants Wholeness of Body at level 6. This tradition choice is permanent.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "archetype", archetype: "open_hand" })}>Choose Way of the Open Hand</button>
        </div>
      )}
      {canChooseDevotion(character) && (
        <div>
          <p className="small">The Oath of Devotion grants always-prepared oath spells and protects nearby allies from charm at level 7. This choice is permanent.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "archetype", archetype: "devotion" })}>Choose Oath of Devotion</button>
        </div>
      )}
      {options.length > 0 && (
        <form onSubmit={(event) => {
          event.preventDefault();
          if (selected) void choose({ kind: "style", style: selected });
        }}>
          <label className="field">
            <span>Fighting style</span>
            <select value={selected ?? ""} disabled={saving} onChange={(event) => setStyle(options.find((option) => option === event.target.value))}>
              <option value="">Choose a style</option>
              {options.map((option) => <option key={option} value={option}>{FIGHTING_STYLES[option].name}</option>)}
            </select>
          </label>
          {selected && <p className="small">{FIGHTING_STYLES[selected].description}</p>}
          <button type="submit" className="primary-button" disabled={saving || !selected}>Save fighting style</button>
        </form>
      )}
    </div>
  );
}
