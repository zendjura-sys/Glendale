// Покажчики для пошуку по адмінці й налаштуваннях: які поля, блоки й перемикачі є на кожній сторінці
// (resources/js/data/admin-search.json, settings-search.json).
// node scripts/admin-index.mjs — оновити; --check — перевірка, що покажчик актуальний.
import fs from 'node:fs';
import path from 'node:path';
import ts from '@typescript/typescript6';

const DIR = 'resources/js/pages/admin';
const OUT = 'resources/js/data/admin-search.json';
/** Адреса сторінки, коли вона не збігається з назвою файлу; null — сторінки одного запису, туди з пошуку не йдуть. */
const HREF = {
    dashboard: '/admin',
    'chat-stats': '/admin/chats',
    'geo-restrictions': '/admin/geo/restrictions',
    'music-featured': '/admin/music/featured',
    'music-radio': '/admin/music/radio',
    'ui-sample': null,
    'cinema-edit': null,
    'language-strings': null,
};
const ATTRS = new Set(['title', 'label']);
const TEXT_TAGS = new Set(['h2', 'h3', 'h4', 'label', 'Label', 'legend']);

const trText = (node) => {
    if (!node) return null;
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))
        return node.text;
    if (ts.isJsxExpression(node)) return trText(node.expression);
    return ts.isCallExpression(node) && node.expression.getText() === 'tr'
        ? trText(node.arguments[0])
        : null;
};

function labels(file) {
    const found = new Set();
    const add = (text) => {
        const value = text?.replace(/\s+/g, ' ').trim();
        if (
            value &&
            value.length > 3 &&
            value.length < 90 &&
            !/[{}—]/.test(value) &&
            /\p{L}{3}/u.test(value)
        )
            found.add(value);
    };
    const sf = ts.createSourceFile(
        file,
        fs.readFileSync(file, 'utf8'),
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
    );
    const visit = (node) => {
        if (
            ts.isJsxAttribute(node) &&
            ATTRS.has(node.name.getText()) &&
            node.initializer
        )
            add(trText(node.initializer));
        if (
            ts.isPropertyAssignment(node) &&
            node.name.getText() === 'label' &&
            ts.isCallExpression(node.initializer)
        )
            add(trText(node.initializer));
        if (
            ts.isJsxElement(node) &&
            TEXT_TAGS.has(node.openingElement.tagName.getText())
        )
            for (const child of node.children)
                if (ts.isJsxExpression(child) || ts.isJsxText(child))
                    add(ts.isJsxText(child) ? child.text : trText(child));
        ts.forEachChild(node, visit);
    };
    visit(sf);
    return [...found].sort((a, b) => a.localeCompare(b, 'uk'));
}

/** Сторінка налаштувань разом із блоками, з яких вона складена. */
function withBlocks(file, seen = new Set()) {
    if (seen.has(file)) return [];
    seen.add(file);
    const text = fs.readFileSync(file, 'utf8');
    const blocks = [
        ...text.matchAll(
            /from '@\/(components\/(?:settings\/|gc\/playing|gc\/section-placement|auth\/connected|delete-user)[\w-]*)'/g,
        ),
    ].map((found) => `resources/js/${found[1]}.tsx`);

    return [
        ...labels(file),
        ...blocks
            .filter((block) => fs.existsSync(block))
            .flatMap((block) => withBlocks(block, seen)),
    ];
}

function build(dir, prefix, hrefs, read) {
    const index = {};
    for (const file of fs.readdirSync(dir).sort()) {
        if (!file.endsWith('.tsx')) continue;
        const name = path.basename(file, '.tsx');
        const href = name in hrefs ? hrefs[name] : `${prefix}/${name}`;
        if (!href) continue;
        const list = [...new Set(read(path.join(dir, file)))].sort((a, b) =>
            a.localeCompare(b, 'uk'),
        );
        if (list.length) index[href] = list;
    }

    return index;
}

for (const [out, index] of [
    [OUT, build(DIR, '/admin', HREF, labels)],
    [
        'resources/js/data/settings-search.json',
        build(
            'resources/js/pages/settings',
            '/settings',
            { index: null },
            withBlocks,
        ),
    ],
]) {
    const text = JSON.stringify(index, null, 4) + '\n';
    if (process.argv.includes('--check')) {
        if (!fs.existsSync(out) || fs.readFileSync(out, 'utf8') !== text) {
            console.error('Покажчик пошуку застарів: npm run i18n:extract');
            process.exit(1);
        }
    } else {
        fs.writeFileSync(out, text);
        console.log(out, Object.keys(index).length, 'сторінок');
    }
}
