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
  "Snow Camouflage": { flag: "snowCamouflage", text: /^The .+ has advantage on Dexterity \(Stealth\) checks made to hide in snowy terrain\.$/ },
  "False Appearance": { flag: "falseAppearance", text: /^While the (shrub|tree) remains motionless, it is indistinguishable from a normal \1\.$/ },
  "Sunlight Sensitivity": { flag: "sunlightSensitivity", text: /^While in sunlight, the kobold has disadvantage on attack rolls, as well as on Wisdom \(Perception\) checks that rely on sight\.$/ },
  "Undead Fortitude": { flag: "undeadFortitude", text: /^If damage reduces the zombie to 0 hit points, it must make a Constitution saving throw with a DC of 5\+the damage taken, unless the damage is radiant or from a critical hit\. On a success, the zombie drops to 1 hit point instead\.$/ },
  Illumination: { flag: "illumination", text: /^The beetle sheds bright light in a 10-foot radius and dim light for an additional 10 ft\.\.?$/ },
  Echolocation: { flag: "echolocation", text: /^The bat can't use its blindsight while deafened\.$/ },
  Flyby: { flag: "flyby", text: /^The (?:owl|snake) doesn't provoke opportunity attacks when it flies out of an enemy's reach\.$/ },
  Amphibious: { flag: "amphibious", text: /^The (?:crab|merfolk) can breathe air and water\.$/ },
};
const meleeAttack = /^Melee Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\., one (?:target|creature)\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage\.$/;
const flatMeleeAttack = /^Melee Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\., one (?:target|creature)\. Hit: (\d{1,3}) (\w+) damage\.$/;
const knockdown = / If the target is a creature, it must succeed on a DC (\d+) Strength saving throw or be knocked prone\.$/;
const poisonSave = /, and the target must make a DC (\d+) Constitution saving throw, taking \d+ \((\d+d\d+)\) poison damage on a failed save, or half as much damage on a successful one\.$/;
const extraDamage = / plus \d+ \((\d+d\d+)\) (\w+) damage\.$/;
const restrainingGrab = /, and the target is grappled \(escape DC (\d+)\)\. Until this grapple ends, the (?:creature|target) is restrained, and the \w+ can't (?:constrict|bite) another target\.?$/;
const twoClawGrab = /, and the target is grappled \(escape DC (\d+)\)\. The \w+ has two claws, each of which can grapple only one target\.$/;
const breathAttack = /^The .+ exhales .+ in a (\d+)-foot (cone|line)\. Each creature in that area must make a DC (\d+) (Dexterity|Constitution) saving throw, taking \d+ \((\d+d\d+)\) (\w+) damage on a failed save, or half as much damage on a successful one\.$/;
const keenSenses = {
  "Keen Hearing": { text: "hearing", senses: ["hearing"] },
  "Keen Sight": { text: "sight", senses: ["sight"] },
  "Keen Smell": { text: "smell", senses: ["smell"] },
  "Keen Hearing and Smell": { text: "hearing or smell", senses: ["hearing", "smell"] },
  "Keen Hearing and Sight": { text: "hearing or sight", senses: ["hearing", "sight"] },
  "Keen Sight and Smell": { text: "sight or smell", senses: ["sight", "smell"] },
};
const rangedAttack = /^Ranged Weapon Attack: [+-]\d+ to hit, range (\d+)\/(\d+) ft\., one (?:target|creature)\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage\.$/;
const thrownAttack = /^Melee or Ranged Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\. or range (\d+)\/(\d+) ft\., one target\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage\.$/;
const versatileAttack = /^Melee or Ranged Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\. or range (\d+)\/(\d+) ft\., one target\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage,? or \d+ \(([\d d+-]+)\) (\w+) damage if used with two hands to make a melee attack\.$/;
const versatileMelee = /^Melee Weapon Attack: [+-]\d+ to hit, reach (\d+) ft\., one target\. Hit: \d+ \(([\d d+-]+)\) (\w+) damage, or \d+ \(([\d d+-]+)\) (\w+) damage if used with two hands\.$/;
const veteranMultiattack = "The veteran makes two longsword attacks. If it has a shortsword drawn, it can also make a shortsword attack.";
const reviewedFlyers = new Set([
  "blood-hawk", "flying-snake", "giant-bat", "giant-owl", "giant-eagle", "giant-vulture", "hippogriff", "griffon", "pegasus",
]);

