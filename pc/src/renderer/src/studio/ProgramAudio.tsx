import { AppWindow, Headphones, Plus, RefreshCw, Volume2, VolumeX, X } from 'lucide-react';
import { useState } from 'react';
import type { AudioApp } from '../../../preload';
import { MAX_AUDIO_APPS } from '../../../main/record-pure';
import { IconButton } from '@/components/ui';
import type { StudioEngine } from './engine';

export function ProgramPicker({ engine }: { engine: StudioEngine }) {
    const [apps, setApps] = useState<AudioApp[] | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState('');
    const mixer = engine.programs;
    const full = mixer.channels.size >= MAX_AUDIO_APPS;
    async function refresh() {
        setApps([]);
        setError('');
        setLoading(true);
        try {
            const list = await window.gamecon.studio.audioApps();
            setApps(list.sort((a, b) => a.name.localeCompare(b.name)));
        } catch {
            setError('Потрібна Windows x64 від збірки 20348 та активний пристрій відтворення.');
        } finally {
            setLoading(false);
        }
    }
    async function add(app: AudioApp) {
        try {
            await mixer.add(app);
            setApps(null);
        } catch {
            setError('Не вдалося додати канал. Запустіть звук у програмі й оновіть список.');
        }
    }
    return (
        <div className="mb-2 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold tracking-wide text-white/50 uppercase">Мікшер</span>
            <button type="button" disabled={full || engine.tracksLocked || mixer.busy} onClick={() => void refresh()}
                title={engine.tracksLocked ? 'Завершіть запис, щоб змінити доріжки' : 'До трьох каналів програм'}
                className="flex items-center gap-1 rounded-lg bg-indigo-500/20 px-2 py-1 text-xs text-indigo-200 disabled:opacity-40">
                <Plus size={13} /> Звук програми
            </button>
            {apps && (
                <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 backdrop-blur-sm">
                    <section role="dialog" aria-label="Звук програми" className="w-[440px] rounded-2xl bg-obsidian-solid p-5 shadow-2xl ring-1 ring-white/15">
                        <div className="flex items-center justify-between">
                            <h2 className="font-semibold">Звук програми</h2>
                            <div className="flex gap-1">
                                <IconButton label="Оновити" onClick={() => !loading && !mixer.busy && void refresh()}><RefreshCw size={15} /></IconButton>
                                <IconButton label="Закрити" onClick={() => !mixer.busy && setApps(null)}><X size={16} /></IconButton>
                            </div>
                        </div>
                        <p className="my-3 text-sm text-white/65">Оберіть до трьох програм. Їхні канали замінять загальний звук ПК у міксі. Для запису кожного окремо ввімкніть «Окремі доріжки звуку».</p>
                        <div className="max-h-72 space-y-1 overflow-auto">
                            {apps.map((app) => {
                                const added = mixer.channels.has(app.pid);
                                return (
                                    <button type="button" key={app.pid} disabled={added || mixer.busy || engine.tracksLocked}
                                        onClick={() => void add(app)} className="flex w-full items-center gap-3 rounded-xl bg-white/5 p-3 text-left text-sm hover:bg-indigo-500/20 disabled:opacity-45">
                                        <AppWindow size={17} className="text-indigo-300" />
                                        <span className="flex-1 truncate">{app.name}</span>
                                        <span className="text-xs text-white/55">{added ? 'Додано' : 'PID ' + app.pid}</span>
                                        {!added && <Plus size={15} />}
                                    </button>
                                );
                            })}
                        </div>
                        {error && <p role="alert" className="mt-2 text-sm text-rose-300">{error}</p>}
                        {!apps.length && !error && <p className="text-sm">{loading ? 'Пошук програм…' : 'Запустіть відтворення звуку й оновіть список.'}</p>}
                    </section>
                </div>
            )}
        </div>
    );
}

export function ProgramChannels({ engine }: { engine: StudioEngine }) {
    return (
        <>
            {Array.from(engine.programs.channels.values(), (channel) => {
                const { app, settings, ended } = channel;
                const name = app.name.replace(/\.exe$/i, '');
                const apply = () => { channel.apply(); engine.onChange(); };
                return (
                    <div key={app.pid} className="mb-1 flex items-center gap-2">
                        <span title={app.name + ' · PID ' + app.pid} className="w-28 truncate text-xs text-white/80">{ended ? name + ' · завершено' : name}</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                            <div className="h-full bg-gradient-to-r from-emerald-400 to-yellow-300" style={{ width: channel.level * 100 + '%' }} />
                        </div>
                        <input type="range" min={0} max={2} step={0.05} disabled={ended} value={settings.gain} aria-label={'Гучність: ' + name}
                            className="w-24 accent-indigo-400" onChange={(e) => { settings.gain = Number(e.target.value); apply(); }} />
                        <IconButton label={'Вимкнути звук: ' + name} active={settings.muted} onClick={() => { settings.muted = !settings.muted; apply(); }}>
                            {settings.muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                        </IconButton>
                        <IconButton label={'Слухати в навушниках: ' + name} active={settings.monitor} onClick={() => { settings.monitor = !settings.monitor; apply(); }}>
                            <Headphones size={14} />
                        </IconButton>
                        <button type="button" disabled={engine.tracksLocked} aria-label={'Видалити канал: ' + name}
                            title={engine.tracksLocked ? 'Завершіть запис, щоб змінити доріжки' : 'Видалити канал'}
                            className="rounded-lg p-2 text-white/60 hover:bg-white/10 disabled:opacity-30" onClick={() => engine.programs.remove(app.pid)}>
                            <X size={14} />
                        </button>
                    </div>
                );
            })}
            <p className="text-[11px] text-white/55">Звук ПК призупинено. Видаліть усі програми, щоб повернути його.</p>
        </>
    );
}
