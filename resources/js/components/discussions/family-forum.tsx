import { Link } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { ArrowUpRight, Crown } from 'lucide-react';
import {
    CutoutBadge,
    CutoutCard,
    CutoutHeader,
} from '@/components/gc/cutout-card';
import { api } from '@/lib/api';
import { tr } from '@/lib/i18n';
import type { DiscussionCard } from './discussions';

export function FamilyForumLink() {
    const [topics, setTopics] = useState<{
        data: DiscussionCard[];
        total: number;
    }>();
    useEffect(() => {
        let current = true;
        void api<{ discussions: typeof topics }>(
            'GET',
            '/discussions/list?forum=families&sort=active',
        )
            .then(({ discussions }) => {
                if (current) setTopics(discussions);
            })
            .catch(() => {
                /* The forum remains reachable when its preview fails. */
            });
        return () => {
            current = false;
        };
    }, []);
    return (
        <Link href="/discussions?forum=families" className="block">
            <CutoutCard
                glow
                badge={
                    <CutoutBadge>
                        {tr('Теми')} · {topics?.total ?? '…'}
                    </CutoutBadge>
                }
            >
                <div className="px-4 pt-2 pb-4">
                    <CutoutHeader>
                        <Crown className="size-5 shrink-0 text-amber-400" />
                        <strong>GameCon Family</strong>
                    </CutoutHeader>
                    <p className="text-sm text-[var(--gc-text-2)]">
                        {tr('Взаємодопомога, партнерство та події між сім’ями')}
                    </p>
                    {topics?.data[0] && (
                        <p className="mt-2 truncate text-sm font-medium">
                            {topics.data[0].category_label} ·{' '}
                            {topics.data[0].title}
                        </p>
                    )}
                    <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold text-[var(--gc-accent)]">
                        {tr('Відкрити форум')}
                        <ArrowUpRight className="size-4" />
                    </span>
                </div>
            </CutoutCard>
        </Link>
    );
}
