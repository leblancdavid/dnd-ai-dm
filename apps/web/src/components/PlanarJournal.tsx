import type { CampaignProgressCommand, Character, ExplorationSpellEffect } from "@dnd/shared";

export default function PlanarJournal({ effect, revision, characters, disabled, onUpdate }: {
  effect: ExplorationSpellEffect;
  revision: number;
  characters: Character[];
  disabled: boolean;
  onUpdate?: (command: CampaignProgressCommand) => Promise<boolean>;
}) {
  const { planar, chestState } = effect;
  if (effect.etherealHeroIds) return <p className="small">Travelers: {effect.etherealHeroIds
    .map((id) => characters.find((hero) => hero.id === id)?.name).filter(Boolean).join(", ")}</p>;
  switch (planar?.spell) {
    case "astral_projection": return <p className="small">Projected travelers: {effect.astralHeroIds
      ?.map((id) => characters.find((hero) => hero.id === id)?.name).filter(Boolean).join(", ")}</p>;
    case "magic_jar": return <p className="small">Container: {planar.container} · {effect.jarState?.host
      ? `Possessing ${effect.jarState.host}` : "Caster’s soul in the container"}</p>;
    case "contingency": return <p className="small">Holding {planar.companion.replaceAll("_", " ")} (level {planar.slotLevel}) · Trigger: {planar.trigger}</p>;
    case "scrying": return <p className="small">{planar.subject.kind === "location" ? "Fixed sensor" : "Sensor follows the creature"}</p>;
    case "dream": return <p className="small">Messenger: {planar.messenger} · {effect.dreamStatus === "nightmare" ? "Nightmare until waking"
      : effect.dreamStatus === "delivered" ? "Conversation in progress" : "Awaiting sleep"}</p>;
    case "sequester": return <p className="small">{planar.targetKind}{planar.releaseCondition && ` · Release: ${planar.releaseCondition}`}</p>;
    case "planar_binding": return <p className="small">{planar.creatureType} · {planar.orders}</p>;
    case "gate": return <p className="small">{planar.diameterFeet}-foot opening facing {planar.facing} · {planar.destination}, {planar.plane}</p>;
    case "instant_summons": return <p className="small">Sapphire: {planar.sapphire} · {planar.pounds} lb · {planar.lengthFeet} ft</p>;
    case "planar_ally": return planar.agreement && <p className="small">{planar.agreement.ally} · {planar.agreement.task} · Payment: {planar.agreement.payment}</p>;
    case "secret_chest": {
      if (!chestState) return null;
      return <>
        <p className="small">{chestState.onEthereal ? "On the Ethereal Plane" : "Recalled"} · Replica: {planar.replica}</p>
        <p className="small">{planar.contents.description || "Empty"} · {planar.contents.cubicFeet} cu ft</p>
        {onUpdate && <form className="journal-controls" onSubmit={(event) => {
          event.preventDefault();
          const input = new FormData(event.currentTarget);
          const operation = input.get("operation");
          if (operation !== "recall" && operation !== "send" && operation !== "end") return;
          void onUpdate({ kind: "operate-secret-chest", revision, effectId: effect.id, operation, sceneConfirmed: true });
        }}>
          <label className="field"><span>Chest action</span><select name="operation" disabled={disabled}>
            <option value={chestState.onEthereal ? "recall" : "send"}>{chestState.onEthereal ? "Recall the chest" : "Send the chest back"}</option>
            <option value="end">{chestState.onEthereal ? "End link and lose hidden chest" : "End the link"}</option>
          </select></label>
          <label><input type="checkbox" required disabled={disabled} /> The caster has the required chest or replica in reach.</label>
          <button type="submit" className="ghost-button" disabled={disabled}>Apply chest action</button>
        </form>}
      </>;
    }
    default: return null;
  }
}
