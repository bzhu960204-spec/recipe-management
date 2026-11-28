// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ImportExtractResult, LlmStatus, Subtitles } from '@/lib/types';
import { ImportPage } from './ImportPage';

const { api } = vi.hoisted(() => ({
  api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn(), upload: vi.fn() },
}));
vi.mock('@/lib/api', async (original) => ({ ...(await original<typeof import('@/lib/api')>()), api }));

const { confirmAction } = vi.hoisted(() => ({ confirmAction: vi.fn() }));
vi.mock('@/lib/confirm', () => ({ confirmAction }));

const template = {
  id: 1,
  name: 'Recipe extraction',
  slug: 'recipe-extraction',
  currentVersionNo: 1,
  builtin: true,
  archived: false,
  versionCount: 1,
  updatedAt: '',
};

const result: ImportExtractResult = {
  recipeCount: 1,
  items: [{ index: 0, recipe: { title: 'Tomato and egg', ingredients: [], steps: [] }, warnings: [], duplicates: [] }],
  json: '{\n  "title" : "Tomato and egg"\n}',
  model: 'fake-model',
  elapsedMs: 4200,
};

function serve(llm: LlmStatus, subtitles = false) {
  api.get.mockImplementation((path: string) => {
    if (path === '/api/import/llm') return Promise.resolve(llm);
    if (path === '/api/import/subtitles') return Promise.resolve({ enabled: subtitles });
    if (path === '/api/templates') return Promise.resolve([template]);
    if (path === '/api/templates/1') return Promise.resolve({ ...template, version: { schema: 'PROMPT' } });
    return Promise.resolve([]);
  });
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ImportPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  Object.values(api).forEach((fn) => fn.mockReset());
  confirmAction.mockReset();
});
afterEach(cleanup);

