import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Card } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/utils';
import { useLlmSetting, useTestLlm, useUpdateLlmSetting, type LlmSettingInput } from './queries';

const DEFAULT_TIMEOUT = 120;

function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof ApiError ? cause.message : fallback;
}

/** Built-in extraction on the Import page: any OpenAI-compatible Chat Completions service (decision L1). */
export function LlmSection() {
  const setting = useLlmSetting(true);
  const update = useUpdateLlmSetting();
  const test = useTestLlm();

  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [timeout, setTimeoutSeconds] = useState(String(DEFAULT_TIMEOUT));
  const [useProxy, setUseProxy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  // Once the admin starts typing, a late-arriving load must not overwrite the form.
  const [dirty, setDirty] = useState(false);

  const data = setting.data;
  useEffect(() => {
    if (!data || dirty) return;
    setBaseUrl(data.baseUrl ?? '');
    setModel(data.model ?? '');
    setTimeoutSeconds(String(data.timeoutSeconds));
    setUseProxy(data.useProxy);
    setApiKey('');
  }, [data, dirty]);

  function edit<T>(set: (value: T) => void, value: T) {
    set(value);
    setDirty(true);
  }

  function payload(clearApiKey = false): LlmSettingInput {
    return {
      baseUrl: baseUrl.trim() || null,
      model: model.trim() || null,
      timeoutSeconds: Number(timeout) || DEFAULT_TIMEOUT,
      useProxy,
      apiKey: apiKey.trim() || null,
      clearApiKey,
    };
  }

  function save(clearApiKey = false) {
    setMessage(null);
    update.mutate(payload(clearApiKey), {
      onSuccess: (saved) => {
        setDirty(false);
        setMessage({
          tone: 'ok',
          text:
            saved.baseUrl && saved.model
              ? 'Saved. The Import page now offers Extract.'
              : 'Saved. Built-in extraction stays off until a base URL and model are set.',
        });
      },
      onError: (cause) => setMessage({ tone: 'error', text: messageOf(cause, 'Could not save the settings') }),
    });
  }

  function runTest() {
    setMessage(null);
    test.mutate(payload(), {
      onSuccess: (result) => setMessage({ tone: result.ok ? 'ok' : 'error', text: result.message }),
      onError: (cause) => setMessage({ tone: 'error', text: messageOf(cause, 'Test failed') }),
    });
  }

  const fromEnv = (on: boolean | undefined) => (on ? 'Set by an environment variable on the server' : undefined);

  return (
    <Card className="p-5">
      <h2 className="mb-1 text-lg font-semibold">LLM</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Lets the Import page turn pasted transcripts into recipes without leaving the app. Any OpenAI-compatible service
        works: OpenAI, DeepSeek, Qwen, Moonshot, or a local Ollama or LM Studio. Pasted text is sent to this service;
        with a local model it never leaves this machine. A key saved here is included in backups.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-medium text-muted-foreground sm:col-span-2">
          Base URL
          <Input
            className="mt-1"
            value={baseUrl}
            onChange={(event) => edit(setBaseUrl, event.target.value)}
            placeholder="https://api.deepseek.com/v1 or http://localhost:11434/v1"
            disabled={data?.baseUrlFromEnvironment}
            title={fromEnv(data?.baseUrlFromEnvironment)}
          />
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          Model
          <Input
            className="mt-1"
            value={model}
            onChange={(event) => edit(setModel, event.target.value)}
            placeholder="deepseek-chat, gpt-4o-mini, qwen2.5:14b"
            disabled={data?.modelFromEnvironment}
            title={fromEnv(data?.modelFromEnvironment)}
          />
        </label>
        <label className="text-xs font-medium text-muted-foreground">
          Timeout (seconds)
          <Input
            className="mt-1"
            type="number"
            min={5}
            max={600}
            value={timeout}
            onChange={(event) => edit(setTimeoutSeconds, event.target.value)}
          />
        </label>
        <div className="text-xs font-medium text-muted-foreground sm:col-span-2">
          <label htmlFor="llm-api-key">API key</label>
          <div className="mt-1 flex gap-2">
            <PasswordInput
              id="llm-api-key"
              autoComplete="off"
              containerClassName="min-w-0 flex-1"
              value={apiKey}
              onChange={(event) => edit(setApiKey, event.target.value)}
              placeholder={
                data?.apiKeyFromEnvironment
                  ? `Set by an environment variable (${data.apiKeyHint ?? ''})`
                  : data?.apiKeySet
                    ? `Saved key ${data.apiKeyHint ?? ''}; leave blank to keep it`
                    : 'Leave blank for a local model'
              }
              disabled={data?.apiKeyFromEnvironment}
            />
            {data?.apiKeySet && !data.apiKeyFromEnvironment && (
              <Button variant="outline" onClick={() => save(true)} disabled={update.isPending}>
                Remove key
              </Button>
            )}
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input
            type="checkbox"
            checked={useProxy}
            onChange={(event) => edit(setUseProxy, event.target.checked)}
            className="size-4 accent-[var(--kl-primary)]"
          />
          Connect through the server proxy below
        </label>
      </div>

      {message && (
        <p className={cn('mt-3 text-sm', message.tone === 'ok' ? 'text-muted-foreground' : 'text-destructive')}>
          {message.text}
        </p>
      )}

      <div className="mt-4 flex gap-2">
        <Button variant="primary" onClick={() => save()} disabled={update.isPending}>
          {update.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button variant="outline" onClick={runTest} disabled={test.isPending || !baseUrl.trim() || !model.trim()}>
          <Sparkles />
          {test.isPending ? 'Testing…' : 'Test connection'}
        </Button>
      </div>
    </Card>
  );
}
