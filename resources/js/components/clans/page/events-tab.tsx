import { ZoneNote } from '@/components/events/zone-note';
import { thumb } from '@/lib/thumb';
import { formatText } from '@/components/gc/inline-format';

import { LiveBracket } from '@/components/clans/live-bracket';
import type { BracketData } from '@/components/clans/live-bracket';

import { router, useForm } from '@inertiajs/react';
import { CalendarDays, Check, Download, Trash2 } from 'lucide-react';

import { cn } from '@/lib/utils';

import { eventTime, zoned } from '@/lib/event-time';

import { tr } from '@/lib/i18n';

import {
    Card,
    area,
    btn,
    ghost,
    input,
    post,
} from '@/components/clans/page/shared';
import type { Props } from '@/components/clans/page/shared';

export function EventsTab({
    base,
    events,
    canManage,
    bracket,
}: {
    base: string;
    events: Props['events'];
    canManage: boolean;
    bracket: boolean;
}) {
    const form = useForm({
        title: '',
        description: '',
        starts_at: '',
        weekly: false,
        cover: null as File | null,
    });

    return (
        <>
            {events.length === 0 && (
                <p className="text-center text-sm text-white/45">
                    {tr('Найближчих заходів немає.')}
                </p>
            )}
            {events.map((e) => (
                <article
                    key={e.id}
                    className="gc-solid flex flex-wrap items-center gap-3 rounded-2xl p-4"
                >
                    {e.cover_url && (
                        <img
                            loading="lazy"
                            decoding="async"
                            src={thumb(e.cover_url, 640)}
                            alt=""
                            className="aspect-[3/1] w-full rounded-2xl object-cover"
                        />
                    )}
                    <div className="min-w-0 flex-1">
                        <p className="text-xs text-sky-400">
                            {eventTime(e.starts_at)}
                        </p>
                        <h3 className="font-semibold text-white">{e.title}</h3>
                        {e.description && (
                            <p className="text-sm text-white/60">
                                {formatText(e.description)}
                            </p>
                        )}
                        <p className="mt-1 text-xs text-white/45">
                            {tr('Іде:')} {e.going_count}
                            {e.repeat === 'weekly' ? ` · ${tr('Щотижня')}` : ''}
                        </p>
                        {bracket &&
                            e.bracket &&
                            e.bracket.teams?.some((t) => t.trim() !== '') && (
                                <LiveBracket
                                    url={`${base}/events/${e.id}/bracket`}
                                    initial={e.bracket as BracketData}
                                    startsAt={e.starts_at}
                                />
                            )}
                        {canManage && bracket && (
                            <BracketForm base={base} event={e} />
                        )}
                    </div>
                    <button
                        type="button"
                        onClick={() => post(`${base}/events/${e.id}/rsvp`)}
                        className={e.going ? btn : ghost}
                    >
                        {e.going ? (
                            <>
                                <Check className="size-4" /> {tr('Іду')}
                            </>
                        ) : (
                            tr('Піду')
                        )}
                    </button>
                    <a
                        href={e.ics_url}
                        className={ghost}
                        title={tr('Додати в календар телефона')}
                    >
                        <Download className="size-4" />
                        <span className="sr-only">{tr('У календар')}</span>
                    </a>
                    {canManage && (
                        <button
                            type="button"
                            onClick={() =>
                                confirm(tr('Видалити захід?')) &&
                                router.delete(`${base}/events/${e.id}`, {
                                    preserveScroll: true,
                                })
                            }
                            className="text-white/40 hover:text-red-400"
                            aria-label={tr('Видалити')}
                        >
                            <Trash2 className="size-4" />
                        </button>
                    )}
                </article>
            ))}
            {canManage && (
                <Card title={tr('Новий захід')} icon={CalendarDays}>
                    <form
                        onSubmit={(e) => {
                            e.preventDefault();
                            form.transform((data) => ({
                                ...data,
                                starts_at: zoned(data.starts_at),
                            }));
                            form.post(`${base}/events`, {
                                preserveScroll: true,
                                onSuccess: () => form.reset(),
                            });
                        }}
                        className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_220px]"
                    >
                        <input
                            value={form.data.title}
                            maxLength={120}
                            onChange={(e) =>
                                form.setData('title', e.target.value)
                            }
                            placeholder={tr('Рейд, турнір, збір…')}
                            className={input}
                        />
                        <input
                            aria-label={tr('Дата й час')}
                            type="datetime-local"
                            value={form.data.starts_at}
                            onChange={(e) =>
                                form.setData('starts_at', e.target.value)
                            }
                            className={input}
                        />
                        <textarea
                            value={form.data.description}
                            rows={2}
                            maxLength={1000}
                            onChange={(e) =>
                                form.setData('description', e.target.value)
                            }
                            placeholder={tr('Деталі (необов’язково)')}
                            className={cn(area, 'sm:col-span-2')}
                        />
                        <ZoneNote at={form.data.starts_at} />
                        {form.errors.starts_at && (
                            <p className="text-xs text-red-400 sm:col-span-2">
                                {form.errors.starts_at}
                            </p>
                        )}
                        <label className="flex flex-col gap-1 text-xs text-white/50 sm:col-span-2">
                            {tr('Обкладинка (необов’язково)')}
                            <input
                                type="file"
                                accept="image/*"
                                onChange={(e) =>
                                    form.setData(
                                        'cover',
                                        e.target.files?.[0] ?? null,
                                    )
                                }
                                className={cn(
                                    input,
                                    'h-auto py-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--gc-l3)] file:px-3 file:py-1.5 file:text-sm file:text-[var(--gc-text)]',
                                )}
                            />
                            {form.errors.cover && (
                                <span className="text-red-400">
                                    {form.errors.cover}
                                </span>
                            )}
                        </label>
                        <label className="flex items-center gap-2 text-sm text-white/70 sm:col-span-2">
                            <input
                                type="checkbox"
                                checked={form.data.weekly}
                                onChange={(e) =>
                                    form.setData('weekly', e.target.checked)
                                }
                            />
                            {tr('Щотижня')}
                        </label>
                        <button
                            type="submit"
                            disabled={form.processing}
                            className={cn(btn, 'sm:col-span-2')}
                        >
                            {tr('Створити захід')}
                        </button>
                    </form>
                </Card>
            )}
        </>
    );
}