describe('ImportPage with and without a built-in LLM', () => {
  it('stays the copy-the-prompt flow when no LLM is set up', async () => {
    serve({ enabled: false });
    renderPage();

    expect(await screen.findByRole('button', { name: 'Copy prompt' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Extract' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Extract here instead' })).toBeNull();
  });

  it('extracts with the LLM, fills the paste box and shows the preview; the external flow is one click away', async () => {
    serve({ enabled: true, model: 'fake-model' });
    api.post.mockResolvedValue(result);
    renderPage();

    fireEvent.change(await screen.findByLabelText('Source text'), { target: { value: '先炒鸡蛋……' } });
    fireEvent.change(screen.getByLabelText('Source link'), { target: { value: 'https://youtu.be/x' } });
    await waitFor(() =>
      expect((screen.getByRole('button', { name: /Extract/ }) as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Extract$/ }));

    expect(await screen.findByText('Tomato and egg')).toBeTruthy();
    expect((screen.getByLabelText('Recipe JSON') as HTMLTextAreaElement).value).toBe(result.json);
    expect(api.post).toHaveBeenCalledWith(
      '/api/import/extract',
      expect.objectContaining({ templateId: 1, text: '先炒鸡蛋……', sourceUrl: 'https://youtu.be/x' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Use an external LLM' }));
    expect(screen.getByRole('button', { name: 'Copy prompt' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Extract here instead' }));
    expect(screen.getByLabelText('Source text')).toBeTruthy();
  });

  it('cancels a running extraction on the page and on the server', async () => {
    serve({ enabled: true, model: 'fake-model' });
    let signal: AbortSignal | undefined;
    api.post.mockImplementation((path: string, _body: unknown, options?: { signal?: AbortSignal }) => {
      if (path.endsWith('/cancel')) return Promise.resolve(undefined);
      signal = options?.signal;
      return new Promise((_resolve, reject) =>
        options?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
      );
    });
    renderPage();

    fireEvent.change(await screen.findByLabelText('Source text'), { target: { value: 'transcript' } });
    await waitFor(() =>
      expect((screen.getByRole('button', { name: /Extract/ }) as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Extract$/ }));
    expect(await screen.findByText(/Extracting…/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(signal?.aborted).toBe(true);
    const { requestId } = api.post.mock.calls[0][1] as { requestId: string };
    expect(api.post).toHaveBeenCalledWith(`/api/import/extract/${requestId}/cancel`);
    expect(await screen.findByRole('button', { name: /^Extract$/ })).toBeTruthy();
  });

  it('offers to put an unreadable answer into the paste box', async () => {
    serve({ enabled: true, model: 'fake-model' });
    const { ApiError } = await import('@/lib/api');
    api.post.mockRejectedValue(
      new ApiError(422, 'The model’s answer did not contain any JSON.', undefined, { reply: 'Sorry, no recipe here.' }),
    );
    renderPage();

    fireEvent.change(await screen.findByLabelText('Source text'), { target: { value: 'transcript' } });
    await waitFor(() =>
      expect((screen.getByRole('button', { name: /Extract/ }) as HTMLButtonElement).disabled).toBe(false),
    );
    fireEvent.click(screen.getByRole('button', { name: /^Extract$/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Put the answer in the paste box' }));

    expect((screen.getByLabelText('Recipe JSON') as HTMLTextAreaElement).value).toBe('Sorry, no recipe here.');
  });
});

describe('ImportPage getting YouTube subtitles', () => {
  const subtitles: Subtitles = {
    videoId: 'dQw4w9WgXcQ',
    text: 'Video title: 番茄炒蛋\n\n[0:35] 鸡蛋打散。\n[2:15] 番茄炒软。\n',
    language: 'zh-orig',
    languageLabel: 'Chinese',
    auto: true,
    title: '番茄炒蛋',
    channel: null,
    lineCount: 2,
  };

  it('offers Get subtitles only for a YouTube link once yt-dlp is set up, and fills the source box', async () => {
    serve({ enabled: true, model: 'fake-model' }, true);
    api.post.mockResolvedValue(subtitles);
    renderPage();

    const link = await screen.findByLabelText('Source link');
    fireEvent.change(link, { target: { value: 'https://example.com/recipe' } });
    expect(screen.queryByRole('button', { name: 'Get subtitles' })).toBeNull();

    fireEvent.change(link, { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Get subtitles' }));

    await waitFor(() =>
      expect((screen.getByLabelText('Source text') as HTMLTextAreaElement).value).toBe(subtitles.text),
    );
    expect(api.post).toHaveBeenCalledWith(
      '/api/import/subtitles',
      expect.objectContaining({ url: 'https://youtu.be/dQw4w9WgXcQ' }),
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
    expect(screen.getByText(/Chinese \(automatic captions\) · 2 lines/)).toBeTruthy();
    expect(screen.getByText(/check the ingredient names/)).toBeTruthy();
    expect(confirmAction).not.toHaveBeenCalled();
  });

  it('asks before replacing text already in the box, and hides the button without yt-dlp', async () => {
    serve({ enabled: true, model: 'fake-model' }, true);
    confirmAction.mockResolvedValue(false);
    renderPage();

    fireEvent.change(await screen.findByLabelText('Source text'), { target: { value: 'my own notes' } });
    fireEvent.change(screen.getByLabelText('Source link'), { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } });
    fireEvent.click(await screen.findByRole('button', { name: 'Get subtitles' }));

    await waitFor(() => expect(confirmAction).toHaveBeenCalled());
    expect(api.post).not.toHaveBeenCalled();
    expect((screen.getByLabelText('Source text') as HTMLTextAreaElement).value).toBe('my own notes');

    cleanup();
    serve({ enabled: true, model: 'fake-model' }, false);
    renderPage();
    fireEvent.change(await screen.findByLabelText('Source link'), {
      target: { value: 'https://youtu.be/dQw4w9WgXcQ' },
    });
    await screen.findByRole('button', { name: /^Extract$/ });
    expect(screen.queryByRole('button', { name: 'Get subtitles' })).toBeNull();
  });
});
