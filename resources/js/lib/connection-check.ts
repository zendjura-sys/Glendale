/**
 * «Перевірка зв’язку»: інтернет, сайт, постійне з’єднання, голосовий сервер, мікрофон і висновок.
 * Той самий файл бере програма для ПК, тому тут немає імпортів «@/…» і готових текстів.
 * Те саме правило висновку — у застосунку (`connection_check.dart`). Нічого нікуди не надсилає.
 */

export type ConnectionInfo = {
    /** Скільки мілісекунд відповідь готував сам сервер. */
    took: number;
    trouble: boolean;
    incident: string | null;
    socket: { url: string; ok: boolean } | null;
    voice: { url: string; ok: boolean } | null;
    support: boolean;
};

export type StepKey = 'internet' | 'site' | 'socket' | 'voice' | 'mic';
/** ours — не працює в нас; ask — людина ще не дозволила мікрофон; skip — перевірити нічого. */
export type StepState = 'ok' | 'slow' | 'fail' | 'ours' | 'ask' | 'skip';
export type Step = { state: StepState; ms?: number };
export type Steps = Record<StepKey, Step>;

export type Verdict =
    | 'offline'
    | 'site_down'
    | 'known'
    | 'server_slow'
    | 'voice_ours'
    | 'socket_ours'
    | 'network_slow'
    | 'voice_blocked'
    | 'socket_blocked'
    | 'mic'
    | 'ok';

/** Дорога в один бік і назад, довша за це, — помітні затримки в розмові. */
export const SLOW_NETWORK = 400;
/** Сервер думав довше — гальмуємо ми. */
export const SLOW_SERVER = 1_500;
const PINGS = 4;

export type Sample = { network: number; server: number } | null;

const middle = (values: number[]): number =>
    [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/** З кількох коротких запитів: дорога до сайту й робота сервера окремо. Загублена відповідь — теж ознака. */
export function weigh(samples: Sample[]): { internet: Step; site: Step } {
    const good = samples.filter((s) => s !== null);
    if (good.length === 0)
        return { internet: { state: 'fail' }, site: { state: 'fail' } };
    const network = Math.round(middle(good.map((s) => s.network)));
    const server = Math.round(middle(good.map((s) => s.server)));

    return {
        internet: {
            state:
                network > SLOW_NETWORK || good.length < samples.length
                    ? 'slow'
                    : 'ok',
            ms: network,
        },
        site: { state: server > SLOW_SERVER ? 'slow' : 'ok', ms: server },
    };
}

/** Одне речення з усього: спершу те, у чому винні ми. */
export function verdictOf(steps: Steps, trouble: boolean): Verdict {
    if (steps.internet.state === 'fail') return 'offline';
    if (steps.site.state === 'fail') return 'site_down';
    if (trouble) return 'known';
    if (steps.site.state === 'slow') return 'server_slow';
    if (steps.voice.state === 'ours') return 'voice_ours';
    if (steps.socket.state === 'ours') return 'socket_ours';
    if (steps.internet.state === 'slow') return 'network_slow';
    if (steps.voice.state === 'fail') return 'voice_blocked';
    if (steps.socket.state === 'fail') return 'socket_blocked';
    if (steps.mic.state === 'fail') return 'mic';

    return 'ok';
}

/** Не довше за `ms`: зависле вважаємо невдалим. */
export function within<T>(ms: number, work: Promise<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), ms);
        work.then(resolve, reject).finally(() => clearTimeout(timer));
    });
}

export const succeeds = (ms: number, work: () => Promise<unknown>) =>
    within(ms, Promise.resolve().then(work)).then(
        () => true,
        () => false,
    );

/** Постійне з’єднання: відкрилось — одразу закриваємо. */
function socketOpens(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const socket = new WebSocket(url);
        // Зависле закриваємо й після тайм-ауту.
        const timer = setTimeout(() => socket.close(), 6_000);
        const end = (done: () => void) => () => {
            clearTimeout(timer);
            socket.close();
            done();
        };
        socket.onopen = end(resolve);
        socket.onerror = end(() => reject(new Error('socket')));
    });
}

