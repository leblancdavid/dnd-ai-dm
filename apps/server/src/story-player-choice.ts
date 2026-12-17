import { z } from "zod";

// The exit button moves the party. A free-form action may have additional
// subjects or conditions that the button cannot adjudicate.
export function partyTravelCommand(action:string,destination:string,carry?:string) {
  const expected=`${carry ?? "Travel to "}${destination}`;
  return action.trim().replace(/[.!]$/,"").toLowerCase()===expected.toLowerCase();
}

// Retry only before a choice is submitted. The caller closes over the same
// seat snapshot, schema and deadline for both requests.
export async function requestPlayerChoice<T>(generate:(system:string)=>Promise<T>,system:string,signal:AbortSignal) {
  try { return await generate(system); }
  catch (error) {
    if (signal.aborted) throw error;
    const malformed=error instanceof z.ZodError || error instanceof SyntaxError;
    const interrupted=error instanceof Error &&
      /^(?:OpenAI could not complete the ChatGPT request\.|ChatGPT returned an incomplete response\.|The ChatGPT connection ended before the response completed\.|fetch failed)$|^OpenAI could not complete the ChatGPT request\. \(HTTP (?:500|502|503|504|52[0-4])\b/.test(error.message);
    if (!malformed && !interrupted) throw error;
    console.error(`${malformed ? "Invalid" : "Interrupted"} simulated player response; retrying once.`);
    return generate(malformed ? `${system}\nReturn one complete JSON object with objective, action, evidence and kind.` : system);
  }
}
