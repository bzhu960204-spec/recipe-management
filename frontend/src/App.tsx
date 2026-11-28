import { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from '@/components/AppShell';
import { PageFallback } from '@/components/PageFallback';
import { LoginPage } from '@/features/auth/LoginPage';
import { RequireAuth } from '@/features/auth/RequireAuth';
import { RecipesPage } from '@/features/recipes/RecipesPage';
import { useAuthStore } from '@/stores/auth';

// The recipe list is the landing page and stays in the main bundle; every other page loads on first visit.
const CookModePage = lazy(() => import('@/features/cook/CookModePage').then((m) => ({ default: m.CookModePage })));
const WidthMatrixPage = lazy(() =>
  import('@/features/dev/WidthMatrixPage').then((m) => ({ default: m.WidthMatrixPage })),
);
const ImportPage = lazy(() => import('@/features/import/ImportPage').then((m) => ({ default: m.ImportPage })));
const PlanPage = lazy(() => import('@/features/plan/PlanPage').then((m) => ({ default: m.PlanPage })));
const RecipeEditorPage = lazy(() =>
  import('@/features/recipes/RecipeEditorPage').then((m) => ({ default: m.RecipeEditorPage })),
);
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const ShoppingPage = lazy(() => import('@/features/shopping/ShoppingPage').then((m) => ({ default: m.ShoppingPage })));
const StatsPage = lazy(() => import('@/features/stats/StatsPage').then((m) => ({ default: m.StatsPage })));
const TemplatesPage = lazy(() =>
  import('@/features/templates/TemplatesPage').then((m) => ({ default: m.TemplatesPage })),
);

export default function App() {
  const refresh = useAuthStore((state) => state.refresh);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <BrowserRouter>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        {/* Full screen, so it sits outside the app shell and its bottom navigation. */}
        <Route
          path="/recipes/:id/cook"
          element={
            <RequireAuth>
              <Suspense fallback={<PageFallback />}>
                <CookModePage />
              </Suspense>
            </RequireAuth>
          }
        />
        {import.meta.env.DEV && (
          <Route
            path="/dev/widths"
            element={
              <RequireAuth>
                <Suspense fallback={<PageFallback />}>
                  <WidthMatrixPage />
                </Suspense>
              </RequireAuth>
            }
          />
        )}
        <Route
          element={
            <RequireAuth>
              <AppShell />
            </RequireAuth>
          }
        >
          {/* No dashboard yet: with only recipes to show there would be nothing to aggregate. */}
          <Route path="/" element={<Navigate to="/recipes" replace />} />
          <Route path="/recipes" element={<RecipesPage />} />
          <Route path="/recipes/new" element={<RecipeEditorPage />} />
          <Route path="/recipes/:id" element={<RecipesPage />} />
          <Route path="/recipes/:id/edit" element={<RecipeEditorPage />} />
          <Route path="/import" element={<ImportPage />} />
          <Route path="/templates" element={<TemplatesPage />} />
          <Route path="/plan" element={<PlanPage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/shopping" element={<ShoppingPage />} />
          <Route path="/settings" element={<SettingsPage />} />
        </Route>
        <Route path="*" element={<Navigate to="/recipes" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
