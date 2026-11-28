/**
 * Pulls the JSON document out of whatever an LLM returned: code fences, a sentence before and after,
 * a BOM or full-width spaces. The JSON itself is never rewritten (no trailing-comma "repairs").
 */
export function extractJson(text: string): { json: string; cleaned: boolean } | null {
  const normalised = text.replace(/^\uFEFF/, '').replace(/\u3000/g, ' ');
  const unfenced = normalised.replace(/```[a-zA-Z]*[ \t]*\r?\n?/g, '');

  const start = unfenced.search(/[{[]/);
  if (start === -1) return null;
  const end = matchingClose(unfenced, start);
  if (end === -1) return null;

  const json = unfenced.slice(start, end + 1);
  return { json, cleaned: json !== text.trim() };
}

/** Index of the bracket closing the one at `start`, skipping brackets inside strings; -1 if unbalanced. */
function matchingClose(text: string, start: number): number {
  const stack: string[] = [];
  let inString = false;
  for (let index = start; index < text.length; index++) {
    const char = text[index];
    if (inString) {
      if (char === '\\') index++;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === '{') stack.push('}');
    else if (char === '[') stack.push(']');
    else if (char === '}' || char === ']') {
      if (stack.pop() !== char) return -1;
      if (stack.length === 0) return index;
    }
  }
  return -1;
}
