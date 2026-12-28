import { ConnectionCheckButton } from '@/components/ConnectionCheck';
import { SoundCheckButton } from '@/components/SoundCheck';
import { HotkeyEditor } from '@/components/Hotkeys';
import { PartnerCard } from '@/components/CommunityTabs';
import { ArrowDown, ArrowUp, ExternalLink, LogOut, RotateCcw, Sparkles, X } from 'lucide-react';
import { GcIdCard } from '@/components/GcId';
import { ColorVisionPicker } from '@/components/ColorVision';
import { PcCopySettings } from '@/components/PcCopy';
import { ResetDefaults, SAVER } from '@/components/ResetDefaults';
import { TrashButton } from '@/components/Trash';
import { ThemePicker } from '@/components/ThemePicker';
import { ProfileSkinPicker } from '@/components/ProfileSkins';
import { PausePicker, PresencePicker } from '@/components/Presence';
import { ModeContext, MoreInGameCon, MyGameCon } from '@/components/MyGameCon';
import { availableModules, orderModules } from '@/modules/registry';
import { api } from '@/lib/api';
import { useState } from 'react';
import { canAutostart, useSettings } from '@/lib/layout';
import { useMe } from '@/lib/me';
import { useNav } from '@/lib/nav';
import { SocialSettings } from '@/components/ProfileSocial';
import type { ReactNode } from 'react';
import { useEscape } from '@/lib/escape';
import account from '@/assets/gcid/centers/account.svg';
import protect from '@/assets/gcid/centers/protect.svg';
import style from '@/assets/gcid/centers/style.svg';
import media from '@/assets/gcid/centers/media.svg';
import pc from '@/assets/gcid/centers/pc.svg';
import community from '@/assets/gcid/centers/community.svg';

/** Те, що змінюють на сайті: назви й центри — як у налаштуваннях там. */
const ON_SITE = {
    account: [
        ['Профіль', '/settings/profile'],
        ['Акаунт', '/settings/account'],
    ],
    protect: [
        ['Безпека', '/settings/security'],
        ['Приватність', '/settings/privacy-check'],
    ],
    community: [
        ['Сповіщення', '/settings/notifications'],
        ['Стрічка', '/settings/feed'],
    ],
} as const;

const SITE = 'https://gamecon.online';

