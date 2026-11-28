/** Editor tabs, named after the top-level recipe field each one edits. */
export type EditorTab = 'basics' | 'ingredients' | 'steps' | 'notes';

const NOTES_FIELDS = new Set(['notes', 'tips']);

/**
 * Which editor tab holds a field path such as `ingredients[2].quantity` or `times.prepMinutes`.
 * Every field without its own tab lives on Basics.
 */
export function tabForPath(path: string): EditorTab {
  const head = path.split(/[.[]/, 1)[0];
  if (head === 'ingredients' || head === 'steps') return head;
  if (NOTES_FIELDS.has(head)) return 'notes';
  return 'basics';
}

/** Most specific first: `steps[1].videoSeconds` → itself, `steps[1]`, `steps`. */
export function pathCandidates(path: string): string[] {
  const candidates = [path];
  let current = path;
  while (true) {
    const cut = Math.max(current.lastIndexOf('.'), current.lastIndexOf('['));
    if (cut <= 0) break;
    current = current.slice(0, cut);
    candidates.push(current);
  }
  return candidates;
}
