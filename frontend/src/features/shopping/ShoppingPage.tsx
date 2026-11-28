import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, ChevronDown, ChevronRight, Copy, ShoppingCart, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, Skeleton } from '@/components/ui/primitives';
import { confirmAction } from '@/lib/confirm';
import { formatShoppingAmount, groupShopping, parseAmount, shoppingText } from '@/lib/shopping';
import type { ShoppingItem } from '@/lib/types';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { cn } from '@/lib/utils';
import { usePantryStore } from '@/stores/pantry';
import {
  useAddShoppingText,
  useClearShopping,
  useDeleteShoppingItem,
  useShoppingList,
  useUpdateShoppingItem,
} from './queries';

export function ShoppingPage() {
  useDocumentTitle('Shopping');
  const { data: items = [], isLoading } = useShoppingList();
  const pantry = usePantryStore((state) => state.items);
  const addText = useAddShoppingText();
  const clear = useClearShopping();
  const [input, setInput] = useState('');
  const [showPantry, setShowPantry] = useState(false);
  const [showBought, setShowBought] = useState(true);

  const groups = groupShopping(items, pantry);

  async function copy() {
    const text = shoppingText(items, pantry);
    if (!text) {
      toast('Nothing left to buy.');
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      toast.success('Copied the list');
    } catch {
      toast.error('Could not reach the clipboard.');
    }
  }

  async function clearList(scope: 'CHECKED' | 'ALL') {
    if (scope === 'ALL') {
      const ok = await confirmAction({
        title: 'Clear the whole list?',
        description: 'Every line is removed, bought or not.',
        confirmLabel: 'Clear',
        destructive: true,
      });
      if (!ok) return;
    }
    clear.mutate(scope, { onError: () => toast.error('Could not clear the list.') });
  }

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="mx-auto max-w-2xl px-5 py-8">
        <header className="flex flex-wrap items-center gap-2">
          <h1 className="flex-1 text-2xl font-bold">Shopping list</h1>
          <Button variant="outline" size="sm" onClick={() => void copy()} disabled={items.length === 0}>
            <Copy />
            Copy
          </Button>
        </header>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a recipe from its page, or type a line below. Tap a line when it is in the basket.
        </p>

        <form
          className="mt-5 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!input.trim()) return;
            addText.mutate(input, {
              onSuccess: () => setInput(''),
              onError: (cause) => toast.error(cause instanceof Error ? cause.message : 'Could not add that.'),
            });
          }}
        >
          <Input
            aria-label="Add an item"
            placeholder="Add an item, e.g. 2 l milk or 鸡蛋 10 个"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <Button type="submit" variant="primary" disabled={!input.trim() || addText.isPending}>
            Add
          </Button>
        </form>

        {isLoading ? (
          <div className="mt-6 space-y-2">
            {Array.from({ length: 5 }).map((_, index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <Card className="mt-6 grid place-items-center gap-2 px-6 py-12 text-center">
            <ShoppingCart className="size-8 text-muted-foreground" />
            <p className="font-medium">The list is empty</p>
            <p className="text-sm text-muted-foreground">
              Open a{' '}
              <Link to="/recipes" className="underline underline-offset-2">
                recipe
              </Link>{' '}
              and use “Add to list” next to its ingredients.
            </p>
          </Card>
        ) : (
          <div className="mt-6 space-y-6">
            <ItemList items={groups.toBuy} empty="Everything is in the basket." />

            {groups.pantry.length > 0 && (
              <section>
                <GroupHeader
                  open={showPantry}
                  onToggle={() => setShowPantry((open) => !open)}
                  label={`Probably at home (${groups.pantry.length})`}
                  hint="Matches your pantry staples in Settings"
                />
                {showPantry && <ItemList items={groups.pantry} muted />}
              </section>
            )}

            {groups.bought.length > 0 && (
              <section>
                <GroupHeader
                  open={showBought}
                  onToggle={() => setShowBought((open) => !open)}
                  label={`Bought (${groups.bought.length})`}
                  action={
                    <Button variant="ghost" size="sm" onClick={() => void clearList('CHECKED')}>
                      Clear bought
                    </Button>
                  }
                />
                {showBought && <ItemList items={groups.bought} muted />}
              </section>
            )}

            <div className="border-t border-border pt-4">
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:bg-destructive/10"
                onClick={() => void clearList('ALL')}
              >
                <Trash2 />
                Clear the whole list
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function GroupHeader({
  open,
  onToggle,
  label,
  hint,
  action,
}: {
  open: boolean;
  onToggle: () => void;
  label: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-2 flex items-center gap-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
      >
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
        {label}
      </button>
      {hint && <span className="text-xs text-muted-foreground">· {hint}</span>}
      <span className="ml-auto">{action}</span>
    </div>
  );
}

function ItemList({ items, muted = false, empty }: { items: ShoppingItem[]; muted?: boolean; empty?: string }) {
  if (items.length === 0) {
    return empty ? <p className="py-2 text-sm text-muted-foreground">{empty}</p> : null;
  }
  return (
    <ul className="divide-y divide-border overflow-hidden rounded-[var(--radius-card)] border border-border bg-card">
      {items.map((item) => (
        <ItemRow key={item.id} item={item} muted={muted} />
      ))}
    </ul>
  );
}

function ItemRow({ item, muted }: { item: ShoppingItem; muted: boolean }) {
  const update = useUpdateShoppingItem();
  const remove = useDeleteShoppingItem();
  const [editing, setEditing] = useState<string | null>(null);

  function toggle() {
    update.mutate({ ...item, checked: !item.checked }, { onError: () => toast.error('Could not update the list.') });
  }

  function saveAmount() {
    if (editing === null) return;
    const { quantity, unit } = parseAmount(editing);
    setEditing(null);
    if (quantity === (item.quantity ?? null) && unit === (item.unit ?? null)) return;
    update.mutate({ ...item, quantity, unit }, { onError: () => toast.error('Could not change the amount.') });
  }

  const amount = formatShoppingAmount(item);

  return (
    <li className={cn('flex items-center gap-3 px-3 py-2.5', muted && 'text-muted-foreground')}>
      <button
        type="button"
        role="checkbox"
        aria-checked={item.checked}
        aria-label={item.checked ? `Put ${item.name} back on the list` : `Mark ${item.name} as bought`}
        onClick={toggle}
        className={cn(
          'grid size-6 shrink-0 place-items-center rounded-full border transition-colors',
          item.checked ? 'border-primary bg-primary text-primary-foreground' : 'border-border hover:border-primary',
        )}
      >
        {item.checked && <Check className="size-3.5" />}
      </button>

      <button type="button" onClick={toggle} className="min-w-0 flex-1 text-left">
        <span className={cn('block truncate', item.checked && 'line-through')}>{item.name}</span>
        {(item.sources.length > 0 || item.note) && (
          <span className="block truncate text-xs text-muted-foreground">
            {[item.note, item.sources.length > 0 ? `from ${item.sources.map((s) => s.title).join(', ')}` : null]
              .filter(Boolean)
              .join(' · ')}
          </span>
        )}
      </button>

      {editing !== null ? (
        <Input
          autoFocus
          aria-label={`Amount of ${item.name}`}
          className="h-8 w-28 text-right"
          value={editing}
          onChange={(event) => setEditing(event.target.value)}
          onBlur={saveAmount}
          onKeyDown={(event) => {
            if (event.key === 'Enter') saveAmount();
            if (event.key === 'Escape') setEditing(null);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={() => setEditing(amount)}
          aria-label={`Change the amount of ${item.name}`}
          className="shrink-0 rounded px-1.5 py-0.5 text-sm tabular-nums hover:bg-muted"
        >
          {amount || <span className="text-xs text-muted-foreground">amount</span>}
        </button>
      )}

      <Button
        variant="ghost"
        size="icon"
        aria-label={`Remove ${item.name}`}
        onClick={() => remove.mutate(item.id, { onError: () => toast.error('Could not remove the line.') })}
      >
        <Trash2 />
      </Button>
    </li>
  );
}
