import type { ChristmasStoryId } from "@dnd/shared/campaign-templates";

import type { AdventureStory } from "../one-off-framework";

// Only the scene, quest and visible cast belong in the public introduction.
// Each choice supplies the price before commitment and the outcome after it.
export const stories:Record<ChristmasStoryId,AdventureStory>={
  "missing-christmas-star":{
    foe:"Soot sprite",
    journey:["A warm crumb melts a pinhole in the snow.","A trail of sparks curls under the eaves, fighting the wind.","Behind the bricks, a tiny spring ticks twice and stops."],
    places:["Hollybrook Bakery","Chimney Walk","Hearth Workshop"],
    trail:"Up among the chimney pots, the snow smells of burnt sugar. Soot freckles the white roofs.",
    patrol:"Halt! We have enough trouble with sparks that bite. Who sent you?",
    rescue:["biscuits","a bucket of flour","Clem stacks the rescued biscuits into a golden tower.","The biscuits vanish in the flour, leaving five little star prints."],
    finale:"sockets",stage:"A cold brass bird lies under the hearth lantern, its wings wrapped around a star.",
    witness:["Clem","baker","I opened the oven and the soot flew OUT into the wind! Look at those tiny boot prints."],
    keeper:["Dotti","toy maker","Pip needs heat to tick again. I thought I had time to put the star back."],
    scene:"Clem pulls a tray of star biscuits from the oven. Outside, the real Christmas star is missing from its post. Black specks drift against the wind.",
    quest:"Find the star before the sleigh flies past Hollybrook.",
    trace:"Tiny boots left a trail of soot from the empty post to Dotti’s workshop.",
    record:"An old carol says a star can wake a cold hearth or shine a road through snow.",
    truth:"Dotti borrowed the star to warm Pip, her clockwork bird, when the storm put out the hearth.",
    foes:"soot sprites",threat:"They gulp hot sparks and spit out cold black rings.",loss:"The sleigh circles in the dark and Pip stays silent.",
    choices:[
      ["sky","Guide the sleigh now, leaving Pip cold until dawn.","The sky lever rises and the star lights the sleigh road through the storm.","Dotti wraps silent Pip in wool as the sleigh lands beside the bakery. At dawn, she warms him by the oven and he whistles for breakfast."],
      ["hearth","Warm Pip now and make the sleigh wait for daylight.","The hearth lever rises and starlight fills the lantern, warming Pip until his wings beat.","Dotti catches Pip in both hands and promises to ask next time. At sunrise, his whistle welcomes the late sleigh."]
    ]
  },
  "midnight-sleigh-express":{
    foe:"Runaway snowplow",
    journey:["A mitten on a string swings from an empty mail hook.","A parcel rattles past on rollers. Its label says PINE END in a child’s careful letters.","The rails sing under your boots. Far downhill, a single house blinks its porch light."],
    places:["Caboose","Parcel Siding","Summit Points"],
    trail:"Mail sacks sway on their hooks. Somewhere uphill, a runner squeals against a rail.",
    patrol:"Last train’s gone. What business have you up the mountain?",
    rescue:["tickets","a cocoa mug","Nico punches a tiny moon into each dry ticket.","Nico hangs the cocoa-stained tickets on a string to dry."],
    finale:"keys",stage:"The loaded sleigh waits at the points. A wire runs from a receipt printer down to Pine End.",
    witness:["Nico","conductor","That bell belongs on the lead sleigh. It rang three times, the signal for a missing stop!"],
    keeper:["Orla","retired switch spirit","I rang the bell. Even a village too small for a map deserves a delivery."],
    scene:"The lead sleigh slides into the tunnel and vanishes. Behind you in the caboose, its brass bell rings so hard the cocoa jumps out of every cup.",
    quest:"Find the driverless sleigh and get its gifts to the missing stop.",
    trace:"Fresh runner marks turn uphill toward the points. A tag in the groove reads Pine End.",
    record:"The new timetable skips Pine End. The old one has a tiny house drawn beside the name.",
    truth:"Orla rang the bell by magic because Pine End vanished from the map.",
    foes:"runaway snowplows",threat:"Their spinning brushes fling snow in every direction.",loss:"The loaded sleigh stays at the points and Pine End waits.",
    choices:[
      ["shortcut","Deliver by midnight but leave half the parcels behind to fit the narrow tunnel.","The shortcut lever rises and half the load slides onto the platform as the sleigh shoots downhill.","Orla reads the wired receipt for half a load and draws Pine End on the map. Later, the village shares the first gifts while the rest wait at the summit."],
      ["pass","Take every parcel over the pass but miss Christmas dawn.","The pass lever rises and the full sleigh glides onto the long mountain track.","Orla marks Pine End on the map as the sleigh climbs into the stars. Later, she reads the wired receipt for every parcel over a very late breakfast."]
    ]
  },
  "gingerbread-uprising":{
    foe:"Enchanted cutter",
    journey:["A warm breath of cinnamon fogs the shop windows.","Behind a crust of icing, a tiny voice counts heads. “Nineteen… twenty… where’s the drummer?”","Heat rolls off the ovens. A tiny drum beats a warning from the battlements."],
    places:["Fair Square","Sugar Arcade","Fair Hall"],
    trail:"A trail of sugar footprints runs up the pastry shop wall and straight across the ceiling.",
    patrol:"Those cutters stamped a star in my shield! How will you keep them away from the little ones?",
    rescue:["ribbons","an inkpot","Posy knots the bright ribbons into prize bows.","The ribbons splash into the ink and turn midnight blue."],
    finale:"crossing",stage:"The castle still blocks the ovens. Its windows are full of worried faces.",
    witness:["Posy","baker","My cake just asked for a lawyer. And the castle has planted both feet in front of the ovens!"],
    keeper:["Basil","mayor","I heard tiny voices begging us to cancel the tasting. They need a place to live."],
    scene:"THUMP. A gingerbread castle stomps across the fair hall. THUMP. Outside in the square a little icing soldier waves a white napkin.",
    quest:"Free the ovens and find a safe home for the gingerbread folk.",
    trace:"Sparkling wish sugar clings to crumbs shaped like tiny footprints.",
    record:"The judges have put every exhibit on the midnight tasting menu, right down to the smallest soldier.",
    truth:"Wish sugar woke the exhibits and the castle blocked the ovens to save its people from the tasting.",
    foes:"enchanted cutters",threat:"They snap at anything that moves, stamping stars in the floor.",loss:"The ovens stay blocked and the castle keeps watch.",
    choices:[
      ["dance","Give the castle the dance floor for good and lose the winter dances.","The dance lever rises and the castle marches clear of the ovens to its permanent home on the dance floor as Basil swaps tasting for a parade.","Basil pins a parade ribbon on the smallest soldier. Later, the castle leads the parade every Christmas morning and the dancers trade their shoes for skates."],
      ["bakery","Give the castle the bakery tables for good and lose the pie fair.","The bakery lever rises and the castle steps clear of the ovens to its permanent home on the tables as Basil replaces tasting with a parade.","Basil offers the castle a tiny brass address plate. Later, the bakers sell pies door to door and the castle leads the parade every Christmas morning."]
    ]
  },
  "last-carol-at-frostgate":{
    foe:"Hungry echo",
    journey:["Salt spray stings your cheeks.","A ship’s bell sounds offshore. A second bell answers from under the water.","A pale sail takes shape in the mist, thin enough to see the stars through."],
    places:["Choir Loft","Memorial Walk","Horn Tower"],
    trail:"Sea mist beads on the carved names of sailors. From far below comes the soft knock of boats against the pier.",
    patrol:"Speak softly. Even a whisper comes back hungry. Why must you pass?",
    rescue:["song sheets","a puddle","Iona clips the dry song sheets into the choir book.","The ink runs and Iona starts copying the music again."],
    finale:"echoes",stage:"Two great horns point out to sea. Silver sails gleam beyond the fishing fleet.",
    witness:["Iona","choir singer","I know every voice in this choir. That one sounds like a wave breaking on stone."],
    keeper:["Silas","cantor","I remember both lines. There is breath enough in the bellows for just one horn."],
    scene:"A voice rises from an empty choir stall. It sings a verse missing from every song sheet. Far below the abbey the harbor lights wink out, one by one.",
    quest:"Recover the lost verse and guide a crew through the fog.",
    trace:"Scratches on the old hymnbook leave a line legible, Call the sails of silver.",
    record:"A rubbing of a sailor’s grave marker adds the next line, Guide the lost ones home.",
    truth:"The missing verse guided the ghost ship home. Its echoes ate the light.",
    foes:"hungry echoes",threat:"The last word of every shout rattles back at you like hail.",loss:"Both crews wait outside the dark harbor.",
    choices:[
      ["silver","Guide the ghost ship home and leave the fishing fleet offshore until morning.","The silver lever rises and Silas sings both lines through the silver horn, drawing the ghost ship into port.","Silas bows to the silver sails as the fleet waits beyond the rocks. Later, the choir sings the names of the lost sailors every Christmas."],
      ["copper","Guide the fishing fleet in and leave the ghost ship at sea another year.","The copper lever rises and Silas sings the verse through the copper horn, guiding the fishing boats home.","Silas counts the boats as the ghost ship fades into fog. Later, the choir sings the names of the fishers and keeps a stall empty for the lost crew."]
    ]
  },
  "reindeer-on-strike":{
    foe:"Clockwork substitute",
    journey:["A hungry stomach rumbles louder than the wind.","Two harnesses hang from one peg. The leather is still warm.","A gust flips the flight chart over. Hooves stamp in the sudden quiet."],
    places:["Radio Hut","Feed Gallery","Cloud Runway"],
    trail:"Empty oat sacks flutter from the rafters. A reindeer nose leaves a foggy oval on the far window.",
    patrol:"The team won’t budge until somebody listens. What’s your plan?",
    rescue:["carrots","a drain","Kit ties the rescued carrots into a crunchy bouquet.","The carrots rattle down the drain and Kit starts peeling more."],
    finale:"keys",stage:"The team waits by the loaded sleigh, hooves planted firmly on the runway lock.",
    witness:["Kit","dispatcher","I got a list of demands by radio. The last line was a very loud crunch."],
    keeper:["Vera","pilot","My team will fly with snack stops. We can finish one route before the squall."],
    scene:"The radio crackles. “Runway locked! No snacks, no takeoff!” A carrot with a tiny parachute floats past the window.",
    quest:"Get the reindeer back in the air before the squall.",
    trace:"Ice fills the feed buckets right to the brim. Nobody has stopped here for oats.",
    record:"Someone crossed every rest stop off the flight chart to squeeze two routes into one night.",
    truth:"The reindeer locked the runway because the new schedule left no time to eat.",
    foes:"clockwork substitutes",threat:"Their metal antlers hook together as they charge the flight board.",loss:"The team stays grounded and both routes wait.",
    choices:[
      ["hills","Restore breaks and fly to the hills, keeping the islands waiting.","The hills lever rises, rest stops light up and the reindeer unlock the runway and launch Vera’s loaded sleigh toward the hills.","Vera radios back that the hills have gifts and the islands have a snow delay. Later, every flight chart has a big orange carrot at each rest stop."],
      ["islands","Restore breaks and fly to the islands, keeping the hills waiting.","The islands lever rises, snack stops light up and the team unlocks the runway and flies Vera and the gifts out to sea.","Vera radios back that the island docks are piled with gifts while the hills wait. Later, the team adds a floating oat bar to next winter’s route."]
    ]
  },
  "gift-of-thaw":{
    foe:"Frost thief",
    journey:["A single drop of meltwater lands warm on your wrist.","A bee crawls out of a crack in the ice, rubs its eyes and crawls back in.","A child holds out both hands to the roots as if to a fire."],
    places:["Valley Market","Apple Walk","Orchard Hearth"],
    trail:"One side of the path crunches underfoot. On the other, snowdrops nod in the wet grass.",
    patrol:"The frost thieves took the warmth right out of my tea. Why do you need to reach the gift?",
    rescue:["apples","a stone step","Fern displays the unbruised apples in a wreath of leaves.","The apples bruise on the step and Fern sets them aside for sauce."],
    finale:"sockets",stage:"Families huddle beside a gift bound to the roots by golden threads.",
    witness:["Fern","fruit seller","My apples froze solid, but look at that twig. It thinks spring is here already."],
    keeper:["Rowan","orchard guardian","I saved one spring inside that gift. We can spend it on the families or the roots."],
    scene:"A drop of water taps a frozen apple. From the market you see glass ornaments thawing around a gift rooted beside the orchard hearth.",
    quest:"Protect the gift and decide where its warmth belongs.",
    trace:"Buds swell on the side of each branch facing the gift. The tips facing the valley are frozen.",
    record:"A copy of the gift tag reads, One spring saved against a late frost, signed Rowan.",
    truth:"Rowan stored spring heat in the gift for the orchard, but cold families now shelter beside it.",
    foes:"frost thieves",threat:"They skim the heat off the air with long spoons of ice.",loss:"The gift stays shut and the families huddle under blankets.",
    choices:[
      ["fire","Open the gift here to warm the families, leaving the buds exposed to frost.","The fire lever rises and the gift opens in place, pouring spring warmth into the hearth.","Rowan shares the fire with every family under the trees. Later, only a handful of apple blossoms survive the late frost."],
      ["root","Protect the roots through the frost but leave the shelter cold tonight.","The root lever rises and the gift sends its warmth down through the roots.","Rowan shares the last small cookfire with the coldest children. Later, the whole valley fills with pink apple blossom."]
    ]
  },
  "snow-globe-heist":{
    foe:"Wind-up guard",
    journey:["A teacup lands somewhere outside with a thunderous clink.","The whole street tips. Apples roll uphill into a startled grocer’s apron.","An enormous ear presses against the glass. Even the loudest stallholder falls quiet."],
    places:["Market Square","Glass Arcade","Seal Room"],
    trail:"A giant thumbprint arches over the rooftops. Snow drifts sideways through the arcade.",
    patrol:"We’ve been shaken enough for one night. Why should we let you through?",
    rescue:["paper stars","a slush pile","Tess hangs the crisp paper stars above the stall.","The paper stars soak up slush and sag into little white boats."],
    finale:"keys",stage:"A key sits in the seal beside a voice tube. A giant ear presses against the glass.",
    witness:["Tess","stall keeper","A hand as wide as the sky picked us up. I can see a shelf full of other globes!"],
    keeper:["Mira","mayor","The collector wants a singing globe. Only the voice tube carries sound through the glass."],
    scene:"A huge hand lifts the globe. The market tilts and a wave of snow buries the fountain. The paths stay clear. Beyond the glass, a giant eye blinks.",
    quest:"Save the market inside the stolen globe.",
    trace:"A thin line of snow follows a crack along the outside of the base. No snow escapes.",
    record:"The maker’s label says the inner seal holds even on a tilt. The last turn of the key runs one lever.",
    truth:"A collector stole the globe for its songs but the seal blocks sound.",
    foes:"wind-up guards",threat:"They skate in tight circles, sweeping their poles across the controls.",loss:"The market stays tilted on the collector’s shelf, safe inside the seal.",
    choices:[
      ["level","Spend the last key turn to level the market here and stay in the collection.","The level lever rises and the key turns, settling the market safely on the collector’s shelf.","Mira props the stalls upright under the great glass sky. The next morning, the Christmas market opens for the collector and a crowd of visiting grandchildren."],
      ["voice","Spend the last turn on the voice tube and trade the town song for a trip home.","The voice lever rises and the key opens the tube, Mira offers a song and the collector agrees and sets the globe level back home.","Mira sings through the tube until the last note echoes across the fair. At dawn, old friends crowd around the glass for the Christmas market opening."]
    ]
  },
  "twelve-nights-of-christmas":{
    foe:"Wax double",
    journey:["Someone starts a toast you know by heart.","A splash, a yelp, a wet hat bobbing downstream. Then the very same hat sails past again.","A handkerchief flutters at the rail, caught halfway through a goodbye."],
    places:["River Inn","Candle Walk","Ferry Pier"],
    trail:"The river glitters with floating candles. Behind you, the same laugh rings out twice, hiccup and all.",
    patrol:"Haven’t we met eleven times already? Remind us why you’re here.",
    rescue:["letters","a pool of wax","Lark slips the rescued letters into a dry mailbag.","Wax seals the letters together and Lark starts easing them apart."],
    finale:"echoes",stage:"The captain leans over the rail beside the two ferry bells. The mooring rope pulls tight.",
    witness:["Lark","innkeeper","I have raised this cup twelve times. Each time the candle gets a little shorter."],
    keeper:["Wren","lamplighter","I wished the toast would never end. I could not bear to say goodbye to my friend at the wheel."],
    scene:"“To Christmas!” The clock strikes midnight. “To Christmas!” The same cup goes up again. Outside, one floating candle has drifted farther downriver.",
    quest:"Find what midnight keeps and let tomorrow come.",
    trace:"Twelve rings of wax mark the sill. The candle stands a finger shorter than the latest ring.",
    record:"A half-written letter reads, Dear Captain, I wish this night could last forever so I never have to say…",
    truth:"Wren wished away a farewell to the ferry captain, trapping the village in the same toast.",
    foes:"wax doubles",threat:"They copy every step a heartbeat late, dripping hot wax.",loss:"The ferry stays tied and the midnight toast begins again.",
    choices:[
      ["departure","Break the loop and sail this tide, with only a moment for goodbye.","The departure lever rises and the bell rings, breaking the loop and releasing the ferry rope.","Wren calls goodbye across the rail and the captain calls back a promise to write as the ferry sails. Later, Wren lights a fresh candle each morning."],
      ["encore","Break the loop but miss a tide for one last long goodbye.","The encore lever rises and the bell breaks the loop, holding the ferry for one more tide.","Wren reads the finished letter across the rail and the captain answers with a farewell song. Later, the late ferry sails and the village starts each morning with a song."]
    ]
  },
  "nutcracker-night-watch":{
    foe:"Rogue sweeper",
    journey:["A loose button spins like a coin on the boards.","A train of tiny sleds sits empty beneath the packing bench.","A scrap of wrapping paper flaps against the chute. It has a mouse-sized bow."],
    places:["Toy Workshop","Ribbon Walk","Packing Room"],
    trail:"Red ribbon unwinds from a spool overhead. Tiny black paw prints run along it in pairs.",
    patrol:"Those sweepers nearly brushed me down the chute! Why do you need to get past them?",
    rescue:["buttons","a floor grate","Otto sews the rescued buttons onto the watch coats.","The buttons bounce through the grate and Otto reaches for spare toggles."],
    finale:"crossing",stage:"A second sorter guards both loads. A mouse points to the last spring between the alarm and the bagger.",
    witness:["Otto","watch captain","The last bundle vanished between two ticks of the clock. Now the wall is squeaking!"],
    keeper:["Hazel","head sorter","There are two of us here to pack by hand. The last spring can run the alarm or the bagger."],
    scene:"At midnight a row of nutcrackers snaps to attention. One sounds the alarm. An empty hook swings above a trail of soot and something scratches inside the wall.",
    quest:"Find the missing bundle before the morning collection.",
    trace:"Tiny sooty paw prints lead from the empty hook to Ribbon Walk.",
    record:"The packing slips list a second load of mouse-sized gifts with no bag assigned.",
    truth:"The mice took the bundle so someone would notice their stranded gifts.",
    foes:"rogue sweepers",threat:"They whirl their brushes and try to sweep both loads down the chute.",loss:"Both loads remain unpacked and the watch keeps searching for help.",
    choices:[
      ["bagger","Spend the last spring to bag both loads now and lose the alarm.","The bagger lever rises and the last spring powers the bagger, sealing both loads as the alarm falls silent.","Hazel gives a mouse a tiny whistle for the silent night. Later, mice and nutcrackers share the watch in pairs."],
      ["alarm","Power the alarm and leave both sorters packing by hand until dawn.","The alarm lever rises and the last spring winds the alarm as both sorters start packing by hand.","Hazel ties the last of both loads at dawn with sore fingers. Later, a mouse joins each nutcracker on watch beside the ringing alarm."]
    ]
  }
};
