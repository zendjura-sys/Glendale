import { Head, usePage } from '@inertiajs/react';
import {
    Copy,
    Crown,
    Film,
    Headphones,
    MessageCircleQuestion,
    Mic,
    Square,
    Trash2,
    Wand2,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
    SettingsCard,
    SettingsRow,
    SettingsRows,
    SettingsSwitch,
} from '@/layouts/settings/layout';
import { BadgeOrderSettings } from '@/components/settings/badge-order';
import {
    GameThemePicker,
    type GameThemeValue,
} from '@/components/settings/game-theme-picker';
import {
    HowSeen,
    ProfileOrder,
    type SeenProps,
} from '@/components/settings/profile-look';
import { ProfileSkinPicker } from '@/components/settings/profile-skin-picker';
import { PlayerPathSettings } from '@/components/settings/player-path-settings';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { PathRow } from '@/lib/player-path';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';

type Props = {
    voice: { url: string; seconds: number } | null;
    questionsOpen: boolean;
    showWatching: boolean;
    showListening: boolean;
    path: { on: boolean; items: PathRow[] } | null;
    showcase: {
        blocks: string[];
        privacy: Record<string, string>;
        available: string[];
        privacy_options: string[];
        min: number;
        max: number;
    };
    styles: string[];
    avatarOffer: { path: string; clan: string; style: string } | null;
    badge: {
        level: number;
        season: number | null;
        founder: boolean;
        badges: string[];
        image: string;
        json: string;
        url: string;
    } | null;
    maxVoice: number;
    seen: SeenProps;
    gameThemeOn: boolean;
    gameTheme: GameThemeValue | null;
    profileBlocks: string[];
    profileHidden: string[];
};

const BLOCK_LABEL: Record<string, string> = {
    status: tr('Рядок статусу'),
    voice: 'Голосовий статус',
    cards: 'Картки гравців',
    timeline: 'Хронологія',
    questions: 'Анонімні питання',
    setup: 'Мій сетап',
    ids: 'Ігрові ID',
    collections: 'Спільні добірки',
};

const PRIVACY_LABEL: Record<string, string> = {
    everyone: 'Усі',
    friends: 'Друзі',
    close: 'Близькі',
};

const STYLE_LABEL: Record<string, string> = {
    pixel: tr('Піксель-арт'),
    neon: 'Неон',
    noir: tr('Нуар'),
    fantasy: 'Фентезі',
    anime: 'Аніме',
};

/** Налаштування → «Моя сторінка»: усе, що бачать інші на сторінці людини, в одному місці. */
export default function SocialSettings(props: Props) {
    const voiceOn = usePlugin('voice_status');
    const questionsOn = usePlugin('profile_questions');
    const watchingOn = usePlugin('watching_status');
    const showcaseOn = usePlugin('profile_showcase');
    const avatarOn = usePlugin('game_avatar');
    const orderOn = usePlugin('profile_order');
    const { modules } = usePage().props;
    const cinemaOn = modules.includes('cinema');
    const musicOn = modules.includes('music');

    const [prefs, setPrefs] = useState({
        questions_open: props.questionsOpen,
        show_watching: props.showWatching,
        show_listening: props.showListening,
    });
    const savePref = async (key: keyof typeof prefs, value: boolean) => {
        setPrefs((p) => ({ ...p, [key]: value }));
        try {
            await api('PATCH', '/settings/social', { [key]: value });
        } catch {
            setPrefs((p) => ({ ...p, [key]: !value }));
            toast.error(tr('Не вдалося зберегти'));
        }
    };

    return (
        <>
            <Head title={tr('Моя сторінка')} />

            <SettingsCard
                title={tr('Статус')}
                description={tr(
                    'Один рядок під іменем: в ефірі → граю → дивлюся → слухаю. Головне видно першим, решта — поруч.',
                )}
                list
            >
                {voiceOn && (
                    <VoiceStatusRow
                        initial={props.voice}
                        max={props.maxVoice}
                    />
                )}
                {watchingOn && cinemaOn && (
                    <SettingsSwitch
                        icon={<Film />}
                        label={tr('Показувати «дивлюся»')}
                        hint={tr(
                            'Фільм чи серія, яку ви ввімкнули; у друзів — кнопка «Дивитися разом».',
                        )}
                        checked={prefs.show_watching}
                        onChange={(v) => void savePref('show_watching', v)}
                    />
                )}
                {musicOn && (
                    <SettingsSwitch
                        icon={<Headphones />}
                        label={tr('Показувати «слухаю»')}
                        hint={tr('Треки GameCon і Spotify у статусі.')}
                        checked={prefs.show_listening}
                        onChange={(v) => void savePref('show_listening', v)}
                    />
                )}
            </SettingsCard>

            {props.path && <PlayerPathSettings initial={props.path} />}

            {showcaseOn && <ShowcaseCard initial={props.showcase} />}

            {questionsOn && (
                <SettingsCard
                    title={tr('Анонімні питання')}
                    description={tr(
                        'Кожне питання спершу перевіряє ШІ. Відповідь з’являється карткою у стрічці.',
                    )}
                    list
                >
                    <SettingsSwitch
                        icon={<MessageCircleQuestion />}
                        label={tr('Приймати анонімні питання')}
                        checked={prefs.questions_open}
                        onChange={(v) => void savePref('questions_open', v)}
                    />
                </SettingsCard>
            )}

            {avatarOn && (
                <GameAvatarCard
                    styles={props.styles}
                    offer={props.avatarOffer}
                />
            )}

            <HowSeen {...props.seen} />

            {props.gameThemeOn && (
                <SettingsCard
                    list
                    title={tr('Тема профілю за грою')}
                    description={tr(
                        'Шапка й акценти вашої сторінки — кольорами обкладинки улюбленої гри. Власні кольори GameCon+ мають перевагу.',
                    )}
                >
                    <GameThemePicker value={props.gameTheme} />
                </SettingsCard>
            )}

            <SettingsCard list title={tr('Стиль сторінки')}>
                <ProfileSkinPicker />
            </SettingsCard>

            {orderOn && (
                <ProfileOrder
                    initial={props.profileBlocks}
                    initialHidden={props.profileHidden}
                />
            )}

            <SettingsCard
                title={tr('Значки біля ніка')}
                description={tr(
                    'Логотипи сім’ї, кланів і гільдій біля вашого імені. Перший показується завжди, решта на телефоні — за кнопкою «+N».',
                )}
            >
                <BadgeOrderSettings />
            </SettingsCard>

            {props.badge && <BadgeCard badge={props.badge} />}
        </>
    );
}

