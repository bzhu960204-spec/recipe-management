import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { ArrowLeft, Bell, Check, ListChecks, MoreHorizontal, RotateCcw, Type, Zap, ZapOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Chip } from '@/components/ui/primitives';
import { formatServings } from '@/lib/quantity';
import { cn } from '@/lib/utils';
import { FONT_SCALES } from './fontScales';

interface Props {
  title: string;
  stepNumber: number;
  stepCount: number;
  servings: number | null;
  wake: { supported: boolean; held: boolean };
  fontScale: number;
  showIngredients: boolean;
  canEnableNotifications: boolean;
  onExit: () => void;
  onToggleIngredients: () => void;
  onFontScale: (scale: number) => void;
  onEnableNotifications: () => void;
  onRestart: () => void;
}

export function CookHeader({
  title,
  stepNumber,
  stepCount,
  servings,
  wake,
  fontScale,
  showIngredients,
  canEnableNotifications,
  onExit,
  onToggleIngredients,
  onFontScale,
  onEnableNotifications,
  onRestart,
}: Props) {
  const itemClass =
    'flex cursor-pointer items-center gap-2 rounded-[var(--radius-control)] px-2 py-2 text-sm outline-none hover:bg-muted focus:bg-muted';

  return (
    <header className="flex items-center gap-2 border-b border-border px-3 py-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      <Button variant="ghost" size="icon" aria-label="Exit cook mode" onClick={onExit}>
        <ArrowLeft />
      </Button>

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold">{title}</h1>
        <p className="text-xs text-muted-foreground">
          Step {stepNumber} of {stepCount}
          {servings ? ` · serves ${formatServings(servings)}` : ''}
        </p>
      </div>

      <Chip
        className="hidden sm:inline-flex"
        title={wake.supported ? 'The screen stays on while cooking' : 'This browser cannot keep the screen on'}
      >
        {wake.held ? <Zap /> : <ZapOff />}
        {wake.held ? 'Awake' : wake.supported ? 'Idle' : 'Unsupported'}
      </Chip>

      <Button
        variant={showIngredients ? 'primary' : 'outline'}
        size="sm"
        onClick={onToggleIngredients}
        aria-pressed={showIngredients}
        aria-label="Ingredients"
      >
        <ListChecks />
        <span className="hidden sm:inline">Ingredients</span>
      </Button>

      <DropdownMenu.Root>
        <DropdownMenu.Trigger asChild>
          <Button variant="ghost" size="icon" aria-label="More options">
            <MoreHorizontal />
          </Button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="end"
            sideOffset={6}
            className="z-[70] w-56 rounded-[var(--radius-card)] border border-border bg-card p-1.5 shadow-lg"
          >
            <DropdownMenu.Label className="flex items-center gap-2 px-2 py-1.5 text-xs font-medium text-muted-foreground">
              <Type className="size-3.5" />
              Text size
            </DropdownMenu.Label>
            {FONT_SCALES.map((scale) => (
              <DropdownMenu.Item key={scale.value} className={itemClass} onSelect={() => onFontScale(scale.value)}>
                <Check className={cn('size-4', fontScale === scale.value ? 'opacity-100' : 'opacity-0')} />
                {scale.label}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="my-1.5 h-px bg-border" />
            {canEnableNotifications && (
              <DropdownMenu.Item className={itemClass} onSelect={onEnableNotifications}>
                <Bell className="size-4" />
                Alert me in the background
              </DropdownMenu.Item>
            )}
            <DropdownMenu.Item className={itemClass} onSelect={onRestart}>
              <RotateCcw className="size-4" />
              Start over
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </header>
  );
}
