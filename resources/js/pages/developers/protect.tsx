import { Head, Link } from '@inertiajs/react';
import { Download, FileKey2, KeyRound, Lock, ShieldCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import { GcIdShield } from '@/components/gc/gc-id';
import { formatDate } from '@/lib/format';
import { tr } from '@/lib/i18n';

type Level = {
    key: string;
    label: string;
    days: number;
    bits: number;
    needs: string;
    policy: string;
};

function Code({ children }: { children: string }) {
    return (
        <pre className="overflow-x-auto rounded-xl bg-black/40 p-3 font-mono text-xs leading-relaxed text-white/80">
            {children}
        </pre>
    );
}

function Section({
    icon,
    title,
    children,
}: {
    icon: ReactNode;
    title: string;
    children: ReactNode;
}) {
    return (
        <section className="gc-solid space-y-3 rounded-2xl p-5">
            <h2 className="flex items-center gap-2 font-display text-lg font-bold text-(color:--gc-text-primary)">
                {icon}
                {title}
            </h2>
            {children}
        </section>
    );
}

/** GC ID Protect Certification — центр сертифікації GameCon: рівні, ланцюг, як отримати й використати сертифікат. */
export default function Protect({
    ready,
    root_fingerprint,
    service,
    policy,
    levels,
    developers,
}: {
    ready: boolean;
    root_fingerprint: string | null;
    service: { serial: string; not_after: string } | null;
    policy: string;
    levels: Level[];
    developers: boolean;
}) {
    const text = 'text-sm text-(color:--gc-text-secondary)';

    return (
        <>
            <Head title="GC ID Protect Certification" />
            <div className="mx-auto max-w-4xl space-y-4 py-4">
                <header className="flex flex-wrap items-center gap-4">
                    <GcIdShield className="h-16" />
                    <div className="min-w-0 flex-1">
                        <h1 className="font-display text-3xl font-bold text-(color:--gc-text-primary)">
                            GC ID Protect Certification
                        </h1>
                        <p className={`mt-1 max-w-2xl ${text}`}>
                            {tr(
                                'Власний центр сертифікації GameCon. Застосунок отримує сертифікат потрібного рівня захисту — і GameCon шифрує ним дані людей, які передає застосунку. Розшифрувати їх може лише власник приватного ключа.',
                            )}
                        </p>
                    </div>
                    {developers && (
                        <Link
                            href="/developers"
                            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90"
                        >
                            {tr('Отримати сертифікат')}
                        </Link>
                    )}
                </header>

                <div className="grid gap-3 sm:grid-cols-3">
                    {levels.map((l) => (
                        <div
                            key={l.key}
                            className="gc-solid space-y-1.5 rounded-2xl p-4"
                        >
                            <p className="flex items-center gap-1.5 font-semibold text-(color:--gc-text-primary)">
                                <ShieldCheck className="size-4 text-primary" />
                                {tr(l.label)}
                            </p>
                            <p className={text}>
                                {tr('RSA від {bits} біт · діє {days} днів', {
                                    bits: l.bits,
                                    days: l.days,
                                })}
                            </p>
                            <p className="text-xs text-(color:--gc-text-secondary)">
                                {tr(l.needs)}
                            </p>
                            <p className="font-mono text-[10px] break-all text-(color:--gc-text-secondary) opacity-70">
                                {l.policy}
                            </p>
                        </div>
                    ))}
                </div>

                <Section
                    icon={<FileKey2 className="size-5 text-primary" />}
                    title={tr('Ланцюг довіри')}
                >
                    <p className={text}>
                        {tr(
                            'GC ID Protect Root CA → GC ID Protect Issuing CA → сертифікат застосунку. Рівень захисту записано в політиці сертифіката ({policy}.1/.2/.3).',
                            { policy },
                        )}
                    </p>
                    {ready ? (
                        <>
                            <div className="flex flex-wrap gap-2">
                                {(
                                    [
                                        ['root.crt', tr('Кореневий')],
                                        ['issuing.crt', tr('Видавничий')],
                                        ['chain.pem', tr('Увесь ланцюг')],
                                        [
                                            'gamecon.crt',
                                            tr('Сертифікат GameCon'),
                                        ],
                                    ] as const
                                ).map(([file, label]) => (
                                    <a
                                        key={file}
                                        href={`/gcid-protect/${file}`}
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.07] px-3 py-1.5 text-sm text-(color:--gc-text-primary) hover:bg-white/[0.12]"
                                    >
                                        <Download className="size-4" />
                                        {tr(label)}
                                    </a>
                                ))}
                            </div>
                            {root_fingerprint && (
                                <p className="font-mono text-xs break-all text-(color:--gc-text-secondary)">
                                    Root SHA-256: {root_fingerprint}
                                </p>
                            )}
                            {service && (
                                <p className="text-xs text-(color:--gc-text-secondary)">
                                    {tr(
                                        'Сертифікат GameCon для підпису: {serial}, до {date}',
                                        {
                                            serial: service.serial,
                                            date: formatDate(service.not_after),
                                        },
                                    )}
                                </p>
                            )}
                        </>
                    ) : (
                        <p className="text-sm text-amber-300">
                            {tr(
                                'Центр сертифікації ще запускається — сертифікати з’являться найближчим часом.',
                            )}
                        </p>
                    )}
                </Section>

                <Section
                    icon={<KeyRound className="size-5 text-primary" />}
                    title={tr('Як отримати сертифікат')}
                >
                    <ol className={`list-decimal space-y-1 pl-5 ${text}`}>
                        <li>
                            {tr(
                                'Створіть ключ і запит у себе. CN — Client ID застосунку. Приватний ключ нікуди не надсилайте.',
                            )}
                        </li>
                        <li>
                            {tr(
                                'У порталі розробника → застосунок → GC ID Protect Certification: оберіть рівень і вставте CSR.',
                            )}
                        </li>
                        <li>
                            {tr(
                                'Завантажте сертифікат з ланцюгом. Перед закінченням строку випустіть новий — одночасно чинних може бути до трьох.',
                            )}
                        </li>
                    </ol>
                    <Code>{`openssl req -new -newkey rsa:3072 -nodes -keyout app.key \\
  -subj "/CN=<Client ID>" -out app.csr`}</Code>
                </Section>

                <Section
                    icon={<Lock className="size-5 text-primary" />}
                    title={tr('Зашифровані дані')}
                >
                    <p className={text}>
                        {tr(
                            'Профіль людини: GET /api/developer/v1/userinfo із заголовком X-GameCon-Protect: seal. У вебхуках — увімкніть шифрування в порталі, і замість data прийде sealed. Формат — стандартний JWE (RSA-OAEP + A256GCM), kid — номер сертифіката.',
                        )}
                    </p>
                    <Code>{`// Node.js: npm i jose
import { compactDecrypt, importPKCS8 } from 'jose';
const key = await importPKCS8(fs.readFileSync('app.key', 'utf8'), 'RSA-OAEP');
const { plaintext } = await compactDecrypt(body.sealed, key);
const data = JSON.parse(new TextDecoder().decode(plaintext));`}</Code>
                    <Code>{`# Python: pip install jwcrypto
from jwcrypto import jwk, jwe
key = jwk.JWK.from_pem(open('app.key', 'rb').read())
token = jwe.JWE(); token.deserialize(body['sealed'], key=key)
data = json.loads(token.payload)`}</Code>
                </Section>

                <Section
                    icon={<ShieldCheck className="size-5 text-primary" />}
                    title={tr('Підпис GameCon і стан сертифіката')}
                >
                    <p className={text}>
                        {tr(
                            'Кожен вебхук підписано сертифікатом GameCon: X-GameCon-Protect-Signature = rsa-sha256 від «мітка часу.тіло». Перевіряється сертифікатом gamecon.crt без спільного секрету. Стан будь-якого сертифіката — GET /gcid-protect/status/<номер> (відповідь теж підписано).',
                        )}
                    </p>
                    <Code>{`import { createVerify } from 'node:crypto';
const sig = req.headers['x-gamecon-protect-signature'].slice('rsa-sha256='.length);
const ok = createVerify('sha256')
  .update(req.headers['x-gamecon-timestamp'] + '.' + rawBody)
  .verify(fs.readFileSync('gamecon.crt'), sig, 'base64');`}</Code>
                </Section>
            </div>
        </>
    );
}
