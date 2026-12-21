import type { DamageType } from "@dnd/shared";
import type { Spell, characterWeapon } from "@dnd/rules-engine";

const paths = {
  leaf: "M4 21Q14 8 20 4M6 18Q0 7 21 3Q21 23 6 18ZM10 14l-1-4m4 1 4 1",
  acid: "M9 3h6m-5 0v6L4 19q-1 2 2 2h12q3 0 2-2L14 9V3M8 13h8m-5 4h.1m3 1h.1",
  bludgeoning: "M5 7l5-5 10 10-5 5zM10 12l-8 8 2 2 8-8M8 4l10 10",
  cold: "M12 2v20M3 7l18 10M3 17L21 7M9 4l3 3 3-3M9 20l3-3 3 3M3 10l4-1-1-4m12 14-1-4 4-1M6 19l1-4-4-1M21 10l-4-1 1-4",
  fire: "M11 2c1 6-7 7-7 13a8 7 0 0 0 16-1c0-4-2-6-3-7 0 3-2 4-2 4s1-5-4-9ZM9 21q-2-3 3-8 5 5 2 8",
  force: "M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10M8 5l8 5v5",
  lightning: "M14 2L4 14h7l-1 8 10-13h-7Z",
  necrotic: "M7 16a8 8 0 1 1 10 0v5H7ZM8 11h2m4 0h2m-6 7v3m4-3v3m-2-7v1",
  piercing: "M3 21L20 4M11 6l10-3-3 10-3-4ZM4 15l5-5m0 10 5-5",
  poison: "M7 3h10M9 3v5a7 7 0 1 0 6 0V3M9 13l6 5m-6 0 6-5",
  psychic: "M2 12q10-15 20 0-10 15-20 0ZM16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2",
  radiant: "M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2",
  slashing: "M7 14L17 4l5-2-2 5-10 10M4 11l9 9m-5-4-5 5m-1-2 3 3",
  thunder: "M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q6 7 0 14",
  bow: "M3 4q17 0 17 17L4 20ZM2 22L21 3m-5 0h5v5",
  shield: "M12 2l9 4-1 8q-1 5-8 8-7-3-8-8L3 6ZM12 6v12",
  heal: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z",
  magic: "M10 4l2 7 6 2-6 2-2 7-2-7-6-2 6-2ZM19 2v6m-3-3h6m-3 12v4m-2-2h4",
  target: "M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0ZM12 2v5m0 10v5M2 12h5m10 0h5M12 12h.1",
} satisfies Record<DamageType | "bow" | "shield" | "heal" | "magic" | "target" | "leaf", string>;

export type ActionSymbol = keyof typeof paths;

export function spellSymbol(spell: Spell): ActionSymbol {
  return spell.damageType ?? (spell.resolution === "heal" ? "heal" : spell.resolution === "ward" ? "shield" : "magic");
}

export function weaponSymbol(weapon: ReturnType<typeof characterWeapon>): ActionSymbol {
  return weapon.ammunition === "arrow" || weapon.ammunition === "crossbow-bolt" ? "bow" : weapon.damageType;
}

export default function ActionIcon({ kind }: { kind: ActionSymbol }) {
  return <svg aria-hidden="true" className="action-icon" data-icon={kind} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
    <path d={paths[kind]} />
  </svg>;
}
