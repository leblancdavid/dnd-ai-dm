import { isExplorationSpellActive, EnvironmentSpellSchema, type CampaignProgress, type EnvironmentAction,
  type EnvironmentSpell, type ExplorationSpellEffect, type WeatherStage } from "@dnd/shared";
import { rollDie, type Rng } from "@dnd/rules-engine";

const options = new Set<string>(EnvironmentSpellSchema.options.map(({ shape }) => shape.spell.value));
const sameName = (left: string, right: string) => left.toLowerCase() === right.toLowerCase();
const unique = (names: string[] = []) => new Set(names.map((name) => name.toLowerCase())).size === names.length;
const dayMinutes = 1440;

function weatherError(current: WeatherStage, desired: WeatherStage) {
  const differences = [desired.precipitation - current.precipitation, desired.temperature - current.temperature, desired.wind - current.wind];
  if (differences.some((difference) => Math.abs(difference) > 1)) return "Change each weather stage by at most one step.";
  if (!differences.some(Boolean) && desired.windDirection === current.windDirection) return "Choose a change in weather or wind direction.";
}

function waterError(water: Extract<EnvironmentSpell, { spell: "control_water" }>["water"], cubeFeet: number) {
  if (water.mode === "whirlpool" && (water.squareFeetPerSide > cubeFeet || water.depthFeet > cubeFeet)) {
    return "The whirlpool needs at least 50 feet of width and 25 feet of depth inside the chosen cube.";
  }
}

export function environmentError(spell: string, details?: EnvironmentSpell) {
  if (options.has(spell) !== Boolean(details) || (details && details.spell !== spell)) return "Provide matching environment spell options.";
  if (details?.spell === "control_water") return waterError(details.water, details.cubeFeet);
  if (details?.spell === "control_weather") return weatherError(details.current, {
    ...details.desired, windDirection: details.desired.windDirection ?? details.current.windDirection,
  });
  if (details?.spell === "move_earth" && details.work.shiftFeet > details.work.sideFeet / 2) return "Earth can move at most half the patch's largest dimension.";
  if (details?.spell === "plant_growth" && details.exclusions?.length && details.mode !== "overgrow") return "Exclusions apply only to overgrowth.";
  if (details?.spell === "magnificent_mansion" && !unique(details.guests)) return "List each guest once.";
  if (details?.spell === "guards_and_wards" && (!unique(details.exemptions) || !unique(details.hiddenDoors))) return "List each exemption and concealed door once.";
}

export function environmentCastingMinutes(details?: EnvironmentSpell) {
  return details?.spell === "plant_growth" && details.mode === "enrich" ? 480 : undefined;
}

export function environmentDuration(details?: EnvironmentSpell) {
  return details?.spell === "plant_growth" && details.mode === "enrich" ? 365 * dayMinutes : undefined;
}

export function keepsPhysicalResult(spell: string) {
  return spell === "plant_growth" || spell === "create_food_and_water";
}

function sameStronghold(left: { areaId: string | null; target: string }, right: typeof left) {
  return left.areaId === right.areaId && sameName(left.target, right.target);
}

type EnvironmentCast = {
  progress?: Pick<CampaignProgress, "demiplanes" | "strongholdRenewals">;
  effect?: Pick<ExplorationSpellEffect, "environment" | "weatherReadyMinute" | "earthworks" | "demiplaneId">;
  indefinite?: boolean;
  replaces?: (effect: ExplorationSpellEffect) => boolean;
  summary?: string;
};

function fail(error: string) { return { ok: false as const, error }; }

