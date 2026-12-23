import type { ChristmasStoryId } from "@dnd/shared/campaign-templates";
import type { CampaignPlan } from "@dnd/shared";
import { stories } from "./christmas-stories";
import star from "./christmas-star";
import glass from "./remembered-glass";

// Server-only. Both ends must already be public before the line can be read.
// Keep the inference independent of the order of discovery and of any
// unchosen route. A successful examination never implies taking the object.
function findings(id:ChristmasStoryId,plan:CampaignPlan) {
  const s=stories[id];
  const screen=plan.areas.find(a=>a.id==="final")?.observations?.find(o=>o.factId==="lock-overview");
  return {
    screen:screen?.finding.startsWith(`${s.screen} `) ? screen.finding : undefined,
    notice:s.trace, record:s.record, success:s.lead[3],
    curiosity:s.curiosity[1], detail:s.followUp[1],
    reply:`${s.witness[0]} says, "${s.followUp[2]}"`,
    discovery:s.discovery, study:s.closeStudy?.finding,
    keeper:`${s.keeper[0]} says, “${s.keeper[2]}”`, note:s.note,
  };
}

type Key=keyof ReturnType<typeof findings>;
type Link=[first:Key,second:Key,line:string,onReturn?:string];
const links:Record<ChristmasStoryId,Link[]>={
  "missing-christmas-star":[
    ["record","screen","Now the old carol makes sense. The star fits this lantern because it was made here, long before anyone hung it above the bakery."],
    ["study","keeper","There’s a gap in Pip’s left wing. The hinges on either side bear the same two bright arcs as the brass feather you saw in the soot. That’s the missing feather.",
      "Those bright arcs match the hinges on Pip’s wings. A feather from the little brass bird made it all the way up here."],
    ["discovery","keeper","One brass feather is missing from Pip’s wing, just where it caught on the rim. That explains the glint in the soot.",
      "The torn feather lies just where Dotti said Pip hurt his wing."],
    ["success","keeper","As Dotti kneels, you see a crescent of iron on her left heel. Her boots made those prints in the snow.",
      "The crescent is just the shape of the iron on Dotti’s left heel. Her boots made those prints."],
    ["reply","keeper","A pair of red mittens lies beside the nest. One has a snag in the silver stitching, just the size of the scrap on the hook.",
      "Dotti is the toy maker. Her mitten caught on the hook when she took the star down."],
    ["notice","keeper","The sweep’s warning comes back to you. If the gale blew something down the chimney, it might still be hiding in the ashes."],
    ["keeper","note","One heartbeat. That was all Dotti thought it would take. The silence from the little brass bird explains why she’s still waiting."],
  ],
  "midnight-sleigh-express":[
    ["keeper","screen","The map shows where the runners will go. Down below, that one porch light marks the stop the train would miss."],
    ["notice","record","The gap between six and eight is just where Pine End belongs. The fresh strip of paper covers a whole stop."],
    ["study","keeper","The house cut out of the map stood for that whole village. Those four pinpricks mean someone marked the stop for removal before the scissors touched the paper."],
    ["success","note","It’s easy to picture the child in the bell’s reflection now, holding that envelope high enough for a passing driver to see."],
    ["detail","reply","With the loop stretched tight under the door, someone could pull the pin from the other side, even with both mittens on."],
  ],
  "gingerbread-uprising":[
    ["record","screen","On the menu, the castle was a course to be served. On the screen, it has somewhere to go. Those little painted feet lead away from the ovens."],
    ["curiosity","record","The handprints point away from the blade. The people on the menu were trying to push the knife away."],
    ["study","keeper","At the window beside Basil a big hand closes around a tiny one. Two hands, two sizes of writing. Even the smallest people in the castle had a say in that message.",
      "Even the smallest people in the castle had a say in that message. The last word must have taken an age to write, dot by dot."],
    ["success","note","The little houses beside the names give the message in pink icing a new meaning. A whole family could live in a single bite."],
    ["notice","keeper","One grain was enough to wake a cake. The empty sack at the fair could account for every voice in the castle."],
  ],
  "last-carol-at-frostgate":[
    ["keeper","screen","Two pipes draw on the same breath of air. Whichever way it goes, there will be no breath left for the other horn."],
    ["notice","record","The two scraps of music fit into a single breath. “Call the sails of silver. Guide the lost ones home.” It sounds like a call to a ship."],
    ["study","keeper","A crew list a hundred years old lay open to yesterday’s tide. Those names may belong to the very sailors still waiting for their song."],
    ["success","keeper","The silver thread in the carved sails matches the silver of the horn that points towards the lost ship. Even the choir seats carry a reminder of who used to listen."],
    ["reply","note","Facing the sea would carry the last line straight out to the sailors. That turn in the song was how the choir aimed its call."],
  ],
  "reindeer-on-strike":[
    ["keeper","screen","With time set aside for the team to eat, only one of the lines on that chart can be flown before the storm closes in."],
    ["notice","record","The food arrived. The empty boxes on the delivery slip make sense now: there isn’t a minute between landing and taking off again to feed the team."],
    ["study","keeper","Three stamps in the very same square. The team had pointed out exactly what it wanted put back into the schedule."],
    ["success","discovery","Three dates under the red ink, and a hole where supper belonged. The team has been losing more than one meal."],
    ["curiosity","keeper","That rumble went on even with the radio turned down. A whole row of hungry stomachs was making the complaint."],
  ],
  "gift-of-thaw":[
    ["record","screen","The tag named what was stored in the gift. The golden threads show where that spring warmth can go, right down to the roots beneath the floor."],
    ["notice","record","Draw a line from each green dot in the sketch in the direction its bud is facing. They all lead back to the spring tucked inside the gift."],
    ["study","keeper","The green buds below the blanket show just how little warmth it takes to keep a branch alive. The families beside the hearth need that little bit of warmth too."],
    ["success","note","The shoot turned toward the gift the way a plant turns toward the sun. The blossom in the paper smells like the season it was reaching for."],
    ["detail","record","Even behind glass, the petals nearest the gift opened first. A little of that stored spring is already getting out."],
  ],
  "snow-globe-heist":[
    ["record","screen","One turn left in the key. Enough to work one of the two levers drawn on the diagram."],
    ["detail","record","The fish was level with its pedestal the whole time. It was the square itself that tipped inside the seal."],
    ["study","keeper","A voice can make the glass tremble without one clear word getting through. The tube gives the sound a way around the glass."],
    ["success","note","The musical note on the thread and the gold lettering belong together. Whoever reached for the globe was listening for a choir."],
    ["notice","keeper","The line under the arcade on the maker’s drawing is the long way round for a song. The tube can carry it while the seal stays shut."],
  ],
  "twelve-nights-of-christmas":[
    ["notice","screen","The twelve strokes of wax line up with those identical midnights. The ferry has been due to leave at the very same hour, over and over."],
    ["notice","record","Twelve warm strokes of wax beside a letter that stops just short of goodbye. Someone has had a dozen chances to finish it."],
    ["study","keeper","Even the pen caught in the very same place each time. A dozen goodbyes, all interrupted by the same wish."],
    ["success","discovery","Eleven short scratches and one long one. There’s an envelope for every mark on the boat."],
    ["reply","keeper","The mirror showed the hour the village was about to lose. At the end of each toast, the clock outside the glass went back to eleven."],
  ],
  "nutcracker-night-watch":[
    ["record","screen","The packing slips show which gifts are still waiting for a bag. On the diagram the machine that could pack them shares its only spring with the alarm."],
    ["discovery","record","The smallest gifts on the packing slips have nowhere to go. A bag is the one thing missing from their delivery."],
    ["study","keeper","The little prints on the wish list belong to mice of all sizes. Imagine them taking turns at the ink pad to ask for a single bag."],
    ["success","keeper","Two neat cuts in each notch of ribbon. A mouse could have made them with a single bite of its front teeth."],
    ["detail","note","A gap under the skirting board is wide enough for a length of ribbon. Getting a hundred presents through it would be quite another matter."],
  ],
};

