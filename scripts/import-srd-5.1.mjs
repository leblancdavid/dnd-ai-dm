// Refresh the offline reference. Run from any directory with Node 22+.
import { mkdir, writeFile } from "node:fs/promises";
import { writeSrdItemIndex } from "./write-srd-item-index.mjs";
import { writeCombatCatalog } from "./srd-combat-catalog.mjs";

const revision = "a6212beb4b278917c2cff41c2b04c4ef4f3e0d6f";
const source = `https://raw.githubusercontent.com/5e-bits/5e-database/${revision}/src/2014/en`;
async function download(dataset) {
  const response = await fetch(`${source}/5e-SRD-${dataset}.json`);
  if (!response.ok) throw new Error(`${dataset}: HTTP ${response.status}`);
  return response.json();
}
const report = process.argv.includes("--report-combat");
if (process.argv.includes("--combat-only")) {
  await writeCombatCatalog(await download("Monsters"), { report });
  process.exit(0);
}
const datasets = [
  "Spells", "Equipment", "Magic-Items", "Weapon-Properties", "Classes",
  "Features", "Subclasses", "Races", "Subraces", "Traits", "Backgrounds",
  "Rules", "Rule-Sections", "Monsters",
];
const [
  spells, equipment, magicItems, weaponProperties, classes, features,
  subclasses, races, subraces, traits, backgrounds, rules, ruleSections, monsters,
] = await Promise.all(datasets.map(download));

await writeCombatCatalog(monsters, { report });

const names = (refs) => refs.map(({ name }) => name).join(", ");
const damage = ({ damage_dice, damage_type }) => `${damage_dice} ${damage_type.name.toLowerCase()}`;
const formatRange = ({ normal, long }) => `${normal}${long ? `/${long}` : ""} ft.`;
const paragraph = (label, content) => `${label}: ${content}`;
const entry = (item, subtitle, facts, text, facets = {}) => ({
  id: item.index, name: item.name, subtitle, facts: facts.filter(Boolean), text, facets,
});

const spellEntries = spells.map((spell) => entry(
  spell,
  `${spell.level ? `Level ${spell.level}` : "Cantrip"} · ${spell.school.name}`,
  [
    spell.classes.length > 0 && paragraph("Classes", names(spell.classes)),
    paragraph("Casting time", `${spell.casting_time}${spell.ritual ? " (ritual)" : ""}`),
    paragraph("Range", spell.range),
    paragraph("Components", `${spell.components.join(", ")}${spell.material ? ` (${spell.material})` : ""}`),
    paragraph("Duration", `${spell.concentration && !/^concentration/i.test(spell.duration) ? "Concentration, " : ""}${spell.duration}`),
  ],
  [...spell.desc, ...(spell.higher_level ?? []).map((line) => paragraph("At higher levels", line))],
  {
    level: [String(spell.level)],
    school: [spell.school.name],
    caster: spell.classes.map(({ name }) => name),
    ritual: [spell.ritual ? "Ritual" : "Non-ritual"],
    concentration: [spell.concentration ? "Concentration" : "No concentration"],
  },
));

const displayKey = (key) => key.replaceAll("_", " ").replace(/^./, (first) => first.toUpperCase());
const challengeRating = (rating) => ({ 0.125: "1/8", 0.25: "1/4", 0.5: "1/2" })[rating] ?? String(rating);
const monsterSections = {
  special_abilities: "Traits",
  actions: "Actions",
  bonus_actions: "Bonus actions",
  reactions: "Reactions",
  legendary_actions: "Legendary actions",
};
const monsterEntries = monsters.map((monster) => {
  const rating = challengeRating(monster.challenge_rating);
  const type = displayKey(monster.type);
  return entry(monster, `${monster.size} ${type.toLowerCase()} · CR ${rating}`, [
    paragraph("Alignment", monster.alignment),
    paragraph("Armor class", monster.armor_class.map(({ value, type, spell, armor }) => {
      const source = spell?.name ?? (armor?.length ? names(armor) : type === "natural" ? "natural armor" : "");
      return `${value}${source ? ` (${source})` : ""}`;
    }).join(", ")),
    paragraph("Hit points", `${monster.hit_points} (${monster.hit_points_roll ?? monster.hit_dice})`),
    paragraph("Speed", Object.entries(monster.speed).map(([mode, value]) => `${displayKey(mode)} ${value}`).join(", ")),
    ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"]
      .map((ability) => `${ability.slice(0, 3).toUpperCase()} ${monster[ability]}`).join(" · "),
    ...monster.proficiencies.map(({ proficiency, value }) => paragraph(proficiency.name, value >= 0 ? `+${value}` : value)),
    ...[
      ["Damage vulnerabilities", monster.damage_vulnerabilities],
      ["Damage resistances", monster.damage_resistances],
      ["Damage immunities", monster.damage_immunities],
      ["Condition immunities", monster.condition_immunities.map(({ name }) => name)],
    ].map(([label, values]) => values.length > 0 && paragraph(label, values.join(", "))),
    paragraph("Senses", Object.entries(monster.senses).map(([sense, value]) => `${displayKey(sense)} ${value}`).join(", ")),
    paragraph("Languages", monster.languages || "—"),
    paragraph("Challenge", `${rating} (${monster.xp} XP)`),
  ], [
    ...(monster.desc ? [monster.desc] : []),
    ...Object.entries(monsterSections).flatMap(([key, heading]) => {
      const abilities = monster[key];
      return abilities?.length ? [`### ${heading}`, ...abilities.map(({ name, desc }) => `**${name}.** ${desc}`)] : [];
    }),
  ], { type: [type], size: [monster.size], rating: [rating] });
});

