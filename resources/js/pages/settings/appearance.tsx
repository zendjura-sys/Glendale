import { Head, Link, useForm, usePage, router } from '@inertiajs/react';
import { Check, ChevronRight, SmilePlus, Video } from 'lucide-react';
import { m, useReducedMotion } from 'motion/react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { update as updateAppearance } from '@/routes/appearance';
import { Character } from '@/components/character/character';
import { PlusBadge } from '@/components/gc/plus';
import {
    ColorVisionPicker,
    DataSaverSwitch,
} from '@/components/settings/data-saver-switch';
import { EasyReadingCard } from '@/components/settings/easy-reading';
import { SimpleModeSwitch } from '@/components/settings/simple-mode-switch';
import { StreamerModeSwitch } from '@/components/settings/streamer-mode-switch';
import { UserAvatar } from '@/components/gc/user-avatar';
import { countChanges, PendingBar } from '@/components/settings/pending-bar';
import {
    SettingsCard,
    SettingsRows,
    SettingsSwitch,
} from '@/layouts/settings/layout';
import { normalizeCharacter } from '@/lib/character';
import type { CharacterConfig } from '@/lib/character';
import {
    applyTextSize,
    readTextSize,
    saveTextSize,
    TEXT_SIZES,
    type TextSize,
} from '@/lib/device-prefs';
import {
    BACKGROUNDS,
    setBackgroundPreview,
    useIsPhone,
    videoSource,
} from '@/lib/backgrounds';
import { tr } from '@/lib/i18n';
import { REACTIONS, useQuickReaction } from '@/lib/quick-reaction';
import { useSnow } from '@/lib/snow';
import { EventFrameSwitch } from '@/components/gc/engagement';
import { SKINS, THEMES } from '@/lib/skins';
import { applyTheme } from '@/lib/theme';
import type { ThemePref } from '@/lib/theme';
import { motionOr, POP, SNAP } from '@/lib/motion';
import { usePlugin } from '@/lib/plugins';
import { cn } from '@/lib/utils';
import { api } from '@/lib/api';
import { toast } from 'sonner';
import { applyAccent } from '@/components/gc/palette-sync';
import type {
    SiteBackgroundPreset,
    SiteBackgroundPrefs,
    VideoBackground,
} from '@/types';

type PaletteOption = { id: string; name: string; colors: string[] };

type Form = {
    palette: string;
    background_photo: File | null;
    remove_background_photo: boolean;
    background: SiteBackgroundPreset;
    background_motion: boolean;
    background_video: number | null;
    skin: string;
    theme: ThemePref;
    seasonal: boolean;
};

