// Loopback only. Generate the same synthetic opening as the offline timing
// test, then let the configured provider handle the actual player's answer.
process.env.LOREKEEPER_NO_LISTEN = "1";
// Keep the configured account namespace; only the HTTP listener is ephemeral.
delete process.env.PORT;
const { env } = await import("../src/env");
if (env.mock) throw new Error("Configure a live story provider before using STORY_LIVE_TEST.");
const { app } = await import("../src/index");
// Each serial timing sample needs the same synthetic opening. The provider
// handles only the submitted turn, including on a warm-server repeat.
app.addHook("onRequest", async request => {
  if (request.method === "POST" && request.url === "/api/campaigns") env.mock = true;
});
app.addHook("onSend", async (request, _reply, payload) => {
  if (request.method === "POST" && request.url === "/api/campaigns") env.mock = false;
  return payload;
});
await app.listen({ port: 0, host: "127.0.0.1" });
export {};
