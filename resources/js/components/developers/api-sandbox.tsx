import { useState } from 'react';
import { tr } from '@/lib/i18n';

// Приклади відповідають DeveloperApiController::publicUser і publicPosts.
// Не запитуємо ключ і не надсилаємо дані з браузера.
export function ApiSandbox({ base }: { base: string }) {
    const [posts, setPosts] = useState(true);
    const [locked, setLocked] = useState(false);
    const username = locked ? 'luna' : 'mark';
    const path = `/api/developer/v1/public/users/${username}${posts ? '/posts?per_page=1' : ''}`;
    const card = {
        id: locked ? 42 : 21,
        username,
        name: locked ? 'Луна' : 'Марк',
        avatar_url: null,
        url: `${base}/u/${username}`,
    };
    const response = posts
        ? {
              data: [
                  {
                      id: 101,
                      body: tr('Хто сьогодні грає?'),
                      visibility: 'public',
                      url: `${base}/posts/101`,
                      created_at: '2026-12-12T17:00:00+00:00',
                      edited_at: null,
                  },
              ],
              next_cursor: null,
          }
        : {
              data: locked
                  ? { ...card, private: true }
                  : {
                        ...card,
                        about: null,
                        city: null,
                        verified: false,
                        plus: false,
                        playing: null,
                        created_at: '2026-01-10T12:00:00+00:00',
                    },
          };
    const unavailable = locked && posts;
    const field =
        'mt-1 block w-full rounded-xl border border-white/15 bg-[#171c2b] p-2.5 text-sm text-white';
    return (
        <section className="space-y-4 rounded-2xl border border-indigo-400/30 bg-[#101421] p-4 text-sm text-slate-200">
            <h3 className="font-display text-lg font-bold text-white">
                {tr('Пісочниця API')}
            </h3>
            <p>
                {tr(
                    'Змініть запит або профіль, щоб побачити приклад відповіді. Усі дані тестові. Запити на сервер не надсилаються.',
                )}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
                <label>
                    {tr('Запит')}
                    <select
                        className={field}
                        value={posts ? 'posts' : 'card'}
                        onChange={(e) => setPosts(e.target.value === 'posts')}
                    >
                        <option value="card">{tr('Картка профілю')}</option>
                        <option value="posts">{tr('Публічні дописи')}</option>
                    </select>
                </label>
                <label>
                    {tr('Профіль')}
                    <select
                        className={field}
                        value={username}
                        onChange={(e) => setLocked(e.target.value === 'luna')}
                    >
                        <option value="mark">{tr('Відкритий')} · @mark</option>
                        <option value="luna">{tr('Приватний')} · @luna</option>
                    </select>
                </label>
            </div>
            <pre className="rounded-xl bg-black/30 p-3 font-mono text-xs leading-5 break-all whitespace-pre-wrap text-sky-200">{`curl "${base}${path}" \\\n  -H "X-GameCon-Key: $GAMECON_KEY"`}</pre>
            <div aria-live="polite" className="space-y-2">
                <strong
                    className={
                        unavailable ? 'text-amber-300' : 'text-emerald-300'
                    }
                >
                    {unavailable ? '404 Not Found' : '200 OK'}
                </strong>
                {unavailable ? (
                    <p>
                        {tr(
                            'API не повертає дописи приватного профілю. Виберіть картку профілю, щоб побачити доступні поля.',
                        )}
                    </p>
                ) : (
                    <pre className="rounded-xl bg-black/30 p-3 font-mono text-xs leading-5 break-all whitespace-pre-wrap">
                        {JSON.stringify(response, null, 2)}
                    </pre>
                )}
            </div>
            <p className="text-xs leading-5 text-slate-300">
                {tr(
                    'Для запуску curl у терміналі збережіть публічний ключ у змінній GAMECON_KEY. Параметр per_page приймає від 1 до 50, типово 20.',
                )}
            </p>
        </section>
    );
}
