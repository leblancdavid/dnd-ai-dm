import {
  CAMPAIGN_SCOPE, DEFAULT_ONE_OFF_HOURS, DEFAULT_STORY_LANGUAGE, ONE_OFF_PACING,
  type OneOffHours, type Scenario, type StoryLanguage,
} from "@dnd/shared";

type Blueprint = Scenario["blueprint"];
type PreparedPuzzle = Blueprint["preparation"]["puzzles"][number];
function withMoves(item: PreparedPuzzle): PreparedPuzzle {
  const { mechanics } = item;
  const moves: NonNullable<typeof mechanics.moves> = [];
  const orientation: Record<string, string> = {
    inn: "You need the raised crossing. Each path on the chart has two lights, one above the other. The ferry song puts white over green.",
    marsh: item.title.includes("gate")
      ? "The upper wheel controls the full channel. The lower wheel controls the spillway away from town. You can nudge either and watch the float."
      : "You need the dry landing. The heron points toward the high-water post. One long flash names a post; two short flashes confirm it.",
    bell: "To prime the wheel, slide the peg to the mark that matches the river’s peak. The fish is low, the reed halfway up, the boat high. Across from them, flood debris clings halfway up the wall.",
    hall: "Find the old street name in the charter. The lower streets lie between the bridge and the mill. The old map puts Reed Row between them.",
    ferry: "You need the path to the high landing. Compare the ferry’s bow with the carvings on the three posts.",
  };
  const feedback: Record<string, string[]> = {
    inn: ["The two panes match the lights on the chart.", "The crossing lies beside the split willow."],
    marsh: item.title.includes("gate") ? ["The float drops.", "The current turns away from town."] :
      ["A lookout raises a lantern.", "The answering flashes mark the dry landing."],
    bell: ["The peg clicks at the reed. The pipe fills but the gate stays shut."],
    hall: ["The clerk finds the charter under Reed Row."],
    ferry: ["The heron post leads to the high landing."],
  };
  for (const [at, action] of mechanics.steps!.entries()) {
    moves.push({ at, action: item.areaId === "bell" ? "reed" : action, effect: "advance", response: feedback[item.areaId][at] });
    if (item.areaId === "bell") {
      moves.push({ at, action: "fish", effect: "test", attempt: "slides the peg to the fish mark.", response: "Water trickles into the pipe." },
        { at, action: "boat", effect: "test", attempt: "slides the peg to the boat mark.", response: "Water spills over the rim." });
    } else moves.push({ at, action: mechanics.distinguishingTest, effect: "test", response: mechanics.partialFeedback });
    const bypass = item.areaId === "bell" ? "Bypass with emergency lever" :
      item.areaId === "hall" ? "Wait for Ivo" : item.areaId === "ferry" ? "Take the high bank" :
      item.fallback.split(".")[0].replace("the watchman's footprints","the footprints")
        .replace("around the landing","to the landing").replace(/ instead$/,"");
    moves.push({ at, action: bypass,
      effect: "bypass", response: mechanics.bypassCost,
      ...(item.areaId === "bell" && {pendingCommand:"Pull the emergency lever"}) });
  }
  return { ...item, mechanics: { ...mechanics, moves, orientation: orientation[item.areaId],
    proof: item.areaId === "bell" ? { condition: "Fill the pipe without overflow by matching the debris height.",
      evidence: "flood debris clings halfway up the wall", requirements: [["debris","twigs","flood"],["height","level","line"],["peg","inlet"]],
      result: feedback.bell[0] } : { condition: mechanics.rule, evidence: item.clues.split(".")[0],
      requirements: mechanics.alternative.toLowerCase().match(/[a-z]{4,}/g)!.slice(-2).map(word => [word]), result: feedback[item.areaId].at(-1)! } } };
}
type Encounter = Blueprint["encounters"][number];
type Milestone = Blueprint["mainStory"]["milestones"][number];
type Scene = Omit<Encounter, "prep" | "monsterKeys"> & Pick<Encounter["prep"], "trigger" | "aftermath">;

const openingAreas = [
  {
    id: "inn", name: "Drowned Lantern", description: "A warm inn with rain hammering the shutters.",
    observations: [{
      subjects: ["window lamp", "painted lamp", "lamp"],
      finding: "Two grooves in the lamp frame hold painted panes, one above the other. The top groove is worn smooth from years of swapping the glass.",
      question: "Whose use of the lamp do you want to trace?",
      suggestions: ["Ask Mara who changes the panes", "Watch how the ferrymen use the lamp"],
    }, {
      kind: "read" as const, commands: ["Read the landing sign"], subjects: ["landing sign"],
      finding: "The landing sign reads: “Upper steps for passengers. Lower steps for cargo.”",
      question: "Which landing do you want to watch?", suggestions: ["Look at the upper steps", "Look at the lower steps"],
    }, {
      kind: "ask" as const, subjects: ["Mara"], commands: ["Ask Mara who changes the panes","Ask Mara about the painted lamp"],
      requires: "Two grooves in the lamp frame hold painted panes, one above the other. The top groove is worn smooth from years of swapping the glass.",
      finding: "Mara taps the lamp. “I change the panes when the water rises. The ferrymen read them from the far bank.”",
      question: "Whose account of the crossing do you want to hear?",
      suggestions: ["Ask Mara about the crossing", "Speak to the ferrymen"],
    }],
    atmosphere: "Peat smoke clings to damp wool. A netting needle taps against a clay mug.",
    discovery: "Ask Mara about the painted window lamp to learn how locals mark safe landings. Talk to the ferrymen at the net to hear where the old road crosses the water.",
  },
  {
    id: "marsh", name: "Marsh Causeway", description: "A narrow path through standing water.",
    atmosphere: "Cold spray on the ankles; reeds scraping the old posts.",
    discovery: "Read the old watch post's painted arrows to locate a higher path. Watch the reeds by a half-submerged marker to see the current reverse on a bell toll.",
  },
  {
    id: "bell", name: "Bell Chamber", description: "A flooded vault beneath the marsh.",
    atmosphere: "The floor hums with each toll. Drops of rusty water fall from the rail.",
    discovery: "From the threshold, study the stone rail to find a covered approach. Watch the cracks in the wall during a toll to see them briefly close.",
  },
];

