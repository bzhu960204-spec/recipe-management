import { useRef, useState } from 'react';
import { DatabaseBackup, Download, RotateCcw, Trash2, Upload } from 'lucide-react';
import { confirmAction } from '@/lib/confirm';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, Chip, Skeleton } from '@/components/ui/primitives';
import { ApiError, downloadFile, setToken } from '@/lib/api';
import { useBackups, useCreateBackup, useDeleteBackup, useRestoreBackup, type BackupInfo } from './queries';

const KIND_LABELS: Record<BackupInfo['kind'], string> = {
  AUTO: 'Automatic',
  MANUAL: 'Manual',
  PRE_RESTORE: 'Before restore',
};

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function messageOf(cause: unknown, fallback: string): string {
  return cause instanceof ApiError ? cause.message : fallback;
}

/** Whole-library backup (database + photos). See docs/improvement/designs/backup-restore.md. */
export function BackupSection() {
  const backups = useBackups(true);
  const createBackup = useCreateBackup();
  const deleteBackup = useDeleteBackup();
  const restore = useRestoreBackup();
  const fileInput = useRef<HTMLInputElement>(null);
  const [downloading, setDownloading] = useState<string | null>(null);

  const items = backups.data ?? [];
  const lastAuto = items.find((backup) => backup.kind === 'AUTO');

  async function download(name: string) {
    setDownloading(name);
    try {
      await downloadFile(`/api/admin/backups/${encodeURIComponent(name)}`, `kitchen-ledger-${name}`);
    } catch (cause) {
      toast.error(messageOf(cause, 'Could not download the backup'));
    } finally {
      setDownloading(null);
    }
  }

  function createAndDownload() {
    createBackup.mutate(undefined, {
      onSuccess: (backup) => void download(backup.name),
      onError: (cause) => toast.error(messageOf(cause, 'Could not create a backup')),
    });
  }

  async function runRestore(source: { name: string } | { file: File }, label: string) {
    const ok = await confirmAction({
      title: 'Restore this backup?',
      description: `Everything in the library will be replaced with ${label}. A safety backup of the current data is taken first. You will need to sign in again.`,
      confirmLabel: 'Restore',
      destructive: true,
    });
    if (!ok) return;
    restore.mutate(source, {
      onSuccess: () => {
        // Account ids can change with the data, so start a fresh session.
        setToken(null);
        window.location.assign('/login');
      },
      onError: (cause) => toast.error(messageOf(cause, 'Restore failed')),
    });
  }

  async function remove(backup: BackupInfo) {
    const ok = await confirmAction({
      title: 'Delete this backup?',
      description: `${KIND_LABELS[backup.kind]} backup from ${formatDate(backup.createdAt)}.`,
      confirmLabel: 'Delete',
      destructive: true,
    });
    if (!ok) return;
    deleteBackup.mutate(backup.name, {
      onError: (cause) => toast.error(messageOf(cause, 'Could not delete the backup')),
    });
  }

  const busy = restore.isPending || createBackup.isPending;

  return (
    <Card className="p-5">
      <h2 className="mb-1 text-lg font-semibold">Backup &amp; restore</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        A backup is one .zip with every recipe, account and photo. The server keeps a daily automatic copy
        {lastAuto ? ` (last: ${formatDate(lastAuto.createdAt)})` : ''}; download one now and then to keep a copy off
        this machine.
      </p>

      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={createAndDownload} disabled={busy}>
          <Download />
          {createBackup.isPending ? 'Creating…' : 'Download backup'}
        </Button>
        <Button variant="outline" onClick={() => fileInput.current?.click()} disabled={busy}>
          <Upload />
          {restore.isPending ? 'Restoring…' : 'Restore from file…'}
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void runRestore({ file }, `the contents of ${file.name}`);
          }}
        />
      </div>

      <h3 className="mb-2 mt-5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">On the server</h3>
      {backups.isLoading ? (
        <Skeleton className="h-12 w-full" />
      ) : items.length === 0 ? (
        <p className="text-sm text-muted-foreground">No backups yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {items.map((backup) => (
            <li key={backup.name} className="flex flex-wrap items-center gap-2 py-2">
              <DatabaseBackup className="size-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 text-sm">
                {formatDate(backup.createdAt)}
                <span className="ml-2 text-xs text-muted-foreground">{formatSize(backup.sizeBytes)}</span>
              </span>
              <Chip className="text-[11px]">{KIND_LABELS[backup.kind]}</Chip>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Download this backup"
                onClick={() => void download(backup.name)}
                disabled={downloading === backup.name}
              >
                <Download />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Restore this backup"
                onClick={() =>
                  void runRestore({ name: backup.name }, `the backup from ${formatDate(backup.createdAt)}`)
                }
                disabled={busy}
              >
                <RotateCcw />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Delete backup"
                className="hover:text-destructive"
                onClick={() => void remove(backup)}
                disabled={deleteBackup.isPending}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
