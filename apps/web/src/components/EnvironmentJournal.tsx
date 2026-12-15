import type { CampaignPlayView, CampaignProgressCommand, ExplorationSpellEffect, WeatherStage } from "@dnd/shared";

const describeWeather = (weather: WeatherStage) =>
  `Precipitation ${weather.precipitation}, temperature ${weather.temperature}, wind ${weather.wind}${weather.windDirection ? ` (${weather.windDirection})` : ""}`;

export default function EnvironmentJournal({ effect, progress, now, disabled, onUpdate }: {
  effect: ExplorationSpellEffect;
  progress: CampaignPlayView["progress"];
  now: number;
  disabled: boolean;
  onUpdate?: (command: CampaignProgressCommand) => Promise<boolean>;
}) {
  const details = effect.environment;
  const { revision } = progress;
  if (effect.spell === "create_food_and_water") return <p className="small">Created 45 lb of food and 30 gallons of water. The remaining time applies to the food.</p>;
  switch (details?.spell) {
    case "plant_growth": return <p className="small">{details.mode === "enrich" ? "Double plant yields within half a mile."
      : `Overgrowth within 100 ft; movement costs four times normal.${details.exclusions?.length ? ` Excluded: ${details.exclusions.join(", ")}.` : ""}`}</p>;
    case "speak_with_plants": return <p className="small">Plant terrain: {details.terrain}. Nearby plants can describe events from the past day.</p>;
    case "control_water": return <p className="small">{details.cubeFeet}-foot cube · {details.water.mode}
      {"riseFeet" in details.water && ` · ${details.water.riseFeet} ft rise`}
      {"direction" in details.water && ` · Towards ${details.water.direction}`}</p>;
    case "control_weather": {
      const delay = (effect.weatherReadyMinute ?? 0) - now;
      return <p className="small">{describeWeather(delay > 0 ? details.current : details.desired)}
        {delay > 0 && ` → ${describeWeather(details.desired)} in ${delay} min`}</p>;
    }
    case "move_earth": return <ul>{effect.earthworks?.map(({ location, work, readyMinute }) => <li key={readyMinute}>
      {location}: {work.shape} ({work.shiftFeet} ft) · {readyMinute <= now ? "Complete" : `${readyMinute - now} min until complete`}
    </li>)}</ul>;
    case "mirage_arcane": return <p className="small">{details.sideMiles} mile(s) per side · {details.terrain}</p>;
    case "magnificent_mansion": return <>
      <p className="small">{effect.mansionClosed ? "Portal closed and invisible" : "Portal open"} · {details.cubes} cubes · {details.design}
        {details.guests?.length ? ` · Guests: ${details.guests.join(", ")}` : ""}</p>
      {onUpdate && <form className="journal-controls" onSubmit={(event) => {
        event.preventDefault();
        void onUpdate({ kind: "toggle-mansion", revision, effectId: effect.id, open: Boolean(effect.mansionClosed), withinThirtyFeet: true });
      }}>
        <label><input type="checkbox" required disabled={disabled} /> The caster is within 30 feet.</label>
        <button type="submit" className="ghost-button" disabled={disabled}>{effect.mansionClosed ? "Open portal" : "Close portal"}</button>
      </form>}
    </>;
    case "demiplane": {
      const room = progress.demiplanes?.find(({ id }) => id === effect.demiplaneId);
      if (!room) return null;
      return <>
        <p className="small">{room.name} · {room.material} · 30-foot cube</p>
        {onUpdate && <form className="journal-controls" key={room.contents} onSubmit={(event) => {
          event.preventDefault();
          const contents = String(new FormData(event.currentTarget).get("contents") ?? "");
          void onUpdate({ kind: "record-demiplane-contents", revision, effectId: effect.id, contents, sceneConfirmed: true });
        }}>
          <label className="field"><span>Creatures and objects left inside</span>
            <textarea name="contents" defaultValue={room.contents} maxLength={1000} disabled={disabled} /></label>
          <button className="ghost-button" type="submit" disabled={disabled}>Save room contents</button>
        </form>}
      </>;
    }
    case "guards_and_wards": return <p className="small">{details.floorSquareFeet} sq ft · {details.heightFeet} ft high
      {details.hiddenDoors?.length ? ` · Concealed doors: ${details.hiddenDoors.join(", ")}` : ""}
      {details.extra && ` · ${details.extra.type}: ${details.extra.details}`}
      {details.exemptions?.length ? ` · Exempt: ${details.exemptions.join(", ")}` : ""}
      {details.password && ` · Password: ${details.password}`}
      {effect.dispelledWardParts?.length ? ` · Dispelled: ${effect.dispelledWardParts.join(", ")}` : ""}
    </p>;
    default: return null;
  }
}
