import { Head, Link, router } from '@inertiajs/react';
import {
    ArrowLeft,
    Download,
    EllipsisVertical,
    FileArchive,
    FileText,
    Flag,
    ImageIcon,
    Lock,
    LockOpen,
    Music,
    Pencil,
    Plus,
    Search,
    Settings2,
    Trash2,
    UserX,
} from 'lucide-react';
import { useState } from 'react';
import type { FormEvent } from 'react';
import { FileAccess } from '@/components/communities/file-access';
import type { FileAccessData } from '@/components/communities/file-access';
import { FileForm } from '@/components/communities/file-form';
import { CommunityAvatar } from '@/components/gc/community-avatar';
import { ReportDialog, useCanReport } from '@/components/gc/report-dialog';
import { EmptyState } from '@/components/gc/widget';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { formatBytes, plural, timeAgo } from '@/lib/format';
import { tr } from '@/lib/i18n';
import type { CommunityCard, UserCard } from '@/types';

export type CommunityFileItem = {
    id: number;
    title: string;
    description: string | null;
    version: string | null;
    name: string;
    size: number;
    downloads: number;
    is_closed: boolean;
    author: UserCard | null;
    updated_at: string;
    can_edit: boolean;
    can_download: boolean;
};

const ICONS: Record<string, typeof FileText> = {
    zip: FileArchive,
    rar: FileArchive,
    '7z': FileArchive,
    png: ImageIcon,
    jpg: ImageIcon,
    jpeg: ImageIcon,
    webp: ImageIcon,
    ogg: Music,
    opus: Music,
    mp3: Music,
};

const iconOf = (name: string) =>
    ICONS[name.split('.').pop()?.toLowerCase() ?? ''] ?? FileText;

