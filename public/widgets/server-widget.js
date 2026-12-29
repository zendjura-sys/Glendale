/*
 * Віджет сервера GameCon для сайту сервера: онлайн наживо, топ сімей, голосування, Discord.
 * Вставка: <script src="https://gamecon.online/widget/s/{slug}/widget.js" data-theme="dark" data-show="online,families,vote,discord" async></script>
 * Малюється в Shadow DOM — стилі сайту не ламають віджет, а віджет — сайт. Оновлюється кожні 2 хвилини.
 */
(function () {
    var current = document.currentScript;
    if (!current || !current.parentNode) return;
    var endpoint = current.getAttribute('data-endpoint');
    if (!endpoint) return;
    var theme = current.getAttribute('data-theme');
    var accent = /^#[0-9a-f]{6}$/i.test(
        current.getAttribute('data-accent') || '',
    )
        ? current.getAttribute('data-accent')
        : '';
    var show = (
        current.getAttribute('data-show') || 'online,families,vote,discord'
    ).split(',');
    var host = document.createElement('div');
    current.parentNode.insertBefore(host, current);
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    // Кольори сайту GameCon; свій колір власника — для кнопки й смужки онлайну, текст на ньому білий чи темний.
    var DARK =
        '--bg:#161c29;--text:#f1f4fa;--soft:#a6b0c6;--line:#2b3448;--ok:#4fce8c;--accent:#7ea2ff;--on:#0d121c;';
    var LIGHT =
        '--bg:#fff;--text:#121827;--soft:#525d74;--line:#dfe4ee;--ok:#0f7546;--accent:#2350dd;--on:#fff;';
    var own = accent
        ? '--accent:' +
          accent +
          ';--on:' +
          (bright(accent) ? '#0d121c' : '#fff')
        : '';
    var css =
        ':host{all:initial;display:block;max-width:380px;' +
        (theme === 'light' ? LIGHT : DARK) +
        own +
        '}' +
        (theme === 'auto'
            ? '@media(prefers-color-scheme:light){:host{' + LIGHT + own + '}}'
            : '') +
        '*{box-sizing:border-box}a:focus-visible{outline:2px solid var(--accent);outline-offset:2px}' +
        '.w{padding:16px;border:1px solid var(--line);border-radius:18px;background:var(--bg);color:var(--text);font:14px/1.45 Onest,system-ui,-apple-system,"Segoe UI",sans-serif}' +
        '.h{display:flex;gap:12px;align-items:center}.i{width:52px;height:52px;flex:none;border-radius:14px;object-fit:cover;background:var(--line)}' +
        '.n{font-weight:700;font-size:16px;overflow-wrap:anywhere}.v{margin-left:6px;color:var(--accent);font-size:14px}' +
        '.s{color:var(--soft);font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
        '.sec{margin-top:14px}.row,.fam{display:flex;justify-content:space-between;gap:12px;font-size:13px;font-variant-numeric:tabular-nums}.m{color:var(--soft);font-size:13px}' +
        '.bar{height:6px;margin-top:8px;border-radius:9px;background:var(--line);overflow:hidden}.bar b{display:block;height:100%;border-radius:9px;background:var(--accent)}' +
        '.dot{display:inline-block;width:8px;height:8px;margin-right:6px;border-radius:50%;background:var(--ok)}' +
        '.fam{padding:4px 0}.fam span:first-child{font-weight:600;overflow-wrap:anywhere}.fam .m{flex:none}' +
        '.btns{display:flex;gap:8px;margin-top:14px}.btn{flex:1;padding:11px 10px;border-radius:12px;text-align:center;font-weight:600;font-size:13px;text-decoration:none}' +
        '.p{background:var(--accent);color:var(--on)}.g{background:var(--line);color:var(--text)}' +
        '.f{margin-top:12px;font-size:12px;text-align:right}.f a{color:var(--soft)}';

    /** Світлий колір — темний текст: білий на жовтому не читається. */
    function bright(hex) {
        var c = [1, 3, 5].map(function (i) {
            var v = parseInt(hex.substr(i, 2), 16) / 255;
            return v <= 0.03928
                ? v / 12.92
                : Math.pow((v + 0.055) / 1.055, 2.4);
        });
        return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2] > 0.3;
    }

    function el(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text !== undefined && text !== null) e.textContent = text;
        return e;
    }

    function render(d) {
        root.innerHTML = '';
        var style = document.createElement('style');
        style.textContent = css;
        root.appendChild(style);
        var w = el('div', 'w');
        var h = el('div', 'h');
        if (d.icon) {
            var img = el('img', 'i');
            img.src = d.icon;
            img.alt = '';
            h.appendChild(img);
        } else {
            h.appendChild(el('div', 'i'));
        }
        var t = el('div');
        t.style.minWidth = '0';
        var n = el('div', 'n', d.name);
        if (d.verified) n.appendChild(el('span', 'v', '✔'));
        t.appendChild(n);
        if (d.tagline) t.appendChild(el('div', 's', d.tagline));
        h.appendChild(t);
        w.appendChild(h);

        if (show.indexOf('online') >= 0 && d.online !== null) {
            var s = el('div', 'sec');
            var r = el('div', 'row');
            var left = el('span');
            left.appendChild(el('span', 'dot'));
            left.appendChild(
                document.createTextNode(
                    d.labels.online +
                        ': ' +
                        d.online +
                        (d.max ? ' / ' + d.max : ''),
                ),
            );
            r.appendChild(left);
            if (d.peak)
                r.appendChild(el('span', 'm', d.labels.peak + ' ' + d.peak));
            s.appendChild(r);
            if (d.max) {
                var bar = el('div', 'bar');
                var fill = el('b');
                fill.style.width =
                    Math.min(100, Math.round((d.online / d.max) * 100)) + '%';
                bar.appendChild(fill);
                s.appendChild(bar);
            }
            w.appendChild(s);
        }
        if (show.indexOf('families') >= 0 && d.families && d.families.length) {
            var fs = el('div', 'sec');
            fs.appendChild(el('div', 'm', d.labels.families));
            d.families.forEach(function (f, i) {
                var row = el('div', 'fam');
                row.appendChild(el('span', '', i + 1 + '. ' + f.name));
                row.appendChild(
                    el('span', 'm', f.points + ' ' + d.labels.points),
                );
                fs.appendChild(row);
            });
            w.appendChild(fs);
        }
        var btns = el('div', 'btns');
        if (show.indexOf('vote') >= 0) {
            var vote = el(
                'a',
                'btn p',
                d.labels.vote + (d.votes ? ' · ' + d.votes : ''),
            );
            vote.href = d.vote_url;
            vote.target = '_blank';
            vote.rel = 'noopener';
            btns.appendChild(vote);
        }
        if (show.indexOf('discord') >= 0 && d.discord) {
            var ds = el('a', 'btn g', 'Discord');
            ds.href = d.discord;
            ds.target = '_blank';
            ds.rel = 'noopener';
            btns.appendChild(ds);
        }
        if (btns.childNodes.length) w.appendChild(btns);
        var foot = el('div', 'f');
        var link = el('a', '', d.labels.on_gamecon);
        link.href = d.href;
        link.target = '_blank';
        link.rel = 'noopener';
        foot.appendChild(link);
        w.appendChild(foot);
        root.appendChild(w);
        host.style.minHeight = '';
    }

    function load() {
        fetch(endpoint, { credentials: 'omit' })
            .then(function (r) {
                if (!r.ok) throw r.status;
                return r.json();
            })
            .then(render)
            .catch(function () {});
    }
    host.style.minHeight = '160px';
    load();
    // Сховану вкладку не опитуємо.
    setInterval(function () {
        if (!document.hidden) load();
    }, 120000);
})();
