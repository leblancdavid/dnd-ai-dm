import { chromium } from "@playwright/test";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";

mkdirSync("data/tutorial", { recursive: true });
if (!process.argv[2]) {
  const dir = mkdtempSync(resolve("data/tutorial/table-"));
  try {
    execFileSync(process.execPath, ["--import", "tsx", process.argv[1], dir], { stdio: "inherit" });
  } finally {
    rmSync(dir, { recursive: true });
  }
  process.exit(0);
}
Object.assign(process.env, { DB_PATH: resolve(process.argv[2], "sample.db"), LOREKEEPER_NO_LISTEN: "1",
  DM_MODE: "mock", OPENAI_API_KEY: "", SCENE_IMAGE_AUTO_GENERATE: "false", SCENE_IMAGE_LOCAL_URL: "", LOG_LEVEL: "error" });
const { app } = await import("../../apps/server/src/index.ts");
const baseURL = await app.listen({ host: "127.0.0.1", port: 0 });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ baseURL, viewport: { width: 840, height: 740 },
    deviceScaleFactor: 3, reducedMotion: "reduce" });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => localStorage.setItem("lorekeeper.readAloud", "off"));
  const button = name => page.getByRole("button", { name, exact: true });
  const tab = name => page.getByRole("tab", { name, exact: true }).click();
  const shot = async (id, selector, focus, through) => {
    const target = page.locator(selector);
    await target.waitFor();
    if (focus) await focus.evaluate(el => el.style.outline = "3px solid #b34a21");
    const options = { path: `data/tutorial/${id}.png`, animations: "disabled" };
    if (through) {
      await target.evaluate(el => el.scrollIntoView({ block: "start" }));
      const clip = await target.boundingBox();
      const end = await page.locator(through).boundingBox();
      const right = Math.max(clip.x + clip.width, end.x + end.width);
      clip.x = Math.min(clip.x, end.x);
      clip.width = right - clip.x;
      clip.height = end.y + end.height - clip.y;
      await page.screenshot({ ...options, clip });
    } else await target.screenshot(options);
    if (focus) await focus.evaluate(el => el.style.removeProperty("outline"));
    console.log(id);
  };
  const host = await (await page.request.post("/api/campaigns", {
    data: { setting: "A riverside inn", tone: "eerie", playerExperience: "beginner" },
  })).json();
  const headers = { authorization: `Bearer ${host.token}` };
  await page.goto(`/#/play?code=${host.state.campaign.joinCode}`);
  await page.addStyleTag({ content: ".tutorial-invite { display: none !important }" });
  await page.getByLabel("Your name").fill("Alex");
  await shot("join", "form.form-card", button("Join the table"));
  await button("Join the table").click();
  await button("Set up character").click();
  await page.getByRole("combobox", { name: "Gender", exact: true }).selectOption("female");
  await page.getByRole("combobox", { name: "Ancestry", exact: true }).selectOption("human");
  await page.getByLabel("Name", { exact: true }).fill("Ada");
  await button("Portrait: helm").click();
  await page.setViewportSize({ width: 820, height: 1380 });
  await shot("build", ".creator-step", button("Portrait: helm"), ".creator-name");
  await button("Create character").click();
  await page.locator(".sheet-head").waitFor();
  await shot("sheet", ".sheet-head", null, ".hero-guide");
  await tab("Waiting room");
  await shot("ready", ".waiting-room-card", button("Ready"));
  await page.request.patch("/api/table/session", { headers, data: { status: "active" } });
  await page.locator(".decision-card").waitFor();
  await page.setViewportSize({ width: 840, height: 740 });
  await button("Read").click();
  const exit = page.getByRole("dialog").getByRole("button", { name: "Exit reading" });
  await page.locator("dialog .story-feed").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await shot("read", "dialog[open]", exit);
  await exit.click();
  await page.setViewportSize({ width: 840, height: 1600 });
  await shot("decision", ".decision-card");
  await button("Choose my own action").click();
  const draft = page.locator(".decision-card textarea");
  await draft.fill("I ask the ferrymen when they last heard the bell, and watch their faces.");
  await shot("custom", ".decision-card", button("Submit answer"));
  await draft.fill("I swim across the raging river.");
  await button("Submit answer").click();
  await page.getByText("Why am I rolling?").click();
  await shot("check", "dialog[open]", button("Roll Athletics"));
  await button("Roll Athletics").click();
  await shot("roll", ".dice-overlay-settled");
  await page.locator(".dice-overlay").waitFor({ state: "hidden" });
  await tab("Journal");
  await shot("journal", "#view-Journal .scene-button", null, ".journal-overview");
  await tab("Story");
  const start = await page.request.post("/api/table/combat/start", { headers, data: {
    layout: "barricaded-approach", monsters: [{ kind: "ogre", count: 2 }], surprise: { heroIds: [], monsterIndices: [0, 1] },
  } });
  if (!start.ok()) throw Error(await start.text());
  await button("Jump to encounter").click();
  await shot("map", ".encounter-sketch");
  await page.request.post("/api/table/end-combat", { headers });
  await page.request.post("/api/table/combat/start", { headers, data: {
    monsters: [{ kind: "ogre", count: 2 }], surprise: { heroIds: [], monsterIndices: [0, 1] },
  } });
  await page.reload();
  await button("Roll attack").waitFor();
  await shot("fight", ".combat-turn-panel .combat-party-status");
  await shot("attack", ".combat-turn-budget", button("Roll attack"), ".combat-submit");
} finally {
  await browser.close();
  await app.close();
}