/** Файли спільноти: моди, архіви й гайди. Керівник вмикає розділ, закриває файл чи забирає доступ. */
export default function CommunityFiles({
    community,
    q,
    files,
    pages,
    can,
    limits,
    access,
}: {
    community: CommunityCard;
    q: string;
    files: CommunityFileItem[];
    pages: { current: number; last: number };
    can: { manage: boolean; upload: boolean };
    limits: { mb: number; types: string[] };
    access: FileAccessData | null;
}) {
    const base = `/c/${community.slug}/files`;
    const [search, setSearch] = useState(q);
    const [form, setForm] = useState<CommunityFileItem | 'new' | null>(null);
    const [settings, setSettings] = useState(access !== null && !access.on);
    const [report, setReport] = useState<number | null>(null);

    const find = (event: FormEvent) => {
        event.preventDefault();
        router.get(base, search.trim() ? { q: search.trim() } : {}, {
            preserveState: true,
        });
    };
    const page = (n: number) =>
        `${base}?${new URLSearchParams({ ...(q ? { q } : {}), page: String(n) })}`;

    return (
        <>
            <Head title={`${tr('Файли')} — ${community.name}`} />
            <div className="mx-auto max-w-4xl space-y-4">
                <div className="flex flex-wrap items-center gap-3">
                    <Link
                        href={`/c/${community.slug}`}
                        className="gc-solid-2 flex size-10 shrink-0 items-center justify-center rounded-xl text-white/70 transition hover:bg-white/10 hover:text-white"
                        aria-label={tr('Назад')}
                    >
                        <ArrowLeft className="size-5" />
                    </Link>
                    <CommunityAvatar community={community} size="md" />
                    <div className="min-w-0 flex-1">
                        <h1 className="gc-page-title">{tr('Файли')}</h1>
                        <p className="truncate text-sm text-white/50">
                            {community.name}
                        </p>
                    </div>
                    {access && (
                        <button
                            type="button"
                            onClick={() => setSettings(!settings)}
                            aria-expanded={settings}
                            className="gc-solid-2 inline-flex h-10 items-center gap-2 rounded-xl px-3 text-sm font-medium text-white/75 transition hover:text-white"
                        >
                            <Settings2 className="size-4" />
                            {tr('Доступ')}
                        </button>
                    )}
                    {can.upload && (
                        <button
                            type="button"
                            onClick={() => setForm('new')}
                            className="inline-flex h-10 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                        >
                            <Plus className="size-4" />
                            {tr('Додати файл')}
                        </button>
                    )}
                </div>

                {access && settings && (
                    <FileAccess base={base} access={access} />
                )}

                {(files.length > 0 || q !== '') && (
                    <form onSubmit={find} role="search" className="relative">
                        <Search className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-white/40" />
                        <input
                            type="search"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={tr('Знайти файл')}
                            aria-label={tr('Знайти файл')}
                            maxLength={80}
                            className="input-glass h-11 w-full rounded-xl pr-3.5 pl-10 text-sm text-white placeholder:text-white/30 focus:outline-none"
                        />
                    </form>
                )}

                {files.length === 0 ? (
                    <EmptyState
                        title={
                            q !== ''
                                ? tr('Нічого не знайшли')
                                : tr('Файлів ще немає')
                        }
                        text={
                            q !== ''
                                ? tr('Спробуйте іншу назву.')
                                : can.upload
                                  ? tr(
                                        'Поділіться модом, збіркою чи гайдом: файл побачать ті, кому відкрито доступ.',
                                    )
                                  : tr(
                                        'Коли хтось поділиться модом чи архівом, він з’явиться тут.',
                                    )
                        }
                        action={
                            q === '' && can.upload ? (
                                <button
                                    type="button"
                                    onClick={() => setForm('new')}
                                    className="inline-flex h-10 items-center rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground hover:bg-primary/90"
                                >
                                    {tr('Додати файл')}
                                </button>
                            ) : undefined
                        }
                    />
                ) : (
                    <ul className="gc-solid divide-y divide-white/[0.06] rounded-2xl">
                        {files.map((file) => (
                            <Row
                                key={file.id}
                                file={file}
                                base={base}
                                manages={can.manage}
                                onEdit={() => setForm(file)}
                                onReport={() => setReport(file.id)}
                            />
                        ))}
                    </ul>
                )}

                {pages.last > 1 && (
                    <nav
                        aria-label={tr('Сторінки')}
                        className="flex items-center justify-center gap-3 text-sm"
                    >
                        {pages.current > 1 && (
                            <Link
                                href={page(pages.current - 1)}
                                className="gc-solid-2 rounded-xl px-4 py-2 text-white/80 hover:text-white"
                            >
                                {tr('Назад')}
                            </Link>
                        )}
                        <span className="text-white/50 tabular-nums">
                            {pages.current} / {pages.last}
                        </span>
                        {pages.current < pages.last && (
                            <Link
                                href={page(pages.current + 1)}
                                className="gc-solid-2 rounded-xl px-4 py-2 text-white/80 hover:text-white"
                            >
                                {tr('Далі')}
                            </Link>
                        )}
                    </nav>
                )}

                {files.length > 0 && (
                    <p className="text-xs text-white/45">
                        {tr(
                            'Файли додають люди, а не GameCon. Перед відкриттям перевірте архів антивірусом.',
                        )}
                    </p>
                )}
            </div>

            {form !== null && (
                <FileForm
                    base={base}
                    file={form === 'new' ? null : form}
                    limits={limits}
                    onClose={() => setForm(null)}
                />
            )}
            {report !== null && (
                <ReportDialog
                    target={{ type: 'community_file', id: report }}
                    open
                    onOpenChange={(open) => !open && setReport(null)}
                />
            )}
        </>
    );
}

