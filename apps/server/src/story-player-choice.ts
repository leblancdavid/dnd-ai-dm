import { z } from "zod";

export const inputModeSchema=z.enum(["mixed","custom","suggestions"]);
// Give both slots in a simultaneous round to the least-heard eligible seats.
// A choice that isn't submitted must not consume a seat's turn.
export function decisionOrder(eligible:number[],participation:number[]) {
  return [...eligible].sort((a,b)=>participation[a]-participation[b]);
}
export function playerMenu(mode:z.infer<typeof inputModeSchema>,visible:string[]) {
  const choices=mode==="custom" ? [] : visible;
  const restricted=mode==="suggestions" && choices.length>0;
  return {
    choices,
    instruction:restricted ? "For kind act select one of the listed choices verbatim. Travel and combat remain separate." :
      choices.length ? "If choosing an offered action, use its exact wording as you would when clicking it. Put reasons in evidence. You can also propose your own action." : undefined,
    source:(text:string)=>mode==="custom" ? "custom" as const : !choices.length ? "no-options" as const :
      choices.includes(text) ? "suggestion" as const : "custom" as const,
    valid:(choice:{kind:string;action:string})=>!restricted || choice.kind!=="act" || choices.includes(choice.action),
  };
}

// The exit button moves the party. A free-form action may have additional
// subjects or conditions that the button cannot adjudicate.
export function partyTravelCommand(action:string,destination:string,carry?:string) {
  const expected=`${carry ?? "Travel to "}${destination}`;
  return action.trim().replace(/[.!]$/,"").toLowerCase()===expected.toLowerCase();
}

// Retry only before a choice is submitted. The caller closes over the same
// seat snapshot, schema and deadline for both requests.
export function requestPlayerChoice<T>(generate:(system:string)=>Promise<T>,system:string,signal:AbortSignal) {
  return requestSimulationDraft(generate,system,signal,"player","Return one complete JSON object with objective, action, evidence and kind.");
}

export async function requestSimulationDraft<T>(generate:(system:string)=>Promise<T>,system:string,signal:AbortSignal,
  role:"player"|"confrontation",correction:string) {
  try { return await generate(system); }
  catch (error) {
    if (signal.aborted) throw error;
    const malformed=error instanceof z.ZodError || error instanceof SyntaxError;
    const interrupted=error instanceof Error &&
      /^(?:OpenAI could not complete the ChatGPT request\.|ChatGPT returned an incomplete response\.|The ChatGPT connection ended before the response completed\.|fetch failed)$|^OpenAI could not complete the ChatGPT request\. \(HTTP (?:500|502|503|504|52[0-4])\b/.test(error.message);
    if (!malformed && !interrupted) throw error;
    console.error(`${malformed ? "Invalid" : "Interrupted"} simulated ${role} response; retrying once.`);
    return generate(malformed ? `${system}\n${correction}` : system);
  }
}
