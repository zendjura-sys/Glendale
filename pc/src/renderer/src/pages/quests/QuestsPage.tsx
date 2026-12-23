import { Flame, Target } from 'lucide-react';
import { Card, Loading, PageHeader, StatTile, useSite } from '@/components/kit';
import { useQuests } from '@/modules/Quests';

type Level = { level: number; title: string; xp: number; level_xp: number; next_xp: number };

/** «Завдання»: дня й тижня поруч, угорі рівень і очки сезону. */
export function QuestsPage() {
    const { data, error, daily, weekly, done, list } = useQuests();
    const level = useSite<Level>('/level');
    const l = level.data;
    return (
        <div className="flex h-full flex-col">
            <PageHeader title="Завдання" subtitle="Щодня й щотижня: виконуйте й забирайте XP" />
            <div className="min-h-0 flex-1 overflow-y-auto p-5 pt-1">
                {!data ? (
                    <Loading error={error} id="quests.QuestsPage" like="quests" />
                ) : (
                    <div className="mx-auto max-w-[1040px] space-y-4">
                        <div className="grid grid-cols-3 gap-3">
                            <StatTile accent label={l ? `Рівень · ${l.title}` : 'Рівень'} value={l?.level ?? '…'} hint={l ? `${l.xp} з ${l.next_xp} XP` : undefined} />
                            <StatTile label="Виконано сьогодні" value={`${done} з ${daily.length}`} />
                            <StatTile label="Очки сезону" value={data.season?.me?.points ?? 0} hint={data.season?.me?.place ? `${data.season.me.place} місце` : undefined} />
                        </div>
                        <div className="grid grid-cols-2 items-start gap-4 max-[900px]:grid-cols-1">
                            <Card
                                title={
                                    <span className="flex items-center gap-2">
                                        <Target size={15} /> Сьогодні
                                    </span>
                                }
                            >
                                <ul>{list(daily, false)}</ul>
                            </Card>
                            {weekly.length > 0 && (
                                <Card
                                    title={
                                        <span className="flex items-center gap-2">
                                            <Flame size={15} /> Виклики тижня
                                        </span>
                                    }
                                >
                                    <ul>{list(weekly, true)}</ul>
                                </Card>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
