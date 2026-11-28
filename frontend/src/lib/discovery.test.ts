// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { addTerms, recentRandomIds, rememberRandomId, splitTerms } from './discovery';

describe('ingredient terms', () => {
  it('splits on ASCII, full-width and enumeration commas', () => {
    expect(splitTerms(' 鸡蛋，番茄、葱 , ')).toEqual(['鸡蛋', '番茄', '葱']);
  });

  it('adds only terms that are not already there, ignoring case', () => {
    expect(addTerms(['Egg'], 'egg, tomato')).toEqual(['Egg', 'tomato']);
  });
});

describe('recent random picks', () => {
  afterEach(() => sessionStorage.clear());

  it('keeps the five most recent, newest first, without repeats', () => {
    [1, 2, 3, 4, 5, 6, 3].forEach(rememberRandomId);
    expect(recentRandomIds()).toEqual([3, 6, 5, 4, 2]);
  });
});
