import type { Campaign, ChatMessage, Player, TableEvent } from "@dnd/shared";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { expireSceneImages, getMessage, getSceneImage, getStoryPage, insertMessage, saveSceneImage } from "./db";
import { env } from "./env";
import { generateSceneImage, SceneImageError, sceneImagesConfigured } from "./scene-image";

const sceneImageParams = z.object({ messageId: z.string().min(1).max(128) });
type SceneImageSource = "passage" | "cue";

interface SceneImageRouteDependencies {
  authenticate(request: FastifyRequest): { player: Player; campaign: Campaign } | null;
  unauthorized(reply: FastifyReply): FastifyReply;
  canReadMessage(playerId: string, role: Player["role"], privateTo?: string[]): boolean;
  broadcast(campaignId: string, event: TableEvent): void;
}

export function registerSceneImageRoutes(
  app: FastifyInstance,
  { authenticate, unauthorized, canReadMessage, broadcast }: SceneImageRouteDependencies,
) {
  const sceneImageJobs = new Map<string, Promise<void>>();
  const draftSceneImages = new Map<string, { messageId: string; image?: Buffer }>();
  let localImageQueue = Promise.resolve();

  function currentDraft(campaignId: string, messageId: string) {
    const draft = draftSceneImages.get(campaignId);
    return draft?.messageId === messageId ? draft : undefined;
  }

  function insertStoryMessage(message: ChatMessage) {
    const image = message.narration?.length ? currentDraft(message.campaignId, message.id)?.image : undefined;
    insertMessage(message, image);
    if (image) message.hasSceneImage = true;
  }

  app.get("/api/table/scene-images/:messageId", async (request, reply) => {
    const auth = authenticate(request);
    if (!auth) return unauthorized(reply);
    const { messageId } = sceneImageParams.parse(request.params);
    const campaignId = auth.campaign.id;
    const saved = getMessage(campaignId, messageId);
    if (saved?.privateTo && !canReadMessage(auth.player.id, auth.player.role, saved.privateTo))
      return reply.code(404).send({ error: "There is no illustration for this passage." });
    const image = getSceneImage(campaignId, messageId) ?? currentDraft(campaignId, messageId)?.image;
    if (!image) return reply.code(404).send({ error: "There is no illustration for this passage." });
    return reply.type("image/webp").header("Cache-Control", "private, no-store").send(image);
  });

  function requestSceneImage(
    campaignId: string,
    messageId: string,
    description: string,
    source: SceneImageSource = "passage",
  ): Promise<void> {
    const key = `${campaignId}:${messageId}`;
    const pending = sceneImageJobs.get(key);
    if (pending) return pending;
    const local = Boolean(env.sceneImageLocalUrl);
    const fromDraft = source === "cue";
    const render = async () => {
      // A queued draft may have been discarded, or its story restarted, while
      // the local provider was busy.
      if (!currentDraft(campaignId, messageId) && !getMessage(campaignId, messageId)?.narration?.length) {
        throw new SceneImageError("This passage is no longer available.", 404);
      }
      const earlierNarration = local && !fromDraft && !env.mock
        ? getStoryPage(campaignId, null, 8, messageId).messages
          .flatMap(({ role, narration }) => role === "assistant" && narration?.length
            ? [narration.join("\n\n").slice(0, 1000)] : [])
          .slice(-3)
        : [];
      const image = await generateSceneImage(description, { cue: fromDraft, earlierNarration });
      const draft = fromDraft ? currentDraft(campaignId, messageId) : undefined;
      if (draft) {
        draft.image = image;
        broadcast(campaignId, { type: "scene-image", messageId, draft: true });
        return;
      }
      if (fromDraft && !getMessage(campaignId, messageId)?.narration?.length) return;
      if (!saveSceneImage(campaignId, messageId, image)) {
        if (getMessage(campaignId, messageId)?.hasSceneImage) return;
        throw new SceneImageError("This passage is no longer available.", 404);
      }
      broadcast(campaignId, { type: "scene-image", messageId });
    };
    const job = (local ? localImageQueue.then(render) : render()).finally(() => sceneImageJobs.delete(key));
    if (local) localImageQueue = job.catch(() => {});
    sceneImageJobs.set(key, job);
    return job;
  }

  async function illustratePassage(message: ChatMessage | null): Promise<void> {
    if (message?.role !== "assistant" || message.privateTo || !message.narration?.length) {
      throw new SceneImageError("There is no shared DM narration for this passage.", 404);
    }
    if (message.hasSceneImage) return;
    if (!sceneImagesConfigured()) {
      throw new SceneImageError("Set SCENE_IMAGE_LOCAL_URL or OPENAI_API_KEY on the server to generate illustrations.", 503);
    }
    await requestSceneImage(message.campaignId, message.id, message.narration.join("\n\n"));
  }

  function cleanUpSceneImages() {
    const expiredByCampaign = new Map<string, string[]>();
    for (const { campaign_id, id } of expireSceneImages()) {
      const messageIds = expiredByCampaign.get(campaign_id) ?? [];
      messageIds.push(id);
      expiredByCampaign.set(campaign_id, messageIds);
    }
    for (const [campaignId, messageIds] of expiredByCampaign) {
      broadcast(campaignId, { type: "scene-images-expired", messageIds });
    }
  }

  function illustrateAutomatically(
    campaignId: string,
    messageId: string,
    description: string,
    source: SceneImageSource = "passage",
  ): void {
    if (!env.sceneImageAutoGenerate || !description.trim() || !sceneImagesConfigured()) return;
    void requestSceneImage(campaignId, messageId, description, source).catch((error) => {
      if (error instanceof SceneImageError && error.status === 404) return;
      app.log.warn(error, "Automatic scene illustration failed");
    });
  }

  function illustrateDraft(campaignId: string, messageId: string, description: string): void {
    if (draftSceneImages.has(campaignId)) return;
    draftSceneImages.set(campaignId, { messageId });
    illustrateAutomatically(campaignId, messageId, description, "cue");
  }

  app.post("/api/table/scene-images/:messageId", async (request, reply) => {
    const auth = authenticate(request);
    if (!auth) return unauthorized(reply);
    if (auth.player.role !== "dm") {
      return reply.code(403).send({ error: "Only the host can illustrate a passage." });
    }
    const { messageId } = sceneImageParams.parse(request.params);
    try {
      cleanUpSceneImages();
      await illustratePassage(getMessage(auth.campaign.id, messageId));
      return reply.code(204).send();
    } catch (error) {
      request.log.warn(error, "Scene image generation failed");
      if (error instanceof SceneImageError) {
        return reply.code(error.status).send({ error: error.message });
      }
      return reply.code(500).send({ error: "Couldn’t save the scene illustration. Try again." });
    }
  });

  return {
    insertStoryMessage,
    illustrateDraft,
    illustrateAutomatically,
    cleanUpSceneImages,
    clearDraft(campaignId: string) {
      draftSceneImages.delete(campaignId);
    },
    hasDraftImage(campaignId: string) {
      return Boolean(draftSceneImages.get(campaignId)?.image);
    },
  };
}
