# Prepared adventure evaluation at `9b81194`

Offline tests of the nine flexible Christmas stories. No paid narration,
private playthroughs or live campaign data. The figures below measure
different things; don't combine them into a single pass rate.

**Decision:** Keep the optional interaction and combat safety checks.
For the next family rehearsal, start at level 3 with a balanced party.
Track victory, full rescue and whether every hero survived separately.
The largest gaps are repeated descriptions, passive detection at eight
seats and the near-certainty of winning once a party skips the patrol.

Before changing balance, ask a group to explain each puzzle in their own
words and predict the consequence of a mistake. Record hint requests,
turns spent repeating an action, who spoke or acted, and total minutes
including detours. Test the same group on a second story to check how
often they recognize descriptions or infer a hazard from an earlier run.

## Guided choices and puzzles

The [guided rehearsal](christmas-rehearsal.md#offline-suggestion-routes)
with `GUIDED_NEARBY=1` reached 216/216 flexible confrontations, exercised
135 optional sites, stopped at 18/18 expected refusals and passed 12/12
classic routes. All 432 ending checks passed using copies of post-victory
memory. The API test knows the answers, controls rolls and simulates combat
separately. It tests reachability. Children's comprehension, narration
quality, real session length and live combat handoff remain unmeasured.

| Hours | Decisions before battle, mean (range) | Puzzles | Solution steps | Nearby details | Mean shared details across two stories | Armed sites / available |
| --- | --- | ---: | --- | ---: | ---: | --- |
| 1 | 8.2 (7–10) | 1 | 1–2 | 4 | 1.2 | 1–2 / 3 |
| 2 | 10.2 (9–11) | 2 | 3 | 8 | 2.8 | 1–3 / 3 |
| 3 | 17.1 (15–19) | 3 | 4–5 | 12 | 6.8 | 2–4 / 4 |
| 4 | 21.2 (19–23) | 4 | 6 | 16 | 12.2 | 2–5 / 5 |

Decisions use the 54 successful `GUIDED_REPORT` rows per duration,
excluding detours and confrontation. Inventory uses both arrangements
at level 3. Count `mechanics.steps`, `nearby[].details` and exact matching
finding text across the 36 distinct story pairs per duration. Four-hour
adventures share 76% of nearby descriptions on average. One-hour stories
also have two original trail observations. The lower bounds for atmosphere
are met. The catalog lacks an exhaustive essential/optional classification,
so the 40/25/25/10 mix cannot be verified reliably.

For all 28 combinations of 2–8 heroes and levels 2–5, compare site rank
with `trapProfile` for a stable party. In 9/28 combinations every site is
armed for two and three hours. In four-hour stories this happens in 2/28.
For the benchmark fighter/cleric/rogue/wizard rotation, at least one hero
meets the passive threshold in 22/28 combinations on Story, 1/28 on Standard
and 0/28 on Challenging, without buffs. Active searches remain available.

## Trap costs for large groups

For each row, run 675 four-hour explorations at level 3, balanced parties
of six to eight, with no patrol. Use `simulateExploration` with both visits
and the same seeds as the final puzzle comparison below. Each group faces
four armed sites and one harmless site. The first fighter takes the risks.
Time is in-world delay per adventure. HP lost is the party total per
adventure. Trigger rate uses 2,700 armed sites per policy and difficulty.

| Difficulty | Mixed triggers | Mixed HP / minutes | Reckless HP / minutes |
| --- | ---: | ---: | ---: |
| Story | 18.0% | 0 / 0.3 | 0 / 1.5 |
| Standard | 60.3% | 1.5 / 4.6 | 2.4 / 7.0 |
| Challenging | 70.7% | 4.4 / 12.6 | 5.6 / 17.0 |

Cautious groups never triggered a trap because they walked away when
uncertain. On Standard they detected 1,832/2,700 (67.9%). Reckless groups
ignored warnings and triggered every trap. Mixed groups acted while one
teammate investigated and honored interruptions. At six and seven seats,
the best passive Perception was 13, meeting the Story threshold of 13.
At eight seats the threshold rose to 14 while the best score remained
13. All 487 mixed Story triggers occurred at eight seats. Check the
passive threshold and the share of harmless sites before raising damage.

Who investigates matters. Switching only the investigator from the
second-seat cleric (−1 Investigation) to the wizard (+4) cut Standard
triggers from 1,628 to 947 of 2,700 (60.3% to 35.1%), and Challenging
triggers from 1,909 to 1,227. The trigger rates reflect those specific
characters and decisions.

## Four-hour route comparison

Use `routeCombat` with the 2–8 player plan, balanced party, no Medicine
or dedicated rescue action, base rosters, all nine stories, levels 2–5,
sizes 2–8, three difficulties and all three trap policies. For catalog
index `j` starting at zero, run `52000 + 1000*j + 100*level + 10*size + i`,
where `i` ranges from 0 to 3. Include a patrol on odd `i` and cover for
`i < 2`. This gives 9,072 runs. The policies and difficulties reuse seeds;
these are paired scenarios, not independent player sessions.

| Difficulty | Target wins | Route victories | Full rescues / starts | Full rescues, 2–5 seats | Full rescues, 6–8 seats | Finales with a knockdown, 6–8 seats |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Story | 95–100% | 3,018/3,024 (99.8%) | 98.4% | 97.9% | 99.1% | 16.7% |
| Standard | 80–90% | 2,970/3,024 (98.2%) | 79.3% | 74.1% | 86.1% | 53.3% |
| Challenging | 65–80% | 2,934/3,024 (97.0%) | 60.1% | 54.9% | 67.0% | 70.3% |

Victory means winning every fight taken on that route, including wins
with casualties. All 4,536 routes without a patrol won. Of the other
4,536, 131 stopped for recovery, three for a patrol casualty and 16 ended
in defeat. Recovery is a pause, not necessarily a loss. Every hero acted in
8,818/8,938 finales. Cautious versus reckless changed the route outcome
in 4/3,024 pairs and the recorded rescue grade in 16. The in-world clock
doesn't reduce the combat round deadline.

All 21 large-party runs with a death were six level-2 heroes. A single
Story seed (54263) accounts for three of them across policies. Replaying
it with review blocked the proposed finale after the patrol: 100% predicted
wins but 6% with a death. Live review can request another roster. Keep
that check enabled. On replay of all 100 base-roster routes with deaths,
review blocked 21/21 large-party routes and 51/79 smaller routes. Of the
28 remaining runs, 24 still had deaths. This deliberately selected sample
tests the safety check on known failures; it cannot estimate live risk.

For large groups on Challenging, full rescues fell from 257/324 at level 3
to 182/324 at level 4 and 183/324 at level 5. Check rescue deadlines at
the higher levels before applying a global difficulty change.

## With roster review enabled (baseline at `9b81194`)

Repeat the four-hour comparison at level 3, six to eight balanced heroes,
with cover, `review=true`, `i` of 0 or 1 and only cautious and reckless
policies. This is a narrower sample than the base comparison. Each row
has 108 starts. Rescue rates include stopped routes in the denominator.

| Difficulty | Victories | Full rescues | Finales with a knockdown |
| --- | ---: | ---: | ---: |
| Story | 108/108 | 108/108 (100%) | 12/108 (11.1%) |
| Standard | 104/108 | 102/108 (94.4%) | 42/104 (40.4%) |
| Challenging | 104/108 | 94/108 (87.0%) | 62/104 (59.6%) |

Every hero acted in every finale reached. No deaths occurred. All eight
stops were on patrol routes: six roster rejections and two recovery pauses.
These came from four scenarios repeated under both trap policies. The
simulator stops before any replanning or healing. Verify those paths at
seeds 53381 (Standard and Challenging) and 57361 (both difficulties).

Trap policy changed the finale roster in 25/162 pairs. In 24 of those,
the reckless party had taken damage without a patrol. `reviewPreparedRoster`
reserved preferred opponents for fresh parties. Three seven-seat Challenging
pairs went from partial to full rescues after reckless play and one six-seat
pair went from full to lost. Check this interaction before raising damage:
it can remove a stronger opponent. No pair changed overall route outcome.

### Recovery and roster changes

The preferred lineup now goes through review at current HP before the
first fight. After a patrol, players can cast healing spells from their
character sheets before committing their next decision. The rehearsal
flag `--recover` simulates those choices, leaving the no-healing control
available. In the eight earlier stops the rogue ended the patrol on 0–4 HP.
Two or three first-level casts restored the rogue to 15–17 HP. All eight
then passed review and won without deaths. The regression in
`apps/server/test/route-combat.test.ts` also checks unavailable healing
and the last slot. No hero is healed automatically during live play.

Repeating the same 324 reviewed starts on `2e513bb` with `--recover`,
16 routes used healing. All 324 won with every hero acting in the finale
and no deaths. Full rescues were 108/108 Story, 106/108 Standard and
96/108 Challenging. Finales with a knockdown numbered 12, 46 and 72,
respectively. Different opponents appeared in 1/162 pairs (Standard
patrol, seed 56361), down from 25/162. Rescue grades differed in 0/162,
down from 4/162. This checks recovery and opponent selection; victory
rates still exceed Standard and Challenging targets.

## Combat and rescue

The 216 guided fighter parties won all base-roster finales. They saved
149 objectives fully, 28 partly and lost 39. Everyone acted in 215 battles;
45 had a knockdown and four had deaths (five heroes). Replaying those four
seeds (48283, 48286, 48294, 48305) with roster review still produced deaths.
All four were in Nutcracker runs, but at each level the nine stories share
the same base enemy lists and close-quarters layout. Each story received
different seeds; these results don't isolate a story-specific cause.

For a check on composition, freeze the reviewed Standard roster for a
fresh, level-3 Nutcracker party with cover, no patrol and no nearby actions.
Run seeds 71000–71249. Four fighters had a death in 5/250 wins and 162 full
rescues. Four balanced heroes had none and 212 full rescues. At eight
seats both parties won all 250 without deaths. The all-fighter party got
a lighter reviewed roster. Zero observed deaths cannot guarantee safety.

In a paired test of the final puzzle reward, six, seven and eight balanced
level-3 heroes played Standard with mixed exploration and no patrol or
roster review. For each story and size run 25 seeds starting at
`63000 + 1000 × zero-based catalog index + 100 × seats`. Every fight was
won. Cover and the extra rescue round raised full rescues from 603/675
(89.3%) to 652/675 (96.6%). Fights with knockdowns fell from 289 to 263.
This measures the combined reward; it cannot separate the two benefits.
