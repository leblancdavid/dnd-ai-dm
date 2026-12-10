import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { beginChatGptSignIn, chatGptStatus, disconnectChatGpt, finishChatGptSignIn, saveChatGptModel } from "./chatgpt-auth";
import { chatGptModelSettings, describeChatGptModels } from "./chatgpt-responses";
import { env } from "./env";

const localOnly = "Open the Lorekeeper host console on the server machine to do this.";
const browserCookie = "lorekeeper_chatgpt_attempt";

export function isLocalHostRequest(request: FastifyRequest) {
  const host = request.headers.host ?? "";
  return /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) &&
    ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(request.ip) &&
    (request.method === "GET"
      ? !request.headers.origin || request.headers.origin === `http://${host}`
      : request.headers.origin === `http://${host}`);
}

export function registerChatGptRoutes(app: FastifyInstance) {
  if (env.dmMode !== "chatgpt") return;

  app.get("/api/chatgpt", async (request, reply) => {
    if (!isLocalHostRequest(request)) return reply.code(403).send({ error: localOnly });
    reply.header("Cache-Control", "no-store");
    return chatGptStatus();
  });

  app.get("/api/chatgpt/models", async (request, reply) => {
    if (!isLocalHostRequest(request)) return reply.code(403).send({ error: localOnly });
    reply.header("Cache-Control", "no-store");
    return chatGptStatus().connected ? chatGptModelSettings() : null;
  });

  app.patch("/api/chatgpt/models", { bodyLimit: 1024 }, async (request, reply) => {
    if (!isLocalHostRequest(request)) return reply.code(403).send({ error: localOnly });
    reply.header("Cache-Control", "no-store");
    if (env.chatGptModel) return reply.code(409).send({ error: "CHATGPT_MODEL in the host configuration controls model selection." });
    const { clientId, model } = z.object({
      clientId: z.string().min(1).max(256),
      model: z.string().min(1).max(128).nullable(),
    }).parse(request.body);
    const { connected, activeClientId } = chatGptStatus();
    if (!connected || activeClientId !== clientId) {
      return reply.code(409).send({ error: "The ChatGPT connection changed. Reload the model list and try again." });
    }
    const settings = await chatGptModelSettings();
    if (model !== null && !settings.models.some(({ slug }) => slug === model)) {
      return reply.code(400).send({ error: "That model is not available for the connected ChatGPT account." });
    }
    if (settings.clientId !== clientId || !saveChatGptModel(clientId, model)) {
      return reply.code(409).send({ error: "The ChatGPT connection is changing. Reload the model list and try again." });
    }
    return describeChatGptModels(clientId, model, settings.models);
  });

  app.post("/api/chatgpt/connect", async (request, reply) => {
    if (!isLocalHostRequest(request) || !request.headers.host?.startsWith("127.0.0.1")) {
      return reply.code(403).send({ error: "Open the host console at 127.0.0.1 to connect ChatGPT." });
    }
    const { clientId } = z.object({ clientId: z.string().optional() }).parse(request.body);
    try {
      const { url, browser } = beginChatGptSignIn(`http://${request.headers.host}/`, clientId);
      reply.header("Cache-Control", "no-store");
      reply.header("Set-Cookie", `${browserCookie}=${browser}; HttpOnly; SameSite=Lax; Path=/auth/callback; Max-Age=600`);
      return { url };
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : "Could not start ChatGPT sign-in." });
    }
  });

  app.get("/auth/callback", async (request, reply) => {
    if (!isLocalHostRequest(request) || request.headers.host !== `127.0.0.1:${env.port}`) {
      return reply.code(403).send({ error: localOnly });
    }
    reply.headers({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" });
    const callback = new URL(request.url, `http://127.0.0.1:${env.port}`);
    const browser = request.headers.cookie?.match(new RegExp(`(?:^|;\\s*)${browserCookie}=([\\w-]+)`))?.[1];
    const next = await finishChatGptSignIn(browser, callback.searchParams);
    if (!next) return reply.code(400).send("Sign-in could not be verified. Start again from the host console.");
    reply.header("Set-Cookie", `${browserCookie}=; HttpOnly; SameSite=Lax; Path=/auth/callback; Max-Age=0`);
    return reply.redirect(next);
  });

  app.post("/api/chatgpt/disconnect", async (request, reply) => {
    if (!isLocalHostRequest(request)) return reply.code(403).send({ error: localOnly });
    reply.header("Cache-Control", "no-store");
    return disconnectChatGpt();
  });
}