export function prepareEnvironment(current: CampaignProgress, spell: string, details: EnvironmentSpell | undefined,
  casterId: string, target: string, now: number, newId: () => string, rng?: Rng,
): { ok: true; setup: EnvironmentCast } | { ok: false; error: string } {
  const error = environmentError(spell, details);
  if (error) return fail(error);
  const setup: EnvironmentCast = { effect: details && { environment: details } };
  switch (details?.spell) {
    case "plant_growth":
      setup.indefinite = details.mode === "overgrow";
      setup.summary = setup.indefinite ? "Ordinary plants overgrow within 100 feet of the center." : "The land yields twice as much for one year.";
      setup.replaces = (entry) => entry.environment?.spell === "plant_growth" && entry.environment.mode === details.mode &&
        sameStronghold(entry, { areaId: current.currentAreaId, target });
      break;
    case "control_weather": {
      const weatherReadyMinute = now + rollDie(4, rng) * 10;
      if (!Number.isSafeInteger(weatherReadyMinute)) return fail("Campaign time limit reached.");
      setup.effect = { environment: { ...details, desired: {
        ...details.desired, windDirection: details.desired.windDirection ?? details.current.windDirection,
      } }, weatherReadyMinute };
      setup.summary = `The new conditions arrive in ${weatherReadyMinute - now} minutes.`;
      break;
    }
    case "move_earth":
      setup.effect = { ...setup.effect, earthworks: [{ location: target, work: details.work, readyMinute: now + 10 }] };
      setup.summary = "The first patch takes ten minutes to reshape.";
      break;
    case "demiplane": {
      const rooms = current.demiplanes ?? [];
      const { room } = details;
      if (room.mode === "create") {
        if (rooms.some(({ name }) => sameName(name, room.name))) return fail("Use a different name for this demiplane.");
        if (rooms.length >= 100) return fail("The journal has reached its demiplane limit.");
        const id = newId();
        setup.progress = { demiplanes: [...rooms, { id, creatorId: casterId, name: room.name, material: room.material, contents: "" }] };
        setup.effect = { ...setup.effect, demiplaneId: id };
        setup.summary = `The door opens to ${room.name}, a new room of ${room.material}.`;
      } else {
        const known = rooms.find(({ id }) => id === room.roomId);
        if (!known || (known.creatorId !== casterId && !room.knowsNatureAndContents)) return fail("Choose your own demiplane or confirm you know its nature and contents.");
        setup.effect = { ...setup.effect, demiplaneId: known.id };
        setup.summary = `The door reopens to ${known.name}.`;
      }
      break;
    }
    case "guards_and_wards": {
      const site = { areaId: current.currentAreaId, target };
      const day = Math.floor(now / dayMinutes);
      const streaks = (current.strongholdRenewals ?? []).filter(({ lastDay, forbiddance }) => forbiddance || lastDay >= day - 1);
      const previous = streaks.find((entry) => !entry.forbiddance && entry.casterId === casterId && sameStronghold(entry, site));
      const replaces = (entry: ExplorationSpellEffect) => entry.spell === details.spell && sameStronghold(entry, site);
      const alreadyPermanent = current.explorationSpells?.some((entry) => entry.expiresMinute === null && replaces(entry));
      const days = alreadyPermanent ? 365 : (previous?.days ?? 0) + Number(previous?.lastDay !== day);
      const remaining = streaks.filter((entry) => entry !== previous);
      if (days < 365) remaining.push({ ...site, casterId, lastDay: day, days });
      if (remaining.length > 100) return fail("The journal has reached its stronghold renewal limit.");
      setup.progress = { strongholdRenewals: remaining };
      setup.indefinite = days === 365;
      setup.replaces = replaces;
      setup.summary = setup.indefinite ? "The stronghold's ward is permanent." : `Stronghold ward: day ${days} of 365.`;
      break;
    }
    default:
      if (spell === "create_food_and_water") setup.summary = "Creates 45 lb of food that spoils after a day, and 30 gallons of clean water that does not spoil.";
  }
  return { ok: true, setup };
}

