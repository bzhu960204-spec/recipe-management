import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ApiError } from '@/lib/api';
import { commitSummary, toCommitItems, type ImportChoice } from '@/lib/importPlan';
import type { ImportPreview, RecipeUpsert } from '@/lib/types';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { useImportCommit, useImportPreview, useImportPreviewFile } from '../recipes/queries';
import { PasteCard } from './PasteCard';
import { PreviewList, type EditingState } from './PreviewList';
import { PromptCard } from './PromptCard';

/** The templates page hands over an example JSON; the list page's drop dialog hands over a finished preview. */
interface ImportRouteState {
  json?: string;
  preview?: ImportPreview;
}

export function ImportPage() {
  useDocumentTitle('Import');
  const navigate = useNavigate();
  const location = useLocation();
  const routeState = location.state as ImportRouteState | null;

  const [text, setText] = useState(() => routeState?.json ?? '');
  const [preview, setPreview] = useState<ImportPreview | null>(() => routeState?.preview ?? null);
  const [choices, setChoices] = useState<Map<number, ImportChoice>>(() => new Map());
  const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
  const [editing, setEditing] = useState<EditingState | null>(null);
  const [error, setError] = useState<string | null>(null);

  const previewJson = useImportPreview();
  const previewFile = useImportPreviewFile();
  const commit = useImportCommit();

  function handleError(cause: unknown) {
    setPreview(null);
    setError(cause instanceof ApiError ? cause.message : 'Something went wrong');
  }

  function showPreview(next: ImportPreview) {
    setPreview(next);
    setChoices(new Map());
    setExpanded(new Set());
    setEditing(null);
  }

  /** Corrections happen here, before anything is written: preview → fix → commit. */
  function applyEdit(index: number, recipe: RecipeUpsert) {
    setPreview((current) =>
      current === null
        ? current
        : {
            ...current,
            items: current.items.map((item) => (item.index === index ? { ...item, recipe, warnings: [] } : item)),
          },
    );
    setEditing(null);
  }

  function toggleExpanded(index: number) {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  function runCommit() {
    if (!preview) return;
    commit.mutate(toCommitItems(preview.items, choices), {
      onSuccess: (result) => {
        toast.success(commitSummary(result));
        const ids = [...result.created, ...result.replaced].map((recipe) => recipe.id);
        if (ids.length === 1) navigate(`/recipes/${ids[0]}`);
        else if (ids.length > 1) navigate(`/recipes?new=${ids.join(',')}`);
      },
      onError: (cause) => toast.error(cause instanceof ApiError ? cause.message : 'Import failed.'),
    });
  }

  return (
    <div className="h-full overflow-y-auto scrollbar-thin">
      <div className="mx-auto max-w-3xl px-5 py-8">
        <h1 className="text-2xl font-bold">Import recipes</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Copy the prompt, run it with a transcript in your LLM, then paste the answer back here. Nothing is saved until
          you review the preview.
        </p>

        <div className="mt-6 space-y-4">
          <PromptCard />
          <PasteCard
            text={text}
            onTextChange={setText}
            busy={previewJson.isPending || previewFile.isPending}
            error={error}
            onError={setError}
            onPreview={(payload) => previewJson.mutate(payload, { onSuccess: showPreview, onError: handleError })}
            onFile={(file) => previewFile.mutate(file, { onSuccess: showPreview, onError: handleError })}
          />
        </div>

        {preview && (
          <PreviewList
            preview={preview}
            choices={choices}
            onChoices={setChoices}
            expanded={expanded}
            onToggleExpanded={toggleExpanded}
            editing={editing}
            onEditing={setEditing}
            onApply={applyEdit}
            saving={commit.isPending}
            onSave={runCommit}
          />
        )}
      </div>
    </div>
  );
}
