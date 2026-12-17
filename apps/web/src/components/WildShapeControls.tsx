import { useState } from "react";
import { WildShapeFormSchema, type Character, type Combatant, type WildShapeForm } from "@dnd/shared";
import { BESTIARY, wildShapeForms, wildShapeRemaining, wildShapeStats } from "@dnd/rules-engine";

interface Props {
  character: Character;
  actor?: Combatant;
  exploration?: boolean;
  showTransform: boolean;
  actionAvailable: boolean;
  bonusAvailable: boolean;
  onTransform: (form: WildShapeForm) => void;
  onRevert: () => void;
}

export default function WildShapeControls({ character, actor, exploration, showTransform, actionAvailable, bonusAvailable, onTransform, onRevert }: Props) {
  const [choice, setChoice] = useState<WildShapeForm>("wolf");
  const forms = wildShapeForms(character.level);
  const form = forms.includes(choice) ? choice : forms[0];
  const selected = form ? wildShapeStats({ wildShape: { form } }) : undefined;
  const uses = wildShapeRemaining(character);
  const carried = exploration ? character.supplies?.carriedWildShape : undefined;
  const active = wildShapeStats(carried ? { wildShape: carried } : actor);
  const hp = carried?.hp ?? actor?.hp;
  return (
    <div className="combat-action-detail">
      {active && <p className="small">{active.name} form: {hp}/{active.hp} HP · AC {active.ac}</p>}
      {active?.relentless && <p className="small">
        Relentless: {character.supplies?.wildShapeRelentlessSpent ? "spent until a short or long rest"
          : `a finishing blow of ${active.relentless} damage or less leaves you at 1 HP once per rest`}
      </p>}
      {showTransform && (
        <>
          <label className="field">
            <span>Wild Shape form</span>
            <select value={form} disabled={!actionAvailable || !uses}
              onChange={(event) => setChoice(WildShapeFormSchema.parse(event.target.value))}>
              {forms.map((key) => <option key={key} value={key}>{BESTIARY[key].name} · {BESTIARY[key].hp} HP · AC {BESTIARY[key].ac}</option>)}
            </select>
          </label>
          {selected && <p className="small">Choose a beast you have seen. {selected.name}: {
            selected.harmless ? "no effective attack" : `${selected.damage} ${selected.damageType} damage`
          }. {selected.blurb}</p>}
          <button type="button" className="ghost-button" disabled={!actionAvailable || !uses || !form}
            onClick={() => form && onTransform(form)}>
            {exploration ? "Confirm sighting and transform" : "Wild Shape"} ({!exploration && "action · "}{uses === Infinity ? "unlimited" : `${uses}/2 uses`})
          </button>
        </>
      )}
      {active && !actor?.wildShape?.magic && (
        <button type="button" className="ghost-button" disabled={!bonusAvailable} onClick={onRevert}>
          Revert from Wild Shape{!exploration && " (bonus action)"}
        </button>
      )}
    </div>
  );
}
