import { useState } from "react";
import { characterSupplies, type Character, type CombatActionInput, type Combatant, type CombatState } from "@dnd/shared";
import {
  checkHelpers, combatConditions, combatTurn, nearbyTeammates, rescuePaths, spendCombatAction,
  teamworkChecks, transferableSupplies,
} from "@dnd/rules-engine";

export default function TeamworkControls({ combat, actor, hero, disabled, onAction }: {
  combat: CombatState; actor: Combatant; hero: Character; disabled: boolean;
  onAction: (action: CombatActionInput) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState("");
  const [item, setItem] = useState("");
  const turn = combatTurn(combat);
  const action = spendCombatAction(turn);
  const nearby = nearbyTeammates(combat, actor);
  const conscious = nearby.filter(c => c.hp > 0 && !combatConditions(c, combat).includes("unconscious"));
  const ally = conscious.find(c => c.id === selected) ?? (conscious.length === 1 ? conscious[0] : undefined);
  const items = actor.wildShape || ally?.wildShape ? [] : transferableSupplies(hero);
  const supply = items.find(i => i.key === item);
  if (combat.timeStop || !combat.combatants.some(c => c.kind === "pc" && c.id !== actor.id && !c.withdrawn)) return null;
  return <>
    {nearby.filter(c => !c.hp).map(patient => {
      const paths = rescuePaths(combat, actor, patient);
      return <fieldset key={patient.id} className="combat-action-fields" disabled={disabled}>
        <legend>Carry {patient.name} to safety</legend>
        <p className="small">{!combat.layout ? "Carrying requires an encounter map." : !paths.length
          ? "You need to share a zone and have a clear ground route."
          : "Move together at twice the movement cost. This does not stop death saves."}</p>
        {paths.map(path => <button key={path.zoneId} type="button" className="ghost-button" disabled={!!path.reason}
          onClick={() => onAction({ kind: "carry-ally", turnId: turn.id, targetId: patient.id,
            zoneId: path.zoneId, expectedMovementSpent: turn.movementSpent ?? 0 })}>
          Carry to {path.name} · {path.cost} ft{path.reason && ` · ${path.reason}`}
        </button>)}
      </fieldset>;
    })}
    <fieldset className="combat-action-fields" disabled={disabled}>
      <legend>Help a check or pass supplies</legend>
      {!conscious.length ? <p className="small">Move within 5 feet of a conscious teammate.</p> :
        <label className="field"><span>Teammate</span>
          <select value={ally?.id ?? ""} onChange={e => { setSelected(e.target.value); setItem(""); }}>
            <option value="">Choose a teammate</option>
            {conscious.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>}
      {ally && <>
        <p className="small">Spend your action to give {ally.name} advantage on the next matching check before your next turn.</p>
        {teamworkChecks(combat, actor, hero, ally).map(({ name, check }) => {
          const helped = checkHelpers(combat, ally, check).length > 0;
          return <button type="button" className="ghost-button" key={JSON.stringify(check)}
            disabled={!action.ok || helped || !!actor.checkHelp}
            onClick={() => onAction({ kind: "help-check", targetId: ally.id, turnId: turn.id, check })}>
            Help {ally.name}: {name}{helped && " · Already helped"}
          </button>;
        })}
        {items.length > 0 ? <>
          <label className="field"><span>Supply to hand over</span>
            <select value={supply?.key ?? ""} onChange={e => setItem(e.target.value)}>
              <option value="">Choose an item</option>
              {items.map(i => <option key={i.key} value={i.key}>{i.name} × {i.quantity}</option>)}
            </select>
          </label>
          <button type="button" className="ghost-button" disabled={!supply || (!!turn.objectInteractionUsed && !action.ok)}
            onClick={async () => {
              if (supply && await onAction({ kind: "pass-supply", targetId: ally.id, turnId: turn.id,
                item: supply.key, revision: characterSupplies(hero).revision })) setItem("");
            }}>
            Pass one to {ally.name} ({turn.objectInteractionUsed ? "action" : "object interaction"})
          </button>
          <p className="small">Moves the item into their pack without using it.</p>
        </> : <p className="small">No supplies available to pass.</p>}
      </>}
    </fieldset>
  </>;
}
