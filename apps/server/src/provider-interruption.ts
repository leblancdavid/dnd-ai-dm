// Keep the failed child in its schedule, but stop starting new games
// when the provider is unavailable even after the allowed retry.
export const transportExit=76;
export const quotaExit=77;
export class ProviderQuotaError extends Error {
  override name="ProviderQuotaError";
}

// Only for requests whose result has not been applied. A rejected plan,
// a valid low score, authentication failures and rate limits are final.
export function interruptedRequest(error:unknown) {
  return error instanceof Error &&
    /^(?:OpenAI could not complete the ChatGPT request\.|ChatGPT returned an incomplete response\.|The ChatGPT connection ended before the response completed\.|fetch failed)$|^OpenAI could not complete the ChatGPT request\. \(HTTP (?:500|502|503|504|52[0-4])\b/.test(error.message);
}

export async function auditRequest<T>(stage:string,ms:number,request:(signal:AbortSignal)=>Promise<T>) {
  const signal=AbortSignal.timeout(ms);
  try { return await request(signal); }
  catch(error) {
    if(signal.aborted || !interruptedRequest(error)) throw error;
    console.error(JSON.stringify({retryTransport:stage}));
    return request(signal);
  }
}
