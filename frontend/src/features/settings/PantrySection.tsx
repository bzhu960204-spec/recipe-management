import { useState } from 'react';
import { X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, Chip } from '@/components/ui/primitives';
import { addTerms } from '@/lib/discovery';
import { usePantryStore } from '@/stores/pantry';

/** Staples that never count as "missing" when the recipe list is searched by ingredients on hand. */
export function PantrySection() {
  const { items, setItems, reset } = usePantryStore();
  const [input, setInput] = useState('');

  function add() {
    if (!input.trim()) return;
    setItems(addTerms(items, input));
    setInput('');
  }

  return (
    <Card className="p-5">
      <h2 className="mb-1 text-lg font-semibold">Pantry staples</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        When you search by ingredients you have, these are assumed to be in the kitchen and never listed as missing.
        Saved on this device only.
      </p>
      <div className="flex flex-wrap gap-1.5">
        {items.map((item) => (
          <button
            key={item}
            type="button"
            aria-label={`Remove ${item}`}
            onClick={() => setItems(items.filter((existing) => existing !== item))}
          >
            <Chip>
              {item}
              <X />
            </Chip>
          </button>
        ))}
        {items.length === 0 && <p className="text-sm text-muted-foreground">Nothing yet.</p>}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <Input
          aria-label="Add pantry staples"
          placeholder="Add, e.g. 香油, soy sauce"
          value={input}
          onChange={(event) => setInput(event.target.value)}
        />
        <Button type="submit" variant="outline" disabled={!input.trim()}>
          Add
        </Button>
        <Button type="button" variant="ghost" onClick={reset}>
          Reset
        </Button>
      </form>
    </Card>
  );
}
