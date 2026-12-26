/** Shared Lucide components only pass optional class strings. */
export function cn(...classes: (string | undefined)[]) {
    return classes.filter(Boolean).join(' ');
}