/** Чи відповідає адреса: що саме, не важливо й не читаємо. */
const reaches = (url: string) => () =>
    fetch(url, {
        mode: 'no-cors',
        cache: 'no-store',
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
    });

/** Мікрофон без зайвих запитань: дозволу ще не давали — лише кажемо про це. */
async function micStep(): Promise<Step> {
    const media = navigator.mediaDevices as MediaDevices | undefined;
    if (!media?.getUserMedia) return { state: 'skip' };
    const permission = await navigator.permissions
        ?.query({ name: 'microphone' as PermissionName })
        .then(
            (p) => p.state,
            () => 'prompt' as const,
        );
    if (permission === 'denied') return { state: 'fail' };
    if (permission !== 'granted') return { state: 'ask' };
    const opened = media.getUserMedia({ audio: true });
    const stop = () =>
        opened.then(
            (stream) => stream.getTracks().forEach((t) => t.stop()),
            () => undefined,
        );
    const ok = await succeeds(4_000, () => opened);
    void stop();

    return { state: ok ? 'ok' : 'fail' };
}

export type CheckResult = {
    steps: Steps;
    verdict: Verdict;
    incident: string | null;
    support: boolean;
};

/**
 * Уся перевірка, найдовше ~14 секунд. `load` просить `/api/v1/connection`, `onStep` каже про готове.
 */
export async function checkConnection(
    load: () => Promise<ConnectionInfo>,
    onStep: (steps: Partial<Steps>) => void,
): Promise<CheckResult> {
    let info: ConnectionInfo | null = null;
    const sample = async (ms: number): Promise<Sample> => {
        const started = performance.now();
        try {
            const data = await within(ms, load());
            info ??= data;

            return {
                server: data.took,
                network: Math.max(1, performance.now() - started - data.took),
            };
        } catch {
            return null;
        }
    };
    const first = await sample(4_000);
    const known = info as ConnectionInfo | null;
    if (!first || !known) {
        // Мовчимо ми чи весь інтернет? Питаємо сторонню адресу, якою це перевіряє й Android.
        const outside =
            navigator.onLine &&
            (await succeeds(
                4_000,
                reaches('https://www.gstatic.com/generate_204'),
            ));
        const steps: Steps = {
            internet: { state: outside ? 'ok' : 'fail' },
            site: { state: outside ? 'fail' : 'skip' },
            socket: { state: 'skip' },
            voice: { state: 'skip' },
            mic: await micStep(),
        };
        onStep(steps);

        return {
            steps,
            verdict: verdictOf(steps, false),
            incident: null,
            support: false,
        };
    }
    const service = async (
        key: 'socket' | 'voice',
        target: { url: string; ok: boolean } | null,
        probe: (url: string) => Promise<unknown>,
    ): Promise<Step> => {
        const step: Step = !target
            ? { state: 'skip' }
            : !target.ok
              ? { state: 'ours' }
              : {
                    state: (await succeeds(5_000, () => probe(target.url)))
                        ? 'ok'
                        : 'fail',
                };
        onStep({ [key]: step });

        return step;
    };
    const roads = (async () => {
        const samples: Sample[] = [first];
        for (let i = 0; i < PINGS; i++) samples.push(await sample(2_000));
        const step = weigh(samples);
        onStep(step);

        return step;
    })();
    const [road, socket, voice, mic] = await Promise.all([
        roads,
        service('socket', known.socket, socketOpens),
        service('voice', known.voice, (url) => reaches(url)()),
        micStep().then((step) => {
            onStep({ mic: step });

            return step;
        }),
    ]);
    const steps: Steps = { ...road, socket, voice, mic };

    return {
        steps,
        verdict: verdictOf(steps, known.trouble),
        incident: known.incident,
        support: known.support,
    };
}