const approachPuzzles: Blueprint["preparation"]["puzzles"] = [
  {
    areaId: "inn", title: "The watchman's lanterns",
    mechanics: { steps: ["Match white above green", "Identify the split willow crossing"], rule: "Read the lights vertically.", misconception: "Two panes of the right colors suffice.",
      distinguishingTest: "Sing the verse with the panes reversed.", partialFeedback: "The lower color alone matches two paths.",
      alternative: "Trace the posts on foot to the split willow.", bypassCost: "The lanterns reveal the approach." },
    hints: { notice: "The chart has two dots at each crossing. What comes in pairs outside?", compare: "Which pair of lights matches the verse about the raised road?" },
    setup: "A chart behind the shutters marks three marsh paths. Its legend is gone. Mara still has the colored lantern panes her brother took out of the watch lamps.",
    clues: "The chart shows two lights at each crossing. A ferry song names white over green as the raised road. Matching the old light posts outside to the chart puts that crossing on the path with the split willow.",
    solution: "Match the panes in white-over-green order to the split-willow path, then use the chart to identify where it crosses the old service road.",
    fallback: "Follow the watchman's footprints from the marsh edge instead. This gets the party across but leaves their lanterns and approach visible to the drowned dead.",
  },
  {
    areaId: "marsh", title: "The counterflow gate",
    mechanics: { steps: ["Open the lower spillway", "Release the upper gate"], rule: "Give the water an outlet first.", misconception: "Open both together.",
      distinguishingTest: "Nudge the lower wheel.", partialFeedback: "The lower wheel alone drops the float.",
      alternative: "Hold the spillway open with a brace.", bypassCost: "The current takes the punt." },
    hints: { notice: "The float knocks against the top of its post.", compare: "Watch the float as you ease each wheel a little. Which way does the water go?" },
    setup: "Two half-submerged gate wheels can be turned independently. A stranded punt is caught on the downstream grille.",
    clues: "A float shows the upper channel is full. Painted arrows point away from town along the lower spillway. Nudge the upper wheel and water laps over the town bank. Nudge the lower one and the float drops. Both spring back when released.",
    solution: "Open the lower spillway before releasing the upper gate. Pull the punt loose when the water changes direction to keep it available as a crossing.",
    fallback: "Force open the bypass from the bank. It clears a way forward, but the punt washes away and water reaches the exposed stair sooner.",
  },
  {
    areaId: "marsh", title: "The flood watch signals",
    mechanics: { steps: ["Signal the high-water post with one long flash", "Receive two short flashes"], rule: "Identify the post, then confirm.", misconception: "Two short flashes name a post.",
      distinguishingTest: "Compare the flash lengths to the slate.", partialFeedback: "One long flash draws the lookout's attention.",
      alternative: "Use a hooded lantern instead of the shutters.", bypassCost: "The lower route lacks cover." },
    hints: { notice: "The brass heron's beak points across the water.", compare: "When the water falls, which post lines up with the beak? What signal names a post?" },
    setup: "The flooded lock leaves two hand-operated signal shutters and three marked landing posts. There is a dry, defensible landing somewhere beyond the reeds.",
    clues: "A signal slate shows that one long flash names a post and two short flashes confirm it. A brass heron on the bank points toward the high-water post, visible only when the water briefly falls.",
    solution: "Use a long flash at the high-water post and have the lookout confirm with two shorts. The answering light marks the path to the dry landing.",
    fallback: "Follow the submerged chain around the landing. The party reaches the stair from below but must cross open ground rather than start behind cover.",
  },
];

const reliefWheelPuzzle = {
  areaId: "bell", title: "Three water marks",
  mechanics: { steps: ["Slide the peg to the reed"], rule: "Match the actual peak, not the highest symbol.", misconception: "Choose the boat.",
    distinguishingTest: "Compare debris height with the symbols.", partialFeedback: "Only a full pipe without overflow clicks.",
      alternative: "Transfer the debris height with a length of cord.", bypassCost: "Using the slow emergency lever later will flood the mill yard." },
  setup: "Outside the chamber a brass pipe leads to the relief wheel. To prime it, slide a peg to one of three marks: a fish, a reed or a boat. A little window shows how much water enters the pipe.",
  clues: "A scratched instruction reads, ‘Match the river at its highest.’ Beside the peg, a fish is carved low on the wall, a reed halfway up, a boat near the top. A fresh line of twigs runs halfway up the opposite wall.",
  hints: {
    notice: "A few wet twigs still cling to the wall. What carried them up there?",
    compare: "How high is the line of twigs compared with the three carvings?",
  },
  solution: "The twigs mark the river's peak at the reed. At the fish, water barely trickles in; at the boat, it spills out. The peg can slide again. At the reed the pipe fills, the peg clicks in place and the wheel is ready, but the gate stays shut.",
  fallback: "Leave the wheel unprimed. After winning the battle, the party can open the channel with the emergency lever, but it takes longer and the surge hits the mill yard first.",
} satisfies Blueprint["preparation"]["puzzles"][number];