function distance(value) {
  return /^\d+ ft\.$/.test(value) ? Number.parseInt(value, 10) : undefined;
}

function weapon(action, oneHanded) {
  const prone = knockdown.exec(action.desc);
  const poison = poisonSave.exec(action.desc);
  const extra = extraDamage.exec(action.desc);
  const constrict = restrainingGrab.exec(action.desc);
  const claws = twoClawGrab.exec(action.desc);
  const grab = constrict ?? claws;
  if (!Number.isInteger(action.attack_bonus) || action.damage?.length !== (extra ? 2 : 1) || action.dc || action.usage) return;
  const extraHit = action.damage[1];
  if (extra && (extraHit.damage_dice !== extra[1] || extraHit.damage_type?.index !== extra[2] || !damageTypes.has(extra[2]))) return;
  const suffix = poison ?? extra ?? grab;
  const attackText = prone ? action.desc.slice(0, prone.index) : suffix ? `${action.desc.slice(0, suffix.index)}.` : action.desc;
  const melee = meleeAttack.exec(attackText) ?? flatMeleeAttack.exec(attackText);
  const ranged = rangedAttack.exec(action.desc);
  const thrown = thrownAttack.exec(action.desc);
  const versatile = versatileAttack.exec(action.desc);
  const meleeOnly = versatileMelee.exec(action.desc);
  const both = thrown ?? versatile;
  if (!melee && !ranged && !both && !meleeOnly) return;
  const options = action.damage[0].from?.options;
  const hasVersatileDamage = versatile || meleeOnly;
  const damage = hasVersatileDamage ? options?.find(({ notes }) => notes === "One handed") : action.damage[0];
  const dice = (melee?.[2] ?? ranged?.[3] ?? both?.[4] ?? meleeOnly[2]).replaceAll(" ", "");
  const type = melee?.[3] ?? ranged?.[4] ?? both?.[5] ?? meleeOnly[3];
  if (damage?.damage_dice !== dice || damage.damage_type?.index !== type || !damageTypes.has(type)) return;
  const attack = { attackBonus: action.attack_bonus, damage: dice, damageType: type };
  const twoHanded = hasVersatileDamage ? options?.find(({ notes }) => notes === "Two handed") : undefined;
  const twoHandDice = versatile?.[6] ?? meleeOnly?.[4];
  const twoHandType = versatile?.[7] ?? meleeOnly?.[5];
  if (hasVersatileDamage && (!twoHanded || twoHanded.damage_dice !== twoHandDice.replaceAll(" ", "") ||
    twoHanded.damage_type?.index !== twoHandType || !damageTypes.has(twoHandType))) return;
  const meleeDamage = twoHanded && !oneHanded ? { ...attack, damage: twoHanded.damage_dice, damageType: twoHandType } : attack;
  return {
    melee: melee || both || meleeOnly ? {
      ...meleeDamage, meleeName: action.name, meleeReach: Number((melee ?? both ?? meleeOnly)[1]),
      ...(prone && { knockdownDc: Number(prone[1]) }),
      ...(poison && { poison: { dc: Number(poison[1]), damage: poison[2] } }),
      ...(extra && { extraDamage: { damage: extra[1], damageType: extra[2] } }),
      ...(grab && { grapple: {
        dc: Number(grab[1]), reach: Number(melee[1]), capacity: claws ? 2 : 1, restrains: Boolean(constrict),
      } }),
    } : undefined,
    ranged: ranged || both ? {
      ...attack, name: action.name, range: Number(ranged?.[1] ?? both[2]), longRange: Number(ranged?.[2] ?? both[3]),
    } : undefined,
  };
}

