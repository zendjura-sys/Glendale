// Покажчик адмінки для пошуку: які поля, блоки й перемикачі є на кожній сторінці (resources/js/data/admin-search.json).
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

const index = {};
for (const file of fs.readdirSync(DIR).sort()) {
    if (!file.endsWith('.tsx')) continue;
    const name = path.basename(file, '.tsx');
    const href = name in HREF ? HREF[name] : `/admin/${name}`;
    if (!href) continue;
    const list = labels(path.join(DIR, file));
    if (list.length) index[href] = list;
}
const text = JSON.stringify(index, null, 4) + '\n';
if (process.argv.includes('--check')) {
    if (fs.readFileSync(OUT, 'utf8') !== text) {
        console.error('Покажчик адмінки застарів: npm run i18n:extract');
        process.exit(1);
    }
} else {
    fs.writeFileSync(OUT, text);
    console.log(
        `адмінка: ${Object.keys(index).length} сторінок, ${Object.values(index).flat().length} назв`,
    );
}
