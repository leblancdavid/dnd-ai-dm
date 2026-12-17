import { createHash, randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { z } from "zod";
import { env } from "./env";

const issuer = "https://auth.openai.com";
export const chatGptResource = "https://api.openai.com/v1";
const planScopes = ["resource.invoke", "chatgpt.tokens.use.direct"];
const requestedScopes = ["openid", "profile", "email", "offline_access", ...planScopes];
const tokenSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  id_token: z.string().min(1).optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
});
const credentialsSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  idToken: z.string(),
  expiresAt: z.number(),
  scopes: z.array(z.string()),
});
const accountSchema = z.object({
  clientId: z.string(),
  subject: z.string(),
  email: z.string().optional(),
  credentials: credentialsSchema.optional(),
  dmModel: z.string().optional(),
});
const storeSchema = z.object({
  hostId: z.string(),
  activeClientId: z.string().optional(),
  accounts: z.array(accountSchema),
});
type Store = z.infer<typeof storeSchema>;
type Account = z.infer<typeof accountSchema>;
type Credentials = z.infer<typeof credentialsSchema>;
const randomValue = () => randomBytes(32).toString("base64url");
const jwks = createRemoteJWKSet(new URL(`${issuer}/.well-known/jwks.json`));
const storageFile = path.join(process.env.LOCALAPPDATA || process.env.XDG_CONFIG_HOME ||
  path.join(homedir(), ".config"), "Lorekeeper", `chatgpt-${env.port}.json`);

let unsavedHostId: string | undefined;
let pending: {
  state: string;
  browser: string;
  nonce: string;
  verifier: string;
  expiresAt: number;
  returnTo: string;
  account?: Account;
} | undefined;
let credentialUpdate: Promise<unknown> | undefined;

