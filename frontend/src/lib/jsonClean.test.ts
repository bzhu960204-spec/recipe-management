import { describe, expect, it } from 'vitest';
import { extractJson } from './jsonClean';

describe('extractJson', () => {
  it('returns plain JSON untouched', () => {
    expect(extractJson('  {"title": "Fish"}\n')).toEqual({ json: '{"title": "Fish"}', cleaned: false });
  });

  it('strips code fences and the chatter around them', () => {
    const text = 'Here is the recipe:\n```json\n{"title": "Fish"}\n```\nLet me know if you need more.';
    expect(extractJson(text)).toEqual({ json: '{"title": "Fish"}', cleaned: true });
  });

  it('ignores brackets inside strings, including escaped quotes', () => {
    const json = '{"title": "Fish } [x]", "note": "say \\"}\\"", "steps": [{"text": "a"}]}';
    expect(extractJson(`Sure! ${json} Enjoy`)?.json).toBe(json);
  });

  it('handles a top-level array and nested objects', () => {
    const json = '[{"a": {"b": [1, 2]}}, {"c": 3}]';
    expect(extractJson(`Output:\n${json}`)?.json).toBe(json);
  });

  it('drops a BOM and full-width spaces', () => {
    expect(extractJson('\uFEFF\u3000{"a": 1}')?.json).toBe('{"a": 1}');
  });

  it('gives up on missing or unbalanced JSON', () => {
    expect(extractJson('no json here')).toBeNull();
    expect(extractJson('{"a": [1, 2}')).toBeNull();
    expect(extractJson('{"a": 1')).toBeNull();
  });
});
