import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Role, User } from '@/lib/types';

export interface CreateUserInput {
  username: string;
  password: string;
  email?: string | null;
  displayName?: string | null;
  role: Role;
}

export function useUsers(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'users'],
    queryFn: () => api.get<User[]>('/api/admin/users'),
    enabled,
  });
}

export function useCreateUser() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CreateUserInput) => api.post<User>('/api/admin/users', input),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

export function useSetUserEnabled() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, enabled }: { id: number; enabled: boolean }) =>
      api.post<User>(`/api/admin/users/${id}/${enabled ? 'enable' : 'disable'}`),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });
}

export function useResetUserPassword() {
  return useMutation({
    mutationFn: ({ id, newPassword }: { id: number; newPassword: string }) =>
      api.post<void>(`/api/admin/users/${id}/password`, { newPassword }),
  });
}

export interface ProxySetting {
  host: string | null;
  port: number | null;
}

export interface ProxyTestResult {
  ok: boolean;
  message: string;
}

export function useProxySetting(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'proxy'],
    queryFn: () => api.get<ProxySetting>('/api/admin/settings/proxy'),
    enabled,
  });
}

export function useUpdateProxySetting() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: ProxySetting) => api.put<ProxySetting>('/api/admin/settings/proxy', input),
    onSuccess: (data) => client.setQueryData(['admin', 'proxy'], data),
  });
}

export function useTestProxy() {
  return useMutation({
    mutationFn: (input: ProxySetting) => api.post<ProxyTestResult>('/api/admin/settings/proxy/test', input),
  });
}

/** The key itself never comes back: only whether one is saved and its last four characters. */
export interface LlmSetting {
  baseUrl: string | null;
  model: string | null;
  timeoutSeconds: number;
  useProxy: boolean;
  apiKeySet: boolean;
  apiKeyHint: string | null;
  baseUrlFromEnvironment: boolean;
  apiKeyFromEnvironment: boolean;
  modelFromEnvironment: boolean;
}

/** `apiKey` blank keeps the saved key; `clearApiKey` removes it. */
export interface LlmSettingInput {
  baseUrl: string | null;
  model: string | null;
  timeoutSeconds: number;
  useProxy: boolean;
  apiKey: string | null;
  clearApiKey: boolean;
}

export function useLlmSetting(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'llm'],
    queryFn: () => api.get<LlmSetting>('/api/admin/settings/llm'),
    enabled,
  });
}

export function useUpdateLlmSetting() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: LlmSettingInput) => api.put<LlmSetting>('/api/admin/settings/llm', input),
    onSuccess: (data) => {
      client.setQueryData(['admin', 'llm'], data);
      // The Import page decides between "Extract" and "Copy prompt" from this.
      void client.invalidateQueries({ queryKey: ['llm-status'] });
    },
  });
}

export function useTestLlm() {
  return useMutation({
    mutationFn: (input: LlmSettingInput) => api.post<ProxyTestResult>('/api/admin/settings/llm/test', input),
  });
}

/** Settings → Subtitles: where yt-dlp is. `pathFromEnvironment` means KL_YTDLP_PATH decides. */
export interface SubtitleSetting {
  ytdlpPath: string | null;
  pathFromEnvironment: boolean;
  useProxy: boolean;
  languages: string[];
}

export interface SubtitleSettingInput {
  ytdlpPath: string | null;
  useProxy: boolean;
  /** Comma-separated, e.g. "zh-Hans, zh, en"; blank means the default. */
  languages: string;
}

export function useSubtitleSetting(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'subtitles'],
    queryFn: () => api.get<SubtitleSetting>('/api/admin/settings/subtitles'),
    enabled,
  });
}

export function useUpdateSubtitleSetting() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: SubtitleSettingInput) => api.put<SubtitleSetting>('/api/admin/settings/subtitles', input),
    onSuccess: (data) => {
      client.setQueryData(['admin', 'subtitles'], data);
      // The Import page shows "Get subtitles" from this.
      void client.invalidateQueries({ queryKey: ['subtitle-status'] });
    },
  });
}

export function useTestYtDlp() {
  return useMutation({
    mutationFn: (input: SubtitleSettingInput) => api.post<ProxyTestResult>('/api/admin/settings/subtitles/test', input),
  });
}

export function useUpdateYtDlp() {
  return useMutation({
    mutationFn: () => api.post<ProxyTestResult>('/api/admin/settings/subtitles/update'),
  });
}

export type BackupKind = 'AUTO' | 'MANUAL' | 'PRE_RESTORE';

export interface BackupInfo {
  name: string;
  kind: BackupKind;
  sizeBytes: number;
  createdAt: string;
}

export function useBackups(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'backups'],
    queryFn: () => api.get<BackupInfo[]>('/api/admin/backups'),
    enabled,
  });
}

export function useCreateBackup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => api.post<BackupInfo>('/api/admin/backups'),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['admin', 'backups'] }),
  });
}

export function useDeleteBackup() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (name: string) => api.delete<void>(`/api/admin/backups/${encodeURIComponent(name)}`),
    onSuccess: () => void client.invalidateQueries({ queryKey: ['admin', 'backups'] }),
  });
}

/** Restores either a backup already on the server (by name) or an uploaded .zip. */
export function useRestoreBackup() {
  return useMutation({
    mutationFn: (source: { name: string } | { file: File }) =>
      'file' in source
        ? api.upload<void>('/api/admin/backups/restore', source.file)
        : api.post<void>(`/api/admin/backups/${encodeURIComponent(source.name)}/restore`),
  });
}
