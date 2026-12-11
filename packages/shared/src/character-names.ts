import type { Lineage } from "./index";

export const characterNamePools = {
  human: {
    first: [
      "Alden", "Bryn", "Cora", "Darian", "Elin", "Gareth", "Iona", "Kaelen", "Mara", "Nessa", "Rowan", "Tavin",
      "Adela", "Alaric", "Amabel", "Anselm", "Audra", "Bastien", "Beatrix", "Beren", "Cedric", "Celia", "Clovis", "Damaris",
      "Dorian", "Edric", "Elodie", "Emrys", "Etta", "Felix", "Fia", "Florian", "Galen", "Gisela", "Hadrien", "Hester",
      "Idris", "Imogen", "Isolde", "Jarek", "Jessa", "Jory", "Kasim", "Kezia", "Leander", "Leonie", "Lina", "Lucan",
      "Maelis", "Marek", "Marisol", "Matteo", "Merryn", "Nadia", "Nahla", "Nikol", "Odelia", "Oren", "Pavel", "Petra",
      "Quentin", "Rafi", "Rhea", "Ronan", "Sabine", "Samira", "Silas", "Soren", "Tamsin", "Tarek", "Tess", "Tomas",
      "Una", "Vera", "Yara", "Zaid", "Asha", "Ciro", "Farah", "Hana", "Ines", "Luz", "Naveen", "Yusuf",
    ],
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
    first: [
      "Bera", "Brom", "Dagna", "Dorrin", "Edda", "Fritha", "Gundra", "Hrold", "Kelda", "Orik", "Torvik", "Yrsa",
      "Albrik", "Alfhild", "Arnbjorn", "Aska", "Audun", "Barda", "Bergit", "Birna", "Bodil", "Bolgar", "Borga", "Brand",
      "Brynja", "Dagrim", "Dagnaar", "Dalk", "Disa", "Dolgrun", "Dotta", "Durnan", "Eirik", "Eldri", "Erna", "Eskil",
      "Faldrik", "Fressa", "Finngar", "Frigg", "Garda", "Garim", "Gerda", "Gisli", "Gorm", "Greta", "Grimnir", "Gudrun",
      "Halda", "Hallvard", "Hegga", "Helgund", "Hilda", "Hjort", "Holgar", "Hulda", "Ingvar", "Jorunn", "Kargan", "Karna",
      "Korrun", "Leif", "Lodur", "Magda", "Marn", "Molda", "Morgran", "Njal", "Ragna", "Ragnvald", "Runa", "Sigrid",
      "Skaldi", "Sten", "Svana", "Thora", "Thrain", "Ulfar", "Unafrid", "Urd", "Valda", "Vigdis", "Yngvar", "Yngvi",
    ],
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
    first: [
      "Aelar", "Caelir", "Elaris", "Faelwen", "Ilyara", "Laerith", "Lethiel", "Maereth", "Nuala", "Saelorn", "Thalanil", "Vaelis",
      "Adanwe", "Aerandir", "Ailune", "Alentha", "Althir", "Amariel", "Ancalen", "Aranel", "Arannis", "Aredhel", "Asterin", "Avariel",
      "Belarion", "Caladyn", "Celeth", "Ciryen", "Daelen", "Dorlian", "Eilinel", "Elaith", "Elenvar", "Eloweth", "Eryndor", "Ethiriel",
      "Faenor", "Felariel", "Galendir", "Gwyneira", "Haelias", "Halaeth", "Idril", "Ithara", "Ivorel", "Lairiel", "Lanther", "Lorien",
      "Luneth", "Mellonar", "Merien", "Mithren", "Naevys", "Neldor", "Nimriel", "Nymira", "Olaeth", "Orilune", "Raelith", "Rilion",
      "Salith", "Selanar", "Silvar", "Syraleth", "Taerion", "Telari", "Thessiel", "Tiravel", "Ulara", "Uthir", "Valanthe", "Vesryn",
      "Viranel", "Wynlith", "Yllara", "Yvaine", "Zelanth", "Zephyrel", "Caerwyn", "Eirlys", "Lunara", "Rhoswen", "Solas", "Tavriel",
    ],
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
    first: [
      "Bess", "Bramble", "Clover", "Corin", "Daisy", "Ello", "Hattie", "Milo", "Nim", "Perrin", "Pippa", "Tansy",
      "Abby", "Albie", "Alma", "Amos", "Archie", "Barney", "Bea", "Benny", "Bertie", "Blossom", "Bonnie", "Burl",
      "Cecil", "Cherry", "Clary", "Clem", "Della", "Dill", "Dot", "Ebb", "Effie", "Elspeth", "Errol", "Fenn",
      "Fern", "Flick", "Flora", "Freddy", "Gertie", "Ginny", "Harper", "Hazel", "Hob", "Holly", "Ivy", "Jem",
      "Jessamy", "Lark", "Lettie", "Lottie", "Lou", "Maisie", "Maple", "Marigold", "Midge", "Millie", "Moss", "Nell",
      "Nettie", "Nibs", "Nora", "Ollie", "Otis", "Peony", "Pipkin", "Poppy", "Posy", "Rosie", "Rufus", "Sorrel",
      "Teddy", "Tillie", "Tobin", "Toffee", "Wilf", "Wren", "Basil", "Kit", "Mallow", "Merritt", "Ned", "Rue",
    ],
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
    first: [
      "Arjhan", "Balasar", "Daar", "Eshim", "Ghesh", "Harann", "Jheri", "Kriv", "Mishann", "Nadarr", "Sora", "Vezera",
      "Aashir", "Abrax", "Akesh", "Arzeth", "Athrak", "Azara", "Baalen", "Barash", "Brezhan", "Daavra", "Darzen", "Draxan",
      "Draveth", "Ekkar", "Ezrava", "Faarin", "Farzesh", "Ghaara", "Ghavar", "Grezar", "Hadrash", "Heskan", "Hizra", "Irazeth",
      "Jhara", "Jhezar", "Kaavra", "Kadrash", "Kezrik", "Khazra", "Korsh", "Krazhan", "Laazir", "Larash", "Mazar", "Medrash",
      "Merazha", "Morzhek", "Naaver", "Neshra", "Nirzhan", "Orazek", "Orzath", "Paarash", "Qirash", "Rathar", "Ravak", "Rezhara",
      "Rhazir", "Rhiava", "Saaren", "Sarkesh", "Savrax", "Shadzar", "Sharra", "Sivrax", "Surina", "Taarvek", "Tarhun", "Thazir",
      "Thraava", "Torinn", "Urazha", "Vaarak", "Vaarka", "Vasharr", "Vezhar", "Vraka", "Xarash", "Yarvek", "Zarash", "Zevran",
    ],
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
    first: [
      "Bix", "Dabble", "Fenna", "Fizbit", "Glim", "Lilli", "Nackle", "Nissa", "Orlo", "Pim", "Tilli", "Zook",
      "Albi", "Bailin", "Bazz", "Bimble", "Binzi", "Blinn", "Boddynock", "Bruni", "Bunnet", "Cassi", "Chiz", "Coggle",
      "Daffi", "Dandi", "Dimble", "Dink", "Dotti", "Duvvi", "Elliquin", "Farn", "Fennel", "Fizzik", "Flicki", "Frizzle",
      "Garrick", "Gilda", "Glinta", "Gnib", "Gobbin", "Greeble", "Hedzi", "Higgle", "Ippi", "Jib", "Jigget", "Jinxie",
      "Kazzi", "Kipper", "Kizzi", "Knack", "Lemm", "Linni", "Looby", "Ludo", "Mabbi", "Mikka", "Mink", "Moggin",
      "Nimzi", "Nix", "Nori", "Obble", "Oggi", "Oona", "Pellin", "Pibli", "Pock", "Poffi", "Quib", "Ribbi",
      "Rill", "Rizzi", "Rollo", "Sibbin", "Snib", "Sprock", "Tidbit", "Tink", "Ulli", "Wizzi", "Yip", "Zella",
    ],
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
    first: [
      "Ari", "Cailen", "Elara", "Fenris", "Isil", "Liora", "Miren", "Naeris", "Ren", "Selan", "Talia", "Varis",
      "Adryn", "Alina", "Amren", "Anwen", "Arlen", "Arlyn", "Aveline", "Avren", "Bela", "Briala", "Caelia", "Calan",
      "Calista", "Carys", "Ceryn", "Dalen", "Dara", "Delyth", "Eamon", "Eira", "Elian", "Elowen", "Emara", "Enna",
      "Eren", "Eris", "Farin", "Faylin", "Galenna", "Gwyn", "Ilar", "Ilona", "Imriel", "Irina", "Jalen", "Jorin",
      "Kaia", "Kieran", "Laeris", "Leora", "Lindenna", "Lirien", "Lysa", "Maela", "Maris", "Merris", "Mira", "Nerys",
      "Nial", "Nivara", "Odel", "Oriana", "Raelin", "Raina", "Rielle", "Salen", "Seren", "Siana", "Silwen", "Siona",
      "Sylas", "Taelin", "Taran", "Tevara", "Tirian", "Vaila", "Verin", "Viana", "Wylan", "Ylian", "Yrien", "Zinnia",
    ],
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
    first: [
      "Baggi", "Brakka", "Dren", "Grenda", "Henk", "Keth", "Magra", "Ogrin", "Ront", "Shura", "Thokk", "Vola",
      "Agar", "Agga", "Argha", "Arruk", "Azug", "Bagrak", "Barka", "Bazg", "Belg", "Borgaash", "Brug", "Chaga",
      "Darg", "Darra", "Dorgha", "Druk", "Dugrim", "Ekk", "Ergha", "Farga", "Garok", "Gesha", "Ghor", "Gorka",
      "Grel", "Grish", "Gruum", "Hagra", "Hark", "Hesh", "Horga", "Igar", "Irga", "Jagar", "Jorga", "Kagra",
      "Karg", "Kasha", "Korg", "Kragh", "Krasha", "Kurg", "Lagha", "Lokra", "Lurg", "Makra", "Mazog", "Moga",
      "Morg", "Nagha", "Narka", "Nesh", "Ogha", "Orruk", "Ragnaar", "Raska", "Roga", "Rokk", "Rugha", "Shaga",
      "Sharn", "Skara", "Tagga", "Torga", "Truk", "Ugra", "Ulg", "Urga", "Varg", "Vesha", "Wargan", "Zogga",
    ],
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
    first: [
      "Akra", "Amity", "Arix", "Desire", "Etzara", "Hope", "Iados", "Kallista", "Reverie", "Riven", "Skamos", "Zhera",
      "Absolution", "Adras", "Ambition", "Arameth", "Aster", "Azazel", "Azoria", "Bellava", "Bravery", "Cadence", "Candor", "Carmis",
      "Chalice", "Charity", "Chorus", "Cindra", "Comfort", "Concord", "Courage", "Damarax", "Davor", "Delight", "Discord", "Dramas",
      "Echo", "Ember", "Endeavor", "Enigma", "Erathis", "Excellence", "Fable", "Fate", "Felicity", "Ferox", "Fidelity", "Fortune",
      "Glory", "Grief", "Harmony", "Harvest", "Haven", "Hesper", "Honor", "Jubilee", "Karaz", "Lazara", "Levena", "Lysandra",
      "Malice", "Mercy", "Mirage", "Mirth", "Morveth", "Muse", "Nemeia", "Nox", "Orias", "Patience", "Promise", "Prudence",
      "Purpose", "Resolve", "Rhapsody", "Sable", "Solace", "Temerity", "Thamuz", "Valor", "Verity", "Vesper", "Warden", "Zeal",
    ],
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
} satisfies Record<Lineage["key"], { first: string[]; last: string[] }>;

function pick(names: readonly string[]): string {
  return names[Math.floor(Math.random() * names.length)];
}

export function randomCharacterName(lineage: Lineage["key"], previousName?: string): string {
  const { first, last } = characterNamePools[lineage];
  const previousParts = previousName?.trim().toLowerCase().split(/\s+/u) ?? [];
  const firstName = pick(first.filter((name) => name.toLowerCase() !== previousParts[0]));
  const lastName = pick(last.filter((name) => name.toLowerCase() !== previousParts.at(-1)));
  return `${firstName} ${lastName}`;
}
