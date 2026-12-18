import scenario from "./remembered-glass.json" with { type:"json" };

const glass="homunculus", blade="flying_sword", sentinel="animated_armor";
export default {
  scenario,
  // Encounter index -> level -> party size. Variants are rehearsed in tests.
  rosters:{
    1:{
      2:{2:[glass,glass,glass],3:[blade,glass,glass],4:[blade,blade]},
      3:{2:[glass,glass,glass],3:[sentinel,glass],4:[sentinel,blade]},
      4:{2:[blade,glass,glass],3:[sentinel,blade],4:[sentinel,blade,blade]},
    },
  },
  settings:[
    {label:"Autumn orchard country",detail:"A breeze off the orchards carries the scent of windfall apples over the quay."},
    {label:"Northern river valley in winter",detail:"On the far bank, snow lies in the folds of the hills like flour in a baker’s sleeve."},
    {label:"Summer market on a busy trade route",detail:"Striped awnings ripple above the quay. The boat crews are singing in three different languages."},
  ],
  moods:[
    {label:"Warm and intimate",line:"Every other cup has a little glass bee on its rim. No two have quite the same wings."},
    {label:"Uncanny and quiet",line:"For an instant the little faces reflected in the cups look as though they are holding their breath."},
    {label:"Playful and bright",line:"A sparrow argues furiously with its reflection in the curve of a jug."},
  ],
};
