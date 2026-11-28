import { useRef, useState } from 'react';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { ChefHat } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { Card } from '@/components/ui/primitives';
import { ApiError } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';

export function LoginPage() {
  useDocumentTitle('Sign in');
  const navigate = useNavigate();
  const location = useLocation();
  const { login, status } = useAuthStore();

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<HTMLInputElement>(null);

  if (status === 'authenticated') return <Navigate to="/recipes" replace />;

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(username, password);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(from ?? '/recipes', { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Could not sign in');
      // Most failures are a mistyped password: put the cursor back there, text selected for retyping.
      passwordRef.current?.focus();
      passwordRef.current?.select();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-[100dvh] place-items-center px-4">
      <Card className="w-full max-w-sm p-8">
        <div className="mb-6 flex items-center gap-2">
          <span className="grid size-9 place-items-center rounded-[var(--radius-control)] bg-primary text-primary-foreground">
            <ChefHat className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-semibold leading-tight">Kitchen Ledger</h1>
            <p className="text-xs text-muted-foreground">Sign in to your recipe library</p>
          </div>
        </div>

        <form onSubmit={onSubmit} className="space-y-3">
          <Input
            autoFocus
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            aria-label="Username"
            placeholder="Username"
            value={username}
            onChange={(event) => {
              setUsername(event.target.value);
              setError(null);
            }}
          />
          <PasswordInput
            ref={passwordRef}
            autoComplete="current-password"
            aria-label="Password"
            aria-invalid={error !== null}
            placeholder="Password"
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setError(null);
            }}
          />

          {error && (
            <p className="text-sm text-destructive" role="alert">
              {error}
            </p>
          )}

          <Button type="submit" variant="primary" className="w-full" disabled={busy || !username || !password}>
            {busy ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        <p className="mt-6 text-xs text-muted-foreground">
          Accounts are created by an administrator. There is no public sign-up.
        </p>
      </Card>
    </div>
  );
}
