import type { ChristmasStoryId } from "@dnd/shared/campaign-templates";

// The first passage follows the witnessed choice. Put earned callbacks
// between it and the last passage so the story ends on its central question.
type Scene = readonly [response:string, later:string];
export const shortClosings:Partial<Record<ChristmasStoryId,readonly [Scene,Scene]>>={
  "missing-christmas-star":[
    ["At the third bell the sleigh lands. You carry the giant biscuit out to the driver. Dotti keeps watch over Pip through the night.",
     "At dawn Dotti fits a new brass feather to Pip’s wing. He wakes, but Grandad’s songs are gone. The children whistle him a new tune about their midnight ride. That evening Dotti hangs the village star on the empty iron hook at the bakery."],
    ["Dotti cups Pip in her hands as the third bell fades into the storm. The children fold their riding scarves away until next Christmas.",
     "Dotti mends Pip’s wing with a new brass feather. At sunrise you bring the star back to the bakery. As Dotti hangs it on the empty iron hook, Pip sings the late sleigh home. You carry the giant biscuit out to the driver."],
  ],
};
export const closingScenes:Record<ChristmasStoryId|"christmas-star"|"remembered-glass",readonly [Scene,Scene]>={
  "missing-christmas-star":[
    [
      "For a moment the snow above Hollybrook shines so brightly that you can see each flake turning. Then a pair of runners cuts through the light. The third bell rings right over the bakery, and the children lose their place in the carol.\n\nDotti watches the sleigh land. In her hands the little brass bird is quite still. She tucks the wool around Pip’s wings and draws a chair up to the workbench. “I’ll stay with him,” she says. “Will someone tell the children he’ll be late?”\n\nDownstairs Clem has the giant biscuit ready. You carry it out to the landing field, one point apiece, and the driver takes the weight just as the middle starts to sag.",
      "At midnight the children sail over the pines, their scarves streaming behind them. Dotti watches from the workshop. Just as the sleigh clears the tallest tree, the last speck of gold inside Pip goes out.\n\nBy dawn Dotti has cut a new feather from a scrap of brass and pinned it into the gap in Pip’s wing. Sunlight warms his feet. He grips her thumb. She whistles the first two notes of Grandad’s song. Pip tilts his head, waiting for her to finish.\n\nShe tries every tune she knows. Each one is new to him.\n\nThat evening you carry the village star back to the bakery. Dotti slips it onto the empty iron hook. Below her, the children are teaching Pip a song about the ride. He likes the part where the sleigh dips and everybody squeals.\n\nGrandad’s songs never come back. But the next morning, when Pip whistles at the window, Clem gets flour all down his apron trying to squeal in tune."
    ],
    [
      "Dotti whistles two notes. Pip answers with the little twist Grandad always put on the third. One brass foot closes round her thumb.\n\nHigh above the roof, the third sleigh bell rings. The sound dwindles into the storm. Down in the square, one by one, the children unwrap their riding scarves. They’ll have to wait a whole year for another midnight ride.\n\n“I took the whole village’s light,” Dotti says softly. “I was so frightened of losing him, I never thought to ask.” She looks up at you. “I’ll go and tell them.”",
      "While the starlight keeps Pip warm, Dotti cuts a feather from a scrap of brass and pins it into the gap in his wing. He tests the repair with a short, wobbly flight from the bench to her shoulder. This time he stays there.\n\nAt sunrise you carry the village star back to the bakery. Dotti slips it onto the empty iron hook. Five points of light dance across the frosted window, just where Clem stood looking for them the night before. A child whistles two notes. From Dotti’s shoulder, Pip supplies the third. Then he flings his wings wide and sings the village awake, all the way from the first low trill to the high, ridiculous flourish at the end.\n\nThis time a bell answers. The sleigh comes skimming over the chimney pots, its runners hissing through the snow. You carry the giant biscuit out to the landing field. The driver climbs down and looks from the enormous biscuit to the little bird. “Was that you I heard all the way up there?”\n\nPip puffs out his chest. Dotti points to you. “He had help.”\n\nFor years afterward, the children of Hollybrook leave a little gap in the last verse of their Christmas carol. And every year, right on cue, a brass bird fills it."
    ]
  ],
  "midnight-sleigh-express":[
    [
      "The last carriage clears the tunnel with a hand’s breadth to spare. Up on the platform, the parcels left behind settle into the snow. Nico picks one up and brushes the label clean. “We’d better make a list of who’s still waiting.”\n\nThe wire clicks. Orla reads out the receipt for half a load, then takes a pencil and draws Pine End on the map. She presses so hard the name shows through on the back.",
      "At midnight the first parcel in Pine End goes round the whole room. It’s a box of coloured chalk. By breakfast the children have drawn a railway the length of the village, with a station at every doorstep still waiting for a gift.\n\nNico sends you a copy of the new timetable. In the space beside Pine End, in Orla’s firm hand, are the words “Always stop here.”"
    ],
    [
      "The whole train leans into the climb. Nico walks from carriage to carriage, counting the parcels again as the tunnel mouth dwindles below. At the last one he sits down hard. “All aboard,” he says, and starts to laugh.\n\nOrla draws Pine End onto the map. Long after the stars fade, the little light on the mountain is still moving.",
      "Christmas dawn comes and goes in Pine End. The children are halfway through a very late breakfast when the windows begin to rattle. There’s a rush for the platform in slippers.\n\nThe receipt comes over the wire one parcel at a time. Orla reads every line aloud to you. At the bottom someone has added a message in enormous crooked letters. “We saw you coming all the way down the mountain.”"
    ]
  ],
  "gingerbread-uprising":[
    [
      "Basil kneels at the edge of the dance floor to pin a parade ribbon on the smallest gingerbread soldier. The soldier salutes so smartly that a sugar button pops off. A hundred faces peer out of the castle windows to see what Basil will do.\n\nBasil sews it back on with a strand of icing. The whole castle cheers.",
      "The winter dancers come to collect their shoes. There’s a long silence as they take in the castle planted squarely in the middle of the floor. Then Posy looks out at the frozen square. “Anybody got skates?”\n\nEvery Christmas morning after that, the castle leads the parade along the ice. At the turn where you gave it a home, a tiny soldier in a faded ribbon still calls the salute."
    ],
    [
      "The castle settles onto the bakery tables with a sigh that smells of cinnamon. Basil holds up a little brass address plate. “What shall I put for the street?” A voice from the battlements calls down, “Somewhere we can stay.”\n\nThat’s what Basil engraves. It takes three tries to fit it all in.",
      "There’s nowhere to set out the pie fair this year. Instead the bakers go door to door, and people who’ve never made it to the square get first pick of the pies.\n\nOn Christmas morning the castle sets out at the head of the parade. When it gets back, the smallest soldier makes a great ceremony of polishing the address you helped them win."
    ]
  ],
  "last-carol-at-frostgate":[
    [
      "The silver sails slide past the rocks without a sound. Silas bows. One by one the figures along the rail take off their caps, and in the choir loft Iona has to stop singing to get her breath.\n\nBeyond the harbour mouth the fishing fleet turns back out to deeper water. Their families settle in for a long watch.",
      "At first light the fishing boats come in crusted with salt. On the quay a fisher asks who sang the second line. Silas points up at the loft. “For the first time in years,” he says, “we had an answer.”\n\nEvery Christmas after that, the choir sings the names of the lost sailors. Between names they leave enough silence to hear the water lap against the steps where you brought the ship home."
    ],
    [
      "One wet bow after another noses into the harbour. Silas counts the fishing boats aloud. When the last one bumps against the quay, a cheer goes up so loud it shakes the choir sheets.\n\nOut beyond the rocks a silver sail folds into the fog. Silas keeps looking long after it’s gone. “Another year,” he says.",
      "At supper the fishers crowd onto the benches, smelling of tar and salt. They want to know who got them through the rocks. Iona tells them what you did, and the room goes quiet when she gets to the silver sail.\n\nFrom that winter on, the choir sings each fisher’s name on Christmas Eve. One stall stays empty for the crew still at sea. Iona lays a fresh song sheet there every year."
    ]
  ],
  "reindeer-on-strike":[
    [
      "The first reindeer takes three running steps, stops, and looks back at the glowing rest stops. Vera waits. Only when the whole team is ready does the sleigh lift off, its runners spraying snow against the radio hut.\n\nKit lets out a breath into the microphone. From high above comes a distinctly amused snort.",
      "Vera calls in from the hills. The gifts are down safely, and the islands have been told to expect a delay. Then the radio goes quiet for a full quarter of an hour. This time Kit lets it.\n\nNext winter there’s a fat orange carrot drawn at every rest stop on the chart. Beside the first one, in Kit’s handwriting, is a reminder of the night you changed the timetable. “Wait for the snort.”"
    ],
    [
      "A line of lights curves out over the black water. The lead reindeer tests the first few yards of runway at a walk. Vera keeps the reins loose. Then eight sets of hooves dig in together and the sleigh climbs out over the sea.\n\nKit gets on the radio to the hills. “I’m afraid it’ll be a wait. Yes, they’re taking their breaks. Every one.”",
      "By morning the island docks are piled high with gifts. Vera’s report breaks off halfway through. There’s a splash, a startled laugh, and the unmistakable sound of a reindeer drinking from the microphone end of a bucket.\n\nThe islanders remember the deal you made possible. Next winter the first thing Vera sees offshore is a floating oat bar, with a dry seat for the driver."
    ]
  ],
  "gift-of-thaw":[
    [
      "Warmth rolls out under the trees. A child holds both palms to the fire, then presses them against the cheeks of a shivering parent. Rowan shifts along to make room for another family. Soon there’s a ring of steaming shoulders around the hearth.\n\nOverhead, frost is closing around the apple buds.",
      "In spring Fern walks the rows twice before she finds a blossom. Only a handful have survived. She ties a scrap of wool beneath each one so nobody knocks it loose.\n\nWhen the first apple is ripe, the families who shared your fire gather under the tree. Fern cuts the apple into slices so thin the sun shines through them. There’s a taste of summer for each person there."
    ],
    [
      "The ground gives a little sigh. A dark line of thaw runs from tree to tree, following the roots beneath the snow. Above it the air stays bitterly cold.\n\nRowan draws the coldest children close to the last small cookfire. The families sit shoulder to shoulder until daylight, taking turns on the windy side.",
      "In spring the whole valley turns pink. Fern walks out between the trees and comes back laughing, with petals caught in her hair. “I tried to count them,” she says. “I couldn’t get past the first branch.”\n\nThat autumn, when the families gather to wrap the apples, they set aside the first basket in your honour. It takes two people to lift it."
    ]
  ],
  "snow-globe-heist":[
    [
      "The ground settles. A flurry of snow drifts straight down for the first time since the globe was lifted. Mira rings the market bell, and the children count the echoes off the glass.\n\nBeyond it, the collector’s shelves stretch away into the dark. Tess folds a paper star very slowly. “I’m going to miss that shop window.”",
      "The next morning a row of enormous noses presses against the globe. The collector’s grandchildren have come for opening time. One small hand holds up a crumpled attempt at a paper star.\n\nTess faces the glass and shows them the folds, just as she showed you. By evening the shelf above the market is hung with a whole new sky."
    ],
    [
      "Mira sings until the voice tube hums against the palm of her hand. The collector leans close to catch the last words. Then the great hands around the globe lift it, and the familiar shop window swings back into view.\n\nOutside, the collector walks away humming the town’s tune.",
      "At dawn old friends crowd around the glass for the market opening. Tess holds up a paper star. On the other side of the window a child unfolds a matching one, carefully saved through the night.\n\nFor a while the only sound in the square is the rustle of paper. Then Mira taps out a new rhythm with her heel. By closing time half the market is keeping time with her."
    ]
  ],
  "twelve-nights-of-christmas":[
    [
      "The ferry rope slaps the water. Wren runs the length of the rail and gets one word out. “Goodbye!” The captain cups both hands around a promise to write, and the current carries the ferry beyond the last candle boat.\n\nAt the inn, Lark is still holding up a cup. The clock ticks once past midnight. Then it ticks again.",
      "Morning comes. The dog sneezes just once, rolls over and goes back to sleep. Lark starts to laugh so hard the tea spills.\n\nWren lights a fresh candle by the window. It becomes a habit, one new flame for each new morning. The first letter from the captain begins with a date none of you have lived through before."
    ],
    [
      "The tide ebbs beneath the waiting ferry. Wren unfolds the finished letter and reads it across the rail, stopping twice to start a line again. There’s time for that now. When the last page is done, the captain answers with a farewell song.\n\nBack at the inn, Lark lowers the cup. Midnight has come and gone.",
      "On the next tide the ferry finally sails. Wren walks beside it to the end of the quay, singing the captain’s part from memory. The last note carries long after the candle boats are out of sight.\n\nThe village takes up a new custom after the night you gave them. Each morning someone at the inn starts a song, and whoever is awake sings the next line."
    ]
  ],
  "nutcracker-night-watch":[
    [
      "The last two bags land side by side. Captain Otto waits for the alarm. In the silence you can hear the little squeak of a mouse trying to whistle through its teeth.\n\nHazel kneels and offers the mouse a tiny whistle. “Try that.” The first blast knocks Otto’s hat clean off.",
      "By the next watch there’s a mouse riding on each nutcracker’s shoulder. One can see over the parcels, the other can hear a loose spring from the far side of the room.\n\nOtto still tells recruits about the night you spent the last spring. At the good part he takes his hat off in advance."
    ],
    [
      "The alarm rings out, loud and clear. Beside it the two sorters look down at the heaps still waiting to be packed. Hazel holds out a length of string. “You tie. I’ll hold.”\n\nFor the rest of the night the workshop keeps time to the pull of string, the rustle of paper and the occasional squeak of a knot pulled too tight.",
      "At dawn Hazel ties off the last of the two loads with sore fingers. Captain Otto inspects the knot and gives it a solemn salute. A mouse beside him does the same.\n\nFrom then on a mouse joins each nutcracker on watch. When the alarm you kept working sounds, two very different voices call out together, “Present!”"
    ]
  ],
  "christmas-star":[
    [
      "Pip catches a red parcel as the sleigh skims the rooftops. The driver swings a mitten overhead in thanks. Below, the last gleam fades from the house lamps, and for a moment all you can hear is the soft thump of parcels landing in snow.",
      "Later, families pass candles down the long supper table so everyone can see to open their gifts. The smallest children take turns holding the light for the oldest hands to undo the knots.\n\nAt the far end of the table Pip is still holding the red parcel. “I like this bit,” Pip says, watching the candle come closer. “When it’s nearly your turn.”"
    ],
    [
      "Pip spots a little face grinning in every bright window. High above the roofs the sleigh bells fade into the snow. A child looks up at the empty sky, then presses a lamp close to the glass to light the way back.",
      "Later, the children leave warm socks for the driver and wake to the sound of a sleigh at sunrise. The driver tries on every pair at once, to general delight, and has to make the deliveries in stocking feet.\n\nFor the rest of the winter, a lamp shines in the tower window for anyone coming home late. Pip calls it your light."
    ]
  ],
  "remembered-glass":[
    [
      "Frigg watches the artisans stir as the stone recedes. Someone coughs. Someone else starts to cry. Alden curls his fingers around a cup again and turns it slowly, marvelling at the small rough spot where the glaze has chipped.\n\nOutside, the plume settles on the river. The first warning goes up before the next boat can put in.",
      "Later, the fish stalls stand empty at the closed quay, and Alden carries water from upstream because the river here is unsafe. The walk takes most of the morning.\n\nOn the way back, a familiar voice calls out to take the other handle. It belongs to an artisan who stood silent as stone when you arrived. Together they carry the water home."
    ],
    [
      "Frigg puts down her chalk as the vapor clears. For the first time in days there are no more names to erase. The petrified artisans remain stone. Frigg goes from one to the next, saying each name aloud before leaving the room.",
      "Later, boats unload at the busy quay and Alden steadies his cup with his good hand. Water runs clear between the pilings. The morning catch sells out before noon.\n\nAt the guild, Frigg has begun a fresh list in chalk. Beside each artisan’s name there’s room for the treatments tried and the ones still to try. The first line carries the date you stopped the vapor."
    ]
  ]
};
