import type { Equipment, GearKey } from "./equipment";
import type { ClassName } from "./index";

type Weapon = NonNullable<Equipment["weapon"]>;
export interface StartingLoadout {
  id: string;
  label: string;
  weapon: Weapon;
  smallWeapon?: Weapon;
  offhand?: Weapon;
  shield?: "shield";
  twoHandedGrip?: true;
  gear?: GearKey[];
}

const guard = { id: "guard", label: "Longsword and shield", weapon: "longsword", shield: "shield" } as const;
const heavy = { id: "greatsword", label: "Two-handed sword", weapon: "greatsword", smallWeapon: "longsword", twoHandedGrip: true } as const;
const swords = { id: "twin-swords", label: "Two shortswords", weapon: "shortsword", offhand: "shortsword" } as const;
const staff = { id: "staff", label: "Two-handed quarterstaff", weapon: "quarterstaff", twoHandedGrip: true } as const;
const crossbow = { id: "crossbow", label: "Light crossbow and 20 bolts", weapon: "crossbow_light" } as const;
const knives = { id: "knives", label: "Two daggers", weapon: "dagger", offhand: "dagger" } as const;

// Clients submit only a class-scoped id. The server builds the actual gear.
export const STARTING_LOADOUTS: Record<ClassName, StartingLoadout[]> = {
  barbarian: [heavy, { id: "axes", label: "Two handaxes", weapon: "handaxe", offhand: "handaxe", gear: ["javelin"] }],
  bard: [{ id: "shortbow", label: "Shortbow and 20 arrows", weapon: "shortbow" }],
  cleric: [{ id: "guard", label: "Mace and shield", weapon: "mace", shield: "shield" },
    { ...crossbow, gear: ["mace", "shield"] }],
  druid: [{ id: "guard", label: "Scimitar and shield", weapon: "scimitar", shield: "shield", gear: [] }, staff],
  fighter: [guard, { ...heavy, gear: ["handaxe"] }, { ...swords, gear: ["handaxe"] },
    { id: "archer", label: "Bow and 20 arrows", weapon: "longbow", smallWeapon: "shortbow", gear: ["shortsword", "shield"] },
    { ...crossbow, gear: ["longsword", "shield"] }],
  monk: [staff, { id: "darts", label: "10 throwing darts", weapon: "dart", gear: ["shortsword"] }],
  paladin: [guard, { ...heavy, gear: ["javelin"] }, { ...swords, gear: ["javelin"] }],
  ranger: [swords],
  rogue: [knives, { id: "shortbow", label: "Shortbow and 20 arrows", weapon: "shortbow", gear: ["shortsword", "dagger"] },
    { id: "rapier", label: "Rapier", weapon: "rapier" }],
  sorcerer: [knives, { ...crossbow, gear: ["dagger"] }],
  warlock: [staff, knives, crossbow],
  wizard: [staff, { id: "dagger", label: "Dagger", weapon: "dagger", gear: [] }],
};
