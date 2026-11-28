/**
 * Splits typed text into terms for the "I have" and pantry lists: commas (including 、 and the
 * full-width comma) separate terms, surrounding space is dropped, duplicates are ignored.
 */
export function splitTerms(text: string): string[] {
  return text
    .split(/[,，、\n]/)
    .map((term) => term.trim())
    .filter((term) => term.length > 0);
}

/** Adds terms to a list, skipping ones already there (compared without case). */
export function addTerms(list: string[], text: string): string[] {
  const next = [...list];
  for (const term of splitTerms(text)) {
    if (!next.some((existing) => existing.toLowerCase() === term.toLowerCase())) next.push(term);
  }
  return next;
}

const RECENT_RANDOM_KEY = 'kl.random.recent';
const RECENT_RANDOM_LIMIT = 5;

/** The last few "surprise me" picks this session, so the button does not keep landing on the same dish. */
export function recentRandomIds(): number[] {
  try {
    const stored = JSON.parse(sessionStorage.getItem(RECENT_RANDOM_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id): id is number => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export function rememberRandomId(id: number): void {
  const recent = [id, ...recentRandomIds().filter((existing) => existing !== id)].slice(0, RECENT_RANDOM_LIMIT);
  sessionStorage.setItem(RECENT_RANDOM_KEY, JSON.stringify(recent));
}
