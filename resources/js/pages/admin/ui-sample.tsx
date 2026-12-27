import { Head } from '@inertiajs/react';
import {
    Bell,
    Copy,
    Heart,
    Inbox,
    MoreHorizontal,
    Pencil,
    Plus,
    Trash2,
    Users,
} from 'lucide-react';
import { useState } from 'react';
import type { ReactNode } from 'react';
import { toast } from 'sonner';
import {
    PageHeader,
    Pill,
    selectClass,
    StatCard,
    Toggle,
} from '@/components/gc/admin';
import { GcSegmented } from '@/components/gc/gc-segmented';
import {
    GridSkeleton,
    ListSkeleton,
    PostSkeleton,
    TextSkeleton,
} from '@/components/gc/skeletons';
import { OptionCard, Stepper } from '@/components/gc/steps';
import { UnderlineTabs } from '@/components/gc/underline-tabs';
import { UserAvatar } from '@/components/gc/user-avatar';
import { CatalogHeader, catalogPrimary } from '@/components/gc/catalog-header';
import { EmptyState, Widget } from '@/components/gc/widget';
import { VkProvider } from '@/components/vk/vk-provider';
import InputError from '@/components/input-error';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Spinner } from '@/components/ui/spinner';
import {
    SettingsCard,
    SettingsRow,
    SettingsSwitch,
} from '@/layouts/settings/layout';
import { tr } from '@/lib/i18n';