export default function Appearance({
    palette,
    palettes,
    background,
    videos = [],
    isPlus,
    skin,
    theme,
    seasonal,
    character = null,
}: {
    palette: string;
    character?: Partial<CharacterConfig> | null;
    palettes: PaletteOption[];
    background: SiteBackgroundPrefs;
    videos?: VideoBackground[];
    isPlus: boolean;
    skin: string;
    theme: ThemePref;
    seasonal: boolean;
}) {
    const characterOn = usePlugin('characters');
    const palettesOn = usePlugin('palettes');
    const form = useForm<Form>({
        palette,
        background_photo: null,
        remove_background_photo: false,
        background: background.preset,
        background_motion: background.motion,
        background_video: background.video?.id ?? null,
        skin,
        theme,
        seasonal,
    });
    const reduce = useReducedMotion();
    const user = usePage().props.auth.user;
    const siteBackground = usePage().props.siteBackground ?? null;
    const savedSkin = useRef(skin);
    const savedTheme = useRef<ThemePref>(theme);
    // Збережений стан: від нього рахуються незбережені зміни й до нього повертає «Скасувати».
    const [saved, setSaved] = useState(form.data);
    const [textSize, setTextSize] = useState<TextSize>(readTextSize);
    const [savedText, setSavedText] = useState<TextSize>(readTextSize);
    const changes =
        countChanges(form.data, saved) + (textSize !== savedText ? 1 : 0);

    // Пішли зі сторінки, не зберігши, — розмір тексту повертається до збереженого.
    useEffect(() => () => applyTextSize(readTextSize()), []);

    const [localPhoto, setLocalPhoto] = useState<string | null>(null);
    useEffect(() => {
        const file = form.data.background_photo;
        if (!file) {
            setLocalPhoto(null);
            return;
        }
        const url = URL.createObjectURL(file);
        setLocalPhoto(url);
        return () => URL.revokeObjectURL(url);
    }, [form.data.background_photo]);
    const photo = form.data.remove_background_photo
        ? null
        : (localPhoto ?? background.photo);

    // Фон сайту змінюється одразу (попередній перегляд); піти без «Зберегти» — повернеться збережений.
    useEffect(() => {
        setBackgroundPreview({
            photo,
            preset: form.data.background,
            motion: form.data.background_motion,
            video: isPlus
                ? (videos.find((v) => v.id === form.data.background_video) ??
                  null)
                : null,
        });
    }, [
        photo,
        form.data.background,
        form.data.background_motion,
        form.data.background_video,
        isPlus,
        videos,
    ]);
    useEffect(() => () => setBackgroundPreview(null), []);
    // Пішли без «Зберегти» — повертається збережений стиль.
    useEffect(
        () => () => {
            document.documentElement.dataset.skin = savedSkin.current;
            applyTheme(savedTheme.current, savedSkin.current);
        },
        [],
    );

    const pickTheme = (id: ThemePref) => {
        applyTheme(id, form.data.skin);
        form.setData('theme', id);
    };

    const pickSkin = (id: string) => {
        document.documentElement.dataset.skin = id;
        applyTheme(form.data.theme, id);
        form.setData((data) => ({
            ...data,
            skin: id,
            // Material іде в парі з «Авророю» (як у задумі стилю); фон можна змінити окремо.
            background:
                id === 'material' && data.background_video === null
                    ? 'aurora'
                    : data.background,
        }));
    };

    const previewText = (size: TextSize) => {
        setTextSize(size);
        applyTextSize(size);
    };

    const submit = (e: FormEvent) => {
        e.preventDefault();
        if (textSize !== savedText) {
            saveTextSize(textSize);
            setSavedText(textSize);
        }
        if (countChanges(form.data, saved) === 0) return;
        // Іменований маршрут сайту: метод update має ще й адресу мосту застосунку (/api/v1/site/…).
        const upload = Boolean(form.data.background_photo);
        form.transform((data) => (upload ? { ...data, _method: 'put' } : data));
        const route = updateAppearance();
        form.submit(upload ? 'post' : 'put', route.url, {
            preserveScroll: true,
            onSuccess: () => {
                const next = {
                    ...form.data,
                    background_photo: null,
                    remove_background_photo: false,
                };
                form.setData(next);
                setSaved(next);
                savedSkin.current = form.data.skin;
                savedTheme.current = form.data.theme;
            },
        });
    };

    const discard = () => {
        form.setData(saved);
        form.clearErrors();
        document.documentElement.dataset.palette = saved.palette;
        document.documentElement.dataset.skin = saved.skin;
        applyTheme(saved.theme, saved.skin);
        previewText(savedText);
    };

    const pick = (id: string) => {
        form.setData('palette', id);
        document.documentElement.dataset.palette = id;
    };

    return (
        <>
            <Head title={tr('Вигляд')} />
            <form id="appearance-form" onSubmit={submit} className="space-y-4">
                {/* Живий попередній перегляд: палітра й розмір тексту змінюються тут одразу. */}
                <div className="liquid-glass overflow-hidden rounded-xl p-5 sm:p-6">
                    <span aria-hidden className="liquid-glass__glare" />
                    <p className="text-xs text-white/40">
                        {tr('Попередній перегляд — зміни видно одразу')}
                    </p>
                    <div className="mt-4 flex items-start gap-3">
                        {user && <UserAvatar user={user} size="md" />}
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-semibold text-white">
                                {user?.name ?? 'GameCon'}
                            </p>
                            <p className="mt-1 text-[15px] leading-relaxed text-white/75">
                                {tr(
                                    'Збираємо паті на вечір: хто з нами? Після гри — кіно разом.',
                                )}
                            </p>
                            <div className="mt-3 flex flex-wrap items-center gap-2">
                                <span className="inline-flex h-8 items-center rounded-chip bg-(--gc-accent-strong) px-3.5 text-xs font-semibold text-[#fff]">
                                    {tr('Я в ділі')}
                                </span>
                                <span className="inline-flex h-8 items-center rounded-chip px-3.5 text-xs font-medium text-white/70">
                                    {tr('Пізніше')}
                                </span>
                                <span className="text-xs font-medium text-[var(--gc-accent)]">
                                    {tr('12 відповідей')}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                {characterOn && (
                    <Link
                        href="/settings/character"
                        className="gc-solid flex items-center gap-4 rounded-xl p-3 pr-4 transition hover:bg-white/[0.03]"
                    >
                        <span className="size-16 shrink-0 overflow-hidden rounded-2xl bg-[#121214]">
                            <Character
                                config={normalizeCharacter(character)}
                                background={false}
                                zoom="card"
                                outfit={false}
                                className="size-full"
                            />
                        </span>
                        <span className="min-w-0 flex-1">
                            <span className="block text-[15px] font-semibold text-white">
                                {tr('Персонаж')}
                            </span>
                            <span className="mt-0.5 block text-[13px] leading-snug text-white/50">
                                {character
                                    ? tr(
                                          'Обличчя, зачіска, одяг — говорить вашим голосом у GameCast.',
                                      )
                                    : tr(
                                          'Створіть свого персонажа — він говоритиме вашим голосом у GameCast.',
                                      )}
                            </span>
                        </span>
                        <ChevronRight className="size-5 shrink-0 text-white/40" />
                    </Link>
                )}

                <SettingsCard
                    title={tr('Тема')}
                    description={
                        form.data.skin === 'gamecon'
                            ? tr(
                                  'Темна чи світла. Фон сайту підлаштовується під тему.',
                              )
                            : tr(
                                  'Світла тема є в стилі GameCon. Цей стиль завжди темний.',
                              )
                    }
                >
                    <div
                        role="radiogroup"
                        aria-label={tr('Тема')}
                        className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
                    >
                        {THEMES().map((item) => {
                            const active = form.data.theme === item.id;

                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    onClick={() => pickTheme(item.id)}
                                    className="group flex flex-col justify-start text-left"
                                >
                                    <span
                                        className={cn(
                                            'theme-thumb relative block aspect-[4/3] overflow-hidden rounded-xl transition',
                                            `theme-thumb--${item.id}`,
                                            active
                                                ? 'ring-2 ring-primary'
                                                : 'group-hover:ring-white/30',
                                        )}
                                    >
                                        <span className="theme-thumb__card" />
                                        <span className="theme-thumb__line" />
                                        <span className="theme-thumb__button" />
                                        {active && (
                                            <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                                <Check className="size-3.5" />
                                            </span>
                                        )}
                                    </span>
                                    <span className="mt-2 block text-sm font-medium text-white">
                                        {item.name}
                                    </span>
                                    <span className="block text-xs text-white/45">
                                        {item.hint}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                    {form.data.theme === 'schedule' && <DarkSchedule />}
                </SettingsCard>

                <SettingsCard
                    title={tr('Стиль інтерфейсу')}
                    description={tr(
                        'Ті самі розділи й іконки — інша «оболонка». Видно одразу, збережіть, якщо подобається.',
                    )}
                >
                    <div
                        role="radiogroup"
                        aria-label={tr('Стиль інтерфейсу')}
                        className="grid grid-cols-2 gap-2.5 lg:grid-cols-4"
                    >
                        {SKINS().map((item) => {
                            const active = form.data.skin === item.id;

                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    onClick={() => pickSkin(item.id)}
                                    className="group flex flex-col justify-start text-left"
                                >
                                    <span
                                        className={cn(
                                            'skin-thumb relative block aspect-[4/3] overflow-hidden rounded-xl transition',
                                            `skin-thumb--${item.id}`,
                                            active
                                                ? 'ring-2 ring-primary'
                                                : 'group-hover:ring-white/30',
                                        )}
                                    >
                                        <span className="skin-thumb__card" />
                                        <span className="skin-thumb__button" />
                                        {active && (
                                            <m.span
                                                initial={
                                                    reduce
                                                        ? false
                                                        : {
                                                              scale: 0.4,
                                                              opacity: 0,
                                                          }
                                                }
                                                animate={{
                                                    scale: 1,
                                                    opacity: 1,
                                                }}
                                                transition={motionOr(
                                                    reduce,
                                                    POP,
                                                )}
                                                className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"
                                            >
                                                <Check className="size-3.5" />
                                            </m.span>
                                        )}
                                    </span>
                                    <span className="mt-2 block text-sm font-medium text-white">
                                        {item.name}
                                    </span>
                                    <span className="block text-xs text-white/45">
                                        {item.hint}
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </SettingsCard>

                <SettingsCard
                    title={tr('Фон')}
                    description={tr(
                        'Фон сайту налаштовується окремо від Android. Виберіть фото або сцену й натисніть «Зберегти».',
                    )}
                >
                    <div className="mb-4 flex flex-wrap items-center gap-3">
                        {photo && (
                            <img
                                src={photo}
                                alt={tr('Мій фон')}
                                className="h-16 w-24 rounded-xl object-cover"
                            />
                        )}
                        <label className="relative cursor-pointer rounded-xl bg-foreground/10 px-4 py-2 text-sm font-medium focus-within:ring-2">
                            {photo ? tr('Замінити фото') : tr('Вибрати фото')}
                            <input
                                className="absolute inset-0 w-full cursor-pointer opacity-0"
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                disabled={form.processing}
                                onChange={(event) => {
                                    const file = event.target.files?.[0];
                                    event.target.value = '';
                                    if (!file) return;
                                    if (file.size > 8 * 1024 * 1024) {
                                        form.setError(
                                            'background_photo',
                                            tr(
                                                'Розмір фото не має перевищувати 8 МБ.',
                                            ),
                                        );
                                        return;
                                    }
                                    form.clearErrors('background_photo');
                                    form.setData((data) => ({
                                        ...data,
                                        background_photo: file,
                                        remove_background_photo: false,
                                        background_video: null,
                                    }));
                                }}
                            />
                        </label>
                        {photo && (
                            <button
                                type="button"
                                className="text-sm hover:underline"
                                onClick={() => {
                                    form.clearErrors('background_photo');
                                    form.setData((data) => ({
                                        ...data,
                                        background_photo: null,
                                        remove_background_photo: Boolean(
                                            background.photo,
                                        ),
                                    }));
                                }}
                            >
                                {tr('Прибрати фото')}
                            </button>
                        )}
                        <span className="text-xs text-muted-foreground">
                            JPG, PNG, WebP · {tr('до 8 МБ')}
                        </span>
                        {form.errors.background_photo && (
                            <span
                                role="alert"
                                className="text-sm text-destructive"
                            >
                                {form.errors.background_photo}
                            </span>
                        )}
                    </div>
                    <div
                        className="grid grid-cols-2 gap-2.5 sm:grid-cols-3"
                        role="radiogroup"
                        aria-label={tr('Фон')}
                    >
                        {BACKGROUNDS(Boolean(siteBackground)).map((item) => {
                            const active =
                                !photo &&
                                form.data.background === item.id &&
                                form.data.background_video === null;

                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    // Вибір сцени замінює відеофон.
                                    onClick={() =>
                                        form.setData((data) => ({
                                            ...data,
                                            background: item.id,
                                            background_photo: null,
                                            remove_background_photo: Boolean(
                                                background.photo,
                                            ),
                                            background_video: null,
                                        }))
                                    }
                                    className="group flex flex-col justify-start text-left"
                                >
                                    <span
                                        className={cn(
                                            'bg-thumb relative block aspect-[16/10] overflow-hidden rounded-xl transition',
                                            `bg-thumb--${item.id}`,
                                            active
                                                ? 'ring-2 ring-primary'
                                                : 'group-hover:ring-white/30',
                                        )}
                                        style={
                                            item.id === 'custom'
                                                ? {
                                                      backgroundImage: `url(${siteBackground?.desktop ?? siteBackground?.mobile})`,
                                                  }
                                                : undefined
                                        }
                                    >
                                        {active && (
                                            <m.span
                                                initial={
                                                    reduce
                                                        ? false
                                                        : {
                                                              scale: 0.4,
                                                              opacity: 0,
                                                          }
                                                }
                                                animate={{
                                                    scale: 1,
                                                    opacity: 1,
                                                }}
                                                transition={motionOr(
                                                    reduce,
                                                    POP,
                                                )}
                                                className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground"
                                            >
                                                <Check className="size-3.5" />
                                            </m.span>
                                        )}
                                    </span>
                                    <span className="mt-2 block text-sm font-medium text-white">
                                        {item.name}
                                    </span>
                                    <span className="block text-xs text-white/45">
                                        {item.hint}
                                    </span>
                                </button>
                            );
                        })}
                    </div>

                    <SettingsRows>
                        <SettingsSwitch
                            label={tr('Рухомий фон')}
                            hint={tr('вимкніть, щоб сцена стояла нерухомо')}
                            checked={form.data.background_motion}
                            onChange={(on) =>
                                form.setData('background_motion', on)
                            }
                        />
                        <SettingsSwitch
                            label={tr('Святкові прикраси')}
                            hint={tr(
                                'сніг на Новий рік, писанки на Великдень…',
                            )}
                            checked={form.data.seasonal}
                            onChange={(on) => form.setData('seasonal', on)}
                        />
                        <SnowSwitch />
                        <EventFrameSwitch />
                    </SettingsRows>

                    <VideoPicker
                        videos={videos}
                        value={form.data.background_video}
                        isPlus={isPlus}
                        error={form.errors.background_video}
                        onChange={(id) =>
                            form.setData((data) => ({
                                ...data,
                                background_video: id,
                                background_photo: null,
                                remove_background_photo: Boolean(
                                    background.photo,
                                ),
                            }))
                        }
                    />
                </SettingsCard>

                <SettingsCard
                    title={tr('Розмір тексту')}
                    description={tr(
                        'Для цього пристрою: на телефоні й комп’ютері можна різний.',
                    )}
                >
                    <div
                        className="grid grid-cols-4 gap-2"
                        role="radiogroup"
                        aria-label={tr('Розмір тексту')}
                    >
                        {TEXT_SIZES.map((size, i) => {
                            const active = textSize === size;

                            return (
                                <button
                                    key={size}
                                    type="button"
                                    role="radio"
                                    aria-checked={active}
                                    onClick={() => previewText(size)}
                                    className={cn(
                                        'relative flex h-14 items-center justify-center rounded-xl transition-colors',
                                        active
                                            ? 'text-white'
                                            : 'gc-solid-2 text-white/50 hover:bg-[var(--gc-l3)] hover:text-white',
                                    )}
                                >
                                    {active && (
                                        <m.span
                                            layoutId="text-size-active"
                                            transition={motionOr(reduce, SNAP)}
                                            className="absolute inset-0 rounded-xl border-primary/60 bg-primary/10"
                                        />
                                    )}
                                    <span
                                        className="relative font-semibold"
                                        style={{ fontSize: `${13 + i * 3}px` }}
                                    >
                                        Aa
                                    </span>
                                </button>
                            );
                        })}
                    </div>
                </SettingsCard>

                <EasyReadingCard />

                <AccentPicker />

                {palettesOn && (
                    <SettingsCard
                        title={tr('Палітра')}
                        description={tr(
                            'Колір кнопок, меню і підсвітки. Фон лишається темним.',
                        )}
                    >
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {palettes.map((item) => {
                                const active = form.data.palette === item.id;

                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => pick(item.id)}
                                        aria-pressed={active}
                                        className={cn(
                                            'flex min-h-11 items-center gap-3 rounded-xl px-3 py-2.5 text-left transition',
                                            active
                                                ? 'bg-white/[0.08]'
                                                : 'gc-solid-2 hover:bg-[var(--gc-l3)]',
                                        )}
                                    >
                                        <span
                                            className="flex size-9 shrink-0 overflow-hidden rounded-full"
                                            aria-hidden
                                        >
                                            {item.colors.map((color) => (
                                                <span
                                                    key={color}
                                                    className="h-full flex-1"
                                                    style={{
                                                        background: color,
                                                    }}
                                                />
                                            ))}
                                        </span>
                                        <span className="min-w-0 flex-1">
                                            <span className="block truncate text-sm font-medium text-white">
                                                {item.name}
                                            </span>
                                        </span>
                                        {active && (
                                            <m.span
                                                initial={
                                                    reduce
                                                        ? false
                                                        : {
                                                              scale: 0,
                                                              rotate: -45,
                                                          }
                                                }
                                                animate={{
                                                    scale: 1,
                                                    rotate: 0,
                                                }}
                                                transition={motionOr(
                                                    reduce,
                                                    POP,
                                                )}
                                                className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary"
                                            >
                                                <Check className="size-3 text-primary-foreground" />
                                            </m.span>
                                        )}
                                    </button>
                                );
                            })}
                        </div>
                    </SettingsCard>
                )}

                <SettingsCard list title={tr('Зручність')}>
                    <QuickReaction />
                    <DataSaverSwitch />
                    <ColorVisionPicker />
                    <SimpleModeSwitch />
                    <StreamerModeSwitch />
                </SettingsCard>
            </form>
            <PendingBar
                count={changes}
                processing={form.processing}
                onDiscard={discard}
                form="appearance-form"
            />
        </>
    );
}

/**
 * Відеофони з бібліотеки адміністрації (GameCon+): відео без звуку по колу замість сцени.
 * На смартфоні грає вертикальна версія, на ПК і планшеті — горизонтальна.
 */
function VideoPicker({
    videos,
    value,
    isPlus,
    error,
    onChange,
}: {
    videos: VideoBackground[];
    value: number | null;
    isPlus: boolean;
    error?: string;
    onChange: (id: number | null) => void;
}) {
    const phone = useIsPhone();
    if (videos.length === 0) return null;

    return (
        <div className="pt-4">
            <div className="flex items-center gap-2 text-sm font-medium text-white">
                <Video className="size-4 text-white/60" />
                {tr('Відеофон')}
                <PlusBadge className="size-4" />
            </div>
            <p className="mt-1 text-xs text-white/45">
                {isPlus
                    ? tr(
                          'Відео без звуку грає по колу замість сцени. На смартфоні — вертикальна версія, на ПК і планшеті — горизонтальна.',
                      )
                    : tr('Відеофони — привілей GameCon+.')}
            </p>
            <div
                className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3"
                role="radiogroup"
                aria-label={tr('Відеофон')}
            >
                {videos.map((video) => {
                    const active = value === video.id;
                    const src = videoSource(video, phone);

                    return (
                        <button
                            key={video.id}
                            type="button"
                            role="radio"
                            aria-checked={active}
                            disabled={!isPlus}
                            onClick={() => onChange(active ? null : video.id)}
                            className="group flex flex-col text-left disabled:cursor-not-allowed"
                        >
                            <span
                                className={cn(
                                    'relative block aspect-[16/10] overflow-hidden rounded-lg bg-black transition',
                                    active
                                        ? 'ring-2 ring-primary'
                                        : 'group-hover:ring-1 group-hover:ring-white/30',
                                    !isPlus && 'opacity-50',
                                )}
                            >
                                {src && (
                                    <video
                                        src={src}
                                        poster={video.poster ?? undefined}
                                        muted
                                        loop
                                        playsInline
                                        preload="metadata"
                                        onMouseEnter={(e) =>
                                            void e.currentTarget
                                                .play()
                                                .catch(() => {})
                                        }
                                        onMouseLeave={(e) =>
                                            e.currentTarget.pause()
                                        }
                                        className="size-full object-cover"
                                    />
                                )}
                                {active && (
                                    <span className="absolute top-2 right-2 flex size-6 items-center justify-center rounded-full bg-primary text-primary-foreground">
                                        <Check className="size-3.5" />
                                    </span>
                                )}
                            </span>
                            <span className="mt-2 block truncate text-sm font-medium text-white">
                                {video.title}
                            </span>
                        </button>
                    );
                })}
            </div>
            {error && <p className="mt-2 text-xs text-red-400">{error}</p>}
            {!isPlus && (
                <a
                    href="/plus"
                    className="mt-3 inline-flex text-xs font-medium text-[var(--gc-accent)] hover:underline"
                >
                    {tr('Дізнатися про GameCon+')}
                </a>
            )}
        </div>
    );
}

/** Свій акцентний колір (№296): готові кольори або будь-який свій; «Як у стилі» — скинути. */
const ACCENTS = [
    '#6b8afd',
    '#7678ed',
    '#ff7a55',
    '#3ee0a8',
    '#f2556b',
    '#ffc861',
    '#38bdf8',
    '#e879f9',
];

function AccentPicker() {
    const { auth } = usePage().props;
    const [color, setColor] = useState<string | null>(auth.user.accent ?? null);
    const save = (next: string | null) => {
        const previous = color;
        setColor(next);
        applyAccent(next);
        api('PUT', '/settings/accent', { color: next }).catch(() => {
            setColor(previous);
            applyAccent(previous);
            toast.error(tr('Не вдалося зберегти колір.'));
        });
    };

    return (
        <SettingsCard
            title={tr('Акцентний колір')}
            description={tr(
                'Колір кнопок, активних пунктів і посилань на всьому сайті й у застосунку.',
            )}
        >
            <div
                className="flex flex-wrap items-center gap-2"
                role="radiogroup"
                aria-label={tr('Акцентний колір')}
            >
                <button
                    type="button"
                    role="radio"
                    aria-checked={color === null}
                    onClick={() => save(null)}
                    className={cn(
                        'gc-ghost-btn',
                        color === null && 'text-[var(--gc-text)]',
                    )}
                >
                    {tr('Як у стилі')}
                </button>
                {ACCENTS.map((c) => (
                    <button
                        key={c}
                        type="button"
                        role="radio"
                        aria-checked={color === c}
                        aria-label={c}
                        onClick={() => save(c)}
                        className={cn(
                            'size-9 rounded-full transition',
                            color === c
                                ? 'ring-2 ring-[var(--gc-text)] ring-offset-2 ring-offset-[var(--gc-l1)]'
                                : 'hover:scale-105',
                        )}
                        style={{ background: c }}
                    />
                ))}
                <label className="gc-ghost-btn cursor-pointer">
                    <input
                        type="color"
                        value={color ?? '#6b8afd'}
                        // Під час вибору — лише попередній показ; зберігаємо, коли вікно кольору закрили.
                        onChange={(e) => {
                            setColor(e.target.value);
                            applyAccent(e.target.value);
                        }}
                        onBlur={(e) => save(e.target.value)}
                        className="size-5 cursor-pointer rounded border-0 bg-transparent p-0"
                        aria-label={tr('Свій колір')}
                    />
                    {tr('Свій')}
                </label>
            </div>
        </SettingsCard>
    );
}

/** Розклад темної теми (№231): з якої до якої години темна (місцевий час пристрою). */
function DarkSchedule() {
    const { auth } = usePage().props;
    const [from, setFrom] = useState(auth.user.theme_schedule?.from ?? '19:00');
    const [to, setTo] = useState(auth.user.theme_schedule?.to ?? '07:00');
    const save = (f: string, t: string) => {
        document.documentElement.dataset.darkFrom = f;
        document.documentElement.dataset.darkTo = t;
        applyTheme('schedule');
        api('PUT', '/settings/theme', {
            theme: 'schedule',
            dark_from: f,
            dark_to: t,
        }).catch(() => toast.error(tr('Не вдалося зберегти розклад.')));
    };

    return (
        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
                {tr('Темна з')}
                <input
                    type="time"
                    value={from}
                    onChange={(e) => {
                        setFrom(e.target.value);
                        save(e.target.value, to);
                    }}
                    className="gc-field h-10"
                />
            </label>
            <label className="flex items-center gap-2">
                {tr('до')}
                <input
                    type="time"
                    value={to}
                    onChange={(e) => {
                        setTo(e.target.value);
                        save(from, e.target.value);
                    }}
                    className="gc-field h-10"
                />
            </label>
        </div>
    );
}

/** Улюблена реакція: ставиться подвійним кліком чи дотиком. Діє одразу. */
function QuickReaction() {
    const [value, setValue] = useState(useQuickReaction());
    const choose = (emoji: string) => {
        const before = value;
        setValue(emoji);
        api('PUT', '/settings/reaction', { emoji })
            .then(() => router.reload({ only: ['auth'] }))
            .catch(() => {
                setValue(before);
                toast.error(tr('Не вдалося зберегти.'));
            });
    };

    return (
        <div className="gc-row pb-3">
            <SettingsSwitch
                icon={<SmilePlus />}
                label={tr('Реакція подвійним дотиком')}
                hint={tr('По повідомленню; ще раз — знімає.')}
                checked={value !== ''}
                onChange={(on) => choose(on ? '❤️' : '')}
            />
            {value !== '' && (
                <div
                    role="radiogroup"
                    aria-label={tr('Реакція подвійним дотиком')}
                    className="grid max-w-md grid-cols-8 gap-1 sm:pl-8"
                >
                    {REACTIONS.map((emoji) => (
                        <button
                            key={emoji}
                            type="button"
                            role="radio"
                            aria-checked={value === emoji}
                            aria-label={emoji}
                            onClick={() => choose(emoji)}
                            className={cn(
                                'grid h-11 place-items-center rounded-xl text-xl transition hover:bg-[var(--gc-l3)]',
                                value === emoji && 'bg-primary/20',
                            )}
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

/** Сніг новорічного сезону: рядок є, лише поки сезон триває; діє одразу, без «Зберегти». */
function SnowSwitch() {
    const snow = useSnow();
    if (!snow.available) return null;

    return (
        <SettingsSwitch
            label={tr('Падаючий сніг')}
            hint={tr('діє одразу; решта прикрас лишається')}
            checked={snow.on}
            onChange={snow.set}
        />
    );
}