/** Запис голосового статусу: до 10 секунд, зупиняється сам. */
function VoiceStatusRow({
    initial,
    max,
}: {
    initial: Props['voice'];
    max: number;
}) {
    const [voice, setVoice] = useState(initial);
    const [recording, setRecording] = useState(false);
    const [left, setLeft] = useState(max);
    const rec = useRef<MediaRecorder | null>(null);
    const started = useRef(0);
    useEffect(() => {
        if (!recording) return;
        const t = window.setInterval(() => {
            const passed = (Date.now() - started.current) / 1000;
            setLeft(Math.max(0, Math.ceil(max - passed)));
            if (passed >= max) rec.current?.stop();
        }, 200);

        return () => window.clearInterval(t);
    }, [recording, max]);

    const start = async () => {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                audio: true,
            });
            const chunks: Blob[] = [];
            const r = new MediaRecorder(stream);
            r.ondataavailable = (e) => chunks.push(e.data);
            r.onstop = async () => {
                stream.getTracks().forEach((t) => t.stop());
                setRecording(false);
                const seconds = Math.min(
                    max,
                    (Date.now() - started.current) / 1000,
                );
                const form = new FormData();
                form.append(
                    'audio',
                    new Blob(chunks, { type: r.mimeType || 'audio/webm' }),
                    'voice.webm',
                );
                form.append('seconds', String(Math.max(1, seconds)));
                try {
                    setVoice(
                        await api<{ url: string; seconds: number }>(
                            'POST',
                            '/profile/voice-status',
                            form,
                        ),
                    );
                    toast.success(tr('Голосовий статус збережено'));
                } catch (error) {
                    toast.error(
                        error instanceof Error
                            ? error.message
                            : tr('Не вдалося. Спробуйте ще раз.'),
                    );
                }
            };
            rec.current = r;
            started.current = Date.now();
            setLeft(max);
            r.start();
            setRecording(true);
        } catch {
            toast.error(tr('Немає доступу до мікрофона'));
        }
    };
    const remove = async () => {
        await api('DELETE', '/profile/voice-status');
        setVoice(null);
    };

    return (
        <SettingsRow
            icon={<Mic />}
            label={tr('Голосовий статус')}
            hint={
                voice
                    ? `${voice.seconds} ${tr('с')} · ${tr('замість тексту у профілі')}`
                    : tr('До 10 секунд голосом замість тексту.')
            }
        >
            {voice && !recording && (
                <>
                    <audio src={voice.url} controls className="h-8 w-40" />
                    <button
                        type="button"
                        onClick={() => void remove()}
                        aria-label={tr('Видалити')}
                        className="flex size-8 items-center justify-center rounded-lg bg-white/[0.06] text-white/60 hover:text-white"
                    >
                        <Trash2 className="size-4" />
                    </button>
                </>
            )}
            <button
                type="button"
                onClick={() => (recording ? rec.current?.stop() : void start())}
                className={cn(
                    'flex h-8 items-center gap-1.5 rounded-lg px-3 text-sm font-medium',
                    recording
                        ? 'bg-rose-600 text-white'
                        : 'bg-primary text-primary-foreground',
                )}
            >
                {recording ? (
                    <>
                        <Square className="size-3.5" />
                        {left}
                        {tr('с')}
                    </>
                ) : (
                    <>
                        <Mic className="size-3.5" />
                        {voice ? tr('Перезаписати') : tr('Записати')}
                    </>
                )}
            </button>
        </SettingsRow>
    );
}

