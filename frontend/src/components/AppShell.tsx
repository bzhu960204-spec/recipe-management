import { Suspense } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import {
  BookOpen,
  CalendarDays,
  ChartColumn,
  ChefHat,
  Download,
  FileCode2,
  Settings,
  ShoppingCart,
} from 'lucide-react';
import { PageFallback } from '@/components/PageFallback';
import { cn } from '@/lib/utils';
import { ThemeMenu } from '@/components/ThemeMenu';
import { useShoppingCount } from '@/features/shopping/queries';

/**
 * The nav rail is the extension socket: shipping meal planning or a shopping list later
 * means adding an entry here and a route, with no change to any existing screen.
 */
const NAV_ITEMS = [
  { to: '/recipes', label: 'Recipes', icon: BookOpen },
  { to: '/import', label: 'Import', icon: Download },
  { to: '/templates', label: 'Templates', icon: FileCode2 },
  { to: '/plan', label: 'Plan', icon: CalendarDays },
  { to: '/stats', label: 'Stats', icon: ChartColumn },
  { to: '/shopping', label: 'Shopping', icon: ShoppingCart },
];

export function AppShell() {
  const items = NAV_ITEMS;
  const shoppingCount = useShoppingCount();
  const badgeFor = (to: string) => (to === '/shopping' && shoppingCount > 0 ? shoppingCount : undefined);

  return (
    <div className="flex h-[100dvh] overflow-hidden bg-background">
      <nav className="hidden w-[76px] shrink-0 flex-col items-center gap-1 border-r border-border bg-card py-4 md:flex">
        <span className="mb-4 grid size-10 place-items-center rounded-[var(--radius-control)] bg-primary text-primary-foreground">
          <ChefHat className="size-5" />
        </span>

        {items.map((item) => (
          <RailLink key={item.to} to={item.to} label={item.label} icon={item.icon} badge={badgeFor(item.to)} />
        ))}

        <div className="mt-auto flex flex-col items-center gap-1">
          <ThemeMenu />
          <RailLink to="/settings" label="Settings" icon={Settings} />
        </div>
      </nav>

      <main className="min-w-0 flex-1 overflow-hidden pb-14 md:pb-0">
        {/* Pages load on first visit; the navigation stays put meanwhile. */}
        <Suspense fallback={<PageFallback />}>
          <Outlet />
        </Suspense>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex h-14 items-stretch border-t border-border bg-card md:hidden">
        {[...items, { to: '/settings', label: 'Settings', icon: Settings }].map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            className={({ isActive }) =>
              cn(
                'flex flex-1 flex-col items-center justify-center gap-0.5 text-[11px]',
                isActive ? 'text-foreground' : 'text-muted-foreground',
              )
            }
          >
            <span className="relative">
              <item.icon className="size-5" />
              <Badge count={badgeFor(item.to)} />
            </span>
            {item.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function RailLink({
  to,
  label,
  icon: Icon,
  badge,
}: {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: number;
}) {
  return (
    <NavLink
      to={to}
      title={label}
      className={({ isActive }) =>
        cn(
          'flex w-16 flex-col items-center gap-1 rounded-[var(--radius-control)] px-1 py-2 text-[11px] transition-colors',
          isActive ? 'bg-accent text-accent-foreground' : 'text-muted-foreground hover:bg-muted hover:text-foreground',
        )
      }
    >
      <span className="relative">
        <Icon className="size-5" />
        <Badge count={badge} />
      </span>
      {label}
    </NavLink>
  );
}

/** Small count on a nav icon, e.g. how many shopping lines are still to buy. */
function Badge({ count }: { count?: number }) {
  if (!count) return null;
  return (
    <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-primary px-1 text-center text-[10px] font-semibold leading-4 text-primary-foreground">
      {count > 99 ? '99+' : count}
    </span>
  );
}
