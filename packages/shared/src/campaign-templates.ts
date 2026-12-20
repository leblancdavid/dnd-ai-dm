interface CampaignTemplateDraft {
  id: string;
  name: string;
  setting: string;
  tone: string;
  opening: string;
  causeAndClues: string;
  progression: string;
  payoff: string;
}

// Each hook leads to evidence, a consequential choice, and a visible result.
// These are private drafting notes; the generator reveals them through play.
export const CHRISTMAS_STORIES = [
      {
        id: "missing-christmas-star", name: "The Missing Christmas Star",
        setting: "Snowbound Hollybrook on Christmas Eve", tone: "Cozy, whimsical, and hopeful",
        opening: "Open in Clem's bakery. Soot defies the draft; tracks from the empty star post lead to Dotti's shop.",
        causeAndClues: "A storm snuffed the hearth lantern. A carol and soot hint how to relight it. Dotti borrowed the star to warm Pip, her clockwork toy.",
        progression: "Dotti, Pip and the star are at the shop's hearth lantern. Soot sprites fight to keep their stolen heat. Afterward set the lamp to guide the sleigh now or warm Pip first.",
        payoff: "Show the cost to Pip or the sleigh and what Dotti does next.",
      },
      {
        id: "midnight-sleigh-express", name: "The Midnight Sleigh Express",
        setting: "A mountain railway that delivers Christmas parcels by starlight", tone: "Swashbuckling and bold",
        opening: "The lead sleigh vanished into a tunnel. Its bell rings in the caboose.",
        causeAndClues: "A retired switch spirit rang it to flag a village missing from the map. Tags and runner marks lead to the loaded sleigh at the points.",
        progression: "Fight runaway snowplows there. Throwing the switch launches the driverless sleigh down a shortcut that costs half the load or over the slow pass after dawn.",
        payoff: "The spirit at the points reads the village's wired receipt and updates the map.",
      },
      {
        id: "gingerbread-uprising", name: "The Gingerbread Uprising",
        setting: "A city square hosting a Christmas gingerbread fair", tone: "Playful and mischievous",
        opening: "A gingerbread castle stomps in the fair hall, blocking the ovens!",
        causeAndClues: "Wish sugar woke the exhibits. Crumbs and the judges' menu show why the gingerbread folk fear the midnight tasting.",
        progression: "The mayor stays in the hall throughout. Fight enchanted cutters there. The mayor replaces tasting with a parade. House the castle on the dance floor, losing winter dances, or on bakery tables, losing the pie fair.",
        payoff: "Later, show the castle leading the parade every Christmas morning.",
      },
      {
        id: "last-carol-at-frostgate", name: "The Last Carol at Frostgate",
        setting: "A cliffside abbey where Christmas carols carry out to sea", tone: "Eerie and slow-burning",
        opening: "A voice from an empty choir stall sings a verse no one remembers, and harbor lights go out.",
        causeAndClues: "An omitted verse used to guide a ghost ship home. The scraped hymnbook and a sailor's grave marker preserve different lines of it.",
        progression: "Fight the hungry echoes at the twin horns. The cantor there knows both lines by heart. Play the verse on one horn to guide the ghosts or the other to guide the fishing fleet.",
        payoff: "Show who reaches the harbor and whose names the choir sings next year.",
      },
      {
        id: "reindeer-on-strike", name: "The Reindeer Are on Strike",
        setting: "A flying reindeer depot above a snow-covered forest", tone: "Fast and funny",
        opening: "The depot radio crackles. “The reindeer locked the runway! They're demanding snack breaks!”",
        causeAndClues: "A chart and icy feed buckets reveal the missing rest stops.",
        progression: "The team and pilot wait on the runway with a loaded sleigh. Fight clockwork substitutes. Press hills or islands on the flight board. Either button restores rest stops and sends the pilot to deliver gifts before the squall.",
        payoff: "The pilot radios back who got gifts, who waits and next year's change.",
      },
      {
        id: "gift-of-thaw", name: "The Gift of the Thaw",
        setting: "A snowbound valley with a frozen orchard and a Christmas market", tone: "Intimate and bittersweet",
        opening: "From the market stalls, see ornaments thaw around a gift rooted at the orchard hearth.",
        causeAndClues: "The guardian packed spring warmth inside. Its tag and budding branches show where the heat belongs.",
        progression: "At the hearth, win the guardian's trust and fight frost thieves. Families shelter here already. Open the gift in place to warm them tonight or send its heat down the roots against a late frost.",
        payoff: "Show who shares their fire and what blooms in spring.",
      },
      {
        id: "snow-globe-heist", name: "The Snow Globe Heist",
        setting: "A Christmas market tucked inside a giant snow globe", tone: "Pulpy and fast-paced",
        opening: "A huge hand lifts the globe. The market tilts. Snow buries the fountain but leaves paths clear.",
        causeAndClues: "A collector stole the globe. Snow traces a crack in its base. A label names the seal keeping the market inside.",
        progression: "Fight wind-up guards. The key levels the globe in captivity or opens a voice tube. Through it the mayor trades a song for return; the collector agrees and sets it level back home.",
        payoff: "Show where the market opens on Christmas morning and who visits.",
      },
      {
        id: "twelve-nights-of-christmas", name: "The Twelve Nights That Wouldn't End",
        setting: "A riverside village lit by floating Christmas candles", tone: "Dreamlike and surreal",
        opening: "At midnight the same Christmas toast begins again, but a candle drifts farther downstream.",
        causeAndClues: "The lamplighter wished away a farewell. Shorter candles and a half-written letter show what the loop hasn't reset.",
        progression: "Fight wax doubles at the pier. The lamplighter's friend pilots the ferry. The departure bell releases the rope to sail now. The encore bell delays sailing a tide for one last goodbye.",
        payoff: "Show their parting words across the rail and what changes each morning.",
      },
      {
        id: "nutcracker-night-watch", name: "The Nutcracker Night Watch",
        setting: "A toy workshop where carved figures wake at midnight on Christmas Eve", tone: "Heroic and hopeful",
        opening: "Nutcrackers sound the alarm. The last bundle is gone! Something scratches inside the wall.",
        causeAndClues: "Soot and slips lead to the packing room. An open note on the final controls says mice took the bundle to draw attention to their stranded gifts.",
        progression: "Fight rogue sweepers. Start option one with what the note says. Spend the last spring to bag both loads and lose the alarm or power it while two local sorters bag both by dawn.",
        payoff: "Show the cost and who shares the next watch.",
      },
    ] as const satisfies readonly CampaignTemplateDraft[];