/** Вітрина: 3–6 блоків профілю і хто бачить кожен. */
function ShowcaseCard({ initial }: { initial: Props['showcase'] }) {
    const [blocks, setBlocks] = useState(initial.blocks);
    const [privacy, setPrivacy] = useState(initial.privacy);
    const [saving, setSaving] = useState(false);
    const toggle = (key: string) =>
        setBlocks((b) =>
            b.includes(key)
                ? b.filter((x) => x !== key)
                : b.length >= initial.max
                  ? b
                  : [...b, key],
        );
    const valid = blocks.length >= initial.min && blocks.length <= initial.max;
    const save = async () => {
        setSaving(true);
        try {
            await api('PUT', '/profile/showcase', { blocks, privacy });
            toast.success(tr('Вітрину збережено'));
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setSaving(false);
        }
    };

    return (
        <SettingsCard
            title={tr('Вітрина профілю')}
            description={tr(
                'Оберіть від 3 до 6 блоків і для кожного — хто бачить: усі, друзі чи близькі.',
            )}
        >
            <SettingsRows className="mt-0 border-t-0">
                {initial.available.map((key) => {
                    const on = blocks.includes(key);

                    return (
                        <div
                            key={key}
                            className="gc-row flex min-h-12 flex-wrap items-center gap-3 py-2.5"
                        >
                            <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                                <input
                                    type="checkbox"
                                    checked={on}
                                    onChange={() => toggle(key)}
                                    disabled={
                                        !on && blocks.length >= initial.max
                                    }
                                    className="size-4 accent-[var(--gc-accent)]"
                                />
                                <span className="text-[15px] text-white">
                                    {tr(BLOCK_LABEL[key] ?? key)}
                                </span>
                            </label>
                            {on && (
                                <div
                                    role="radiogroup"
                                    aria-label={tr('Хто бачить')}
                                    className="flex rounded-lg bg-white/[0.05] p-0.5"
                                >
                                    {initial.privacy_options.map((who) => {
                                        const active =
                                            (privacy[key] ?? 'everyone') ===
                                            who;

                                        return (
                                            <button
                                                key={who}
                                                type="button"
                                                role="radio"
                                                aria-checked={active}
                                                onClick={() =>
                                                    setPrivacy((p) => ({
                                                        ...p,
                                                        [key]: who,
                                                    }))
                                                }
                                                className={cn(
                                                    'rounded-md px-2.5 py-1 text-xs transition-colors',
                                                    active
                                                        ? 'gc-on'
                                                        : 'text-white/60 hover:text-white',
                                                )}
                                            >
                                                {tr(PRIVACY_LABEL[who] ?? who)}
                                            </button>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                    );
                })}
            </SettingsRows>
            <div className="mt-3 flex items-center justify-between gap-3">
                <span className="text-xs text-white/45 tabular-nums">
                    {tr('Обрано')}: {blocks.length} / {initial.max}
                </span>
                <button
                    type="button"
                    onClick={() => void save()}
                    disabled={!valid || saving}
                    className="h-9 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-40"
                >
                    {tr('Зберегти')}
                </button>
            </div>
        </SettingsCard>
    );
}

/** Аватар у стилі гри: фото або опис → стилізація, перегляд, «Поставити». */
function GameAvatarCard({
    styles,
    offer,
}: {
    styles: string[];
    offer: Props['avatarOffer'];
}) {
    const [style, setStyle] = useState(styles[0] ?? 'pixel');
    const [description, setDescription] = useState('');
    const [photo, setPhoto] = useState<File | null>(null);
    const [result, setResult] = useState<{ path: string; url: string } | null>(
        offer ? { path: offer.path, url: `/storage/${offer.path}` } : null,
    );
    const [busy, setBusy] = useState(false);
    const make = async () => {
        setBusy(true);
        try {
            const form = new FormData();
            form.append('style', style);
            if (photo) form.append('photo', photo);
            if (description.trim()) form.append('description', description);
            setResult(
                await api<{ path: string; url: string }>(
                    'POST',
                    '/profile/game-avatar',
                    form,
                ),
            );
        } catch (error) {
            toast.error(
                error instanceof Error
                    ? error.message
                    : tr('Не вдалося. Спробуйте ще раз.'),
            );
        } finally {
            setBusy(false);
        }
    };
    const apply = async () => {
        if (!result) return;
        await api('POST', '/profile/game-avatar/apply', { path: result.path });
        toast.success(tr('Аватар оновлено'));
    };

    return (
        <SettingsCard
            title={tr('Аватар у стилі гри')}
            description={
                offer
                    ? `${tr('Набір клану')} «${offer.clan}» ${tr('вже чекає — поставте, якщо подобається.')}`
                    : tr(
                          'Фото чи опис — і аватар у стилі гри. Фото перевіряє модерація.',
                      )
            }
        >
            <div className="flex flex-col gap-4 sm:flex-row">
                <div className="flex size-32 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/[0.04] ring-1 ring-white/10">
                    {result ? (
                        <img
                            src={result.url}
                            alt={tr('Новий аватар')}
                            className="size-full object-cover"
                        />
                    ) : (
                        <Wand2 className="size-8 text-white/25" />
                    )}
                </div>
                <div className="min-w-0 flex-1 space-y-3">
                    <div
                        role="radiogroup"
                        aria-label={tr('Стиль')}
                        className="flex flex-wrap gap-1.5"
                    >
                        {styles.map((s) => (
                            <button
                                key={s}
                                type="button"
                                role="radio"
                                aria-checked={style === s}
                                onClick={() => setStyle(s)}
                                className={cn(
                                    'rounded-lg px-3 py-1.5 text-xs transition-colors',
                                    style === s
                                        ? 'gc-on'
                                        : 'bg-white/[0.05] text-white/70 hover:text-white',
                                )}
                            >
                                {tr(STYLE_LABEL[s] ?? s)}
                            </button>
                        ))}
                    </div>
                    <input
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        maxLength={300}
                        placeholder={tr('Опис: кібер-ніндзя з синім візором…')}
                        aria-label={tr('Опис аватара')}
                        className="h-9 w-full rounded-lg bg-white/[0.05] px-3 text-sm text-white placeholder:text-white/35"
                    />
                    <div className="flex flex-wrap items-center gap-2">
                        <label className="cursor-pointer rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs text-white/80 hover:text-white">
                            {photo ? photo.name : tr('Обрати фото')}
                            <input
                                type="file"
                                accept="image/*"
                                className="sr-only"
                                onChange={(e) =>
                                    setPhoto(e.target.files?.[0] ?? null)
                                }
                            />
                        </label>
                        <button
                            type="button"
                            onClick={() => void make()}
                            disabled={busy || (!photo && !description.trim())}
                            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground disabled:opacity-40"
                        >
                            {busy ? tr('Створюємо…') : tr('Створити')}
                        </button>
                        {result && (
                            <button
                                type="button"
                                onClick={() => void apply()}
                                className="rounded-lg bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-white"
                            >
                                {tr('Поставити')}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </SettingsCard>
    );
}

/** Значок для Discord і «Вітрини» Steam: картинка за посиланням. */
function BadgeCard({ badge }: { badge: NonNullable<Props['badge']> }) {
    const copy = (text: string) => {
        void navigator.clipboard.writeText(text);
        toast.success(tr('Скопійовано'));
    };

    return (
        <SettingsCard
            title={tr('Значок для Discord і Steam')}
            description={tr(
                'Рівень, сезон і бейджі GameCon картинкою. Вставте посилання у «Про себе» Discord чи у вітрину Steam — значок оновлюється сам.',
            )}
        >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <img
                    src={badge.image}
                    alt={tr('Значок GameCon')}
                    className="h-[72px] w-[270px] rounded-xl"
                />
                <div className="flex flex-wrap gap-2">
                    {badge.founder && (
                        <span className="inline-flex items-center gap-1 rounded-lg bg-amber-400/10 px-2.5 py-1.5 text-xs text-amber-200">
                            <Crown className="size-3.5" />
                            {tr('Засновник')}
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={() => copy(badge.image)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs text-white"
                    >
                        <Copy className="size-3.5" />
                        {tr('Посилання на значок')}
                    </button>
                    <button
                        type="button"
                        onClick={() =>
                            copy(`[![GameCon](${badge.image})](${badge.url})`)
                        }
                        className="inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs text-white"
                    >
                        <Copy className="size-3.5" />
                        {tr('Для Steam (BBCode/Markdown)')}
                    </button>
                </div>
            </div>
        </SettingsCard>
    );
}