export function resolveEnvironmentAction(current: CampaignProgress, action: EnvironmentAction,
  options: { casterId?: string; wardCasterName?: string; rng?: Rng; host?: boolean } = {},
) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  const effects = current.explorationSpells ?? [];
  const effect = effects.find((entry) => entry.id === action.effectId && isExplorationSpellActive(entry, now) &&
    (entry.areaId === null || entry.areaId === current.currentAreaId));
  const details = effect?.environment;
  if (!effect || !details) return fail("Choose an active environmental spell in this area.");
  const controls = options.host || options.casterId === effect.casterId;
  const update = (log: string, replacement: ExplorationSpellEffect, demiplanes = current.demiplanes) => ({
    ok: true as const, log, progress: { ...current, revision: current.revision + 1, demiplanes,
      explorationSpells: effects.map((entry) => entry.id === effect.id ? replacement : entry) },
  });
  switch (action.kind) {
    case "change-water": {
      if (details.spell !== "control_water" || !controls) return fail("Only the caster can change Control Water.");
      const error = waterError(action.water, details.cubeFeet);
      return error ? fail(error) : update(`**Control Water.** The effect changes to ${action.water.mode}.`,
        { ...effect, environment: { ...details, water: action.water } });
    }
    case "check-water-wave": {
      if (details.spell !== "control_water" || details.water.mode !== "wave" || !unique(action.vehicles)) return fail("Confirm distinct vehicles struck by an active wave.");
      const vehicles = action.vehicles.map((name) => {
        const roll = rollDie(100, options.rng);
        return { name, roll, capsized: roll <= 25 };
      });
      return { ok: true as const, log: "Control Water wave resolved.", detail: { vehicles }, progress: current };
    }
    case "change-weather": {
      if (details.spell !== "control_weather" || !controls || effect.weatherReadyMinute === undefined) return fail("Only the caster can adjust Control Weather.");
      if (effect.weatherReadyMinute > now) return fail("Wait until the previous weather change takes effect.");
      const desired = { ...action.desired, windDirection: action.desired.windDirection ?? details.desired.windDirection };
      const error = weatherError(details.desired, desired);
      if (error) return fail(error);
      const weatherReadyMinute = now + rollDie(4, options.rng) * 10;
      if (!Number.isSafeInteger(weatherReadyMinute) || (effect.expiresMinute !== null && weatherReadyMinute >= effect.expiresMinute)) {
        return fail("The spell will expire before the weather can change.");
      }
      return update(`**Control Weather.** The next change takes ${weatherReadyMinute - now} minutes.`, {
        ...effect, environment: { ...details, current: details.desired, desired }, weatherReadyMinute,
      });
    }
    case "lose-weather-sky":
      if (details.spell !== "control_weather") return fail("Choose an active Control Weather.");
      return { ok: true as const, log: "**Control Weather ends.** The weather gradually returns to normal.",
        progress: { ...current, revision: current.revision + 1, explorationSpells: effects.filter(({ id }) => id !== effect.id) } };
    case "shape-more-earth": {
      const work = effect.earthworks;
      if (details.spell !== "move_earth" || !controls || !work || work.at(-1)!.readyMinute > now) return fail("Wait for the caster's current earthwork to finish.");
      if (action.work.shiftFeet > action.work.sideFeet / 2) return fail("Earth can move at most half the patch's largest dimension.");
      if (work.length >= 12 || (effect.expiresMinute !== null && now + 10 > effect.expiresMinute)) return fail("There is not enough time for another section.");
      return update(`**Move Earth.** Work begins at ${action.location}.`, {
        ...effect, earthworks: [...work, { location: action.location, work: action.work, readyMinute: now + 10 }],
      });
    }
    case "toggle-mansion":
      if (details.spell !== "magnificent_mansion" || !controls || action.open === !effect.mansionClosed) return fail("Choose a mansion portal the caster can change within 30 feet.");
      return update(`**Magnificent Mansion.** The portal ${action.open ? "opens" : "closes"}.`, { ...effect, mansionClosed: action.open ? undefined : true });
    case "record-demiplane-contents": {
      const rooms = current.demiplanes;
      if (details.spell !== "demiplane" || !rooms?.some(({ id }) => id === effect.demiplaneId)) return fail("Choose an open door to the demiplane.");
      return update("**Demiplane.** The chamber's contents change.", effect, rooms.map((room) =>
        room.id === effect.demiplaneId ? { ...room, contents: action.contents } : room));
    }
    case "check-ward-junction": {
      if (details.spell !== "guards_and_wards" || effect.dispelledWardParts?.includes("corridors")) return fail("Choose an active warded junction.");
      const exempt = Boolean((options.wardCasterName && sameName(action.creature, options.wardCasterName)) ||
        details.exemptions?.some((name) => sameName(name, action.creature)) ||
        (details.password && action.passwordSpoken && sameName(details.password, action.passwordSpoken)));
      const roll = exempt ? undefined : rollDie(100, options.rng);
      return { ok: true as const, log: "Warded corridor resolved.", detail: { exempt, roll, misled: (roll ?? 100) <= 50 }, progress: current };
    }
  }
}

export function validEnvironmentEffect(effect: ExplorationSpellEffect, progress: CampaignProgress, now: number) {
  const { environment, expiresMinute, weatherReadyMinute, earthworks, mansionClosed, demiplaneId, dispelledWardParts } = effect;
  if (environmentError(effect.spell, environment) ||
    (weatherReadyMinute !== undefined) !== (environment?.spell === "control_weather") ||
    (earthworks !== undefined) !== (environment?.spell === "move_earth") ||
    (demiplaneId !== undefined) !== (environment?.spell === "demiplane") ||
    (mansionClosed && environment?.spell !== "magnificent_mansion") ||
    (dispelledWardParts && (environment?.spell !== "guards_and_wards" || !unique(dispelledWardParts) ||
      (dispelledWardParts.includes("extra effect") && !environment.extra)))) return false;
  if (weatherReadyMinute !== undefined && (expiresMinute === null || weatherReadyMinute >= expiresMinute || weatherReadyMinute - now > 40)) return false;
  if (earthworks && (expiresMinute === null || earthworks.some(({ work, readyMinute }, index) =>
    work.shiftFeet > work.sideFeet / 2 || readyMinute > expiresMinute || readyMinute - now > 10 ||
    (index > 0 && readyMinute - earthworks[index - 1].readyMinute < 10)))) return false;
  return !demiplaneId || Boolean(progress.demiplanes?.some(({ id }) => id === demiplaneId));
}