function getStore(): Store {
  try {
    return storeSchema.parse(JSON.parse(readFileSync(storageFile, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw new Error("Could not read the local ChatGPT connection file.");
    }
    return { hostId: unsavedHostId ??= `urn:uuid:${randomUUID()}`, accounts: [] };
  }
}

function saveStore(next: Store) {
  mkdirSync(path.dirname(storageFile), { recursive: true, mode: 0o700 });
  const temporary = `${storageFile}.${randomUUID()}.tmp`;
  try {
    writeFileSync(temporary, JSON.stringify(next), { flag: "wx", mode: 0o600 });
    renameSync(temporary, storageFile);
  } finally {
    rmSync(temporary, { force: true });
  }
  unsavedHostId = undefined;
}

function saveAccount(account: Account, activeClientId = getStore().activeClientId) {
  const current = getStore();
  saveStore({
    ...current,
    activeClientId,
    accounts: [...current.accounts.filter(({ clientId }) => clientId !== account.clientId), account],
  });
}

function activeAccount() {
  const current = getStore();
  return current.accounts.find(({ clientId }) => clientId === current.activeClientId);
}

function hasPlan(credentials?: Credentials) {
  return credentials && planScopes.every((scope) => credentials.scopes.includes(scope));
}

export function chatGptStatus() {
  const active = activeAccount();
  return {
    activeClientId: active?.clientId,
    connected: Boolean(hasPlan(active?.credentials)),
    needsConsent: Boolean(active?.credentials && !hasPlan(active.credentials)),
    accounts: getStore().accounts.map(({ clientId, email }) => ({ clientId, email })),
  };
}

export function saveChatGptModel(clientId: string, model: string | null): boolean {
  const account = activeAccount();
  if (credentialUpdate || !account || account.clientId !== clientId || !hasPlan(account.credentials)) return false;
  saveAccount({ ...account, dmModel: model ?? undefined });
  return true;
}

function callbackUri() {
  return `http://127.0.0.1:${env.port}/auth/callback`;
}

export function beginChatGptSignIn(returnTo: string, clientId?: string) {
  if (credentialUpdate) throw new Error("The ChatGPT connection is busy. Try again shortly.");
  const current = getStore();
  const account = current.accounts.find((item) => item.clientId === clientId);
  if (clientId && !account) throw new Error("That saved ChatGPT account was not found.");
  saveStore(current); // Persist the stable host ID before initial registration.
  const attempt = {
    state: randomValue(),
    browser: randomValue(),
    nonce: randomValue(),
    verifier: randomValue(),
    expiresAt: Date.now() + 10 * 60_000,
    returnTo,
    account,
  };
  pending = attempt;
  const url = new URL(`${issuer}/api/accounts/authorize`);
  url.search = new URLSearchParams({
    client_id: account?.clientId ?? "dynamic_agent_client",
    ext_agent_host_id: current.hostId,
    response_type: "code",
    redirect_uri: callbackUri(),
    scope: requestedScopes.join(" "),
    resource: chatGptResource,
    state: attempt.state,
    nonce: attempt.nonce,
    code_challenge_method: "S256",
    code_challenge: createHash("sha256").update(attempt.verifier).digest("base64url"),
  }).toString();
  if (!account) url.searchParams.set("agent_name_hint", "Lorekeeper");
  if (account?.email) url.searchParams.set("login_hint", account.email);
  if (account?.credentials?.idToken) url.searchParams.set("id_token_hint", account.credentials.idToken);
  if (account?.credentials && !hasPlan(account.credentials)) url.searchParams.set("prompt", "consent");
  return { url: url.href, browser: attempt.browser };
}

async function exchangeToken(values: Record<string, string>) {
  const response = await fetch(`${issuer}/api/accounts/oauth/token`, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({ ...values, resource: chatGptResource }),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const error = typeof body?.error === "string" ? body.error : "";
    if (["invalid_grant", "invalid_refresh_token", "token_expired", "refresh_token_expired",
      "refresh_token_invalidated", "refresh_token_reused"].includes(error)) {
      throw new ChatGptSignInRequired();
    }
    throw new Error(`OpenAI could not authorize Lorekeeper (HTTP ${response.status}).`);
  }
  return tokenSchema.parse(await response.json());
}

function readCredentials(tokens: z.infer<typeof tokenSchema>, previous?: Credentials): Credentials {
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token ?? previous?.idToken ?? "",
    scopes: tokens.scope?.split(/\s+/).filter(Boolean) ?? previous?.scopes ?? [],
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
}

export async function finishChatGptSignIn(browser: string | undefined, query: URLSearchParams) {
  const attempt = pending;
  if (!attempt || attempt.expiresAt <= Date.now() || browser !== attempt.browser ||
      query.getAll("state").length !== 1 || query.get("state") !== attempt.state) {
    return null;
  }
  pending = undefined;
  const result = new URL(attempt.returnTo);
  const finish = (status: string) => {
    result.hash = `/dm?chatgpt=${status}`;
    return result.href;
  };
  if (query.has("error") || query.getAll("code").length !== 1 || !query.get("code")) {
    return finish("cancelled");
  }
  const returnedId = query.get("client_id");
  const clientId = attempt.account?.clientId ?? returnedId;
  if (!clientId?.startsWith("oaiapp_") || query.getAll("client_id").length > 1 ||
      (returnedId && returnedId !== clientId) || credentialUpdate) {
    return finish("failed");
  }
  const work = (async () => {
    const tokens = await exchangeToken({
      grant_type: "authorization_code",
      code: query.get("code")!,
      client_id: clientId,
      redirect_uri: callbackUri(),
      code_verifier: attempt.verifier,
    });
    if (!tokens.id_token) throw new Error("Missing OpenAI identity token.");
    const { payload } = await jwtVerify(tokens.id_token, jwks, {
      issuer, audience: clientId, requiredClaims: ["sub", "iat", "exp"], clockTolerance: 5,
    });
    const registered = getStore().accounts.find((account) => account.clientId === clientId);
    if (payload.nonce !== attempt.nonce || !payload.sub ||
        (registered && payload.sub !== registered.subject)) {
      throw new Error("ChatGPT identity could not be verified.");
    }
    const credentials = readCredentials(tokens);
    saveAccount({
      clientId, subject: payload.sub,
      email: typeof payload.email === "string" ? payload.email : registered?.email,
      credentials,
      dmModel: registered?.dmModel,
    }, clientId);
    return hasPlan(credentials) ? "connected" : "consent";
  })();
  credentialUpdate = work;
  try {
    return finish(await work);
  } catch {
    return finish("failed");
  } finally {
    credentialUpdate = undefined;
  }
}

export class ChatGptSignInRequired extends Error {
  constructor() {
    super("Connect ChatGPT from the Lorekeeper host console before using the AI DM.");
  }
}

// The host and autonomous workers share a rotating refresh token. Use an
// empty SQLite file only for its process-scoped lock: a crashed worker
// releases it automatically. Never store account data in the lock file.
async function refreshAccount(clientId:string) {
  const { DatabaseSync } = await import("node:sqlite");
  const lock = new DatabaseSync(`${storageFile}.refresh.sqlite`);
  try {
    const deadline = Date.now() + 20_000;
    for (;;) {
      try {
        lock.exec("BEGIN IMMEDIATE");
        break;
      } catch (error) {
        if ((error as {errcode?:number}).errcode !== 5 || Date.now() >= deadline) throw error;
        await delay(100);
      }
    }
    const account = activeAccount();
    if (account?.clientId !== clientId || !account.credentials || !hasPlan(account.credentials))
      throw new ChatGptSignInRequired();
    const current = account.credentials;
    if (current.expiresAt > Date.now() + 60_000) return;
    const unchanged = () => {
      const latest = activeAccount();
      return latest?.clientId === clientId && latest.credentials?.refreshToken === current.refreshToken ? latest : undefined;
    };
    try {
      const tokens = await exchangeToken({
        grant_type: "refresh_token", client_id: clientId, refresh_token: current.refreshToken,
      });
      const latest = unchanged();
      if (latest) saveAccount({ ...latest, credentials: readCredentials(tokens, current) });
    } catch (error) {
      const latest = unchanged();
      if (latest && error instanceof ChatGptSignInRequired) saveAccount({ ...latest, credentials: undefined });
      throw error;
    }
  } finally {
    lock.close();
  }
}

export async function chatGptAccess() {
  if (credentialUpdate) await credentialUpdate;
  const account = activeAccount();
  if (!account?.credentials || !hasPlan(account.credentials)) throw new ChatGptSignInRequired();
  const current = account.credentials;
  if (current.expiresAt > Date.now() + 60_000) {
    return { token: current.accessToken, clientId: account.clientId, savedModel: account.dmModel ?? null };
  }
  const work = refreshAccount(account.clientId);
  credentialUpdate = work;
  try {
    await work;
  } finally {
    credentialUpdate = undefined;
  }
  const renewed = activeAccount();
  if (renewed?.clientId !== account.clientId || !renewed.credentials || !hasPlan(renewed.credentials)) throw new ChatGptSignInRequired();
  return { token: renewed.credentials.accessToken, clientId: renewed.clientId, savedModel: renewed.dmModel ?? null };
}

export async function disconnectChatGpt() {
  while (credentialUpdate) await credentialUpdate.catch(() => {});
  pending = undefined;
  const account = activeAccount();
  if (!account?.credentials) return { revoked: true };
  const revoke = async () => {
    const discovery = await fetch(`${issuer}/.well-known/openid-configuration`, {
      redirect: "error", signal: AbortSignal.timeout(5000),
    });
    if (!discovery.ok) return false;
    const { revocation_endpoint } = await discovery.json();
    if (typeof revocation_endpoint !== "string" || new URL(revocation_endpoint).origin !== issuer) return false;
    const response = await fetch(revocation_endpoint, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      body: new URLSearchParams({
        token: account.credentials!.refreshToken, token_type_hint: "refresh_token", client_id: account.clientId,
      }),
    });
    return response.status === 200;
  };
  const work = (async () => {
    const revoked = await revoke().catch(() => false);
    saveAccount({ ...account, credentials: undefined });
    return { revoked };
  })();
  credentialUpdate = work;
  try {
    return await work;
  } finally {
    credentialUpdate = undefined;
  }
}