function breath(action) {
  if (action.usage?.type !== "recharge on roll" || action.usage.dice !== "1d6" ||
    !Number.isInteger(action.usage.min_value) || action.usage.min_value < 2 || action.usage.min_value > 6 ||
    action.damage?.length !== 1) return;
  const match = breathAttack.exec(action.desc);
  if (!match) return;
  const [, range, shape, dc, ability, damage, damageType] = match;
  const saveAbility = ability.slice(0, 3).toLowerCase();
  if (action.dc?.dc_value !== Number(dc) || action.dc.dc_type?.index !== saveAbility ||
    action.damage[0].damage_dice !== damage || action.damage[0].damage_type?.index !== damageType ||
    !damageTypes.has(damageType)) return;
  return { name: action.name, shape, range: Number(range), saveAbility, dc: Number(dc), damage, damageType, recharge: action.usage.min_value };
}

function buildMonster(monster) {
  const blockers = [];
  const speed = distance(monster.speed.walk);
  const climbSpeed = distance(monster.speed.climb);
  const swimSpeed = distance(monster.speed.swim);
  // Audit flying and burrowing stat blocks in CR order.
  const flySpeed = monster.challenge_rating === 0 || reviewedFlyers.has(monster.index) ? distance(monster.speed.fly) : undefined;
  const burrowSpeed = monster.challenge_rating === 0 || monster.index === "giant-badger" ? distance(monster.speed.burrow) : undefined;
  const modes = Object.keys(monster.speed);
  const supportedSpeeds = { walk: speed, climb: climbSpeed, swim: swimSpeed, fly: flySpeed, burrow: burrowSpeed };
  if (!(speed > 0) || modes.some((mode) => !(supportedSpeeds[mode] > 0))) {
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
  if (conditionImmunities.some((condition) => !["blinded", "deafened", "paralyzed", "poisoned", "stunned"].includes(condition))) {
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
  let rechargeableBreath;
  let teleport;
  const hasOffhand = ["veteran", "half-red-dragon-veteran"].includes(monster.index) &&
    monster.actions?.some(({ name, desc }) => name === "Multiattack" && desc === veteranMultiattack);
  for (const action of monster.actions ?? []) {
    if (action.name === "Multiattack") {
      if (multiattack) blockers.push("multiple multiattack options");
      multiattack = action;
      continue;
    }
    if (action.name === "Teleport" && action.desc === "The dog magically teleports, along with any equipment it is wearing or carrying, up to 40 ft. to an unoccupied space it can see. Before or after teleporting, the dog can make one bite attack." &&
      action.usage?.type === "recharge on roll" && action.usage.dice === "1d6" && action.usage.min_value === 4) {
      teleport = { range: 40, recharge: 4 };
      continue;
    }
    const pattern = breath(action);
    if (pattern) {
      if (rechargeableBreath) blockers.push("multiple breath options");
      rechargeableBreath = pattern;
      continue;
    }
    const attack = weapon(action, hasOffhand || armor?.armor?.some(({ index }) => index === "shield"));
    if (!attack) blockers.push(`action: ${action.name}`);
    if (attack?.melee) melee.push(attack.melee);
    if (attack?.ranged) ranged.push(attack.ranged);
  }
  if (melee.length < 1 || melee.length > 10 || ranged.length > 1) {
    blockers.push("unsupported weapon options");
  }
  let meleeAttacks;
  let rangedAttacks;
  let sequenceNames;
  if (multiattack) {
    const steps = multiattack.actions;
    const listedPair = /^The .+ makes two attacks: one with its ([\w ]+) and one with its ([\w ]+)\.$/i.exec(multiattack.desc);
    const options = multiattack.action_options;
    const choices = options?.from?.options;
    if (hasOffhand && multiattack.desc === veteranMultiattack &&
      melee.some(({ meleeName }) => meleeName === "Longsword") && melee.some(({ meleeName }) => meleeName === "Shortsword")) {
      // The source's structured count for Shortsword conflicts with the stat block text.
      sequenceNames = ["Longsword", "Longsword", "Shortsword"];
    } else if (multiattack.desc === "The scout makes two melee attacks or two ranged attacks." &&
      options?.choose === 1 && options.type === "action" && choices?.length === 2 && melee.length === 1 && ranged.length === 1 &&
      choices.every(({ option_type, action_name, count, type }) => option_type === "action" && count === 2 &&
        (type === "melee" && action_name === melee[0].meleeName || type === "ranged" && action_name === ranged[0].name)) &&
      new Set(choices.map(({ type }) => type)).size === 2) {
      meleeAttacks = 2;
      rangedAttacks = 2;
    } else if (monster.index === "giant-scorpion" && multiattack.desc === "The scorpion makes three attacks: two with its claws and one with its sting." &&
      melee.some(({ meleeName, grapple }) => meleeName === "Claw" && grapple?.capacity === 2) &&
      melee.some(({ meleeName, poison }) => meleeName === "Sting" && poison)) {
      sequenceNames = ["Claw", "Claw", "Sting"];
    } else if (multiattack.multiattack_type === "actions" && listedPair && steps?.length === 2 &&
      steps.every(({ action_name, count }, index) => count === 1 &&
        action_name.toLowerCase() === listedPair[index + 1].toLowerCase() && melee.some(({ meleeName }) => meleeName === action_name))) {
      sequenceNames = steps.map(({ action_name }) => action_name);
    } else if (melee.length === 1 && multiattack.multiattack_type === "actions" && steps?.length === 1 && steps[0].type === "melee" &&
      steps[0].count === 2 && steps[0].action_name === melee[0]?.meleeName &&
      (multiattack.desc.toLowerCase().endsWith(` makes two ${melee[0].meleeName.toLowerCase()} attacks.`) ||
        /^The .+ makes two melee attacks\.$/i.test(multiattack.desc))) meleeAttacks = 2;
    else blockers.push("multiattack sequence");
  }
  if (teleport && (rechargeableBreath || melee[0]?.meleeName !== "Bite" || melee.length !== 1 || ranged.length || multiattack)) {
    blockers.push("unsupported teleport attack");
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
  const meleeSequence = sequenceNames?.map((name) => alternateMelee.findIndex(({ meleeName }) => meleeName === name));
  const weaponText = melee.map(({ meleeName, meleeReach }) =>
    `${meleeName}: ${meleeReach} ft reach${meleeAttacks ? ", two attacks" : ""}.`);
  return {
    monster: {
      key, name: monster.name, hp: monster.hit_points, ac: armor.value, xp: monster.xp,
      strength: monster.strength, dex: monster.dexterity, speed, climbSpeed, swimSpeed, flySpeed, burrowSpeed,
      ...(monster.size !== "Medium" && { size: monster.size }),
      passivePerception, stealth, saves, ...senses,
      ...(keen.size && { keenSenses: [...keen] }),
      ...primary, ...(alternateMelee.length && { alternateMelee }), rangedAttack: ranged[0], meleeAttacks, rangedAttacks, meleeSequence,
      breath: rechargeableBreath, teleport, ...flags, ...damageLists,
      creatureType: monster.type,
      ...(conditionImmunities.length && { conditionImmunities }),
      blurb: [...weaponText, ranged[0] && `${ranged[0].name}: ${ranged[0].range}/${ranged[0].longRange} ft${rangedAttacks ? ", two attacks" : ""}.`,
        sequenceNames && `Multiattack: ${sequenceNames.join(", then ")}.`,
        primary.knockdownDc && `Knockdown: DC ${primary.knockdownDc} Strength save.`,
        ...melee.filter(({ grapple }) => grapple).map(({ meleeName, grapple }) =>
          `${meleeName}: ${grapple.restrains ? "grapples and restrains" : "grapples"} (escape DC ${grapple.dc}).`),
        primary.poison && `Poison: DC ${primary.poison.dc} Constitution save for half damage.`,
        primary.extraDamage && `Also deals ${primary.extraDamage.damage} ${primary.extraDamage.damageType} damage on a hit.`,
        rechargeableBreath && `${rechargeableBreath.name}: ${rechargeableBreath.range} ft ${rechargeableBreath.shape}; recharge ${rechargeableBreath.recharge}–6.`,
        teleport && `Teleport: up to ${teleport.range} ft with one bite; recharge ${teleport.recharge}–6.`,
        senses.darkvision && `Darkvision: ${senses.darkvision} ft.`,
        climbSpeed && `Climb: ${climbSpeed} ft.`,
         swimSpeed && `Swim: ${swimSpeed} ft.`,
         flySpeed && `Fly: ${flySpeed} ft.`,
         burrowSpeed && `Burrow: ${burrowSpeed} ft.`,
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
