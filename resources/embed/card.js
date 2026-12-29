/* Картка GameCon для чужих сайтів: гравець, сервер, спільнота. Shadow DOM — стилі сайту її не ламають. */
// Викликають набір embed.js і скрипти card.js, куди цей файл вставляє сервер.
// eslint-disable-next-line no-unused-vars
function gameconCard(host, endpoint, theme) {
    var DARK =
        '--bg:#161c29;--text:#f1f4fa;--soft:#a6b0c6;--line:#2b3448;--accent:#7ea2ff';
    var LIGHT =
        '--bg:#fff;--text:#121827;--soft:#525d74;--line:#dfe4ee;--accent:#2350dd';
    var css =
        ':host{all:initial;display:block;max-width:380px;' +
        (theme === 'light' ? LIGHT : DARK) +
        '}' +
        (theme === 'auto'
            ? '@media(prefers-color-scheme:light){:host{' + LIGHT + '}}'
            : '') +
        '*{box-sizing:border-box}a{color:inherit;text-decoration:none}a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}' +
        '.c{display:block;min-height:88px;padding:16px;border:1px solid var(--line);border-radius:18px;background:var(--bg);color:var(--text);font:14px/1.45 Onest,system-ui,-apple-system,"Segoe UI",sans-serif}' +
        '.h{display:flex;gap:12px;align-items:center}.t{min-width:0;flex:1}' +
        '.i{width:52px;height:52px;flex:none;object-fit:cover;border-radius:14px;background:var(--line)}.i.r{border-radius:50%}' +
        '.n{font-weight:700;font-size:16px;overflow-wrap:anywhere}.s{color:var(--soft);font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}' +
        '.l{margin-top:4px;font-size:13px;overflow-wrap:anywhere}.p{display:block;margin-top:10px;padding-top:10px;border-top:1px solid var(--line);font-size:13px;overflow-wrap:anywhere}' +
        '.g{display:inline-block;margin-top:10px;color:var(--accent);font-size:13px;font-weight:600}.g:hover,.p:hover{text-decoration:underline}';
    // Місце під картку є одразу: сторінка не стрибає, коли приходять дані.
    host.style.minHeight = '88px';
    var root = host.attachShadow({ mode: 'open' });

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        e.className = cls;
        if (text) e.textContent = text;
        if (tag === 'a') {
            e.target = '_blank';
            e.rel = 'noopener';
        }
        return e;
    }

    fetch(endpoint, { credentials: 'omit' })
        .then(function (r) {
            if (!r.ok) throw r.status;
            return r.json();
        })
        .then(function (d) {
            var style = document.createElement('style');
            style.textContent = css;
            var box = el('div', 'c');
            var head = el('a', 'h');
            head.href = d.href;
            if (d.image) {
                var img = el('img', 'i' + (d.kind === 'user' ? ' r' : ''));
                img.alt = '';
                img.width = img.height = 52;
                img.src = d.image;
                head.appendChild(img);
            }
            var text = el('div', 't');
            text.appendChild(el('div', 'n', d.name));
            if (d.subtitle || d.members_label)
                text.appendChild(el('div', 's', d.subtitle || d.members_label));
            (d.lines || []).forEach(function (line) {
                text.appendChild(el('div', 'l', line));
            });
            head.appendChild(text);
            box.appendChild(head);
            (d.posts || []).forEach(function (post) {
                var row = el('a', 'p', post.text);
                row.href = post.href;
                box.appendChild(row);
            });
            var go = el('a', 'g', (d.cta || 'Відкрити на GameCon') + ' →');
            go.href = d.href;
            box.appendChild(go);
            root.appendChild(style);
            root.appendChild(box);
            host.style.minHeight = '';
        })
        .catch(function () {
            host.remove(); // Профіль закрили чи сервер прибрали — на сайті не лишається порожньої рамки.
        });
}
