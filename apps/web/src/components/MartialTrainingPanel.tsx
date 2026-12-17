import { useState } from "react";
import type { Character, ChooseMartialTrainingInput, FightingStyle } from "@dnd/shared";
import { availableFightingStyles, canChooseBerserker, canChooseChampion, canChooseDefensiveTactics, canChooseDevotion, canChooseHunter,
  canChooseHuntersPrey, canChooseMultiattack, canChooseOpenHand, canChooseSuperiorDefense, canChooseThief, FIGHTING_STYLES } from "@dnd/rules-engine";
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
      {canChooseHuntersPrey(character) && <div>
        <p className="small">Choose Hunter’s Prey permanently. Until you choose, Colossus Slayer applies.</p>
        <button type="button" disabled={saving} onClick={() => void choose({ kind: "huntersPrey", huntersPrey: "colossus_slayer" })}>Colossus Slayer</button>
        <button type="button" disabled={saving} onClick={() => void choose({ kind: "huntersPrey", huntersPrey: "giant_killer" })}>Giant Killer</button>
        <button type="button" disabled={saving} onClick={() => void choose({ kind: "huntersPrey", huntersPrey: "horde_breaker" })}>Horde Breaker</button>
      </div>}
      {canChooseDefensiveTactics(character) && (
        <div>
          <p className="small">Choose Defensive Tactics permanently. Escape the Horde gives opportunity attacks against you disadvantage. Steel Will gives you advantage on saves against fear. Until you choose, Escape the Horde applies.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "defensiveTactics", defensiveTactics: "escape_the_horde" })}>Choose Escape the Horde</button>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "defensiveTactics", defensiveTactics: "steel_will" })}>Choose Steel Will</button>
        </div>
      )}
      {canChooseMultiattack(character) && (
        <div>
          <p className="small">Choose Hunter Multiattack permanently. Volley shoots each enemy within 10 ft of a point. Whirlwind Attack strikes each enemy within 5 ft of you. Until you choose, you can use Volley.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "multiattack", multiattack: "volley" })}>Choose Volley</button>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "multiattack", multiattack: "whirlwind" })}>Choose Whirlwind Attack</button>
        </div>
      )}
      {canChooseSuperiorDefense(character) && (
        <div>
          <p className="small">Choose Superior Hunter’s Defense permanently. Evasion reduces damage on Dexterity saves that normally halve damage. Uncanny Dodge spends your reaction to halve a hit from an attacker you can see. Until you choose, Evasion applies.</p>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "superiorDefense", superiorDefense: "evasion" })}>Choose Evasion</button>
          <button type="button" className="primary-button" disabled={saving}
            onClick={() => void choose({ kind: "superiorDefense", superiorDefense: "uncanny_dodge" })}>Choose Uncanny Dodge</button>
        </div>
      )}
      {canChooseHunter(character) && (
        <div>
          <p className="small">Hunter grants one Hunter’s Prey option, then Defensive Tactics at level 7, Multiattack at level 11 and Superior Hunter’s Defense at level 15.</p>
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
