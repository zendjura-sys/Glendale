/**
 * Швидка перевірка підписів у коді сайту: кнопки й посилання лише зі значком, поля без підпису,
 * картинки без alt, натискання на звичайному блоці. Запуск: node scripts/a11y-scan.mjs (CI: npm run a11y:check).
 * Стиль, контраст і фокус у справжньому браузері перевіряє tests/e2e/a11y.spec.mjs.
 */
import fs from 'node:fs';
import path from 'node:path';
import ts from '@typescript/typescript6';

const NAME_ATTRS = ['aria-label', 'aria-labelledby', 'title'];
const BUTTONS = new Set([
    'button',
    'a',
    'Link',
    'Button',
    'DropdownMenuTrigger',
    'm.button',
]);
const FIELDS = new Set(['input', 'select', 'textarea', 'Input', 'Textarea']);
const problems = [];

function files(dir, out = []) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const file = path.join(dir, entry.name);
        if (entry.isDirectory()) files(file, out);
        else if (file.endsWith('.tsx')) out.push(file);
    }
    return out;
}

const attrs = (opening) =>
    new Map(
        opening.attributes.properties
            .filter(ts.isJsxAttribute)
            .map((a) => [a.name.getText(), a.initializer?.getText() ?? 'true']),
    );
const hasSpread = (opening) =>
    opening.attributes.properties.some(ts.isJsxSpreadAttribute);

/** Чи є всередині текст, вираз або вкладений елемент із власною назвою. */
function speaks(node) {
    let found = false;
    const visit = (child) => {
        if (found) return;
        if (ts.isJsxText(child) && child.text.trim()) found = true;
        else if (ts.isJsxExpression(child) && child.expression) {
            const e = child.expression;
            // Умова зі значками — не текст; усе інше (tr(…), {children}, {name}) вважаємо підписом.
            if (
                ts.isConditionalExpression(e) ||
                ts.isBinaryExpression(e) ||
                ts.isParenthesizedExpression(e)
            ) {
                const scan = (x) => {
                    if (found) return;
                    if (
                        ts.isJsxElement(x) ||
                        ts.isJsxSelfClosingElement(x) ||
                        ts.isJsxFragment(x)
                    )
                        visit(x);
                    else if (
                        ts.isStringLiteral(x) &&
                        /[\p{L}\p{N}]/u.test(x.text) &&
                        x.parent !== e.condition
                    )
                        found = true;
                    else if (ts.isConditionalExpression(x)) {
                        scan(x.whenTrue);
                        scan(x.whenFalse);
                    } else if (ts.isBinaryExpression(x)) scan(x.right);
                    else if (ts.isParenthesizedExpression(x))
                        scan(x.expression);
                    else if (
                        ts.isCallExpression(x) ||
                        ts.isIdentifier(x) ||
                        ts.isPropertyAccessExpression(x) ||
                        ts.isTemplateExpression(x)
                    )
                        found = x.getText() !== 'null';
                };
                scan(e);
            } else if (ts.isJsxElement(e)) visit(e);
            else found = true;
        } else if (
            ts.isJsxElement(child) ||
            ts.isJsxSelfClosingElement(child)
        ) {
            const opening = ts.isJsxElement(child)
                ? child.openingElement
                : child;
            const map = attrs(opening);
            if (map.get('aria-hidden') && map.get('aria-hidden') !== '{false}')
                return;
            if (
                map.has('aria-label') ||
                (map.has('alt') && !/^(""|'')$/.test(map.get('alt'))) ||
                map.has('label') ||
                map.has('title') ||
                map.has('phone') ||
                map.has('name') ||
                map.has('user')
            ) {
                // Значок із name — не підпис.
                found = !(
                    map.has('name') &&
                    opening.tagName.getText().endsWith('Icon')
                );
            }
            if (ts.isJsxElement(child)) child.children.forEach(visit);
        } else if (ts.isJsxFragment(child)) child.children.forEach(visit);
    };
    node.children.forEach(visit);
    return found;
}

for (const file of files('resources/js')) {
    if (file.includes('/components/ui/')) continue;
    const text = fs.readFileSync(file, 'utf8');
    const source = ts.createSourceFile(
        file,
        text,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
    );
    const report = (node, rule) => {
        const { line } = source.getLineAndCharacterOfPosition(node.getStart());
        problems.push(`${file}:${line + 1} ${rule}`);
    };
    const labelled = new Set(
        [...text.matchAll(/htmlFor=(\{[^}]*\}|"[^"]*")/g)].map((m) => m[1]),
    );
    const visit = (node, inLabel) => {
        let label = inLabel;
        if (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) {
            const opening = ts.isJsxElement(node) ? node.openingElement : node;
            const tag = opening.tagName.getText();
            const map = attrs(opening);
            const named =
                NAME_ATTRS.some((name) => map.has(name)) || hasSpread(opening);
            // <label> чи власна обгортка поля (Field, Labeled…) із підписом.
            if (/^label$|Label|Field|^Row$/.test(tag)) label = true;
            if (
                BUTTONS.has(tag) &&
                !named &&
                !map.has('aria-hidden') &&
                ts.isJsxElement(node) &&
                !speaks(node)
            )
                report(node, 'кнопка без підпису');
            if (
                FIELDS.has(tag) &&
                !named &&
                !label &&
                !map.has('placeholder') &&
                !map.has('hidden') &&
                !map.has('aria-hidden') &&
                map.get('className') !== '"hidden"' &&
                !/hidden|submit/.test(map.get('type') ?? '') &&
                !(map.has('id') && labelled.has(map.get('id')))
            )
                report(node, `поле <${tag}> без підпису`);
            if (tag === 'img' && !map.has('alt') && !hasSpread(opening))
                report(node, 'картинка без alt');
            if (
                /^(div|span|li|article|p)$/.test(tag) &&
                map.has('onClick') &&
                !map.has('role') &&
                !hasSpread(opening) &&
                !/preventDefault|stopPropagation|currentTarget/.test(
                    map.get('onClick'),
                ) &&
                !map.has('aria-hidden')
            )
                report(node, `натискання на <${tag}> без ролі`);
        }
        ts.forEachChild(node, (child) => visit(child, label));
    };
    visit(source, false);
}

if (problems.length) {
    console.error(problems.join('\n'));
    console.error(`\nЗнайдено: ${problems.length}`);
    process.exit(1);
}
console.log('Підписи на місці.');
