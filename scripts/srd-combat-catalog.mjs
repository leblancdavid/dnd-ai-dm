import { mkdir, writeFile } from "node:fs/promises";

const damageTypes = new Set([
  "acid", "bludgeoning", "cold", "fire", "force", "lightning", "necrotic",
  "piercing", "poison", "psychic", "radiant", "slashing", "thunder",
]);
const abilities = ["strength", "dexterity", "constitution", "intelligence", "wisdom", "charisma"];
const traits = {
  "Pack Tactics": { flag: "packTactics", text: /^The \w+ has advantage on an attack roll against a creature if at least one of the \w+'s allies is within 5 ft\. of the creature and the ally isn't incapacitated\.$/ },
  Reckless: { flag: "recklessAttack", text: /^At the start of its turn, the \w+ can gain advantage on all melee weapon attack rolls(?: it makes)? during that turn, but attack rolls against it have advantage until the start of its next turn\.$/ },
  "Magic Resistance": { flag: "magicResistance", text: /^The .+ has advantage on saving throws against spells and other magical effects\.$/ },
};
const meleeAttack = /^Melee Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\., one (?:target|creature)\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage\.$/;
const flatMeleeAttack = /^Melee Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\., one (?:target|creature)\. Hit: (\d{1,3}) (\w+) damage\.$/;
const knockdown = / If the target is a creature, it must succeed on a DC (\d+) Strength saving throw or be knocked prone\.$/;
const keenSenses = {
  "Keen Hearing": { text: "hearing", senses: ["hearing"] },
  "Keen Smell": { text: "smell", senses: ["smell"] },
  "Keen Hearing and Smell": { text: "hearing or smell", senses: ["hearing", "smell"] },
};
const rangedAttack = /^Ranged Weapon Attack: [+-]\d+ to hit, range (\d+)\/(\d+) ft\., one (?:target|creature)\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage\.$/;
const versatileAttack = /^Melee or Ranged Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\. or range (\d+)\/(\d+) ft\., one target\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage,? or \d+ \(([\d d+-]+)\) (\w+) damage if used with two hands to make a melee attack\.$/;

function distance(value) {
  return /^\d+ ft\.$/.test(value) ? Number.parseInt(value, 10) : undefined;
}

function weapon(action, hasShield) {
  if (!Number.isInteger(action.attack_bonus) || action.damage?.length !== 1 || action.dc || action.usage) return;
  const prone = knockdown.exec(action.desc);
  const attackText = prone ? action.desc.slice(0, prone.index) : action.desc;
  const melee = meleeAttack.exec(attackText) ?? flatMeleeAttack.exec(attackText);
  const ranged = rangedAttack.exec(action.desc);
  const versatile = versatileAttack.exec(action.desc);
  if (!melee && !ranged && !versatile) return;
  const options = action.damage[0].from?.options;
  const damage = versatile ? options?.find(({ notes }) => notes === "One handed") : action.damage[0];
  const dice = (melee?.[2] ?? ranged?.[3] ?? versatile[4]).replaceAll(" ", "");
  const type = melee?.[3] ?? ranged?.[4] ?? versatile[5];
  if (damage?.damage_dice !== dice || damage.damage_type?.index !== type || !damageTypes.has(type)) return;
  const attack = { attackBonus: action.attack_bonus, damage: dice, damageType: type };
  const twoHanded = versatile && !hasShield ? options?.find(({ notes }) => notes === "Two handed") : undefined;
  if (versatile && !hasShield &&
    (!twoHanded || twoHanded.damage_dice !== versatile[6].replaceAll(" ", "") || twoHanded.damage_type?.index !== versatile[7] ||
      !damageTypes.has(versatile[7]))) return;
  const meleeDamage = twoHanded ? { ...attack, damage: twoHanded.damage_dice, damageType: twoHanded.damage_type.index } : attack;
  return {
    melee: melee || versatile ? {
      ...meleeDamage, meleeName: action.name, meleeReach: Number((melee || versatile)[1]),
      ...(prone && { knockdownDc: Number(prone[1]) }),
    } : undefined,
    ranged: ranged || versatile ? {
      ...attack, name: action.name, range: Number(ranged?.[1] ?? versatile[2]), longRange: Number(ranged?.[2] ?? versatile[3]),
    } : undefined,
  };
}

