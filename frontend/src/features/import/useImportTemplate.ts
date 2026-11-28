import { useState } from 'react';
import { useTemplate, useTemplates } from '../templates/queries';

const TEMPLATE_KEY = 'kl.import.templateId';
const DEFAULT_SLUG = 'recipe-extraction';

/**
 * The template used for importing, remembered on this device. Shared by "Copy prompt" and "Extract",
 * so both always use the same prompt.
 */
export function useImportTemplate() {
  const templates = useTemplates();
  const [chosenId, setChosenId] = useState<number | null>(() => Number(localStorage.getItem(TEMPLATE_KEY)) || null);

  const active = (templates.data ?? []).filter((template) => !template.archived);
  const selectedId =
    active.find((template) => template.id === chosenId)?.id ??
    active.find((template) => template.slug === DEFAULT_SLUG)?.id ??
    active[0]?.id;
  const template = useTemplate(selectedId);

  function choose(id: number) {
    setChosenId(id);
    localStorage.setItem(TEMPLATE_KEY, String(id));
  }

  return { active, selectedId, choose, prompt: template.data?.version.schema ?? null };
}
