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
    // Порожній форум не займає місця в лобі.
    const topic = topics?.data[0];
    if (!topic) return null;

    return (
        <Link href="/discussions?forum=families" className="block">
            <span className="block px-5 pt-2 pb-5">
                <strong className="line-clamp-2 text-xl leading-tight">
                    {topic.title}
                </strong>
                <span className="mt-1.5 block text-sm text-(--gc-text-2)">
                    {topic.category_label}
                </span>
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