function buildMonster(monster) {
  const blockers = [];
  const speed = distance(monster.speed.walk);
  const climbSpeed = distance(monster.speed.climb);
  const modes = Object.keys(monster.speed);
  if (!(speed > 0) || modes.some((mode) => mode !== "walk" && (mode !== "climb" || !(climbSpeed > 0)))) {
    blockers.push(`movement: ${modes.join(", ")}`);
  }
  const { passive_perception: passivePerception, ...sourceSenses } = monster.senses;
  const senses = {};
  for (const [sense, value] of Object.entries(sourceSenses)) {
    const range = distance(value);
    if (["darkvision", "blindsight"].includes(sense) && range > 0) senses[sense] = range;
    else blockers.push(`senses: ${sense}`);
  }
  const armor = monster.armor_class[0];
  if (monster.armor_class.length !== 1 || !["armor", "natural", "dex"].includes(armor?.type)) blockers.push("variable armor class");
  const conditionImmunities = monster.condition_immunities.map(({ index }) => index);
  if (conditionImmunities.some((condition) => !["blinded", "deafened", "paralyzed", "stunned"].includes(condition))) {
    blockers.push("condition immunities");
  }
  if (monster.reactions?.length) blockers.push("reactions");
  if (monster.bonus_actions?.length) blockers.push("bonus actions");
  if (monster.legendary_actions?.length) blockers.push("legendary actions");
  if (monster.lair_actions?.length || monster.lair?.actions?.length) blockers.push("lair actions");
  if (monster.forms?.length) blockers.push("alternate forms");
  const flags = {};
  const keen = new Set();
  for (const trait of monster.special_abilities ?? []) {
    const supported = Object.hasOwn(traits, trait.name) && traits[trait.name];
    const perception = Object.hasOwn(keenSenses, trait.name) && keenSenses[trait.name];
    if (supported && supported.text.test(trait.desc) && !trait.usage && !trait.dc) flags[supported.flag] = true;
    else if (perception && !trait.usage && !trait.dc &&
      /^The .+ has advantage on Wisdom \(Perception\) checks that rely on /.test(trait.desc) &&
      trait.desc.endsWith(`checks that rely on ${perception.text}.`)) {
      for (const sense of perception.senses) keen.add(sense);
    }
    else blockers.push(`trait: ${trait.name}`);
  }
  const damageLists = {
    damageImmunities: monster.damage_immunities,
    damageResistances: monster.damage_resistances,
    damageVulnerabilities: monster.damage_vulnerabilities,
  };
  for (const [field, values] of Object.entries(damageLists)) {
    if (values.some((type) => !damageTypes.has(type))) blockers.push(`conditional ${field}`);
    if (!values.length) delete damageLists[field];
  }

  const melee = [];
  const ranged = [];
  let multiattack;
  for (const action of monster.actions ?? []) {
    if (action.name === "Multiattack") {
      if (multiattack) blockers.push("multiple multiattack options");
      multiattack = action;
      continue;
    }
    const attack = weapon(action, armor?.armor?.some(({ index }) => index === "shield"));
    if (!attack) blockers.push(`action: ${action.name}`);
    if (attack?.melee) melee.push(attack.melee);
    if (attack?.ranged) ranged.push(attack.ranged);
  }
  if (melee.length < 1 || melee.length > 10 || ranged.length > 1 || melee.some(({ meleeReach }) => meleeReach !== melee[0].meleeReach)) {
    blockers.push("unsupported weapon options");
  }
  let meleeAttacks;
  if (multiattack) {
    const steps = multiattack.actions;
    if (melee.length === 1 && multiattack.multiattack_type === "actions" && steps?.length === 1 && steps[0].type === "melee" &&
      steps[0].count === 2 && steps[0].action_name === melee[0]?.meleeName &&
      (multiattack.desc.toLowerCase().endsWith(` makes two ${melee[0].meleeName.toLowerCase()} attacks.`) ||
        /^The .+ makes two melee attacks\.$/i.test(multiattack.desc))) meleeAttacks = 2;
    else blockers.push("multiattack sequence");
  }
  if (!Number.isInteger(monster.xp) || monster.xp <= 0 || !Number.isInteger(armor?.value) || armor.value <= 0 ||
    !Number.isInteger(monster.hit_points) || monster.hit_points <= 0 ||
    !Number.isInteger(passivePerception) || !abilities.every((ability) => Number.isInteger(monster[ability])) ||
    !["Tiny", "Small", "Medium", "Large", "Huge"].includes(monster.size)) blockers.push("unusable base stats");
  if (blockers.length) return { blockers };

  const saves = Object.fromEntries(abilities.map((name) => [name.slice(0, 3), Math.floor((monster[name] - 10) / 2)]));
  let stealth;
  for (const { proficiency, value } of monster.proficiencies) {
    const ability = proficiency.index.replace(/^saving-throw-/, "");
    if (Object.hasOwn(saves, ability)) saves[ability] = value;
    if (proficiency.index === "skill-stealth") stealth = value;
  }
  const key = monster.index.replaceAll("-", "_");
  const [primary, ...alternateMelee] = melee.sort((a, b) => b.attackBonus - a.attackBonus);
  const weaponText = melee.map(({ meleeName, meleeReach }) =>
    `${meleeName}: ${meleeReach} ft reach${meleeAttacks ? ", two attacks" : ""}.`);
  return {
    monster: {
      key, name: monster.name, hp: monster.hit_points, ac: armor.value, xp: monster.xp,
      strength: monster.strength, dex: monster.dexterity, speed, climbSpeed,
      ...(monster.size !== "Medium" && { size: monster.size }),
      passivePerception, stealth, saves, ...senses,
      ...(keen.size && { keenSenses: [...keen] }),
      ...primary, ...(alternateMelee.length && { alternateMelee }), rangedAttack: ranged[0], meleeAttacks, ...flags, ...damageLists,
      creatureType: monster.type,
      ...(conditionImmunities.length && { conditionImmunities }),
      blurb: [...weaponText, ranged[0] && `${ranged[0].name}: ${ranged[0].range}/${ranged[0].longRange} ft.`,
        primary.knockdownDc && `Knockdown: DC ${primary.knockdownDc} Strength save.`,
        senses.darkvision && `Darkvision: ${senses.darkvision} ft.`,
        climbSpeed && `Climb: ${climbSpeed} ft.`,
        keen.size && `Keen ${[...keen].join(" and ")}.`,
        ...Object.entries(traits).filter(([, { flag }]) => flags[flag]).map(([name]) => `${name}.`)].filter(Boolean).join(" "),
    },
  };
}

