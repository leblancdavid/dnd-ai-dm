interface CampaignTemplate {
  id: string;
  name: string;
  setting: string;
  tone: string;
  premise: string;
}

export const CAMPAIGN_TEMPLATE_GROUPS: { name: string; templates: CampaignTemplate[] }[] = [
  {
    name: "Christmas",
    templates: [
      {
        id: "missing-christmas-star", name: "The Missing Christmas Star",
        setting: "Snowbound Hollybrook on Christmas Eve", tone: "Cozy, whimsical, and hopeful",
        premise: "Start with sweet bread and neighbors in the bakery. Exploring the bakery reveals soot drawn into the oven; visiting the square reveals the missing star and Holly Teacup's red bow. Either lead can come first. Ask locals how the star guides the midnight sleigh. Compare a carol with cold hearth marks to recover the lantern relay. At the toy workshop learn why Dotti borrowed the star for Pip and what feeds the soot creature. Relighting the relay and returning the star have different costs.",
      },
    ],
  },
  {
    name: "Roads, rivers, and frontiers",
    templates: [
      {
        id: "last-ferry", name: "The Last Ferry",
        setting: "A ferry town at the edge of a rising inland sea", tone: "Hopeful and urgent",
        premise: "The ferry can carry one more load before the current takes its landing. Stranded families need passage, and the far bank needs the pump that will keep its shelter dry. Begin on the loading ramp as the moorings start to slip.",
      },
      {
        id: "roads-of-shade", name: "Roads of Shade",
        setting: "Salt flats crossed by caravans under enormous linen sails", tone: "Sun-baked and resourceful",
        premise: "A salt road only holds its shape while shaded. At a caravan junction, a torn sail leaves enough cloth to keep one of two roads intact: the route to a cistern or the road a late caravan is counting on.",
      },
      {
        id: "winter-pass", name: "A Pass for Winter",
        setting: "A mountain pass shared by two rival valleys", tone: "Tense and humane",
        premise: "Both valleys rely on the same avalanche bell. During the annual crossing, it rings from the wrong slope. Teams start clearing opposite roads, each convinced the other is about to bury them.",
      },
      {
        id: "orchard-border", name: "The Orchard Border",
        setting: "A frontier where walking orchards redraw the border each spring", tone: "Warm and quietly uncanny",
        premise: "This year's orchard has stopped on a bridge and put down roots. Two villages arrive for the same harvest, while the beekeeper who can coax it away insists on moving the hives first.",
      },
      {
        id: "river-uphill", name: "When the River Ran Up",
        setting: "Terraced farms along a river that reverses at sunset", tone: "Rustic and mysterious",
        premise: "The river turns early during the planting feast. Seed barges drift toward the falls, and the lockkeepers can divert them only by flooding the district that supplied the seed.",
      },
    ],
  },
  {
    name: "Cities and intrigue",
    templates: [
      {
        id: "borrowed-bells", name: "The City of Borrowed Bells",
        setting: "A floating city above an endless storm", tone: "Heroic and windswept",
        premise: "Lift cables stay taut while their bells ring. When a clapper cracks during a clinic crossing, a water crew offers its spare, but lending it strands the platform that brings fresh water to the lower city.",
      },
      {
        id: "parliament-of-doors", name: "The Parliament of Doors",
        setting: "A city whose public doors change destinations by vote", tone: "Playful and politically sharp",
        premise: "The morning vote sends a hospital entrance to a locked ballroom. Start at a crowded polling arch: the ballroom staff want their own door back, and a dock ward needs the same vote to reopen its evacuation route.",
      },
      {
        id: "ink-republic", name: "The Ink Republic",
        setting: "A canal city where public records are printed on living paper", tone: "Wry and investigative",
        premise: "On the day rents come due, the city's address book sprouts legs and walks into the canal. Tenants want their addresses back; others see a rare chance to escape debts recorded against the wrong houses.",
      },
      {
        id: "second-sun", name: "Under the Second Sun",
        setting: "An underground city lit by a rotating mirror above its squares", tone: "Noir and claustrophobic",
        premise: "The noon mirror stops on an abandoned square, illuminating a street that was officially bricked up years ago. Residents inside want the light left on, while the growers need it redirected before their crop goes cold.",
      },
      {
        id: "mask-exchange", name: "The Mask Exchange",
        setting: "A theater district where masks can lend their wearers a reputation", tone: "Flamboyant and mischievous",
        premise: "At a costume swap, a new apprentice puts on the mask of a disgraced magistrate and is immediately recognized by the crowd. The actor it belongs to needs it for tonight's show; a witness begs for one hour to ask it questions.",
      },
    ],
  },
  {
    name: "Wilds and forgotten places",
    templates: [
      {
        id: "forest-of-borrowed-paths", name: "The Forest of Borrowed Paths",
        setting: "A forest that rearranges its footpaths every night", tone: "Quietly haunting",
        premise: "Waykeepers convince paths to stay by walking them and telling true stories. At a trail supper, the only path to the winter store begins to move while a new path opens toward a hamlet long thought abandoned.",
      },
      {
        id: "whale-road", name: "Up the Whale Road",
        setting: "Cloud islands visited by migrating sky whales", tone: "Wonder-filled and adventurous",
        premise: "At a cloud harbor, one whale stops singing and drifts away with the season's last seed cargo. The crew wants to unload it; a traveler recognizes the lost song as a warning that the usual anchorage is unsafe.",
      },
      {
        id: "reef-archive", name: "The Reef Archive",
        setting: "A drowned library reachable from a reef at low tide", tone: "Reflective and eerie",
        premise: "An unusually low tide opens two sealed galleries for the first time in decades. Families want the names washed from their memorials; navigators need charts of a newly exposed passage before the tide turns.",
      },
      {
        id: "grazing-mountains", name: "Where Mountains Graze",
        setting: "An upland pasture of hills that walk at dawn", tone: "Earthy and awe-struck",
        premise: "A village's grazing hill won't rise, and the next hill is already moving into its path. Begin among the morning shepherds as some try to lure it up and others ask the party to help move the village instead.",
      },
      {
        id: "ember-garden", name: "The Ember Garden",
        setting: "An old observatory overrun by plants that bloom by firelight", tone: "Melancholy and luminous",
        premise: "During a guided night climb, the plants open before anyone lights a lamp. Their roots are lifting the observatory floor, including both a working telescope and the signal staircase the climbers need to get back down.",
      },
    ],
  },
  {
    name: "Cozy, comic, and strange",
    templates: [
      {
        id: "midnight-market", name: "The Midnight Market",
        setting: "A night market that visits a different village every moon", tone: "Cozy and mischievous",
        premise: "At the market's opening auction, a stall trades away tomorrow morning by mistake. The baker needs dawn for the first batch, the watch wants it held until a search is over, and the auctioneer is already closing up.",
      },
      {
        id: "little-storms", name: "A Cup of Weather",
        setting: "A hillside town where tea shops brew local weather", tone: "Whimsical and warm",
        premise: "At the spring tasting, a kettle pours three days of rain into the wrong watershed. The gardeners want to keep it, but the riverside festival will wash out unless someone moves the cloud or changes the festivities.",
      },
      {
        id: "mail-dragon", name: "Return to Sender",
        setting: "A mail route flown by small, opinionated dragons", tone: "Fast and funny",
        premise: "A mail dragon refuses to deliver the bag because two letters give opposite instructions and both smell like its handler. Start on its crowded perch while the recipients argue over which delivery has to go out before dusk.",
      },
      {
        id: "hundred-keys", name: "The Hundred Keys",
        setting: "A guesthouse whose rooms travel to different towns overnight", tone: "Gentle and curious",
        premise: "At breakfast, a guesthouse key opens onto a village in the middle of its bell festival. The locals want the doorway left open for a reunion, while guests due home tonight need the room to move as scheduled.",
      },
      {
        id: "cloud-fair", name: "The Great Cloud Fair",
        setting: "A fairground of tethered clouds above a farming district", tone: "Bright and exuberant",
        premise: "The prize cloud breaks its tether before judging and drifts toward dry fields. The growers would happily let it rain. The children still on its carousel would rather the party find a way to bring it down gently.",
      },
    ],
  },
  {
    name: "Gothic and uncanny",
    templates: [
      {
        id: "unlit-coast", name: "The Unlit Coast",
        setting: "A fogbound coast where lighthouses burn saved memories", tone: "Gothic and mournful",
        premise: "At a lighthouse vigil, the keeper recognizes a memory slated for the flame as the only surviving account of a disputed wreck. A relief boat is already sounding for the light outside.",
      },
      {
        id: "month-of-silence", name: "The Month of Silence",
        setting: "A walled monastery that stores sound in glazed jars", tone: "Restrained and unsettling",
        premise: "During a silent meal, a jar cracks and a voice announces tomorrow's bell has already rung. One group wants the remaining jars sealed; another needs them opened to learn why the outer gate has stopped answering.",
      },
      {
        id: "sleepless-house", name: "The Sleepless House",
        setting: "A manor where rooms remember the dreams of their occupants", tone: "Intimate and eerie",
        premise: "At a winter dinner, the pantry door opens into a cook's recurring dream. The cook wants it shut before the guests see more, but the dream offers a safe route to a wing the snow has cut off.",
      },
      {
        id: "tide-of-names", name: "A Tide of Names",
        setting: "A harbor where the dead are remembered by lanterns floated to sea", tone: "Tender and uncanny",
        premise: "During the lantern launch, one light drifts upstream and spells a living person's name. The harbor steward wants to send it out before the tide turns; the person named asks the party to follow it inland.",
      },
      {
        id: "ash-snow", name: "Ash in the Snow",
        setting: "A mining town where footprints remain visible through every snowfall", tone: "Bleak and suspenseful",
        premise: "Fresh footprints cross the square but stop at the town's only heated shelter. Some residents want to follow the tracks warming in reverse; others need help keeping the shelter open as fear drives people to bar the doors.",
      },
    ],
  },
  {
    name: "Mythic and high adventure",
    templates: [
      {
        id: "giant-inheritance", name: "The Giant's Inheritance",
        setting: "Villages built on the stone terraces of a sleeping giant", tone: "Mythic and compassionate",
        premise: "During a spring repair, the giant opens one hand and reveals a riverbed beneath the village. The millers want to channel it; the terrace builders warn that the water will reach the giant's other sleeping hand.",
      },
      {
        id: "eclipse-regatta", name: "The Eclipse Regatta",
        setting: "An archipelago where ships sail moonlight during an eclipse", tone: "Swashbuckling and bright",
        premise: "At the starting line, the first boat casts two shadows going in opposite directions. One leads to an outdated finish marker; the other points to an island that will lose its only supply boat if the racers follow the old course.",
      },
      {
        id: "thunder-train", name: "The Thunder Train",
        setting: "A rune railway across a plain of roaming thunderstorms", tone: "Pulpy and kinetic",
        premise: "A storm overtakes the train during a water stop and charges its engine beyond what the next bridge can bear. The crew can bleed power into a nearby farm grid, but its keepers insist someone open the old circuit first.",
      },
      {
        id: "sunken-crown", name: "The Sunken Crown",
        setting: "A chain of tidal forts whose gates open at different water levels", tone: "Bold and salt-stung",
        premise: "During a public inspection, a rising fort reveals a seam that admits both fresh water and seawater. Fishers want to leave it open for the spawning run; the keeper needs it closed to keep the fort's granary dry.",
      },
      {
        id: "sky-of-paper", name: "A Sky of Paper",
        setting: "A plateau where written promises become ribbons of cloud", tone: "Earnest and wondrous",
        premise: "At a renewal ceremony, two towns discover their promises are dragging a rain cloud in opposite directions. Start where the clouds knot, as farmers from both towns arrive with proof they were promised the first rain.",
      },
    ],
  },
];

export const CAMPAIGN_TEMPLATES = CAMPAIGN_TEMPLATE_GROUPS.flatMap(({ templates }) => templates);

export const ATMOSPHERE_IDEAS = [
  "Bright and adventurous", "Cozy and low-stakes", "Darkly comic", "Dreamlike and surreal",
  "Eerie and slow-burning", "Gothic and mournful", "Grim and dangerous", "Heroic and hopeful",
  "Intimate and bittersweet", "Playful and mischievous", "Pulpy and fast-paced", "Quietly haunting",
  "Swashbuckling and bold", "Tense and political", "Whimsical and strange", "Wondrous and mythic",
];
