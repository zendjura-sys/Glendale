import { formatText } from '@/components/gc/inline-format';
import { Copy, Link2 } from 'lucide-react';
import { toast } from 'sonner';
import { tr } from '@/lib/i18n';
import { kyivDateTime } from '@/components/families/ui';

export type FamilyWelcome = {
    invite: string;
    announcement: string;
    expires_at: string;
};

const copy = (text: string, done: string) =>
    navigator.clipboard
        .writeText(text)
        .then(() => toast(done))
        .catch(() => toast(tr('Не вдалося скопіювати')));

/** Крок 3 вітального шляху: посилання-запрошення й готовий текст оголошення про набір. */
export function FamilyWelcomeCard({ data }: { data: FamilyWelcome }) {
    return (
        <div className="space-y-3 p-4">
            <p className="text-sm text-[var(--gc-text-2)]">
                {tr(
                    'Сім’я готова. Надішліть посилання гравцям — вони вступлять за нікнеймом і static ID, без анкет.',
                )}
            </p>
            <div className="flex flex-wrap items-center gap-2">
                <code className="gc-solid-2 min-w-0 flex-1 truncate rounded-xl px-3 py-2 font-mono text-sm text-white">
                    {data.invite}
                </code>
                <button
                    type="button"
                    onClick={() =>
                        copy(data.invite, tr('Посилання скопійовано'))
                    }
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground"
                >
                    <Link2 className="size-4" /> {tr('Копіювати')}
                </button>
            </div>
            <div className="text-xs text-[var(--gc-text-2)]">
                {tr('Діє до')} {kyivDateTime(data.expires_at)}
            </div>
            <div>
                <div className="mb-1.5 text-xs font-medium text-white/60">
                    {tr('Текст оголошення')}
                </div>
                <pre className="gc-solid-2 rounded-xl p-3 text-sm whitespace-pre-wrap text-white/85">
                    {formatText(data.announcement)}
                </pre>
                <button
                    type="button"
                    onClick={() =>
                        copy(data.announcement, tr('Оголошення скопійовано'))
                    }
                    className="mt-2 inline-flex items-center gap-1.5 text-sm text-[var(--gc-accent)] hover:underline"
                >
                    <Copy className="size-4" /> {tr('Копіювати оголошення')}
                </button>
            </div>
        </div>
    );
}
