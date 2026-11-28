import { describe, expect, it } from 'vitest';
import { formatShoppingAmount, groupShopping, parseAmount, shoppingText } from './shopping';
import type { ShoppingItem } from './types';

let nextId = 1;
function item(name: string, quantity: number | null, unit: string | null, checked = false): ShoppingItem {
  return { id: nextId++, name, quantity, unit, checked, sources: [] };
}

describe('shopping list', () => {
  it('formats amounts with fractions and leaves "to taste" lines bare', () => {
    expect(formatShoppingAmount({ quantity: 0.5, unit: 'cup' })).toBe('½ cup');
    expect(formatShoppingAmount({ quantity: 5, unit: '个' })).toBe('5 个');
    expect(formatShoppingAmount({ quantity: null, unit: null })).toBe('');
  });

  it('reads an edited amount back, including the fractions it displays', () => {
    expect(parseAmount(formatShoppingAmount({ quantity: 1.5, unit: 'cup' }))).toEqual({ quantity: 1.5, unit: 'cup' });
    expect(parseAmount('½ cup')).toEqual({ quantity: 0.5, unit: 'cup' });
    expect(parseAmount('1 1/2 tbsp')).toEqual({ quantity: 1.5, unit: 'tbsp' });
    expect(parseAmount('3/4')).toEqual({ quantity: 0.75, unit: null });
    expect(parseAmount('2.5kg')).toEqual({ quantity: 2.5, unit: 'kg' });
    expect(parseAmount('a handful')).toEqual({ quantity: null, unit: 'a handful' });
  });

  it('splits lines into to buy, probably at home, and bought', () => {
    const items = [item('番茄', 5, '个'), item('海盐', null, null), item('葱', 3, '根', true)];
    const groups = groupShopping(items, ['盐']);

    expect(groups.toBuy.map((line) => line.name)).toEqual(['番茄']);
    expect(groups.pantry.map((line) => line.name)).toEqual(['海盐']);
    expect(groups.bought.map((line) => line.name)).toEqual(['葱']);
  });

  it('copies what is left to buy, joins units under one name, and lists staples last', () => {
    const items = [
      item('鸡蛋', 3, '个'),
      item('番茄', 5, '个'),
      item('鸡蛋', 1, '盒'),
      item('Olive oil', 30, 'ml'),
      item('葱', 3, '根', true),
    ];

    expect(shoppingText(items, ['oil'])).toBe('鸡蛋 3 个 + 1 盒\n番茄 5 个\n\nCheck at home:\nOlive oil 30 ml');
  });
});
