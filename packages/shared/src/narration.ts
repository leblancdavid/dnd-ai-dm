export const narratorVoiceGroups = {
  "British English": {
    bf_alice: "Alice",
    bm_daniel: "Daniel",
    bf_emma: "Emma",
    bm_fable: "Fable",
    bm_george: "George",
    bf_isabella: "Isabella",
    bm_lewis: "Lewis",
    bf_lily: "Lily",
  },
  "American English": {
    am_adam: "Adam",
    af_alloy: "Alloy",
    af_aoede: "Aoede",
    af_bella: "Bella",
    am_echo: "Echo",
    am_eric: "Eric",
    am_fenrir: "Fenrir",
    af_heart: "Heart",
    af_jessica: "Jessica",
    af_kore: "Kore",
    am_liam: "Liam",
    am_michael: "Michael",
    af_nicole: "Nicole",
    af_nova: "Nova",
    am_onyx: "Onyx",
    am_puck: "Puck",
    af_river: "River",
    am_santa: "Santa",
    af_sarah: "Sarah",
    af_sky: "Sky",
  },
} as const;

type NarratorVoiceGroups = typeof narratorVoiceGroups;
export type NarratorVoice = {
  [Group in keyof NarratorVoiceGroups]: keyof NarratorVoiceGroups[Group];
}[keyof NarratorVoiceGroups];
export const defaultNarratorVoice: NarratorVoice = "bm_fable";

export function isNarratorVoice(value: unknown): value is NarratorVoice {
  return typeof value === "string"
    && Object.values(narratorVoiceGroups).some((group) => Object.hasOwn(group, value));
}

export type NarrationSource = { messageId: string; part: number } | { preview: true };
