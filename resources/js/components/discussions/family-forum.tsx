import { Link } from '@inertiajs/react';
import { useEffect, useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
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
            <span className="block px-5 pt-2 pb-5">
                <strong className="block text-xl leading-tight">
                    {tr('Форум сімей')}
                </strong>
                <span className="mt-2 block text-sm text-(--gc-text-2)">
                    {tr('Взаємодопомога, партнерство та події між сім’ями')}
                </span>
                {topics?.data[0] && (
                    <span className="mt-2 block truncate text-sm font-medium">
                        {topics.data[0].category_label} · {topics.data[0].title}
                    </span>
                )}
                <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-(--gc-accent)">
                    {tr('Відкрити форум')}
                    <ArrowUpRight className="size-4" />
                    {!!topics?.total && (
                        <span className="ml-1 text-(--gc-text-2)">
                            {topics.total}
                        </span>
                    )}
                </span>
            </span>
        </Link>
    );
}
