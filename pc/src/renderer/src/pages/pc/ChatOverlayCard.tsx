import { useHotkeyLabel } from '@/components/Hotkeys';
import { Eye, MessagesSquare } from 'lucide-react';
import { Button, Card, Select } from '@/components/kit';
import type { ChatKind, ChatOverlaySettings } from '../../../../preload';

const KINDS: [ChatKind, string][] = [
    ['family', 'Сім’я'],
    ['clan', 'Клан'],
    ['direct', 'Особисті'],
];

/** «Чати поверх гри»: які чати, де на екрані, що приховати й коли мовчати. */
export function ChatOverlayCard({ value: s, onChange }: { value: ChatOverlaySettings; onChange: (next: ChatOverlaySettings) => void }) {
    const replyKey = useHotkeyLabel('reply');
    const set = (patch: Partial<ChatOverlaySettings>): void => onChange({ ...s, ...patch });
    const check = (key: 'on' | 'hideText' | 'quietFocus' | 'quietStreamer', label: string, hint?: string) => (
        <label className="flex cursor-pointer items-start gap-3 py-1.5">
            <input type="checkbox" checked={s[key]} onChange={(e) => set({ [key]: e.target.checked })} className="mt-1 accent-gc-accent" />
            <span>
                <span className="block text-sm">{label}</span>
                {hint && <span className="block text-xs text-white/65">{hint}</span>}
            </span>
        </label>
    );
    return (
        <Card
            title={
                <span className="flex items-center gap-2">
                    <MessagesSquare size={15} /> Чати поверх гри
                </span>
            }
            actions={
                <Button small onClick={() => void window.gamecon.chatOverlay.preview()}>
                    <Eye size={14} /> Показати зразок
                </Button>
            }
        >
            {check('on', 'Показувати нові повідомлення в грі', `Самі зникають, мишу й клавіатуру не займають.${replyKey ? ` Відповісти: ${replyKey}.` : ''}`)}
            {s.on && (
                <>
                    <p className="mt-2 mb-1.5 text-xs text-white/70">З яких чатів</p>
                    <div className="flex flex-wrap gap-1.5">
                        {KINDS.map(([k, label]) => (
                            <button
                                key={k}
                                type="button"
                                aria-pressed={s.kinds.includes(k)}
                                onClick={() => set({ kinds: s.kinds.includes(k) ? s.kinds.filter((x) => x !== k) : [...s.kinds, k] })}
                                className={`h-8 rounded-xl px-3 text-[13px] ring-1 ${s.kinds.includes(k) ? 'bg-gc-accent/15 text-gc-accent ring-gc-accent/40' : 'text-white/70 ring-white/10'}`}
                            >
                                {label}
                            </button>
                        ))}
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-2">
                        <Select aria-label="Місце на екрані" value={s.corner} onChange={(e) => set({ corner: e.target.value as ChatOverlaySettings['corner'] })}>
                            <option value="tl">Угорі ліворуч</option>
                            <option value="tr">Угорі праворуч</option>
                            <option value="bl">Унизу ліворуч</option>
                            <option value="br">Унизу праворуч</option>
                        </Select>
                        <Select aria-label="Скільки показувати" value={s.seconds} onChange={(e) => set({ seconds: Number(e.target.value) })}>
                            {[5, 8, 12, 20].map((n) => (
                                <option key={n} value={n}>
                                    Показувати {n} с
                                </option>
                            ))}
                        </Select>
                    </div>
                    <label className="mt-2 flex items-center gap-2 text-xs text-white/65">
                        Видимість {Math.round(s.opacity * 100)}%
                        <input type="range" min={30} max={100} value={Math.round(s.opacity * 100)} onChange={(e) => set({ opacity: Number(e.target.value) / 100 })} className="flex-1 accent-gc-accent" />
                    </label>
                    <div className="mt-2">
                        {check('hideText', 'Не показувати текст', 'Лише від кого прийшло.')}
                        {check('quietFocus', 'Мовчати під час «Не турбувати» в грі', 'Якщо «Не турбувати» ввімкнули ви самі, повідомлень у грі не буде завжди.')}
                        {check('quietStreamer', 'Мовчати в режимі стримера', 'Якщо зняти позначку, буде лише «Нове повідомлення» без імені й тексту.')}
                    </div>
                </>
            )}
            <p className="mt-3 rounded-xl bg-white/[0.04] p-3 text-xs leading-relaxed text-white/70">
                Працює, коли гра йде у вікні без рамки. В ексклюзивному повноекранному режимі Windows не показує інші вікна поверх гри: перемкніть режим екрана в налаштуваннях гри. GameCon нічого не вставляє в гру й не
                читає її пам’ять, це звичайне вікно Windows. Приглушені чати й заблоковані люди не з’являються, а текст зникаючих повідомлень не показуємо.
            </p>
        </Card>
    );
}
