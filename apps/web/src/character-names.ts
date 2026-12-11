import type { Lineage } from "@dnd/shared";

const namePools = {
  human: {
    first: ["Alden", "Bryn", "Cora", "Darian", "Elin", "Gareth", "Iona", "Kaelen", "Mara", "Nessa", "Rowan", "Tavin"],
    last: ["Ashford", "Blackwell", "Briarwood", "Dunmere", "Fenwick", "Greyhaven", "Lockwood", "Reed", "Thorne", "Voss", "Ward", "Westfall"],
  },
  hill_dwarf: {
    first: ["Bera", "Brom", "Dagna", "Dorrin", "Edda", "Fritha", "Gundra", "Hrold", "Kelda", "Orik", "Torvik", "Yrsa"],
    last: ["Anvilhand", "Basaltbeard", "Copperdelve", "Deepmantle", "Forgeward", "Granitehelm", "Hammerfast", "Ironvein", "Oakenshield", "Silverpick", "Stonebraid", "Undercrag"],
  },
  high_elf: {
    first: ["Aelar", "Caelir", "Elaris", "Faelwen", "Ilyara", "Laerith", "Lethiel", "Maereth", "Nuala", "Saelorn", "Thalanil", "Vaelis"],
    last: ["Dawnweaver", "Gladeveil", "Ithilvar", "Larksong", "Moonbough", "Nightbloom", "Silverleaf", "Starwhisper", "Summerglen", "Thaloriel", "Vaeloran", "Windpetal"],
  },
  lightfoot_halfling: {
    first: ["Bess", "Bramble", "Clover", "Corin", "Daisy", "Ello", "Hattie", "Milo", "Nim", "Perrin", "Pippa", "Tansy"],
    last: ["Barleybrook", "Bramblefoot", "Butterwick", "Goodbarrel", "Greenbottle", "Hilltopple", "Honeycroft", "Merrythistle", "Quickstep", "Underbough", "Warmkettle", "Willowbank"],
  },
  dragonborn: {
    first: ["Arjhan", "Balasar", "Daar", "Eshim", "Ghesh", "Harann", "Jheri", "Kriv", "Mishann", "Nadarr", "Sora", "Vezera"],
    last: ["Ashcrest", "Bronzeflare", "Daardendros", "Emberclaw", "Flintscale", "Goldspire", "Kesthazar", "Rhazekhan", "Stormfang", "Thunderspine", "Varkresh", "Zorvath"],
  },
  rock_gnome: {
    first: ["Bix", "Dabble", "Fenna", "Fizbit", "Glim", "Lilli", "Nackle", "Nissa", "Orlo", "Pim", "Tilli", "Zook"],
    last: ["Brassbutton", "Cogwhistle", "Flintfidget", "Geargrin", "Kettlewink", "Marblemill", "Pebblerivet", "Rattlepin", "Sparkspindle", "Ticktumble", "Wheelwick", "Wobblecog"],
  },
  half_elf: {
    first: ["Ari", "Cailen", "Elara", "Fenris", "Isil", "Liora", "Miren", "Naeris", "Ren", "Selan", "Talia", "Varis"],
    last: ["Alderwind", "Brookvale", "Evenstar", "Foxgrove", "Hawthorne", "Larkspur", "Mistwood", "Oakmere", "Riversong", "Sableleaf", "Vale", "Wintermere"],
  },
  half_orc: {
    first: ["Baggi", "Brakka", "Dren", "Grenda", "Henk", "Keth", "Magra", "Ogrin", "Ront", "Shura", "Thokk", "Vola"],
    last: ["Ashhide", "Bloodoak", "Bonecleaver", "Cragborn", "Dusttusk", "Emberjaw", "Gorevine", "Ironbrow", "Redmaw", "Ridgewalker", "Stormscar", "Wolfmark"],
  },
  tiefling: {
    first: ["Akra", "Amity", "Arix", "Desire", "Etzara", "Hope", "Iados", "Kallista", "Reverie", "Riven", "Skamos", "Zhera"],
    last: ["Ashveil", "Cinderfall", "Duskfire", "Emberglass", "Helltide", "Infernis", "Mournlight", "Nightbrand", "Sablethorn", "Smokeward", "Velkyn", "Whisperflame"],
  },
} satisfies Record<Lineage["key"], { first: string[]; last: string[] }>;

function pick(names: string[]): string {
  return names[Math.floor(Math.random() * names.length)];
}

export function randomCharacterName(lineage: Lineage["key"], previousName?: string): string {
  const { first, last } = namePools[lineage];
  const firstName = pick(first);
  const lastName = pick(last.filter((name) => `${firstName} ${name}` !== previousName));
  return `${firstName} ${lastName}`;
}