export type Connection={a:string;b:string;line:string;onReturn?:string;success?:string};
export function storyConnections(id:ChristmasStoryId,plan:CampaignPlan):Connection[] {
  const facts=findings(id,plan);
  return links[id].flatMap(([left,right,line,onReturn])=>{
    const a=facts[left],b=facts[right];
    return a && b ? [{a,b,line,onReturn,success:left==="success" ? a : undefined}] : [];
  });
}

const [square,shop]=star.scenario.blueprint.areas;
const [court,hall]=glass.scenario.blueprint.areas;
export const standaloneConnections:Record<"christmas-star"|"remembered-glass",Connection[]>={
  "christmas-star":[
    {a:square.observations[1].finding,b:shop.observations[1].finding,
      line:"The last delivery made it to the toy shop all right. The trail of white feathers shows where the contents went next."},
    {a:square.observations[0].finding,b:shop.observations[2].finding,
      line:"That little spark took the very same road as the lights in the square. Every sneeze draws another one up the tube."},
  ],
  "remembered-glass":[
    {a:court.observations[1].finding,b:hall.observations[3].finding,
      line:"The names on the work tags put faces to the gaps on the market list. The missing artisans all used the same shelf, on different days."},
    {a:hall.observations[0].finding,b:hall.observations[3].finding,
      line:"The pale film is on the shelf that all three workers used. The tags narrow the search to one part of the rack, even though the shifts were days apart."},
  ],
};
