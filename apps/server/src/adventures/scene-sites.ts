import type { CampaignPlan } from "@dnd/shared";
import { caches, type Detail } from "./nearby";

type Room = NonNullable<CampaignPlan["nearby"]>[number];
type Cache = NonNullable<Room["cache"]>;
const [pellets, net, bell, powder, mallet] = caches.map(c => c.trap!);
const ribbons = { ...net, sign: "A tug on the lid makes the ribbon overhead twitch.",
  bypass: "Tie off the ribbon before lifting the lid" };

function site(trap: NonNullable<Cache["trap"]>, subject: string, warning: string, inside: string,
  [detail, finding]: Detail, searchLabel: string, interaction?: Cache["interaction"]): Omit<Room, "areaId"> {
  return { details: [{ subject: detail, finding }], cache: { subject, warning, inside, trap, searchLabel, ...(interaction && { interaction }) } };
}

// Public area names from the authored plans. Only the mechanism is reusable;
// the introduction, discovery and ordinary observation belong to the place.
const sites = new Map<string, Omit<Room, "areaId">>([
  ["Hollybrook Bakery", site(powder, "star biscuit tin", "Flour dusts the lid of a star biscuit tin beside the window. A row of painted mice marches round the sides, each carrying a crumb.",
    "A row of tiny star biscuits lies under a piece of paper marked ‘For the sleigh mice’. Beneath the last biscuit there’s only a dusting of cinnamon.",
    ["copper pans", "The pans hang in order from big to small, each with a little crust of caramel round the lip. A fine coat of flour lies undisturbed on the handles."],
    "Look for marks in the flour by the window")],
  ["Chimney Walk",{details:[{subject:"soot on the roof tiles",finding:"Smoke from the working chimneys leaves a fine black dust on the tiles. The wind blows it into fans that scatter as soon as you touch them."}]}],
  ["Hearth Workshop",{details:[{subject:"pine shavings",finding:"Fine curls of pine have caught in the runners of the rocking horse. They match the fresh, pale wood where the toy maker smoothed the edges."}]}],
  ["Caboose", site(bell, "conductor’s box", "A conductor’s box rattles in time with the wheels.",
    "A stack of punched tickets records a whole winter of midnight journeys.",
    ["frost on the carriage window", "A round patch has been rubbed clear at the height of the coupling. A worn handrail below it gives the crew a steady place to stand for their regular checks."], "Listen for the source of the rattle")],
  ["Parcel Siding", site(ribbons, "parcel crate", "Lengths of ribbon run from a parcel crate to the sorting rack.",
    "Every parcel bears the same address, each in a different child’s hand.",
    ["tracks by the sorting rack", "Two narrow wheel marks end where the porters turn their carts."], "Trace the ribbons up to the sorting rack")],
  ["Summit Points", site(mallet, "railway tool case", "A railway tool case rests beside the points.",
    "The spanners are still warm from the engine room.",
    ["snow between the rails", "The rails hum gently enough to make the snow dance."], "Check the snow around the railway tools")],
  ["Fair Square", site(pellets, "gingerbread stall chest", "A gingerbread stall has a chest with little dents in its lid.",
    "A tray of spare gingerbread boots sits in neat rows, all left feet.",
    ["icing on the stall", "Tiny fingers have scooped out the icing between the painted letters. A child on tiptoe is licking the last of it off a thumb."], "Look for more dents around the stall")],
  ["Sugar Arcade", site(powder, "icing sugar tin", "A dusting of sugar surrounds a tin under the arcade.",
    "A little wooden spoon is worn smooth from stirring icing.",
    ["sugar crystals", "Each crystal breaks the lantern light into a tiny rainbow."], "Look for tracks in the spilled sugar")],
  ["Fair Hall", site(ribbons, "prize hamper", "A ribbon from the prize hamper runs up to the bunting.",
    "The blue rosette is for ‘Most Expressive Biscuit’.",
    ["judges’ table", "There are more crumbs on the scorecards than scores."], "Follow the prize ribbon up to the bunting")],
  ["Choir Loft", site(powder, "choir robe chest", "White dust lines the lid of the choir robe chest.",
    "A small robe has been let out at the hem three winters running.",
    ["choir benches", "A sprinkling of fine paper scrapings lies just below the song sheet. The corners of the old pages have worn soft from years of turning."], "Look for fingerprints in the white dust")],
  ["Memorial Walk", site(bell, "memorial lantern box", "A lantern box beside the memorial gives a faint tick.",
    "Each candle has a name scratched into the wax.",
    ["stone wreath", "Someone has tucked real holly among the carved leaves."], "Listen for the ticking by the memorial")],
  ["Horn Tower", site(mallet, "horn repair kit", "A repair kit engraved with a horn sits by the stair.",
    "The polishing cloth is green with tarnish.",
    ["tower stones", "A low note lingers in the joints between the stones."], "Search the stair for loose tools")],
  ["Radio Hut", site(bell, "radio parts box", "A parts box beside the radio ticks between bursts of static.",
    "The spare valves are wrapped in old weather reports.",
    ["radio dial", "The needle stays perfectly still through a low rumble. A moment later a blanket of snow slides off the roof and lands with a soft thud."], "Listen between bursts of static")],
  ["Feed Gallery", site(powder, "oat bin", "Oat dust is heaped along the rim of a feed bin.",
    "There are carrot slices buried under the oats.",
    ["tooth marks on the rail", "One reindeer has left a perfect gap where a front tooth should be."], "Check the oat dust for marks")],
  ["Cloud Runway", site(ribbons, "harness trunk", "A harness trunk trails red ribbons up to a hitching post.",
    "Each harness has a different pattern of bells.",
    ["hoof marks", "The last pair of marks barely dents the cloud."], "Trace the ribbons to the hitching post")],
  ["Valley Market", site(pellets, "fruit merchant’s chest", "A chest beneath a market stall bears a painted apple.",
    "Wrinkled winter apples rest in nests of straw.",
    ["frozen fruit scales", "The icicles on the side facing the gift are dripping. The others are frozen solid."], "Peer under the fruit stall")],
  ["Apple Walk", site(mallet, "pruning kit", "A pruning kit lies among the roots of an apple tree.",
    "The blades smell of fresh apple wood.",
    ["apple buds", "A sliver of green shows through the brown scales of each bud."], "Search among the apple tree roots")],
  ["Orchard Hearth", site(powder, "ash bin", "A fine layer of grey dust coats the ash bin by the hearth.",
    "Apple pips lie among the cold ashes.",
    ["hearth bricks", "The bricks still hold enough warmth to melt a snowflake."], "Look for disturbances in the grey dust")],
  ["Market Square", site(bell, "market till", "A tiny brass till sits crooked on a market stall.",
    "The coins are so thin that light shines through them.",
    ["market awning", "Every hanging tassel leans to the left, even though there’s no wind."], "Peer beneath the tilted till")],
  ["Glass Arcade", site(pellets, "glass merchant’s chest", "A padded chest stands beneath the glass arches.",
    "A dozen glass snowflakes rest on velvet, each a different shape.",
    ["reflections in the arches", "Each arch shows the square from a slightly different angle."], "Look for glass splinters near the chest")],
  ["Seal Room", site(mallet, "engraver’s case", "A case of engraving tools bears a wax seal.",
    "The smallest stamp would fit on a grain of rice.",
    ["wax drips", "The wax has cooled into ridges as fine as a fingerprint. Each drip sits directly below a candle in the wall rack."], "Look for cracks in the wax seal")],
  ["River Inn", site(bell, "ferryman’s cashbox", "A brass cashbox on the inn counter is marked ‘Fares’. Something inside slides about like a handful of coins.",
    "A folded fare list says that ducks travel free.",
    ["water marks on the door", "The water marks on the door seem higher in the bar mirror. So do the hinges. The old glass bows out in the middle."], "Search the inn counter for loose coins")],
  ["Candle Walk", site(powder, "wick tin", "A tin of candle wicks sits in a ring of white dust.",
    "The wicks are braided in pairs for the longest nights.",
    ["wax on the riverbank", "Coloured drops of wax have cooled around the pebbles."], "Check the ring of dust for gaps")],
  ["Ferry Pier", site(mallet, "boat repair chest", "A chest of boat tools rests against a mooring post.",
    "There’s a carved wooden duck among the spare oarlocks.",
    ["mooring ropes", "Years of changing tides have polished the post beneath each loop."], "Look behind the mooring post")],
  ["Toy Workshop", site(mallet, "toy maker’s case", "A toy maker’s case rattles on the bench.",
    "A set of wooden teeth grins up from a bed of felt.",
    ["wood scraps", "Tiny paired grooves cut across the shavings and disappear into the soot."], "Listen for rattling on the bench")],
  ["Ribbon Walk", site(ribbons, "ribbon hamper", "Red ribbon stretches from a hamper to the rail overhead.",
    "Short lengths of ribbon are tied into practice bows.",
    ["frayed ribbon ends", "Pairs of tiny tooth marks run across the cut ends."], "Follow the red ribbon up to the rail")],
  ["Packing Room", site(pellets, "shipping crate", "A shipping crate with a dented lid stands among the parcels.",
    "Hollows in the straw are shaped like little soldiers.",
    ["wrapping paper", "A parade of printed toys marches from one sheet to the next."], "Check the parcels for matching dents")],
  ["Tile Walk", site(mallet, "tiler’s case", "A tiler’s case rests on a stack of spare tiles.",
    "The samples show every shade the glaze turns in the kiln.",
    ["grout between the tiles", "A small bird walked here before the grout set."], "Look between the stacked tiles")],
  ["Echo Gallery", site(bell, "tuning fork box", "A box of tuning forks hums with the echoes.",
    "Two forks share a velvet slot. One is a little shorter than its twin.",
    ["curved ceiling", "The curve carries the sound of a whisper from one end of the gallery to the other."], "Listen for the hum beneath the echoes")],
  ["Clock Room", site(pellets, "clockmaker’s chest", "A chest with a clock face painted on its lid ticks softly.",
    "A pocket watch inside runs backwards. The inside of the lid reads ‘For the barber’. In a mirror it tells perfect time.",
    ["brass filings", "The curls of brass are thinner than a hair."], "Listen for a change in the ticking")],
  ["Switch Hall", site(mallet, "electrician’s case", "A case of insulated tools sits beside the wall.",
    "Every handle is wrapped in a different colour of cloth.",
    ["copper wiring", "The copper shines where it bends around the corners. Every loop sits snugly in its little porcelain clip."], "Look for loose wires by the tools")],
  ["Cookie Square", site(powder, "cake stall tin", "Sugar dusts a tin at the cake stall.",
    "The last cake has a tiny sugar tower on top.",
    ["tree ornaments", "Each ornament is a real cookie varnished to last the winter."], "Look for prints in the spilled sugar")],
  ["Toy Shop", site(pellets, "toy chest", "A few small dents mark the painted lid of a toy chest.",
    "A wooden dragon lies inside, one wing still unpainted.",
    ["toy goose’s feet", "The orange paint has worn off the tips of its toes."], "Look for chips of paint beside the chest")],
  ["Star Tower", site(bell, "clock oil box", "A box of clock oil bottles rattles beside the stair.",
    "One bottle has a spout as fine as a needle.",
    ["stair rail", "Years of hands have worn the rail to a golden shine."], "Listen for rattling beside the stair")],
  ["Guild Courtyard", site(bell, "guild dispatch box", "A brass dispatch box bears the glassmakers’ crest.",
    "Receipts for river sand are filed by the colour of the glass it makes.",
    ["glass bead", "A bubble inside the bead turns the whole quay upside down."], "Look for scratches around the guild crest")],
  ["Guildhall", site(pellets, "sample chest", "A padded sample chest has a lid inset with blue glass.",
    "An apprentice’s first glass, crooked but intact, rests in the lining.",
    ["glassmakers’ crest", "The crest is made of slivers of glass fused edge to edge."], "Peer through the blue glass")],
  ["Founder's Workshop", site(mallet, "glassblower’s tool case", "Fine grooves mark the bench in front of a tool case.",
    "The handles have been worn smooth by generations of glassblowers.",
    ["clay handprint", "A small handprint in the clay holds a pool of blue glass, smooth as a pond."], "Trace the grooves across the bench")],
]);

