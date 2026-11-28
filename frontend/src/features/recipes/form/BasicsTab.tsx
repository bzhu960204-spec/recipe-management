import { FileJson } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { Card } from '@/components/ui/primitives';
import type { Draft } from '@/lib/recipeDraft';
import type { Difficulty, SourceType } from '@/lib/types';
import { isYouTubeUrl } from '@/lib/youtube';
import { Field } from './parts';

const DIFFICULTIES: Difficulty[] = ['EASY', 'MEDIUM', 'HARD'];
const SOURCE_TYPES: SourceType[] = ['VIDEO', 'WEB', 'BOOK', 'ORIGINAL'];

interface Props {
  draft: Draft;
  patch: (changes: Partial<Draft>) => void;
  categorySuggestions: string[];
  onImportJson: () => void;
}

export function BasicsTab({ draft, patch, categorySuggestions, onImportJson }: Props) {
  return (
    <Card className="space-y-4 p-5">
      <div className="flex justify-end">
        <Button type="button" variant="ghost" size="sm" onClick={onImportJson}>
          <FileJson />
          Import JSON
        </Button>
      </div>
      <Field label="Title" path="title">
        <Input
          value={draft.title}
          onChange={(event) => patch({ title: event.target.value })}
          placeholder="Shoyu Chicken"
          required
        />
      </Field>

      <Field label="Description" path="description" hint="One or two lines about what this dish is.">
        <Textarea rows={2} value={draft.description} onChange={(event) => patch({ description: event.target.value })} />
      </Field>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Serves" path="servings">
          <Input
            type="number"
            min={0}
            step="any"
            value={draft.servingsAmount}
            onChange={(event) => patch({ servingsAmount: event.target.value })}
          />
        </Field>
        <Field label="Serving unit" hint="people, pieces…">
          <Input
            value={draft.servingUnit}
            onChange={(event) => patch({ servingUnit: event.target.value })}
            placeholder="servings"
          />
        </Field>
        <Field label="Difficulty" path="difficulty">
          <Select
            value={draft.difficulty}
            onChange={(event) => patch({ difficulty: event.target.value as Difficulty | '' })}
          >
            <option value="">Not set</option>
            {DIFFICULTIES.map((level) => (
              <option key={level} value={level}>
                {level.charAt(0) + level.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Prep (min)" path="times.prepMinutes">
          <Input
            type="number"
            min={0}
            value={draft.prepMinutes}
            onChange={(event) => patch({ prepMinutes: event.target.value })}
          />
        </Field>
        <Field label="Cook (min)" path="times.cookMinutes">
          <Input
            type="number"
            min={0}
            value={draft.cookMinutes}
            onChange={(event) => patch({ cookMinutes: event.target.value })}
          />
        </Field>
        <Field label="Total (min)" path="times.totalMinutes" hint="Left blank, prep + cook is used.">
          <Input
            type="number"
            min={0}
            value={draft.totalMinutes}
            onChange={(event) => patch({ totalMinutes: event.target.value })}
          />
        </Field>
      </div>

      <Field label="Category" path="category">
        <Input
          list="kl-category-suggestions"
          value={draft.category}
          placeholder="One category, e.g. chicken"
          onChange={(event) => patch({ category: event.target.value })}
        />
        <datalist id="kl-category-suggestions">
          {categorySuggestions.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
      </Field>

      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Source name" path="source.name">
          <Input
            value={draft.sourceName}
            onChange={(event) => patch({ sourceName: event.target.value })}
            placeholder="Kenji López-Alt"
          />
        </Field>
        <Field label="Source URL" path="source.url">
          <Input
            type="url"
            value={draft.sourceUrl}
            onChange={(event) => {
              const url = event.target.value;
              const autoType =
                isYouTubeUrl(url) && draft.sourceType === '' ? { sourceType: 'VIDEO' as SourceType } : {};
              patch({ sourceUrl: url, ...autoType });
            }}
            placeholder="https://…"
          />
        </Field>
        <Field label="Source type" path="source.type">
          <Select
            value={draft.sourceType}
            onChange={(event) => patch({ sourceType: event.target.value as SourceType | '' })}
          >
            <option value="">Not set</option>
            {SOURCE_TYPES.map((type) => (
              <option key={type} value={type}>
                {type.charAt(0) + type.slice(1).toLowerCase()}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <Field label="Image URL" path="imageUrl" hint="An uploaded photo always wins over this link.">
        <Input
          type="url"
          value={draft.imageUrl}
          onChange={(event) => patch({ imageUrl: event.target.value })}
          placeholder="https://…"
        />
      </Field>
    </Card>
  );
}
