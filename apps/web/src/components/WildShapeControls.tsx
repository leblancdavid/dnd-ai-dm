import { useState } from "react";
import { WildShapeFormSchema, type Character, type Combatant, type WildShapeForm } from "@dnd/shared";
import { BESTIARY, wildShapeForms, wildShapeRemaining, wildShapeStats } from "@dnd/rules-engine";

interface Props {
  character: Character;
  actor?: Combatant;
  showTransform: boolean;
  actionAvailable: boolean;
  bonusAvailable: boolean;
  onTransform: (form: WildShapeForm) => void;
  onRevert: () => void;
}

export default function WildShapeControls({ character, actor, showTransform, actionAvailable, bonusAvailable, onTransform, onRevert }: Props) {
  const [choice, setChoice] = useState<WildShapeForm>("wolf");
  const forms = wildShapeForms(character.level);
  const form = forms.includes(choice) ? choice : forms[0];
  const uses = wildShapeRemaining(character);
  const active = wildShapeStats(actor);
  return (
    <div className="combat-action-detail">
      {active && actor && <p className="small">{active.name} form: {actor.hp}/{actor.maxHp} HP · AC {actor.ac}</p>}
      {showTransform && (
        <>
          <label className="field">
            <span>Wild Shape form</span>
            <select value={form} disabled={!actionAvailable || !uses}
              onChange={(event) => setChoice(WildShapeFormSchema.parse(event.target.value))}>
              {forms.map((key) => <option key={key} value={key}>{BESTIARY[key].name} · {BESTIARY[key].hp} HP · AC {BESTIARY[key].ac}</option>)}
            </select>
          </label>
          {form && <p className="small">Choose a beast you have seen. {BESTIARY[form].name}: {BESTIARY[form].damage} {BESTIARY[form].damageType} damage.</p>}
          <button type="button" className="ghost-button" disabled={!actionAvailable || !uses || !form}
            onClick={() => form && onTransform(form)}>
            Wild Shape (action · {uses === Infinity ? "unlimited" : `${uses}/2 uses`})
          </button>
        </>
      )}
      {active && (
        <button type="button" className="ghost-button" disabled={!bonusAvailable} onClick={onRevert}>
          Revert from Wild Shape (bonus action)
        </button>
      )}
    </div>
  );
}