/** Налаштування програми: які модулі показувати (лише з увімкнених розділів), оверлей у грі, автозапуск. */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
    const [settings, update] = useSettings();
    const nav = useNav();
    const { sections, plugins } = useMe();
    /** Після скидання вибір у «Центрі вигляду» перечитується з акаунта. */
    const [version, setVersion] = useState(0);
    useEscape(onClose);
    if (!settings) return null;
    const modules = availableModules(sections, plugins);
    const social = ['voice_status', 'profile_showcase', 'status_badge', 'profile_questions', 'watching_status'].some((k) => plugins?.[k]);
    const toggle = (id: string): void => update({ modules: settings.modules.includes(id) ? settings.modules.filter((m) => m !== id) : [...settings.modules, id] });
    const overlay = [
        ['auto', 'Авто: віджети поверх, коли граю'],
        ['always', 'Завжди поверх (повсякденний оверлей)'],
        ['off', 'Вимкнено'],
    ] as const;
    return (
        <div className="absolute inset-0 z-50 grid place-items-center bg-black/50 backdrop-blur-sm" onClick={onClose}>
            <div className="no-drag max-h-[90%] w-[640px] max-w-[92%] overflow-y-auto rounded-2xl bg-gc-pop p-5 ring-1 ring-ink/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-4 flex items-center">
                    <h2 className="flex-1 text-lg font-semibold">Налаштування</h2>
                    <button type="button" onClick={onClose} aria-label="Закрити" className="grid h-8 w-8 place-items-center rounded-lg text-ink/70 hover:bg-ink/10">
                        <X size={16} />
                    </button>
                </div>
                <Group mark={account} title="Центр керування акаунтом" brand="GC ID Account" first>
                    <GcIdCard />
                    <SiteLinks of="account" />
                    <PartnerCard />
                </Group>
                <Group mark={protect} title="Центр безпеки" brand="GC ID Protect">
                    <SiteLinks of="protect" />
                    <TrashButton />
                </Group>
                <Group mark={community} title="Ком’юніті-центр" brand="GC ID Community">
                    <Row title="Мережевий статус">
                        <PresencePicker />
                    </Row>
                    <Row title="Пауза сповіщень">
                        <PausePicker />
                    </Row>
                    {social && (
                        <Row title="Статус і вітрина" hint="Голосовий статус, «дивлюся» й «слухаю», вітрина з приватністю блоків, значок для Discord і Steam.">
                            <SocialSettings />
                        </Row>
                    )}
                    <SiteLinks of="community" />
                </Group>
                <Group key={version} mark={style} title="Центр вигляду" brand="GC ID Style">
                    <Row title="Скін профілю">
                        <ProfileSkinPicker />
                    </Row>
                    <Row title="Тема" hint="Студія ефіру, дзвінок і вікна поверх гри завжди темні.">
                        <ThemePicker />
                    </Row>
                    <Row title="Режим для дальтоників">
                        <ColorVisionPicker />
                    </Row>
                    <p className="text-xs text-ink/65">Готовий режим або свій набір розділів, плюс додаткові функції поверх. Той самий вибір, що на сайті й у телефоні.</p>
                    <MyGameCon />
                    <MoreInGameCon />
                    <ModeContext />
                    <Row title="Порядок розділів" hint="Як вам зручно — цей порядок однаковий у програмі, на сайті й у телефоні.">
                        <MenuOrder />
                    </Row>
                    <Row title="Модулі програми" hint="Лише розділи, увімкнені вам на GameCon. Обрані — у вікні й у режимі віджетів.">
                        <div className="grid grid-cols-2 gap-1.5">
                            {modules.map((m) => (
                                <label key={m.id} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 ring-1 ring-ink/5 hover:bg-ink/5">
                                    <input type="checkbox" checked={settings.modules.includes(m.id)} onChange={() => toggle(m.id)} className="accent-gc-accent" />
                                    <m.icon size={15} strokeWidth={1.6} className="text-ink/70" />
                                    <span className="text-sm">{m.title}</span>
                                </label>
                            ))}
                        </div>
                    </Row>
                </Group>
                <Group mark={media} title="Медіацентр" brand="GC ID Media">
                    <Row title="Мікрофон і динамік" hint="Чи чути вас у дзвінках і голосових кімнатах, через який мікрофон і навушники.">
                        <SoundCheckButton />
                    </Row>
                    <Row title="Зв’язок" hint="Де гальмує: у вас, у нас чи в дзвінках.">
                        <ConnectionCheckButton />
                    </Row>
                </Group>
                <Group mark={pc} title="Центр програми" brand="GC ID PC">
                    <Row title="Оверлей у грі">
                        <div className="space-y-1">
                            {overlay.map(([value, label]) => (
                                <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-ink/5">
                                    <input type="radio" name="overlay" checked={settings.overlay === value} onChange={() => update({ overlay: value })} className="accent-gc-accent" />
                                    <span className="text-sm">{label}</span>
                                </label>
                            ))}
                        </div>
                    </Row>
                    <Row title="Берегти батарею" hint="Без зарядки — менше руху й розмиття, фонові оновлення рідше. Дзвінки, ефір і запис працюють як завжди.">
                        <div className="space-y-1">
                            {(Object.keys(SAVER) as (keyof typeof SAVER)[]).map((value) => (
                                <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-ink/5">
                                    <input type="radio" name="saver" checked={settings.saver === value} onChange={() => update({ saver: value })} className="accent-gc-accent" />
                                    <span className="text-sm">{SAVER[value]}</span>
                                </label>
                            ))}
                        </div>
                    </Row>
                    <label className={`${canAutostart ? 'flex' : 'hidden'} cursor-pointer items-center gap-2.5 px-3 text-sm`}>
                        <input type="checkbox" checked={settings.launchAtLogin} onChange={(e) => update({ launchAtLogin: e.target.checked })} className="accent-gc-accent" />
                        Запускати разом із комп’ютером (у трей)
                    </label>
                </Group>
                <button type="button" onClick={() => (onClose(), window.dispatchEvent(new Event('gc-intro')))} className="mt-3 min-h-10 rounded-xl px-3 py-2 text-sm hover:bg-ink/5">
                    Пройти перші кроки ще раз
                </button>
                <Group title="Клавіші">
                    <HotkeyEditor />
                </Group>
                {plugins?.pc_copy && (
                    <Group title="Переїзд на інший комп’ютер">
                        <Row title="Копія налаштувань" hint="Сцени студії, клавіші й вигляд — у вашому акаунті. Ключі трансляцій і паролі не копіюються.">
                            <PcCopySettings />
                        </Row>
                    </Group>
                )}
                <ResetDefaults settings={settings} update={update} onDone={() => setVersion((v) => v + 1)} />
                <button
                    type="button"
                    onClick={() => {
                        onClose();
                        nav.go('/changelog');
                    }}
                    className="mt-5 flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm hover:bg-ink/5"
                >
                    <Sparkles size={15} /> Що нового
                </button>
                <button type="button" onClick={() => void window.gamecon.session.logout()} className="mt-1 flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-300 hover:bg-rose-500/10">
                    <LogOut size={15} /> Вийти з акаунта
                </button>
            </div>
        </div>
    );
}