const equipmentEntries = equipment.map((item) => entry(
  item,
  item.category_range ?? item.armor_category ?? item.gear_category?.name ??
    item.tool_category ?? item.vehicle_category ?? item.equipment_category.name,
  [
    item.cost && paragraph("Cost", `${item.cost.quantity} ${item.cost.unit}`),
    item.weight != null && paragraph("Weight", `${item.weight} lb.`),
    item.damage && paragraph("Damage", damage(item.damage)),
    item.two_handed_damage && paragraph("Two-handed damage", damage(item.two_handed_damage)),
    item.range && paragraph(item.weapon_range === "Melee" ? "Reach" : "Range", formatRange(item.range)),
    item.throw_range && item.weapon_range === "Melee" && paragraph("Thrown range", formatRange(item.throw_range)),
    item.armor_class && paragraph("Armor class",
      `${item.armor_category === "Shield" ? "+" : ""}${item.armor_class.base}` +
      (item.armor_class.dex_bonus ? ` + Dex modifier${item.armor_class.max_bonus ? ` (max ${item.armor_class.max_bonus})` : ""}` : "")),
    item.str_minimum > 0 && paragraph("Strength minimum", item.str_minimum),
    item.stealth_disadvantage && "Disadvantage on Dexterity (Stealth) checks",
    item.speed && paragraph("Speed", `${item.speed.quantity} ${item.speed.unit}`),
    item.capacity && paragraph("Carrying capacity", item.capacity),
    item.contents && paragraph("Contents", item.contents.map(({ item: content, quantity }) => `${quantity} × ${content.name}`).join(", ")),
    item.properties?.length > 0 && paragraph("Properties", names(item.properties)),
  ],
  [...(item.desc ?? []), ...(item.special ?? [])],
  { type: [item.equipment_category.name] },
));

// The source snapshot omits the generic magic shield and SRD trade goods table.
magicItems.push({
  index: "shield-plus-1-2-or-3", name: "Shield, +1, +2, or +3",
  equipment_category: { name: "Armor" }, rarity: { name: "Varies" },
  desc: [
    "Armor (shield), uncommon (+1), rare (+2), or very rare (+3)",
    "While holding this shield, you have a bonus to AC determined by the shield’s rarity. This bonus is in addition to the shield’s normal bonus to AC.",
  ],
});
const magicEntries = magicItems.map((item) => entry({
  ...item,
  name: item.index === "glamoured-studded-leather" ? "Glamoured Studded Leather" : item.name,
}, `${item.equipment_category.name} · ${item.rarity.name}`, [], item.desc, {
  type: [item.equipment_category.name],
  rarity: [item.rarity.name],
}));

const tradeGoods = [
  ["Wheat", "1 cp", "1 lb."], ["Flour", "2 cp", "1 lb."], ["Chicken", "2 cp", "1"],
  ["Salt", "5 cp", "1 lb."], ["Iron", "1 sp", "1 lb."], ["Canvas", "1 sp", "1 sq. yd."],
  ["Copper", "5 sp", "1 lb."], ["Cotton cloth", "5 sp", "1 sq. yd."],
  ["Ginger", "1 gp", "1 lb."], ["Goat", "1 gp", "1"], ["Cinnamon", "2 gp", "1 lb."],
  ["Pepper", "2 gp", "1 lb."], ["Sheep", "2 gp", "1"], ["Cloves", "3 gp", "1 lb."],
  ["Pig", "3 gp", "1"], ["Silver", "5 gp", "1 lb."], ["Linen", "5 gp", "1 sq. yd."],
  ["Silk", "10 gp", "1 sq. yd."], ["Cow", "10 gp", "1"], ["Saffron", "15 gp", "1 lb."],
  ["Ox", "15 gp", "1"], ["Gold", "50 gp", "1 lb."], ["Platinum", "500 gp", "1 lb."],
];

const draconicAncestry = [
  "| Dragon | Damage | Breath weapon |",
  "| --- | --- | --- |",
  "| Black | Acid | 5 by 30 ft. line (Dex. save) |",
  "| Blue | Lightning | 5 by 30 ft. line (Dex. save) |",
  "| Brass | Fire | 5 by 30 ft. line (Dex. save) |",
  "| Bronze | Lightning | 5 by 30 ft. line (Dex. save) |",
  "| Copper | Acid | 5 by 30 ft. line (Dex. save) |",
  "| Gold | Fire | 15 ft. cone (Dex. save) |",
  "| Green | Poison | 15 ft. cone (Con. save) |",
  "| Red | Fire | 15 ft. cone (Dex. save) |",
  "| Silver | Cold | 15 ft. cone (Con. save) |",
  "| White | Cold | 15 ft. cone (Con. save) |",
];