/** Одна тема зразка. Лише справжні компоненти: власних кольорів і копій тут бути не може. */
export default function UiSample() {
    const [on, setOn] = useState(true);
    const [tab, setTab] = useState('all');
    const [kind, setKind] = useState('open');
    const [step, setStep] = useState(1);

    return (
        <VkProvider>
            <main className="grid gap-8 p-4 sm:p-6">
                <Head title={tr('Зразок вигляду')} />

                <Sample
                    title={tr('Кнопки')}
                    name="ui/button · Button"
                    when={tr(
                        'Головна дія екрана одна — default. Решта поруч — secondary; видалення — destructive; у щільних рядках — ghost.',
                    )}
                >
                    <Row>
                        <Button>{tr('Зберегти')}</Button>
                        <Button>
                            <Plus />
                            {tr('Створити')}
                        </Button>
                        <Button variant="secondary">{tr('Скасувати')}</Button>
                        <Button variant="outline">{tr('Докладніше')}</Button>
                        <Button variant="ghost">{tr('Пропустити')}</Button>
                        <Button variant="destructive">
                            <Trash2 />
                            {tr('Видалити')}
                        </Button>
                    </Row>
                    <Row>
                        <Button disabled>{tr('Вимкнено')}</Button>
                        <Button disabled>
                            <Spinner />
                            {tr('Зберігаємо…')}
                        </Button>
                        <Button size="sm">{tr('Мала')}</Button>
                        <Button size="lg">{tr('Велика')}</Button>
                        <Button
                            size="icon"
                            variant="secondary"
                            aria-label={tr('Редагувати')}
                        >
                            <Pencil />
                        </Button>
                    </Row>
                </Sample>

                <Sample
                    title={tr('Поля')}
                    name="ui/input · ui/label · input-error · gc/admin selectClass"
                    when={tr(
                        'Підпис над полем завжди видно. Помилка — під полем, словами, що саме виправити.',
                    )}
                >
                    <div className="grid gap-4 sm:grid-cols-2">
                        <Field id="ui-name" label={tr('Назва')}>
                            <Input
                                id="ui-name"
                                placeholder={tr('Наприклад, Вечір гри')}
                            />
                        </Field>
                        <Field id="ui-filled" label={tr('Заповнене')}>
                            <Input id="ui-filled" defaultValue="Scaletta" />
                        </Field>
                        <Field id="ui-error" label={tr('З помилкою')}>
                            <Input
                                id="ui-error"
                                defaultValue="a"
                                aria-invalid
                                aria-describedby="ui-error-text"
                            />
                            <InputError
                                id="ui-error-text"
                                className="mt-1.5"
                                message={tr('Щонайменше 3 літери.')}
                            />
                        </Field>
                        <Field id="ui-off" label={tr('Вимкнене')}>
                            <Input
                                id="ui-off"
                                disabled
                                defaultValue="GameCon"
                            />
                        </Field>
                        <Field id="ui-select" label={tr('Список')}>
                            <select id="ui-select" className={selectClass}>
                                <option>{tr('Усі')}</option>
                                <option>{tr('Лише друзі')}</option>
                            </select>
                        </Field>
                        <div className="flex items-center gap-3 self-end pb-2">
                            <Checkbox id="ui-check" defaultChecked />
                            <Label htmlFor="ui-check">
                                {tr('Запам’ятати')}
                            </Label>
                        </div>
                    </div>
                </Sample>

                <Sample
                    title={tr('Перемикачі')}
                    name="gc/admin · Toggle"
                    when={tr(
                        'Діє одразу, без «Зберегти». Якщо треба зберігати форму — прапорець Checkbox.',
                    )}
                >
                    <Row>
                        <Toggle
                            checked={on}
                            onChange={setOn}
                            label={tr('Увімкнено')}
                        />
                        <Toggle
                            checked={!on}
                            onChange={(value) => setOn(!value)}
                            label={tr('Навпаки')}
                        />
                        <Toggle
                            checked
                            disabled
                            onChange={() => undefined}
                            label={tr('Недоступний')}
                        />
                    </Row>
                </Sample>

                <Sample
                    title={tr('Налаштування')}
                    name="layouts/settings · SettingsCard, SettingsSwitch, SettingsRow"
                    when={tr(
                        'Сторінки налаштувань і будь-який список перемикачів. tone="danger" — для незворотного.',
                    )}
                >
                    <SettingsCard list title={tr('Сповіщення')}>
                        <SettingsSwitch
                            icon={<Bell />}
                            label={tr('Нові повідомлення')}
                            hint={tr('Навіть коли сайт закритий.')}
                            checked={on}
                            onChange={setOn}
                        />
                        <SettingsRow label={tr('Мова')}>
                            <span className="text-sm text-(--gc-text-2)">
                                {tr('Українська')}
                            </span>
                        </SettingsRow>
                    </SettingsCard>
                </Sample>

                <Sample
                    title={tr('Вибір і вкладки')}
                    name="gc/gc-segmented · GcSegmented, gc/underline-tabs · UnderlineTabs"
                    when={tr(
                        'GcSegmented — 2–4 вигляди того самого. UnderlineTabs — розділи сторінки, їх може бути багато.',
                    )}
                >
                    <GcSegmented
                        value={tab}
                        onChange={setTab}
                        options={[
                            { key: 'all', label: tr('Усі') },
                            { key: 'mine', label: tr('Мої'), count: 3 },
                            { key: 'new', label: tr('Нові') },
                        ]}
                    />
                    <UnderlineTabs
                        active="posts"
                        tabs={[
                            {
                                key: 'posts',
                                label: tr('Записи'),
                                href: '#posts',
                            },
                            {
                                key: 'photos',
                                label: tr('Фото'),
                                href: '#photos',
                            },
                            {
                                key: 'about',
                                label: tr('Про мене'),
                                href: '#about',
                            },
                        ]}
                    />
                </Sample>

                <Sample
                    title={tr('Кроки й картки вибору')}
                    name="gc/steps · Stepper, OptionCard"
                    when={tr(
                        'Довга форма в кілька кроків. Картка вибору — коли варіант треба пояснити.',
                    )}
                >
                    <Stepper
                        steps={[tr('Основне'), tr('Доступ'), tr('Готово')]}
                        current={step}
                        onGo={setStep}
                    />
                    <div className="grid gap-3 sm:grid-cols-2">
                        {[
                            ['open', tr('Відкрита'), tr('Заходить кожен.')],
                            [
                                'closed',
                                tr('Закрита'),
                                tr('Лише після вашої згоди.'),
                            ],
                        ].map(([key, label, note]) => (
                            <OptionCard
                                key={key}
                                selected={kind === key}
                                onSelect={() => setKind(key)}
                            >
                                <span className="block text-sm font-semibold">
                                    {label}
                                </span>
                                <span className="mt-1 block text-[13px] text-(--gc-text-2)">
                                    {note}
                                </span>
                            </OptionCard>
                        ))}
                    </div>
                </Sample>

                <Sample
                    title={tr('Картки')}
                    name="gc/widget · Widget, gc/admin · StatCard, Pill"
                    when={tr(
                        'Widget — блок сторінки із заголовком. StatCard — одне число. Pill — короткий стан, не кнопка.',
                    )}
                >
                    <div className="grid gap-3 sm:grid-cols-2">
                        <Widget icon={Users} title={tr('Друзі в мережі')}>
                            <div className="flex items-center gap-3 p-3">
                                <UserAvatar
                                    user={{ name: 'Олена К', avatar_url: null }}
                                    className="size-11"
                                />
                                <div className="min-w-0 flex-1">
                                    <p className="truncate text-sm font-semibold text-(--gc-text)">
                                        Олена К
                                    </p>
                                    <p className="truncate text-[13px] text-(--gc-text-2)">
                                        {tr('Грає в GTA V')}
                                    </p>
                                </div>
                            </div>
                        </Widget>
                        <StatCard
                            icon={Heart}
                            label={tr('Вподобань')}
                            value="1 284"
                            hint={tr('+12 за день')}
                        />
                    </div>
                    <Row>
                        <Pill tone="green">{tr('Працює')}</Pill>
                        <Pill tone="gold">{tr('Чекає')}</Pill>
                        <Pill tone="red">{tr('Збій')}</Pill>
                        <Pill>{tr('Чернетка')}</Pill>
                    </Row>
                </Sample>

                <Sample
                    title={tr('Меню, вікна й повідомлення')}
                    name="ui/dropdown-menu, ui/dialog, sonner · toast, ui/alert"
                    when={tr(
                        'Меню — дії над одним елементом. Вікно — коли потрібна відповідь. toast — результат дії. Alert — те, що лишається на сторінці.',
                    )}
                >
                    <Row>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <Button variant="secondary">
                                    <MoreHorizontal />
                                    {tr('Меню')}
                                </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start">
                                <DropdownMenuItem>
                                    <Copy /> {tr('Копіювати')}
                                </DropdownMenuItem>
                                <DropdownMenuItem disabled>
                                    <Pencil /> {tr('Редагувати')}
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem variant="destructive">
                                    <Trash2 /> {tr('Видалити')}
                                </DropdownMenuItem>
                            </DropdownMenuContent>
                        </DropdownMenu>
                        <Dialog>
                            <DialogTrigger asChild>
                                <Button variant="secondary">
                                    {tr('Вікно')}
                                </Button>
                            </DialogTrigger>
                            <DialogContent className="sm:max-w-md">
                                <DialogTitle>
                                    {tr('Вийти з групи?')}
                                </DialogTitle>
                                <DialogDescription>
                                    {tr(
                                        'Повернутися можна буде лише за запрошенням.',
                                    )}
                                </DialogDescription>
                                <Button variant="destructive">
                                    {tr('Вийти')}
                                </Button>
                            </DialogContent>
                        </Dialog>
                        <Button
                            variant="secondary"
                            onClick={() => toast.success(tr('Збережено'))}
                        >
                            {tr('Вдалося')}
                        </Button>
                        <Button
                            variant="secondary"
                            onClick={() => toast.error(tr('Немає зв’язку'))}
                        >
                            {tr('Не вдалося')}
                        </Button>
                    </Row>
                    <Alert>
                        <Bell />
                        <AlertTitle>{tr('Оновлення о 21:00')}</AlertTitle>
                        <AlertDescription>
                            {tr('Сайт не працюватиме кілька хвилин.')}
                        </AlertDescription>
                    </Alert>
                </Sample>

                <Sample
                    title={tr('Порожньо')}
                    name="gc/widget · EmptyState"
                    when={tr(
                        'Нічого немає — скажіть чому й дайте одну дію. Порожнього місця без слів не лишаємо.',
                    )}
                >
                    <EmptyState
                        icon={Inbox}
                        title={tr('Ще немає заявок')}
                        text={tr('Тут з’являться люди, які хочуть до вас.')}
                        action={<Button>{tr('Запросити друзів')}</Button>}
                    />
                </Sample>

                <Sample
                    title={tr('Завантаження')}
                    name="gc/skeletons · ListSkeleton, PostSkeleton, GridSkeleton, TextSkeleton"
                    when={tr(
                        'Форма майбутнього вмісту. Цілу сторінку показує SkeletonFrame сам.',
                    )}
                >
                    <div className="grid gap-4 sm:grid-cols-2">
                        <ListSkeleton rows={3} action />
                        <PostSkeleton card />
                        <GridSkeleton count={3} shape="square" />
                        <TextSkeleton lines={4} />
                    </div>
                </Sample>

                <Sample
                    title={tr('Заголовок сторінки')}
                    name="gc/admin · PageHeader"
                    when={tr(
                        'Перший блок сторінок адмінки: назва, пояснення, дія.',
                    )}
                >
                    <PageHeader
                        title={tr('Назва сторінки')}
                        description={tr('Одне речення: що тут роблять.')}
                        actions={
                            <Button variant="secondary">{tr('Дія')}</Button>
                        }
                    />
                </Sample>

                <Sample
                    title={tr('Заголовок каталогу')}
                    name="gc/catalog-header · CatalogHeader, catalogPrimary, catalogLink"
                    when={tr(
                        'Сім’ї, спільноти, клани й гільдії: назва, одне речення, одна головна дія.',
                    )}
                >
                    <CatalogHeader
                        title={tr('Назва сторінки')}
                        text={tr('Одне речення: що тут роблять.')}
                        actions={
                            <button type="button" className={catalogPrimary}>
                                {tr('Створити')}
                            </button>
                        }
                    />
                </Sample>
            </main>
        </VkProvider>
    );
}

function Sample({
    title,
    name,
    when,
    children,
}: {
    title: string;
    name: string;
    when: string;
    children: ReactNode;
}) {
    return (
        <section className="grid min-w-0 gap-4">
            <div>
                <h2 className="text-lg font-semibold text-(--gc-text)">
                    {title}
                </h2>
                <p className="mt-0.5 text-[13px] text-(--gc-text-2)">{when}</p>
                <code className="mt-1 block text-xs break-words text-(--gc-text-2)">
                    {name}
                </code>
            </div>
            {children}
        </section>
    );
}

function Row({ children }: { children: ReactNode }) {
    return <div className="flex flex-wrap items-center gap-3">{children}</div>;
}

function Field({
    id,
    label,
    children,
}: {
    id: string;
    label: string;
    children: ReactNode;
}) {
    return (
        <div>
            <Label htmlFor={id} className="mb-1.5 block">
                {label}
            </Label>
            {children}
        </div>
    );
}