/** Група налаштувань: підпис капсом і картка з рядками — як на сайті й у застосунку. */
/** Свій порядок розділів: стрілками вгору/вниз, зберігається на сервері (спільний із сайтом і застосунком). */
function MenuOrder() {
    const { me, sections, plugins, reload } = useMe();
    const [busy, setBusy] = useState(false);
    const seen = new Set<string>();
    const items = orderModules(availableModules(sections, plugins), me?.menu_order).filter((m) => m.section && !seen.has(m.section) && seen.add(m.section));
    const save = async (order: string[]) => {
        setBusy(true);
        try {
            await api('PUT', '/api/v1/site/settings/navigation/order', { order });
            await reload();
        } finally {
            setBusy(false);
        }
    };
    const move = (index: number, by: number) => {
        const keys = items.map((m) => m.section as string);
        const [key] = keys.splice(index, 1);
        keys.splice(index + by, 0, key);
        void save(keys);
    };
    return (
        <div className={busy ? 'pointer-events-none opacity-60' : undefined}>
            <ol className="space-y-1">
                {items.map((m, i) => (
                    <li key={m.id} className="flex items-center gap-2.5 rounded-xl px-3 py-1.5 ring-1 ring-ink/5">
                        <span className="w-4 text-right text-xs text-ink/65 tabular-nums">{i + 1}</span>
                        <m.icon size={15} strokeWidth={1.75} className="text-gc-accent" />
                        <span className="flex-1 text-sm">{m.title}</span>
                        <button type="button" aria-label="Вище" disabled={i === 0} onClick={() => move(i, -1)} className="grid size-7 place-items-center rounded-lg text-ink/70 hover:bg-ink/10 disabled:opacity-25">
                            <ArrowUp size={14} />
                        </button>
                        <button type="button" aria-label="Нижче" disabled={i === items.length - 1} onClick={() => move(i, 1)} className="grid size-7 place-items-center rounded-lg text-ink/70 hover:bg-ink/10 disabled:opacity-25">
                            <ArrowDown size={14} />
                        </button>
                    </li>
                ))}
            </ol>
            <button type="button" onClick={() => void save([])} className="mt-2 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs text-ink/70 hover:bg-ink/10">
                <RotateCcw size={13} /> За замовчуванням
            </button>
        </div>
    );
}

/** Центри налаштувань: ті самі назви й знаки, що на сайті й у телефоні. Група без знака — дрібний розділ програми. */
function Group({ title, brand, mark, first, children }: { title: string; brand?: string; mark?: string; first?: boolean; children: ReactNode }) {
    return (
        <section className={first ? '' : 'mt-6'}>
            <h3 className="mb-2 flex items-center gap-2.5 px-1 text-[13px] font-semibold text-ink/70">
                {mark && <img src={mark} alt="" draggable={false} className="size-8 shrink-0" />}
                <span>
                    <span className={brand ? 'block text-[15px] text-ink' : ''}>{title}</span>
                    {brand && <span className="block text-xs font-medium">{brand}</span>}
                </span>
            </h3>
            <div className="space-y-4 rounded-2xl bg-ink/[0.025] p-3.5 ring-1 ring-ink/5">{children}</div>
        </section>
    );
}

/** Сторінки налаштувань, спільні з сайтом і телефоном: відкриваються в браузері. */
function SiteLinks({ of }: { of: keyof typeof ON_SITE }) {
    return (
        <div className="grid grid-cols-2 gap-1.5">
            {ON_SITE[of].map(([label, path]) => (
                <button
                    key={path}
                    type="button"
                    title="Відкриється в браузері"
                    onClick={() => window.open(SITE + path)}
                    className="flex min-h-10 items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm ring-1 ring-ink/5 hover:bg-ink/5"
                >
                    {label}
                    <ExternalLink size={13} className="shrink-0 text-ink/65" />
                </button>
            ))}
        </div>
    );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <div>
            <h4 className="mb-1 text-sm font-semibold">{title}</h4>
            {hint && <p className="mb-2 text-xs text-ink/65">{hint}</p>}
            {children}
        </div>
    );
}