const chapters = [
  {
    area: { id: "watch", name: "Flood Watch", description: "An abandoned hut overlooking a bank of reed beds.",
      atmosphere: "Wind whistles through a cracked shutter. The bench smells of tar." },
    route: { from: "marsh", to: "watch", description: "Wade along the line of red marker poles." },
    npc: { name: "Tern", role: "Flood watcher", motive: "Prove that the tide markers have been moved.", areaId: "watch",
      portrayal: "Counts on knotted cord and speaks in exact times. Knows the old marks but not who moved them. Shares the log with anyone who checks the measurements." },
    milestone: {
      areaId: "watch", objective: "Find a safe route across the marsh before high water.",
      clue: {
        revelation: "Two red poles mark a raised path to the sluice.",
        discovery: "Reconstruct the route from Tern's chart.",
        fallback: "Watch on driftwood from the causeway: it grounds on the raised path.",
      },
      skillChallenges: [
        {
          trigger: "A hero compares the torn chart with the poles visible from the watch hut.",
          check: { skill: "investigation" as const, dc: 10, reason: "Reconstruct the route from the torn chart" },
          success: "Find the raised route and its sheltered marker platform before the surge.",
          setback: "The chart's edge is illegible. Watching the driftwood reveals the route, but the surge reaches it first.",
        },
        {
          trigger: "A hero pushes across the raised path through the surge.",
          check: { skill: "athletics" as const, dc: 15, reason: "Reach the stable bank against the surge" },
          success: "Reach the bank before the sluice approach floods and secure a line for the others.",
          setback: "The current forces the hero back to the marker platform. The party can wait there until the water recedes.",
        },
      ],
    } satisfies Milestone,
    sideStory: { title: "The false markers", areaId: "watch", hook: "Tern needs witnesses to check the marker poles.", outcome: "Expose the false route or Tern posts a warning alone." },
    history: { event: "The flood watch was abandoned after a disputed warning.", presentDayImpact: "The old charts are useful but the town no longer follows them." },
    reward: { areaId: "watch", title: "Watcher’s cache", condition: "Help Tern mark the raised path.", loot: "Two lanterns and a vial of lamp oil." },
    scenes: [
      { areaId: "watch", kind: "exploration", trigger: "The party inspects the hut.", setup: "Tern's tide chart has torn in two.", objective: "Identify a safe route.", alternatives: "Ask Tern to redraw it from memory.", aftermath: "The party finds the raised path or must wait for it to emerge." },
      { areaId: "marsh", kind: "hazard", trigger: "The party follows the red poles.", setup: "A surge washes over the raised path.", objective: "Reach a stable bank.", alternatives: "Take shelter on a marker platform until the surge passes.", aftermath: "A delay brings the next flood closer." },
    ] satisfies Scene[],
  },
  {
    area: { id: "hall", name: "Council Hall", description: "A stone hall with high windows and a waterline across the doors.",
      atmosphere: "Boots echo off the flagstones. Damp papers curl by the fire." },
    route: { from: "inn", to: "hall", description: "Follow the uphill lane past the public well." },
    npc: { name: "Ivo Pell", role: "Council clerk", motive: "Convince the council to protect the lower streets.", areaId: "hall",
      portrayal: "Quotes minutes while turning a quill between his fingers. Knows the votes, not the river. Will speak up if given a witness." },
    milestone: {
      areaId: "hall", objective: "Secure help for the threatened streets.",
      clue: {
        revelation: "The original relief channel can divert water away from town.",
        discovery: "Ivo reads the old sluice charter aloud.",
        fallback: "Ansel kept a copy of the charter in the inn.",
      },
      skillChallenges: [
        {
          trigger: "A hero searches the disordered archive for the relief-channel charter.",
          check: { skill: "investigation" as const, dc: 10, reason: "Find the relief-channel charter" },
          success: "Present the instructions and the council's old duty to maintain the channel while the council is still in session.",
          setback: "The meeting ends before the charter is found. Ansel has a copy, but recruiting workers now means canvassing them directly.",
        },
        {
          trigger: "A hero asks skeptical mill owners to send workers despite the threat to the mill yard.",
          check: { skill: "persuasion" as const, dc: 15, reason: "Win the mill owners' support" },
          success: "The owners send workers who can clear the channel and move mill equipment before the surge.",
          setback: "The owners keep their workers at the mill. Volunteers can clear the channel, but there is no time left to move the equipment.",
        },
      ],
    } satisfies Milestone,
    sideStory: { title: "The locked stores", areaId: "hall", hook: "Ivo asks for help releasing winter stores to displaced families.", outcome: "Secure rations or leave Ivo to organize a smaller pantry." },
    history: { event: "The council diverted the relief channel to supply the mill.", presentDayImpact: "Opening the old channel saves streets but floods the mill yard." },
    reward: { areaId: "hall", title: "Council stores", condition: "Secure approval to open the stores.", loot: "One day's rations per hero and one healer's kit for the party." },
    scenes: [
      { areaId: "hall", kind: "social", trigger: "The party asks the council for help.", setup: "Mill owners call the threat exaggerated.", objective: "Get labor for the relief channel.", alternatives: "Recruit volunteers in the inn.", aftermath: "Help arrives quickly or the party must work with a small volunteer crew." },
      { areaId: "hall", kind: "exploration", trigger: "The party searches the archive.", setup: "Old charters lie in an overflowing cabinet.", objective: "Find the channel instructions.", alternatives: "Ask Ansel for his copy.", aftermath: "The party can choose whether and when to divert the flood." },
      { areaId: "inn", kind: "social", trigger: "Residents learn the relief channel may open.", setup: "The mill hands seek a promise that they will be compensated.", objective: "Keep them working alongside the volunteers.", alternatives: "Help them move tools to higher ground.", aftermath: "They pitch in or leave to protect their livelihoods." },
    ] satisfies Scene[],
  },
  {
    area: { id: "ferry", name: "Old Ferry Landing", description: "A high wooden landing overlooking the flooded fields.",
      atmosphere: "The landing sways underfoot. Wet ropes creak against the pilings." },
    route: { from: "marsh", to: "ferry", description: "Follow the mooring posts along the flood bank." },
    npc: { name: "Sella Reed", role: "Ferrier", motive: "Get stranded households across before dark.", areaId: "ferry",
      portrayal: "Calls short directions over her shoulder while coiling line. Knows the crossings but not the cause of the flood. Saves a place for those who help load." },
    milestone: {
      areaId: "ferry", objective: "Open an evacuation route before the final surge.",
      clue: {
        revelation: "The old towpath stays above the surge and reaches the bell stair.",
        discovery: "Sella points it out from the landing.",
        fallback: "The path appears on the reverse of the relief-channel charter.",
      },
      skillChallenges: [
        {
          trigger: "A hero tries to keep the ferry alongside the landing as its mooring frays.",
          check: { skill: "athletics" as const, dc: 15, reason: "Hold the ferry against the current" },
          success: "Keep the ferry stable long enough to secure a fresh line and finish boarding.",
          setback: "The ferry drifts beyond boarding reach. Sella can guide the remaining families to the slower towpath.",
        },
        {
          trigger: "A hero scouts through the willows to find and mark the higher landing before evacuees arrive.",
          check: { skill: "survival" as const, dc: 10, reason: "Find the high approach through the willows" },
          success: "Mark a route families can follow without waiting for a guide.",
          setback: "The first trail leads to flooded ground. The charter shows the high route, but the first families must wait for someone to guide them.",
        },
      ],
    } satisfies Milestone,
    sideStory: { title: "The ferrier’s log", areaId: "ferry", hook: "Sella wants a passenger ledger recovered from a half-sunk boat.", outcome: "Account for the households or leave Sella to ask at each shelter." },
    history: { event: "The ferry replaced a towpath cut into the old embankment.", presentDayImpact: "The path survives even when the ferry cannot cross." },
    reward: { areaId: "ferry", title: "Ferrier’s thanks", condition: "Recover the ledger.", loot: "12 silver pieces and a length of silk rope." },
    scenes: [
      { areaId: "ferry", kind: "social", trigger: "The first evacuees arrive.", setup: "Two families argue over space on the ferry.", objective: "Agree on who should board first.", alternatives: "Take able walkers to the towpath.", aftermath: "The ferry departs once families have a viable route." },
      { areaId: "ferry", kind: "hazard", trigger: "A boat pulls against its mooring.", setup: "The mooring line has nearly chafed through.", objective: "Keep the boat from drifting into the flooded fields.", alternatives: "Abandon the crossing and use the towpath.", aftermath: "The party preserves the ferry or evacuates in slower groups." },
      { areaId: "ferry", kind: "exploration", trigger: "The party follows the old towpath.", setup: "Willows hide the higher landing.", objective: "Mark a safe path for later arrivals.", alternatives: "Ask Sella to send a guide.", aftermath: "Evacuees have a marked route or depend on their guide." },
      { areaId: "marsh", kind: "social", trigger: "The rear group reaches the causeway.", setup: "A resident refuses to abandon a stranded mule.", objective: "Get the rear group to safety.", alternatives: "Lead the mule via the marked path or leave feed on a dry bank.", aftermath: "The group clears the causeway, with or without the mule." },
    ] satisfies Scene[],
  },
];

