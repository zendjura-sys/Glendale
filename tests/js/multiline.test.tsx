import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vite-plus/test';
import { formatText } from '../../resources/js/components/gc/inline-format';

const render = (value: string) => renderToStaticMarkup(formatText(value));

describe('multiline text', () => {
    it('combines Markdown, Telegram HTML and BBCode', () => {
        const html = render('## Назва\n[b]<i>гра</i>[/b] ~~кінець~~ ||фінал||');
        expect(html).toContain('Назва</strong><br/>');
        expect(html).toContain('<strong><em>гра</em></strong>');
        expect(html).toContain('<del>кінець</del>');
        expect(html).toContain('gc-spoiler');
    });
    it('does not execute attributes, scripts or code examples', () => {
        const html = render(
            '<script>alert(1)</script> <b onclick="x">test</b>\n```ts\n**літерал**\n```',
        );
        expect(html).not.toContain('<script');
        expect(html).not.toContain('<b onclick');
        expect(html).toContain('**літерал**');
    });
    it('links HTTP targets only and preserves markup inside code', () => {
        const html = renderToStaticMarkup(
            formatText(
                '[url=https://gamecon.online]GC[/url] [bad](javascript:alert) `[a](https://example.org)`',
                (text) => text,
            ),
        );
        expect(html).toContain('href="https://gamecon.online"');
        expect(html).not.toContain('href="javascript:');
        expect(html).toContain('<code>[a](https://example.org)</code>');
    });
    it('keeps mention rendering outside code and preserves empty field fallback', () => {
        const html = renderToStaticMarkup(
            formatText('**@user**`@code`', (part) => <a>{part}</a>),
        );
        expect(html).toBe('<strong><a>@user</a></strong><code>@code</code>');
        expect(formatText('')).toBe('');
        expect(formatText(null)).toBeNull();
    });
});
