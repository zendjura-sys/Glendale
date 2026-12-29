import { Play } from 'lucide-react';
import { useState } from 'react';
import { tr } from '@/lib/i18n';

type Auth = 'none' | 'key' | 'oauth';

type Endpoint = {
    id: string;
    path: string;
    auth: Auth;
    hint: string;
    params?: { name: string; placeholder: string; query?: boolean }[];
};

// Лише читання (GET): консоль не змінює даних. Шляхи — routes/api.php, prefix developer/v1.
const ENDPOINTS: Endpoint[] = [
    {
        id: 'catalog',
        path: '/api/developer/v1/catalog',
        auth: 'none',
        hint: tr('Довідник API: версія, методи й дозволи. Без ключа.'),
    },
    {
        id: 'status',
        path: '/api/developer/v1/status',
        auth: 'none',
        hint: tr(
            'Стан API й вебхуків просто зараз — для вашого моніторингу. Без ключа.',
        ),
    },
    {
        id: 'public-app',
        path: '/api/developer/v1/public/app',
        auth: 'key',
        hint: tr('Ваш застосунок за публічним ключем.'),
    },
    {
        id: 'public-user',
        path: '/api/developer/v1/public/users/{username}',
        auth: 'key',
        hint: tr('Публічна картка профілю.'),
        params: [{ name: 'username', placeholder: 'mark' }],
    },
    {
        id: 'public-posts',
        path: '/api/developer/v1/public/users/{username}/posts',
        auth: 'key',
        hint: tr('Публічні записи профілю (per_page 1–50).'),
        params: [
            { name: 'username', placeholder: 'mark' },
            { name: 'per_page', placeholder: '5', query: true },
        ],
    },
    {
        id: 'me',
        path: '/api/developer/v1/me',
        auth: 'oauth',
        hint: tr('Людина, що дала доступ (дозвіл profile).'),
    },
    {
        id: 'friends',
        path: '/api/developer/v1/me/friends',
        auth: 'oauth',
        hint: tr('Друзі (дозвіл friends).'),
    },
    {
        id: 'notifications',
        path: '/api/developer/v1/me/notifications',
        auth: 'oauth',
        hint: tr('Сповіщення (дозвіл notifications).'),
    },
    {
        id: 'groups',
        path: '/api/developer/v1/groups',
        auth: 'oauth',
        hint: tr('Сім’ї, клани й спільноти людини (дозвіл groups).'),
    },
];

type Result = {
    status: number;
    statusText: string;
    ms: number;
    body: string;
    limit: string | null;
};

function buildPath(endpoint: Endpoint, values: Record<string, string>) {
    let path = endpoint.path;
    const query = new URLSearchParams();
    for (const param of endpoint.params ?? []) {
        const value = (values[param.name] ?? '').trim() || param.placeholder;
        if (param.query) query.set(param.name, value);
        else path = path.replace(`{${param.name}}`, encodeURIComponent(value));
    }
    const qs = query.toString();

    return qs ? `${path}?${qs}` : path;
}

/**
 * Пісочниця API: справжні GET-запити до API GameCon просто зі сторінки документації.
 * Ключ і токен живуть лише в цій вкладці (у пам’яті сторінки) й ідуть тільки на сервер GameCon.
 */
