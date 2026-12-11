import { expect, test } from "@playwright/test";
import type { SessionResponse } from "@dnd/shared";

test("a loopback host can invite a player over the LAN", async ({ page, browser, request }) => {
  const hostOrigin = `http://127.0.0.1:${process.env.LOREKEEPER_TEST_PORT}`;
  const created = await request.post(`${hostOrigin}/api/campaigns`, {
    data: { setting: "A roadside inn", tone: "heroic" },
  });
  expect(created.ok(), await created.text()).toBe(true);
  const { token, state } = await created.json() as SessionResponse;
  const network = await request.get(`${hostOrigin}/api/table/invite-addresses`, {
    headers: { authorization: `Bearer ${token}` },
  });
  expect(network.ok(), await network.text()).toBe(true);
  const { enabled, addresses } = await network.json() as {
    enabled: boolean;
    addresses: { origin: string }[];
  };
  expect(enabled).toBe(true);
  test.skip(!addresses.length, "No IPv4 network adapter available");

  await page.addInitScript(({ token, campaign, me }) => {
    localStorage.setItem("lorekeeper.sessions.v1", JSON.stringify([{
      token, campaignId: campaign.id, campaignName: campaign.name, joinCode: campaign.joinCode,
      role: me.role, playerName: me.name, playerId: me.id, updatedAt: campaign.updatedAt,
    }]));
    sessionStorage.setItem("lorekeeper.current.v1", token);
    Object.defineProperty(navigator, "clipboard", { value: undefined });
  }, { token, campaign: state.campaign, me: state.me });
  await page.goto(`${hostOrigin}/#/table`);

  const expectedLink = `${addresses[0]!.origin}/#/play?code=${state.campaign.joinCode}`;
  const copy = page.getByRole("button", { name: "Copy player link" });
  const copied = new Promise<string>((resolve) => page.once("dialog", async (dialog) => {
    const link = dialog.defaultValue();
    await dialog.dismiss();
    resolve(link);
  }));
  await copy.click();
  expect(await copied).toBe(expectedLink);

  const player = await browser.newPage();
  try {
    await player.goto(expectedLink);
    await expect(player.getByLabel("Table code")).toHaveValue(state.campaign.joinCode);
    await player.getByLabel("Your name").fill("LAN player");
    await player.getByRole("button", { name: "Join the table" }).click();
    await expect(page.getByText(/1 of 1 joined players connected/)).toBeVisible();

    await page.getByRole("button", { name: "Start session" }).click();
    await expect(player.getByText("The session has started.")).toBeVisible();
  } finally {
    await player.close();
  }
});
