import { expect, test } from "@playwright/test";
import { NewCampaignSchema } from "@dnd/shared";
import { CAMPAIGN_TEMPLATES } from "../src/components/campaign-templates";

test("every built-in story brief fits the campaign creation API", () => {
  for (const { name, setting, tone, premise } of CAMPAIGN_TEMPLATES) {
    const draft = NewCampaignSchema.safeParse({ name, setting, tone, premise });
    expect(draft.success, `${name}: ${draft.error?.message ?? ""}`).toBe(true);
  }
});