const simplerOpenings = {
  youth: {
    worldIntroduction: "The seas shape life in Estrel. In Alderreach, a country on the continent of Veyra, people watch the rivers rise and fall with the seasons. In the Reedwater Marsh, villages sit on patches of high ground. Raised roads link them, but heavy rain can cover the roads. Most families fish or carry travelers by boat. At dusk, they put lamps in their windows to help boats find land.",
    openingScene: "As night falls, you wait out the rain at the Drowned Lantern inn. Inside, you smell smoke and cooking onions. Two boatmen fix a net by the fire. A woman in a blue apron puts a lamp in the window and looks out at the old road.",
    openingHook: "The woman sets out some bowls. “I'm Mara Vell. There's soup if you'd like it.” One of the boatmen carries his net over to the window. “Better light here,” he says.",
  },
  children: {
    worldIntroduction: "Estrel is a world with wide seas. Across one sea is a land called Veyra. In Veyra is a country called Alderreach. When it rains there, the rivers rise. In a wet part of Alderreach called the Reedwater Marsh, people build their homes on high ground. A big rain can hide the roads under water.\n\nMany people catch fish or row boats. At night they put lamps in their windows. The lights show boats where to stop.",
    openingScene: "You wait for the rain to stop at an inn called the Drowned Lantern. An inn is a place where travelers can eat and sleep. You smell smoke and onions. Two people fix a fishing net by the fire. A woman in a blue apron puts a lamp in the window. She watches the old road.",
    openingHook: "The woman sets out some bowls. “I'm Mara Vell. Would you like some soup?” One of the men takes his net to the window so he can see it better.",
  },
};