export type ChristmasStoryId = typeof CHRISTMAS_STORIES[number]["id"];

const templateGroups: { name: string; templates: readonly CampaignTemplateDraft[] }[] = [
  {name:"Christmas",templates:CHRISTMAS_STORIES},
  {
    name: "Roads, rivers, and frontiers",
    templates: [
      {
        id: "last-ferry", name: "The Last Ferry",
        setting: "A ferry town at the edge of a rising inland sea", tone: "Hopeful and urgent",
        opening: "Begin on the ferry ramp as the moorings slip. Families and a shelter pump wait to board.",
        causeAndClues: "A failed spillway sent the current through town. A watch report and gouges on the pilings reveal a back eddy.",
        progression: "Plot one last passage through the eddy. Choose whether to carry more families or take the heavy pump; a rival crew tries to seize the ferry for its own bank.",
        payoff: "Show who reaches shelter and whether the shelter stays dry.",
      },
      {
        id: "roads-of-shade", name: "Roads of Shade",
        setting: "Salt flats crossed by caravans under enormous linen sails", tone: "Sun-baked and resourceful",
        opening: "At a caravan junction, a torn linen sail leaves two salt roads crumbling in the sun.",
        causeAndClues: "A dust squall snapped a worn spar. Find salt dust on the old break and learn from a teamster how to rig the remaining cloth.",
        progression: "Rig shade for the cistern road or the road a late caravan needs. A rival caravan stakes out the shared rigging to force its own route.",
        payoff: "Show whose wagons reach safety and who must share their water.",
      },
      {
        id: "winter-pass", name: "A Pass for Winter",
        setting: "A mountain pass shared by two rival valleys", tone: "Tense and humane",
        opening: "During the annual crossing, the shared avalanche bell rings from the wrong slope.",
        causeAndClues: "An old counterweight shifted in the thaw. Its scrape marks and both teams' reports show the bell is warning of the opposite slope.",
        progression: "Trace the pull before closing a road. The crew already clearing it tries to stop the closure, fearing its people will be stranded; choose whose crossing to secure first.",
        payoff: "Show where the snow falls and which party makes it home.",
      },
      {
        id: "orchard-border", name: "The Orchard Border",
        setting: "A frontier where walking orchards redraw the border each spring", tone: "Warm and quietly uncanny",
        opening: "A walking orchard roots itself on a bridge as two villages arrive for the harvest.",
        causeAndClues: "Floodwater washed away its usual rooting ground. Fresh silt and the beekeeper's account show it followed its hives to the bridge.",
        progression: "Find a dry site, then choose which bank gets the hives. Moving them wakes the orchard's thorny guardian roots; moving the orchard safely means protecting the hives.",
        payoff: "Show where it takes root, who gathers fruit, and whether the bridge reopens.",
      },
      {
        id: "river-uphill", name: "When the River Ran Up",
        setting: "Terraced farms along a river that reverses at sunset", tone: "Rustic and mysterious",
        opening: "During the planting feast, seed barges start drifting toward the falls.",
        causeAndClues: "A failed upstream gate made the river turn early. The lockkeeper's log and a reversed float show which sluices can redirect it.",
        progression: "Trace the new flow, then choose between flooding the seed district to save the cargo or cutting barges loose to keep the water out. Barge guards resist losing the seed.",
        payoff: "Show which homes stay dry and what the farms have left to plant.",
      },
    ],
  },
  {
    name: "Cities and intrigue",
    templates: [
      {
        id: "borrowed-bells", name: "The City of Borrowed Bells",
        setting: "A floating city above an endless storm", tone: "Heroic and windswept",
        opening: "A lift bell goes silent mid-crossing with clinic patients aboard.",
        causeAndClues: "Storm grit cracked its clapper. The fracture and a rigger's pitch test show the water platform's spare will fit.",
        progression: "Confirm the fit, then choose whether to borrow the spare or tow the clinic lift from the water platform. The salvage crew already hauling on the silent lift tries to claim it.",
        payoff: "Show who reaches the clinic and what reaches the lower city's taps.",
      },
      {
        id: "parliament-of-doors", name: "The Parliament of Doors",
        setting: "A city whose public doors change destinations by vote", tone: "Playful and politically sharp",
        opening: "At a crowded polling arch, the hospital entrance opens into a locked ballroom.",
        causeAndClues: "A clerk reused an old ballot seal. Compare the tally with the ballroom doorplate to learn which routes share its address.",
        progression: "Prove the mix-up to reopen the vote. Choose whether to restore the hospital route or the dock ward's evacuation door first as ballot enforcers try to seize the tally.",
        payoff: "Follow a patient or an evacuee through the door the party restores.",
      },
      {
        id: "ink-republic", name: "The Ink Republic",
        setting: "A canal city where public records are printed on living paper", tone: "Wry and investigative",
        opening: "On rent day, the living address book walks into the canal.",
        causeAndClues: "A collector wrote debts under the wrong houses, making the book try to wash its pages clean. Compare tenants' receipts with the ink trail.",
        progression: "Work out how to call the book back, then choose between drying it quickly or keeping it wet long enough to erase false debts. The collector sends agents for the original pages.",
        payoff: "Show who can go home and which debts survive.",
      },
      {
        id: "second-sun", name: "Under the Second Sun",
        setting: "An underground city lit by a rotating mirror above its squares", tone: "Noir and claustrophobic",
        opening: "The noon mirror stops and lights a street said to have been bricked up.",
        causeAndClues: "Residents wedged the mirror to melt ice choking their air shaft. Frost on the vent and tool marks at the pivot corroborate their account.",
        progression: "Find usable mirror angles, then choose whether to keep thawing the vent or redirect light to the growers. The crew sent to seal the street moves in when the wedge is lifted.",
        payoff: "Show which homes breathe freely and what the growers can harvest.",
      },
      {
        id: "mask-exchange", name: "The Mask Exchange",
        setting: "A theater district where masks can lend their wearers a reputation", tone: "Flamboyant and mischievous",
        opening: "At a costume swap, a borrowed mask makes the crowd hail an apprentice as a disgraced magistrate.",
        causeAndClues: "A witness hid a deposition inside the mask's lining. Compare its stitching with the wardrobe ledger to learn that speaking the old verdict unlocks it.",
        progression: "Reconstruct the verdict, then choose a public reveal during the show or a private hearing. The people named in the deposition try to take the mask once they hear the verdict.",
        payoff: "Show whose name is cleared and whether the show goes on.",
      },
    ],
  },
  {
    name: "Wilds and forgotten places",
    templates: [
      {
        id: "forest-of-borrowed-paths", name: "The Forest of Borrowed Paths",
        setting: "A forest that rearranges its footpaths every night", tone: "Quietly haunting",
        opening: "At a trail supper, the path to the winter store starts walking away.",
        causeAndClues: "The waykeepers' story left out a hamlet that still stands. Compare old milestones with a survivor's account to find the missing passage.",
        progression: "Rebuild the story, then choose which path to anchor first by walking it aloud. The path's briar guardians, bound to the old tale, move to stop the telling.",
        payoff: "Show who reaches the store and whether the hamlet can rejoin its neighbors.",
      },
      {
        id: "whale-road", name: "Up the Whale Road",
        setting: "Cloud islands visited by migrating sky whales", tone: "Wonder-filled and adventurous",
        opening: "A sky whale goes silent and drifts off with the season's last seed cargo.",
        causeAndClues: "Storm predators are hiding where the harbor's bell echoes. Compare the bell's missing echo with a traveler's account of the whale's warning song.",
        progression: "Find a quiet approach, then choose between shedding cargo for speed and defending the laden whale. The predators leave cover when it is guided away.",
        payoff: "Show what the whale carries home and what the islands can plant.",
      },
      {
        id: "reef-archive", name: "The Reef Archive",
        setting: "A drowned library reachable from a reef at low tide", tone: "Reflective and eerie",
        opening: "An unusually low tide opens two sealed galleries in a drowned library.",
        causeAndClues: "A storm moved the sandbar that sealed them. Watermarks and a diver's account show how the galleries fill through the same sluice.",
        progression: "Read the flow to set the sluice before the tide turns. Choose which to expose first: memorial names or passage charts. Unsealing it rouses guardians sworn to keep both galleries closed.",
        payoff: "Show whose names can be spoken and which ships have a safe route.",
      },
      {
        id: "grazing-mountains", name: "Where Mountains Graze",
        setting: "An upland pasture of hills that walk at dawn", tone: "Earthy and awe-struck",
        opening: "At dawn the village's grazing hill stays down as the next hill walks toward it.",
        causeAndClues: "Late frost trapped its root-foot in a spring. Ice scoring and a shepherd's dawn calls reveal where to free it and how to steer it.",
        progression: "Find a way to steer the hill, then decide whether to free it first or clear the village first. Thawing the spring wakes the ice creatures feeding on the trapped hill.",
        payoff: "Show where the hills pass and which flocks and homes remain.",
      },
      {
        id: "ember-garden", name: "The Ember Garden",
        setting: "An old observatory overrun by plants that bloom by firelight", tone: "Melancholy and luminous",
        opening: "On a night climb, fire-blooming plants open in the dark and heave the observatory floor.",
        causeAndClues: "A fallen lens focuses heat into the roots. Follow the warm cracks and compare them with the guide's sketch.",
        progression: "Trace the beam, then choose whether to protect the telescope or signal stair while redirecting it. The rooted mass lashes out when the heat shifts.",
        payoff: "Show how the climbers descend and whether the observatory can open again.",
      },
    ],
  },
  {
    name: "Cozy, comic, and strange",
    templates: [
      {
        id: "midnight-market", name: "The Midnight Market",
        setting: "A night market that visits a different village every moon", tone: "Cozy and mischievous",
        opening: "At the night auction, the baker's dough stops rising after a lot is sold.",
        causeAndClues: "A mislabeled hourglass sold tomorrow's dawn. A receipt and the direction of its falling sand identify the stolen hour.",
        progression: "Find the buyer, then choose whether to restore dawn at once or give the watch time to finish its search. Opening the hourglass provokes the collector guarding its purchase.",
        payoff: "Show when the ovens light and what the watch brings home.",
      },
      {
        id: "little-storms", name: "A Cup of Weather",
        setting: "A hillside town where tea shops brew local weather", tone: "Whimsical and warm",
        opening: "At a spring tasting, a tea kettle pours a raincloud over the festival river.",
        causeAndClues: "Two watershed labels were swapped. Compare the wet label with the brewer's map to see which trail the cloud will follow.",
        progression: "Find the right channel, then choose between steady rain for the gardens and a quick diversion to spare the festival. The cloud's thunder sprites resist as the party turns it.",
        payoff: "Show which seedlings drink and where the festival takes place.",
      },
      {
        id: "mail-dragon", name: "Return to Sender",
        setting: "A mail route flown by small, opinionated dragons", tone: "Fast and funny",
        opening: "At a crowded mail perch, a dragon refuses to carry two deliveries with conflicting route orders.",
        causeAndClues: "A rival stamped a reroute with a stolen seal to poach a customer. Compare the seal marks with the handler's routing log.",
        progression: "Trace the forgery, then choose which delivery to escort before dusk. The rival's couriers try to seize the bag once the dragon takes the real route.",
        payoff: "Follow the letter that arrives and show what the delay costs the other recipient.",
      },
      {
        id: "hundred-keys", name: "The Hundred Keys",
        setting: "A guesthouse whose rooms travel to different towns overnight", tone: "Gentle and curious",
        opening: "At breakfast, a guesthouse key opens a room onto a village bell festival.",
        causeAndClues: "The festival bell matches the key's note, holding the room in place. Compare a guest's travel log with the pitch of the ringing latch.",
        progression: "Find a way to break the resonance, then choose a lasting reunion or timely passage home. When the bell changes note, the door's old ward tries to lock both sides.",
        payoff: "Show who makes their crossing and who must say goodbye at the threshold.",
      },
      {
        id: "cloud-fair", name: "The Great Cloud Fair",
        setting: "A fairground of tethered clouds above a farming district", tone: "Bright and exuberant",
        opening: "The fair's prize cloud breaks loose with children aboard its carousel.",
        causeAndClues: "A dry updraft frayed the tether. Its scorched end and wind ribbons reveal two safe approach lines.",
        progression: "Rig a line, then choose whether to steer over the fields for a soft, wet landing or bring it back to the fair. The cloud's storm wisps attack the new tether.",
        payoff: "Show the children stepping down and whether the dry fields get rain.",
      },
    ],
  },
  {
    name: "Gothic and uncanny",
    templates: [
      {
        id: "unlit-coast", name: "The Unlit Coast",
        setting: "A fogbound coast where lighthouses burn saved memories", tone: "Gothic and mournful",
        opening: "At a lighthouse vigil, a relief boat sounds for a light that has yet to catch.",
        causeAndClues: "The lamp's last fuel is the only account of an old wreck. Compare its glimpse of a buoy with the keeper's chart to expose why the wreck happened.",
        progression: "Use the wreck account to chart a safe approach. Choose a bright beacon at the cost of the memory or a perilous rescue by signal. The wreck's shade rises when its route is retraced.",
        payoff: "Show who reaches shore and whether the wreck can still be named.",
      },
      {
        id: "month-of-silence", name: "The Month of Silence",
        setting: "A walled monastery that stores sound in glazed jars", tone: "Restrained and unsettling",
        opening: "During a silent meal, a cracked jar announces that tomorrow's bell has already rung.",
        causeAndClues: "A collector shelved two jars in reverse order; a captured peal stole the gate's answer. Match the shelf marks with the gatekeeper's written schedule.",
        progression: "Order the jars, then choose whether to spend a peal opening the gate or risk drawing the stolen answer out intact. The jar wardens resist any opening.",
        payoff: "Show who gets through and what the monastery can hear the next morning.",
      },
      {
        id: "sleepless-house", name: "The Sleepless House",
        setting: "A manor where rooms remember the dreams of their occupants", tone: "Intimate and eerie",
        opening: "At dinner, the pantry opens onto the cook's recurring dream.",
        causeAndClues: "Cold reopened the manor's bricked passage in the dream. Drafts in the pantry and the cook's remembered turns show that it reaches the snowbound wing.",
        progression: "Map the route, then choose whether to escort the cook through or shield their privacy by going alone. The dream's watchman moves to bar anyone using the passage.",
        payoff: "Show who comes back through the pantry and what the cook can leave behind.",
      },
      {
        id: "tide-of-names", name: "A Tide of Names",
        setting: "A harbor where the dead are remembered by lanterns floated to sea", tone: "Tender and uncanny",
        opening: "At the memorial launch, a lantern drifts upstream and spells a living person's name.",
        causeAndClues: "The name was entered in the wrong column of a flood roll. Compare the roll with the lantern's marks to find the unmarked grave its light seeks.",
        progression: "Follow the corrected name, then choose a public correction or a private rite. The harbor's drowned warden rises to seize the lantern when it leaves the marked channel.",
        payoff: "Show whose name the harbor remembers at the next launch.",
      },
      {
        id: "ash-snow", name: "Ash in the Snow",
        setting: "A mining town where footprints remain visible through every snowfall", tone: "Bleak and suspenseful",
        opening: "Fresh tracks cross a snowy square and stop at the only heated shelter.",
        causeAndClues: "A broken mine seal let old smoke follow the stove draft. Warm prints and a miner's chalk marks trace it to a blocked intake.",
        progression: "Locate the intake, then choose whether to shield the crowded shelter or evacuate before venting it. Reversing the draft draws the smoke out to fight for the heat.",
        payoff: "Show who finds safe warmth and whether the doors can reopen.",
      },
    ],
  },
  {
    name: "Mythic and high adventure",
    templates: [
      {
        id: "giant-inheritance", name: "The Giant's Inheritance",
        setting: "Villages built on the stone terraces of a sleeping giant", tone: "Mythic and compassionate",
        opening: "During terrace repairs, a sleeping giant opens one hand to reveal a riverbed.",
        causeAndClues: "Repairs unplugged an old spring and warmed its palm. Follow the wet seams and a builder's channel marks to see where the water will reach its other hand.",
        progression: "Trace the flow, then choose between feeding the mills and diverting water away from the giant. Moving the spring's cap wakes stone guardians bound to the old seal.",
        payoff: "Show which wheels turn and how the giant settles under the terraces.",
      },
      {
        id: "eclipse-regatta", name: "The Eclipse Regatta",
        setting: "An archipelago where ships sail moonlight during an eclipse", tone: "Swashbuckling and bright",
        opening: "At the regatta's starting line, the first boat casts two shadows.",
        causeAndClues: "The eclipse lit a disused course marker. Compare its bearings with an islander's supply chart to find the safe moonlit route.",
        progression: "Read the shadows, then choose a fast escort for the supply boat or a wider defense for the fleet. Wreckers who relied on the false route intercept the crossing.",
        payoff: "Show who crosses the finish and what supplies reach the island.",
      },
      {
        id: "thunder-train", name: "The Thunder Train",
        setting: "A rune railway across a plain of roaming thunderstorms", tone: "Pulpy and kinetic",
        opening: "A storm overcharges a train stopped for water before a fragile bridge.",
        causeAndClues: "The relief rune fused shut. A fitter's diagram and the arcing ground wire reveal how to reopen the old farm circuit.",
        progression: "Trace the circuit, then choose a slow discharge to spare the crops or a fast one to save the bridge schedule. Opening the line draws storm creatures feeding on the engine.",
        payoff: "Show the train's crossing and which farmhouse lights come back on.",
      },
      {
        id: "sunken-crown", name: "The Sunken Crown",
        setting: "A chain of tidal forts whose gates open at different water levels", tone: "Bold and salt-stung",
        opening: "During inspection, a rising fort opens a seam below its granary.",
        causeAndClues: "A shifting counterweight jammed the tide gates together. Check their tide stains against the keeper's old gate diagram.",
        progression: "Find a way to split the gates, then choose which route to open first: a spawning channel or the granary drain. The jam held back territorial reef guardians that surge in once it moves.",
        payoff: "Show where the fish run and how much grain stays dry.",
      },
      {
        id: "sky-of-paper", name: "A Sky of Paper",
        setting: "A plateau where written promises become ribbons of cloud", tone: "Earnest and wondrous",
        opening: "At a renewal ceremony, ribbons of written promises pull one rain cloud toward two towns.",
        causeAndClues: "A copied oath gave both towns first rain on the same day. Compare the seals and the older ribbon to find the duplicated line.",
        progression: "Find how to retie the oath, then choose whose fields get rain now and what to promise the other town. The storm in the knot fights release when either ribbon is loosened.",
        payoff: "Show where the first rain lands and who keeps the new promise.",
      },
    ],
  },
];