function Row({
    file,
    base,
    manages,
    onEdit,
    onReport,
}: {
    file: CommunityFileItem;
    base: string;
    manages: boolean;
    onEdit: () => void;
    onReport: () => void;
}) {
    const Icon = iconOf(file.name);
    const keep = { preserveScroll: true };
    const canReport = useCanReport(file.author?.id);

    return (
        <li className="flex items-start gap-3 p-4">
            <span className="gc-solid-2 flex size-11 shrink-0 items-center justify-center rounded-xl text-sky-400">
                <Icon className="size-5" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium text-white">
                    <span className="break-words">{file.title}</span>
                    {file.version && (
                        <span className="gc-solid-2 rounded-md px-1.5 py-0.5 text-xs font-normal text-white/60">
                            {file.version}
                        </span>
                    )}
                    {file.is_closed && (
                        <span className="inline-flex items-center gap-1 text-xs font-normal text-amber-300">
                            <Lock className="size-3" />
                            {tr('Доступ закрито')}
                        </span>
                    )}
                </p>
                {file.description && (
                    <p className="mt-1 line-clamp-4 text-sm break-words whitespace-pre-line text-white/65">
                        {file.description}
                    </p>
                )}
                <p className="mt-1.5 text-xs text-white/45">
                    {file.author && (
                        <>
                            <Link
                                href={`/${file.author.username}`}
                                className="text-white/65 hover:text-white"
                            >
                                {file.author.name}
                            </Link>
                            {' · '}
                        </>
                    )}
                    {timeAgo(file.updated_at)} · {formatBytes(file.size)} ·{' '}
                    {file.downloads}{' '}
                    {plural(file.downloads, [
                        'завантаження',
                        'завантаження',
                        'завантажень',
                    ])}
                </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
                {file.can_download && (
                    <a
                        href={`${base}/${file.id}/download`}
                        className="gc-solid-2 inline-flex h-10 min-w-10 items-center justify-center gap-2 rounded-xl px-3 text-sm font-medium text-white/85 transition hover:text-white"
                        aria-label={tr('Завантажити «{name}»', {
                            name: file.title,
                        })}
                    >
                        <Download className="size-4" />
                        <span className="hidden sm:inline">
                            {tr('Завантажити')}
                        </span>
                    </a>
                )}
                {(file.can_edit || canReport) && (
                    <DropdownMenu>
                        <DropdownMenuTrigger
                            aria-label={tr('Дії з файлом')}
                            className="flex size-10 items-center justify-center rounded-xl text-white/55 hover:bg-white/10 hover:text-white"
                        >
                            <EllipsisVertical className="size-4" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                            {file.can_edit && (
                                <DropdownMenuItem onSelect={onEdit}>
                                    <Pencil className="size-4" />
                                    {tr('Змінити або оновити')}
                                </DropdownMenuItem>
                            )}
                            {manages && (
                                <DropdownMenuItem
                                    onSelect={() =>
                                        router.put(
                                            `${base}/${file.id}/access`,
                                            { closed: !file.is_closed },
                                            keep,
                                        )
                                    }
                                >
                                    {file.is_closed ? (
                                        <LockOpen className="size-4" />
                                    ) : (
                                        <Lock className="size-4" />
                                    )}
                                    {file.is_closed
                                        ? tr('Відкрити доступ')
                                        : tr('Закрити доступ')}
                                </DropdownMenuItem>
                            )}
                            {manages && canReport && file.author && (
                                <DropdownMenuItem
                                    onSelect={() => {
                                        if (
                                            confirm(
                                                tr(
                                                    'Забрати в {name} доступ до файлів спільноти?',
                                                    { name: file.author!.name },
                                                ),
                                            )
                                        ) {
                                            router.put(
                                                `${base}/person`,
                                                {
                                                    username:
                                                        file.author!.username,
                                                    blocked: true,
                                                },
                                                keep,
                                            );
                                        }
                                    }}
                                >
                                    <UserX className="size-4" />
                                    {tr('Забрати доступ в автора')}
                                </DropdownMenuItem>
                            )}
                            {canReport && (
                                <DropdownMenuItem onSelect={onReport}>
                                    <Flag className="size-4" />
                                    {tr('Поскаржитися')}
                                </DropdownMenuItem>
                            )}
                            {file.can_edit && (
                                <DropdownMenuItem
                                    variant="destructive"
                                    onSelect={() => {
                                        if (
                                            confirm(
                                                tr('Видалити файл «{name}»?', {
                                                    name: file.title,
                                                }),
                                            )
                                        ) {
                                            router.delete(
                                                `${base}/${file.id}`,
                                                keep,
                                            );
                                        }
                                    }}
                                >
                                    <Trash2 className="size-4" />
                                    {tr('Видалити')}
                                </DropdownMenuItem>
                            )}
                        </DropdownMenuContent>
                    </DropdownMenu>
                )}
            </div>
        </li>
    );
}