// A local observation can provide a second way to notice an object.
// Keep the connection in the authored scene, never infer one from proximity.
const glimpses=new Map<string,[source:string,link:NonNullable<Cache["glimpse"]>]>([
  ["Hollybrook Bakery",["iron ladder",{afterFact:"ladder",line:"Beside the window sits Clem’s star biscuit tin, painted with a row of mice carrying crumbs. The boot prints go straight past it."}]],
  ["Radio Hut",["radio",{afterFact:"curiosity",line:"With the radio turned down, you can hear a faint ticking from the parts box beside it."}]],
  ["Market Square",["stone fish",{afterFact:"closer-look",line:"Beyond the low side of the basin, a brass market till leans the same way on a stall."}]],
]);

export function linkScenery(area:CampaignPlan["areas"][number],room:Room) {
  const entry=glimpses.get(area.name);
  const original=sites.get(area.name)?.cache;
  if(!entry || !original || !room.cache || room.cache.subject!==original.subject || room.cache.warning!==original.warning) return;
  const [source,link]=entry;
  if(area.observations?.some(o=>o.factId===link.afterFact && o.kind==="inspect" && o.subjects.includes(source)))
    room.cache.glimpse??={...link};
}

// Optional color for the visible prop only. Keep this outside the saved
// mechanics so existing tables get the same narration, armed or unarmed.
const inspectionDetails=new Map<string,string>([
  ["star biscuit tin","Flour fills the narrow seam where the lid meets the tin."],
  ["chimney cover","A gust sends a curl of soot over the edge of the cover."],
  ["spring case","Light glints between the tight coils of the brass spring."],
  ["conductor’s box","Every jolt of the carriage sets the box rattling again."],
  ["parcel crate","The ribbons cross and twist until it’s hard to follow a single strand."],
  ["railway tool case","The case gives a little shiver with every vibration of the rails."],
  ["gingerbread stall chest","In the slanting light, the dents look like a scattering of tiny thumbprints."],
  ["icing sugar tin","Fine white sugar clings to the rim in little drifts."],
  ["prize hamper","The ribbon disappears between two tightly woven strips of wicker."],
  ["choir robe chest","White dust lies thickest along the edge of the lid."],
  ["memorial lantern box","The tick is so faint it gets lost in the sound of breathing."],
  ["horn repair kit","The engraved horn catches the light with every shift of the eye."],
  ["radio parts box","A burst of static swallows the next few ticks."],
  ["oat bin","The fine oat dust blurs the line of the rim."],
  ["harness trunk","The red ribbons lie flat against one another where they meet the trunk."],
  ["fruit merchant’s chest","The painted apple shines even in the deep shade under the stall."],
  ["pruning kit","Twisting roots crowd the underside of the kit."],
  ["ash bin","The grey dust makes every edge look soft."],
  ["market till","A wedge of shadow runs beneath the tilted brass till."],
  ["glass merchant’s chest","The padding folds over the edges of the chest."],
  ["engraver’s case","The wax is thick enough to hide the join beneath it."],
  ["ferryman’s cashbox","The sliding sound fades to a soft clink."],
  ["wick tin","A few grains of white dust sparkle along the rim."],
  ["boat repair chest","The mooring post casts a dark stripe across the chest."],
  ["toy maker’s case","The workbench carries the rattle from one end to the other."],
  ["ribbon hamper","The red ribbon twists back on itself at the rim of the hamper."],
  ["shipping crate","Shallow dents overlap on the lid, one inside another."],
  ["tiler’s case","The top tile throws a thin reflection up onto the case."],
  ["tuning fork box","The hum of the box blends with the echoes overhead."],
  ["clockmaker’s chest","The painted hands stand still as the ticking goes on."],
  ["electrician’s case","The gap between the case and the wall is barely a finger wide."],
  ["cake stall tin","Sugar crystals glitter all along the lip of the tin."],
  ["toy chest","The paint has pooled in the bottoms of the little dents."],
  ["clock oil box","The bottles rattle against one another in quick, uneven bursts."],
  ["guild dispatch box","The raised edges of the crest gleam against the dull brass."],
  ["sample chest","The blue glass reflects the light from above."],
  ["glassblower’s tool case","The fine grooves vanish into shadow beneath the case."],
]);

export function inspectionDetail(areaName:string|undefined,subject:string) {
  if(areaName && sites.get(areaName)?.cache?.subject===subject) return inspectionDetails.get(subject);
}

// One physical item per site, independent of whether the mechanism is armed.
const gear = new Map<string, NonNullable<Cache["gear"]>>([
  ["Parcel Siding","equipment:healers-kit"],
  ["Fair Hall","equipment:healers-kit"], ["Memorial Walk","equipment:tinderbox"],
  ["Cloud Runway","equipment:healers-kit"], ["Apple Walk","equipment:healers-kit"],
  ["Seal Room","equipment:thieves-tools"], ["Candle Walk","equipment:tinderbox"],
  ["Toy Workshop","equipment:thieves-tools"], ["Toy Shop","equipment:mirror-steel"],
  ["Founder's Workshop","equipment:thieves-tools"],
]);

export function sceneSite(areaId: string, name: string, rank: number): Room | undefined {
  const entry = sites.get(name);
  if (!entry) return;
  if(!entry.cache)
    return {areaId,details:structuredClone(entry.details)};
  const item=gear.get(name);
  return structuredClone({ areaId, details: entry.details, cache: { ...entry.cache!, rank, ...(item && {gear:item}) } });
}
