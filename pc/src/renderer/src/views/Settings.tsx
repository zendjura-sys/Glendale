import { LogOut, X } from 'lucide-react';
import { GcIdCard } from '@/components/GcId';
import { ColorVisionPicker } from '@/components/ColorVision';
import { ProfileSkinPicker } from '@/components/ProfileSkins';
import { PresencePicker } from '@/components/Presence';
import { ModeContext, MoreInGameCon, MyGameCon } from '@/components/MyGameCon';
import { availableModules } from '@/modules/registry';
import { useSettings } from '@/lib/layout';
import { useMe } from '@/lib/me';
import { SocialSettings } from '@/components/ProfileSocial';
import type { ReactNode } from 'react';

/** Налаштування програми: які модулі показувати (лише з увімкнених розділів), оверлей у грі, автозапуск. */
export function SettingsPanel({ onClose }: { onClose: () => void }) {
    const [settings, update] = useSettings();
    const { sections, plugins } = useMe();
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
            <div className="no-drag max-h-[90%] w-[640px] max-w-[92%] overflow-y-auto rounded-2xl bg-obsidian-solid/95 p-5 ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
                <div className="mb-4 flex items-center">
                    <h2 className="flex-1 text-lg font-semibold">Налаштування</h2>
                    <button type="button" onClick={onClose} aria-label="Закрити" className="grid h-8 w-8 place-items-center rounded-lg text-white/60 hover:bg-white/10">
                        <X size={16} />
                    </button>
                </div>
                <Group title="Акаунт" first>
                    <GcIdCard />
                    <Row title="Мережевий статус">
                        <PresencePicker />
                    </Row>
                </Group>
                <Group title="Моя сторінка">
                    <Row title="Скін профілю">
                        <ProfileSkinPicker />
                    </Row>
                    {social && (
                        <Row title="Статус і вітрина" hint="Голосовий статус, «дивлюся» й «слухаю», вітрина з приватністю блоків, значок для Discord і Steam.">
                            <SocialSettings />
                        </Row>
                    )}
                </Group>
                <Group title="Вигляд">
                    <Row title="Режим для дальтоників">
                        <ColorVisionPicker />
                    </Row>
                </Group>
                <Group title="Мій GameCon">
                    <p className="text-xs text-white/40">Готовий режим або свій набір розділів, плюс додаткові функції поверх. Той самий вибір, що на сайті й у телефоні.</p>
                    <MyGameCon />
                    <MoreInGameCon />
                    <ModeContext />
                    <Row title="Модулі програми" hint="Лише розділи, увімкнені вам на GameCon. Обрані — у вікні й у режимі віджетів.">
                        <div className="grid grid-cols-2 gap-1.5">
                            {modules.map((m) => (
                                <label key={m.id} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 ring-1 ring-white/5 hover:bg-white/5">
                                    <input type="checkbox" checked={settings.modules.includes(m.id)} onChange={() => toggle(m.id)} className="accent-[#22d3ee]" />
                                    <m.icon size={15} strokeWidth={1.6} className="text-white/60" />
                                    <span className="text-sm">{m.title}</span>
                                </label>
                            ))}
                        </div>
                    </Row>
                </Group>
                <Group title="Програма">
                    <Row title="Оверлей у грі">
                        <div className="space-y-1">
                            {overlay.map(([value, label]) => (
                                <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2 hover:bg-white/5">
                                    <input type="radio" name="overlay" checked={settings.overlay === value} onChange={() => update({ overlay: value })} className="accent-[#a855f7]" />
                                    <span className="text-sm">{label}</span>
                                </label>
                            ))}
                        </div>
                    </Row>
                    <label className="flex cursor-pointer items-center gap-2.5 px-3 text-sm">
                        <input type="checkbox" checked={settings.launchAtLogin} onChange={(e) => update({ launchAtLogin: e.target.checked })} className="accent-[#22d3ee]" />
                        Запускати разом із Windows (у трей)
                    </label>
                    <p className="px-3 text-xs text-white/40">Ctrl+K — пошук і дії · Ctrl+Shift+G — показати GameCon · Ctrl+Shift+O — режим віджетів · Ctrl+Shift+S — скриншот гри в альбом · Ctrl+Shift+M — мікрофон</p>
                </Group>
                <button type="button" onClick={() => void window.gamecon.session.logout()} className="mt-5 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-rose-300 hover:bg-rose-500/10">
                    <LogOut size={15} /> Вийти з акаунта
                </button>
            </div>
        </div>
    );
}

/** Група налаштувань: підпис капсом і картка з рядками — як на сайті й у застосунку. */
function Group({ title, first, children }: { title: string; first?: boolean; children: ReactNode }) {
    return (
        <section className={first ? '' : 'mt-6'}>
            <h3 className="mb-2 px-1 text-[11px] font-semibold tracking-wider text-white/45 uppercase">{title}</h3>
            <div className="space-y-4 rounded-2xl bg-white/[0.025] p-3.5 ring-1 ring-white/5">{children}</div>
        </section>
    );
}

function Row({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
    return (
        <div>
            <h4 className="mb-1 text-sm font-semibold">{title}</h4>
            {hint && <p className="mb-2 text-xs text-white/40">{hint}</p>}
            {children}
        </div>
    );
}
