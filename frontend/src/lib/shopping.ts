import { formatQuantity } from './quantity';
import type { ShoppingItem } from './types';

/** "5 个", "30 ml", "1/2 cup", or "" for a line without an amount. */
export function formatShoppingAmount(item: Pick<ShoppingItem, 'quantity' | 'unit'>): string {
  const quantity = item.quantity == null ? '' : formatQuantity(item.quantity);
  return [quantity, item.unit ?? ''].filter(Boolean).join(' ');
}

const VULGAR: Record<string, string> = {
  '½': '1/2',
  '⅓': '1/3',
  '⅔': '2/3',
  '¼': '1/4',
  '¾': '3/4',
  '⅕': '1/5',
  '⅖': '2/5',
  '⅗': '3/5',
  '⅘': '4/5',
  '⅙': '1/6',
  '⅚': '5/6',
  '⅛': '1/8',
  '⅜': '3/8',
  '⅝': '5/8',
  '⅞': '7/8',
};

/**
 * The inverse, for editing an amount in place: "2.5 kg", "1/2 cup", "1½ cup" (as formatShoppingAmount
 * shows it), "3". No leading number means no amount.
 */
export function parseAmount(text: string): { quantity: number | null; unit: string | null } {
  const spelled = text.replace(/[½⅓⅔¼¾⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]/g, (glyph) => ` ${VULGAR[glyph]} `).trim();
  const unitOf = (rest: string) => rest.trim() || null;

  const mixed = /^(\d+)\s+(\d+)\s*\/\s*(\d+)(.*)$/.exec(spelled);
  if (mixed) return { quantity: Number(mixed[1]) + Number(mixed[2]) / Number(mixed[3]), unit: unitOf(mixed[4]) };
  const fraction = /^(\d+)\s*\/\s*(\d+)(.*)$/.exec(spelled);
  if (fraction) return { quantity: Number(fraction[1]) / Number(fraction[2]), unit: unitOf(fraction[3]) };
  const decimal = /^(\d+(?:\.\d+)?)(.*)$/.exec(spelled);
  if (decimal) return { quantity: Number(decimal[1]), unit: unitOf(decimal[2]) };
  return { quantity: null, unit: unitOf(spelled) };
}

function normalize(value: string): string {
  return value.normalize('NFKC').toLowerCase().trim();
}

/** Same rule as the "I have" search: a staple matches when the line's name contains it. */
export function isPantryItem(name: string, pantry: string[]): boolean {
  const key = normalize(name);
  return pantry.some((staple) => staple.trim() !== '' && key.includes(normalize(staple)));
}

export interface ShoppingGroups {
  toBuy: ShoppingItem[];
  /** Not yet bought, but probably already in the kitchen. */
  pantry: ShoppingItem[];
  bought: ShoppingItem[];
}

export function groupShopping(items: ShoppingItem[], pantry: string[]): ShoppingGroups {
  const groups: ShoppingGroups = { toBuy: [], pantry: [], bought: [] };
  for (const item of items) {
    if (item.checked) groups.bought.push(item);
    else if (isPantryItem(item.name, pantry)) groups.pantry.push(item);
    else groups.toBuy.push(item);
  }
  return groups;
}

/** Lines with one name, joined: "鸡蛋 3 个 + 1 盒". Keeps the order of first appearance. */
function byName(items: ShoppingItem[]): string[] {
  const amounts = new Map<string, string[]>();
  for (const item of items) {
    const list = amounts.get(item.name) ?? [];
    const amount = formatShoppingAmount(item);
    if (amount) list.push(amount);
    amounts.set(item.name, list);
  }
  return [...amounts.entries()].map(([name, list]) => (list.length ? `${name} ${list.join(' + ')}` : name));
}

/** Plain text for a chat app: what is still to buy, then the staples to check at home. */
export function shoppingText(items: ShoppingItem[], pantry: string[]): string {
  const groups = groupShopping(items, pantry);
  const lines = byName(groups.toBuy);
  if (groups.pantry.length > 0) {
    lines.push('', 'Check at home:', ...byName(groups.pantry));
  }
  return lines.join('\n').trim();
}
