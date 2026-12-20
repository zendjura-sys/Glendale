import { Fragment, type ReactNode } from 'react';

// Теги без атрибутів. Текст завжди залишається React-вузлами, включно з невідомими тегами.
const pair =
    /(```|`|\*\*|__|~~|\|\||\*|(?<![\p{L}\p{N}])_)([^\n]{1,2048}?)\1|\[(b|i|s|u|spoiler|code)\]([^\n]{1,2048}?)\[\/\3\]|<(b|strong|i|em|u|s|del|code|tg-spoiler)>([^\n]{1,2048}?)<\/\5>|\[([^\]\n]{1,256})\]\((https?:\/\/[^\s()<>]{1,2048})\)|\[url=(https?:\/\/[^\s\]<>]{1,2048})\]([^[\n]{1,256})\[\/url\]|<a href="(https?:\/\/[^"\s<>]{1,2048})">([^<\n]{1,256})<\/a>/giu;

function formatInline(
    text: string,
    plain: (value: string) => ReactNode,
    depth = 0,
): ReactNode {
    if (depth >= 4) return plain(text);
    const nodes: ReactNode[] = [];
    let start = 0;
    for (const match of text.matchAll(pair)) {
        const at = match.index;
        if (at > start)
            nodes.push(
                <Fragment key={start}>{plain(text.slice(start, at))}</Fragment>,
            );
        start = at + match[0].length;
        const href = match[8] ?? match[9] ?? match[11];
        if (href) {
            const label = match[7] ?? match[10] ?? match[12];
            // Короткі описи можуть бути всередині картки-посилання. Не вкладаємо одне посилання в інше.
            nodes.push(
                plain === literal ? (
                    <Fragment key={at}>
                        {label} ({href})
                    </Fragment>
                ) : (
                    <a
                        key={at}
                        href={href}
                        className="underline"
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                    >
                        {label}
                    </a>
                ),
            );
            continue;
        }
        const token = (match[1] ?? match[3] ?? match[5]).toLowerCase();
        const value = match[2] ?? match[4] ?? match[6];
        const code = token === 'code' || token.startsWith('`');
        const tag = code
            ? 'code'
            : ['**', 'b', 'strong'].includes(token)
              ? 'strong'
              : ['i', 'em', '*', '_'].includes(token)
                ? 'em'
                : ['u', '__'].includes(token)
                  ? 'u'
                  : ['s', 'del', '~~'].includes(token)
                    ? 'del'
                    : 'span';
        const Tag = tag;
        nodes.push(
            <Tag
                key={at}
                {...(tag === 'span'
                    ? { className: 'gc-spoiler', tabIndex: 0 }
                    : {})}
            >
                {code ? value : formatInline(value, plain, depth + 1)}
            </Tag>,
        );
    }
    if (!start) return plain(text);
    if (start < text.length)
        nodes.push(<Fragment key={start}>{plain(text.slice(start))}</Fragment>);
    return nodes;
}

const literal = (value: string) => value;

/** Розмітка для багаторядкових повідомлень і описів. Жоден тег автора не потрапляє в DOM напряму. */
export function formatText(
    input: string | null | undefined,
    plain: (value: string) => ReactNode = literal,
): ReactNode {
    if (!input) return input;
    if (!/[<[\n#>*_~|`+]/u.test(input) && !input.startsWith('- '))
        return plain(input);
    const chunks = input.split(
        /(```[\s\S]*?```|\[code\][\s\S]*?\[\/code\]|<pre>[\s\S]*?<\/pre>)/gi,
    );
    const nodes = chunks.map((chunk, index) => {
        if (index % 2) {
            const code = chunk.startsWith('```')
                ? chunk.slice(3, -3).replace(/^[\w+-]*\n/, '')
                : chunk.replace(
                      /^(?:\[code\]|<pre>)|(?:\[\/code\]|<\/pre>)$/gi,
                      '',
                  );
            return (
                <code
                    className="block break-words whitespace-pre-wrap"
                    key={index}
                >
                    {code}
                </code>
            );
        }
        const lines = chunk
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(
                /<(p|li|h[1-4]|blockquote)>(.*?)<\/\1>/gi,
                (_, tag: string, body: string) => {
                    const name = tag.toLowerCase();
                    const prefix = name.startsWith('h')
                        ? '#'.repeat(Number(name[1])) + ' '
                        : name === 'li'
                          ? '- '
                          : name === 'blockquote'
                            ? '> '
                            : '';
                    return prefix + body + '\n';
                },
            )
            .replace(/\[quote\](.*?)\[\/quote\]/gi, '> $1')
            .replace(
                /\[h([1-4])\](.*?)\[\/h\1\]/gi,
                (_, level: string, title: string) =>
                    '#'.repeat(Number(level)) + ' ' + title,
            )
            .split(/\r?\n/);
        return (
            <Fragment key={index}>
                {lines.map((line, i) => {
                    const marker = /^(#{1,6}|>|[-+*])\s+/.exec(line);
                    const value = formatInline(
                        line.slice(marker?.[0].length ?? 0),
                        plain,
                    );
                    return (
                        <Fragment key={i}>
                            {i > 0 && <br />}
                            {marker?.[1].startsWith('#') ? (
                                <strong className="text-[1.12em]">
                                    {value}
                                </strong>
                            ) : marker?.[1] === '>' ? (
                                <span className="border-s-2 ps-2 italic">
                                    {value}
                                </span>
                            ) : marker ? (
                                <>• {value}</>
                            ) : (
                                value
                            )}
                        </Fragment>
                    );
                })}
            </Fragment>
        );
    });
    return nodes;
}
