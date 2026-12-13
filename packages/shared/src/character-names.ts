import type { CharacterGender, Lineage } from "./index";

export const characterNamePools: Record<Lineage["key"], {
  first: Record<CharacterGender, string[]> & { neutral?: string[] };
  last: string[];
}> = {
  human: {
    first: {
      male: [
        "Alden", "Darian", "Gareth", "Kaelen", "Rowan", "Tavin", "Alaric", "Anselm", "Bastien", "Beren", "Cedric", "Clovis",
        "Dorian", "Edric", "Emrys", "Felix", "Florian", "Galen", "Hadrien", "Idris", "Jarek", "Jory", "Kasim", "Leander", "Lucan",
        "Marek", "Matteo", "Nikol", "Oren", "Pavel", "Quentin", "Rafi", "Ronan", "Silas", "Soren", "Tarek", "Tomas", "Zaid",
        "Ciro", "Naveen", "Yusuf",
      ],
      female: [
        "Cora", "Bryn", "Elin", "Iona", "Mara", "Nessa", "Adela", "Amabel", "Audra", "Beatrix", "Celia", "Damaris",
        "Elodie", "Etta", "Fia", "Gisela", "Hester", "Imogen", "Isolde", "Jessa", "Kezia", "Leonie", "Lina", "Maelis",
        "Marisol", "Merryn", "Nadia", "Nahla", "Odelia", "Petra", "Rhea", "Sabine", "Samira", "Tamsin", "Tess", "Una",
        "Vera", "Yara", "Asha", "Farah", "Hana", "Ines", "Luz",
      ],
    },
    last: [
      "Ashford", "Blackwell", "Briarwood", "Dunmere", "Fenwick", "Greyhaven", "Lockwood", "Reed", "Thorne", "Voss", "Ward", "Westfall",
      "Aldrich", "Almeida", "Ardent", "Arkwright", "Avery", "Barrow", "Bellamy", "Bennett", "Beringer", "Blythe", "Bowen", "Bracken",
      "Calder", "Carmine", "Carver", "Castel", "Chandler", "Coburn", "Corbett", "Cresswell", "Dacre", "Darzi", "Devereux", "Dyer",
      "Ellery", "Fane", "Farrier", "Fletcher", "Foster", "Galloway", "Garza", "Graves", "Hale", "Harker", "Hartwell", "Hollis",
      "Kappel", "Kerr", "Kovacs", "Larkin", "Laurent", "Lowe", "Marchand", "Marin", "Mercer", "Montoya", "Nadiri", "Nash",
      "Ortega", "Pike", "Quill", "Ravel", "Renaud", "Rios", "Rook", "Sayegh", "Serrano", "Sutter", "Talbot", "Tanner",
      "Tessier", "Valera", "Weller", "Wynne", "Chauhan", "Ferreira", "Haddad", "Karim", "Kimura", "Mori", "Saavedra", "Tanaka",
    ],
  },
  hill_dwarf: {
    first: {
      male: [
        "Brom", "Dorrin", "Hrold", "Orik", "Torvik", "Albrik", "Arnbjorn", "Audun", "Bolgar", "Brand", "Dagrim", "Dagnaar",
        "Dalk", "Dolgrun", "Durnan", "Eirik", "Eskil", "Faldrik", "Finngar", "Garim", "Gisli", "Gorm", "Grimnir", "Hallvard",
        "Helgund", "Hjort", "Holgar", "Ingvar", "Kargan", "Korrun", "Leif", "Lodur", "Marn", "Morgran", "Njal", "Ragnvald",
        "Skaldi", "Sten", "Thrain", "Ulfar", "Yngvar", "Yngvi",
      ],
      female: [
        "Bera", "Dagna", "Edda", "Fritha", "Gundra", "Kelda", "Yrsa", "Alfhild", "Aska", "Barda", "Bergit", "Birna",
        "Bodil", "Borga", "Brynja", "Disa", "Dotta", "Eldri", "Erna", "Fressa", "Frigg", "Garda", "Gerda", "Greta",
        "Gudrun", "Halda", "Hegga", "Hilda", "Hulda", "Jorunn", "Karna", "Magda", "Molda", "Ragna", "Runa", "Sigrid",
        "Svana", "Thora", "Unafrid", "Urd", "Valda", "Vigdis",
      ],
    },
    last: [
      "Anvilhand", "Basaltbeard", "Copperdelve", "Deepmantle", "Forgeward", "Granitehelm", "Hammerfast", "Ironvein", "Oakenshield", "Silverpick", "Stonebraid", "Undercrag",
      "Amberkiln", "Ashenforge", "Basaltheart", "Bellowsmith", "Blackbasin", "Bolder", "Brassmantle", "Bronzehook", "Chalkknuckle", "Cinderpot", "Coalbraid", "Copperlock",
      "Craghammer", "Deephold", "Dolomite", "Emberhearth", "Feldspar", "Flintchisel", "Flintgut", "Forgebarrel", "Frostanvil", "Garnetcuff", "Glanz", "Goldgirdle",
      "Graniteback", "Gravelock", "Greyquarry", "Hammerlock", "Hearthkeel", "Hewnstone", "Highvault", "Ironbind", "Ironmalt", "Kilnbrow", "Kindlebeard", "Leadfoot",
      "Loam", "Marlstone", "Micahelm", "Mithrilpin", "Mosschisel", "Oathcask", "Orebarrel", "Ottrik", "Pewterhelm", "Quarrystone", "Redslag", "Rimebeard",
      "Rivetarm", "Rocksalt", "Runehewer", "Shalecloak", "Shardbuckle", "Slatefist", "Smokebrow", "Sootmantle", "Steelbar", "Stonecroft", "Tallowforge", "Tarnishedge",
      "Tinchisel", "Torchvault", "Underhearth", "Veldrik", "Veinbinder", "Volund", "Whetstone", "Whitestone", "Wyrdhammer", "Zircon", "Bergmann", "Kessel",
    ],
  },
  high_elf: {
    first: {
      male: [
        "Aelar", "Caelir", "Saelorn", "Thalanil", "Vaelis", "Adanwe", "Aerandir", "Althir", "Ancalen", "Arannis", "Belarion",
        "Caladyn", "Ciryen", "Daelen", "Dorlian", "Elaith", "Elenvar", "Eryndor", "Faenor", "Galendir", "Haelias", "Ivorel",
        "Lanther", "Lorien", "Mellonar", "Mithren", "Neldor", "Rilion", "Selanar", "Silvar", "Taerion", "Tiravel", "Uthir",
        "Vesryn", "Viranel", "Zelanth", "Zephyrel", "Caerwyn", "Solas", "Tavriel",
      ],
      female: [
        "Elaris", "Faelwen", "Ilyara", "Laerith", "Lethiel", "Maereth", "Nuala", "Ailune", "Alentha", "Amariel", "Aranel",
        "Aredhel", "Asterin", "Avariel", "Celeth", "Eilinel", "Eloweth", "Ethiriel", "Felariel", "Gwyneira", "Halaeth", "Idril",
        "Ithara", "Lairiel", "Luneth", "Merien", "Naevys", "Nimriel", "Nymira", "Olaeth", "Orilune", "Raelith", "Salith",
        "Syraleth", "Telari", "Thessiel", "Ulara", "Valanthe", "Wynlith", "Yllara", "Yvaine", "Eirlys", "Lunara", "Rhoswen",
      ],
    },
    last: [
      "Dawnweaver", "Gladeveil", "Ithilvar", "Larksong", "Moonbough", "Nightbloom", "Silverleaf", "Starwhisper", "Summerglen", "Thaloriel", "Vaeloran", "Windpetal",
      "Aelthalas", "Aeranthil", "Aldarien", "Amaranthine", "Ambaril", "Anilvar", "Arasil", "Auroralace", "Belvathir", "Boughwarden", "Cloudmere", "Crownwillow",
      "Dawncascade", "Deeplight", "Dewmirror", "Duskpetal", "Elanivar", "Ellarion", "Everwreath", "Faelthir", "Fernmantle", "Feybrook", "Frostlily", "Galathir",
      "Glassbough", "Goldendell", "Gossamer", "Halethar", "Hushgrove", "Ilireth", "Iridalen", "Ivoryrill", "Lethariel", "Loreshade", "Lunasil", "Marathiel",
      "Meadowglow", "Mirthal", "Mistglade", "Moonpool", "Morrowstar", "Navaer", "Nerathil", "Northpetal", "Nymerel", "Oakenveil", "Orandel", "Pearldew",
      "Quietbough", "Rainlily", "Rillcourt", "Runesong", "Saelindor", "Selenvar", "Silverbough", "Snowpetal", "Solanthir", "Springglass", "Starlingvale", "Sunsilk",
      "Sylvanor", "Taurelion", "Thistlemoon", "Twilightrill", "Uldarien", "Valanthir", "Veilthorn", "Verdelune", "Violetdawn", "Wilderstar", "Yllanthir", "Zephyrcourt",
    ],
  },
  lightfoot_halfling: {
    first: {
      male: [
        "Corin", "Bramble", "Ello", "Milo", "Nim", "Perrin", "Albie", "Amos", "Archie", "Barney", "Benny", "Bertie", "Burl",
        "Cecil", "Clem", "Dill", "Ebb", "Errol", "Fenn", "Flick", "Freddy", "Hob", "Jem", "Moss", "Nibs", "Ollie", "Otis",
        "Pipkin", "Rufus", "Teddy", "Tobin", "Toffee", "Wilf", "Basil", "Kit", "Mallow", "Merritt", "Ned",
      ],
      female: [
        "Bess", "Clover", "Daisy", "Hattie", "Pippa", "Tansy", "Abby", "Alma", "Bea", "Blossom", "Bonnie", "Cherry", "Clary",
        "Della", "Dot", "Effie", "Elspeth", "Fern", "Flora", "Gertie", "Ginny", "Harper", "Hazel", "Holly", "Ivy", "Jessamy",
        "Lark", "Lettie", "Lottie", "Lou", "Maisie", "Maple", "Marigold", "Midge", "Millie", "Nell", "Nettie", "Nora",
        "Peony", "Poppy", "Posy", "Rosie", "Sorrel", "Tillie", "Wren", "Rue",
      ],
    },
    last: [
      "Barleybrook", "Bramblefoot", "Butterwick", "Goodbarrel", "Greenbottle", "Hilltopple", "Honeycroft", "Merrythistle", "Quickstep", "Underbough", "Warmkettle", "Willowbank",
      "Acornwell", "Applecart", "Autumnale", "Baker", "Bannock", "Beanfield", "Beechcroft", "Berrybrook", "Bluegate", "Breadbasket", "Broomhill", "Burrows",
      "Buttonhole", "Caskwell", "Chaffey", "Cherrypit", "Chiveacre", "Ciderpress", "Cloverpatch", "Cobbler", "Cotter", "Crumbcoat", "Dewberry", "Dovecote",
      "Elderbank", "Fairweather", "Farthing", "Fiddlefern", "Firstloaf", "Flaxley", "Foxburrow", "Gingersnap", "Goosebrook", "Grainhill", "Hardwick", "Hazelcup",
      "Hedgerow", "Holloway", "Hopvine", "Juneberry", "Kettleby", "Lamplow", "Linden", "Littlemore", "Mallowfield", "Meadowbrook", "Millpond", "Mintbottle",
      "Muddlebrook", "Nutbrown", "Oatcake", "Orchard", "Overhill", "Parsley", "Pearwood", "Pepperpot", "Plumwell", "Porridge", "Puddifoot", "Quince",
      "Ragwort", "Ramblegate", "Rosehip", "Saffronhill", "Shortcrust", "Sunmeadow", "Sweetgrass", "Teacup", "Tuck", "Turnipseed", "Wheatley", "Wicker",
    ],
  },
  dragonborn: {
    first: {
      male: [
        "Arjhan", "Balasar", "Ghesh", "Kriv", "Nadarr", "Aashir", "Abrax", "Arzeth", "Athrak", "Baalen", "Barash", "Brezhan",
        "Darzen", "Draxan", "Draveth", "Ekkar", "Farzesh", "Ghavar", "Grezar", "Hadrash", "Heskan", "Jhezar", "Kadrash",
        "Kezrik", "Korsh", "Krazhan", "Mazar", "Medrash", "Morzhek", "Nirzhan", "Orazek", "Orzath", "Paarash", "Rathar",
        "Ravak", "Rhazir", "Sarkesh", "Savrax", "Shadzar", "Sivrax", "Taarvek", "Tarhun", "Thazir", "Torinn", "Vaarak",
        "Vasharr", "Vezhar", "Xarash", "Yarvek", "Zevran",
      ],
      female: [
        "Daar", "Eshim", "Harann", "Jheri", "Mishann", "Sora", "Vezera", "Akesh", "Azara", "Daavra", "Ezrava", "Faarin",
        "Ghaara", "Hizra", "Irazeth", "Jhara", "Kaavra", "Khazra", "Laazir", "Larash", "Merazha", "Naaver", "Neshra", "Qirash",
        "Rezhara", "Rhiava", "Saaren", "Sharra", "Surina", "Thraava", "Urazha", "Vaarka", "Vraka", "Zarash",
      ],
    },
    last: [
      "Ashcrest", "Bronzeflare", "Daardendros", "Emberclaw", "Flintscale", "Goldspire", "Kesthazar", "Rhazekhan", "Stormfang", "Thunderspine", "Varkresh", "Zorvath",
      "Aarkhos", "Akrazor", "Amberhorn", "Arathkar", "Ashtalon", "Azrakar", "Baharash", "Blazethroat", "Brassridge", "Brimstone", "Cindercrown", "Cloudspine",
      "Copperwing", "Crimsoncrest", "Dawnscale", "Drakhamar", "Drathesh", "Dreadwing", "Duneclaw", "Embercoil", "Firemantle", "Flintspine", "Frostcrest", "Gharzeth",
      "Gildedclaw", "Glassfang", "Gorathar", "Gravelscale", "Hearthspark", "Highroar", "Hraaskel", "Ironscale", "Jardrath", "Kaldraz", "Karzheth", "Khyrax",
      "Koralash", "Lavaridge", "Lightningcrest", "Maldrash", "Moltencoil", "Morghaz", "Obsidian", "Othrakhan", "Palescale", "Pyremantle", "Quartzcrest", "Rainfang",
      "Razkesh", "Redcrest", "Rhyvara", "Rimespine", "Sablewing", "Scorchbrand", "Sekhazar", "Silverscale", "Skyrend", "Smokecoil", "Sparkmaw", "Sunspear",
      "Syraxan", "Talsketh", "Temperedclaw", "Thundercrest", "Torchscale", "Ulrazar", "Vaashkesh", "Veldrak", "Vyrakhan", "Windcrest", "Xarzeth", "Zorakh",
    ],
  },
  rock_gnome: {
    first: {
      male: [
        "Orlo", "Bix", "Fizbit", "Glim", "Nackle", "Pim", "Zook", "Bailin", "Bazz", "Bimble", "Blinn", "Boddynock", "Bunnet",
        "Chiz", "Coggle", "Dimble", "Dink", "Elliquin", "Farn", "Fizzik", "Garrick", "Gnib", "Gobbin", "Higgle", "Jib",
        "Jigget", "Kipper", "Knack", "Lemm", "Looby", "Ludo", "Moggin", "Obble", "Oggi", "Pellin", "Pock", "Quib",
        "Rollo", "Sibbin", "Snib", "Sprock", "Tidbit", "Ulli", "Yip",
      ],
      female: [
        "Fenna", "Dabble", "Lilli", "Nissa", "Tilli", "Albi", "Binzi", "Bruni", "Cassi", "Daffi", "Dandi", "Dotti", "Duvvi",
        "Fennel", "Flicki", "Frizzle", "Gilda", "Glinta", "Greeble", "Hedzi", "Ippi", "Jinxie", "Kazzi", "Kizzi", "Linni",
        "Mabbi", "Mikka", "Mink", "Nimzi", "Nix", "Nori", "Oona", "Pibli", "Poffi", "Ribbi", "Rill", "Rizzi", "Tink",
        "Wizzi", "Zella",
      ],
    },
    last: [
      "Brassbutton", "Cogwhistle", "Flintfidget", "Geargrin", "Kettlewink", "Marblemill", "Pebblerivet", "Rattlepin", "Sparkspindle", "Ticktumble", "Wheelwick", "Wobblecog",
      "Amberlens", "Axlepocket", "Bellcrank", "Bitwell", "Boltwhisk", "Bottlespinner", "Brassbuckle", "Brasswick", "Bubblepipe", "Byrnekin", "Camlever", "Chimepin",
      "Clickclack", "Clocklark", "Cogbasket", "Copperwire", "Crankhook", "Crimpnose", "Daychime", "Dialspring", "Dimplelock", "Drillbit", "Drippiston", "Dustwheel",
      "Farcog", "Ferrule", "Fiddlegear", "Finespring", "Firesprocket", "Fizztop", "Flintnib", "Gadgetwick", "Gimlet", "Glassbearing", "Glintwhistle", "Goldcaliper",
      "Grindwheel", "Hingebell", "Hushspring", "Inkspill", "Knickknack", "Knobble", "Knurl", "Latchkey", "Lensgrind", "Lightmeter", "Lockspring", "Longlever",
      "Nimblepin", "Oilwick", "Paperclip", "Pendulum", "Pipette", "Pistonfoot", "Plumbbob", "Pocketlatch", "Quickcoil", "Ratchet", "Reedwhistle", "Rumblescrew",
      "Shimwell", "Silverscrew", "Sootspark", "Springcatch", "Spurwheel", "Steamwhisk", "Tallowick", "Threadcount", "Thrumble", "Tinrivet", "Trinket", "Windup",
    ],
  },
  half_elf: {
    first: {
      male: [
        "Cailen", "Ari", "Fenris", "Isil", "Ren", "Selan", "Varis", "Adryn", "Amren", "Arlen", "Avren", "Calan", "Ceryn",
        "Dalen", "Eamon", "Elian", "Eren", "Farin", "Ilar", "Imriel", "Jalen", "Jorin", "Kieran", "Lirien", "Merris", "Nial",
        "Odel", "Salen", "Sylas", "Taelin", "Taran", "Tirian", "Verin", "Wylan", "Ylian", "Yrien",
      ],
      female: [
        "Elara", "Liora", "Miren", "Naeris", "Talia", "Alina", "Anwen", "Arlyn", "Aveline", "Bela", "Briala", "Caelia",
        "Calista", "Carys", "Dara", "Delyth", "Eira", "Elowen", "Emara", "Enna", "Eris", "Faylin", "Galenna", "Gwyn",
        "Ilona", "Irina", "Kaia", "Laeris", "Leora", "Lindenna", "Lysa", "Maela", "Maris", "Mira", "Nerys", "Nivara",
        "Oriana", "Raelin", "Raina", "Rielle", "Seren", "Siana", "Silwen", "Siona", "Tevara", "Vaila", "Viana", "Zinnia",
      ],
    },
    last: [
      "Alderwind", "Brookvale", "Evenstar", "Foxgrove", "Hawthorne", "Larkspur", "Mistwood", "Oakmere", "Riversong", "Sableleaf", "Vale", "Wintermere",
      "Albright", "Alverin", "Amberglen", "Arden", "Aspenfold", "Banks", "Bellmere", "Birchway", "Blackfern", "Blythewood", "Brightwater", "Caldwell",
      "Candlewick", "Carrick", "Clearbrook", "Clifford", "Coralin", "Crownmere", "Dale", "Dawnfield", "Delwyn", "Dewvale", "Downwood", "Driftwood",
      "Eastrill", "Elden", "Elmhurst", "Fairbough", "Fernbridge", "Fielding", "Firth", "Foxglove", "Galewood", "Glenmore", "Goldleaf", "Greenholt",
      "Greymoor", "Hartgrove", "Hayward", "Hightree", "Hollowmere", "Iver", "Juniper", "Lakewood", "Lindale", "Lorne", "Marroway", "Mead",
      "Melloren", "Mistford", "Northwind", "Oakwall", "Oriell", "Peregrine", "Rainford", "Ravenholt", "Redwillow", "Rillwood", "Rivera", "Rosethorn",
      "Sedgewick", "Shore", "Silvermere", "Snowbriar", "Springwell", "Staveley", "Stillwater", "Stonebrook", "Thornhill", "Valeron", "Wildmere", "Willowsong",
    ],
  },
  half_orc: {
    first: {
      male: [
        "Dren", "Henk", "Keth", "Ogrin", "Ront", "Thokk", "Agar", "Arruk", "Azug", "Bagrak", "Bazg", "Belg", "Borgaash",
        "Brug", "Darg", "Druk", "Dugrim", "Ekk", "Garok", "Ghor", "Grel", "Grish", "Gruum", "Hark", "Hesh", "Igar",
        "Jagar", "Karg", "Korg", "Kragh", "Kurg", "Lurg", "Mazog", "Morg", "Nesh", "Orruk", "Ragnaar", "Rokk", "Truk",
        "Ulg", "Varg", "Wargan",
      ],
      female: [
        "Baggi", "Brakka", "Grenda", "Magra", "Shura", "Vola", "Agga", "Argha", "Barka", "Chaga", "Darra", "Dorgha",
        "Ergha", "Farga", "Gesha", "Gorka", "Hagra", "Horga", "Irga", "Jorga", "Kagra", "Kasha", "Krasha", "Lagha",
        "Lokra", "Makra", "Moga", "Nagha", "Narka", "Ogha", "Raska", "Roga", "Rugha", "Shaga", "Sharn", "Skara",
        "Tagga", "Torga", "Ugra", "Urga", "Vesha", "Zogga",
      ],
    },
    last: [
      "Ashhide", "Bloodoak", "Bonecleaver", "Cragborn", "Dusttusk", "Emberjaw", "Gorevine", "Ironbrow", "Redmaw", "Ridgewalker", "Stormscar", "Wolfmark",
      "Ashridge", "Axeroot", "Barrowjaw", "Bearclaw", "Blackcairn", "Blackhide", "Boarcrest", "Boldtusk", "Bonehook", "Boulderback", "Briartusk", "Broadscar",
      "Bronzefist", "Cairnbreaker", "Cinderhide", "Cliffwalker", "Coldscar", "Craghide", "Crowmark", "Darkridge", "Deepcut", "Dirtfang", "Dogbane", "Duskmaw",
      "Emberhide", "Fellroot", "Feralridge", "Flinttooth", "Fogwalker", "Frostjaw", "Garruk", "Ghorvak", "Gravelbrow", "Greyhide", "Grimtusk", "Gromash",
      "Hardstep", "Hawkscar", "Heavyhand", "Hightusk", "Hogback", "Ironjaw", "Ironroot", "Kargath", "Knucklebone", "Mournwood", "Mudfoot", "Nighttusk",
      "Oakscar", "Orgrak", "Pinebreaker", "Proudscar", "Ravenmaw", "Redcairn", "Redtusk", "Rimeclaw", "Rockjaw", "Roughbrow", "Sandtusk", "Scarredoak",
      "Shattershield", "Skullridge", "Slatejaw", "Splitbark", "Stonetooth", "Stormhide", "Thornjaw", "Thunderhand", "Tuskbridge", "Urzag", "Whiteclaw", "Wolfscar",
    ],
  },
  tiefling: {
    first: {
      male: [
        "Iados", "Arix", "Skamos", "Adras", "Arameth", "Azazel", "Carmis", "Damarax", "Davor", "Dramas", "Erathis", "Ferox",
        "Hesper", "Karaz", "Morveth", "Orias", "Thamuz", "Valor", "Warden",
      ],
      female: [
        "Kallista", "Akra", "Amity", "Etzara", "Hope", "Zhera", "Azoria", "Bellava", "Cadence", "Charity", "Cindra",
        "Felicity", "Harmony", "Lazara", "Levena", "Lysandra", "Mercy", "Nemeia", "Patience", "Prudence", "Verity",
      ],
      neutral: [
        "Desire", "Reverie", "Riven", "Absolution", "Ambition", "Aster", "Bravery", "Candor", "Chalice", "Chorus", "Comfort",
        "Concord", "Courage", "Delight", "Discord", "Echo", "Ember", "Endeavor", "Enigma", "Excellence", "Fable", "Fate",
        "Fidelity", "Fortune", "Glory", "Grief", "Harvest", "Haven", "Honor", "Jubilee", "Malice", "Mirage", "Mirth",
        "Muse", "Nox", "Promise", "Purpose", "Resolve", "Rhapsody", "Sable", "Solace", "Temerity", "Vesper", "Zeal",
      ],
    },
    last: [
      "Ashveil", "Cinderfall", "Duskfire", "Emberglass", "Helltide", "Infernis", "Mournlight", "Nightbrand", "Sablethorn", "Smokeward", "Velkyn", "Whisperflame",
      "Acheron", "Afterlight", "Agramor", "Ashenmark", "Ashwrit", "Baleth", "Banecrest", "Blackglass", "Blazemark", "Brassseal", "Candlecroft", "Carthis",
      "Cinderlace", "Coalheart", "Crimsonveil", "Damaroth", "Darkling", "Duskvow", "Ebonmark", "Eclipse", "Emberhall", "Evenflame", "Fallowshade", "Farseal",
      "Firequill", "Furnace", "Gloamspire", "Gravemantle", "Greyflame", "Harrow", "Hearthshade", "Hellbloom", "Hexwright", "Ironseal", "Ishkar", "Karneth",
      "Khasmir", "Kindlewick", "Lavalace", "Lumen", "Malzareth", "Marrowglass", "Midnight", "Morrowash", "Netherlain", "Nightcord", "Noctis", "Obsidianveil",
      "Omen", "Palespark", "Pyrelight", "Rainash", "Ravenflame", "Redgloam", "Rhazal", "Sarkoth", "Scarletbrand", "Shadowsmith", "Silkwhisper", "Sinder",
      "Sootveil", "Soulglass", "Sulfurcliff", "Sunless", "Tarnis", "Tenebros", "Thornseal", "Umberveil", "Vhalor", "Wellsmoke", "Witchwick", "Zarathis",
    ],
  },
};

function pick(names: readonly string[]): string {
  return names[Math.floor(Math.random() * names.length)];
}

export function randomCharacterName(lineage: Lineage["key"], gender: CharacterGender, previousName?: string): string {
  const { first, last } = characterNamePools[lineage];
  const previousParts = previousName?.trim().toLowerCase().split(/\s+/u) ?? [];
  const firstName = pick(first[gender].filter((name) => name.toLowerCase() !== previousParts[0]));
  const lastName = pick(last.filter((name) => name.toLowerCase() !== previousParts.at(-1)));
  return `${firstName} ${lastName}`;
}
