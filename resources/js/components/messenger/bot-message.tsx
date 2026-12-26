import { formatText } from '@/components/gc/inline-format';
import { ExternalLink, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { LOCALE, tr } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { BotComponentRow, BotEmbed, ChatMessage } from '@/types/messenger';

/** Результат взаємодії з ботом: приховане повідомлення лише для мене чи «бот думає». */
export type BotResult = {
    ephemeral: ChatMessage | null;
    message_id: number | null;
    pending: boolean;
};

const hex = (color?: number | null) =>
    color != null ? `#${color.toString(16).padStart(6, '0')}` : undefined;

/** Картки бота (embeds): смужка кольору, автор, заголовок, поля, зображення, підвал. */
export function BotEmbeds({ embeds }: { embeds: BotEmbed[] }) {
    return (
        <div className="mt-1.5 grid gap-1.5">
            {embeds.map((embed, index) => (
                <div
                    key={index}
                    className="max-w-[440px] overflow-hidden rounded-lg border-l-4 bg-black/20 px-3 py-2.5"
                    style={{
                        borderLeftColor: hex(embed.color) ?? 'var(--primary)',
                    }}
                >
                    <div className="flex gap-3">
                        <div className="min-w-0 flex-1 space-y-1">
                            {embed.author?.name && (
                                <p className="flex items-center gap-1.5 text-xs font-semibold text-white/80">
                                    {embed.author.icon_url && (
                                        <img
                                            src={embed.author.icon_url}
                                            alt=""
                                            className="size-5 rounded-full"
                                        />
                                    )}
                                    {embed.author.name}
                                </p>
                            )}
                            {embed.title &&
                                (embed.url ? (
                                    <a
                                        href={embed.url}
                                        target="_blank"
                                        rel="noopener noreferrer nofollow"
                                        className="block text-[14px] font-semibold text-sky-400 hover:underline"
                                    >
                                        {embed.title}
                                    </a>
                                ) : (
                                    <p className="text-[14px] font-semibold text-white">
                                        {embed.title}
                                    </p>
                                ))}
                            {embed.description && (
                                <p className="text-[13.5px] leading-snug break-words whitespace-pre-wrap text-white/80">
                                    {formatText(embed.description)}
                                </p>
                            )}
                            {embed.fields && embed.fields.length > 0 && (
                                <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 pt-0.5">
                                    {embed.fields.map((field, i) => (
                                        <div
                                            key={i}
                                            className={cn(
                                                'min-w-0',
                                                field.inline
                                                    ? 'col-span-1'
                                                    : 'col-span-3',
                                            )}
                                        >
                                            <p className="text-xs font-semibold text-white/85">
                                                {field.name}
                                            </p>
                                            <p className="text-[13px] break-words whitespace-pre-wrap text-white/70">
                                                {formatText(field.value)}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>
                        {embed.thumbnail?.url && (
                            <img
                                src={embed.thumbnail.url}
                                alt=""
                                loading="lazy"
                                className="size-16 shrink-0 rounded-md object-cover"
                            />
                        )}
                    </div>
                    {embed.image?.url && (
                        <img
                            src={embed.image.url}
                            alt=""
                            loading="lazy"
                            className="mt-2 max-h-72 w-full rounded-md object-cover"
                        />
                    )}
                    {(embed.footer?.text || embed.timestamp) && (
                        <p className="mt-1.5 text-[11px] text-white/45">
                            {[
                                embed.footer?.text,
                                embed.timestamp
                                    ? new Date(embed.timestamp).toLocaleString(
                                          LOCALE,
                                      )
                                    : null,
                            ]
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                    )}
                </div>
            ))}
        </div>
    );
}

const STYLES: Record<number, string> = {
    1: 'bg-primary text-primary-foreground hover:bg-primary/85',
    2: 'bg-white/10 text-white hover:bg-white/15',
    3: 'bg-emerald-600 text-white hover:bg-emerald-500',
    4: 'bg-red-600 text-white hover:bg-red-500',
    5: 'bg-white/10 text-white hover:bg-white/15',
};

/** Рядки кнопок і списки під повідомленням бота (components). */
export function BotComponents({
    message,
    rows,
    onResult,
}: {
    message: ChatMessage;
    rows: BotComponentRow[];
    onResult?: (result: BotResult) => void;
}) {
    const [busy, setBusy] = useState<string | null>(null);
    const disabled = message.id < 0;

    const press = async (customId: string, values?: string[]) => {
        if (busy || disabled) return;
        setBusy(customId);
        try {
            const result = await api<BotResult>(
                'POST',
                `/messages/components/${message.id}`,
                { custom_id: customId, values: values ?? [] },
            );
            onResult?.(result);
        } catch (error) {
            toast.error(
                error instanceof Error ? error.message : tr('Бот не відповів.'),
            );
        } finally {
            setBusy(null);
        }
    };

    return (
        <div className="mt-1.5 grid gap-1.5">
            {rows.map((row, r) => (
                <div key={r} className="flex flex-wrap gap-1.5">
                    {row.components.map((component, c) =>
                        component.type === 3 ? (
                            <select
                                key={c}
                                aria-label={
                                    component.placeholder ?? tr('Оберіть')
                                }
                                disabled={component.disabled || disabled}
                                defaultValue=""
                                onChange={(event) =>
                                    component.custom_id &&
                                    void press(component.custom_id, [
                                        event.target.value,
                                    ])
                                }
                                className="h-9 max-w-[320px] min-w-48 rounded-lg border border-white/10 bg-black/30 px-2.5 text-sm text-white"
                            >
                                <option value="" disabled>
                                    {component.placeholder ?? tr('Оберіть')}
                                </option>
                                {component.options?.map((option) => (
                                    <option
                                        key={option.value}
                                        value={option.value}
                                    >
                                        {option.label}
                                    </option>
                                ))}
                            </select>
                        ) : component.style === 5 && component.url ? (
                            <a
                                key={c}
                                href={component.url}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                className={cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition',
                                    STYLES[5],
                                )}
                            >
                                {component.emoji?.name && (
                                    <span>{component.emoji.name}</span>
                                )}
                                {component.label}
                                <ExternalLink className="size-3.5 opacity-70" />
                            </a>
                        ) : (
                            <button
                                key={c}
                                type="button"
                                disabled={
                                    component.disabled ||
                                    disabled ||
                                    busy !== null
                                }
                                onClick={() =>
                                    component.custom_id &&
                                    void press(component.custom_id)
                                }
                                className={cn(
                                    'inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-[13px] font-medium transition disabled:opacity-50',
                                    STYLES[component.style ?? 2],
                                )}
                            >
                                {busy === component.custom_id ? (
                                    <Loader2 className="size-3.5 animate-spin" />
                                ) : (
                                    component.emoji?.name && (
                                        <span>{component.emoji.name}</span>
                                    )
                                )}
                                {component.label}
                            </button>
                        ),
                    )}
                </div>
            ))}
        </div>
    );
}

/** Над відповіддю на команду: хто й яку команду викликав. */
export function BotInteractionLine({
    interaction,
}: {
    interaction: NonNullable<ChatMessage['interaction']>;
}) {
    return (
        <p className="mb-0.5 truncate text-[12px] text-white/50">
            {tr('{user} використовує', { user: interaction.user })}{' '}
            <span className="font-medium text-sky-400">
                /{interaction.name}
            </span>
        </p>
    );
}

export function BotThinking({ name }: { name: string }) {
    return (
        <p className="flex items-center gap-1.5 text-[13px] text-white/55 italic">
            <Loader2 className="size-3.5 animate-spin" />
            {tr('{name} думає…', { name })}
        </p>
    );
}
