import { AtSign, Cake, User } from 'lucide-react';
import { AuthField } from '@/components/auth/auth-field';
import InputError from '@/components/input-error';
import { tr } from '@/lib/i18n';

type Errors = Partial<Record<string, string>>;

/** Найпізніша дата народження, з якою можна створити GC ID (з 13 років). */
export function latestBirthday(minAge = 13): string {
    const d = new Date();
    d.setFullYear(d.getFullYear() - minAge);

    return d.toISOString().slice(0, 10);
}

/** Нік GC ID: адреса сторінки gamecon.online/нік — латиниця, цифри, крапка й «_». */
export function GcIdUsername({
    errors,
    defaultValue,
    tabIndex,
}: {
    errors: Errors;
    defaultValue?: string;
    tabIndex?: number;
}) {
    return (
        <div className="grid gap-1.5">
            <AuthField
                icon={AtSign}
                label={tr('Нік (адреса сторінки)')}
                id="username"
                name="username"
                defaultValue={defaultValue}
                minLength={3}
                maxLength={32}
                pattern="[A-Za-z][A-Za-z0-9_.]*[A-Za-z0-9]"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                tabIndex={tabIndex}
            />
            <p className="px-4 text-[12px] text-white/40">
                {tr('gamecon.online/{nick} — латиниця, цифри, крапка й «_».', {
                    nick: defaultValue || tr('нік'),
                })}
            </p>
            <InputError message={errors.username} />
        </div>
    );
}

export function GcIdNames({
    errors,
    first,
    last,
    tabIndex = 1,
}: {
    errors: Errors;
    first?: string;
    last?: string;
    tabIndex?: number;
}) {
    return (
        <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
                <AuthField
                    icon={User}
                    label={tr("Ім'я")}
                    id="first_name"
                    name="first_name"
                    defaultValue={first}
                    required
                    tabIndex={tabIndex}
                    autoComplete="given-name"
                />
                <InputError message={errors.first_name} />
            </div>
            <div className="grid gap-1.5">
                <AuthField
                    icon={User}
                    label={tr('Прізвище')}
                    id="last_name"
                    name="last_name"
                    defaultValue={last}
                    tabIndex={tabIndex + 1}
                    autoComplete="family-name"
                />
                <InputError message={errors.last_name} />
            </div>
        </div>
    );
}

/** Дата народження й згода з правилами — однакові для пошти, Google і Discord. */
export function GcIdConsent({
    errors,
    minAge = 13,
    tabIndex,
}: {
    errors: Errors;
    minAge?: number;
    tabIndex?: number;
}) {
    return (
        <>
            <div className="grid gap-1.5">
                <label className="relative block">
                    <span className="mb-1.5 block px-4 text-[12px] text-white/50">
                        {tr('Дата народження')}
                    </span>
                    <AuthField
                        icon={Cake}
                        label={tr('Дата народження')}
                        id="birthday"
                        name="birthday"
                        type="date"
                        required
                        max={latestBirthday(minAge)}
                        min="1900-01-01"
                        tabIndex={tabIndex}
                        autoComplete="bday"
                    />
                </label>
                <InputError message={errors.birthday} />
            </div>
            <div className="grid gap-1.5">
                <label className="flex items-start gap-3 px-1 text-[13px] leading-snug text-white/60">
                    <input
                        type="checkbox"
                        name="terms"
                        value="1"
                        required
                        tabIndex={
                            tabIndex === undefined ? undefined : tabIndex + 1
                        }
                        className="mt-0.5 size-4 shrink-0 accent-[var(--primary)]"
                    />
                    <span>
                        {tr('Мені є {age}, я приймаю', { age: minAge })}{' '}
                        <a
                            href="/terms"
                            target="_blank"
                            className="text-white underline underline-offset-2"
                        >
                            {tr('правила GameCon')}
                        </a>{' '}
                        {tr('і')}{' '}
                        <a
                            href="/privacy"
                            target="_blank"
                            className="text-white underline underline-offset-2"
                        >
                            {tr('політику конфіденційності')}
                        </a>
                        .
                    </span>
                </label>
                <InputError message={errors.terms} />
            </div>
        </>
    );
}