export async function writeCombatCatalog(monsters, { report = false } = {}) {
  const entries = {};
  const skipped = [];
  for (const source of monsters) {
    const result = buildMonster(source);
    if (result.monster) entries[result.monster.key] = result.monster;
    else skipped.push({ id: source.index, reasons: result.blockers });
  }
  const directory = new URL("../packages/rules-engine/src/", import.meta.url);
  await mkdir(directory, { recursive: true });
  const rows = JSON.stringify(Object.fromEntries(
    Object.entries(entries).sort(([a], [b]) => a.localeCompare(b, "en")),
  ), null, 2);
  await writeFile(new URL("srd-monsters.generated.ts", directory),
    `// Generated by scripts/import-srd-5.1.mjs from the pinned SRD 5.1 snapshot.\nimport type { Monster } from "./bestiary";\n\nexport const SRD_MONSTERS = ${rows} as const satisfies Record<string, Monster>;\n`);
  console.log(`Combat stat blocks: ${Object.keys(entries).length} convertible, ${skipped.length} need bespoke review or mechanics.`);
  if (report) {
    const lines = skipped.map(({ id, reasons }) => `${id}: ${reasons.join("; ")}`);
    await new Promise((resolve, reject) => process.stdout.write(`${lines.join("\n")}\n`,
      (error) => error ? reject(error) : resolve()));
  }
}