export function mockScenario(input: Partial<Pick<Scenario, "setting" | "tone">> & {
  name?: string;
  length: keyof typeof CAMPAIGN_SCOPE;
  oneOffHours?: OneOffHours;
  partyRange: { min: number; max: number };
  storyLanguage?: StoryLanguage;
}): Scenario {
  const {
    setting = "A roadside settlement in the Reedwater Marsh",
    tone = "Quietly haunting",
    length,
    partyRange: { min, max },
    storyLanguage = DEFAULT_STORY_LANGUAGE,
  } = input;
  const scope = CAMPAIGN_SCOPE[length];
  const activeChapters = chapters.slice(0, scope.acts - 1);
  const oneOff = length === "one-off";
  const hours = input.oneOffHours ?? DEFAULT_ONE_OFF_HOURS;
  const pacing = oneOff ? ONE_OFF_PACING[hours] : undefined;
  const puzzleCount = pacing?.beats.filter(({ kind }) => kind === "puzzle").length ?? 0;
  const opponents = (players: number) => Array.from({ length: Math.ceil(players / 2) }, () => oneOff ? "skeleton" : "goblin");
  const variants = (roster: (players: number) => string[]) => Array.from({ length: max - min }, (_, index) => {
    const players = min + index + 1;
    return { players, monsterKeys: roster(players) };
  });
  const encounters: Encounter[] = [
    {
      areaId: "bell", kind: "combat", setup: "Goblins are prying bronze fittings off the bell, unaware that the last fitting holds the seal.", objective: "Keep the bell intact long enough to restore the seal or reach the relief wheel.",
      alternatives: "Show the goblins how each toll closes the cracks and offer them safe passage if they stop, or take the upper landing to divert the flood without retrieving the stolen bronze.",
      ...(oneOff && {
        setup: "Skeletons rise from the cracked seal and wedge the bell's clapper. They turn their bows on anyone who approaches the bell or relief wheel." +
          (hours >= 2 ? " When water overtops the lower stair, the skeletons leave the cover of the rail to rush the relief wheel. Heroes can brace the gate to preserve the stair or cross to the upper landing before the surge." : ""),
        objective: "Defeat the skeletons before they tear away the final fitting, then restore the seal or divert the flood.",
        alternatives: "Close in from the lower stair to shield the final fitting, or fight from the upper landing's cover to reach the relief wheel.",
      }),
      monsterKeys: opponents(min),
      prep: {
        act: scope.acts,
        trigger: oneOff ? "When the party approaches either control, the skeletons open fire and one reaches for the final fitting." : "The party reaches the bell chamber and the goblins resist any attempt to stop them stripping the fittings.",
        aftermath: oneOff ? "Defeating the skeletons secures the controls; if the party retreats, the skeletons break the seal and the flood reaches the streets." : "If the goblins are driven off or persuaded, the heroes can free the bell; if they bypass the chamber, the wheel remains within reach as the surge rises.",
        partyVariants: variants(opponents),
      },
    },
    ...activeChapters.flatMap(({ scenes }, index) => scenes.map(({ trigger, aftermath, ...scene }) => ({
      ...scene, monsterKeys: [], prep: { act: index + 1, trigger, aftermath, partyVariants: [] },
    }))),
    {
      areaId: "bell", kind: "hazard", setup: "Brown water forces open cracks in the bell chamber.", objective: "Keep a way out of the chamber.",
      monsterKeys: [], alternatives: "Operate the relief wheel from the top landing.",
      prep: { act: scope.acts, trigger: "The next surge reaches the chamber.", aftermath: "The stair becomes unsafe until the pressure drops.", partyVariants: [] },
    },
    {
      areaId: "bell", kind: "exploration", setup: "The bell's bronze fittings tremble loose.", objective: "Repair the seal or open the relief wheel.",
      monsterKeys: [], alternatives: "Retreat and warn the town before the final surge.",
      prep: { act: scope.acts, trigger: "The party reaches the landing.", aftermath: "The chamber holds, the old channel opens, or the vault floods.", partyVariants: [] },
    },
  ];
  const earlierFight = encounters.length;
  if (oneOff && hours >= 3) {
    const sentries = (players: number) => Array.from({ length: Math.ceil(players / 3) }, () => "zombie");
    encounters.push({
      areaId: "marsh", kind: "combat",
      setup: "Drowned sentries trudge along a narrow lock bridge. One heads for the winch that lowers the only dry crossing.",
      objective: "Secure the winch or get everyone across before the bridge drops.",
      alternatives: "Slip around the sentries in the punt or cross the mud bank. The sentries drop the bridge behind the party, cutting off an easy retreat.",
      monsterKeys: sentries(min),
      prep: {
        act: 1, trigger: "The sentries move for the winch as the party approaches the crossing.",
        aftermath: "The heroes can keep the dry bridge for later evacuees or pick their way back through the reeds.",
        partyVariants: variants(sentries),
      },
    });
  }
  const investigationIndex = encounters.length;
  if (oneOff && hours === 1) {
    encounters.push({
      areaId: "marsh", kind: "exploration",
      setup: "At an old watch post, a cracked bronze model of the drowned bell sits beside a channel gauge. When the distant bell rings, cracks in the bank knit together for a moment, but the gauge climbs toward a red line marked with the mill's wheel.",
      objective: "Compare the model's repaired seams with the bank and trace the gauge's relief channel toward the mill. The bell holds something shut as it rings; releasing pressure through the wheel can buy time at the cost of sending water toward the mill.",
      alternatives: "If the party follows the sound straight to the chamber, the same pulse briefly seals cracks there. A flow diagram on the exposed stair shows the channel, but reaching it leaves the party in sight of the drowned dead and with less warning for the mill.",
      monsterKeys: [],
      prep: {
        act: 1,
        trigger: "The party follows the bell or checks the flooding road; a toll makes the gauge jump as they pass the watch post.",
        aftermath: "The party can warn the mill or ask Ansel to open the upper stair before entering. Recognizing the channel markings identifies the relief wheel and what using it would put at risk.",
        partyVariants: [],
      },
    });
  }
  const oneOffRoute = pacing?.beats.map(({ kind }, position, beats) => {
    if (kind === "investigation") return { kind, index: investigationIndex };
    if (kind === "puzzle") {
      return { kind, index: beats.slice(0, position).filter((beat) => beat.kind === "puzzle").length };
    }
    return { kind, index: position === beats.length - 1 ? 0 : earlierFight };
  });

  return {
    title: input.name || "The Bell Beneath the Marsh",
    premise: "The Drowned Lantern offers travelers a warm place to wait out the rain. Inside, ferrymen mend their nets while the innkeeper lights the window lamp.",
    setting,
    tone,
    worldIntroduction: [
      "In the world of Estrel, the seas set the rhythm of life. On the continent of Veyra, the river country of Alderreach measures the seasons by how far its waters climb. In the lowlands of that country lies the Reedwater Marsh.",
      "On a clear day in the Reedwater Marsh, you can see the next village from the one you're standing in. Getting there is another matter. The towns sit on islands of high ground, linked by raised roads that vanish in a good rain.",
      "Most families fish or ferry travelers. At dusk they set lamps in their windows to guide boats to solid ground.",
    ].join("\n\n"),
    openingScene: "By dusk, you're sharing shelter from the rain at the Drowned Lantern, a roadside inn. The common room smells of peat smoke and onions. Two ferrymen mend a net by the hearth. A woman in a blue apron sets a lamp on the sill and watches the old road.",
    openingHook: "The woman sets out some bowls. “I'm Mara Vell. There's soup if you'd like it.” A ferryman moves his net to the window, where the lamp throws more light on his work.",
    quest: "Get to know the Drowned Lantern and the roads through the marsh.",
    ...(storyLanguage !== "adult" && simplerOpenings[storyLanguage]),
    openingDecision: {
      question: "What do you do first?",
      suggestions: storyLanguage === "children"
        ? ["Ask Mara about the town", "See if the old road is safe", "Talk to the men fixing the net"]
        : ["Ask Mara about the town", "Check whether the old road is safe", "Talk to the ferrymen mending the net"],
      suggestionChecks: [null, {
        skill: "survival", dc: 10,
        reason: "Judge which stretches of the old road are safe in the rain",
      }, null],
    },
    hooks: [
      "The innkeeper's brother went to silence the bell and has not come back.",
      "A priest begs you not to touch the bell.",
      "A scavenger offers a tunnel map for a share of whatever you find.",
    ],
    npcs: [
      { name: "Mara Vell", role: "Innkeeper", description: "A tired innkeeper looking for her brother." },
      { name: "Brother Ansel", role: "Marsh priest", description: "A soft-spoken priest who knows the marsh paths." },
    ],
    blueprint: {
      environment: `The adventure begins in ${setting}. Floodwater limits travel and muffles sounds; landmarks on the raised paths remain visible above the reeds.`,
      openingAreaId: "inn",
      areas: [...openingAreas, ...activeChapters.map(({ area }) => area)].map((area) => {
        const encounter = encounters.find((entry) => entry.areaId === area.id);
        return { ...area, arrivals: { first: area.description, peaceful: area.atmosphere,
          urgent: "Lead with the nearest existing danger and the safest visible footing.",
          setback: "Show what is still within reach after the setback.",
          changed: "Show a witness adapting to the most recent change here." }, geography: area.id === "bell" ? {
          entry: "South threshold; stairs return to the marsh.", distances: "Bell thirty feet ahead, wheel fifteen feet left, rail along the right.",
          elevation: "Upper landing ten feet above the floor.", sight: "The bell and both stairs are visible from the threshold.",
          objects: "Rail, fitting, wheel, peg and emergency lever.", hazards: "Water covers the lower stair.", concealed: "Chain over the raised tread.",
        } : { entry: area.name, distances: "The near side is a few steps from the entrance.", elevation: "Level approach.",
          sight: area.description, objects: area.description, hazards: "Rising water on low ground.", concealed: "No extra hidden features." }, scene: {
          goal: encounter?.objective ?? "Find a safe route through the flood.",
          obstacle: encounter?.setup ?? "The road markers are disappearing.",
          pressure: "Water rises with each toll.", evidence: ("discovery" in area && typeof area.discovery === "string") ? area.discovery : area.description,
          choice: area.id === "bell" ? "Protect the fitting or divert the surge." : "Help the locals or press on.",
          departure: "Travelers carry warnings downstream.", complete: encounter?.prep.trigger ?? "A safe crossing is identified.",
          consequence: encounter?.prep.aftermath ?? "The party knows where the road emerges.",
        } };
      }),
      routes: [
        { from: "inn", to: "marsh", description: "Follow the old road out of town." },
        { from: "marsh", to: "bell", description: "A sluice stair is exposed when the water falls." },
        ...activeChapters.map(({ route }) => route),
      ],
      mainStory: {
        conflict: oneOff
          ? "The drowned bell seals a burial vault. The dead inside are forcing it silent to break free and drive the flood into town."
          : "The drowned bell is both a warning and a seal on the vault; the failing seal sends water toward the town.",
        stakes: "The next major surge threatens the lower streets and could collapse the bell chamber.",
        milestones: [
          ...activeChapters.map(({ milestone }) => milestone),
          {
            areaId: "bell", objective: "Decide what to do with the bell and its failing seal.",
            clue: {
              revelation: "The bell must ring freely to hold the seal; the relief wheel is an alternative.",
              discovery: "Read the diagram beside the sluice controls.",
              fallback: "Ansel explains the seal when asked, or the party can see the cracks close each time the bell rings.",
            },
            skillChallenges: [
              {
                trigger: "A hero studies the vibrating fittings and how the cracks respond to each toll.",
                check: { skill: "investigation", dc: 10, reason: "Trace what is stopping the bell from ringing freely" },
                success: oneOff ? "Identify the fitting the skeletons are working to break and the low stone rail that gives cover when defending it." : "Identify the final fitting that must stay in place, and show the goblins how close they are to breaking the seal.",
                setback: "The fittings are hard to distinguish under the spray. The next toll exposes the closing cracks, but the surge makes the lower stair unsafe.",
              },
              oneOff ? {
                trigger: "A hero asks Ansel to leave his vigil and help open the upper sluice stair.",
                check: { skill: "persuasion", dc: 10, reason: "Win Ansel's help opening the upper stair" },
                success: "Ansel opens the upper stair so the party can start the fight on the covered landing.",
                setback: "Ansel stays to organize the evacuation. The party can use the exposed lower stair.",
              } : {
                trigger: "A hero bargains with the goblins to leave the last fitting while there is still a way out.",
                check: { skill: "persuasion", dc: 15, reason: "Convince the scavengers to leave the final fitting" },
                success: "They give up the fitting for safe passage, leaving time to free the bell before the surge.",
                setback: "They insist on taking it. The party can intervene or reach the relief wheel from the upper landing and risk flooding the mill yard.",
              },
            ],
          },
        ],
        climax: {
          encounterIndex: 0,
          routes: [
            { approach: "Free the bell", consequence: "The seal holds.", objective: {
              condition: "bell-released", commands: ["Free the bell","Release the bell","Free the clapper","Free the jammed bell clapper"], result: "The bell rings.",
              explanation: "A carving on the bell shows its sound tightening the flood seal. Freeing the jammed clapper protects both streets and yard, but means reaching over the flooded stair.",
              aftermath: oneOff ? "Mara watches the river fall below the lowest ferry step. The next morning, she sets out bowls of hot stew as the first ferrymen stamp the mud from their boots." :
                "The ferrymen can use the lower steps again. Show one returning to work." } },
            { approach: "Divert the surge", consequence: "The mill yard floods instead.", objective: {
              condition: "channel-open", commands: ["Divert the surge","Pull the emergency lever","Open the relief channel","Turn the primed wheel to divert the water"], result: "The surge floods the mill yard instead.",
              explanation: "The lever is within reach on the landing. The relief channel carries water away from the streets through the mill yard.",
              aftermath: oneOff ? "Mara opens the inn to mill hands carrying sacks of sodden flour up the dry street. Later, she reads the blurred names in the pay ledger aloud while the porters fill in the gaps." :
                "At the mill a flour porter on the upper step tries to dry a wet pay ledger. The week's wages depend on reading those names." } },
          ],
          decision: oneOff
            ? "From outside the chamber, the party can see both controls before the dead close in. Approach along the stone rail to defend the bell fitting and spare the mill, or take the upper landing to fight near the relief wheel and divert the surge into the mill yard."
            : "The party can protect the bell and restore its seal, or open the relief channel from the upper landing at the cost of flooding the mill yard.",
          payoff: "Show the party where the surge goes: the river falls below the doorsteps, rushes into the mill yard, or forces the people they warned to flee to high ground.",
          ...(oneOff && {
            requiredBattle: {
              opposition: "The drowned dead are bound to break the bell seal. They neither bargain nor flee and attack anyone trying to use either control.",
              leverage: "Ansel can open the upper stair to give the party cover near the wheel. Examining the bell reveals a second covered position from which to defend the final fitting.",
              escalation: "As the water rises, the skeletons wedge the clapper and begin wrenching off the final fitting. They contest both stairs. If nobody stops them, the seal breaks and the streets flood.",
            },
          }),
        },
        endings: [
          oneOff ? "If the party destroys the skeletons and frees the bell before the surge, the seal holds and the town keeps its warning." : "If the party frees the bell before the surge, its seal holds and the town keeps its warning.",
          oneOff ? "If the party defeats the skeletons and opens the relief wheel, the mill yard floods but the lower streets are spared." : "If the party opens the relief wheel, the mill yard floods but the lower streets are spared.",
          "If neither succeeds, the vault collapses; whoever the party warned can escape to higher ground.",
        ],
      },
      sideStories: [
        oneOff ? {
          title: "The missing brother",
          areaId: "marsh",
          hook: "At the last dry step before the chamber, Mara's brother calls from a stranded punt. The party can pull him ashore to warn the mill or borrow his punt to reach the upper landing unseen, leaving him on high ground without a way to warn the workers.",
          outcome: "A warning clears the mill yard before anyone opens the relief wheel. Using the punt instead gives the party an unseen approach to the covered landing. If they pass him by, he finds his own way to shelter after the surge.",
        } : {
          title: "The missing brother", areaId: "marsh", hook: "Mara asks you to look for her brother.", outcome: "Bring him back from a reed island or let him find his own way to shelter after the surge.",
        },
        ...activeChapters.map(({ sideStory }) => sideStory),
      ],
      npcs: [
        { name: "Mara Vell", role: "Innkeeper", motive: "Find her brother and protect the town.", areaId: "inn",
          portrayal: "Short practical questions. Wipes the same bowl while worried. Saw her brother leave but not where he went. Keeps a hot meal for anyone who brings word of him." },
        { name: "Brother Ansel", role: "Priest", motive: "Keep the bell's seal intact.", areaId: "inn",
          portrayal: "Measures his words between breaths, rubbing a bronze token. Knows the seal, not the flood's path. Offers the stair key to those who promise to warn the mill." },
        ...activeChapters.map(({ npc }) => npc),
      ].map((npc) => ({ ...npc, conversation: {
        voice: npc.name === "Mara Vell" ? "Short, practical sentences. Measures distance in crossings." : npc.portrayal,
        reaction: npc.name === "Mara Vell" ? "Stops folding towels at news of her brother." : "Pauses to weigh bad news.",
        changesMind: "A firsthand report outweighs an old map.", routine: npc.motive,
        knows: npc.portrayal, suspects: "The surge will return.", mistaken: "Believes the lower road is still dry until corrected.",
        conceals: "None.", trade: npc.motive, initiates: "Ask about the last promise when the party returns.",
      }, agenda: {
        fear: npc.name === "Mara Vell" ? "Her brother is stranded." : "The low streets will flood.",
        belief: npc.motive, offstage: npc.name === "Mara Vell" ? "Signal for returning travelers." : "Warn nearby households.",
        leverage: npc.portrayal,
      } })),
      encounters: encounters.map((e,i) => i ? e : { ...e, prep: { ...e.prep, challenge: {
        kind: "hold" as const, rounds: 3, goal: "Hold the passage for three rounds or win sooner.",
        success: "Travelers reach the upper landing.", failure: "The last travelers are stranded below.",
      } } }),
      oneOffRoute,
      detourGuidance: [
        "The ferrymen explain which lights mark dry land; if asked about the crossing, one recalls a bell toll from the old road. At the roadside, the current briefly reverses when the bell tolls. Either lead can come first. If asked who took the road, Mara says her brother went to look for the bell. If the party lingers or goes elsewhere, a ferryman returns to warn that water has reached the lowest road marker.",
        oneOff
          ? "If the party makes quick progress toward the chamber, bring The missing brother to their approach: a stranded punt has drifted to the last dry step. They can answer him or keep going without stopping. Travelers report bones climbing from the flood and carry evacuation warnings. If the heroes abandon the chamber, the seal breaks; evacuation can save people but leaves the streets flooded and the drowned dead loose."
          : "Let the flood advance if the party leaves town. Travelers can carry warnings and debris from the chamber can reveal its old diagram. Let evacuation be a valid outcome.",
      ].join(" "),
      preparation: {
        invitations: [
          { areaId: "marsh", aptitudes: ["sailor","survival","nature"], npc: 0,
            opportunity: "Read the drift of the stranded punt.", dilemma: "Use it to approach unseen or send a warning?",
            payoff: "Let Mara respond to news of her brother." },
          { areaId: "bell", aptitudes: ["religion","history","cleric"], npc: 1,
            opportunity: "Compare the markings on the fittings to Ansel's token if seen.",
            dilemma: "Trust the old seal or divert the water?", payoff: "Show which warning the town will rely on next year." },
        ],
        branches: [{ areaId: "marsh", subject: "Mill warning", affects: "bell", minutes: 60, npc: 0,
          commands: ["Rescue Mara's brother","Pull him ashore","Ask the ferryman to warn the mill"],
          requestAreas: ["inn"], dispatch: { commands: ["Let the ferryman leave promptly with the warning","Send the ferryman to the mill"],
            result: "The ferryman leaves with the warning." },
          success: "Mara's brother warns the workers; the yard is clear.", failure: "The punt drifts away before a warning can be sent.",
          delay: "The flood cuts off the path to the mill.", negotiation: "The ferryman carries the warning to the mill.",
          detour: "The workers have no warning from the causeway.",
          followUps: [
            { outcome: "success", condition: "channel-open", areaId: "inn", subject: "Mill shelter", change: "Mara lends the evacuated crew her loft." },
            { outcome: "detour", condition: "channel-open", areaId: "inn", subject: "Mill pay", change: "A flour porter on the upper step holds up a dripping pay ledger. The workers need help saving the names." },
            { outcome: "negotiation", areaId: "inn", subject: "Warning received", change: "The millers have sent the ferryman back with a list of safe landings." },
          ] }],
        mysteries: [{ truth: "The bell maintains the flood seal.", timeline: "The builders adapted it after the previous flood.",
          motive: "Protect the lower streets.", contradiction: "The warning sounds dangerous because the toll coincides with a surge.",
          leads: [{ areaId: "inn", source: "Ansel", clue: "His order tends the seal." },
            { areaId: "marsh", source: "current", clue: "The current reverses at a toll." },
            { areaId: "bell", source: "masonry", clue: "The cracks close when it rings." }] }],
        developments: [
          { areaId: "inn", trigger: "departure", subject: "Inn shutters", change: "Mara hangs a second lamp to guide returning travelers.", npc: 0 },
          { areaId: "marsh", trigger: "elapsed", minutes: 30, subject: "Causeway", change: "Water covers the lower stones. The raised path stays dry." },
        ],
        history: [
          { event: "A prior flood buried the town's bronze warning bell beneath the marsh.", presentDayImpact: "Its builders turned the buried bell into a seal, and Ansel's order still maintains it." },
          ...activeChapters.map(({ history }) => history),
        ],
        puzzles: (pacing ? [...approachPuzzles.slice(0, puzzleCount - 1), reliefWheelPuzzle] : [
          { ...reliefWheelPuzzle, fallback: "A sign marks an emergency lever. It opens the channel slowly, giving the mill less time to get clear." },
          { areaId: "hall", title: "The sluice charter", setup: "Find the lower streets' charter in an index written before the streets were renamed.", clues: "The lower streets run between the mill and the bridge. On the old map, Reed Row runs between those landmarks.", hints: { notice: "The mill is older than the street signs.", compare: "Which road on the old map connects the same two landmarks?" }, solution: "Look for the lower streets under their old name, Reed Row.", fallback: "Wait for Ivo to search or borrow Ansel's copy." },
          { areaId: "ferry", title: "The towpath signs", setup: "Three mooring signs point in different directions. Which path reaches the higher landing?", clues: "Sella's high-water ferry has a carved heron on its bow. Each sign bears a different bird.", hints: { notice: "The paint has worn off the signs, but the carvings are deep.", compare: "Which carving matches the ferry used during floods?" }, solution: "Follow the heron post to the higher landing.", fallback: "Wait for Sella to guide the party or take the longer route along the high bank." },
        ].slice(0, scope.puzzles).map((item) => ({
          mechanics: item.areaId === "hall"
            ? { steps: ["Find the charter under Reed Row"], rule: "Landmarks survive renaming.", misconception: "Search under today's street name.", distinguishingTest: "Compare the mill with the bridge.", partialFeedback: "The mill borders several streets.", alternative: "Ask the clerk for the old name.", bypassCost: "Wait for Ivo." }
            : { steps: ["Follow the heron post"], rule: "Match the high-water ferry emblem.", misconception: "Follow the brightest paint.", distinguishingTest: "Check the bow against the carvings.", partialFeedback: "The faded colors are unreliable.", alternative: "Trail the ferry.", bypassCost: "Take the longer path." },
          ...item,
        }))).map(withMoves),
        traps: [
          { areaId: "bell", title: "Counterweight step", warning: "A dry tread sits proud of the others, with chain marks overhead.", trigger: "The raised tread is pressed.", bypass: "Step over it or brace the descending gate.", consequence: "The gate cuts off the short exit; use the upper landing until it can be reset." },
          { areaId: "hall", title: "Archive alarm", warning: "A cord runs from the cabinet door to a brass chime.", trigger: "The cabinet opens with the cord still attached.", bypass: "Ask Ivo for access or hold the chime steady.", consequence: "A steward arrives and asks the party to explain their search." },
          { areaId: "ferry", title: "Loose landing plank", warning: "Fresh rope and a chalk cross mark the loose board.", trigger: "Someone crosses the marked plank.", bypass: "Stick to the bank or ask Sella to rope off the board.", consequence: "The board tips, soaking dropped gear and delaying the crossing." },
        ].slice(0, scope.traps),
        rewards: [
          { areaId: "inn", title: "The elders' purse", condition: "Return with news of the seal or help evacuate the lower streets.", loot: "10 gold pieces per hero." },
          ...activeChapters.map(({ reward }) => reward),
        ],
        partyGuidance: "Give every hero time to react to the water. For a smaller group, let an ally manage ropes and have the flood rise in stages. For a larger group, offer parallel rescue tasks without requiring them. Count per-hero loot using the actual party size.",
      },
    },
  };
}
