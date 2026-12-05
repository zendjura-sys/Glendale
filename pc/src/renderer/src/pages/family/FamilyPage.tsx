import { Discussions } from '@/components/Discussions';
import { Mic, BookOpen, CalendarClock, CalendarDays, ClipboardCheck, Crown, FileText, Gavel, Handshake, History, MessagesSquare, Package, Scale, ScrollText, Settings, Trophy, Users, Wallet } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { Loading, PageHeader, money, useSite, when } from '@/components/kit';
import { useNav } from '@/lib/nav';
import { VoiceModule } from '@/modules/Voice';
import { Avatar } from '@/components/ui';
import { FamilyBank } from './Bank';
import { FamilyDiscipline, FamilyEvents, FamilyRating, FamilyWarehouse } from './Activity';
import { FamilyAudit, FamilyCharter, FamilyHistory, FamilyRelations, FamilyShifts, FamilyWiki } from './Info';
import { FamilyMembers } from './Members';
import { FamilyOverview } from './Overview';
import { FamilyQueue, FamilyReports } from './Reports';
import { FamilySettings } from './Settings';
import { FamilyHeroCard, SectionCards } from './SectionCards';
import type { SectionCard } from './SectionCards';
import type { FamilyShell } from './types';

type TabId = 'overview' | 'chat' | 'voice' | 'talk' | 'reports' | 'queue' | 'members' | 'bank' | 'events' | 'rating' | 'discipline' | 'warehouse' | 'shifts' | 'charter' | 'wiki' | 'relations' | 'history' | 'audit' | 'settings';

/**
 * Сім’я в програмі — повністю, як на сайті: обкладинка зі статистикою, розділи — бенто з карток-картинок,
 * що розкриваються на місці. Огляд під картками, коли жодна не розкрита. Розділи: огляд, звіти з доказами, перевірка, склад і заявки,
 * банк (виведення, депозити, ручні операції), події, рейтинг, дисципліна, склад речей, зміни,
 * статут, вікі, союзи й війни, історія, журнал дій і налаштування. Права — з сервера (can).
 */