const reference = {
  rules: rules.flatMap((rule) => rule.subsections.map((sectionRef) => {
    const section = ruleSections.find(({ index }) => index === sectionRef.index);
    if (!section) throw new Error(`Missing rule section: ${sectionRef.index}`);
    return entry(section, rule.name, [], [section.desc.replace(/^## [^\n]*\n+/, "").trim()], { topic: [rule.name] });
  })),
  spells: spellEntries,
  monsters: monsterEntries,
  equipment: [
    ...equipmentEntries,
    ...tradeGoods.map(([name, cost, unit]) => entry(
      { index: `trade-${name.toLowerCase().replaceAll(" ", "-")}`, name },
      "Trade goods", [paragraph("Cost", `${cost} per ${unit === "1" ? "animal" : unit}`)], [], { type: ["Trade goods"] },
    )),
    ...weaponProperties.map((property) => entry(
      { ...property, index: `property-${property.index}` }, "Weapon property", [], property.desc, { type: ["Weapon properties"] },
    )),
  ],
  magicItems: magicEntries,
  ancestry: races.map((race) => {
    const subrace = subraces.find(({ race: parent }) => parent.index === race.index);
    const traitIds = new Set([...race.traits, ...(subrace?.racial_traits ?? [])].map(({ index }) => index));
    const bonuses = [...race.ability_bonuses, ...(subrace?.ability_bonuses ?? [])];
    return entry(
      subrace ?? race,
      subrace ? race.name : "Ancestry",
      [
        paragraph("Size and speed", `${race.size} · ${race.speed} ft.`),
        paragraph("Ability bonuses", bonuses.map(({ ability_score, bonus }) => `${ability_score.name} +${bonus}`).join(", ")),
        race.language_desc && paragraph("Languages", race.language_desc),
      ],
      traits.filter(({ index }) => traitIds.has(index)).flatMap((trait) => [
        `${trait.name}. ${trait.desc[0] ?? ""}`, ...trait.desc.slice(1),
        ...(trait.index === "draconic-ancestry" ? draconicAncestry : []),
      ]),
      { size: [race.size], speed: [String(race.speed)] },
    );
  }),
  classes: classes.map((characterClass) => {
    const subclass = subclasses.find(({ class: parent }) => parent.index === characterClass.index);
    const classFeatures = features.filter(({ class: parent }) => parent.index === characterClass.index)
      .sort((first, second) => first.level - second.level || first.name.localeCompare(second.name, "en"));
    return {
      ...entry(
        characterClass,
        "Base class",
        [
          paragraph("Hit Die", `d${characterClass.hit_die}`),
          paragraph("Saving throws", names(characterClass.saving_throws)),
          paragraph("Proficiencies", names(characterClass.proficiencies)),
          ...characterClass.proficiency_choices.map(({ desc }) => desc),
          subclass && paragraph(subclass.subclass_flavor, subclass.name),
        ],
        subclass?.desc ?? [],
        {
          hitDie: [String(characterClass.hit_die)],
          spellcasting: [characterClass.spellcasting ? "Spellcaster" : "Non-spellcaster"],
        },
      ),
      features: classFeatures.map((feature) => ({
        id: feature.index, name: feature.name, level: feature.level, text: feature.desc,
      })),
    };
  }),
  backgrounds: backgrounds.map((background) => entry(
    background,
    "Background",
    [
      paragraph("Proficiencies", names(background.starting_proficiencies)),
      paragraph("Starting equipment", background.starting_equipment.map(({ equipment: item, quantity }) => `${quantity} × ${item.name}`).join(", ")),
      background.starting_gold && paragraph("Starting gold", `${background.starting_gold} gp`),
      background.language_options && paragraph("Additional languages", background.language_options.choose),
    ],
    [background.feature.name, ...background.feature.desc],
  )),
};

const output = new URL("../apps/web/src/reference-data/", import.meta.url);
await mkdir(output, { recursive: true });
const counts = {};
for (const [name, entries] of Object.entries(reference)) {
  const ordered = entries.sort((first, second) => first.name.localeCompare(second.name, "en"));
  if (new Set(entries.map(({ id }) => id)).size !== entries.length) throw new Error(`${name}: duplicate source IDs`);
  await writeFile(new URL(`${name}.json`, output), `[\n${ordered.map((item) => `  ${JSON.stringify(item)}`).join(",\n")}\n]\n`);
  counts[name] = entries.length;
}
await writeFile(new URL("counts.json", output), `${JSON.stringify(counts, null, 2)}\n`);
await writeSrdItemIndex(reference.equipment, reference.magicItems);
console.log(counts);
