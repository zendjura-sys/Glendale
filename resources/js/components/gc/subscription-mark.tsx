import { useId } from 'react';

/**
 * Знаки підписок (ескізи власника, перемальовані вектором): GameCon+, Клан+, Гільдія+, Dev Pro.
 * Малий знак (біля імені, у рядку) — чистий силует. detail — для заголовків і карток від 28 px:
 * скляний полиск, світла грань, зірочки й напис PRO. Колір бере з лінії (resources/css/lines.css).
 */
export type Subscription = 'gamecon' | 'clan' | 'guild' | 'dev';

const TITLE: Record<Subscription, string> = {
    gamecon: 'GameCon+',
    clan: 'Clan+',
    guild: 'Guild+',
    dev: 'Dev Pro',
};

/** Силует кожного знака; полотно 1932 × 1932, як в ескізах. */
const SHAPE: Record<Subscription, string> = {
    gamecon:
        'M1305 377V495H1235A75 75 0 0 0 1160 570V615A410 410 0 1 0 1250 1272V1120H1000L872 882H1497V1410A686 686 0 1 1 1305 377Z',
    clan: 'M358 383L622 466L966 822L1158 622V660A78 78 0 0 0 1235 742H1303V805L1315 848L1147 1008L1301 1167L1383 1088L1445 1150L1333 1268L1541 1476L1565 1460L1617 1512L1475 1655L1427 1605L1440 1578L1232 1370L1115 1480L1053 1418L1130 1336L966 1173L802 1336L878 1418L817 1480L700 1370L492 1578L505 1605L456 1655L316 1512L366 1460L392 1476L599 1268L487 1150L546 1088L630 1167L785 1008L428 658Z',
    guild: 'M232 756L604 932L966 412L1138 666A96 96 0 0 0 1234 762H1284V816A92 92 0 0 0 1376 908H1480A92 92 0 0 0 1572 818L1704 752L1550 1362Q966 1206 386 1364ZM415 1455Q966 1299 1517 1455L1492 1535Q966 1405 440 1535Z',
    dev: 'M315 966L626 652L669 695L414 966L669 1237L626 1280ZM1617 966L1306 652L1263 695L1518 966L1263 1237L1306 1280ZM1075 493L1145 515L857 1452L787 1430Z',
};
/** Округлення кутів обведенням того ж кольору. */
const ROUND: Record<Subscription, number> = {
    gamecon: 20,
    clan: 20,
    guild: 44,
    dev: 44,
};
const PLUS =
    'M1384 405H1469A28 28 0 0 1 1497 433V548H1611A28 28 0 0 1 1639 576V661A28 28 0 0 1 1611 689H1497V803A28 28 0 0 1 1469 831H1384A28 28 0 0 1 1356 803V689H1241A28 28 0 0 1 1213 661V576A28 28 0 0 1 1241 548H1356V433A28 28 0 0 1 1384 405Z';
const PILL =
    'M1347 374H1543A101 101 0 0 1 1543 576H1347A101 101 0 0 1 1347 374Z';
const star = (x: number, y: number, r: number) =>
    `M${x} ${y - r}Q${x + r * 0.2} ${y - r * 0.2} ${x + r} ${y}Q${x + r * 0.2} ${y + r * 0.2} ${x} ${y + r}Q${x - r * 0.2} ${y + r * 0.2} ${x - r} ${y}Q${x - r * 0.2} ${y - r * 0.2} ${x} ${y - r}Z`;

export function SubscriptionMark({
    kind = 'gamecon',
    detail = false,
    className = 'size-4',
}: {
    kind?: Subscription;
    detail?: boolean;
    className?: string;
}) {
    const id = useId();
    const dev = kind === 'dev';
    const paint = detail ? `url(#${id}g)` : 'currentColor';
    const addon = dev ? PILL : PLUS;

    return (
        <span
            role="img"
            title={TITLE[kind]}
            aria-label={TITLE[kind]}
            data-kind={kind}
            className={`gc-sub-mark inline-flex shrink-0 ${className}`}
        >
            <svg
                viewBox={dev ? '216 180 1536 1536' : '196 196 1540 1540'}
                className="size-full"
                aria-hidden
            >
                {detail && (
                    <defs>
                        <linearGradient
                            id={`${id}g`}
                            gradientUnits="userSpaceOnUse"
                            x1="420"
                            y1="320"
                            x2="1500"
                            y2="1620"
                        >
                            <stop offset="0" className="gc-sub-mark__light" />
                            <stop offset="0.5" stopColor="currentColor" />
                            <stop offset="1" className="gc-sub-mark__deep" />
                        </linearGradient>
                        <clipPath id={`${id}c`}>
                            <path d={SHAPE[kind]} />
                            <path d={addon} />
                        </clipPath>
                        <mask
                            id={`${id}m`}
                            maskUnits="userSpaceOnUse"
                            x="1200"
                            y="340"
                            width="480"
                            height="270"
                        >
                            <path d={PILL} fill="#fff" />
                            <path
                                d="M1334 521V441h28a24 24 0 0 1 0 48h-28M1417 521V441h28a23 23 0 0 1 0 46h-28M1443 487l24 34"
                                fill="none"
                                stroke="#000"
                                strokeWidth="24"
                            />
                            <ellipse
                                cx="1530"
                                cy="478"
                                rx="34"
                                ry="35"
                                fill="none"
                                stroke="#000"
                                strokeWidth="24"
                            />
                        </mask>
                    </defs>
                )}
                <path
                    d={SHAPE[kind]}
                    fill={paint}
                    stroke={paint}
                    strokeWidth={ROUND[kind]}
                    strokeLinejoin="round"
                />
                <path
                    d={addon}
                    fill={paint}
                    mask={detail && dev ? `url(#${id}m)` : undefined}
                />
                {detail && (
                    <>
                        {/* Грань і навскісний полиск — лише всередині силуету. */}
                        <g clipPath={`url(#${id}c)`}>
                            <path
                                d="M0 0H1932L0 1932Z"
                                fill="#fff"
                                opacity="0.14"
                            />
                            <path
                                d={SHAPE[kind]}
                                fill="none"
                                stroke="#fff"
                                strokeWidth="30"
                                opacity="0.38"
                            />
                            {!dev && (
                                <path
                                    d={PLUS}
                                    fill="none"
                                    stroke="#fff"
                                    strokeWidth="30"
                                    opacity="0.38"
                                />
                            )}
                        </g>
                        <path
                            d={
                                dev
                                    ? star(1648, 325, 58) + star(1706, 414, 34)
                                    : star(1590, 345, 70) + star(1676, 455, 42)
                            }
                            fill="currentColor"
                        />
                    </>
                )}
            </svg>
        </span>
    );
}