export function FamilyPage({ slug, initialTab }: { slug: string; initialTab?: string }) {
    const [open, setOpen] = useState<TabId | null>(initialTab && initialTab !== 'overview' ? (initialTab as TabId) : null);
    const shell = useSite<FamilyShell>(`/f/${slug}`);
    const nav = useNav();
    const d = shell.data;
    if (!d) return <Loading error={shell.error} />;
    const { family, can, badges } = d;
    const p = d.pulse ?? {};
    const n = (count: number | undefined, note: string, otherwise: [string | null, string]): Pick<SectionCard, 'value' | 'note' | 'hot'> => (count ? { value: String(count), note, hot: true } : { value: otherwise[0], note: otherwise[1] });
    const tabs: (SectionCard & { id: TabId; show: boolean })[] = [
        // Спілкування — першими: чат і голос завжди під рукою.
        { id: 'chat', label: 'Чат', icon: MessagesSquare, wide: true, show: !!family.conversation_id, value: null, note: 'Розмова всієї сім’ї' },
        { id: 'voice', label: 'Голос', icon: Mic, wide: true, show: true, value: null, note: 'Голосові кімнати сім’ї' },
        { id: 'reports', label: 'Мої звіти', icon: FileText, wide: true, show: !!d.me, ...n(badges.my_pending, 'моїх звітів на перевірці', ['Подати', 'Звіт за роботу чи внесок']) },
        { id: 'queue', label: 'Перевірка', icon: ClipboardCheck, wide: true, show: !!can['reports.review'] || !!can['treasury.manage'], ...n(badges.queue, 'чекають рішення', ['0', 'Черга порожня']) },
        { id: 'bank', label: 'Банк', icon: Wallet, wide: true, show: !!d.me, value: family.treasury !== null ? money(family.treasury) : null, note: family.treasury !== null ? 'у скарбниці' : 'Баланс і виплати' },
        { id: 'members', label: 'Склад', icon: Users, show: true, ...n(badges.applications, 'нових заявок', [String(family.members_count), 'учасників']) },
        { id: 'events', label: 'Події', icon: CalendarDays, wide: true, show: family.sections.events, value: p.event ? when(p.event.starts_at) : null, note: p.event?.title ?? 'Подій не заплановано' },
        { id: 'shifts', label: 'Зміни', icon: CalendarClock, wide: true, show: family.sections.shifts && !!d.me, ...(p.shift ? { value: when(p.shift.starts_at), note: p.shift.title } : n(p.swaps, 'шукають заміну', [null, 'Змін для вас немає'])) },
        { id: 'warehouse', label: 'Склад речей', icon: Package, show: family.sections.warehouse && !!d.me, ...(badges.alerts ? n(badges.alerts, 'підозрілих рухів за добу', [null, '']) : n(p.low_stock, 'позицій закінчуються', ['Норма', 'Запасів вистачає'])) },
        { id: 'rating', label: 'Рейтинг', icon: Trophy, show: family.sections.rating, value: 'Топ', note: 'Хто найбільше вклався' },
        { id: 'discipline', label: 'Дисципліна', icon: Gavel, show: !!d.me, ...n(p.warns, 'діючих покарань у вас', ['Чисто', 'Покарань немає']) },
        { id: 'talk', label: 'Обговорення', icon: MessagesSquare, show: true, value: null, note: 'Теми й рішення сім’ї' },
        { id: 'charter', label: 'Статут', icon: Scale, show: true, value: p.charter ? String(p.charter) : null, note: p.charter ? 'редакцій статуту' : 'Статут ще не написано' },
        { id: 'wiki', label: 'Вікі', icon: BookOpen, show: !!d.me, value: String(p.wiki ?? 0), note: 'сторінок' },
        { id: 'relations', label: 'Союзи й війни', icon: Handshake, show: true, value: `${p.alliances ?? 0} / ${p.wars ?? 0}`, note: 'союзів / воєн' },
        { id: 'history', label: 'Історія', icon: History, show: true, value: 'Літопис', note: 'Важливі моменти сім’ї' },
        { id: 'audit', label: 'Журнал', icon: ScrollText, show: !!can['audit.view'], value: 'Журнал', note: 'Усі дії в сім’ї' },
        { id: 'settings', label: 'Налаштування', icon: Settings, show: !!can['settings.manage'], value: 'Доступи', note: 'Ранги й розділи' },
    ];
    // Ряди по 6 колонок завжди повні: бракує — ширшими стають ще й гарячі, потім решта.
    const cards = tabs.filter((t) => t.show);
    const units = () => cards.reduce((sum, c) => sum + (c.wide ? 2 : 1), 0);
    for (const c of [...cards.filter((c) => c.hot), ...cards]) {
        if (units() % 6 === 0) break;
        c.wide = true;
    }
    for (const c of [...cards].reverse()) {
        if (units() % 6 === 0) break;
        if (c.wide) c.wide = false;
    }
    const props = { slug, shell: d, reloadShell: shell.reload };
    return (
        <div className="flex h-full flex-col">
            <PageHeader
                title={
                    <span className="flex items-center gap-2">
                        {family.tag && <span className="text-neon-violet">[{family.tag}]</span>} {family.name}
                    </span>
                }
                subtitle={[d.me ? `${d.me.rank_title} · ${d.me.display}` : null, family.server?.name, `${family.members_count} учасників`, family.status_label].filter(Boolean).join(' · ')}
                image={family.logo_url ? <Avatar user={{ name: family.name, avatar_url: family.logo_url }} size={40} /> : <span className="grid h-10 w-10 place-items-center rounded-xl bg-neon-violet/20"><Crown size={18} /></span>}
            />
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5 pt-1">
                <div className="pc-family-stack">
                {d.hero && <FamilyHeroCard hero={d.hero} treasury={family.treasury} />}
                <SectionCards
                    cards={cards}
                    open={open}
                    onOpen={(id) => {
                        // Чат сім’ї — у месенджері програми, з усією історією.
                        if (id === 'chat' && family.conversation_id) return nav.go(`/messages/${family.conversation_id}`);
                        setOpen(id as TabId | null);
                    }}
                >
                    {open === 'voice' && <VoiceModule owner={{ type: 'family', id: family.id, title: `[${family.tag}] ${family.name}` }} />}
                    {open === 'reports' && <FamilyReports {...props} />}
                    {open === 'queue' && <FamilyQueue {...props} />}
                    {open === 'members' && <FamilyMembers {...props} />}
                    {open === 'bank' && <FamilyBank {...props} />}
                    {open === 'events' && <FamilyEvents {...props} />}
                    {open === 'rating' && <FamilyRating {...props} />}
                    {open === 'discipline' && <FamilyDiscipline {...props} />}
                    {open === 'warehouse' && <FamilyWarehouse {...props} />}
                    {open === 'shifts' && <FamilyShifts {...props} />}
                    {open === 'charter' && <FamilyCharter {...props} />}
                    {open === 'wiki' && <FamilyWiki {...props} />}
                    {open === 'relations' && <FamilyRelations {...props} />}
                    {open === 'history' && <FamilyHistory {...props} />}
                    {open === 'talk' && <Discussions subject={{ type: 'family', id: family.id }} />}
                    {open === 'audit' && <FamilyAudit {...props} />}
                    {open === 'settings' && <FamilySettings {...props} />}
                </SectionCards>
                </div>
                {!open && <FamilyOverview {...props} />}
            </div>
        </div>
    );
}

export type FamilyTabProps = { slug: string; shell: FamilyShell; reloadShell: () => Promise<void> };
