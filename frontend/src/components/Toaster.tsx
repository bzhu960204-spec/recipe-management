import { Toaster as SonnerToaster } from 'sonner';
import { useThemeStore } from '@/stores/theme';

/** App-wide toast host, coloured from the active theme tokens. Call `toast` from 'sonner' anywhere. */
export function Toaster() {
  const mode = useThemeStore((state) => state.mode);
  return (
    <SonnerToaster
      theme={mode}
      position="bottom-center"
      // Sits above the mobile bottom nav (h-14).
      offset={72}
      toastOptions={{
        style: {
          background: 'var(--kl-card)',
          color: 'var(--kl-card-foreground)',
          border: '1px solid var(--kl-border)',
          borderRadius: 'var(--kl-radius-card)',
          fontFamily: 'var(--kl-font-sans)',
        },
      }}
    />
  );
}
