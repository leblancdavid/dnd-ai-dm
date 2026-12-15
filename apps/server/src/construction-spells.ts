import {
  ConstructionSpellSchema, isExplorationSpellActive, type CampaignProgress, type ConstructionSpell,
  type ExplorationSpellEffect, type CampaignProgressCommand,
} from "@dnd/shared";
import { SPELLS, type Spell } from "@dnd/rules-engine";

const constructionSpells = new Set<string>(ConstructionSpellSchema.options.map((option) => option.shape.spell.value));
const materialMinutes = {
  "plant matter": 1440,
  "stone or crystal": 720,
  "precious metal": 60,
  gems: 10,
  "adamantine or mithral": 1,
} as const;

export function constructionError(spell: Spell, details: ConstructionSpell | undefined, slotLevel = spell.level): string | undefined {
  if (constructionSpells.has(spell.key) && details?.spell !== spell.key) return `Specify the details for ${spell.name}.`;
  if (!details) return;
  if (details.spell !== spell.key) return `Those construction options do not belong to ${spell.name}.`;
  const upcast = slotLevel - spell.level;
  if (details.spell === "creation") {
    const maxFeet = 5 * (1 + upcast);
    if (details.cubeFeet > maxFeet) return `This slot can create an object that fits within a ${maxFeet}-foot cube.`;
    if (new Set(details.materials).size !== details.materials.length) return "List each material once.";
  } else if (details.spell === "private_sanctum") {
    const maxFeet = 100 * (1 + upcast);
    if (details.cubeFeet > maxFeet) return `This slot can protect a cube no larger than ${maxFeet} feet on a side.`;
    if (new Set(details.protections).size !== details.protections.length) return "Choose each protection once.";
  } else if (details.spell === "fabricate" && details.mineral && details.cubes !== 1) {
    return "An object made of metal, stone, or other minerals must fit one 5-foot cube.";
  } else if (details.spell === "magic_circle" && new Set(details.creatureTypes).size !== details.creatureTypes.length) {
    return "Choose each creature type once.";
  } else if (details.spell === "arcane_lock" && details.authorized &&
    new Set(details.authorized.map((name) => name.toLowerCase())).size !== details.authorized.length) {
    return "List each authorized creature once.";
  }
}

export function creationDuration(details: ConstructionSpell | undefined): number | undefined {
  return details?.spell === "creation" ? Math.min(...details.materials.map((material) => materialMinutes[material])) : undefined;
}

type SanctumRenewal = NonNullable<CampaignProgress["sanctumRenewals"]>[number];

export function sameSanctum(
  entry: Pick<SanctumRenewal, "areaId" | "target" | "cubeFeet" | "protections">,
  ward: Pick<SanctumRenewal, "areaId" | "target" | "cubeFeet" | "protections">,
): boolean {
  return entry.areaId === ward.areaId && entry.target.toLowerCase() === ward.target.toLowerCase() && entry.cubeFeet === ward.cubeFeet &&
    entry.protections.length === ward.protections.length && entry.protections.every((protection) => ward.protections.includes(protection));
}

export function renewSanctum(current: CampaignProgress, casterId: string, target: string, completedMinute: number,
  details: Extract<ConstructionSpell, { spell: "private_sanctum" }>,
) {
  const day = Math.floor(completedMinute / 1440);
  const ward = { casterId, areaId: current.currentAreaId, target, cubeFeet: details.cubeFeet, protections: details.protections };
  const currentStreaks = (current.sanctumRenewals ?? []).filter(({ lastDay }) => lastDay >= day - 1);
  const previous = currentStreaks.find((entry) => entry.casterId === casterId && sameSanctum(entry, ward));
  const days = previous ? previous.days + Number(previous.lastDay !== day) : 1;
  const remaining = currentStreaks.filter((entry) => entry !== previous);
  if (days < 365) remaining.push({ ...ward, lastDay: day, days });
  return { days, renewals: remaining };
}

export function constructionSummary(target: string, details: ConstructionSpell | undefined): string | undefined {
  if (details?.spell === "fabricate") return `Shapes ${details.rawMaterials} into ${target}.`;
  if (details?.spell === "stone_shape") return `Reshapes ${target} into ${details.shape}.`;
  if (details?.spell === "passwall") {
    return `Opens a ${details.widthFeet} × ${details.heightFeet} × ${details.depthFeet} ft passage through ${target}.`;
  }
}

export function lockSuppression(effect: ExplorationSpellEffect, now: number, minutes: 1 | 10): ExplorationSpellEffect | undefined {
  const until = now + minutes;
  if (!Number.isSafeInteger(until)) return;
  return { ...effect, suppressedUntilMinute: Math.max(until, effect.suppressedUntilMinute ?? 0) };
}

export type SceneWardCommand = Extract<CampaignProgressCommand, { kind: "trigger-magic-mouth" | "speak-arcane-lock-password" }>;

export function activateSceneWard(current: CampaignProgress, command: SceneWardCommand) {
  const now = current.elapsedMinutes + (current.activityMinutes ?? 0);
  const effect = current.explorationSpells?.find((entry) => entry.id === command.effectId && isExplorationSpellActive(entry, now));
  const details = effect?.construction;
  if (!effect || !details || effect.spell !== details.spell) return { ok: false as const, error: "Choose an active ward in the journal." };
  let replacement: ExplorationSpellEffect | undefined;
  let log: string;
  if (command.kind === "trigger-magic-mouth") {
    if (details.spell !== "magic_mouth" || !command.triggerConfirmed) return { ok: false as const, error: "Confirm the Magic Mouth's recorded trigger." };
    replacement = details.repeat ? effect : undefined;
    log = `**Magic Mouth.** ${effect.target} speaks: “${details.message}”${details.repeat ? "" : " The spell ends."}`;
  } else {
    if (details.spell !== "arcane_lock" || !command.withinFiveFeet || !details.password ||
      details.password.toLowerCase() !== command.spokenPassword.trim().toLowerCase() ||
      (effect.areaId !== null && effect.areaId !== current.currentAreaId)) {
      return { ok: false as const, error: "That password does not suppress an Arcane Lock in reach." };
    }
    replacement = lockSuppression(effect, now, 1);
    if (!replacement) return { ok: false as const, error: "Campaign time limit reached." };
    log = `**${SPELLS.arcane_lock.name}.** The lock on ${effect.target} is suppressed.`;
  }
  return { ok: true as const, log, progress: {
    ...current,
    revision: current.revision + 1,
    explorationSpells: current.explorationSpells?.flatMap((entry) => entry.id === effect.id ? (replacement ? [replacement] : []) : [entry]),
  } };
}
