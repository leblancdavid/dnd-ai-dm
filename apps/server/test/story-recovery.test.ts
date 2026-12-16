import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import type { ChatMessage } from "@dnd/shared";

test("startup recovers validated delivery once and retains interrupted private rolls without rerolling", async () => {
  process.env.LOREKEEPER_NO_LISTEN = "1";
  process.env.LOG_LEVEL = "silent";
  process.env.DM_MODE = "mock";
  process.env.DB_PATH = path.join(tmpdir(), `story-recovery-${randomUUID()}.db`);
  const db = await import("../src/db");
  const createdAt = new Date().toISOString();
  for (const id of ["interrupted","validated","delivered"]) {
    db.insertCampaign({ id, name: id, joinCode: id, summary: "", premise: "", setting: "", tone: "", createdAt, updatedAt: createdAt }, null);
    const message: ChatMessage = { id, campaignId: id, role: "assistant", authorId: null, authorName: "DM",
      createdAt, content: "The bridge holds.", narration: ["The bridge holds."], toolEvents: [] };
    if (id === "delivered") {
      db.insertPlayer({ id: "b", campaignId: id, role: "player", characterId: null, name: "Ben", createdAt }, "token", "seat");
      db.insertMessage(message);
    }
    db.saveStoryTurn(id, id === "interrupted" ? {
      id, phase: "executed", privateTo: ["a"], operations: [{ name: "roll_dice", input: {}, result: { total: 8 } }],
      round: { party: false, actions: [{ playerId: "a", text: "Climb", actionId: "act" }],
        results: [{ playerId: "a", summary: "Rolled 8", skill: "athletics", success: false }] },
    } : { id, phase: "validated", message, operations: [], next: id === "delivered" ? {
      input: { playerId: "b", question: "Who crosses first?", suggestions: [] }, automatic: false,
    } : undefined });
  }
  const { app } = await import("../src/index");
  try {
    await app.ready();
    for (const id of ["interrupted","validated","delivered"]) {
      assert.equal(db.pendingStoryTurn(id), undefined);
      assert.equal(db.getMessages(id).length, 1);
    }
    const recovered = db.getMessage("interrupted", "interrupted")!;
    assert.deepEqual(recovered.privateTo, ["a"]);
    assert.deepEqual(recovered.toolEvents.map(t => t.result), [{ total: 8 }]);
    assert.equal(db.getCampaignPlay("interrupted").narrative?.actions?.[0].check, "Rolled 8");
    assert.equal(db.getMessage("validated", "validated")?.content, "The bridge holds.");
    assert.equal(db.getCampaignPlay("delivered").session.decision?.question, "Who crosses first?");
  } finally { await app.close(); }
});
