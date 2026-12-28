import { cn } from '@/lib/utils';

export const btn =
    'inline-flex h-10 items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition disabled:opacity-40';

export const primary = cn(
    btn,
    'bg-primary text-primary-foreground hover:opacity-90',
);

export const secondary = cn(btn, 'gc-solid-2 text-white/85 hover:bg-white/10');
