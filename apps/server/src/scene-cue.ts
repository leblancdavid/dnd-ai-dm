export const sceneCuePrefix = "[[scene:";
const sceneCueEnd = "]]";

/** Remove image directions before any prose is streamed, stored, or read aloud. */
export function sceneCueStream(onText: (delta: string) => void, onScene?: (description: string) => void) {
  let atLineStart = true;
  let buffer = "";

  function consumeCue() {
    const cue = buffer.trim();
    if (cue.toLowerCase().startsWith(sceneCuePrefix) && cue.endsWith(sceneCueEnd)) {
      const description = cue.slice(sceneCuePrefix.length, -sceneCueEnd.length).trim();
      if (description) onScene?.(description.slice(0, 480));
    }
    buffer = "";
  }

  return {
    push(delta: string) {
      const prose: string[] = [];
      for (const line of delta.match(/[^\n]*\n|[^\n]+/g) ?? []) {
        const complete = line.endsWith("\n");
        if (!atLineStart) {
          prose.push(line);
          atLineStart = complete;
          continue;
        }
        buffer += line;
        const start = buffer.trimStart().slice(0, sceneCuePrefix.length).toLowerCase();
        if (start === sceneCuePrefix) {
          if (complete) consumeCue();
        } else if (complete || !sceneCuePrefix.startsWith(start)) {
          prose.push(buffer);
          buffer = "";
          atLineStart = complete;
        }
      }
      if (prose.length) onText(prose.join(""));
    },
    endResponse() {
      consumeCue();
      atLineStart = true;
    },
  };
}