export function ApiSandbox({ base }: { base: string }) {
    const [id, setId] = useState('catalog');
    const [values, setValues] = useState<Record<string, string>>({});
    const [key, setKey] = useState('');
    const [token, setToken] = useState('');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState<Result | null>(null);
    const endpoint = ENDPOINTS.find((e) => e.id === id) ?? ENDPOINTS[0];
    const path = buildPath(endpoint, values);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (endpoint.auth === 'key' && key.trim())
        headers['X-GameCon-Key'] = key.trim();
    if (endpoint.auth === 'oauth' && token.trim())
        headers.Authorization = `Bearer ${token.trim()}`;
    const missing =
        (endpoint.auth === 'key' && !key.trim()) ||
        (endpoint.auth === 'oauth' && !token.trim());

    const send = async () => {
        setBusy(true);
        const started = performance.now();
        try {
            const response = await fetch(path, {
                headers,
                credentials: 'omit',
            });
            const raw = await response.text();
            let body = raw;
            try {
                body = JSON.stringify(JSON.parse(raw), null, 2);
            } catch {
                // Не JSON — показуємо як є.
            }
            setResult({
                status: response.status,
                statusText: response.statusText,
                ms: Math.round(performance.now() - started),
                body: body.length > 20000 ? `${body.slice(0, 20000)}\n…` : body,
                limit: response.headers.get('X-RateLimit-Remaining'),
            });
        } catch {
            setResult({
                status: 0,
                statusText: tr('Немає з’єднання'),
                ms: Math.round(performance.now() - started),
                body: '',
                limit: null,
            });
        } finally {
            setBusy(false);
        }
    };

    const curl = [
        `curl "${base}${path}"`,
        endpoint.auth === 'key' && '  -H "X-GameCon-Key: $GAMECON_KEY"',
        endpoint.auth === 'oauth' &&
            '  -H "Authorization: Bearer $GAMECON_TOKEN"',
    ]
        .filter(Boolean)
        .join(' \\\n');
    const field =
        'mt-1 block w-full rounded-xl border border-white/15 bg-[#171c2b] p-2.5 text-sm text-white placeholder:text-white/30';
    const ok = result !== null && result.status >= 200 && result.status < 300;

    return (
        <section className="space-y-4 rounded-2xl border border-indigo-400/30 bg-[#101421] p-4 text-sm text-slate-200">
            <div>
                <h3 className="font-display text-lg font-bold text-white">
                    {tr('Пісочниця API')}
                </h3>
                <p className="mt-1">
                    {tr(
                        'Справжні запити до API просто зі сторінки — лише читання. Ключ і токен не зберігаються: вони живуть, доки відкрита вкладка.',
                    )}
                </p>
            </div>
            <label className="block">
                {tr('Метод')}
                <select
                    className={field}
                    value={id}
                    onChange={(e) => {
                        setId(e.target.value);
                        setResult(null);
                    }}
                >
                    {ENDPOINTS.map((e) => (
                        <option key={e.id} value={e.id}>
                            GET {e.path.replace('/api/developer/v1', '')}
                        </option>
                    ))}
                </select>
                <span className="mt-1 block text-xs text-slate-400">
                    {tr(endpoint.hint)}
                </span>
            </label>
            {(endpoint.params?.length ?? 0) > 0 && (
                <div className="grid gap-3 sm:grid-cols-2">
                    {endpoint.params?.map((param) => (
                        <label key={param.name}>
                            {param.name}
                            <input
                                className={field}
                                value={values[param.name] ?? ''}
                                placeholder={param.placeholder}
                                onChange={(e) =>
                                    setValues({
                                        ...values,
                                        [param.name]: e.target.value,
                                    })
                                }
                            />
                        </label>
                    ))}
                </div>
            )}
            {endpoint.auth === 'key' && (
                <label className="block">
                    {tr('Публічний ключ застосунку')}
                    <input
                        className={field}
                        type="password"
                        autoComplete="off"
                        value={key}
                        placeholder="gcp_…"
                        onChange={(e) => setKey(e.target.value)}
                    />
                </label>
            )}
            {endpoint.auth === 'oauth' && (
                <label className="block">
                    {tr('OAuth-токен людини')}
                    <input
                        className={field}
                        type="password"
                        autoComplete="off"
                        value={token}
                        placeholder="…"
                        onChange={(e) => setToken(e.target.value)}
                    />
                </label>
            )}
            <pre className="rounded-xl bg-black/30 p-3 font-mono text-xs leading-5 break-all whitespace-pre-wrap text-sky-200">
                {curl}
            </pre>
            <div className="flex flex-wrap items-center gap-3">
                <button
                    type="button"
                    onClick={send}
                    disabled={busy || missing}
                    className="btn-glow inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold disabled:opacity-50"
                >
                    <Play className="size-4" />
                    {busy ? tr('Надсилаємо…') : tr('Надіслати запит')}
                </button>
                {missing && (
                    <span className="text-xs text-amber-300">
                        {endpoint.auth === 'key'
                            ? tr(
                                  'Потрібен публічний ключ — він є в картці вашого застосунку.',
                              )
                            : tr('Потрібен OAuth-токен з потрібним дозволом.')}
                    </span>
                )}
            </div>
            {result && (
                <div aria-live="polite" className="space-y-2">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                        <strong
                            className={
                                ok ? 'text-emerald-300' : 'text-amber-300'
                            }
                        >
                            {result.status || '—'} {result.statusText}
                        </strong>
                        <span className="text-xs text-slate-400">
                            {result.ms} {tr('мс')}
                        </span>
                        {result.limit !== null && (
                            <span className="text-xs text-slate-400">
                                {tr('Лишилось запитів: {n}', {
                                    n: result.limit,
                                })}
                            </span>
                        )}
                    </p>
                    {result.body && (
                        <pre className="max-h-96 overflow-auto rounded-xl bg-black/30 p-3 font-mono text-xs leading-5 break-all whitespace-pre-wrap">
                            {result.body}
                        </pre>
                    )}
                </div>
            )}
        </section>
    );
}
