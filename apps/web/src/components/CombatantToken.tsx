import { createContext, useContext } from "react";
import { combatantReadiness, type Character, type Combatant } from "@dnd/shared";
import { BESTIARY, combatConditions, partySide, type Monster } from "@dnd/rules-engine";

export type HeroArt = Pick<Character, "id" | "name" | "ancestry" | "className"> & {
  profile?: Pick<NonNullable<Character["profile"]>, "portrait">;
};
export const PortraitParty = createContext<readonly HeroArt[]>([]);
// Use only the visible name, even when the host knows a disguised creature's kind.
const silhouettes = new Map((Object.values(BESTIARY) as Monster[]).map(m =>
  [m.name.toLowerCase(), m.creatureType ?? (m.size === "Large" ? "giant" : "humanoid")]));

export default function CombatantToken({ combatant }: { combatant: Combatant }) {
  const hero = useContext(PortraitParty).find(c => c.id === combatant.id);
  const conditions = combatConditions(combatant);
  return <Portrait name={combatant.name} enemy={!partySide(combatant)} hero={hero}
    condition={conditions.join(", ")} health={combatantReadiness(combatant)} />;
}

export function Portrait({ name, enemy = false, npc = false, hero, condition, health }: {
  name: string; enemy?: boolean; npc?: boolean; condition?: string; health?: string;
  hero?: Pick<HeroArt, "ancestry" | "className" | "profile">;
}) {
  const party = useContext(PortraitParty);
  hero ??= !enemy && !npc ? party.find(c => c.name === name) : undefined;
  const seed = Array.from(name.toLowerCase()).reduce((n, c) => (31 * n + c.charCodeAt(0)) >>> 0, 0);
  const style = hero?.profile?.portrait ?? (hero
    ? ["wizard", "sorcerer", "warlock"].includes(hero.className) ? "hat"
      : ["fighter", "paladin", "barbarian"].includes(hero.className) ? "helm"
      : ["bard", "cleric", "druid"].includes(hero.className) ? "crown" : "hood"
    : !npc && seed % 3 === 0 ? "helm" : "hood");
  const family = enemy ? silhouettes.get(name.toLowerCase().replace(/\s+#?\d+$/, "")) : undefined;
  const beast = family === "beast";
  const skull = family === "undead";
  const wyrm = family === "dragon";
  const wild = family === "plant" || family === "ooze" || family === "elemental";
  const brute = family === "giant" || family === "monstrosity";
  const metal = enemy ? ["#df997f", "#fdc188", "#f59c90", "#e695af"][seed % 4] : ["#e3bd77", "#a6d4ce", "#cab4e7", "#e6ae8e"][seed % 4];
  const hood = ["#354b60", "#493858", "#305850", "#773646"][(seed >> 3) & 3];
  return <svg viewBox="0 0 64 64" aria-hidden="true" data-enemy={enemy || undefined} data-style={style} className="portrait combatant-token">
    {condition && <title>{condition}</title>}
    <circle cx="32" cy="32" r="30" fill="#191724" stroke={metal} strokeWidth="2"/>
    <circle cx="32" cy="32" r="26" fill={enemy ? "#5c2127" : hood} stroke={metal} strokeDasharray="1 3"/>
    <path fill="#171724" stroke={metal} d="M10 49q3-8 14-10h16q11 2 14 10Q33 70 10 49Z"/>
    <path fill={enemy ? "#88604d" : ["#d49a72","#ad7354","#91583d","#efbb94"][(seed >> 5) & 3]}
      d="M18 20h28l-3 18-11 10-11-10Z"/>
    {enemy && !skull && !beast && !wild && <path fill={metal} d="M23 23Q9 20 9 8q-4 19 13 24m19-9Q55 20 55 8q4 19-13 24"/>}
    {wild ? <path fill="#416351" stroke={metal} strokeWidth="2" d="M13 40Q7 23 26 22L17 7l14 11L48 6l-9 16q21 3 11 20l-18 6Z"/>
      : brute ? <path fill="#8c5442" stroke={metal} strokeWidth="2" d="M12 26Q32 -4 52 26l-4 21H16Zm6 15 2-9 5 9m14 0 5-9 2 9"/>
      : beast || wyrm ? <path fill={wyrm ? "#813a36" : "#756557"} stroke={metal} strokeWidth="2"
      d="M13 9l14 10h10L51 9l-4 18 4 10-11-3-4 12h-8l-4-12-11 3 4-10Z"/>
      : skull ? <path fill="#d6c5aa" fillRule="evenodd" d="M17 31Q14 11 32 11T47 31l-8 6-1 8H26l-1-8ZM21 26l9 2-4 6-5-2Zm22 0-9 2 4 6 5-2Z"/>
      : enemy || style === "helm"
      ? <path fill="#393542" stroke={metal} strokeWidth="1.6"
          d="M15 28Q15 11 32 8q17 3 17 20l-4 14-8 3 2-11 6-5-11 3-2 9-2-9-11-3 6 5 2 11-8-3Z"/>
      : style === "hat" ? <path fill={hood} stroke={metal} strokeWidth="2" d="m9 29 10-7L30 5l15 4-8 3 8 10 10 7-23-4Z"/>
      : style === "crown" ? <path fill={metal} d="M17 12l10 7 5-11 5 11 10-7-3 13H20Z"/>
      : <path fill={hood} stroke={metal} strokeWidth="1.6"
          d="M32 7Q15 10 14 32l-4 12 15 9-6-23 13-12 13 12-6 23 15-9-4-12Q49 10 32 7Z"/>}
    {/elf|elven/i.test(hero?.ancestry ?? "") && <path fill={metal} d="M20 30 7 22l12 16m25-8 13-8-12 16"/>}
    {/dwarf/i.test(hero?.ancestry ?? "") && <path fill="#b97649" d="M19 34l13 7 13-7-4 13-9 7-9-7Z"/>}
    {/tiefling|dragonborn/i.test(hero?.ancestry ?? "") && <path fill={metal} d="M22 22Q10 18 15 3q-12 18 7 24m20-5Q54 18 49 3q12 18-7 24"/>}
    {/orc/i.test(hero?.ancestry ?? "") && <path fill="#fce6bc" d="M24 42v-9l5 9m11 0v-9l-5 9"/>}
    {wyrm && <path fill={metal} d="M18 28 5 19l7 15-4 6 15-4m23-8 13-9-7 15 4 6-15-4"/>}
    <path stroke={enemy ? "#fff3a4" : "#25171d"} strokeWidth="2" d="m23 30 5 1m8 0 5-1m-12 8h6"/>
    <path fill={metal} d="m32 8 3 6-3 6-3-6ZM16 46l16 7 16-7-16 12Z"/>
    <path fill="#fff3cc" d="m32 48 3 4-3 4-3-4Z"/>
    {health && <circle cx="32" cy="32" r="30" fill="none" strokeWidth="3" pathLength="100"
      transform="rotate(-90 32 32)" stroke={health === "Unhurt" ? "#8acce0" : "#ffa678"}
      strokeDasharray={`${health === "Unhurt" ? 100 : health === "Wounded" ? 55 : health === "Badly wounded" ? 22 : 0} 100`}/>}
    {condition && <g><circle cx="52" cy="49" r="10" fill={/poison/i.test(condition) ? "#37622f" : "#872338"} stroke={metal}/>
      <path stroke="white" strokeWidth="3" d={/unconscious/i.test(condition) ? "M48 45h8l-8 8h8" : "M52 43v7m0 2v3"}/></g>}
  </svg>;
}
