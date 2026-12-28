import { useForm } from '@inertiajs/react';
import { UserPlus } from 'lucide-react';

import { cn } from '@/lib/utils';

import { tr } from '@/lib/i18n';

import { btn, input } from '@/components/clans/page/shared';

export function JoinForm({
    base,
    questions,
}: {
    base: string;
    questions: string[];
}) {
    const form = useForm({ note: '', answers: questions.map(() => '') });

    return (
        <form
            className="gc-solid w-full basis-full space-y-2 rounded-2xl p-3"
            onSubmit={(event) => {
                event.preventDefault();
                form.post(`${base}/join`, { preserveScroll: true });
            }}
        >
            {questions.map((question, index) => (
                <label
                    key={`${index}-${question}`}
                    className="block text-xs text-white/55"
                >
                    {question}
                    <input
                        value={form.data.answers[index] ?? ''}
                        maxLength={300}
                        onChange={(event) => {
                            const next = [...form.data.answers];
                            next[index] = event.target.value;
                            form.setData('answers', next);
                        }}
                        className={cn(input, 'mt-1')}
                        required
                    />
                </label>
            ))}
            <input
                value={form.data.note}
                maxLength={500}
                onChange={(event) => form.setData('note', event.target.value)}
                placeholder={tr('Кілька слів про себе (необов’язково)')}
                className={input}
            />
            {form.errors.answers && (
                <p className="text-xs text-red-400">{form.errors.answers}</p>
            )}
            <button type="submit" disabled={form.processing} className={btn}>
                <UserPlus className="size-4" /> {tr('Подати заявку')}
            </button>
        </form>
    );
}