export const CAMPAIGN_TEMPLATE_GROUPS = templateGroups.map(({ name, templates }) => ({
  name,
  templates: templates.map(({ opening, causeAndClues, progression, payoff, ...template }) => ({
    ...template,
    premise: [opening, causeAndClues, progression, payoff].join(" "),
  })),
}));

export const CAMPAIGN_TEMPLATES = CAMPAIGN_TEMPLATE_GROUPS.flatMap(({ templates }) => templates);

export const SETTING_IDEAS = [
  "A bustling market town", "A coastal port", "A desert oasis", "A floating city",
  "A forest village", "A frontier outpost", "A jungle citadel", "A lakeside resort",
  "A magical academy", "A mining town", "A mountain pass", "A remote island",
  "A remote monastery", "A riverside settlement", "A ship at sea", "A snowbound village",
  "A sprawling capital", "A traveling caravan", "A winter festival", "An enchanted marsh",
  "An icy tundra", "An isolated manor", "An underground city", "Ancient ruins in the wilderness",
];

export const ATMOSPHERE_IDEAS = [
  "Bright and adventurous", "Competitive and lighthearted", "Cozy and low-stakes", "Darkly comic",
  "Dreamlike and surreal", "Eerie and slow-burning", "Fast and funny", "Festive and heartfelt",
  "Folksy and warm", "Gothic and mournful", "Grim and dangerous", "Heroic and hopeful",
  "Intimate and bittersweet", "Noir and investigative", "Playful and mischievous", "Pulpy and fast-paced",
  "Quietly haunting", "Romantic and dramatic", "Somber and reflective", "Swashbuckling and bold",
  "Tense and political", "Triumphant and celebratory", "Whimsical and strange", "Wondrous and mythic",
];