function BracketForm({
    base,
    event,
}: {
    base: string;
    event: Props['events'][number];
}) {
    const form = useForm({
        teams: event.bracket?.teams ?? ['', '', '', ''],
        semi: event.bracket?.semi ?? [
            [null, null],
            [null, null],
        ],
        final: event.bracket?.final ?? [null, null],
    });
    const field =
        'input-glass h-9 w-full rounded-lg px-2 text-xs text-white placeholder:text-white/30 focus:outline-none';

    return (
        <form
            className="mt-3 grid gap-2"
            onSubmit={(e) => {
                e.preventDefault();
                form.post(`${base}/events/${event.id}/bracket`, {
                    preserveScroll: true,
                });
            }}
        >
            <p className="text-xs text-white/45">{tr('Сітка на 4')}</p>
            <div className="grid grid-cols-2 gap-2">
                {form.data.teams.map((name, index) => (
                    <input
                        key={index}
                        value={name}
                        onChange={(e) => {
                            const teams = [...form.data.teams];
                            teams[index] = e.target.value;
                            form.setData('teams', teams);
                        }}
                        placeholder={tr('Команда {n}', { n: index + 1 })}
                        className={field}
                    />
                ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
                {form.data.semi.map((pair, index) => (
                    <div key={index} className="flex gap-1">
                        {pair.map((score, side) => (
                            <input
                                key={side}
                                type="number"
                                min={0}
                                max={99}
                                value={score ?? ''}
                                onChange={(e) => {
                                    const semi = form.data.semi.map((row) => [
                                        ...row,
                                    ]) as [number | null, number | null][];
                                    semi[index][side] =
                                        e.target.value === ''
                                            ? null
                                            : Number(e.target.value);
                                    form.setData('semi', semi);
                                }}
                                placeholder={
                                    index === 0
                                        ? tr('Півфінал')
                                        : tr('Півфінал')
                                }
                                className={field}
                            />
                        ))}
                    </div>
                ))}
            </div>
            <div className="flex gap-1">
                {form.data.final.map((score, side) => (
                    <input
                        key={side}
                        type="number"
                        min={0}
                        max={99}
                        value={score ?? ''}
                        onChange={(e) => {
                            const final = [...form.data.final] as [
                                number | null,
                                number | null,
                            ];
                            final[side] =
                                e.target.value === ''
                                    ? null
                                    : Number(e.target.value);
                            form.setData('final', final);
                        }}
                        placeholder={tr('Фінал')}
                        className={field}
                    />
                ))}
            </div>
            <button
                type="submit"
                className="h-9 rounded-lg bg-white/10 text-xs font-semibold text-white"
            >
                {tr('Зберегти сітку')}
            </button>
        </form>
    );
}
